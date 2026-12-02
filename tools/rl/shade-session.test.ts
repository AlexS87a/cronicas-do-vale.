import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import { SHADE_ACTIONS, SHADE_OBS, shadeFingerprint } from '../../sim/rl/shade-contract.ts';
import type { ShadeReply, ShadeSession } from './shade-session.ts';
import { benchShades, createShadeSession, handleShade, readShadeRequest } from './shade-session.ts';

const STEP_LIMIT: number = 400;

void test('the shade server says its contract, then plays its arenas and starts a new one when one ends', (): void => {
  const session: ShadeSession = createShadeSession(loadContent());
  assert.deepEqual(handleShade(session, { op: 'hello' }), { op: 'hello', fingerprint: shadeFingerprint(), obs: SHADE_OBS, actions: SHADE_ACTIONS });
  let reply: ShadeReply = handleShade(session, { op: 'reset', envs: 2, seed: 40 });
  let finished: number = 0;
  for (let step: number = 0; step < STEP_LIMIT && finished === 0; step += 1) {
    if (reply.op !== 'agents') assert.fail(`expected agents, got ${reply.op}`);
    reply = handleShade(session, { op: 'step', choices: reply.agents.map(([env, minionId]): [number, number, number] => [env, minionId, 1]) });
    if (reply.op !== 'agents') assert.fail(`expected agents, got ${reply.op}`);
    assert.equal(reply.rewards.length, 2);
    finished += reply.episodes.length;
  }
  assert.ok(finished > 0);
  assert.equal(session.arenas.length, 2);
  assert.equal(session.nextSeed, 42 + finished);
});

void test('a request is read before it is used, and a bad one is refused', (): void => {
  assert.deepEqual(readShadeRequest({ op: 'step', choices: [[0, 7, 2]] }), { op: 'step', choices: [[0, 7, 2]] });
  assert.throws(() => readShadeRequest({ op: 'step', choices: [[0, 'x', 2]] }), /minionId/);
  assert.throws(() => readShadeRequest({ op: 'fly' }), /unknown op/);
  assert.throws(() => readShadeRequest(null), /object/);
});

void test('the bench plays the same seeds with the rule pilot when there is no model', (): void => {
  const content = loadContent();
  const [one] = benchShades(content, [7], null);
  const [again] = benchShades(content, [7], null);
  assert.ok(one !== undefined && one.called > 0);
  assert.deepEqual(one, again);
});
