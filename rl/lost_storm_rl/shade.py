from __future__ import annotations

import argparse
import json
import struct
import subprocess
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import numpy as np
import torch
from torch import nn

REPO = Path(__file__).resolve().parents[2]
SERVE = REPO / "tools" / "rl" / "shade-serve.ts"
RUNS = REPO / "rl" / "runs"
MAGIC = b"LSSH"
FORMAT = 1
LENGTH = struct.Struct("<I")


@dataclass(frozen=True)
class Settings:
    envs: int = 48
    horizon: int = 64
    width: int = 128
    gamma: float = 0.98
    lam: float = 0.95
    clip: float = 0.2
    epochs: int = 4
    batch: int = 1024
    lr: float = 3e-4
    entropy: float = 0.01
    value: float = 0.5
    grad: float = 0.5


class ShadePolicy(nn.Module):
    def __init__(self, obs: int, actions: int, width: int) -> None:
        super().__init__()
        self.policy = nn.Sequential(nn.Linear(obs, width), nn.Tanh(), nn.Linear(width, width), nn.Tanh(), nn.Linear(width, actions))
        self.critic = nn.Sequential(nn.Linear(obs, width), nn.Tanh(), nn.Linear(width, width), nn.Tanh(), nn.Linear(width, 1))

    def logits(self, obs: torch.Tensor, mask: torch.Tensor) -> torch.Tensor:
        return self.policy(obs).masked_fill(mask < 0.5, -1e9)

    def worth(self, obs: torch.Tensor) -> torch.Tensor:
        return self.critic(obs).squeeze(-1)


class ShadeEnvs:
    def __init__(self) -> None:
        self.process = subprocess.Popen(["node", str(SERVE)], cwd=REPO, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, bufsize=1)

    def ask(self, request: dict[str, Any]) -> dict[str, Any]:
        stdin = self.process.stdin
        stdout = self.process.stdout
        if stdin is None or stdout is None:
            raise RuntimeError("the shade server has no pipes")
        stdin.write(json.dumps(request) + "\n")
        stdin.flush()
        reply: dict[str, Any] = json.loads(stdout.readline())
        if reply.get("op") == "error":
            raise RuntimeError(f"the shade server refused: {reply.get('message')}")
        return reply

    def close(self) -> None:
        self.process.kill()
        self.process.wait()


@dataclass
class Trail:
    obs: list[np.ndarray] = field(default_factory=list)
    masks: list[np.ndarray] = field(default_factory=list)
    actions: list[int] = field(default_factory=list)
    logps: list[float] = field(default_factory=list)
    values: list[float] = field(default_factory=list)
    rewards: list[float] = field(default_factory=list)
    ended: bool = False
    tail: float = 0.0


def advantages(trail: Trail, gamma: float, lam: float) -> tuple[list[float], list[float]]:
    count = len(trail.rewards)
    adv = [0.0] * count
    running = 0.0
    following = 0.0 if trail.ended else trail.tail
    for index in range(count - 1, -1, -1):
        delta = trail.rewards[index] + gamma * following - trail.values[index]
        running = delta + gamma * lam * running
        adv[index] = running
        following = trail.values[index]
    returns = [a + v for a, v in zip(adv, trail.values)]
    return adv, returns


def export(model: ShadePolicy, fingerprint: str, path: Path) -> None:
    layers = [module for module in model.policy if isinstance(module, nn.Linear)]
    sizes = [layers[0].in_features, *[layer.out_features for layer in layers]]
    header = json.dumps({"format": FORMAT, "fingerprint": fingerprint, "sizes": sizes}).encode()
    body = b"".join(np.ascontiguousarray(layer.weight.detach().cpu().numpy(), dtype="<f4").tobytes() + np.ascontiguousarray(layer.bias.detach().cpu().numpy(), dtype="<f4").tobytes() for layer in layers)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(MAGIC + LENGTH.pack(len(header)) + header + body)


def sample(model: ShadePolicy, rows: list[list[Any]]) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    obs = np.asarray([row[2] for row in rows], dtype=np.float32)
    masks = np.asarray([row[3] for row in rows], dtype=np.float32)
    with torch.no_grad():
        logits = model.logits(torch.from_numpy(obs), torch.from_numpy(masks))
        dist = torch.distributions.Categorical(logits=logits)
        actions = dist.sample()
        logps = dist.log_prob(actions)
        values = model.worth(torch.from_numpy(obs))
    return obs, masks, actions.numpy(), logps.numpy(), values.numpy()


def update(model: ShadePolicy, optimizer: torch.optim.Optimizer, settings: Settings, trails: list[Trail]) -> dict[str, float]:
    obs: list[np.ndarray] = []
    masks: list[np.ndarray] = []
    actions: list[int] = []
    logps: list[float] = []
    advs: list[float] = []
    rets: list[float] = []
    for trail in trails:
        if not trail.rewards:
            continue
        adv, ret = advantages(trail, settings.gamma, settings.lam)
        count = len(trail.rewards)
        obs += trail.obs[:count]
        masks += trail.masks[:count]
        actions += trail.actions[:count]
        logps += trail.logps[:count]
        advs += adv
        rets += ret
    o = torch.from_numpy(np.asarray(obs, dtype=np.float32))
    m = torch.from_numpy(np.asarray(masks, dtype=np.float32))
    a = torch.tensor(actions)
    old = torch.tensor(logps)
    adv_t = torch.tensor(advs, dtype=torch.float32)
    adv_t = (adv_t - adv_t.mean()) / (adv_t.std() + 1e-8)
    ret_t = torch.tensor(rets, dtype=torch.float32)
    total = len(actions)
    stats = {"samples": float(total), "entropy": 0.0, "value_loss": 0.0}
    for _ in range(settings.epochs):
        order = torch.randperm(total)
        for start in range(0, total, settings.batch):
            pick = order[start : start + settings.batch]
            dist = torch.distributions.Categorical(logits=model.logits(o[pick], m[pick]))
            ratio = torch.exp(dist.log_prob(a[pick]) - old[pick])
            gain = torch.min(ratio * adv_t[pick], torch.clamp(ratio, 1 - settings.clip, 1 + settings.clip) * adv_t[pick])
            value_loss = (model.worth(o[pick]) - ret_t[pick]).pow(2).mean()
            entropy = dist.entropy().mean()
            loss = -gain.mean() + settings.value * value_loss - settings.entropy * entropy
            optimizer.zero_grad()
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), settings.grad)
            optimizer.step()
            stats["entropy"] = float(entropy)
            stats["value_loss"] = float(value_loss)
    return stats


