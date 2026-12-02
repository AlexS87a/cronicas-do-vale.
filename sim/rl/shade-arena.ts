import type { Content, MonsterDef, SkillDef } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import { distance } from '../math.ts';
import type { Rng } from '../rng.ts';
import { createRng } from '../rng.ts';
import { spawnPackNear } from '../world/monsters.ts';
import type { MinionState } from '../world/minion-types.ts';
import { stepWorld } from '../world/step.ts';
import type { Command, MonsterState, PlayerState, World, WorldEvent } from '../world/types.ts';
import { ARENA, arenaPool, emptyArena, spawnSpot } from './arena.ts';
import { RL } from './contract.ts';
import { hostileMonster } from './observe.ts';
import { SHADE_RL } from './shade-contract.ts';
import type { ShadeIntent, ShadeSight } from './shade-mind.ts';
import { intentOf, mindBrain, seeShade } from './shade-mind.ts';

export const SHADE_ARENA = {
  waves: 3,
  timeLimit: 45,
  waveGap: 2,
  levels: { min: 3, max: 14 },
  packSize: { min: 3, max: 6 },
  kinds: { min: 1, max: 2 },
  basicSlot: ARENA.basicSlot,
  callSlot: 2,
  rollSlot: ARENA.rollSlot,
  benchSeed: 6007,
  reward: { damage: 1, kill: 1, heroHurt: 1, heroDeath: 3 },
} as const;

export type ShadeOutcome = 'running' | 'won' | 'died' | 'timeout';

export interface ShadeTally {
  called: number;
  shadeSeconds: number;
  damage: number;
  share: number;
  kills: number;
  heroDamage: number;
  heroDeaths: number;
  foes: number;
}

export interface ShadeArena {
  readonly world: World;
  readonly rng: Rng;
  readonly pool: readonly MonsterDef[];
  readonly call: SkillDef;
  readonly mind: Map<number, ShadeIntent>;
  readonly sights: Map<number, ShadeSight>;
  readonly lives: Map<number, number>;
  readonly tally: ShadeTally;
  readonly start: number;
  wave: number;
  nextWaveAt: number | null;
  outcome: ShadeOutcome;
}

export interface ShadeAgent {
  readonly minionId: number;
  readonly obs: Float32Array;
  readonly mask: Uint8Array;
}

export interface ShadeStep {
  readonly reward: number;
  readonly done: boolean;
  readonly events: readonly WorldEvent[];
}

export function callSkills(content: Content): SkillDef[] {
  return [...content.skills.values()].filter((skill: SkillDef): boolean => skill.delivery.type === 'summon' && skill.manaCost > 0 && content.minions.has(skill.delivery.minion));
}

function emptyTally(): ShadeTally {
  return { called: 0, shadeSeconds: 0, damage: 0, share: 0, kills: 0, heroDamage: 0, heroDeaths: 0, foes: 0 };
}

function pick<T>(rng: Rng, list: readonly T[]): T | null {
  return list.length === 0 ? null : (list[rng.int(0, list.length - 1)] ?? null);
}

function spawnWave(arena: ShadeArena): void {
  const world: World = arena.world;
  const at: Vec2 = spawnSpot(world, arena.rng);
  const kinds: number = arena.rng.int(SHADE_ARENA.kinds.min, SHADE_ARENA.kinds.max);
  const size: number = arena.rng.int(SHADE_ARENA.packSize.min, SHADE_ARENA.packSize.max);
  const spawned: MonsterState[] = [];
  for (let kind: number = 0; kind < kinds; kind += 1) {
    const def: MonsterDef | null = pick(arena.rng, arena.pool);
    if (def !== null) spawned.push(...spawnPackNear(world, def.id, Math.max(1, Math.round(size / kinds)), at));
  }
  const friendly: ReadonlySet<MonsterState> = new Set<MonsterState>(spawned.filter((monster: MonsterState): boolean => !hostileMonster(world, monster)));
  world.monsters = world.monsters.filter((monster: MonsterState): boolean => !friendly.has(monster));
  for (const monster of spawned) {
    if (friendly.has(monster)) continue;
    monster.aggro = true;
    arena.lives.set(monster.id, monster.maxLife);
    arena.tally.foes += 1;
  }
  arena.wave += 1;
  arena.nextWaveAt = null;
}

export function createShadeArena(content: Content, seed: number): ShadeArena {
  const rng: Rng = createRng(seed);
  const call: SkillDef | null = pick(rng, callSkills(content));
  if (call === null) throw new Error('no skill calls minions, so shades have nothing to learn');
  const level: number = rng.int(SHADE_ARENA.levels.min, SHADE_ARENA.levels.max);
  const world: World = emptyArena(content, seed, level);
  const bar: (string | null)[] = Array.from({ length: RL.slots }, (): string | null => null);
  bar[SHADE_ARENA.basicSlot] = content.player.skillBook[0]?.skill ?? null;
  bar[SHADE_ARENA.rollSlot] = content.player.skillBook[1]?.skill ?? null;
  bar[SHADE_ARENA.callSlot] = call.id;
  const weapons: string[] = [...content.itemBases.values()].filter((base): boolean => base.slot === 'weapon').map((base): string => base.id);
  stepWorld(world, [{ type: 'bench', hero: { seed: SHADE_ARENA.benchSeed + seed, level, weapon: pick(rng, weapons), bar } }], RL.tick);
  const arena: ShadeArena = { world, rng, pool: arenaPool(content), call, mind: new Map<number, ShadeIntent>(), sights: new Map<number, ShadeSight>(), lives: new Map<number, number>(), tally: emptyTally(), start: world.time, wave: 0, nextWaveAt: null, outcome: 'running' };
  world.minionBrain = mindBrain(arena.mind);
  spawnWave(arena);
  return arena;
}

