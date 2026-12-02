import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dummy, offset, run, shapeArena, shapeSkill, SHAPE_DT } from '../../test/shape-support.ts';
import type { SkillDef } from '../content/types.ts';
import { stepWorld } from './step.ts';
import type { Command, MonsterState, World, WorldEvent } from './types.ts';

const FLIGHT = 0;
const away = offset(40, 0);
const takeOff: readonly Command[] = [{ type: 'hold', slot: FLIGHT, down: true }, { type: 'skill', slot: FLIGHT, aim: away, targetId: null }];
const release: Command = { type: 'hold', slot: FLIGHT, down: false };

type Impact = Extract<WorldEvent, { type: 'skill_impact' }>;

function landings(events: readonly WorldEvent[]): readonly Impact[] {
  return events.filter((event: WorldEvent): event is Impact => event.type === 'skill_impact' && event.skill.id === 'ember_swift_landing');
}

function hitsOn(events: readonly WorldEvent[], target: MonsterState): number {
  return events.filter((event: WorldEvent): boolean => event.type === 'damage' && event.targetId === target.id && event.skill.id === 'ember_swift_landing').length;
}

void test('releasing the flight lands with a fire nova that strikes what stands where the hero comes down', (): void => {
  const world: World = shapeArena(['ember_swift']);
  stepWorld(world, takeOff, SHAPE_DT);
  const flying: readonly WorldEvent[] = run(world, 0.3);
  assert.equal(landings(flying).length, 0);
  const target: MonsterState = dummy(world, { x: world.player.pos.x + 1, z: world.player.pos.z });
  const landed: readonly WorldEvent[] = stepWorld(world, [release], SHAPE_DT);
  assert.equal(world.player.action, null);
  const impact: Impact | undefined = landings(landed)[0];
  assert.ok(impact !== undefined);
  assert.equal(impact.actorId, world.player.id);
  assert.deepEqual(impact.origin, { x: world.player.pos.x, z: world.player.pos.z });
  assert.equal(impact.hits, 1);
  assert.equal(hitsOn(landed, target), 1);
  assert.ok(target.life < target.maxLife);
  assert.equal(landings(run(world, 0.5)).length, 0);
});

void test('a flight that runs to its limit lands once at the limit', (): void => {
  const world: World = shapeArena(['ember_swift']);
  stepWorld(world, takeOff, SHAPE_DT);
  const events: readonly WorldEvent[] = run(world, 1.6);
  assert.equal(world.player.action, null);
  assert.equal(landings(events).length, 1);
  assert.equal(landings(stepWorld(world, [release], SHAPE_DT)).length, 0);
});

void test('a flight whose hold is dropped without a release comes down without an impact', (): void => {
  const world: World = shapeArena(['ember_swift']);
  stepWorld(world, takeOff, SHAPE_DT);
  run(world, 0.2);
  const target: MonsterState = dummy(world, { x: world.player.pos.x + 1, z: world.player.pos.z });
  world.player.held = [];
  const events: readonly WorldEvent[] = run(world, 0.2);
  assert.equal(world.player.action, null);
  assert.equal(landings(events).length, 0);
  assert.equal(target.life, target.maxLife);
});

void test('a flight that names no landing comes down without an impact', (): void => {
  const world: World = shapeArena(['ember_swift']);
  const swift: SkillDef = shapeSkill('ember_swift');
  const quiet: SkillDef = { ...swift, press: { type: 'travel', max: 1.4, move: 1.8, land: null, hint: null } };
  world.player.skills = [quiet];
  stepWorld(world, takeOff, SHAPE_DT);
  const target: MonsterState = dummy(world, { x: world.player.pos.x + 1, z: world.player.pos.z });
  const events: readonly WorldEvent[] = [...run(world, 0.2), ...stepWorld(world, [release], SHAPE_DT)];
  assert.equal(world.player.action, null);
  assert.ok(events.every((event: WorldEvent): boolean => event.type !== 'skill_impact'));
  assert.equal(target.life, target.maxLife);
});
