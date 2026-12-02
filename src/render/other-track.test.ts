import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTrack, fadeToward, placeAt, placeTrack, pushSample, stepTrack, trackTime, TRACK } from './other-track.ts';
import type { Track, TrackPose } from './other-track.ts';

const FRAME: number = 1 / 60;
const FRAME_MS: number = FRAME * 1000;
const PACE: number = 1.5;
const BATCH_MS: number = 200;

interface Sent {
  readonly placedAt: number;
  readonly x: number;
}

interface Delivery {
  readonly arrival: number;
  readonly moves: readonly Sent[];
}

interface Watched {
  readonly fastest: number;
  readonly starts: number;
  readonly stops: number;
  readonly finalX: number;
  readonly stoppedWhileWalking: boolean;
}

function seeded(seed: number): () => number {
  let state: number = seed;
  return (): number => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return state / 4_294_967_296;
  };
}

function step(track: Track, dt: number, held: boolean = false): TrackPose {
  const found: TrackPose | null = stepTrack(track, dt, held);
  assert.ok(found !== null);
  return found;
}

function walkStream(random: () => number, walkFromMs: number, walkUntilMs: number): readonly Delivery[] {
  const sends: Sent[] = [];
  let sentAt: number = 0;
  while (sentAt < walkUntilMs + 3000) {
    sentAt += random() < 0.5 ? 100 : 200;
    const walked: number = Math.max(0, Math.min(sentAt, walkUntilMs) - walkFromMs) / 1000;
    if (sentAt < walkFromMs || sentAt > walkUntilMs + 200) continue;
    sends.push({ placedAt: sentAt, x: walked * PACE });
  }
  const deliveries: Delivery[] = [];
  let arrival: number = 0;
  for (let tick: number = BATCH_MS; tick < walkUntilMs + 3000; tick += BATCH_MS) {
    const newest: Sent | undefined = sends.findLast((sent: Sent): boolean => sent.placedAt <= tick && sent.placedAt > tick - BATCH_MS);
    if (newest === undefined) continue;
    const spike: number = random() < 0.04 ? 300 : 0;
    arrival = Math.max(arrival, tick + 30 + random() * 90 + spike + (random() < 0.5 ? 0 : 20));
    deliveries.push({ arrival, moves: [newest] });
  }
  return deliveries;
}

function watch(deliveries: readonly Delivery[], endMs: number, stamped: boolean): Watched {
  const track: Track = createTrack({ at: 0, x: 0, z: 0, facing: 0 });
  let next: number = 0;
  let previous: TrackPose = step(track, 0);
  let fastest: number = 0;
  let starts: number = 0;
  let stops: number = 0;
  let stoppedWhileWalking: boolean = false;
  let lastX: number = 0;
  for (let now: number = 0; now < endMs; now += FRAME_MS) {
    for (let delivery: Delivery | undefined = deliveries[next]; delivery !== undefined && delivery.arrival <= now; delivery = deliveries[next]) {
      for (const move of delivery.moves) pushSample(track, { at: trackTime(track, delivery.arrival, stamped ? move.placedAt : undefined), x: move.x, z: 0, facing: 0 });
      lastX = Math.max(lastX, ...delivery.moves.map((move: Sent): number => move.x));
      next += 1;
    }
    const pose: TrackPose = step(track, FRAME);
    fastest = Math.max(fastest, Math.abs(pose.x - previous.x) / FRAME);
    if (pose.moving && !previous.moving) starts += 1;
    if (!pose.moving && previous.moving) {
      stops += 1;
      if (pose.x < lastX - PACE * 0.5) stoppedWhileWalking = true;
    }
    previous = pose;
  }
  return { fastest, starts, stops, finalX: previous.x, stoppedWhileWalking };
}

