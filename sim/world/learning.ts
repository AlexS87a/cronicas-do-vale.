import type { Condition } from '../content/condition-types.ts';
import type { PointGrant } from '../content/types.ts';
import { learnable } from '../skill-book.ts';
import { learn } from './learn.ts';
import { refreshHero } from './character.ts';
import { allHold } from './conditions.ts';
import type { PlayerState, World } from './types.ts';

export function learnSkills(world: World, player: PlayerState = world.player): void {
  const fresh: string[] = learnable(world.content, player.learned, player.level, (when: readonly Condition[]): boolean => allHold(world, when, player));
  if (fresh.length === 0) return;
  for (const skill of fresh) learn(world, skill, player);
  refreshHero(world, player);
}

export function grantPoints(world: World, player: PlayerState = world.player): void {
  for (const grant of world.content.chart.grants) {
    if (player.grantsTaken.includes(grant.id) || !allHold(world, grant.when, player)) continue;
    player.grantsTaken.push(grant.id);
    player.skillPoints += grant.points;
    world.events.push({ type: 'chart_point', hero: player.id, source: grant.id, points: grant.points });
  }
}

export function grantIds(grants: readonly PointGrant[], value: unknown): string[] {
  const list: readonly unknown[] = Array.isArray(value) ? value : [];
  return grants.filter((grant: PointGrant): boolean => list.includes(grant.id)).map((grant: PointGrant): string => grant.id);
}