def rollout(envs: ShadeEnvs, model: ShadePolicy, settings: Settings, state: dict[str, Any]) -> tuple[list[Trail], list[dict[str, Any]]]:
    rows: list[list[Any]] = state["rows"]
    epochs: list[int] = state["epochs"]
    live: dict[tuple[int, int, int], Trail] = state["live"]
    done_trails: list[Trail] = []
    episodes: list[dict[str, Any]] = []
    for _ in range(settings.horizon):
        choices: list[list[int]] = []
        acted: dict[int, list[Trail]] = {}
        if rows:
            obs, masks, actions, logps, values = sample(model, rows)
            for index, row in enumerate(rows):
                key = (row[0], epochs[row[0]], row[1])
                trail = live.setdefault(key, Trail())
                trail.obs.append(obs[index])
                trail.masks.append(masks[index])
                trail.actions.append(int(actions[index]))
                trail.logps.append(float(logps[index]))
                trail.values.append(float(values[index]))
                acted.setdefault(row[0], []).append(trail)
                choices.append([row[0], row[1], int(actions[index])])
        reply = envs.ask({"op": "step", "choices": choices})
        for env, trails in acted.items():
            for trail in trails:
                trail.rewards.append(float(reply["rewards"][env]))
        episodes += reply["episodes"]
        next_rows: list[list[Any]] = reply["agents"]
        standing = {(row[0], row[1]) for row in next_rows}
        for env, finished in enumerate(reply["done"]):
            if finished:
                epochs[env] += 1
        for key in list(live):
            env, epoch, minion = key
            if epoch != epochs[env] or (env, minion) not in standing:
                trail = live.pop(key)
                trail.ended = True
                done_trails.append(trail)
        rows = next_rows
    if rows:
        obs = np.asarray([row[2] for row in rows], dtype=np.float32)
        with torch.no_grad():
            tails = model.worth(torch.from_numpy(obs)).numpy()
        for index, row in enumerate(rows):
            trail = live.get((row[0], epochs[row[0]], row[1]))
            if trail is not None:
                trail.tail = float(tails[index])
    cut: list[Trail] = []
    for key, trail in list(live.items()):
        cut.append(trail)
        live[key] = Trail()
    state["rows"] = rows
    return done_trails + cut, episodes


def describe(episodes: list[dict[str, Any]]) -> str:
    if not episodes:
        return "episodes 0"
    called = sum(e["called"] for e in episodes) or 1
    deaths = sum(e["heroDeaths"] for e in episodes)
    return f"episodes {len(episodes)} dmg/shade {sum(e['damage'] for e in episodes) / called:.1f} kills/shade {sum(e['kills'] for e in episodes) / called:.3f} hero deaths {deaths / len(episodes):.2f}"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--run", default="shade-pilot")
    parser.add_argument("--seconds", type=float, default=540)
    parser.add_argument("--export", default="")
    parser.add_argument("--seed", type=int, default=1)
    args = parser.parse_args()
    settings = Settings()
    folder = RUNS / args.run
    folder.mkdir(parents=True, exist_ok=True)
    latest = folder / "latest.pt"
    envs = ShadeEnvs()
    try:
        hello = envs.ask({"op": "hello"})
        model = ShadePolicy(hello["obs"], hello["actions"], settings.width)
        optimizer = torch.optim.Adam(model.parameters(), lr=settings.lr)
        updates = 0
        if latest.exists():
            saved = torch.load(latest, map_location="cpu", weights_only=False)
            if saved["fingerprint"] != hello["fingerprint"]:
                raise RuntimeError(f"{latest} was trained for shade contract {saved['fingerprint']}")
            model.load_state_dict(saved["model"])
            optimizer.load_state_dict(saved["optimizer"])
            updates = int(saved["updates"])
        if args.export:
            export(model, hello["fingerprint"], Path(args.export))
            print(f"exported update {updates} to {args.export}", flush=True)
            return
        torch.manual_seed(args.seed + updates)
        reply = envs.ask({"op": "reset", "envs": settings.envs, "seed": args.seed * 1_000_000 + updates * settings.envs})
        state: dict[str, Any] = {"rows": reply["agents"], "epochs": [0] * settings.envs, "live": {}}
        began = time.time()
        while time.time() - began < args.seconds:
            tick = time.time()
            trails, episodes = rollout(envs, model, settings, state)
            stats = update(model, optimizer, settings, trails)
            updates += 1
            print(f"update {updates} | {stats['samples'] / (time.time() - tick):.0f} dec/s | {describe(episodes)} | entropy {stats['entropy']:.2f} vloss {stats['value_loss']:.3f}", flush=True)
            torch.save({"model": model.state_dict(), "optimizer": optimizer.state_dict(), "updates": updates, "fingerprint": hello["fingerprint"]}, latest)
    finally:
        envs.close()


if __name__ == "__main__":
    main()
