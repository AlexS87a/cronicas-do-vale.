import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import { SHADE_ACTIONS, SHADE_OBS, shadeFingerprint } from '../../sim/rl/shade-contract.ts';
import type { ShadeNet } from '../../sim/rl/shade-net.ts';
import { writeShadeNet } from '../../sim/rl/shade-net.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { World } from '../../sim/world/types.ts';
import { loadShadeBrain, SHADE_MODEL } from './shade-model.ts';

function model(fingerprint: string): Uint8Array<ArrayBuffer> {
  const net: ShadeNet = { fingerprint, layers: [{ inputs: SHADE_OBS, outputs: SHADE_ACTIONS, weights: new Float32Array(SHADE_OBS * SHADE_ACTIONS), bias: new Float32Array(SHADE_ACTIONS) }] };
  return writeShadeNet(net);
}

function world(): World {
  return createWorld(loadContent(), { seed: 3, save: null });
}

async function loaded(answer: Response | Error): Promise<{ readonly world: World; readonly warnings: readonly string[]; readonly asked: readonly string[] }> {
  const into: World = world();
  const warnings: string[] = [];
  const asked: string[] = [];
  await loadShadeBrain(into, (path: string): Promise<Response> => {
    asked.push(path);
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  }, (message: string): void => {
    warnings.push(message);
  });
  return { world: into, warnings, asked };
}

void test('a shipped shade model becomes the brain of the world', async (): Promise<void> => {
  const { world: into, warnings, asked } = await loaded(new Response(model(shadeFingerprint())));
  assert.notEqual(into.minionBrain, null);
  assert.deepEqual(warnings, []);
  assert.deepEqual(asked, [SHADE_MODEL.path]);
});

void test('with no model file the shades hunt by rule and nothing is said', async (): Promise<void> => {
  const { world: into, warnings } = await loaded(new Response(null, { status: SHADE_MODEL.missing }));
  assert.equal(into.minionBrain, null);
  assert.deepEqual(warnings, []);
});

void test('a model for another contract, a server error or a failed fetch leaves the rule pilot and says why', async (): Promise<void> => {
  const outcomes = await Promise.all([new Response(model('other')), new Response(null, { status: 500 }), new Error('offline')].map(loaded));
  for (const { world: into, warnings } of outcomes) {
    assert.equal(into.minionBrain, null);
    assert.equal(warnings.length, 1);
  }
});
