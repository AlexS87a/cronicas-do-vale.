import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arena, place } from '../../test/arena-support.ts';
import { offset, SHAPE_CONTENT, SHAPE_DT } from '../../test/shape-support.ts';
import { made, played, roundTrip } from '../../test/save-support.ts';
import { must } from '../../test/support.ts';
import { forceStrike } from './moments.ts';
import type { PointGrant } from '../content/chart-types.ts';
import type { MonsterRank } from '../content/rank-types.ts';
import type { ReachObjective } from '../content/quest-types.ts';
import type { Content, MonsterDef, ObjectiveDef, QuestDef } from '../content/types.ts';
import { memberSave, toSave } from '../save.ts';
import { stepTally } from '../tally.ts';
import type { SaveData } from '../save.ts';
import type { Vec2 } from '../math.ts';
import { stepBosses } from './boss.ts';
import { kill } from './combat.ts';
import { questState } from './conditions.ts';
import { createWorld } from './create.ts';
import { exploredCells, shiftExplored } from './exploration.ts';
import { writeFlags } from './flags.ts';
import { dropOnGround } from './ground.ts';
import { besideFirst } from './party.ts';
import { joinParty } from './party-join.ts';
import { stepQuests } from './quests.ts';
import { stepWorld } from './step.ts';
import { shiftWorld } from './void.ts';
import type { GroundItem, MomentState, MonsterState, PlayerState, World, WorldEvent } from './types.ts';
import { enterZone } from './zones.ts';

const FALL: Vec2 = { x: 0, z: 1 };
const BASE = { text: '', waiting: '', when: [], sets: {}, gift: null } as const;
const BOSS_ID: string = 'test_story_boss';
const FLAG: string = 'story_boss_down';

const GIVEN: ReachObjective = { ...BASE, id: 'one', type: 'reach', zone: '', x: 0, z: 0, radius: 2, sets: { reached: 'yes' }, gift: { items: 1, rarity: 'common' } };
const TALK: ObjectiveDef = { ...BASE, id: 'one', type: 'talk', npc: 'speaker', talk: null };
const MOMENT: ObjectiveDef = { ...BASE, id: 'one', type: 'moment' };
const DEFEAT: ObjectiveDef = { ...BASE, id: 'one', type: 'defeat', monster: 'test_shambler' };

function quest(id: string, objectives: readonly ObjectiveDef[], requires: readonly string[] = []): QuestDef {
  return { id, name: id, requires, when: [], objectives };
}

function bossDef(): MonsterDef {
  const boss: MonsterDef = must([...SHAPE_CONTENT.monsters.values()].find((def: MonsterDef): boolean => def.boss !== null && def.boss.firstKill !== null), 'boss');
  const rules = must(boss.boss, 'rules');
  return { ...boss, id: BOSS_ID, boss: { ...rules, yields: false, drop: { ...rules.drop, items: 1, goldMin: 5, goldMax: 5 }, firstKill: { ...must(rules.firstKill, 'first'), flag: FLAG, xpShare: 0.1, goldMin: 3, goldMax: 3 } } };
}

function grants(): readonly PointGrant[] {
  return [{ ...must(SHAPE_CONTENT.chart.grants[0], 'grant'), id: 'story_point', points: 2, when: [{ type: 'flag', flag: 'earned', is: null, not: false }] }];
}

function story(...quests: readonly QuestDef[]): World {
  const boss: MonsterDef = bossDef();
  const content: Content = { ...SHAPE_CONTENT, quests: new Map<string, QuestDef>(quests.map((def: QuestDef): [string, QuestDef] => [def.id, def])), monsters: new Map<string, MonsterDef>([...SHAPE_CONTENT.monsters, [boss.id, boss]]), chart: { ...SHAPE_CONTENT.chart, grants: grants() } };
  const world: World = arena(7, content);
  world.player.quests = Object.fromEntries(quests.filter((def: QuestDef): boolean => def.requires.length === 0).map((def: QuestDef): [string, number] => [def.id, 0]));
  world.events = [];
  return world;
}

function reach(world: World, at: Vec2): ReachObjective {
  return { ...GIVEN, zone: world.zone.id, x: at.x, z: at.z };
}

function ofType<T extends WorldEvent['type']>(events: readonly WorldEvent[], type: T): Extract<WorldEvent, { readonly type: T }>[] {
  return events.filter((event: WorldEvent): event is Extract<WorldEvent, { readonly type: T }> => event.type === type);
}

