import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LIVE_LIMITS, readLine, readServerFrame, sayFrame } from './live-protocol.ts';
import type { ServerFrame } from './live-protocol.ts';

const SAID: Readonly<Record<string, unknown>> = { id: 9, from: 'h1', name: 'Wayfarer', text: 'Afternoon, Rook.', at: '2026-12-02T12:00:00.000Z', own: false };

void test('a resident’s line names the player it is said to', (): void => {
  assert.deepEqual(readLine({ ...SAID, resident: true, to: 'Rook' }), { ...SAID, resident: true, to: 'Rook' });
  const said: ServerFrame | null = readServerFrame(JSON.stringify({ type: 'said', line: { ...SAID, resident: true, to: 'Rook' } }));
  assert.ok(said !== null && said.type === 'said');
  assert.equal(said.line.to, 'Rook');
});

void test('an addressee is read only on a resident’s line and only as a short name', (): void => {
  assert.deepEqual(readLine({ ...SAID, to: 'Rook' }), SAID);
  for (const to of ['', 'x'.repeat(LIVE_LIMITS.nameChars + 1), 7, null, ['Rook']]) assert.deepEqual(readLine({ ...SAID, resident: true, to }), { ...SAID, resident: true });
});

void test('a say frame carries an addressee only when one is given', (): void => {
  assert.deepEqual(JSON.parse(sayFrame('hi')), { type: 'say', text: 'hi' });
  assert.deepEqual(JSON.parse(sayFrame('Afternoon, Rook.', 'Rook')), { type: 'say', text: 'Afternoon, Rook.', to: 'Rook' });
});
