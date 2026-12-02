import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Group, Scene } from 'three';
import type { Object3D } from 'three';
import type { VfxRipple, VfxWave } from '../../sim/content/vfx-types.ts';
import type { Vec2 } from '../../sim/math.ts';
import type { GhostWaves } from './ghost-wave.ts';
import { createGhostWaves, echoOrigin } from './ghost-wave.ts';

const RIPPLE: VfxRipple = { delay: 1, strength: 0.5 };
const LOOK: VfxWave = { halfWidth: 1, depth: 1, mist: 0, swell: [1, 1], ripples: [{ delay: 0.5, strength: 0.4 }, RIPPLE], quiet: 5 };

void test('an echo waits for its delay and then leaves from where the caster stands at that moment', (): void => {
  assert.equal(echoOrigin(null, RIPPLE, 0.9, { x: 3, z: 4 }), null);
  assert.deepEqual(echoOrigin(null, RIPPLE, 1, { x: 3, z: 4 }), { x: 3, z: 4 });
});

void test('an echo that has left keeps its own path while the caster moves on', (): void => {
  assert.deepEqual(echoOrigin({ x: 3, z: 4 }, RIPPLE, 1.5, { x: 9, z: 9 }), { x: 3, z: 4 });
});

void test('each echo of a wave rolls out from the caster as they walk, not from the spot the wave was cast', (): void => {
  const scene: Scene = new Scene();
  const waves: GhostWaves = createGhostWaves({ parent: scene, spray: (): void => {} });
  waves.launch(1, 7, { x: 0, z: 0 }, { x: 0, z: 1 }, LOOK, new Color(1, 1, 1), 10, 12, null);
  const echoes: Group[] = scene.children.slice(1).filter((child: Object3D): child is Group => child instanceof Group);
  assert.equal(echoes.length, 2);
  assert.ok(echoes.every((echo: Group): boolean => !echo.visible));
  let caster: Vec2 = { x: 2, z: 0 };
  const whereIs = (owner: number): Vec2 | null => (owner === 7 ? caster : null);
  for (let step: number = 0; step < 6; step += 1) waves.update(0.1, whereIs);
  const [first, second] = echoes;
  assert.ok(first !== undefined && second !== undefined);
  assert.ok(first.visible);
  assert.equal(first.position.x, 2);
  assert.ok(!second.visible);
  caster = { x: 5, z: 1 };
  for (let step: number = 0; step < 5; step += 1) waves.update(0.1, whereIs);
  assert.ok(second.visible);
  assert.equal(second.position.x, 5);
  assert.equal(second.position.z, 1);
  assert.equal(first.position.x, 2);
  waves.clear();
  assert.equal(scene.children.length, 0);
});

void test('an echo whose caster is gone leaves from the last place the caster was seen', (): void => {
  const scene: Scene = new Scene();
  const waves: GhostWaves = createGhostWaves({ parent: scene, spray: (): void => {} });
  waves.launch(1, 7, { x: 0, z: 0 }, { x: 0, z: 1 }, LOOK, new Color(1, 1, 1), 10, 12, null);
  waves.update(0.1, (): Vec2 | null => ({ x: 4, z: 2 }));
  for (let step: number = 0; step < 5; step += 1) waves.update(0.1, (): Vec2 | null => null);
  const echo: Object3D | undefined = scene.children[1];
  assert.ok(echo !== undefined && echo.visible);
  assert.equal(echo.position.x, 4);
  assert.equal(echo.position.z, 2);
  waves.clear();
});
