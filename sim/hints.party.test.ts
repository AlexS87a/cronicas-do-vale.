import assert from 'node:assert/strict';
import { test } from 'node:test';
import { worldIn } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import type { HintDef, HintsDef } from './content/hints.ts';
import { loadHints } from './content/hints.ts';
import type { Content } from './content/types.ts';
import type { HintChange, HintState } from './hints.ts';
import { createHintState, stepHints } from './hints.ts';
import { dropOnGround } from './world/ground.ts';
import type { GroundItem, World } from './world/types.ts';

const content: Content = loadContent();
const defs: HintsDef = loadHints(content);

function afterPickup(heroOf: (world: World) => number): readonly string[] {
  const world: World = worldIn(content, content.world.town, 1);
  const state: HintState = createHintState(defs.hints.map((hint: HintDef): string => hint.id).filter((id: string): boolean => id !== 'loot'));
  state.active = 'loot';
  const ground: GroundItem = dropOnGround(world, world.player.pos, { kind: 'gold', amount: 5 });
  const changes: readonly HintChange[] = stepHints(defs, world, state, { events: [{ type: 'pickup', hero: heroOf(world), ground }], open: new Set<never>(), enabled: true });
  return changes.map((change: HintChange): string => change.type);
}

void test('the pick-up hint is done when the player picks something up, not when another party member does', (): void => {
  assert.deepEqual(afterPickup((world: World): number => world.player.id), ['hide']);
  assert.deepEqual(afterPickup((world: World): number => world.player.id + 100), []);
});
