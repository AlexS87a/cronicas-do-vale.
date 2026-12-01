import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, withoutGlitches, worldIn, zoneOf } from '../../test/support.ts';
import { botTalk, createBot } from '../bot.ts';
import { loadContent } from '../content/content.ts';
import type { Content, QuestDef, ZoneExit } from '../content/types.ts';
import { directionOf } from '../math.ts';
import { stepBosses } from './boss.ts';
import { kill } from './combat.ts';
import { questState } from './conditions.ts';
import { currentObjective, stepQuests } from './quests.ts';
import { stepWorld } from './step.ts';
import type { MonsterState, NpcState, World, WorldEvent } from './types.ts';
import { enterZone } from './zones.ts';

const CONTENT: Content = loadContent();
const DT: number = 1 / 30;

function victory(world: World, id: string): void {
  const boss: MonsterState = must(world.monsters.find((monster: MonsterState): boolean => monster.def.id === id), id);
  kill(world, boss, directionOf(0), world.player.id);
  stepBosses(world);
  stepQuests(world);
}

void test('visiting the Columned Halls activates the Count so Reeve can end Act I in the same session', (): void => {
  const world: World = withoutGlitches(worldIn(CONTENT, 'lava_depths_3', 1));
  world.player.flags['keeper_defeated'] = 'defeated';
  const quest: QuestDef = must(CONTENT.quests.get('the_count'), 'the Count');
  assert.equal(questState(world, quest.id), 'locked');
  const down: ZoneExit = must(world.zone.exits.find((exit: ZoneExit): boolean => exit.to === 'ledger_hall'), 'way to the Columned Halls');
  world.player.pos = { x: down.x, z: down.z };
  stepWorld(world, [{ type: 'travel', exit: down.id }], DT);
  assert.equal(world.zone.id, 'ledger_hall');
  assert.equal(currentObjective(world, quest)?.id, 'break');
  enterZone(world, zoneOf(CONTENT, 'ledger_court'), { type: 'exit', exit: 'up' });
  victory(world, 'ledger_keeper');
  assert.equal(currentObjective(world, quest)?.id, 'fire');
  enterZone(world, zoneOf(CONTENT, 'hideout'), { type: 'waypoint' });
  const reeve: NpcState = must(world.npcs.find((npc: NpcState): boolean => npc.def.id === 'reeve'), 'Reeve');
  const bot = createBot(world);
  assert.equal(botTalk(bot, reeve.def.id), true);
  assert.equal(questState(world, quest.id), 'done');
  assert.ok(bot.events.some((event: WorldEvent): boolean => event.type === 'act_ended' && event.act === 'act_1'));
});

void test('the Loom opens the next solo quest even when no current objective advanced', (): void => {
  const world: World = withoutGlitches(worldIn(CONTENT, 'mender_loom', 1));
  assert.equal(questState(world, 'the_mended'), 'locked');
  assert.equal(questState(world, 'the_storm'), 'locked');
  victory(world, 'the_loom');
  assert.equal(questState(world, 'the_storm'), 'active');
});
