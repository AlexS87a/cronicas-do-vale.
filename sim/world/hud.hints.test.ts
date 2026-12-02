import assert from 'node:assert/strict';
import { test } from 'node:test';
import { worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { HintsDef } from '../content/hints.ts';
import { loadHints } from '../content/hints.ts';
import type { Content } from '../content/types.ts';
import type { HintChange, HintInput, HintState } from '../hints.ts';
import { createHintState, stepHints } from '../hints.ts';
import { createWorld } from './create.ts';
import { hintShown, hudHidden } from './hud.ts';
import type { World } from './types.ts';

const content: Content = loadContent();
const defs: HintsDef = loadHints(content);
const IDLE: HintInput = { events: [], open: new Set(), enabled: true };

void test('a new hero who wakes in the In-Between is shown how to move while the HUD is still hidden', (): void => {
  const world: World = createWorld(content, { seed: 2, save: null, opening: true });
  assert.equal(world.zone.id, content.world.opening);
  assert.equal(hudHidden(world), true);
  const state: HintState = createHintState([]);
  const changes: HintChange[] = stepHints(defs, world, state, IDLE);
  assert.ok(changes.some((change: HintChange): boolean => change.type === 'show' && change.hint.id === 'move'));
  assert.equal(hintShown(world), true);
});

void test('no hint is shown during a flash', (): void => {
  const flash: World = worldIn(content, 'next_moment', 30);
  assert.notEqual(flash.zone.flash, null);
  assert.equal(hintShown(flash), false);
});
