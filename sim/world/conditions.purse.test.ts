import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Condition, Content } from '../content/types.ts';
import { veiled } from '../identify.ts';
import { generateItem } from '../items.ts';
import { createRng } from '../rng.ts';
import { holds } from './conditions.ts';
import { createWorld } from './create.ts';
import type { ItemInstance, World } from './types.ts';

const content: Content = loadContent();

function item(uid: number, rarity: string = 'common'): ItemInstance {
  return must(generateItem(content, createRng(uid), uid, 5, null, rarity), 'item');
}

void test('a gold condition holds from its amount up', (): void => {
  const world: World = createWorld(content, { seed: 1, save: null });
  const rich: Condition = { type: 'gold', atLeast: 3000, not: false };
  world.player.gold = 2999;
  assert.equal(holds(world, rich), false);
  assert.equal(holds(world, { ...rich, not: true }), true);
  world.player.gold = 3000;
  assert.equal(holds(world, rich), true);
});

void test('a bag condition holds once the bag has no more free slots than it allows', (): void => {
  const world: World = createWorld(content, { seed: 1, save: null });
  const full: Condition = { type: 'bag', freeAtMost: 3, not: false };
  world.player.inventory.fill(null);
  assert.equal(holds(world, full), false);
  world.player.inventory.fill(item(1), 0, world.player.inventory.length - 4);
  assert.equal(holds(world, full), false);
  world.player.inventory[world.player.inventory.length - 4] = item(2);
  assert.equal(holds(world, full), true);
});

void test('an unidentified condition counts only veiled items in the bag', (): void => {
  const world: World = createWorld(content, { seed: 1, save: null });
  const unread: Condition = { type: 'unidentified', atLeast: 1, not: false };
  world.player.inventory.fill(null);
  world.player.inventory[0] = item(3);
  assert.equal(holds(world, unread), false);
  world.player.inventory[1] = veiled(content, item(4, 'rare'));
  assert.equal(holds(world, unread), true);
});