void test('a walk sent at uneven times, batched and held up on the way is drawn at walking pace, with one start and one stop', (): void => {
  for (let seed: number = 1; seed <= 40; seed += 1) {
    const random: () => number = seeded(seed);
    const deliveries: readonly Delivery[] = walkStream(random, 1000, 7000);
    const seen: Watched = watch(deliveries, 12_000, true);
    assert.ok(seen.fastest <= PACE * (1 + TRACK.catchUp) + 0.01, `seed ${seed}: drawn at ${seen.fastest.toFixed(2)} m/s`);
    assert.equal(seen.starts, 1, `seed ${seed}: started ${seen.starts} times`);
    assert.equal(seen.stops, 1, `seed ${seed}: stopped ${seen.stops} times`);
    assert.ok(!seen.stoppedWhileWalking, `seed ${seed}: stopped before the end of the walk`);
    assert.ok(Math.abs(seen.finalX - 6 * PACE) < 1e-6, `seed ${seed}: ended at ${seen.finalX}`);
  }
});

void test('places held up longer than the lead stop the body once, never with a dash, and the lead grows past the hold-up', (): void => {
  const deliveries: Delivery[] = [];
  const stalls: readonly number[] = [2000, 4000];
  for (let placedAt: number = 1000; placedAt <= 6000; placedAt += BATCH_MS) {
    const stall: number | undefined = stalls.find((start: number): boolean => placedAt >= start && placedAt < start + 700);
    const arrival: number = stall === undefined ? placedAt + 40 : stall + 740;
    deliveries.push({ arrival, moves: [{ placedAt, x: ((placedAt - 1000) / 1000) * PACE }] });
  }
  const seen: Watched = watch(deliveries, 10_000, true);
  assert.ok(seen.fastest <= PACE * (1 + TRACK.catchUp) + 0.01, `drawn at ${seen.fastest.toFixed(2)} m/s`);
  assert.equal(seen.starts, 2);
  assert.equal(seen.stops, 2);
  assert.ok(Math.abs(seen.finalX - 5 * PACE) < 1e-6);
});

void test('a held track does not move, then walks on from the same spot no faster than it was walked', (): void => {
  const track: Track = createTrack({ at: 0, x: 0, z: 0, facing: 0 });
  for (let at: number = 100; at <= 4000; at += 100) pushSample(track, { at, x: (at / 1000) * PACE, z: 0, facing: 0 });
  let previous: TrackPose = step(track, FRAME, true);
  for (let frame: number = 0; frame < 60; frame += 1) {
    const pose: TrackPose = step(track, FRAME, true);
    assert.equal(pose.x, previous.x);
    previous = pose;
  }
  for (let frame: number = 0; frame < 600; frame += 1) {
    const pose: TrackPose = step(track, FRAME);
    assert.ok(pose.x - previous.x <= PACE * (1 + TRACK.catchUp) * FRAME + 1e-9, `moved ${pose.x - previous.x} m in a frame`);
    previous = pose;
  }
  assert.equal(previous.x, 4 * PACE);
});

void test('one who stood still starts walking from where they stood, not with a jump', (): void => {
  const track: Track = createTrack({ at: 0, x: 0, z: 0, facing: 0 });
  pushSample(track, { at: 5000, x: 0.3, z: 0, facing: 0 });
  pushSample(track, { at: 5200, x: 0.6, z: 0, facing: 0 });
  const first: TrackPose = step(track, FRAME);
  assert.equal(first.x, 0);
  let previous: TrackPose = first;
  for (let frame: number = 0; frame < 120; frame += 1) {
    const pose: TrackPose = step(track, FRAME);
    assert.ok(pose.x - previous.x <= PACE * (1 + TRACK.catchUp) * FRAME + 1e-9);
    previous = pose;
  }
  assert.equal(previous.x, 0.6);
});

