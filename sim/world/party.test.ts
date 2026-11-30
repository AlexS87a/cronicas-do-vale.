import assert from 'node:assert/strict';
import { test } from 'node:test';
import { place } from '../../test/arena-support.ts';
import { dummy, offset, shapeArena } from '../../test/shape-support.ts';
import type { Vec2 } from '../math.ts';
import { kill } from './combat.ts';
import { pickUp } from './finds.ts';
import { dropOnGround } from './ground.ts';
import { partyLifeTimes, partyMembers } from './party.ts';
import { joinParty } from './party-join.ts';
import type { GroundItem, MonsterState, PlayerState, World, WorldEvent } from './types.ts';

const FALL: Vec2 = { x: 0, z: 1 };

function xpOf(events: readonly WorldEvent[], hero: number): number {
  return events.reduce((sum: number, event: WorldEvent): number => (event.type === 'xp' && event.hero === hero ? sum + event.amount : sum), 0);
}

function wealthy(monster: MonsterState): MonsterState {
  return { ...monster, def: { ...monster.def, loot: { ...monster.def.loot, goldChance: 1, itemChance: 0 } } };
}

void test('a solo world has no party, and its one hero is the only member', (): void => {
  const world: World = shapeArena([]);
  assert.equal(world.party, null);
  assert.deepEqual(partyMembers(world), [world.player]);
  assert.equal(partyLifeTimes(world), 1);
});

void test('every party member near a kill gets its experience with the party bonus, and a member far away gets none', (): void => {
  const solo: World = shapeArena([]);
  kill(solo, dummy(solo, offset(0, 4)), FALL);
  const alone: number = xpOf(solo.events, solo.player.id);
  const world: World = shapeArena([]);
  const near: PlayerState = joinParty(world, null, offset(-3, 0));
  const far: PlayerState = joinParty(world, null, offset(world.content.world.party.range + 20, 0));
  kill(world, dummy(world, offset(0, 4)), FALL, near.id);
  const shared: number = xpOf(world.events, world.player.id);
  assert.ok(alone > 0);
  assert.ok(shared >= alone);
  assert.equal(xpOf(world.events, near.id), shared);
  assert.equal(near.xp, shared);
  assert.equal(xpOf(world.events, far.id), 0);
  assert.equal(far.xp, 0);
  assert.equal(near.kills, 1);
});

void test('a fallen member gets no experience from a kill beside it', (): void => {
  const world: World = shapeArena([]);
  const fallen: PlayerState = joinParty(world, null, offset(-2, 0));
  fallen.alive = false;
  kill(world, dummy(world, offset(0, 4)), FALL);
  assert.equal(fallen.xp, 0);
  assert.ok(world.player.xp > 0);
});

void test('each member near a kill is rolled its own drop, and only that member can pick it up', (): void => {
  const world: World = shapeArena([]);
  const second: PlayerState = joinParty(world, null, offset(-3, 0));
  kill(world, wealthy(dummy(world, offset(0, 4))), FALL, second.id);
  const owners: readonly (number | undefined)[] = world.ground.map((ground: GroundItem): number | undefined => ground.owner);
  assert.deepEqual(new Set(owners), new Set([world.player.id, second.id]));
  assert.equal(owners.length, 2);
  const theirs: GroundItem | undefined = world.ground.find((ground: GroundItem): boolean => ground.owner === second.id);
  assert.ok(theirs !== undefined && theirs.content.kind === 'gold');
  const goldBefore: number = world.player.gold;
  pickUp(world, theirs, world.player);
  assert.equal(world.player.gold, goldBefore);
  assert.ok(world.ground.includes(theirs));
  pickUp(world, theirs, second);
  assert.ok(second.gold > 0);
  assert.ok(!world.ground.includes(theirs));
});

void test('the tailwind is fed only the first hero\'s own share of a party kill, since its windfall pays that hero', (): void => {
  const solo: World = shapeArena([]);
  kill(solo, wealthy(dummy(solo, offset(0, 4))), FALL);
  const world: World = shapeArena([]);
  const second: PlayerState = joinParty(world, null, offset(-3, 0));
  kill(world, wealthy(dummy(world, offset(0, 4))), FALL, second.id);
  assert.equal(world.player.tailwind.xp, xpOf(world.events, world.player.id));
  const own: number = world.ground.reduce((sum: number, ground: GroundItem): number => (ground.owner === world.player.id && ground.content.kind === 'gold' ? sum + ground.content.amount : sum), 0);
  assert.equal(world.player.tailwind.gold, own);
  assert.ok(world.player.tailwind.gold > 0);
  assert.ok(world.player.tailwind.xp >= solo.player.tailwind.xp);
});

void test('a solo world drops loot anyone can pick up, as before', (): void => {
  const world: World = shapeArena([]);
  kill(world, wealthy(dummy(world, offset(0, 4))), FALL);
  assert.equal(world.ground.length, 1);
  assert.equal(world.ground[0]?.owner, undefined);
  const free: GroundItem = dropOnGround(world, offset(1, 1), { kind: 'gold', amount: 5 });
  assert.equal(free.owner, undefined);
});

void test('monsters that rise in a party world have more life for each extra member', (): void => {
  const solo: World = shapeArena([]);
  const alone: MonsterState = place(solo, 'test_shambler', offset(0, 6));
  const world: World = shapeArena([]);
  joinParty(world, null, offset(-3, 0));
  assert.equal(partyLifeTimes(world), 1 + world.content.world.party.lifePerMember);
  const together: MonsterState = place(world, 'test_shambler', offset(0, 6));
  assert.equal(together.maxLife, Math.round(alone.maxLife * partyLifeTimes(world)));
  assert.equal(together.life, together.maxLife);
});
