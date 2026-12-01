import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ServerFrame } from './live-protocol.ts';
import { readServerFrame } from './live-protocol.ts';

void test('the live reader passes copy frames on as copy frames and leaves the others alone', (): void => {
  const entered: ServerFrame | null = readServerFrame(JSON.stringify({ type: 'copy_enter', zone: 'under_hall', hero: 4 }));
  assert.deepEqual(entered, { type: 'copy', frame: { type: 'copy_enter', zone: 'under_hall', hero: 4 } });
  assert.equal(readServerFrame(JSON.stringify({ type: 'copy_left', reason: 'gone' })), null);
  assert.deepEqual(readServerFrame(JSON.stringify({ type: 'full' })), { type: 'full' });
});
