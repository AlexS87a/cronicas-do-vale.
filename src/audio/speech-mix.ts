import type { Vec2 } from '../../sim/math.ts';
import type { Placement } from './mix.ts';
import { panFor } from './mix.ts';

export const SPEECH_MIX = {
  nearDistance: 6,
  reach: 48,
  falloffPower: 1.5,
  meantFloor: 0.55,
  afarGain: 0.7,
  audibleGain: 0.02,
} as const;

export type SpeechHeard = { readonly kind: 'there'; readonly at: Vec2; readonly meant: boolean } | { readonly kind: 'afar' };

export interface Spot {
  readonly distance: number;
  readonly offset: number;
}

export function speechGain(distance: number, meant: boolean): number {
  const left: number = distance <= SPEECH_MIX.nearDistance ? 1 : Math.max(0, 1 - (distance - SPEECH_MIX.nearDistance) / (SPEECH_MIX.reach - SPEECH_MIX.nearDistance));
  const fall: number = left ** SPEECH_MIX.falloffPower;
  return meant ? Math.max(SPEECH_MIX.meantFloor, fall) : fall;
}

export function speechPlacement(heard: SpeechHeard, locate: (at: Vec2) => Spot): Placement | null {
  switch (heard.kind) {
    case 'afar':
      return { gain: SPEECH_MIX.afarGain, pan: 0 };
    case 'there': {
      const spot: Spot = locate(heard.at);
      const gain: number = speechGain(spot.distance, heard.meant);
      return gain < SPEECH_MIX.audibleGain ? null : { gain, pan: panFor(spot.offset) };
    }
  }
  return null;
}
