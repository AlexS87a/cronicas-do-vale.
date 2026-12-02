import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMemoryStore } from '../../test/backend-support.ts';
import { createVoicesSetting, VOICES_KEY } from './voices-setting.ts';

void test('players’ voices are on until turned off, and the choice is kept for the next visit', (): void => {
  const store = createMemoryStore();
  assert.equal(createVoicesSetting(store).on(), true);
  createVoicesSetting(store).set(false);
  assert.equal(store.read(VOICES_KEY), 'off');
  assert.equal(createVoicesSetting(store).on(), false);
  createVoicesSetting(store).set(true);
  assert.equal(store.read(VOICES_KEY), null);
  assert.equal(createVoicesSetting(store).on(), true);
});
