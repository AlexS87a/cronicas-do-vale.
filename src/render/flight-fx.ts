import { Color } from 'three';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import type { PlayerState, World } from '../../sim/world/types.ts';
import type { BurstOptions } from './particles.ts';

export const FLIGHT_FX = {
  takeoffHeight: 1.0,
  takeoffSparks: 20,
  takeoffFlames: 12,
  takeoffRing: 1.85,
  takeoffRingTime: 0.34,
  takeoffLight: 34,
  trailRate: 42,
  trailHeight: 1.25,
  trailCap: 6,
  emberChance: 0.45,
  landHeight: 0.9,
  landSparks: 18,
  landRing: 1.65,
  landRingTime: 0.3,
  landLight: 26,
  hotTint: 0xffe49e,
  emberTint: 0xff6218,
} as const;

const HOT: Color = new Color(FLIGHT_FX.hotTint);
const EMBER: Color = new Color(FLIGHT_FX.emberTint);

export interface FlightFxDeps {
  readonly spray: (x: number, y: number, z: number, color: Color, count: number, overrides: Partial<BurstOptions>) => void;
  readonly ring: (x: number, z: number, radius: number, color: Color, duration: number) => void;
  readonly flashLight: (x: number, y: number, z: number, color: Color, intensity: number) => void;
  readonly colorOf: (hex: string) => Color;
}

export interface FlightFx {
  takeoff(actorId: number, pos: ReadonlyVec2, color: Color, light: number): void;
  update(dt: number, world: World): void;
  clear(): void;
}

interface Flyer {
  readonly color: Color;
  readonly light: number;
  x: number;
  z: number;
  owed: number;
}

export function isFlying(hero: PlayerState): boolean {
  return hero.alive && hero.action !== null && hero.action.skill.press?.type === 'travel';
}

export function createFlightFx(deps: FlightFxDeps, random: () => number = Math.random): FlightFx {
  const flyers: Map<number, Flyer> = new Map<number, Flyer>();

  const burstTakeoff = (pos: ReadonlyVec2, color: Color, light: number): void => {
    deps.ring(pos.x, pos.z, FLIGHT_FX.takeoffRing, color, FLIGHT_FX.takeoffRingTime);
    deps.spray(pos.x, FLIGHT_FX.takeoffHeight, pos.z, color, FLIGHT_FX.takeoffSparks, { speed: { min: 2.2, max: 6.8 }, lift: { min: 1.6, max: 5.5 }, life: { min: 0.25, max: 0.55 }, size: { min: 0.22, max: 0.52 }, gravity: -0.8, drag: 2.2, jitter: 0.4 });
    deps.spray(pos.x, FLIGHT_FX.takeoffHeight, pos.z, HOT, FLIGHT_FX.takeoffFlames, { speed: { min: 0.8, max: 3.2 }, lift: { min: 2.2, max: 5.2 }, life: { min: 0.22, max: 0.48 }, size: { min: 0.35, max: 0.72 }, gravity: -1.6, drag: 1.8, jitter: 0.35 });
    deps.flashLight(pos.x, FLIGHT_FX.takeoffHeight, pos.z, color, FLIGHT_FX.takeoffLight * Math.max(0.5, light));
  };

  const burstLanding = (x: number, z: number, color: Color, light: number): void => {
    deps.ring(x, z, FLIGHT_FX.landRing, color, FLIGHT_FX.landRingTime);
    deps.spray(x, FLIGHT_FX.landHeight, z, EMBER, FLIGHT_FX.landSparks, { speed: { min: 1.8, max: 5.8 }, lift: { min: 0.8, max: 3.6 }, life: { min: 0.25, max: 0.6 }, size: { min: 0.16, max: 0.42 }, gravity: 2.5, drag: 2.4, jitter: 0.45 });
    deps.flashLight(x, FLIGHT_FX.landHeight, z, color, FLIGHT_FX.landLight * Math.max(0.5, light));
  };

  return {
    takeoff(actorId: number, pos: ReadonlyVec2, color: Color, light: number): void {
      flyers.set(actorId, { color, light, x: pos.x, z: pos.z, owed: 0 });
      burstTakeoff(pos, color, light);
    },
    update(dt: number, world: World): void {
      for (const hero of world.heroes) {
        if (!isFlying(hero)) continue;
        const existing: Flyer | undefined = flyers.get(hero.id);
        const skill = hero.action?.skill;
        if (existing === undefined && skill !== undefined) {
          flyers.set(hero.id, { color: deps.colorOf(skill.vfx.color), light: skill.vfx.light, x: hero.pos.x, z: hero.pos.z, owed: 0 });
        }
      }
      for (const [id, flyer] of flyers) {
        const hero: PlayerState | undefined = world.heroes.find((candidate: PlayerState): boolean => candidate.id === id);
        if (hero === undefined || !isFlying(hero)) {
          burstLanding(hero?.pos.x ?? flyer.x, hero?.pos.z ?? flyer.z, flyer.color, flyer.light);
          flyers.delete(id);
          continue;
        }
        flyer.x = hero.pos.x;
        flyer.z = hero.pos.z;
        flyer.owed += FLIGHT_FX.trailRate * dt;
        const due: number = Math.min(FLIGHT_FX.trailCap, Math.floor(flyer.owed));
        flyer.owed -= due;
        for (let index: number = 0; index < due; index += 1) {
          const ember: boolean = random() < FLIGHT_FX.emberChance;
          deps.spray(hero.pos.x, FLIGHT_FX.trailHeight + (random() - 0.5) * 0.3, hero.pos.z, ember ? EMBER : HOT, 1, { speed: { min: 0.3, max: 1.5 }, lift: { min: 0.4, max: 1.8 }, life: { min: 0.22, max: 0.55 }, size: ember ? { min: 0.1, max: 0.22 } : { min: 0.3, max: 0.62 }, gravity: ember ? -0.6 : -1.2, drag: 1.8, jitter: 0.35 });
        }
      }
    },
    clear(): void {
      flyers.clear();
    },
  };
}
