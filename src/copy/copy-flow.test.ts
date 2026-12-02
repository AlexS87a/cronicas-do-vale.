import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CopyServerFrame } from '../../sim/copy/protocol.ts';
import type { LiveEvent, LiveListener } from '../backend/live.ts';
import type { CopyFlow } from './copy-flow.ts';
import { COPY_FLOW, createCopyFlow, joinShown, returnShown } from './copy-flow.ts';

interface Rig {
  readonly flow: CopyFlow;
  readonly sent: unknown[];
  readonly notes: string[];
  readonly state: { ready: boolean; party: boolean; saved: boolean; saves: number };
  emit(event: LiveEvent): void;
  server(frame: CopyServerFrame): void;
}

function rig(): Rig {
  const sent: unknown[] = [];
  const notes: string[] = [];
  const listeners: LiveListener[] = [];
  const state = { ready: true, party: true, saved: true, saves: 0 };
  const flow: CopyFlow = createCopyFlow({
    live: {
      canCopy: (): boolean => state.ready,
      copy: (frame: string): boolean => {
        if (!state.ready) return false;
        sent.push(JSON.parse(frame));
        return true;
      },
      subscribe: (listener: LiveListener): (() => void) => {
        listeners.push(listener);
        return (): void => undefined;
      },
    },
    inParty: (): boolean => state.party,
    save: (): Promise<boolean> => {
      state.saves += 1;
      return Promise.resolve(state.saved);
    },
  });
  flow.onNote((text: string): void => {
    notes.push(text);
  });
  const emit = (event: LiveEvent): void => {
    for (const listener of listeners) listener(event);
  };
  return { flow, sent, notes, state, emit, server: (frame: CopyServerFrame): void => emit({ type: 'copy', frame }) };
}

const ENTERED: CopyServerFrame = { type: 'copy_enter', zone: 'under_hall', hero: 3 };

function stepFrame(time: number): CopyServerFrame {
  return { type: 'copy_frame', frame: { hero: 3, section: { time }, self: {}, lists: {}, cells: null }, events: [], ack: null };
}

async function entered(): Promise<Rig> {
  const r: Rig = rig();
  assert.equal(await r.flow.enter(), true);
  r.server(ENTERED);
  return r;
}

void test('entering saves first and asks for the copy only once the save has reached the server', async (): Promise<void> => {
  const r: Rig = rig();
  const asked: Promise<boolean> = r.flow.enter();
  assert.equal(r.flow.phase().kind, 'saving');
  assert.equal(r.flow.remote(), false);
  assert.deepEqual(r.sent, []);
  assert.equal(await asked, true);
  assert.equal(r.state.saves, 1);
  assert.deepEqual(r.sent, [{ type: 'copy_enter' }]);
  assert.equal(r.flow.phase().kind, 'asking');
  assert.equal(r.flow.remote(), true);
  r.server(ENTERED);
  assert.deepEqual(r.flow.phase(), { kind: 'in', zone: 'under_hall', hero: 3 });
  assert.deepEqual(r.flow.take(), [ENTERED]);
});

void test('a save that has not reached the server, a missing party or a closed socket asks for nothing', async (): Promise<void> => {
  const unsaved: Rig = rig();
  unsaved.state.saved = false;
  assert.equal(await unsaved.flow.enter(), false);
  assert.deepEqual(unsaved.flow.phase(), { kind: 'off' });
  assert.deepEqual(unsaved.notes, [COPY_FLOW.unsaved]);
  const alone: Rig = rig();
  alone.state.party = false;
  assert.equal(alone.flow.available(), false);
  assert.equal(await alone.flow.enter(), false);
  assert.deepEqual(alone.notes, [COPY_FLOW.noParty]);
  const closed: Rig = rig();
  closed.state.ready = false;
  assert.equal(await closed.flow.enter(), false);
  assert.deepEqual(closed.notes, [COPY_FLOW.unsent]);
  for (const r of [unsaved, alone, closed]) assert.deepEqual(r.sent, []);
});

void test('a refusal before entering goes back to the home world with a note and holds nothing', async (): Promise<void> => {
  const r: Rig = rig();
  await r.flow.enter();
  r.server({ type: 'copy_left', reason: 'refused' });
  assert.deepEqual(r.flow.phase(), { kind: 'off' });
  assert.equal(r.flow.remote(), false);
  assert.deepEqual(r.notes, [COPY_FLOW.refused]);
});

