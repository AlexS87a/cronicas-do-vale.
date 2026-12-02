import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keptMotionMs, OVERLAY_MOTION } from './overlays.ts';

void test('the motion token is read from the page once and kept, so opening a panel never forces a style pass to read it', (): void => {
  let reads: number = 0;
  const motion: () => number = keptMotionMs((): string => {
    reads += 1;
    return ' 260ms';
  });
  assert.equal(motion(), 260);
  assert.equal(motion(), 260);
  assert.equal(motion(), 260);
  assert.equal(reads, 1);
});

void test('until the stylesheet gives the token, each read uses the fallback and keeps asking', (): void => {
  const answers: string[] = ['', 'auto', '0.3s'];
  let reads: number = 0;
  const motion: () => number = keptMotionMs((): string => answers[reads++] ?? '');
  assert.equal(motion(), OVERLAY_MOTION.fallbackMs);
  assert.equal(motion(), OVERLAY_MOTION.fallbackMs);
  assert.equal(motion(), 300);
  assert.equal(motion(), 300);
  assert.equal(reads, 3);
});
