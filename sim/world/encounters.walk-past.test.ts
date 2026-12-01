import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import { restraintOf } from './conditions.ts';
import { createWorld } from './create.ts';
import { stepWorld } from './step.ts';
import type { Command, GroundItem, World } from './types.ts';

void test('walking past the first journal opens the shore, the weapon and the Hall without taking the journal', (): void => {
  const content = loadContent();
  const world: World = createWorld(content, { seed: 3, save: null, opening: true });
  const dt: number = 1 / 30;
  const walk = (): Command => ({ type: 'move', held: true, dest: { x: world.player.pos.x, z: world.player.pos.z + 6 } });
  for (let time: number = 0; time < 90 && world.player.flags['opening'] !== 'walked_on'; time += dt) stepWorld(world, [walk()], dt);
  assert.equal(world.player.flags['opening'], 'walked_on');
  assert.equal(world.player.flags['first_choice'], undefined);
  let weapon: GroundItem | undefined;
  for (let time: number = 0; time < 90 && weapon === undefined; time += dt) {
    stepWorld(world, [walk()], dt);
    weapon = world.ground.find((item: GroundItem): boolean => item.find === 'blade');
  }
  stepWorld(world, [{ type: 'pickup', groundId: must(weapon, 'blade').id }], dt);
  for (let time: number = 0; time < 15 && world.player.equipped.weapon === null; time += dt) stepWorld(world, [], dt);
  assert.equal(world.player.equipped.weapon?.base, 'rusted_blade');
  stepWorld(world, [{ type: 'travel', exit: 'into_the_hall' }], dt);
  for (let time: number = 0; time < 90 && world.zone.id === 'between'; time += dt) stepWorld(world, [], dt);
  assert.equal(world.zone.id, 'hall_of_time');
  assert.equal(restraintOf(world), 1);
});