function trio(world: World): { readonly near: PlayerState; readonly far: PlayerState; readonly fallen: PlayerState } {
  const near: PlayerState = joinParty(world, null, offset(-3, 0));
  const far: PlayerState = joinParty(world, null, offset(world.content.world.party.range + 30, 0));
  const fallen: PlayerState = joinParty(world, null, offset(-2, 1));
  fallen.alive = false;
  world.events = [];
  return { near, far, fallen };
}

function progress(world: World, id: string = 'q'): (number | undefined)[] {
  return world.heroes.map((hero: PlayerState): number | undefined => hero.quests[id]);
}

void test('a reach objective is met by the member who stands there, who alone gets the flag and an owned gift', (): void => {
  const plain: World = story();
  const world: World = story(quest('q', [reach(plain, offset(-6, 0))]));
  const second: PlayerState = joinParty(world, null, offset(-6, 0));
  second.stats = { ...second.stats };
  const events: WorldEvent[] = stepWorld(world, [], SHAPE_DT);
  assert.deepEqual(progress(world), [0, 1]);
  assert.deepEqual(ofType(events, 'quest_advanced').map((event): number => event.hero), [second.id]);
  assert.deepEqual(ofType(events, 'quest_completed').map((event): number => event.hero), [second.id]);
  assert.equal(second.flags['reached'], 'yes');
  assert.equal(world.player.flags['reached'], undefined);
  const gifts: GroundItem[] = world.ground.filter((ground: GroundItem): boolean => ground.content.kind === 'item');
  assert.deepEqual(gifts.map((ground: GroundItem): number | undefined => ground.owner), [second.id]);
});

void test('a fallen member standing on the spot does not meet a reach objective', (): void => {
  const plain: World = story();
  const world: World = story(quest('q', [reach(plain, offset(-6, 0))]));
  joinParty(world, null, offset(-6, 0)).alive = false;
  stepWorld(world, [], SHAPE_DT);
  assert.deepEqual(progress(world), [0, 0]);
});

void test('a defeat objective credits the living members near the kill, and not a far or fallen one', (): void => {
  const world: World = story(quest('q', [DEFEAT]));
  trio(world);
  kill(world, place(world, 'test_shambler', offset(0, 4)), FALL);
  stepQuests(world);
  assert.deepEqual(progress(world), [1, 1, 0, 0]);
});

void test('a defeat objective leaves out a first hero who is far from the kill', (): void => {
  const world: World = story(quest('q', [DEFEAT]));
  joinParty(world, null, offset(world.content.world.party.range + 30, 0));
  const prey: MonsterState = place(world, 'test_shambler', offset(0, 4));
  prey.pos = offset(world.content.world.party.range + 30, 2);
  kill(world, prey, FALL);
  stepQuests(world);
  assert.deepEqual(progress(world), [0, 1]);
});

void test('a talk the first hero finishes credits the living members beside it', (): void => {
  const world: World = story(quest('q', [TALK]));
  trio(world);
  world.events = [{ type: 'dialogue_closed', npcId: 1, npc: 'speaker', talk: 't', finished: true, replay: false, heroes: besideFirst(world) }];
  stepQuests(world);
  assert.deepEqual(progress(world), [1, 1, 0, 0]);
});

void test('a moment that is resolved credits the living members beside the first hero', (): void => {
  const world: World = story(quest('q', [MOMENT]));
  trio(world);
  const moment: MomentState = must(forceStrike(world, offset(0, 4), null), 'moment');
  world.events = [{ type: 'moment_ended', moment, outcome: 'resolved', heroes: besideFirst(world) }];
  stepQuests(world);
  assert.deepEqual(progress(world), [1, 1, 0, 0]);
});

void test('a member\'s next quest waits on that member\'s own finished quest', (): void => {
  const world: World = story(quest('q', [DEFEAT]), quest('next', [TALK], ['q']));
  const second: PlayerState = joinParty(world, null, offset(-3, 0));
  second.quests['q'] = 1;
  world.events = [{ type: 'dialogue_closed', npcId: 1, npc: 'nobody', talk: 't', finished: true, replay: false, heroes: besideFirst(world) }];
  kill(world, place(world, 'test_shambler', offset(0, 4)), FALL);
  stepQuests(world);
  assert.deepEqual(progress(world, 'next'), [0, undefined]);
  assert.deepEqual([questState(world, 'q'), questState(world, 'q', second)], ['done', 'done']);
});

