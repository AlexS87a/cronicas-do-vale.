import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moveFrame } from './live-protocol.ts';

void test('a move carries the whole millisecond its sender sent it, and no time when the clock gives none it can send', (): void => {
  assert.deepEqual(JSON.parse(moveFrame({ x: 1, z: 2, facing: 0 }, 1234.6)), { type: 'move', x: 1, z: 2, facing: 0, t: 1235 });
  assert.deepEqual(JSON.parse(moveFrame({ x: 1, z: 2, facing: 0, act: { id: 'nod', at: 3 } }, 50)), { type: 'move', x: 1, z: 2, facing: 0, act: 'nod', actAt: 3, t: 50 });
  for (const sentAt of [undefined, -1, Number.NaN, Number.POSITIVE_INFINITY]) assert.deepEqual(JSON.parse(moveFrame({ x: 1, z: 2, facing: 0 }, sentAt)), { type: 'move', x: 1, z: 2, facing: 0 });
});
