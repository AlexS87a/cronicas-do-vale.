import assert from 'node:assert/strict';
import { test } from 'node:test';
import { worldIn } from '../../test/support.ts';
import { roadWorld, roadZone } from '../../test/road-support.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import type { NavGrid } from '../nav/grid.ts';
import { moveWithCollision } from '../nav/grid.ts';
import { isDashing, passesThrough } from './dash.ts';
import type { Strides } from './movement.ts';
import { MOVEMENT, separateActors } from './movement.ts';
import { spawnPacks } from './monsters.ts';
import { heroShare, pushShare, steadiness } from './poise.ts';
import { stepWorld } from './step.ts';
import type { Actor, ActorState, MonsterState, PlayerState, World } from './types.ts';

const CROWD = { count: 60, centre: { x: 10, z: 10 }, spread: 3, seed: 5, calls: 20, dt: 1 / 60 } as const;
const ZONE = { id: 'under_hall', seed: 7, steps: 90, dt: 1 / 30 } as const;

interface Budget {
  readonly dt: number;
  readonly strides: Strides;
  readonly left: Map<ActorState, number>;
}

function movable(actor: Actor): boolean {
  return actor.motion !== 'still' && !isDashing(actor) && steadiness(actor) > 0;
}

function yieldTo(grid: NavGrid, budget: Budget, actor: ActorState, wanted: number, awayX: number, awayZ: number): void {
  if (actor.motion !== 'stride') {
    moveWithCollision(grid, actor.pos, awayX * wanted, awayZ * wanted);
    return;
  }
  const step: Vec2 = budget.strides.get(actor) ?? { x: 0, z: 0 };
  const length: number = Math.hypot(step.x, step.z);
  if (length <= MOVEMENT.arrive) return;
  const into: number = -(step.x * awayX + step.z * awayZ) / length;
  if (into <= 0) return;
  const left: number = budget.left.get(actor) ?? length;
  if (into <= MOVEMENT.glance) {
    const shed: number = Math.min(wanted, into * left);
    budget.left.set(actor, left - shed / into);
    moveWithCollision(grid, actor.pos, awayX * shed, awayZ * shed);
    return;
  }
  const back: number = Math.min(wanted / into, left);
  budget.left.set(actor, left - back);
  moveWithCollision(grid, actor.pos, (-step.x / length) * back, (-step.z / length) * back);
}

function pushApart(grid: NavGrid, a: Actor, b: Actor, shareA: number, budget: Budget): void {
  const aMoves: boolean = movable(a);
  const bMoves: boolean = movable(b);
  if (!aMoves && !bMoves) return;
  const dx: number = b.pos.x - a.pos.x;
  const dz: number = b.pos.z - a.pos.z;
  const gap: number = Math.hypot(dx, dz);
  const overlap: number = a.radius + b.radius - gap;
  if (overlap <= 0) return;
  const nx: number = gap > MOVEMENT.arrive ? dx / gap : 1;
  const nz: number = gap > MOVEMENT.arrive ? dz / gap : 0;
  const share: number = !bMoves ? 1 : !aMoves ? 0 : shareA;
  if (share > 0) yieldTo(grid, budget, a, overlap * share, -nx, -nz);
  if (share < 1) yieldTo(grid, budget, b, overlap * (1 - share), nx, nz);
}

function apart(a: Actor, b: Actor): boolean {
  const reach: number = a.radius + b.radius;
  return Math.abs(b.pos.x - a.pos.x) >= reach || Math.abs(b.pos.z - a.pos.z) >= reach;
}

function separateEveryPair(world: World, dt: number, strides: Strides): void {
  const living: MonsterState[] = world.monsters.filter((monster: MonsterState): boolean => monster.alive && !passesThrough(monster));
  const budget: Budget = { dt, strides, left: new Map<ActorState, number>() };
  const heroes: PlayerState[] = world.heroes.filter((hero: PlayerState): boolean => hero.alive && !passesThrough(hero));
  for (let pass: number = 0; pass < MOVEMENT.separationPasses; pass += 1) {
    living.forEach((a: MonsterState, first: number): void => {
      for (const b of living.slice(first + 1)) if (!apart(a, b)) pushApart(world.grid, a, b, pushShare(a, b), budget);
      for (const hero of heroes) if (!apart(hero, a)) pushApart(world.grid, hero, a, heroShare(a), budget);
    });
    heroes.forEach((a: PlayerState, first: number): void => {
      for (const b of heroes.slice(first + 1)) if (!apart(a, b)) pushApart(world.grid, a, b, MOVEMENT.heroPairShare, budget);
    });
  }
}

function places(world: World): Vec2[] {
  return [...world.monsters, ...world.heroes].map((actor: Actor): Vec2 => ({ x: actor.pos.x, z: actor.pos.z }));
}

function crowd(): World {
  const world: World = roadWorld(roadZone({ tiles: ['wwwwwwww', 'wwwwwwww', 'wwwwwwww', 'wwwwwwww', 'wwwwwwww', 'wwwwwwww'] }));
  world.zone = { ...world.zone, packs: [{ x: CROWD.centre.x, z: CROWD.centre.z, members: [{ monster: 'mended', count: CROWD.count, mods: [] }], when: [] }] };
  spawnPacks(world);
  let state: number = CROWD.seed;
  const next = (): number => {
    state = (state * 1103515245 + 12345) % 2 ** 31;
    return state / 2 ** 31 - 0.5;
  };
  world.monsters.forEach((monster: MonsterState, index: number): void => {
    monster.pos = { x: CROWD.centre.x + next() * CROWD.spread, z: CROWD.centre.z + next() * CROWD.spread };
    monster.motion = index % 3 === 0 ? 'stride' : 'knocked';
  });
  world.player.pos = { x: CROWD.centre.x, z: CROWD.centre.z };
  return world;
}

function stridesOf(world: World): Strides {
  return new Map<ActorState, Vec2>(world.monsters.filter((monster: MonsterState): boolean => monster.motion === 'stride').map((monster: MonsterState): [ActorState, Vec2] => [monster, { x: 0.05, z: -0.03 }]));
}

void test('separating a dense crowd through the grid moves every body exactly as checking every pair does', (): void => {
  const reference: World = crowd();
  const grid: World = crowd();
  assert.deepEqual(places(grid), places(reference));
  for (let call: number = 0; call < CROWD.calls; call += 1) {
    separateEveryPair(reference, CROWD.dt, stridesOf(reference));
    separateActors(grid, CROWD.dt, stridesOf(grid));
    assert.deepEqual(places(grid), places(reference), `call ${call}`);
  }
  assert.notDeepEqual(places(grid), places(crowd()));
});

void test('in a real zone stepped alike, one separation through the grid moves every body exactly as checking every pair does', (): void => {
  const content: Content = loadContent();
  const reference: World = worldIn(content, ZONE.id, ZONE.seed);
  const grid: World = worldIn(content, ZONE.id, ZONE.seed);
  for (let step: number = 0; step < ZONE.steps; step += 1) {
    stepWorld(reference, [], ZONE.dt);
    stepWorld(grid, [], ZONE.dt);
    assert.deepEqual(places(grid), places(reference), `before separating at step ${step}`);
    separateEveryPair(reference, ZONE.dt, new Map<ActorState, Vec2>());
    separateActors(grid, ZONE.dt, new Map<ActorState, Vec2>());
    assert.deepEqual(places(grid), places(reference), `step ${step}`);
  }
});