void test('joining starts the quests a member is ready for and drops those it is not', (): void => {
  const world: World = story(quest('q', [DEFEAT]), quest('next', [TALK], ['q']));
  const base: SaveData = { ...toSave(world), quests: { next: 0 } };
  assert.deepEqual(joinParty(world, base, offset(-3, 0)).quests, { q: 0 });
});

void test('what one member sets in its flags no other member sees', (): void => {
  const world: World = story();
  const second: PlayerState = joinParty(world, null, offset(-3, 0));
  writeFlags(world, { mine: 'yes' }, second);
  assert.deepEqual([world.player.flags['mine'], second.flags['mine']], [undefined, 'yes']);
  assert.deepEqual(ofType(world.events, 'flags_changed').map((event): number => event.hero), [second.id]);
});

void test('a boss pays every member beside it: own drops, own first-kill reward and own flag', (): void => {
  const world: World = story();
  const { near, far, fallen } = trio(world);
  const boss: MonsterState = place(world, BOSS_ID, offset(0, 4));
  kill(world, boss, FALL);
  world.ground = [];
  const before: readonly number[] = [near.xp, far.xp];
  world.events = world.events.filter((event: WorldEvent): boolean => event.type === 'death');
  stepBosses(world);
  const items = (hero: PlayerState): number => world.ground.filter((ground: GroundItem): boolean => ground.owner === hero.id && ground.content.kind === 'item').length;
  assert.deepEqual([world.player, near, far, fallen].map(items), [1, 1, 0, 0]);
  assert.equal(world.ground.filter((ground: GroundItem): boolean => ground.owner === undefined).length, 0);
  assert.deepEqual([world.player, near, far, fallen].map((hero: PlayerState): boolean => hero.flags[FLAG] !== undefined), [true, true, false, false]);
  assert.ok(near.xp > (before[0] ?? 0));
  assert.equal(far.xp, before[1]);
});

void test('a member who has beaten the boss before gets no second first-kill reward while another does', (): void => {
  const world: World = story();
  const second: PlayerState = joinParty(world, null, offset(-3, 0));
  second.flags[FLAG] = 'defeated';
  const boss: MonsterState = place(world, BOSS_ID, offset(0, 4));
  kill(world, boss, FALL);
  world.events = world.events.filter((event: WorldEvent): boolean => event.type === 'death');
  stepBosses(world);
  assert.deepEqual(ofType(world.events, 'xp').map((event): number => event.hero), [world.player.id]);
  assert.deepEqual(ofType(world.events, 'boss_defeated').map((event): readonly number[] => event.firstFor), [[world.player.id]]);
});

void test('a boss names as first victors only the members it paid a first-kill reward', (): void => {
  const world: World = story();
  const second: PlayerState = joinParty(world, null, offset(-3, 0));
  world.player.pos = offset(world.content.world.party.range + 30, 0);
  const boss: MonsterState = place(world, BOSS_ID, offset(0, 4));
  kill(world, boss, FALL);
  world.events = world.events.filter((event: WorldEvent): boolean => event.type === 'death');
  stepBosses(world);
  assert.deepEqual(ofType(world.events, 'boss_defeated').map((event): readonly (readonly number[])[] => [event.heroes, event.firstFor]), [[[second.id], [second.id]]]);
  assert.deepEqual([world.player.flags[FLAG], second.flags[FLAG]], [undefined, 'defeated']);
  const bosses: number = world.player.tally.bosses;
  const found: number = Object.values(world.player.tally.found).reduce((sum: number, count: number): number => sum + count, 0);
  stepTally(world, 0);
  assert.equal(world.player.tally.bosses, bosses);
  assert.equal(Object.values(world.player.tally.found).reduce((sum: number, count: number): number => sum + count, 0), found);
  assert.ok(ofType(world.events, 'item_found').length > 0);
  assert.ok(ofType(world.events, 'item_found').every((event): boolean => event.hero === second.id));
});

void test('each member\'s first drop is judged by that member\'s own flag', (): void => {
  const flag: string = SHAPE_CONTENT.player.firstDrop.flag;
  const world: World = story();
  const second: PlayerState = joinParty(world, null, offset(-3, 0));
  delete world.player.flags[flag];
  delete second.flags[flag];
  const boss: MonsterState = place(world, BOSS_ID, offset(0, 4));
  kill(world, boss, FALL);
  stepBosses(world);
  assert.deepEqual([world.player.flags[flag], second.flags[flag]], ['yes', 'yes']);
});

