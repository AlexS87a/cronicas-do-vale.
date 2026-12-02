import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SHADE_ACTIONS, SHADE_FOE, SHADE_OBS, SHADE_RL, SHADE_SELF, SHADE_SENSE, shadeAction, shadeFingerprint, shadeLayout } from './shade-contract.ts';

void test('the shade contract is pinned: a change to what a shade sees or does raises its version and this fingerprint', (): void => {
  assert.equal(SHADE_RL.version, 1);
  assert.equal(shadeFingerprint(), '9f203e0e');
  assert.equal(SHADE_OBS, SHADE_SELF.length + SHADE_RL.foes * SHADE_FOE.length);
  assert.ok(shadeLayout().includes(JSON.stringify(SHADE_SENSE)));
});

void test('an action index names guarding, engaging one of the seen foes, or a step in one of the directions', (): void => {
  assert.deepEqual(shadeAction(0), { type: 'guard' });
  assert.deepEqual(shadeAction(1), { type: 'engage', foe: 0 });
  assert.deepEqual(shadeAction(SHADE_RL.foes), { type: 'engage', foe: SHADE_RL.foes - 1 });
  assert.deepEqual(shadeAction(SHADE_RL.foes + 1), { type: 'step', direction: 0 });
  assert.deepEqual(shadeAction(SHADE_ACTIONS - 1), { type: 'step', direction: SHADE_RL.directions - 1 });
  assert.deepEqual(shadeAction(SHADE_ACTIONS), { type: 'guard' });
});
