import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers } from '../../test/backend-support.ts';
import { must } from '../../test/support.ts';
import type { FakeClock } from '../../test/backend-support.ts';
import { createLive, LIVE } from './live.ts';
import type { Live, SocketHandlers, Stand } from './live.ts';

interface Sent {
  readonly live: Live;
  readonly clock: FakeClock;
  readonly sent: unknown[];
}

const HIDEOUT: Stand = { zone: 'hideout', x: 20, z: 18, facing: 0 };
const LATE_MS: number = 40;

function entered(): Sent {
  const clock: FakeClock = createFakeClock();
  const sent: unknown[] = [];
  const opened: SocketHandlers[] = [];
  const live: Live = createLive({
    serverUrl: 'http://localhost:8787',
    open: (_url: string, given: SocketHandlers) => {
      opened.push(given);
      return {
        send: (text: string): boolean => {
          sent.push(JSON.parse(text));
          return true;
        },
        close: (): void => undefined,
      };
    },
    token: (): string | null => 'secret-token',
    clock: clock.read,
    timers: createFakeTimers(clock).timers,
    random: (): number => 1,
  });
  live.update(HIDEOUT);
  must(opened[0], 'a socket was opened').open();
  must(opened[0], 'a socket was opened').message(JSON.stringify({ type: 'welcome' }));
  live.update(HIDEOUT);
  return { live, clock, sent };
}

function next(state: Sent, stand: Stand): unknown {
  state.clock.now += LIVE.moveEveryMs;
  const before: number = state.sent.length;
  state.live.update(stand);
  return state.sent.length === before ? null : state.sent[state.sent.length - 1];
}

void test('a move is stamped with the time its place belongs to, not the time it is sent', (): void => {
  const state: Sent = entered();
  const at: number = state.clock.now + LIVE.moveEveryMs - LATE_MS;
  assert.deepEqual(next(state, { ...HIDEOUT, x: 20.15, at }), { type: 'move', x: 20.15, z: 18, facing: 0, t: at });
});

void test('a move with no place time is stamped when it is sent', (): void => {
  const state: Sent = entered();
  assert.deepEqual(next(state, { ...HIDEOUT, x: 20.15 }), { type: 'move', x: 20.15, z: 18, facing: 0, t: state.clock.now });
});

void test('a place time later than the clock is stamped with the clock', (): void => {
  const state: Sent = entered();
  const at: number = state.clock.now + LIVE.moveEveryMs + LATE_MS;
  assert.deepEqual(next(state, { ...HIDEOUT, x: 20.15, at }), { type: 'move', x: 20.15, z: 18, facing: 0, t: state.clock.now });
});
