import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content, RarityDef } from '../content/types.ts';
import { goodFind, veiled } from '../identify.ts';
import { generateItem } from '../items.ts';
import { createRng } from '../rng.ts';
import { stepWorld } from './step.ts';
import type { ItemInstance, NpcState, World, WorldEvent } from './types.ts';

const shipped: Content = loadContent();
const content: Content = { ...shipped, world: { ...shipped.world, start: shipped.world.town } };
const DT: number = 1 / 60;
const ROUNDS: number = 40;

function appraiserIn(world: World): NpcState {
  return must(
    world.npcs.find((npc: NpcState): boolean => npc.def.service === 'identify'),
    'appraiser',
  );
}

function goodHidden(uid: number): ItemInstance {
  const rarity: RarityDef = must(
    content.rarities.find((candidate: RarityDef): boolean => candidate.powers),
    'rarity with powers',
  );
  const item: ItemInstance = must(generateItem(content, createRng(uid), uid, 10, null, rarity.id), 'item');
  assert.equal(goodFind(content, item), true);
  return veiled(content, item);
}

function remarksOver(seed: number): string[] {
  const world: World = worldIn(content, content.world.town, seed);
  const npc: NpcState = appraiserIn(world);
  world.player.pos = { x: npc.pos.x, z: npc.pos.z };
  world.service = { kind: 'identify', owner: npc.def.id, anchor: { x: npc.pos.x, z: npc.pos.z } };
  const said: string[] = [];
  for (let round: number = 0; round < ROUNDS; round += 1) {
    world.player.inventory.fill(null);
    world.player.inventory[0] = goodHidden(9000 + round);
    world.player.gold = 1000000;
    const events: WorldEvent[] = stepWorld(world, [{ type: 'trade', action: { type: 'identify', place: 'bag', index: 0 } }], DT);
    for (const event of events) if (event.type === 'bark' && event.speaker === npc.def.id) said.push(event.line.id);
  }
  return said;
}

void test('the appraiser has more than one line for a good find', (): void => {
  const npc: NpcState = appraiserIn(worldIn(content, content.world.town, 1));
  assert.ok((npc.def.remarks.good_find ?? []).length > 1);
});

void test('the appraiser never says the same good-find line twice in a row and uses every one', (): void => {
  const said: string[] = remarksOver(7);
  assert.equal(said.length, ROUNDS);
  for (let index: number = 1; index < said.length; index += 1) assert.notEqual(said[index], said[index - 1]);
  const lines: readonly string[] = appraiserIn(worldIn(content, content.world.town, 1)).def.remarks.good_find ?? [];
  assert.deepEqual(new Set(said), new Set(lines));
});
