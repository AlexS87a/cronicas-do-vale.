import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, withoutGlitches, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { ServiceKind } from '../content/trade-types.ts';
import type { Content } from '../content/types.ts';
import { distance } from '../math.ts';
import type { Vec2 } from '../math.ts';
import { findPath } from '../nav/path.ts';
import { heightAt } from '../nav/terrain.ts';
import { stepWorld } from './step.ts';
import { stationAt } from './trade.ts';
import type { Command, NpcState, World } from './types.ts';

const CONTENT: Content = loadContent();
const DT: number = 1 / 60;
const WALK_STEPS: number = 600;
const SERVICES: readonly ServiceKind[] = ['porter', 'vendor', 'auction', 'identify'];

function hideout(): World {
  return withoutGlitches(worldIn(CONTENT, CONTENT.world.town, 13));
}

function approach(world: World, command: Command, done: () => boolean): void {
  stepWorld(world, [command], DT);
  for (let step: number = 0; step < WALK_STEPS && !done(); step += 1) stepWorld(world, [], DT);
  assert.ok(done());
}

void test('the Hideout opens from the same spawn and the Appraiser is reachable on the raised market', (): void => {
  const world: World = hideout();
  const spawn: Vec2 = world.player.pos;
  const appraiser: NpcState = must(world.npcs.find((npc: NpcState): boolean => npc.def.service === 'identify'), 'Appraiser');
  assert.deepEqual(spawn, { x: 11, z: 20 });
  const ground: number = heightAt(world.zone, spawn.x, spawn.z);
  assert.ok(heightAt(world.zone, appraiser.pos.x, appraiser.pos.z) > ground);
  approach(world, { type: 'talk', npcId: appraiser.id }, (): boolean => world.service?.kind === 'identify');
  assert.ok(heightAt(world.zone, world.player.pos.x, world.player.pos.z) > ground);
});

void test('walking from the Hideout spawn to each service NPC opens their service', (): void => {
  for (const service of SERVICES) {
    const world: World = hideout();
    const npc: NpcState = must(world.npcs.find((candidate: NpcState): boolean => candidate.def.service === service), service);
    for (const talk of npc.def.talks) if (talk.once) world.player.heard.push(talk.id);
    approach(world, { type: 'talk', npcId: npc.id }, (): boolean => world.service?.kind === service);
    assert.equal(world.service?.owner, npc.def.id);
  }
});

void test('the labelled Stash opens from the camp and the separate Descent terrace still unlocks after visiting the Underhall', (): void => {
  const world: World = hideout();
  const stash: number = world.zone.props.findIndex((prop): boolean => prop.prop === 'stash_chest');
  const descent: number = world.zone.props.findIndex((prop): boolean => prop.prop === 'descent_table');
  assert.equal(stationAt(world, stash)?.def.label, 'Stash');
  assert.equal(stationAt(world, descent), null);
  approach(world, { type: 'use', prop: stash }, (): boolean => world.service?.kind === 'stash');
  const ground: number = heightAt(world.zone, world.player.pos.x, world.player.pos.z);
  world.player.visited.push('under_hall');
  assert.equal(stationAt(world, descent)?.service, 'descent');
  approach(world, { type: 'use', prop: descent }, (): boolean => world.service?.kind === 'descent');
  assert.ok(heightAt(world.zone, world.player.pos.x, world.player.pos.z) > ground);
});

void test('the Hideout spawn has a walkable route to each exit past the new terraces', (): void => {
  const world: World = hideout();
  for (const exit of world.zone.exits) {
    const end: Vec2 = must(findPath(world.grid, world.player.pos, exit).at(-1), exit.id);
    assert.ok(distance(end, exit) < exit.radius, exit.id);
  }
});
