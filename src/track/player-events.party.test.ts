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
