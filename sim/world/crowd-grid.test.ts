import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Vec2 } from '../math.ts';
import type { CrowdGrid } from './crowd-grid.ts';
import { crowdGrid, moveInGrid, neighboursAfter } from './crowd-grid.ts';

const SCATTER = { count: 400, width: 40, reach: 1.2, seed: 99 } as const;

function scatter(): Vec2[] {
  let state: number = SCATTER.seed;
  const next = (): number => {
    state = (state * 1103515245 + 12345) % 2 ** 31;
    return state / 2 ** 31;
  };
  return Array.from({ length: SCATTER.count }, (): Vec2 => ({ x: next() * SCATTER.width - SCATTER.width / 2, z: next() * SCATTER.width - SCATTER.width / 2 }));
}

function close(a: Vec2, b: Vec2): boolean {
  return Math.abs(b.x - a.x) < SCATTER.reach && Math.abs(b.z - a.z) < SCATTER.reach;
}

void test('the neighbours after an index hold every later point within reach, in ascending order', (): void => {
  const points: Vec2[] = scatter();
  const grid: CrowdGrid = crowdGrid(points, SCATTER.reach);
  points.forEach((point: Vec2, index: number): void => {
    const near: number[] = neighboursAfter(grid, point, index);
    assert.deepEqual(near, near.toSorted((a: number, b: number): number => a - b));
    assert.ok(near.every((other: number): boolean => other > index));
    points.forEach((other: Vec2, otherIndex: number): void => {
      if (otherIndex > index && close(point, other)) assert.ok(near.includes(otherIndex), `${otherIndex} is near ${index}`);
    });
  });
});

void test('a point moved into another cell is found from its new place and not its old one', (): void => {
  const points: Vec2[] = [{ x: 0, z: 0 }, { x: 0.5, z: 0 }, { x: 10, z: 10 }];
  const grid: CrowdGrid = crowdGrid(points, 1);
  assert.deepEqual(neighboursAfter(grid, { x: 0, z: 0 }, -1), [0, 1]);
  assert.equal(moveInGrid(grid, 1, { x: 10.2, z: 10 }), true);
  assert.equal(moveInGrid(grid, 1, { x: 10.3, z: 10 }), false);
  assert.deepEqual(neighboursAfter(grid, { x: 0, z: 0 }, -1), [0]);
  assert.deepEqual(neighboursAfter(grid, { x: 10, z: 10 }, -1), [1, 2]);
});