void test('each member unlocks a waypoint and reveals the map where that member walks', (): void => {
  const world: World = story();
  world.zone = { ...world.zone, waypoint: { ...offset(-6, 0), radius: 2, marker: null } };
  const second: PlayerState = joinParty(world, null, offset(-6, 0));
  world.player.pos = offset(8, 8);
  world.player.explored = {};
  world.player.waypoints = [];
  const events: WorldEvent[] = stepWorld(world, [], SHAPE_DT);
  assert.deepEqual([world.player.waypoints, second.waypoints], [[], [world.zone.id]]);
  assert.deepEqual(ofType(events, 'waypoint_unlocked').map((event): number => event.hero), [second.id]);
  assert.deepEqual(new Set(ofType(events, 'explored').map((event): number => event.hero)), new Set([world.player.id, second.id]));
  assert.notDeepEqual(exploredCells(world, world.zone), exploredCells(world, world.zone, second));
});

void test('a companion outside a party neither explores nor advances a quest', (): void => {
  const plain: World = story();
  const world: World = story(quest('q', [reach(plain, offset(-6, 0))]));
  const second: PlayerState = joinParty(world, null, offset(-6, 0));
  world.party = null;
  second.explored = {};
  stepWorld(world, [], SHAPE_DT);
  assert.deepEqual(progress(world), [0, 0]);
  assert.deepEqual(second.explored, {});
});

void test('joining and entering a zone are recorded on every member', (): void => {
  const world: World = story();
  const second: PlayerState = joinParty(world, null, offset(-3, 0));
  assert.deepEqual(second.visited, [world.zone.id]);
  const town = must(world.content.zones.get(world.content.world.town), 'town');
  enterZone(world, town, { type: 'start' });
  assert.ok(world.player.visited.includes(town.id));
  assert.ok(second.visited.includes(town.id));
});

void test('a zone that restores on entry restores every living member', (): void => {
  const world: World = story();
  const second: PlayerState = joinParty(world, null, offset(-3, 0));
  const hideout = must(world.content.zones.get('hideout'), 'hideout');
  assert.ok(hideout.restoresOnEntry);
  world.player.life = 1;
  second.life = 1;
  second.mana = 0;
  enterZone(world, hideout, { type: 'start' });
  assert.deepEqual([world.player.life, second.life, second.mana], [world.player.maxLife, second.maxLife, second.stats.maxMana]);
});

void test('a shift of the world moves every member and every member\'s map', (): void => {
  const world: World = story();
  const second: PlayerState = joinParty(world, null, offset(-3, 0));
  stepWorld(world, [], SHAPE_DT);
  const from: Vec2 = { ...second.pos };
  const map: Uint8Array = exploredCells(world, world.zone, second).slice();
  const twin: World = story();
  const other: PlayerState = joinParty(twin, null, offset(-3, 0));
  stepWorld(twin, [], SHAPE_DT);
  shiftExplored(twin, { x: 2, z: 1 }, other);
  shiftWorld(world, { x: 2, z: 1 });
  assert.deepEqual(second.pos, { x: from.x + 2, z: from.z + 1 });
  assert.deepEqual(exploredCells(world, world.zone, second), exploredCells(twin, twin.zone, other));
  assert.notDeepEqual(exploredCells(world, world.zone, second), map);
});

void test('a member learns skills and earns points by its own level and flags', (): void => {
  const world: World = story();
  const second: PlayerState = joinParty(world, null, offset(-3, 0));
  second.level = 60;
  second.flags['earned'] = 'yes';
  second.flags['roll_taught'] = 'yes';
  const known: number = second.learned.length;
  const points: number = second.skillPoints;
  const events: WorldEvent[] = stepWorld(world, [], SHAPE_DT);
  assert.ok(second.learned.length > known);
  assert.equal(second.skillPoints, points + 2);
  assert.ok(!world.player.grantsTaken.includes('story_point'));
  assert.ok(ofType(events, 'skill_unlocked').every((event): boolean => event.hero === second.id));
  assert.deepEqual(ofType(events, 'chart_point').map((event): number => event.hero), [second.id]);
});

void test('an untouched member\'s save comes back as it was, plus the zone it joined', (): void => {
  const base: SaveData = roundTrip(played());
  const world: World = createWorld(played().content, { seed: 9, save: null });
  const second: PlayerState = joinParty(world, base, world.player.pos);
  const saved: SaveData = memberSave(world, second, base);
  assert.deepEqual({ ...saved, visited: [], quests: {} }, { ...base, visited: [], quests: {} });
  assert.deepEqual(saved.visited, [...new Set([...base.visited, world.zone.id])]);
});

