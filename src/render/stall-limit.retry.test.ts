import assert from 'node:assert/strict';
import test from 'node:test';
import type { FakeTimers } from '../../test/backend-support.ts';
import { createFakeClock, createFakeTimers, settle } from '../../test/backend-support.ts';
import type { LoadAttempt } from './stall-limit.ts';
import { LoadStalled, withStallRetries } from './stall-limit.ts';

type Answer = 'silent' | 'answer' | 'drop' | 'http';

interface Attempts {
  readonly started: () => number;
  readonly seen: readonly number[];
  readonly aborted: readonly number[];
  readonly start: (progress: () => void, attempt: number) => LoadAttempt<string>;
}

const ANSWERS: Readonly<Record<Answer, (count: number) => Promise<string>>> = {
  silent: (): Promise<string> => new Promise<string>((): void => undefined),
  answer: (count: number): Promise<string> => Promise.resolve(`model on try ${count}`),
  drop: (): Promise<string> => Promise.reject(new TypeError('Failed to fetch')),
  http: (): Promise<string> => Promise.reject(new Error('fetch for "models/x.glb" responded with 404: Not Found')),
};

function scripted(answers: readonly Answer[]): Attempts {
  let count: number = 0;
  const seen: number[] = [];
  const aborted: number[] = [];
  return {
    started: (): number => count,
    seen,
    aborted,
    start: (_progress: () => void, attempt: number): LoadAttempt<string> => {
      seen.push(attempt);
      const answer: Answer = answers[count] ?? 'silent';
      count += 1;
      return { done: ANSWERS[answer](count), abort: (): void => void aborted.push(attempt) };
    },
  };
}

function fakeTimers(): FakeTimers {
  return createFakeTimers(createFakeClock());
}

void test('a load that stalls once is asked for again and the second answer is used', async (): Promise<void> => {
  const fake: FakeTimers = fakeTimers();
  const attempts: Attempts = scripted(['silent', 'answer']);
  const result: Promise<string> = withStallRetries(attempts.start, fake.timers, 1000, 'models/x.glb', 3);
  await fake.advance(1000);
  assert.equal(await result, 'model on try 2');
  assert.deepEqual(attempts.seen, [1, 2]);
  assert.deepEqual(attempts.aborted, [1]);
  assert.equal(fake.pending(), 0);
});

void test('a dropped connection is asked for again', async (): Promise<void> => {
  const fake: FakeTimers = fakeTimers();
  const attempts: Attempts = scripted(['drop', 'answer']);
  assert.equal(await withStallRetries(attempts.start, fake.timers, 1000, 'models/x.glb', 3), 'model on try 2');
  assert.deepEqual(attempts.seen, [1, 2]);
  assert.deepEqual(attempts.aborted, []);
});

void test('a load that stalls on every try rejects as stalled after the last try', async (): Promise<void> => {
  const fake: FakeTimers = fakeTimers();
  const attempts: Attempts = scripted(['silent', 'silent', 'silent', 'answer']);
  const outcome: Promise<unknown> = withStallRetries(attempts.start, fake.timers, 1000, 'models/x.glb', 3).catch((error: unknown): unknown => error);
  await fake.advance(1000);
  await settle();
  await fake.advance(1000);
  await settle();
  await fake.advance(1000);
  const error: unknown = await outcome;
  assert.ok(error instanceof LoadStalled);
  assert.equal(attempts.started(), 3);
  assert.deepEqual(attempts.aborted, [1, 2, 3]);
  assert.equal(fake.pending(), 0);
});

void test('an HTTP error is not asked for again', async (): Promise<void> => {
  const fake: FakeTimers = fakeTimers();
  const attempts: Attempts = scripted(['http', 'answer']);
  await assert.rejects(withStallRetries(attempts.start, fake.timers, 1000, 'models/x.glb', 3), /404/);
  assert.equal(attempts.started(), 1);
});
