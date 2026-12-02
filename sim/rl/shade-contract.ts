import { RL } from './contract.ts';

export const SHADE_RL = {
  version: 1,
  foes: 5,
  directions: 8,
  stepLength: 1.8,
  decideTicks: 6,
  tick: RL.tick,
  sight: 16,
  crowd: 4,
} as const;

export const SHADE_SENSE = {
  speedScale: 10,
  reachScale: 4,
  crowdReach: 4,
  heroThreatReach: 3,
  bulkScale: 4,
  arrived: 0.2,
} as const;

export const SHADE_SELF = ['timeLeft', 'cooldown', 'striking', 'speed', 'reach', 'shadesNear', 'heroDx', 'heroDz', 'heroGap', 'heroLife', 'heroHurtNear', 'onTarget'] as const;

export const SHADE_FOE = ['present', 'dx', 'dz', 'gap', 'life', 'maxLife', 'inReach', 'hunted', 'heroGap', 'windingUp', 'held'] as const;

export type ShadeAction =
  | { readonly type: 'guard' }
  | { readonly type: 'engage'; readonly foe: number }
  | { readonly type: 'step'; readonly direction: number };

export const SHADE_OBS: number = SHADE_SELF.length + SHADE_RL.foes * SHADE_FOE.length;

export const SHADE_ACTIONS: number = 1 + SHADE_RL.foes + SHADE_RL.directions;

export function shadeAction(index: number): ShadeAction {
  if (index <= 0 || index >= SHADE_ACTIONS) return { type: 'guard' };
  if (index <= SHADE_RL.foes) return { type: 'engage', foe: index - 1 };
  return { type: 'step', direction: index - 1 - SHADE_RL.foes };
}

export function shadeLayout(): string {
  return JSON.stringify({ version: SHADE_RL.version, self: SHADE_SELF, foe: SHADE_FOE, foes: SHADE_RL.foes, directions: SHADE_RL.directions, stepLength: SHADE_RL.stepLength, decideTicks: SHADE_RL.decideTicks, sight: SHADE_RL.sight, crowd: SHADE_RL.crowd, sense: SHADE_SENSE });
}

export function shadeFingerprint(): string {
  let hash: number = 0x811c9dc5;
  const layout: string = shadeLayout();
  for (let index: number = 0; index < layout.length; index += 1) {
    hash ^= layout.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}
