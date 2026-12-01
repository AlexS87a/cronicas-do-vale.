import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHarness, makeSave, synced } from '../../test/backend-support.ts';
import type { Harness } from '../../test/backend-support.ts';
import type { Backend } from './backend.ts';

void test('settled holds only once the latest save has reached the server', async (): Promise<void> => {
  const harness: Harness = createHarness();
  const backend: Backend = await synced(harness, 5);
  assert.equal(backend.settled(), true);
  backend.save(makeSave(6, 0));
  assert.equal(backend.settled(), false);
  await backend.sync();
  assert.equal(backend.settled(), true);
});

void test('a start over that never reached the server is not settled, so no copy starts from the old cloud save', async (): Promise<void> => {
  const harness: Harness = createHarness();
  const backend: Backend = await synced(harness, 5);
  harness.server.goDown();
  await backend.reset();
  assert.equal(backend.settled(), false);
});
