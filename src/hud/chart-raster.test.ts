import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHART_RASTER, FRESH_RASTER, heldScale, stepRaster } from './chart-raster.ts';
import type { HeldRaster } from './chart-raster.ts';

void test('a fresh board is drawn at the scale it opens at in the same frame', (): void => {
  assert.deepEqual(stepRaster(FRESH_RASTER, 0.9, false), { phase: 'held', scale: 0.9 });
  assert.equal(heldScale(FRESH_RASTER, 0.9), 0.9);
});

void test('a moving zoom inside the growth and shrink allowance keeps the drawn scale', (): void => {
  const held: HeldRaster = { phase: 'held', scale: 1 };
  for (const scale of [1 / CHART_RASTER.shrink, 0.8, 1, 1.3, CHART_RASTER.growth]) assert.equal(stepRaster(held, scale, false), held);
});

void test('a moving zoom past the growth or shrink allowance redraws at the scale on screen', (): void => {
  const held: HeldRaster = { phase: 'held', scale: 1 };
  assert.deepEqual(stepRaster(held, CHART_RASTER.growth + 0.01, false), { phase: 'held', scale: CHART_RASTER.growth + 0.01 });
  assert.deepEqual(stepRaster(held, 0.6, false), { phase: 'held', scale: 0.6 });
});

void test('a view at rest that is even slightly soft is redrawn crisp, one sharp enough is left alone', (): void => {
  const held: HeldRaster = { phase: 'held', scale: 1 };
  assert.deepEqual(stepRaster(held, 1.1, true), { phase: 'held', scale: 1.1 });
  assert.equal(stepRaster(held, 1.01, true), held);
  assert.equal(stepRaster(held, 0.9, true), held);
  assert.deepEqual(stepRaster(held, 0.7, true), { phase: 'held', scale: 0.7 });
});

void test('one sweep from the farthest view to the closest redraws a handful of times, never more than the growth allowance soft', (): void => {
  let held: HeldRaster = { phase: 'held', scale: 0.36 };
  let redraws: number = 0;
  for (let scale: number = 0.36; scale < 3.4; scale *= 1.03) {
    const next: HeldRaster = stepRaster(held, scale, false);
    if (next !== held) redraws += 1;
    held = next;
    assert.ok(scale <= heldScale(held, scale) * CHART_RASTER.growth, `drawn at ${heldScale(held, scale)} shown at ${scale}`);
  }
  assert.ok(redraws <= 5, `${redraws} redraws`);
});

void test('one sweep from the closest view to the farthest never keeps a drawing more than the shrink allowance too large', (): void => {
  let held: HeldRaster = { phase: 'held', scale: 3.4 };
  for (let scale: number = 3.4; scale > 0.1; scale *= 0.97) {
    held = stepRaster(held, scale, false);
    assert.ok(heldScale(held, scale) <= scale * CHART_RASTER.shrink, `drawn at ${heldScale(held, scale)} shown at ${scale}`);
  }
});
