import assert from 'node:assert/strict';
import { test } from 'node:test';
import { content, createHarness, makeSave } from '../../test/backend-support.ts';
import type { Harness, RecordedRequest } from '../../test/backend-support.ts';
import { isFields } from '../../sim/content/read.ts';
import { must } from '../../test/support.ts';
import type { FetchFn } from './api.ts';
import type { Backend } from './backend.ts';
import { createBackend } from './create.ts';
import { readStashRecord, STASH_KEY } from './shared-stash.ts';

const URL_A: string = 'http://localhost:8787';
const QUIET = { info: (): void => undefined, warn: (): void => undefined };

interface GoldLogin {
  gold: number | null;
  revision: number;
  readonly fetch: FetchFn;
}

function sharing(harness: Harness, gold: number | null, revision: number): GoldLogin {
  const login: GoldLogin = {
    gold,
    revision,
    fetch: async (url: string, init: RequestInit): Promise<Response> => {
      const method: string = init.method ?? 'GET';
      const sent: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : null;
      const answer: Response = await harness.server.fetch(url, init);
      if (new URL(url).pathname !== '/v1/save' || answer.status !== 200) return answer;
      const body: unknown = await answer.json();
      assert.ok(isFields(body));
      const extra: Record<string, unknown> = {};
      const stash: Record<string, unknown> = login.gold === null ? { items: [], revision: login.revision } : { items: [], gold: login.gold, revision: login.revision };
      if (method === 'GET') extra['stash'] = stash;
      if (method === 'PUT' && isFields(sent) && 'stashRevision' in sent && isFields(sent['save'])) {
        const savedGold: unknown = sent['save']['gold'];
        if (sent['sharedGold'] === true && typeof savedGold === 'number') login.gold = savedGold;
        login.revision += 1;
        extra['stashRevision'] = login.revision;
      }
      return new Response(JSON.stringify({ ...body, ...extra }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    },
  };
  return login;
}

function open(harness: Harness, fetch: FetchFn): Backend {
  return createBackend(content, URL_A, { fetch, store: harness.store, clock: harness.clock.read, timers: harness.timers.timers, log: QUIET, characterKeys: [] });
}

function lastPut(harness: Harness): Readonly<Record<string, unknown>> {
  const request: RecordedRequest = must(harness.server.requests.findLast((entry: RecordedRequest): boolean => entry.method === 'PUT'), 'a PUT');
  assert.ok(isFields(request.body));
  return request.body;
}

void test('a character is given the login gold, and its save hands its gold back to the login', async (): Promise<void> => {
  const harness: Harness = createHarness();
  const login: GoldLogin = sharing(harness, 31_200, 3);
  const backend: Backend = open(harness, login.fetch);
  await backend.load();
  assert.equal(backend.gold(), 31_200);
  backend.save({ ...makeSave(2, 0), gold: 29_000 });
  await harness.timers.advance(1000);
  assert.equal(lastPut(harness)['sharedGold'], true);
  assert.equal(login.gold, 29_000);
  assert.equal(readStashRecord(content, harness.store.read(STASH_KEY))?.gold, 29_000);
});

void test('gold another character left on the login wins over the gold on this device', async (): Promise<void> => {
  const harness: Harness = createHarness();
  const login: GoldLogin = sharing(harness, 1_000, 3);
  const first: Backend = open(harness, login.fetch);
  await first.load();
  first.save({ ...makeSave(2, 0), gold: 1_500 });
  await harness.timers.advance(1000);
  first.close();
  login.gold = 8_000;
  login.revision += 1;
  const next: Backend = open(harness, login.fetch);
  await next.load();
  assert.equal(next.gold(), 8_000);
});

void test('gold earned while the cloud was away is kept when the cloud still has the revision it came from', async (): Promise<void> => {
  const harness: Harness = createHarness();
  const login: GoldLogin = sharing(harness, 1_000, 3);
  const first: Backend = open(harness, login.fetch);
  await first.load();
  harness.server.goDown();
  first.save({ ...makeSave(2, 0), gold: 2_400 });
  first.close();
  harness.server.comeUp();
  const next: Backend = open(harness, login.fetch);
  await next.load();
  assert.equal(next.gold(), 2_400);
});

void test('a save left unsent on this device goes out with the login gold, not the character\'s own', async (): Promise<void> => {
  const harness: Harness = createHarness();
  const login: GoldLogin = sharing(harness, 31_200, 3);
  const first: Backend = open(harness, login.fetch);
  await first.load();
  harness.server.goDown();
  first.save({ ...makeSave(2, 0), gold: 31_000 });
  first.close();
  harness.store.write(STASH_KEY, JSON.stringify({ items: [], account: null, epoch: null, revision: null }));
  harness.server.comeUp();
  const next: Backend = open(harness, login.fetch);
  await next.load();
  assert.equal(next.gold(), 31_200);
  await harness.timers.advance(1000);
  assert.equal(lastPut(harness)['sharedGold'], true);
  assert.equal(login.gold, 31_200);
});

void test('a server whose stash carries no gold leaves each character its own gold and is never told gold is shared', async (): Promise<void> => {
  const harness: Harness = createHarness();
  const login: GoldLogin = sharing(harness, null, 3);
  const backend: Backend = open(harness, login.fetch);
  await backend.load();
  assert.equal(backend.gold(), null);
  backend.save({ ...makeSave(2, 0), gold: 700 });
  await harness.timers.advance(1000);
  assert.equal('stashRevision' in lastPut(harness), true);
  assert.equal('sharedGold' in lastPut(harness), false);
  assert.equal(readStashRecord(content, harness.store.read(STASH_KEY))?.gold, null);
});
