import assert from 'node:assert/strict';
import { test } from 'node:test';
import { copyEnterFrame, copyLeaveFrame } from './protocol.ts';

void test('asking to enter and to leave the party copy are bare frames the server reads by type', (): void => {
  assert.deepEqual(JSON.parse(copyEnterFrame()), { type: 'copy_enter' });
  assert.deepEqual(JSON.parse(copyLeaveFrame()), { type: 'copy_leave' });
});
