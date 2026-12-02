import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ShadeTally } from '../../sim/rl/shade-arena.ts';
import { shadeVerdict, summarize } from './shade-verdict.ts';

function tally(called: number, damage: number, kills: number, heroDeaths: number): ShadeTally {
  return { called, shadeSeconds: called * 9, damage, share: 0, kills, heroDamage: 10, heroDeaths, foes: 10 };
}

void test('damage and kills are counted per shade called, and hero deaths in all', (): void => {
  const summary = summarize([tally(4, 400, 2, 1), tally(6, 200, 3, 0)]);
  assert.equal(summary.damagePerShade, 60);
  assert.equal(summary.killsPerShade, 0.5);
  assert.equal(summary.heroDeaths, 1);
  assert.equal(summary.heroDamagePerEpisode, 10);
});

void test('the model replaces hunt only when it beats it on damage and kills per shade with no more hero deaths', (): void => {
  const hunt: ShadeTally[] = [tally(10, 1000, 5, 2)];
  assert.equal(shadeVerdict(hunt, [tally(10, 1200, 6, 2)]).swap, true);
  assert.deepEqual(shadeVerdict(hunt, [tally(10, 1200, 6, 3)]).reasons, ['more hero deaths than hunt']);
  assert.deepEqual(shadeVerdict(hunt, [tally(10, 900, 5, 1)]).reasons, ['no more damage per shade than hunt', 'no more kills per shade than hunt']);
});
