import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dummy, offset, shapeArena, shapeSkill, SHAPE_DT } from '../../test/shape-support.ts';
import { needsPivot } from './pivot.ts';
import { stepWorld } from './step.ts';
import type { MonsterState, World, WorldEvent } from './types.ts';

void test('player caster-anchored auras start on the same frame without turning toward the cursor first', (): void => {
  for (const id of ['banked_fire', 'held_breath', 'hearth_aura', 'standing_storm']) {
    const world: World = shapeArena([id]);
    world.player.pos = offset(0, 0);
    world.player.facing = 0;
    assert.equal(needsPivot(world.player, shapeSkill(id), { x: 0, z: -4 }), false, id);
    const events: WorldEvent[] = stepWorld(world, [{ type: 'skill', slot: 0, aim: offset(0, -4), targetId: null }], SHAPE_DT);
    assert.ok(events.some((event: WorldEvent): boolean => event.type === 'skill_start' && event.skill.id === id), id);
    assert.equal(world.player.pivot, null, id);
  }
});

void test('ground-aimed player area skills and monster caster-anchored area skills still pivot toward aim', (): void => {
  const world: World = shapeArena(['bellows']);
  world.player.facing = 0;
  for (const id of ['bellows', 'fire_burst', 'thunderclap_gathered']) {
    assert.equal(needsPivot(world.player, shapeSkill(id), { x: 0, z: -4 }), true, id);
  }
  const monster: MonsterState = dummy(world, offset(4, 0));
  monster.facing = 0;
  assert.equal(needsPivot(monster, shapeSkill('banked_fire'), { x: 0, z: -4 }), true);
});
