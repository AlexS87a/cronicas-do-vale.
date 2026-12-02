import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content, TalkDef } from '../content/types.ts';
import type { ServiceKind } from '../content/trade-types.ts';
import { closeService, meetNpc } from './trade.ts';
import type { NpcState, World, WorldEvent } from './types.ts';

const content: Content = loadContent();
const VISITS: number = 80;

interface Greeter {
  readonly service: ServiceKind;
  readonly everyday: string;
}

const GREETERS: readonly Greeter[] = [
  { service: 'porter', everyday: 'warden_porter_packs' },
  { service: 'auction', everyday: 'warden_auctioneer_talk' },
];

function greeterIn(world: World, service: ServiceKind): NpcState {
  return must(
    world.npcs.find((npc: NpcState): boolean => npc.def.service === service),
    service,
  );
}

function linesOf(npc: NpcState, talkId: string): readonly string[] {
  return must(
    npc.def.talks.find((talk: TalkDef): boolean => talk.id === talkId),
    talkId,
  ).lines;
}

function greetings(service: ServiceKind, gold: number, seed: number): { readonly npc: NpcState; readonly said: readonly string[] } {
  const world: World = worldIn(content, content.world.town, seed);
  const npc: NpcState = greeterIn(world, service);
  world.player.hero = 'man';
  world.player.level = 10;
  world.player.gold = gold;
  world.player.inventory.fill(null);
  world.player.pos = { x: npc.pos.x, z: npc.pos.z };
  const said: string[] = [];
  for (let visit: number = 0; visit < VISITS; visit += 1) {
    world.events = [];
    meetNpc(world, npc);
    closeService(world);
    for (const event of world.events.filter((entry: WorldEvent): boolean => entry.type === 'bark')) if (event.type === 'bark') said.push(event.line.id);
  }
  return { npc, said };
}

for (const greeter of GREETERS) {
  void test(`the ${greeter.service} warden never greets with the same line twice in a row and uses every everyday line`, (): void => {
    const { npc, said } = greetings(greeter.service, 500, 3);
    assert.equal(said.length, VISITS);
    for (let index: number = 1; index < said.length; index += 1) assert.notEqual(said[index], said[index - 1]);
    assert.deepEqual(new Set(said), new Set(linesOf(npc, greeter.everyday)));
  });

  void test(`the ${greeter.service} warden remarks on an empty purse and on a heavy one`, (): void => {
    const broke = greetings(greeter.service, 10, 4);
    const brokeLines: readonly string[] = linesOf(broke.npc, `${broke.npc.def.id}_broke_talk`);
    assert.ok(broke.said.some((id: string): boolean => brokeLines.includes(id)));
    const rich = greetings(greeter.service, 5000, 4);
    assert.ok(!rich.said.some((id: string): boolean => brokeLines.includes(id)));
    assert.ok(rich.said.some((id: string): boolean => linesOf(rich.npc, `${rich.npc.def.id}_rich_talk`).includes(id)));
  });
}
