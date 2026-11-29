import type { PartyRules } from '../content/types.ts';
import { distance } from '../math.ts';
import type { ReadonlyVec2 } from '../math.ts';
import type { PartyState, PlayerState, World } from './types.ts';

export function partyMembers(world: World): PlayerState[] {
  const party: PartyState | null = world.party;
  if (party === null) return [world.player];
  return world.heroes.filter((hero: PlayerState): boolean => party.members.includes(hero.id));
}

export function rewardedHeroes(world: World, at: ReadonlyVec2): PlayerState[] {
  if (world.party === null) return [world.player];
  const range: number = world.content.world.party.range;
  return partyMembers(world).filter((hero: PlayerState): boolean => hero.alive && distance(hero.pos, at) <= range);
}

export function partyXpTimes(rules: PartyRules, sharing: number): number {
  return 1 + rules.xpPerMember * Math.max(0, sharing - 1);
}

export function partyLifeTimes(world: World): number {
  if (world.party === null) return 1;
  return 1 + world.content.world.party.lifePerMember * Math.max(0, partyMembers(world).length - 1);
}

export function lootOwner(world: World, hero: PlayerState): number | null {
  return world.party === null ? null : hero.id;
}
