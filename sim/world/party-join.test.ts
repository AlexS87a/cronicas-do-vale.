import assert from 'node:assert/strict';
import { test } from 'node:test';
import { offset, shapeArena } from '../../test/shape-support.ts';
import { dropOnGround } from './ground.ts';
import { partyMembers } from './party.ts';
import { joinParty, leaveParty } from './party-join.ts';
import type { GroundItem, PlayerState, World } from './types.ts';

void test('a hero who joins starts the party, stands where it was placed, and is whole', (): void => {
  const world: World = shapeArena([]);
  const second: PlayerState = joinParty(world, null, offset(-3, 0));
  assert.deepEqual(world.party?.members, [world.player.id, second.id]);
  assert.deepEqual(second.pos, offset(-3, 0));
  assert.equal(second.party, world.player.party);
  assert.equal(second.life, second.maxLife);
  assert.notEqual(second.id, world.player.id);
});

void test('a member who leaves is out of the party and out of the world, and the first hero never leaves', (): void => {
  const world: World = shapeArena([]);
  const second: PlayerState = joinParty(world, null, offset(-3, 0));
  leaveParty(world, second.id);
  leaveParty(world, world.player.id);
  assert.deepEqual(partyMembers(world), [world.player]);
  assert.ok(!world.heroes.includes(second));
});

void test('drops a leaving member still owned are freed for anyone to pick up', (): void => {
  const world: World = shapeArena([]);
  const second: PlayerState = joinParty(world, null, offset(-3, 0));
  const theirs: GroundItem = dropOnGround(world, offset(1, 1), { kind: 'gold', amount: 5 }, second.id);
  const mine: GroundItem = dropOnGround(world, offset(2, 1), { kind: 'gold', amount: 5 }, world.player.id);
  leaveParty(world, second.id);
  assert.equal(theirs.owner, undefined);
  assert.equal(mine.owner, world.player.id);
});