void test('past the last place the body eases to a stand and its speed settles to zero', (): void => {
  const track: Track = createTrack({ at: 0, x: 0, z: 0, facing: 0 });
  for (let at: number = 200; at <= 1000; at += 200) pushSample(track, { at, x: at / 1000, z: 2, facing: 0.5 });
  let pose: TrackPose = step(track, FRAME);
  for (let frame: number = 0; frame < 240; frame += 1) pose = step(track, FRAME);
  assert.deepEqual(pose, { x: 1, z: 2, facing: Math.PI / 2, speed: 0, moving: false });
});

void test('between two places the body is placed on the line and faces along it', (): void => {
  const track: Track = createTrack({ at: 0, x: 0, z: 0, facing: 0 });
  pushSample(track, { at: 200, x: 1, z: 0, facing: 0 });
  assert.deepEqual(placeAt(track, 100), { x: 0.5, z: 0, facing: Math.PI / 2, speed: 5 });
  assert.deepEqual(placeAt(track, -50), { x: 0, z: 0, facing: 0, speed: 0 });
});

void test('turning on the spot takes the short way round', (): void => {
  const track: Track = createTrack({ at: 0, x: 0, z: 0, facing: 3 });
  pushSample(track, { at: 200, x: 0, z: 0, facing: -3 });
  const turned: number = placeAt(track, 100)?.facing ?? 0;
  assert.ok(Math.abs(Math.abs(turned) - Math.PI) < 0.01, `facing ${turned.toFixed(3)}`);
});

void test('places the body has passed are dropped, out-of-order ones ignored, and a placed track starts over', (): void => {
  const track: Track = createTrack({ at: 0, x: 0, z: 0, facing: 0 });
  for (let at: number = 200; at <= 10_000; at += 200) {
    pushSample(track, { at, x: at / 1000, z: 0, facing: 0 });
    step(track, BATCH_MS / 1000);
  }
  pushSample(track, { at: 100, x: 99, z: 0, facing: 0 });
  assert.ok(track.samples.length <= TRACK.leadMs / BATCH_MS + 3, `kept ${track.samples.length}`);
  assert.ok(track.samples.every((sample: { readonly x: number }): boolean => sample.x !== 99));
  placeTrack(track, { at: 10_000, x: 5, z: 5, facing: 0 });
  assert.equal(track.samples.length, 1);
  assert.deepEqual(step(track, FRAME), { x: 5, z: 5, facing: 0, speed: 0, moving: false });
});

void test('server times are kept apart by their own spacing, whenever they arrive', (): void => {
  const track: Track = createTrack({ at: 0, x: 0, z: 0, facing: 0 });
  assert.equal(trackTime(track, 500, 10_000), 500);
  assert.equal(trackTime(track, 520, 10_200), 700);
  assert.equal(trackTime(track, 900, 10_400), 900);
  assert.equal(trackTime(track, 950, undefined), 950);
  placeTrack(track, { at: 1000, x: 0, z: 0, facing: 0 });
  assert.equal(trackTime(track, 1100, 20_000), 1100);
});

void test('a body left far behind its places is set at the newest one', (): void => {
  const track: Track = createTrack({ at: 0, x: 0, z: 0, facing: 0 });
  pushSample(track, { at: 100, x: 0.1, z: 0, facing: 0 });
  pushSample(track, { at: TRACK.resyncBehindMs + 500, x: 9, z: 0, facing: 0 });
  step(track, FRAME, true);
  assert.equal(step(track, FRAME).x, 9);
});

void test('a player fades in over many frames and settles exactly, never in one frame', (): void => {
  let shown: number = 0;
  const steps: number[] = [];
  for (let index: number = 0; index < 120 && shown < 1; index += 1) {
    shown = fadeToward(shown, 1, FRAME);
    steps.push(shown);
  }
  assert.ok(steps.length > 30, `settled after ${steps.length} frames`);
  assert.ok(steps.every((value: number, index: number): boolean => index === 0 || value - (steps[index - 1] ?? 0) < 0.1));
  assert.equal(shown, 1);
  assert.equal(fadeToward(0.5, 0, 0), 0.5);
});
