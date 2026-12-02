import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isFields } from '../../sim/content/read.ts';
import { helloFrame, readServerFrame } from './live-protocol.ts';
import type { ServerFrame } from './live-protocol.ts';
import { UNVOICED_REASONS, VOICES_VERSION } from './voice-protocol.ts';

const LINE: Readonly<Record<string, unknown>> = { id: 41, from: 'h7', name: 'Ilse', text: 'well met', at: '2026-12-02T12:00:00.000Z', own: false };
const KEY: string = 'b'.repeat(64);

void test('the client tells the server it can hear players’ spoken lines', (): void => {
  const plain: unknown = JSON.parse(helloFrame('t'));
  const claimed: unknown = JSON.parse(helloFrame('t', { id: 'page', claim: true }));
  assert.ok(isFields(plain) && isFields(claimed));
  assert.equal(plain['voices'], VOICES_VERSION);
  assert.equal(claimed['voices'], VOICES_VERSION);
});

void test('a voiced frame names a player’s line and the clip it was spoken in', (): void => {
  const frame: ServerFrame | null = readServerFrame(JSON.stringify({ type: 'voiced', line: LINE, voice: KEY }));
  assert.deepEqual(frame, { type: 'voice', frame: { type: 'voiced', line: LINE, voice: KEY } });
});

void test('a voiced frame with a bad clip name, a bad line or a resident’s line is dropped', (): void => {
  for (const voice of ['B'.repeat(64), 'b'.repeat(63), '../x', 3, null]) assert.equal(readServerFrame(JSON.stringify({ type: 'voiced', line: LINE, voice })), null);
  assert.equal(readServerFrame(JSON.stringify({ type: 'voiced', line: { ...LINE, id: 'x' }, voice: KEY })), null);
  assert.equal(readServerFrame(JSON.stringify({ type: 'voiced', line: { ...LINE, resident: true }, voice: KEY })), null);
});

void test('an unvoiced frame carries one known reason', (): void => {
  for (const reason of UNVOICED_REASONS) assert.deepEqual(readServerFrame(JSON.stringify({ type: 'unvoiced', reason })), { type: 'voice', frame: { type: 'unvoiced', reason } });
  assert.equal(readServerFrame(JSON.stringify({ type: 'unvoiced', reason: 'tired' })), null);
  assert.equal(readServerFrame(JSON.stringify({ type: 'unvoiced' })), null);
});