void test('frames are held in order for the game loop, and commands go out only while inside', async (): Promise<void> => {
  const r: Rig = rig();
  assert.equal(r.flow.command({ type: 'stop' }), null);
  await r.flow.enter();
  assert.equal(r.flow.command({ type: 'stop' }), null);
  r.server(stepFrame(1));
  r.server(ENTERED);
  r.server(stepFrame(2));
  r.server(stepFrame(3));
  assert.deepEqual(r.flow.take(), [ENTERED, stepFrame(2), stepFrame(3)]);
  assert.deepEqual(r.flow.take(), []);
  assert.equal(r.flow.command({ type: 'stop' }), 1);
  assert.equal(r.flow.command({ type: 'stop' }), 2);
  assert.deepEqual(r.sent, [{ type: 'copy_enter' }, { type: 'copy_command', command: { type: 'stop' }, seq: 1 }, { type: 'copy_command', command: { type: 'stop' }, seq: 2 }]);
});

void test('after a reconnect the flow asks again and waits for the fresh entry before holding frames', async (): Promise<void> => {
  const r: Rig = await entered();
  r.flow.take();
  r.emit({ type: 'gone' });
  r.emit({ type: 'welcome', you: 'c2', chat: [] });
  assert.deepEqual(r.sent, [{ type: 'copy_enter' }, { type: 'copy_enter' }]);
  r.server(stepFrame(4));
  assert.equal(r.flow.command({ type: 'stop' }), null);
  assert.deepEqual(r.flow.take(), []);
  r.server(ENTERED);
  r.server(stepFrame(5));
  assert.deepEqual(r.flow.take(), [ENTERED, stepFrame(5)]);
});

void test('frames piling past the limit are dropped and the copy is asked for a fresh full frame', async (): Promise<void> => {
  const r: Rig = await entered();
  for (let at: number = 0; at < COPY_FLOW.heldFrames + 1; at += 1) r.server(stepFrame(at));
  assert.deepEqual(r.flow.take(), []);
  assert.deepEqual(r.sent, [{ type: 'copy_enter' }, { type: 'copy_enter' }]);
  r.flow.resync();
  assert.deepEqual(r.sent, [{ type: 'copy_enter' }, { type: 'copy_enter' }, { type: 'copy_enter' }]);
});

void test('leaving from inside waits for the server, and its answer moves the flow to left until the page reloads', async (): Promise<void> => {
  const r: Rig = await entered();
  r.flow.leave();
  assert.equal(r.flow.phase().kind, 'in');
  assert.deepEqual(r.sent, [{ type: 'copy_enter' }, { type: 'copy_leave' }]);
  r.server({ type: 'copy_left', reason: 'left' });
  assert.deepEqual(r.flow.phase(), { kind: 'left', reason: 'left' });
  assert.equal(r.flow.remote(), true);
  assert.deepEqual(r.notes, [COPY_FLOW.returning]);
  r.server(ENTERED);
  assert.deepEqual(r.flow.phase(), { kind: 'left', reason: 'left' });
  assert.equal(await r.flow.enter(), false);
});

void test('a copy that closes under its members, or a leave with no socket, still returns them home', async (): Promise<void> => {
  const closed: Rig = await entered();
  closed.server({ type: 'copy_left', reason: 'closed' });
  assert.deepEqual(closed.flow.phase(), { kind: 'left', reason: 'closed' });
  assert.deepEqual(closed.notes, [COPY_FLOW.closed]);
  const cut: Rig = await entered();
  cut.state.ready = false;
  cut.flow.leave();
  assert.deepEqual(cut.flow.phase(), { kind: 'left', reason: 'left' });
});

void test('leaving while the save is still on its way never asks for the copy', async (): Promise<void> => {
  const r: Rig = rig();
  const asked: Promise<boolean> = r.flow.enter();
  r.flow.leave();
  assert.equal(await asked, false);
  assert.deepEqual(r.sent, []);
  assert.deepEqual(r.flow.phase(), { kind: 'off' });
});

void test('Join shows only for an online member while nothing is asked, and Return only while asking or inside', (): void => {
  assert.equal(joinShown({ kind: 'off' }, true, true), true);
  assert.equal(joinShown({ kind: 'off' }, false, true), false);
  assert.equal(joinShown({ kind: 'off' }, true, false), false);
  assert.equal(joinShown({ kind: 'saving' }, true, true), false);
  assert.equal(joinShown({ kind: 'in', zone: 'under_hall', hero: 3 }, true, true), false);
  assert.equal(returnShown({ kind: 'off' }), false);
  assert.equal(returnShown({ kind: 'saving' }), false);
  assert.equal(returnShown({ kind: 'asking' }), true);
  assert.equal(returnShown({ kind: 'in', zone: 'under_hall', hero: 3 }), true);
  assert.equal(returnShown({ kind: 'left', reason: 'left' }), false);
});

