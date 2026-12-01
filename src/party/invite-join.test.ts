import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { KeyValueStore } from '../backend/backend.ts';
import type { LiveEvent } from '../backend/live.ts';
import { startInviteJoin } from './invite-join.ts';
import { INVITE_LINK, readStoredInvite } from './invite-link.ts';
import type { PartyState } from './party-model.ts';
import { NO_PARTY } from './party-model.ts';

function memoryStore(initial: string | null): KeyValueStore {
  const data: Map<string, string> = new Map<string, string>();
  if (initial !== null) data.set(INVITE_LINK.storageKey, initial);
  return {
    read: (key: string): string | null => data.get(key) ?? null,
    write: (key: string, value: string): boolean => {
      data.set(key, value);
      return true;
    },
    remove: (key: string): void => void data.delete(key),
  };
}

void test('startInviteJoin sends a party invite on welcome once the hero is named and clears storage', (): void => {
  const listeners: Set<(event: LiveEvent) => void> = new Set<(event: LiveEvent) => void>();
  const invited: string[] = [];
  const notices: string[] = [];
  let self: string | null = null;
  const store: KeyValueStore = memoryStore('Wren');

  startInviteJoin({
    live: {
      canParty: (): boolean => true,
      subscribe: (listener: (event: LiveEvent) => void): (() => void) => {
        listeners.add(listener);
        return (): void => void listeners.delete(listener);
      },
    },
    party: {
      state: (): PartyState => NO_PARTY,
      available: (): boolean => true,
      invite: (name: string): boolean => {
        invited.push(name);
        return true;
      },
      answer: (): boolean => true,
    },
    store,
    selfName: (): string | null => self,
    notify: (text: string): void => void notices.push(text),
  });

  for (const listener of listeners) listener({ type: 'welcome', you: '1', chat: [] });
  assert.deepEqual(invited, []);
  assert.equal(readStoredInvite(store), 'Wren');

  self = 'Ash';
  for (const listener of listeners) listener({ type: 'welcome', you: '1', chat: [] });
  assert.deepEqual(invited, ['Wren']);
  assert.equal(notices.length, 1);
  assert.equal(readStoredInvite(store), null);
});

void test('startInviteJoin ignores self-invites and auto-accepts an incoming invite from the inviter', (): void => {
  const listeners: Set<(event: LiveEvent) => void> = new Set<(event: LiveEvent) => void>();
  const answers: (readonly [number, boolean])[] = [];
  const invited: string[] = [];
  const selfStore: KeyValueStore = memoryStore('Wren');

  startInviteJoin({
    live: {
      canParty: (): boolean => true,
      subscribe: (listener: (event: LiveEvent) => void): (() => void) => {
        listeners.add(listener);
        return (): void => void listeners.delete(listener);
      },
    },
    party: {
      state: (): PartyState => NO_PARTY,
      available: (): boolean => true,
      invite: (name: string): boolean => {
        invited.push(name);
        return true;
      },
      answer: (id: number, accept: boolean): boolean => {
        answers.push([id, accept]);
        return true;
      },
    },
    store: selfStore,
    selfName: (): string | null => 'wren',
    notify: (): void => {},
  });

  for (const listener of listeners) listener({ type: 'welcome', you: '1', chat: [] });
  assert.deepEqual(invited, []);
  assert.equal(readStoredInvite(selfStore), null);
  assert.deepEqual(answers, []);

  const joinStore: KeyValueStore = memoryStore('Wren');
  const joinListeners: Set<(event: LiveEvent) => void> = new Set<(event: LiveEvent) => void>();
  const joinAnswers: (readonly [number, boolean])[] = [];
  startInviteJoin({
    live: {
      canParty: (): boolean => true,
      subscribe: (listener: (event: LiveEvent) => void): (() => void) => {
        joinListeners.add(listener);
        return (): void => void joinListeners.delete(listener);
      },
    },
    party: {
      state: (): PartyState => NO_PARTY,
      available: (): boolean => true,
      invite: (): boolean => false,
      answer: (id: number, accept: boolean): boolean => {
        joinAnswers.push([id, accept]);
        return true;
      },
    },
    store: joinStore,
    selfName: (): string | null => 'Ash',
    notify: (): void => {},
  });

  for (const listener of joinListeners) listener({ type: 'party', frame: { type: 'party_invited', id: 7, from: 'Wren', level: 18, expiresAt: 99999 } });
  assert.deepEqual(joinAnswers, [[7, true]]);
  assert.equal(readStoredInvite(joinStore), null);
});

void test('a declined or expired invite clears pending auto-accept so later invites still ask for consent', (): void => {
  const listeners: Set<(event: LiveEvent) => void> = new Set<(event: LiveEvent) => void>();
  const answers: (readonly [number, boolean])[] = [];
  const store: KeyValueStore = memoryStore('Wren');

  startInviteJoin({
    live: {
      canParty: (): boolean => true,
      subscribe: (listener: (event: LiveEvent) => void): (() => void) => {
        listeners.add(listener);
        return (): void => void listeners.delete(listener);
      },
    },
    party: {
      state: (): PartyState => NO_PARTY,
      available: (): boolean => true,
      invite: (): boolean => true,
      answer: (id: number, accept: boolean): boolean => {
        answers.push([id, accept]);
        return true;
      },
    },
    store,
    selfName: (): string | null => 'Ash',
    notify: (): void => {},
  });

  for (const listener of listeners) listener({ type: 'welcome', you: '1', chat: [] });
  for (const listener of listeners) listener({ type: 'party', frame: { type: 'party_note', kind: 'declined', name: 'Wren' } });
  for (const listener of listeners) listener({ type: 'party', frame: { type: 'party_invited', id: 12, from: 'Wren', level: 20, expiresAt: 99999 } });
  assert.deepEqual(answers, []);
});
