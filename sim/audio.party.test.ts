import assert from 'node:assert/strict';
import { test } from 'node:test';
import { worldIn } from '../test/support.ts';
import { cuesForEvent } from './audio.ts';
import { loadAudio } from './content/audio.ts';
import { loadContent } from './content/content.ts';
import type { Content } from './content/types.ts';
import type { World, WorldEvent } from './world/types.ts';

const content: Content = loadContent();

function told(hero: number): readonly WorldEvent[] {
  return [
    { type: 'quest_started', hero, quest: 'q' },
    { type: 'quest_advanced', hero, quest: 'q', objective: 'o' },
    { type: 'quest_completed', hero, quest: 'q' },
    { type: 'waypoint_unlocked', hero, zone: 'z' },
    { type: 'level_up', hero, level: 4 },
    { type: 'player_respawn', hero },
  ];
}

void test('what happens to another party member is not sounded as the player\'s own', (): void => {
  const world: World = worldIn(content, content.world.town, 3);
  const audio = loadAudio(content);
  const cues = (hero: number): readonly number[] => told(hero).map((event: WorldEvent): number => cuesForEvent(audio, world, event).length);
  assert.ok(cues(world.player.id).every((count: number): boolean => count > 0));
  assert.deepEqual(cues(world.player.id + 100), [0, 0, 0, 0, 0, 0]);
});
