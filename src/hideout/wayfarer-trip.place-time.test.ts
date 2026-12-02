import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LiveEvent, Stand } from '../backend/live.ts';
import type { LivePlayer, ServerFrame } from '../backend/live-protocol.ts';
import { readServerFrame } from '../backend/live-protocol.ts';
import { createWayfarerTrip } from './wayfarer-trip.ts';

const HERO: Stand = { zone: 'ledger_hall_1', x: 10, z: 12, facing: 0 };
const GUIDE: LivePlayer = { id: 'resident-wayfarer', resident: true, name: 'Wayfarer', username: null, hero: 'man', worn: {}, x: 9, z: 10, facing: 0 };

void test('each step of a travelling Wayfarer is drawn with the server time of that step', (): void => {
  const drawn: LiveEvent[] = [];
  const trip = createWayfarerTrip((): boolean => true, (event: LiveEvent): void => { drawn.push(event); });
  trip.hear({ type: 'party', frame: { type: 'party_wayfarer', state: 'reserved' } });
  const first: ServerFrame | null = readServerFrame(JSON.stringify({ type: 'party_wayfarer_pose', zone: HERO.zone, player: GUIDE, placedAt: 5000 }));
  assert.ok(first?.type === 'party');
  assert.deepEqual(first.frame, { type: 'party_wayfarer_pose', zone: HERO.zone, player: GUIDE, placedAt: 5000 });
  trip.hear(first);
  trip.frame(HERO, 100, false);
  const step: ServerFrame | null = readServerFrame(JSON.stringify({ type: 'party_wayfarer_pose', zone: HERO.zone, player: { ...GUIDE, z: 10.3 }, placedAt: 5200 }));
  assert.ok(step?.type === 'party');
  trip.hear(step);
  trip.frame(HERO, 450, false);
  const moved: LiveEvent | undefined = drawn.at(-1);
  assert.ok(moved?.type === 'moves');
  assert.equal(moved.moves[0]?.placedAt, 5200);
  const older: ServerFrame | null = readServerFrame(JSON.stringify({ type: 'party_wayfarer_pose', zone: HERO.zone, player: { ...GUIDE, z: 10.6 }, placedAt: -1 }));
  assert.ok(older?.type === 'party');
  trip.hear(older);
  trip.frame(HERO, 600, false);
  const plain: LiveEvent | undefined = drawn.at(-1);
  assert.ok(plain?.type === 'moves');
  assert.equal(plain.moves[0]?.placedAt, undefined);
});