function standingShades(world: World): MinionState[] {
  return world.minions.filter((minion: MinionState): boolean => minion.ownerId === world.player.id && minion.timeLeft > 0 && minion.age >= minion.def.rise);
}

export function shadeAgents(arena: ShadeArena): ShadeAgent[] {
  arena.sights.clear();
  if (arena.outcome !== 'running') return [];
  return standingShades(arena.world).map((minion: MinionState): ShadeAgent => {
    const sight: ShadeSight = seeShade(arena.world, minion);
    arena.sights.set(minion.id, sight);
    return { minionId: minion.id, obs: sight.obs, mask: sight.mask };
  });
}

function foes(world: World): MonsterState[] {
  return world.monsters.filter((monster: MonsterState): boolean => monster.alive && hostileMonster(world, monster));
}

export function heroCommands(arena: ShadeArena): Command[] {
  const world: World = arena.world;
  const hero: PlayerState = world.player;
  if (!hero.alive || hero.action !== null) return [];
  const nearest: MonsterState | undefined = foes(world).toSorted((one: MonsterState, other: MonsterState): number => distance(hero.pos, one.pos) - distance(hero.pos, other.pos))[0];
  if (nearest === undefined) return [];
  const ready: boolean = (hero.cooldowns[arena.call.id] ?? 0) <= 0 && hero.mana >= arena.call.manaCost;
  if (ready && distance(hero.pos, nearest.pos) <= arena.call.engageRange) return [{ type: 'skill', slot: SHADE_ARENA.callSlot, aim: { x: nearest.pos.x, z: nearest.pos.z }, targetId: nearest.id }];
  if (hero.intent.type === 'attack') return [];
  return [{ type: 'skill', slot: SHADE_ARENA.basicSlot, aim: { x: nearest.pos.x, z: nearest.pos.z }, targetId: nearest.id }];
}

function shadeSkill(world: World, skill: SkillDef): boolean {
  return world.minions.some((minion: MinionState): boolean => minion.attack === skill);
}

export function lifeBefore(world: World): Map<number, number> {
  return new Map<number, number>([[world.player.id, Math.max(0, world.player.life)], ...world.monsters.map((monster: MonsterState): [number, number] => [monster.id, Math.max(0, monster.life)])]);
}

function taken(left: Map<number, number>, targetId: number, amount: number): number {
  const before: number = left.get(targetId) ?? amount;
  const dealt: number = Math.min(amount, before);
  left.set(targetId, before - dealt);
  return dealt;
}

export function shadeReward(arena: ShadeArena, events: readonly WorldEvent[], before: ReadonlyMap<number, number>): number {
  const world: World = arena.world;
  const weights = SHADE_ARENA.reward;
  const left: Map<number, number> = new Map<number, number>(before);
  let reward: number = 0;
  for (const event of events) {
    if (event.type === 'minion_rise') arena.tally.called += 1;
    if (event.type === 'death' && event.team === 'player' && event.actorId === world.player.id) {
      arena.tally.heroDeaths += 1;
      reward -= weights.heroDeath;
    }
    if (event.type !== 'damage') continue;
    const dealt: number = taken(left, event.targetId, event.amount);
    if (event.targetId === world.player.id) {
      arena.tally.heroDamage += dealt;
      reward -= (weights.heroHurt * dealt) / Math.max(world.player.maxLife, 1);
      continue;
    }
    if (event.targetTeam !== 'monster' || !shadeSkill(world, event.skill)) continue;
    const life: number = arena.lives.get(event.targetId) ?? dealt;
    const share: number = dealt / Math.max(life, 1);
    arena.tally.damage += dealt;
    arena.tally.share += share;
    reward += weights.damage * share;
    if (event.killed) {
      arena.tally.kills += 1;
      reward += weights.kill;
    }
  }
  return reward;
}

function settle(arena: ShadeArena): void {
  const world: World = arena.world;
  if (!world.player.alive) arena.outcome = 'died';
  else if (foes(world).length === 0 && arena.nextWaveAt === null) {
    if (arena.wave >= SHADE_ARENA.waves) arena.outcome = 'won';
    else arena.nextWaveAt = world.time + SHADE_ARENA.waveGap;
  }
  else if (arena.nextWaveAt !== null && world.time >= arena.nextWaveAt) spawnWave(arena);
  if (arena.outcome === 'running' && world.time - arena.start >= SHADE_ARENA.timeLimit) arena.outcome = 'timeout';
}

export function stepShadeArena(arena: ShadeArena, choices: ReadonlyMap<number, number>): ShadeStep {
  const world: World = arena.world;
  for (const [minionId, sight] of arena.sights) {
    const minion: MinionState | undefined = world.minions.find((one: MinionState): boolean => one.id === minionId);
    if (minion !== undefined) arena.mind.set(minionId, intentOf(minion, sight, choices.get(minionId) ?? 0));
  }
  for (const id of arena.mind.keys()) if (!world.minions.some((minion: MinionState): boolean => minion.id === id)) arena.mind.delete(id);
  const events: WorldEvent[] = [];
  let reward: number = 0;
  for (let tick: number = 0; tick < SHADE_RL.decideTicks && arena.outcome === 'running'; tick += 1) {
    const before: Map<number, number> = lifeBefore(world);
    const happened: WorldEvent[] = stepWorld(world, tick === 0 ? heroCommands(arena) : [], RL.tick);
    events.push(...happened);
    arena.tally.shadeSeconds += standingShades(world).length * RL.tick;
    reward += shadeReward(arena, happened, before);
    settle(arena);
  }
  return { reward, done: arena.outcome !== 'running', events };
}