void test('Return while asking waits for the answer: a refusal goes home quietly and an entry is left at once', async (): Promise<void> => {
  const refused: Rig = rig();
  await refused.flow.enter();
  refused.flow.leave();
  assert.equal(refused.flow.phase().kind, 'asking');
  assert.deepEqual(refused.sent, [{ type: 'copy_enter' }]);
  refused.server({ type: 'copy_left', reason: 'refused' });
  assert.deepEqual(refused.flow.phase(), { kind: 'off' });
  assert.deepEqual(refused.notes, []);
  const answered: Rig = rig();
  await answered.flow.enter();
  answered.flow.leave();
  answered.server(ENTERED);
  assert.deepEqual(answered.sent, [{ type: 'copy_enter' }, { type: 'copy_leave' }]);
  answered.server({ type: 'copy_left', reason: 'left' });
  assert.deepEqual(answered.flow.phase(), { kind: 'left', reason: 'left' });
  assert.equal(await answered.flow.enter(), false);
});

void test('the game stops stepping at home from the moment Join is pressed, while its save still goes through', async (): Promise<void> => {
  const r: Rig = rig();
  assert.equal(r.flow.drives(), false);
  const asked: Promise<boolean> = r.flow.enter();
  assert.equal(r.flow.drives(), true);
  assert.equal(r.flow.remote(), false);
  await asked;
  assert.equal(r.flow.drives(), true);
  assert.equal(r.flow.remote(), true);
  r.server({ type: 'copy_left', reason: 'refused' });
  assert.equal(r.flow.drives(), false);
});

void test('a re-ask that cannot be sent goes home instead of waiting for an entry that never comes', async (): Promise<void> => {
  const asking: Rig = rig();
  await asking.flow.enter();
  asking.state.ready = false;
  asking.emit({ type: 'welcome', you: 'c2', chat: [] });
  assert.deepEqual(asking.flow.phase(), { kind: 'off' });
  assert.deepEqual(asking.notes, [COPY_FLOW.unsent]);
  const inside: Rig = await entered();
  inside.state.ready = false;
  inside.flow.resync();
  assert.deepEqual(inside.flow.phase(), { kind: 'left', reason: 'left' });
  assert.deepEqual(inside.notes, [COPY_FLOW.returning]);
});

void test('a Return while asking ends at once when the socket drops before the answer', async (): Promise<void> => {
  const r: Rig = rig();
  await r.flow.enter();
  r.flow.leave();
  r.emit({ type: 'gone' });
  assert.deepEqual(r.flow.phase(), { kind: 'off' });
  assert.deepEqual(r.notes, []);
});

void test('a Return while asking waits through chat and friend traffic, then leaves the copy the server opens', async (): Promise<void> => {
  const r: Rig = rig();
  await r.flow.enter();
  r.flow.leave();
  r.emit({ type: 'friends' });
  r.emit({ type: 'left', id: 'c9' });
  assert.equal(r.flow.phase().kind, 'asking');
  r.server(ENTERED);
  assert.deepEqual(r.sent, [{ type: 'copy_enter' }, { type: 'copy_leave' }]);
});

void test('a Return whose answer is lost to a dropped socket is sent again once the copy takes the player back', async (): Promise<void> => {
  const r: Rig = await entered();
  r.flow.leave();
  r.emit({ type: 'gone' });
  r.emit({ type: 'welcome', you: 'c2', chat: [] });
  assert.deepEqual(r.sent, [{ type: 'copy_enter' }, { type: 'copy_leave' }, { type: 'copy_enter' }]);
  r.server(ENTERED);
  assert.deepEqual(r.sent, [{ type: 'copy_enter' }, { type: 'copy_leave' }, { type: 'copy_enter' }, { type: 'copy_leave' }]);
  r.server({ type: 'copy_left', reason: 'refused' });
  assert.deepEqual(r.flow.phase(), { kind: 'left', reason: 'refused' });
  assert.deepEqual(r.notes, [COPY_FLOW.returning]);
});
