import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GroundItem, WorldEvent } from '../world/types.ts';
import { seenBy } from './events.ts';

const ME: number = 1;
const FRIEND: number = 2;

function ground(owner: number | undefined): GroundItem {
  const item: GroundItem = { id: 9, pos: { x: 0, z: 0 }, from: { x: 0, z: 0 }, content: { kind: 'gold', amount: 3 }, find: null, age: 0, kept: false };
  return owner === undefined ? item : { ...item, owner };
}

void test('a member hears their own progress and loot, and never a friend\'s', (): void => {
  const mine: WorldEvent[] = [
    { type: 'xp', hero: ME, amount: 5, reduced: null },
    { type: 'quest_started', hero: ME, quest: 'q' },
    { type: 'drop', ground: ground(ME) },
    { type: 'drop', ground: ground(undefined) },
  ];
  const theirs: WorldEvent[] = [
    { type: 'xp', hero: FRIEND, amount: 5, reduced: null },
    { type: 'item_found', hero: FRIEND, rarity: 'rare' },
    { type: 'tailwind_rise', hero: FRIEND, tier: 2, points: 40 },
    { type: 'flasks_refilled', hero: FRIEND },
    { type: 'pickup', hero: FRIEND, ground: ground(FRIEND) },
    { type: 'drop', ground: ground(FRIEND) },
    { type: 'notice', reason: 'inventory_full', hero: FRIEND },
  ];
  for (const event of mine) assert.ok(seenBy(event, ME, FRIEND), event.type);
  for (const event of theirs) assert.ok(!seenBy(event, ME, FRIEND), event.type);
});

void test('what everyone sees happen stays with every member, a friend\'s level up included', (): void => {
  const shared: WorldEvent[] = [
    { type: 'level_up', hero: FRIEND, level: 3 },
    { type: 'player_respawn', hero: FRIEND },
    { type: 'monster_spawn', monsterId: 7 },
    { type: 'notice', reason: 'no_mana' },
  ];
  for (const event of shared) assert.ok(seenBy(event, ME, FRIEND), event.type);
});

void test('what the sim only ever does for the first hero, such as identifying or upgrading a flask, reaches that hero alone', (): void => {
  const firstOnly: WorldEvent[] = [
    { type: 'item_identified', place: 'bag', index: 0, uid: 5, good: true },
    { type: 'flask_upgraded', flask: 'life', tier: 2 },
    { type: 'run_set', zone: 'under_hall', price: 10 },
  ];
  for (const event of firstOnly) {
    assert.ok(seenBy(event, ME, ME), event.type);
    assert.ok(!seenBy(event, FRIEND, ME), event.type);
  }
});
