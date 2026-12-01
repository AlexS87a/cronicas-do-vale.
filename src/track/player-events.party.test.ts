import assert from 'node:assert/strict';
import { test } from 'node:test';
import { content } from '../../test/backend-support.ts';
import { worldIn } from '../../test/support.ts';
import type { PlayerEventBody } from '../backend/api.ts';
import type { World } from '../../sim/world/types.ts';
import { worldEvents } from './player-events.ts';

const AT: number = 1_800_000_000_000;

void test('another party member levelling up is not tracked as the player levelling', (): void => {
  const world: World = worldIn(content, 'hideout', 7);
  const tracked: PlayerEventBody[] = worldEvents([{ type: 'level_up', hero: world.player.id + 100, level: 9 }], world, AT);
  assert.deepEqual(tracked, []);
});

void test('another party member\'s quests, skills and waypoints are not tracked as the player\'s', (): void => {
  const world: World = worldIn(content, 'hideout', 7);
  const other: number = world.player.id + 100;
  const tracked: PlayerEventBody[] = worldEvents(
    [
      { type: 'quest_started', hero: other, quest: 'the_gate' },
      { type: 'quest_completed', hero: other, quest: 'the_gate' },
      { type: 'skill_unlocked', hero: other, skill: 'squall', slot: 2 },
      { type: 'waypoint_unlocked', hero: other, zone: 'under_hall' },
      { type: 'boss_defeated', monsterId: 3, monster: 'keeper', heroes: [other], firstFor: [other], yielded: false },
    ],
    world,
    AT,
  );
  assert.deepEqual(tracked, []);
});
