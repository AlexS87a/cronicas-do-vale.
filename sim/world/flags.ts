import type { StoryFlags } from '../content/story-types.ts';
import type { ActDef } from '../content/types.ts';
import { allHold } from './conditions.ts';
import type { PlayerState, World, WorldEvent } from './types.ts';

export function endedActs(world: World, hero: PlayerState = world.player): Set<string> {
  return new Set<string>(world.content.world.acts.filter((act: ActDef): boolean => act.end !== null && allHold(world, act.end.when, hero)).map((act: ActDef): string => act.id));
}

export function reportEndedActs(world: World, before: ReadonlySet<string>, hero: PlayerState = world.player): void {
  for (const act of endedActs(world, hero)) {
    if (before.has(act) || world.events.some((event: WorldEvent): boolean => event.type === 'act_ended' && event.hero === hero.id && event.act === act)) continue;
    world.events.push({ type: 'act_ended', hero: hero.id, act });
  }
}

export function writeFlags(world: World, sets: StoryFlags, hero: PlayerState = world.player): boolean {
  const keys: string[] = Object.keys(sets).filter((key: string): boolean => sets[key] !== undefined && hero.flags[key] !== sets[key]);
  if (keys.length === 0) return false;
  const before: Set<string> = endedActs(world, hero);
  for (const key of keys) {
    const value: string | undefined = sets[key];
    if (value !== undefined) hero.flags[key] = value;
  }
  world.events.push({ type: 'flags_changed', hero: hero.id, flags: keys });
  reportEndedActs(world, before, hero);
  return true;
}
