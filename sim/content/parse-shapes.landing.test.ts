import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SHAPE_CONTENT, shapeSkill } from '../../test/shape-support.ts';
import { shapeProblems, skillPress } from './parse-shapes.ts';
import { ContentError } from './read.ts';
import type { Content, SkillDef } from './types.ts';

function withSkills(extra: readonly SkillDef[]): Content {
  return { ...SHAPE_CONTENT, skills: new Map<string, SkillDef>([...SHAPE_CONTENT.skills, ...extra.map((def: SkillDef): [string, SkillDef] => [def.id, def])]) };
}

function flight(id: string, land: string | null): SkillDef {
  return { ...shapeSkill('ember_swift'), id, press: { type: 'travel', max: 1, move: 1.5, land, hint: null } };
}

void test('a travel press reads the skill it lands with, and lands with nothing when none is named', (): void => {
  const named = skillPress({ press: { type: 'travel', max: 1, move: 1.5, land: 'test_brand_burst' } }, 'x').press;
  assert.equal(named?.type === 'travel' ? named.land : undefined, 'test_brand_burst');
  const bare = skillPress({ press: { type: 'travel', max: 1, move: 1.5 } }, 'x').press;
  assert.equal(bare?.type === 'travel' ? bare.land : undefined, null);
  assert.throws(() => skillPress({ press: { type: 'travel', max: 1, move: 1.5, land: 4 } }, 'x'), ContentError);
});

void test('a travel press must land with a known nova or arc that is neither held nor leaps', (): void => {
  assert.deepEqual(shapeProblems(withSkills([flight('good_flight', 'test_brand_burst'), flight('quiet_flight', null)])), []);
  assert.deepEqual(shapeProblems(withSkills([flight('lost_flight', 'no_such_skill')])), ['skill lost_flight lands with unknown skill no_such_skill']);
  assert.deepEqual(shapeProblems(withSkills([flight('bolt_flight', 'test_fork')])), ['skill bolt_flight lands with test_fork, which must be a nova or an arc that is neither held nor leaps']);
  assert.deepEqual(shapeProblems(withSkills([flight('held_flight', 'test_heave')])), ['skill held_flight lands with test_heave, which must be a nova or an arc that is neither held nor leaps']);
});

void test('Ember Swift lands with a fire nova', (): void => {
  const press = shapeSkill('ember_swift').press;
  assert.equal(press?.type === 'travel' ? press.land : null, 'ember_swift_landing');
  const landing: SkillDef = shapeSkill('ember_swift_landing');
  assert.equal(landing.delivery.type, 'nova');
  assert.equal(landing.press, null);
  assert.ok(landing.damage.weaponPercent > 0);
});
