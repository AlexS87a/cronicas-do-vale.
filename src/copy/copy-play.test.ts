import assert from 'node:assert/strict';
import { test } from 'node:test';
import { worldIn } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import { isFields } from '../../sim/content/read.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import { eventsFor } from '../../sim/copy/events.ts';
import type { CopySent } from '../../sim/copy/frame.ts';
import { frameFor, freshSent } from '../../sim/copy/frame.ts';
import type { CopyServerFrame } from '../../sim/copy/protocol.ts';
import { readCopyServerFrame } from '../../sim/copy/protocol.ts';
import { nearestWalkable } from '../../sim/nav/grid.ts';
import { joinParty } from '../../sim/world/party-join.ts';
import { stepWorld } from '../../sim/world/step.ts';
import type { PlayerState, World, WorldEvent } from '../../sim/world/types.ts';
import { enterZone } from '../../sim/world/zones.ts';
import type { CopyPlay, CopyStep } from './copy-play.ts';
import { createCopyPlay } from './copy-play.ts';

const SCENE = { copyZone: 'under_hall', homeZone: 'hideout', seed: 5, homeSeed: 11, dt: 1 / 30, steps: 20, search: 6 } as const;

const content: Content = loadContent();

function wire(message: object): CopyServerFrame {
  const parsed: unknown = JSON.parse(JSON.stringify(message));
  assert.ok(isFields(parsed));
  const read: CopyServerFrame | null = readCopyServerFrame(parsed);
  assert.ok(read !== null, 'the server message reads');
  return read;
}

function partyCopy(): World {
  const world: World = worldIn(content, SCENE.copyZone, SCENE.seed);
  const beside = nearestWalkable(world.grid, { x: world.player.pos.x + 1.5, z: world.player.pos.z }, SCENE.search);
  assert.ok(beside !== null, 'there is floor beside the first hero');
  joinParty(world, null, beside);
  return world;
}

function memberOf(world: World): PlayerState {
  const member: PlayerState | undefined = world.heroes[1];
  assert.ok(member !== undefined, 'the copy has a second hero');
  return member;
}

function frameMessage(server: World, hero: number, sent: CopySent, events: readonly WorldEvent[]): CopyServerFrame {
  return wire({ type: 'copy_frame', frame: frameFor(server, hero, sent), events: eventsFor(server, events, hero) });
}

function zoneChanges(events: readonly WorldEvent[]): Extract<WorldEvent, { readonly type: 'zone_changed' }>[] {
  return events.filter((event: WorldEvent): event is Extract<WorldEvent, { readonly type: 'zone_changed' }> => event.type === 'zone_changed');
}

void test('the first frame after entering a copy moves the home world into the copy and asks for a zone change', (): void => {
  const server: World = partyCopy();
  const member: PlayerState = memberOf(server);
  const home: World = worldIn(content, SCENE.homeZone, SCENE.homeSeed);
  const play: CopyPlay = createCopyPlay(home);
  const sent: CopySent = freshSent();
  const step: CopyStep = play.apply([wire({ type: 'copy_enter', zone: server.zone.id, hero: member.id }), frameMessage(server, member.id, sent, [])], 0);
  assert.equal(step.broken, false);
  assert.deepEqual(zoneChanges(step.events), [{ type: 'zone_changed', from: SCENE.homeZone, to: SCENE.copyZone }]);
  assert.equal(home.zone, server.zone);
  assert.equal(home.player.id, member.id);
  assert.deepEqual(home.player.pos, member.pos);
  assert.deepEqual(
    home.heroes.map((hero: PlayerState): number => hero.id),
    [member.id, server.player.id],
  );
  assert.deepEqual(
    home.monsters.map((monster): number => monster.id),
    frameFor(server, member.id, freshSent()).lists.monsters?.order ?? [],
  );
  for (let at: number = 0; at < SCENE.steps; at += 1) {
    const events: WorldEvent[] = stepWorld(server, [{ type: 'move', held: false, dest: { x: server.player.pos.x + 4, z: server.player.pos.z }, by: member.id }], SCENE.dt);
    const later: CopyStep = play.apply([frameMessage(server, member.id, sent, events)], 0);
    assert.deepEqual(zoneChanges(later.events), []);
  }
  assert.deepEqual(home.player.pos, memberOf(server).pos);
  assert.equal(home.time, server.time);
});

void test('a frame that carries the copy into another zone brings one zone change with it', (): void => {
  const server: World = partyCopy();
  const member: PlayerState = memberOf(server);
  const home: World = worldIn(content, SCENE.copyZone, SCENE.homeSeed);
  const play: CopyPlay = createCopyPlay(home);
  const sent: CopySent = freshSent();
  play.apply([wire({ type: 'copy_enter', zone: server.zone.id, hero: member.id }), frameMessage(server, member.id, sent, [])], 0);
  const next: ZoneDef | undefined = [...content.zones.values()].find((zone: ZoneDef): boolean => zone !== server.zone && zone.kind === 'wild');
  assert.ok(next !== undefined, 'there is another wild zone');
  server.events = [];
  enterZone(server, next, { type: 'start' });
  const moved: WorldEvent[] = [...server.events, ...stepWorld(server, [], SCENE.dt)];
  const step: CopyStep = play.apply([frameMessage(server, member.id, sent, moved)], 0);
  assert.equal(zoneChanges(step.events).length, 1);
  assert.equal(zoneChanges(step.events)[0]?.to, next.id);
  assert.equal(home.zone, next);
  const quiet: CopyStep = play.apply([frameMessage(server, member.id, sent, stepWorld(server, [], SCENE.dt))], 0);
  assert.deepEqual(zoneChanges(quiet.events), []);
});

void test('frames are ignored until the copy names the hero, and a frame for another hero breaks the play so it can ask again', (): void => {
  const server: World = partyCopy();
  const member: PlayerState = memberOf(server);
  const home: World = worldIn(content, SCENE.homeZone, SCENE.homeSeed);
  const play: CopyPlay = createCopyPlay(home);
  const early: CopyStep = play.apply([frameMessage(server, member.id, freshSent(), [])], 0);
  assert.deepEqual(early, { events: [], broken: false });
  assert.equal(home.zone.id, SCENE.homeZone);
  const wrong: CopyStep = play.apply([wire({ type: 'copy_enter', zone: server.zone.id, hero: member.id }), frameMessage(server, server.player.id, freshSent(), [])], 0);
  assert.equal(wrong.broken, true);
  assert.equal(play.hero(), null);
  assert.equal(home.zone.id, SCENE.homeZone);
});
