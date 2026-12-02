import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Box3, type Vector2, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import type { ScreenRect } from './label-stack.ts';
import type { BodyBounds, BodyProjector } from './body-rects.ts';
import { bodyRects, boxRect } from './body-rects.ts';

const SCALE: number = 20;

const flat: BodyProjector = {
  project(x: number, y: number, z: number, out: Vector2): boolean {
    out.set(x * SCALE, (z - y) * SCALE);
    return true;
  },
};

const standingBox: BodyBounds = {
  boundsOf(_actorId: number, out: Box3): boolean {
    out.set(new Vector3(9.5, 0, 9.5), new Vector3(10.5, 2, 10.5));
    return true;
  },
};

function standing(): { readonly world: World; readonly monster: MonsterState } {
  const world: World = createWorld(loadContent(), { seed: 5, save: null });
  const monster: MonsterState | undefined = world.monsters[0];
  assert.ok(monster !== undefined);
  monster.pos = { x: 10, z: 10 };
  world.monsters = [monster];
  return { world, monster };
}

void test('a body covers the screen rect of every corner of its box, the box picking uses', (): void => {
  const bounds: Box3 = new Box3(new Vector3(1, 0, 4), new Vector3(3, 2, 5));
  assert.deepEqual(boxRect(bounds, flat), { left: 1 * SCALE, top: 2 * SCALE, right: 3 * SCALE, bottom: 5 * SCALE });
  assert.equal(boxRect(bounds, { project: (): boolean => false }), null);
});

void test('every living monster in view blocks loot labels over its body, and the dead do not', (): void => {
  const { world, monster } = standing();
  const out: ScreenRect[] = [];
  bodyRects(world.monsters, flat, standingBox, out);
  assert.equal(out.length, 1);
  const [rect] = out;
  assert.ok(rect !== undefined && rect.bottom > rect.top && rect.left < 10 * SCALE && rect.right > 10 * SCALE);
  monster.alive = false;
  const none: ScreenRect[] = [];
  bodyRects(world.monsters, flat, standingBox, none);
  assert.deepEqual(none, []);
});

void test('a monster with no drawn body or behind the camera is left out', (): void => {
  const { world } = standing();
  const hidden: ScreenRect[] = [];
  bodyRects(world.monsters, flat, { boundsOf: (): boolean => false }, hidden);
  assert.deepEqual(hidden, []);
  const behind: ScreenRect[] = [];
  bodyRects(world.monsters, { project: (): boolean => false }, standingBox, behind);
  assert.deepEqual(behind, []);
});