void test('a member\'s save holds its own progress and nothing that belongs to the first hero', (): void => {
  const base: SaveData = roundTrip(played());
  const world: World = createWorld(played().content, { seed: 9, save: null });
  const second: PlayerState = joinParty(world, base, world.player.pos);
  world.stash[0] = made('gale_charm', 'magic', 801);
  world.satchel[0] = made('gale_charm', 'magic', 802);
  world.purse = 999;
  world.player.gold = 4321;
  world.surge = 77;
  world.player.flags['hosts'] = 'yes';
  dropOnGround(world, world.player.pos, { kind: 'item', item: made('gale_charm', 'magic', 803) }).kept = true;
  second.gold = 55;
  second.quests['mine'] = 1;
  second.flags['mine'] = 'yes';
  second.waypoints.push('mine');
  second.heard.push('mine');
  second.inventory[7] = made('gale_charm', 'magic', 900);
  const saved: SaveData = memberSave(world, second, base);
  for (const uid of [801, 802, 803]) assert.ok(!JSON.stringify(saved).includes(`"uid":${uid}`));
  assert.deepEqual([saved.stash, saved.satchel, saved.purse, saved.vendors, saved.spilled, saved.surge, saved.zone, saved.respawn], [base.stash, base.satchel, base.purse, base.vendors, base.spilled, base.surge, base.zone, base.respawn]);
  assert.deepEqual([saved.gold, saved.quests['mine'], saved.flags['mine'], saved.flags['hosts']], [55, 1, 'yes', undefined]);
  assert.ok(saved.waypoints.includes('mine') && saved.heard.includes('mine'));
  assert.ok(saved.nextItemUid > 900);
  assert.equal(memberSave(world, second, { ...base, nextItemUid: 5000 }).nextItemUid, 5000);
});

void test('a quest that follows starts for the member who finished the one before it, and for nobody else', (): void => {
  const plain: World = story();
  const world: World = story(quest('q', [reach(plain, offset(-6, 0))]), quest('next', [TALK], ['q']));
  const second: PlayerState = joinParty(world, null, offset(-6, 0));
  const events: WorldEvent[] = stepWorld(world, [], SHAPE_DT);
  assert.deepEqual(progress(world, 'next'), [undefined, 0]);
  assert.deepEqual(ofType(events, 'quest_started').map((event): number => event.hero), [second.id]);
});

void test('a boss a member has already beaten counts for that member\'s defeat objective only', (): void => {
  const world: World = story(quest('q', [{ ...DEFEAT, monster: BOSS_ID }]));
  const second: PlayerState = joinParty(world, null, offset(-3, 0));
  second.flags[FLAG] = 'defeated';
  stepQuests(world);
  assert.deepEqual(progress(world), [0, 1]);
});

void test('an objective\'s own condition is read from the member working on it', (): void => {
  const world: World = story(quest('q', [{ ...DEFEAT, when: [{ type: 'flag', flag: 'ready', is: null, not: false }] }]));
  const second: PlayerState = joinParty(world, null, offset(-3, 0));
  second.flags['ready'] = 'yes';
  kill(world, place(world, 'test_shambler', offset(0, 4)), FALL);
  stepQuests(world);
  assert.deepEqual(progress(world), [0, 1]);
});

void test('a monster\'s first drop for a member writes that member\'s flag', (): void => {
  const flag: string = SHAPE_CONTENT.player.firstDrop.flag;
  const world: World = story();
  const second: PlayerState = joinParty(world, null, offset(-3, 0));
  world.player.pos = offset(world.content.world.party.range + 30, 0);
  delete world.player.flags[flag];
  delete second.flags[flag];
  const prey: MonsterState = place(world, 'test_shambler', offset(0, 4));
  kill(world, { ...prey, def: { ...prey.def, loot: { ...prey.def.loot, itemChance: 1 } } }, FALL);
  assert.deepEqual([world.player.flags[flag], second.flags[flag]], [undefined, 'yes']);
});

