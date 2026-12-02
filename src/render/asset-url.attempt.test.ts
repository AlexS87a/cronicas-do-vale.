import assert from 'node:assert/strict';
import test from 'node:test';
import { attemptUrl } from './asset-url.ts';

void test('every retry asks for its own address, so three does not join it to the stalled request', (): void => {
  assert.equal(attemptUrl('/models/x.glb?v=abc', 1), '/models/x.glb?v=abc');
  assert.equal(attemptUrl('/models/x.glb?v=abc', 2), '/models/x.glb?v=abc&try=2');
  assert.equal(attemptUrl('/models/x.glb', 3), '/models/x.glb?try=3');
});
