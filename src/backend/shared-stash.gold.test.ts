import assert from 'node:assert/strict';
import { test } from 'node:test';
import { content, createMemoryStore, makeSave, storedLocal } from '../../test/backend-support.ts';
import type { CloudStash } from './api.ts';
import { createEpochs, SAVE_EPOCH } from './epoch.ts';
import { SAVE_KEY } from './local.ts';
import { parkedKey } from './roster-store.ts';
import { ROSTER_KEY, serializeRoster } from './roster.ts';
import { createDeviceStash, gatherGold, heldStash, readStashRecord, serializeStashRecord, sharedStash } from './shared-stash.ts';
import type { DeviceStash, StashOwner, StashRecord } from './shared-stash.ts';

const OWNER: StashOwner = { account: 'login-1', epoch: SAVE_EPOCH };

function record(revision: number | null, gold: number | null): StashRecord {
  return { items: [], gold, account: OWNER.account, epoch: OWNER.epoch, revision };
}

function cloud(revision: number, gold: number | null): CloudStash {
  return { items: [], gold, revision };
}

void test('a stash record keeps its gold, and a record written before gold was shared reads with none', (): void => {
  const kept: StashRecord = record(3, 30_000);
  assert.deepEqual(readStashRecord(content, serializeStashRecord(kept)), kept);
  assert.equal(readStashRecord(content, JSON.stringify({ items: [], account: null, epoch: null, revision: null }))?.gold, null);
  assert.equal(readStashRecord(content, JSON.stringify({ items: [], gold: -5, account: null, epoch: null, revision: null })), null);
  assert.equal(readStashRecord(content, JSON.stringify({ items: [], gold: 1.5, account: null, epoch: null, revision: null })), null);
});

void test('the login gold comes from the cloud unless this device holds the revision the cloud still has', (): void => {
  assert.equal(sharedStash(record(2, 500), cloud(3, 900), OWNER).gold, 900);
  assert.equal(sharedStash(record(3, 500), cloud(3, 900), OWNER).gold, 500);
  assert.equal(sharedStash(record(3, null), cloud(3, 900), OWNER).gold, 900);
  assert.equal(sharedStash(null, cloud(0, 900), OWNER).gold, 900);
});

void test('a server that does not share gold leaves the login with no shared gold', (): void => {
  assert.equal(sharedStash(record(3, 500), cloud(3, null), OWNER).gold, null);
  assert.equal(sharedStash(record(2, 500), cloud(3, null), OWNER).gold, null);
});

void test('away from the cloud the gold this device agreed with the login is used', (): void => {
  assert.equal(heldStash(record(3, 700), OWNER.account)?.gold, 700);
});

void test('keeping the stash keeps the gold beside it', (): void => {
  const device: DeviceStash = createDeviceStash(content, createMemoryStore(), createEpochs(SAVE_EPOCH));
  device.adopt(record(4, 100));
  device.keep([], 250);
  assert.deepEqual(device.read(), record(4, 250));
});

void test('taking a cloud stash as this device\'s own takes the cloud gold with its revision', (): void => {
  const device: DeviceStash = createDeviceStash(content, createMemoryStore(), createEpochs(SAVE_EPOCH));
  device.adopt(record(4, 100));
  assert.ok(device.rebase(OWNER, cloud(6, 900), []));
  assert.deepEqual(device.read(), record(6, 900));
  assert.ok(device.rebase(OWNER, cloud(7, null), []));
  assert.deepEqual(device.read(), record(7, 900));
});

void test('a save that meets a stash whose gold another device moved is not taken as this device\'s own', (): void => {
  const device: DeviceStash = createDeviceStash(content, createMemoryStore(), createEpochs(SAVE_EPOCH));
  device.adopt(record(4, 100));
  assert.equal(device.rebase(OWNER, cloud(5, 900), [], 120), false);
  assert.deepEqual(device.read(), record(4, 100));
  assert.ok(device.rebase(OWNER, cloud(5, 120), [], 120));
  assert.deepEqual(device.read(), record(5, 120));
});

void test('the first shared gold on a device adds up the gold of every character kept on it', (): void => {
  const store = createMemoryStore();
  store.write(ROSTER_KEY, serializeRoster({ active: 'first', account: null, slots: [{ key: 'first', id: null, legacy: true, name: null, hero: null, level: null }, { key: 'c2', id: null, legacy: false, name: 'Reed', hero: null, level: null }, { key: 'c3', id: null, legacy: false, name: 'Fen', hero: null, level: null }] }));
  store.write(SAVE_KEY, storedLocal({ ...makeSave(2, 0), gold: 30_000 }));
  store.write(parkedKey(SAVE_KEY, 'c2'), storedLocal({ ...makeSave(2, 0), gold: 1_200 }));
  store.write(parkedKey(SAVE_KEY, 'c3'), storedLocal({ ...makeSave(2, 0), gold: 999 }, SAVE_EPOCH - 1));
  assert.equal(gatherGold(content, store, createEpochs(SAVE_EPOCH)), 31_200);
});

void test('gathered gold is a whole number no larger than the largest safe integer', (): void => {
  const store = createMemoryStore();
  store.write(ROSTER_KEY, serializeRoster({ active: 'first', account: null, slots: [{ key: 'first', id: null, legacy: true, name: null, hero: null, level: null }, { key: 'c2', id: null, legacy: false, name: 'Reed', hero: null, level: null }] }));
  store.write(SAVE_KEY, storedLocal({ ...makeSave(2, 0), gold: Number.MAX_SAFE_INTEGER }));
  store.write(parkedKey(SAVE_KEY, 'c2'), storedLocal({ ...makeSave(2, 0), gold: 10.5 }));
  assert.equal(gatherGold(content, store, createEpochs(SAVE_EPOCH)), Number.MAX_SAFE_INTEGER);
  store.remove(parkedKey(SAVE_KEY, 'c2'));
  store.write(SAVE_KEY, storedLocal({ ...makeSave(2, 0), gold: 10.5 }));
  assert.equal(gatherGold(content, store, createEpochs(SAVE_EPOCH)), 10);
});