void test('a flag written to a member starts the quest it opens for that member, though no objective advanced', (): void => {
  const gated: QuestDef = { ...quest('gated', [TALK]), when: [{ type: 'flag', flag: 'opened', is: null, not: false }] };
  const world: World = story(gated);
  world.player.quests = {};
  const second: PlayerState = joinParty(world, null, offset(-3, 0));
  assert.deepEqual(progress(world, 'gated'), [undefined, undefined]);
  world.events = [];
  writeFlags(world, { opened: 'yes' }, second);
  stepQuests(world);
  assert.deepEqual(progress(world, 'gated'), [undefined, 0]);
  assert.deepEqual(ofType(world.events, 'quest_started').map((event): number => event.hero), [second.id]);
});

void test('a leader\'s extra items are found by the member they are dropped for', (): void => {
  const world: World = story();
  const second: PlayerState = joinParty(world, null, offset(-3, 0));
  world.player.pos = offset(world.content.world.party.range + 30, 0);
  const prey: MonsterState = place(world, 'test_shambler', offset(0, 4));
  const rank: MonsterRank = { id: 'test_leader', name: 'Leader', color: '#ffffff', aura: null, leader: true, title: null, xp: 1, items: 2, floor: null, size: 1, look: null };
  world.events = [];
  kill(world, { ...prey, def: { ...prey.def, rank, loot: { ...prey.def.loot, itemChance: 0 } } }, FALL);
  const found = ofType(world.events, 'item_found');
  assert.equal(found.length, 2);
  assert.ok(found.every((event): boolean => event.hero === second.id));
});

void test('a first hero who has fallen gets no credit for a moment resolved beside it, like any fallen member', (): void => {
  const world: World = story(quest('q', [MOMENT]));
  joinParty(world, null, offset(-3, 0));
  world.player.alive = false;
  const moment: MomentState = must(forceStrike(world, offset(0, 4), null), 'moment');
  world.events = [{ type: 'moment_ended', moment, outcome: 'resolved', heroes: besideFirst(world) }];
  stepQuests(world);
  assert.deepEqual(progress(world), [0, 1]);
});

void test('a member paid for a kill keeps the defeat credit though it falls later in the same step', (): void => {
  const world: World = story(quest('q', [DEFEAT]));
  const second: PlayerState = joinParty(world, null, offset(-3, 0));
  kill(world, place(world, 'test_shambler', offset(0, 4)), FALL);
  second.alive = false;
  stepQuests(world);
  assert.deepEqual(progress(world), [1, 1]);
});

void test('talk credit goes to the members beside the first hero when the talk closed, wherever they stand by the end of the step', (): void => {
  const world: World = story(quest('q', [TALK]));
  const stayed: PlayerState = joinParty(world, null, offset(-3, 0));
  const arrived: PlayerState = joinParty(world, null, offset(world.content.world.party.range + 30, 0));
  world.events = [{ type: 'dialogue_closed', npcId: 1, npc: 'speaker', talk: 't', finished: true, replay: false, heroes: besideFirst(world) }];
  stayed.pos = offset(world.content.world.party.range + 30, 0);
  arrived.pos = offset(-3, 0);
  stepQuests(world);
  assert.deepEqual(progress(world), [1, 1, 0]);
});

void test('a moment resolved beside members while the first hero lies fallen is not counted in the first hero\'s tally', (): void => {
  const world: World = story();
  joinParty(world, null, offset(-3, 0));
  const moment: MomentState = must(forceStrike(world, offset(0, 4), null), 'moment');
  const counted: number = world.player.tally.moments;
  world.player.alive = false;
  world.events = [{ type: 'moment_ended', moment, outcome: 'resolved', heroes: besideFirst(world) }];
  stepTally(world, 0);
  assert.equal(world.player.tally.moments, counted);
  world.player.alive = true;
  world.events = [{ type: 'moment_ended', moment, outcome: 'resolved', heroes: besideFirst(world) }];
  stepTally(world, 0);
  assert.equal(world.player.tally.moments, counted + 1);
});

void test('a member paid for a boss kill keeps the boss rewards though it falls later in the same step', (): void => {
  const world: World = story();
  const second: PlayerState = joinParty(world, null, offset(-3, 0));
  const boss: MonsterState = place(world, BOSS_ID, offset(0, 4));
  kill(world, boss, FALL);
  second.alive = false;
  world.events = world.events.filter((event: WorldEvent): boolean => event.type === 'death');
  stepBosses(world);
  assert.equal(second.flags[FLAG], 'defeated');
  assert.deepEqual(ofType(world.events, 'boss_defeated').map((event): readonly number[] => event.heroes), [[world.player.id, second.id]]);
});
