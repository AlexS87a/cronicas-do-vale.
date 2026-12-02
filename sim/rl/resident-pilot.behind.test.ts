import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import { RL } from './contract.ts';
import { GATHER } from './gather.ts';
import type { PilotPose, ResidentPilot } from './resident-pilot.ts';
import { createResidentPilot, RESIDENT } from './resident-pilot.ts';

const CONTENT: Content = loadContent();
const START = { x: 15.25, z: 21.25, facing: 0 } as const;
const UNEVEN: readonly number[] = [0.1, 0.099, 0.131, 0.07, 0.2, 0.101, 0.005, 0.24];
const CLOSE: number = 1e-6;

function plain(): ResidentPilot {
  return createResidentPilot({ content: CONTENT, zone: GATHER.hideout, pilot: null, start: START, seed: 4 });
}

function behind(pose: PilotPose): number {
  if (pose.behind === undefined) throw new Error('the pose says how far it is behind');
  return pose.behind;
}

void test('the time fed to the pilot but not walked yet is less than one tick, and the rest is whole ticks', (): void => {
  const pilot: ResidentPilot = plain();
  let fed: number = 0;
  for (const dt of UNEVEN) {
    fed += dt;
    const left: number = behind(pilot.step(dt));
    assert.ok(left >= 0 && left < RL.tick, `left ${left}`);
    const walked: number = (fed - left) / RL.tick;
    assert.ok(Math.abs(walked - Math.round(walked)) < CLOSE, `walked ${walked} ticks`);
  }
});

void test('a step longer than the most ticks the pilot walks at once drops the excess and leaves nothing behind', (): void => {
  const pilot: ResidentPilot = plain();
  assert.equal(behind(pilot.step((RESIDENT.mostTicks + 2.5) * RL.tick)), 0);
  assert.ok(Math.abs(behind(pilot.step(0.5 * RL.tick)) - 0.5 * RL.tick) < CLOSE);
});
