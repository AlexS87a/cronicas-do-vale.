import type { ShadeTally } from '../../sim/rl/shade-arena.ts';

export interface ShadeSummary {
  readonly episodes: number;
  readonly called: number;
  readonly shadeSeconds: number;
  readonly damagePerShade: number;
  readonly killsPerShade: number;
  readonly heroDeaths: number;
  readonly heroDamagePerEpisode: number;
}

export interface ShadeVerdict {
  readonly hunt: ShadeSummary;
  readonly model: ShadeSummary;
  readonly swap: boolean;
  readonly reasons: readonly string[];
}

export function summarize(episodes: readonly ShadeTally[]): ShadeSummary {
  const total = (pick: (tally: ShadeTally) => number): number => episodes.reduce((sum: number, tally: ShadeTally): number => sum + pick(tally), 0);
  const called: number = total((tally: ShadeTally): number => tally.called);
  const perShade = (value: number): number => (called === 0 ? 0 : value / called);
  return {
    episodes: episodes.length,
    called,
    shadeSeconds: total((tally: ShadeTally): number => tally.shadeSeconds),
    damagePerShade: perShade(total((tally: ShadeTally): number => tally.damage)),
    killsPerShade: perShade(total((tally: ShadeTally): number => tally.kills)),
    heroDeaths: total((tally: ShadeTally): number => tally.heroDeaths),
    heroDamagePerEpisode: episodes.length === 0 ? 0 : total((tally: ShadeTally): number => tally.heroDamage) / episodes.length,
  };
}

export function shadeVerdict(hunt: readonly ShadeTally[], model: readonly ShadeTally[]): ShadeVerdict {
  const before: ShadeSummary = summarize(hunt);
  const after: ShadeSummary = summarize(model);
  const reasons: string[] = [];
  if (after.damagePerShade <= before.damagePerShade) reasons.push('no more damage per shade than hunt');
  if (after.killsPerShade <= before.killsPerShade) reasons.push('no more kills per shade than hunt');
  if (after.heroDeaths > before.heroDeaths) reasons.push('more hero deaths than hunt');
  return { hunt: before, model: after, swap: reasons.length === 0, reasons };
}
