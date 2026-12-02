from __future__ import annotations

import json
import struct
from pathlib import Path

import torch

from lost_storm_rl.shade import LENGTH, MAGIC, ShadePolicy, Trail, advantages, export


def test_an_exported_shade_model_carries_its_contract_and_every_policy_layer(tmp_path: Path) -> None:
    model = ShadePolicy(6, 4, 8)
    path = tmp_path / "shade.bin"
    export(model, "abcd1234", path)
    data = path.read_bytes()
    assert data[:4] == MAGIC
    (length,) = LENGTH.unpack(data[4:8])
    header = json.loads(data[8 : 8 + length])
    assert header == {"format": 1, "fingerprint": "abcd1234", "sizes": [6, 8, 8, 4]}
    floats = (len(data) - 8 - length) // 4
    assert floats == 6 * 8 + 8 + 8 * 8 + 8 + 8 * 4 + 4
    first = struct.unpack("<f", data[8 + length : 12 + length])[0]
    assert abs(first - float(model.policy[0].weight[0, 0])) < 1e-6


def test_a_faded_shade_gets_no_value_past_its_end_and_a_cut_one_does() -> None:
    ended = Trail(rewards=[1.0, 1.0], values=[0.0, 0.0], ended=True)
    adv, returns = advantages(ended, 0.5, 1.0)
    assert adv == [1.5, 1.0]
    assert returns == [1.5, 1.0]
    cut = Trail(rewards=[1.0], values=[0.0], ended=False, tail=2.0)
    assert advantages(cut, 0.5, 1.0)[0] == [2.0]


def test_the_policy_never_picks_a_masked_action() -> None:
    model = ShadePolicy(3, 4, 8)
    logits = model.logits(torch.zeros(1, 3), torch.tensor([[0.0, 1.0, 0.0, 0.0]]))
    assert int(logits.argmax()) == 1
