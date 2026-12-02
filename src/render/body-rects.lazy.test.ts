import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ScreenRect } from './label-stack.ts';
import type { LazyRects } from './body-rects.ts';
import { lazyRects } from './body-rects.ts';

const rect = (left: number): ScreenRect => ({ left, top: 0, right: left + 1, bottom: 1 });

void test('the blockers of a frame are gathered on the first ask and kept for the rest of that frame', (): void => {
  const rects: LazyRects = lazyRects();
  let fills: number = 0;
  const fill = (out: ScreenRect[]): void => {
    fills += 1;
    out.push(rect(fills));
  };
  rects.reset();
  assert.deepEqual(rects.held(), []);
  assert.equal(fills, 0);
  assert.deepEqual(rects.get(fill), [rect(1)]);
  assert.deepEqual(rects.get(fill), [rect(1)]);
  assert.equal(fills, 1);
  rects.reset();
  assert.deepEqual(rects.held(), []);
  assert.deepEqual(rects.get(fill), [rect(2)]);
  assert.deepEqual(rects.held(), [rect(2)]);
});

void test('a frame that never asks for its blockers never gathers them', (): void => {
  const rects: LazyRects = lazyRects();
  rects.reset();
  rects.held();
  rects.reset();
  assert.deepEqual(rects.get((out: ScreenRect[]): void => void out.push(rect(7))), [rect(7)]);
});
