import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ServerFrame } from './live-protocol.ts';
import { readServerFrame } from './live-protocol.ts';

function frame(value: unknown): ServerFrame | null {
  return readServerFrame(JSON.stringify(value));
}

void test('a move carries the server time its place was accepted, with or without a gesture', (): void => {
  assert.deepEqual(frame({ type: 'moves', players: [['h1', 1, 2, 0.5, null, 0, 1_764_000_000_123], ['h2', 3, 4, 0, 'nod', 7, 1_764_000_000_200]] }), {
    type: 'moves',
    moves: [
      { id: 'h1', x: 1, z: 2, facing: 0.5, placedAt: 1_764_000_000_123 },
      { id: 'h2', x: 3, z: 4, facing: 0, act: { id: 'nod', at: 7 }, placedAt: 1_764_000_000_200 },
    ],
  });
});

void test('a place time that is missing, negative, fractional or not a number is left out', (): void => {
  const moves: ServerFrame | null = frame({ type: 'moves', players: [['a', 0, 0, 0], ['b', 0, 0, 0, null, 0, -5], ['c', 0, 0, 0, null, 0, 1.5], ['d', 0, 0, 0, null, 0, '9']] });
  assert.ok(moves?.type === 'moves');
  assert.deepEqual(
    moves.moves.map((move): number | null => move.placedAt ?? null),
    [null, null, null, null],
  );
});
