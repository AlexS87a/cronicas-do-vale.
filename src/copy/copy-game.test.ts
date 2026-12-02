import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers } from '../../test/backend-support.ts';
import type { FakeTimers } from '../../test/backend-support.ts';
import { worldIn } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { CopyServerFrame } from '../../sim/copy/protocol.ts';
import type { Command } from '../../sim/world/command-types.ts';
import type { World } from '../../sim/world/types.ts';
import type { CopyPhase } from './copy-flow.ts';
import type { CopyGame, CopyGameOptions } from './copy-game.ts';
import { COPY_GAME, startCopyGame } from './copy-game.ts';

interface Rig {
  readonly game: CopyGame;
  readonly timers: FakeTimers;
  readonly sent: Command[];
  readonly held: CopyServerFrame[];
  readonly counts: { reloads: number; resyncs: number; leaves: number };
  move(next: CopyPhase): void;
}

function rig(start: CopyPhase): Rig {
  const timers: FakeTimers = createFakeTimers(createFakeClock());
  const sent: Command[] = [];
  const held: CopyServerFrame[] = [];
  const counts = { reloads: 0, resyncs: 0, leaves: 0 };
  const listeners: (() => void)[] = [];
  let phase: CopyPhase = start;
  const flow: CopyGameOptions['flow'] = {
    phase: (): CopyPhase => phase,
    remote: (): boolean => phase.kind === 'asking' || phase.kind === 'in' || phase.kind === 'left',
    drives: (): boolean => phase.kind !== 'off',
    command: (command: Command): number => {
      sent.push(command);
      return sent.length;
    },
    take: (): CopyServerFrame[] => held.splice(0, held.length),
    resync: (): void => {
      counts.resyncs += 1;
    },
    leave: (): void => {
      counts.leaves += 1;
    },
    subscribe: (listener: () => void): (() => void) => {
      listeners.push(listener);
      return (): void => undefined;
    },
  };
  const game: CopyGame = startCopyGame({
    flow,
    reload: (): void => {
      counts.reloads += 1;
    },
    timers: timers.timers,
    clock: (): number => 0,
  });
  const move = (next: CopyPhase): void => {
    phase = next;
    for (const listener of listeners) listener();
  };
  return { game, timers, sent, held, counts, move };
}

const IN: CopyPhase = { kind: 'in', zone: 'under_hall', hero: 4 };

void test('queued commands go to the copy instead of the home world, and a broken frame asks for a fresh one', (): void => {
  const world: World = worldIn(loadContent(), 'under_hall', 2);
  const r: Rig = rig(IN);
  const queue: Command[] = [{ type: 'stop' }, { type: 'stop' }];
  r.held.push({ type: 'copy_enter', zone: 'under_hall', hero: 4 }, { type: 'copy_frame', frame: { hero: 5, section: {}, self: {}, lists: {}, cells: null }, events: [], ack: null });
  assert.deepEqual(r.game.step(world, queue), []);
  assert.deepEqual(queue, []);
  assert.equal(r.sent.length, 2);
  assert.equal(r.counts.resyncs, 1);
});

void test('once the copy is left the page reloads after the server has had time to store the save, and only once', async (): Promise<void> => {
  const r: Rig = rig(IN);
  r.move({ kind: 'left', reason: 'left' });
  r.move({ kind: 'left', reason: 'closed' });
  await r.timers.advance(COPY_GAME.settleMs - 1);
  assert.equal(r.counts.reloads, 0);
  await r.timers.advance(1);
  assert.equal(r.counts.reloads, 1);
  assert.equal(r.timers.pending(), 0);
});

void test('stopping play while in a copy leaves it, and play at home leaves nothing', (): void => {
  const inside: Rig = rig(IN);
  inside.game.played(true);
  assert.equal(inside.counts.leaves, 0);
  inside.game.played(false);
  inside.game.played(false);
  assert.equal(inside.counts.leaves, 1);
  const home: Rig = rig({ kind: 'off' });
  home.game.played(true);
  home.game.played(false);
  assert.equal(home.counts.leaves, 0);
  assert.equal(home.game.remote(), false);
});

void test('stopping play while the save before entering is still going cancels the entry', (): void => {
  const saving: Rig = rig({ kind: 'saving' });
  saving.game.played(true);
  saving.game.played(false);
  assert.equal(saving.counts.leaves, 1);
});
