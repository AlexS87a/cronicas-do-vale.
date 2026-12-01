import assert from 'node:assert/strict';
import { test } from 'node:test';
import { content, createFakeClock, createFakeTimers, createMemoryStore, makeSave } from '../../test/backend-support.ts';
import type { Backend, KeyValueStore } from './backend.ts';
import { createBackend } from './create.ts';
import { addCharacter, switchCharacter } from './roster-store.ts';
import type { RosterPlace } from './roster-store.ts';
import { STASH_KEY } from './shared-stash.ts';

const QUIET = { info: (): void => undefined, warn: (): void => undefined };

function open(store: KeyValueStore): Backend {
  const clock = createFakeClock();
  return createBackend(content, undefined, { fetch: (): Promise<Response> => Promise.reject(new Error('offline')), store, clock: clock.read, timers: createFakeTimers(clock).timers, log: QUIET, characterKeys: [] });
}

function place(store: KeyValueStore): RosterPlace {
  return { store, serverUrl: null, extraKeys: [] };
}

void test('gold one character earns is there for a new character on the same device', async (): Promise<void> => {
  const store = createMemoryStore();
  const first: Backend = open(store);
  await first.load();
  first.save({ ...makeSave(2, 0), gold: 30_000 });
  assert.ok(addCharacter(place(store), 'Bright Reed', null, (): number => 0.5) !== null);
  const second: Backend = open(store);
  assert.equal(await second.load(), null);
  assert.equal(second.gold(), 30_000);
});

void test('a character switched back to has the gold another character spent', async (): Promise<void> => {
  const store = createMemoryStore();
  const first: Backend = open(store);
  await first.load();
  first.save({ ...makeSave(2, 0), gold: 5_000 });
  assert.ok(addCharacter(place(store), 'Bright Reed', null, (): number => 0.5) !== null);
  const second: Backend = open(store);
  await second.load();
  second.save({ ...makeSave(2, 0), gold: 1_500 });
  assert.ok(switchCharacter(place(store), 'first'));
  const back: Backend = open(store);
  await back.load();
  assert.equal(back.gold(), 1_500);
});

void test('the first time, the gold of every character on the device is added into one purse', async (): Promise<void> => {
  const store = createMemoryStore();
  const first: Backend = open(store);
  await first.load();
  first.save({ ...makeSave(2, 0), gold: 30_000 });
  addCharacter(place(store), 'Bright Reed', null, (): number => 0.5);
  const second: Backend = open(store);
  await second.load();
  second.save({ ...makeSave(2, 0), gold: 4_000 });
  store.remove(STASH_KEY);
  const merged: Backend = open(store);
  await merged.load();
  assert.equal(merged.gold(), 34_000);
});
