import type { HostRules } from './host.ts';

export function startsInPlay(rules: HostRules, entered: boolean): boolean {
  return rules.quickStart && !entered;
}
