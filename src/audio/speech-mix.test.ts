import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Vec2 } from '../../sim/math.ts';
import { MIX } from './mix.ts';
import type { Placement } from './mix.ts';
import { SPEECH_MIX, speechGain, speechPlacement } from './speech-mix.ts';
import type { Spot } from './speech-mix.ts';

function at(distance: number, offset: number = 0): (position: Vec2) => Spot {
  return (): Spot => ({ distance, offset });
}

const SPOT: Vec2 = { x: 3, z: 4 };

void test('a voice is full near the hearer and fades to nothing only at the far side of a room', (): void => {
  assert.equal(speechGain(0, false), 1);
  assert.equal(speechGain(SPEECH_MIX.nearDistance, false), 1);
  assert.equal(speechGain(SPEECH_MIX.reach, false), 0);
  let previous: number = 1;
  for (let distance: number = 0; distance <= SPEECH_MIX.reach + 10; distance += 2) {
    const gain: number = speechGain(distance, false);
    assert.ok(gain <= previous);
    previous = gain;
  }
  assert.ok(speechGain(MIX.farDistance - 4, false) > 0.2);
});

void test('a line meant for the hearer never falls below its floor however far he stands', (): void => {
  for (const distance of [0, 20, SPEECH_MIX.reach, SPEECH_MIX.reach * 3]) assert.ok(speechGain(distance, true) >= SPEECH_MIX.meantFloor);
  assert.equal(speechGain(0, true), 1);
});

void test('a voice is placed by distance and side, and a line from out of earshot is not played', (): void => {
  const near: Placement | null = speechPlacement({ kind: 'there', at: SPOT, meant: false }, at(2, 0.5));
  assert.ok(near !== null);
  assert.equal(near.gain, 1);
  assert.ok(near.pan > 0);
  assert.equal(speechPlacement({ kind: 'there', at: SPOT, meant: false }, at(SPEECH_MIX.reach + 1)), null);
  assert.equal(speechPlacement({ kind: 'there', at: SPOT, meant: true }, at(SPEECH_MIX.reach + 1))?.gain, SPEECH_MIX.meantFloor);
});

void test('a line meant for a hearer in another place is heard centred at its own level', (): void => {
  const calls: Vec2[] = [];
  const placed: Placement | null = speechPlacement({ kind: 'afar' }, (position: Vec2): Spot => {
    calls.push(position);
    return { distance: 0, offset: 0 };
  });
  assert.deepEqual(placed, { gain: SPEECH_MIX.afarGain, pan: 0 });
  assert.deepEqual(calls, []);
});
