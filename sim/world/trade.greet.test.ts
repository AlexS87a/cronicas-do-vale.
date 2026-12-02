import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content, TalkDef } from '../content/types.ts';
import { veiled } from '../identify.ts';
import { generateItem } from '../items.ts';
import { createRng } from '../rng.ts';
import { closeService, meetNpc } from './trade.ts';
import type { ItemInstance, NpcState, World, WorldEvent } from './types.ts';

const content: Content = loadContent();
const VISITS: number = 80;

interface Setup {
  readonly hero: string;
  readonly level: number;
  readonly gold: number;
  readonly filled: number;
  readonly veiledItems: number;
}

const PLAIN: Setup = { hero: 'man', level: 10, gold: 500, filled: 0, veiledItems: 0 };

function item(uid: number, rarity: string): ItemInstance {
  return must(generateItem(content, createRng(uid), uid, 5, null, rarity), 'item');
}

function traderIn(world: World): NpcState {
  return must(
    world.npcs.find((npc: NpcState): boolean => npc.def.service === 'vendor'),
    'trader',
  );
}

function linesOf(world: World, talkId: string): readonly string[] {
  return must(
    traderIn(world).def.talks.find((talk: TalkDef): boolean => talk.id === talkId),
    talkId,
  ).lines;
}

function visits(setup: Setup, seed: number): { readonly world: World; readonly said: readonly string[] } {
  const world: World = worldIn(content, content.world.town, seed);
  const npc: NpcState = traderIn(world);
  world.player.hero = setup.hero;
  world.player.level = setup.level;
  world.player.gold = setup.gold;
  world.player.inventory.fill(null);
  for (let index: number = 0; index < setup.filled; index += 1) world.player.inventory[index] = item(100 + index, 'common');
  for (let index: number = 0; index < setup.veiledItems; index += 1) world.player.inventory[setup.filled + index] = veiled(content, item(200 + index, 'rare'));
  world.player.pos = { x: npc.pos.x, z: npc.pos.z };
  const said: string[] = [];
  for (let visit: number = 0; visit < VISITS; visit += 1) {
    world.events = [];
    meetNpc(world, npc);
    closeService(world);
    const barks: WorldEvent[] = world.events.filter((event: WorldEvent): boolean => event.type === 'bark');
    assert.equal(barks.length, 1);
    for (const event of barks) if (event.type === 'bark') said.push(event.line.id);
  }
  return { world, said };
}

void test('the trader never greets with the same line twice in a row and uses every everyday line', (): void => {
  const { world, said } = visits(PLAIN, 3);
  for (let index: number = 1; index < said.length; index += 1) assert.notEqual(said[index], said[index - 1]);
  assert.deepEqual(new Set(said), new Set(linesOf(world, 'warden_trader_talk')));
});

void test('the trader remarks on an empty purse, and never on a full one', (): void => {
  const broke = visits({ ...PLAIN, gold: 10 }, 4);
  const lines: readonly string[] = linesOf(broke.world, 'warden_trader_broke_talk');
  assert.ok(broke.said.some((id: string): boolean => lines.includes(id)));
  const rich = visits({ ...PLAIN, gold: 5000 }, 4);
  assert.ok(!rich.said.some((id: string): boolean => lines.includes(id)));
  assert.ok(rich.said.some((id: string): boolean => linesOf(rich.world, 'warden_trader_rich_talk').includes(id)));
});

void test('the trader notices a full bag and an item nobody has read', (): void => {
  const { world, said } = visits({ ...PLAIN, filled: content.player.inventorySize - 3, veiledItems: 1 }, 5);
  assert.ok(said.some((id: string): boolean => linesOf(world, 'warden_trader_bag_talk').includes(id)));
  assert.ok(said.some((id: string): boolean => linesOf(world, 'warden_trader_unread_talk').includes(id)));
});

void test('the trader speaks to a wight as a wight and to a newcomer as a newcomer', (): void => {
  const wight = visits({ ...PLAIN, hero: 'wight_woman' }, 6);
  assert.ok(wight.said.includes('warden_trader_wight_woman'));
  assert.ok(!wight.said.includes('warden_trader_wight_man'));
  const man = visits({ ...PLAIN, level: 1 }, 6);
  assert.ok(!man.said.some((id: string): boolean => id.startsWith('warden_trader_wight')));
  assert.ok(man.said.includes('warden_trader_fresh'));
  assert.ok(!man.said.includes('warden_trader_deep'));
});
