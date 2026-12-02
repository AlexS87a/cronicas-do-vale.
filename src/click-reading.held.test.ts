import assert from 'node:assert/strict';
import test from 'node:test';
import type { ClickFacts, ClickKind, PressLatch } from './click-reading.ts';
import { describeInput, latchOf, resolveClick } from './click-reading.ts';

const HELD_MOVE: ClickFacts = { fresh: false, player: false, dialogue: false, ground: true, target: false, shift: false, person: 'none', item: false, chest: false, station: false, portal: false, heldExit: false, latch: 'move', exit: false, travelling: false, keys: false, armed: true };

void test('a held move press stays a move when a monster, a person or a thing passes under the pointer', (): void => {
  const passing: readonly Partial<ClickFacts>[] = [{}, { target: true }, { target: true, keys: true }, { person: 'body' }, { person: 'label' }, { chest: true }, { station: true }, { portal: true }];
  for (const facts of passing) assert.deepEqual(resolveClick({ ...HELD_MOVE, ...facts }), { kind: 'move', reason: 'move press held' }, JSON.stringify(facts));
});

void test('a fresh press on a monster still attacks with the left skill', (): void => {
  assert.deepEqual(resolveClick({ ...HELD_MOVE, fresh: true, latch: 'none', target: true }), { kind: 'skill', reason: 'monster under pointer' });
});

void test('a press that began on a monster keeps attacking while held, after the monster leaves the pointer', (): void => {
  const passing: readonly Partial<ClickFacts>[] = [{ target: true }, {}, { person: 'body' }, { chest: true }, { exit: true }, { shift: true }];
  for (const facts of passing) assert.deepEqual(resolveClick({ ...HELD_MOVE, latch: 'skill', ...facts }), { kind: 'skill', reason: 'skill press held' }, JSON.stringify(facts));
  assert.deepEqual(resolveClick({ ...HELD_MOVE, latch: 'skill', armed: false }), { kind: 'move', reason: null });
});

void test('a held press with no latch reads the pointer as before', (): void => {
  assert.equal(resolveClick({ ...HELD_MOVE, latch: 'none', target: true }).kind, 'skill');
  assert.equal(resolveClick({ ...HELD_MOVE, latch: 'none' }).kind, 'move');
});

void test('only a move or a skill press latches', (): void => {
  const kinds: readonly ClickKind[] = ['move', 'talk', 'skill', 'pickup', 'open', 'use', 'portal', 'exit', 'player', 'advance', 'swallowed', 'none'];
  const latches: readonly PressLatch[] = kinds.map(latchOf);
  assert.deepEqual(latches, ['move', 'none', 'skill', 'none', 'none', 'none', 'none', 'none', 'none', 'none', 'none', 'none']);
});

void test('shift during a held move press forces the left skill', (): void => {
  assert.deepEqual(resolveClick({ ...HELD_MOVE, shift: true }), { kind: 'skill', reason: 'shift held' });
  assert.deepEqual(resolveClick({ ...HELD_MOVE, shift: true, target: true }), { kind: 'skill', reason: 'monster under pointer' });
  assert.deepEqual(resolveClick({ ...HELD_MOVE, shift: true, armed: false }), { kind: 'move', reason: 'move press held' });
});

void test('a held move press over an exit keeps the exit rules', (): void => {
  const cases: readonly { readonly facts: Partial<ClickFacts>; readonly kind: ClickKind; readonly reason: string }[] = [
    { facts: { exit: true }, kind: 'move', reason: 'held over exit' },
    { facts: { exit: true, travelling: true }, kind: 'none', reason: 'already travelling' },
  ];
  for (const { facts, kind, reason } of cases) assert.deepEqual(resolveClick({ ...HELD_MOVE, ...facts }), { kind, reason }, JSON.stringify(facts));
});

void test('the latch never outranks another player, a dialogue or missing ground', (): void => {
  assert.equal(resolveClick({ ...HELD_MOVE, player: true }).kind, 'player');
  assert.equal(resolveClick({ ...HELD_MOVE, dialogue: true }).kind, 'advance');
  assert.equal(resolveClick({ ...HELD_MOVE, ground: false }).kind, 'none');
});

void test('the debug line names a held move press', (): void => {
  const line: string = describeInput({ click: resolveClick({ ...HELD_MOVE, target: true }), held: ['left'], inside: true, overUi: false, toggled: null, movement: 'click' });
  assert.equal(line, 'click move: move press held · held left · in canvas · moves by click');
});
