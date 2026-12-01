import { Color } from 'three';
import type { BodyMaterial } from '../../sim/content/types.ts';
import type { Vec2 } from '../../sim/math.ts';
import type { MonsterState, World, WorldEvent } from '../../sim/world/types.ts';
import type { Fallen, Later } from './hit-hold.ts';
import { createLater, rippleDelays } from './hit-hold.ts';
import type { BurstOptions } from './particles.ts';

export const FALL = {
  bigFrom: 1.5,
  bigFull: 4,
  bigSparks: 34,
  bigLight: 26,
  bigHeight: 1.5,
  bigRing: 1.2,
  ringRadius: 2.2,
  ringTime: 0.3,
  playerShake: 0.6,
  burnEmbers: 22,
  burnFlames: 14,
  burnLight: 22,
  burnRing: 2.6,
  burnRingTime: 0.38,
  eliteSparks: 16,
  eliteRingBoost: 0.35,
  chitinTint: 0x6b563e,
  armourTint: 0xffd28a,
  fleshTint: 0x8a2822,
  emberTint: 0xff7a1a,
  flameTint: 0xffd27a,
} as const;

const CHITIN: Color = new Color(FALL.chitinTint);
const ARMOUR: Color = new Color(FALL.armourTint);
const FLESH: Color = new Color(FALL.fleshTint);
const EMBER: Color = new Color(FALL.emberTint);
const FLAME: Color = new Color(FALL.flameTint);

export function debrisColor(material: BodyMaterial | null, bone: Color): Color {
  if (material === null) return bone;
  switch (material) {
    case 'bone':
      return bone;
    case 'chitin':
      return CHITIN;
    case 'armour':
      return ARMOUR;
    case 'hide':
    case 'flesh':
      return FLESH;
  }
  return bone;
}

export interface DeathBurstDeps {
  readonly spray: (x: number, y: number, z: number, color: Color, count: number, overrides: Partial<BurstOptions>) => void;
  readonly ring: (x: number, z: number, radius: number, color: Color, duration: number) => void;
  readonly flashLight: (x: number, y: number, z: number, color: Color, intensity: number) => void;
  readonly colorOf: (hex: string) => Color;
  readonly trauma: (amount: number) => void;
  readonly bone: Color;
  readonly blood: Color;
}

export interface DeathBursts {
  handle(events: readonly WorldEvent[], world: World): void;
  update(dt: number): void;
  clear(): void;
}

interface Fall {
  readonly pos: Vec2;
  readonly direction: Vec2;
  readonly debris: Color;
  readonly tint: Color;
  readonly big: number;
  readonly burning: boolean;
  readonly elite: boolean;
}

export function blowShare(amount: number, maxLife: number): number {
  return maxLife > 0 ? Math.max(0, amount) / maxLife : 0;
}

export function bigBurst(share: number): number {
  return Math.min(1, Math.max(0, (share - FALL.bigFrom) / (FALL.bigFull - FALL.bigFrom)));
}

export function createDeathBursts(deps: DeathBurstDeps): DeathBursts {
  const falls: Later<Fall> = createLater<Fall>();
  const { spray, ring, flashLight, bone } = deps;

  const draw = (fall: Fall): void => {
    const { pos, direction, debris, tint, big, burning, elite } = fall;
    spray(pos.x, 1.1, pos.z, debris, 26, { dirX: direction.x, dirZ: direction.z, spread: 2.4, speed: { min: 3, max: 12 }, lift: { min: 2, max: 9 }, life: { min: 0.4, max: 0.95 }, size: { min: 0.3, max: 0.7 } });
    spray(pos.x, 1.4, pos.z, tint, 18, { speed: { min: 0.5, max: 3 }, lift: { min: 2, max: 7 }, life: { min: 0.5, max: 1.1 }, gravity: -2, size: { min: 0.35, max: 0.9 } });
    const ringScale: number = 1 + FALL.bigRing * big + (elite ? FALL.eliteRingBoost : 0);
    ring(pos.x, pos.z, FALL.ringRadius * ringScale, burning ? EMBER : tint, burning ? FALL.burnRingTime : FALL.ringTime);
    if (burning) {
      spray(pos.x, 1.1, pos.z, EMBER, FALL.burnEmbers, { speed: { min: 1.5, max: 6.5 }, lift: { min: 3, max: 9 }, life: { min: 0.45, max: 1.05 }, size: { min: 0.14, max: 0.34 }, gravity: -1.4, drag: 1.1, jitter: 0.65 });
      spray(pos.x, 0.9, pos.z, FLAME, FALL.burnFlames, { speed: { min: 0.4, max: 2.8 }, lift: { min: 2.4, max: 6.2 }, life: { min: 0.28, max: 0.6 }, size: { min: 0.45, max: 0.95 }, gravity: -2, drag: 1.5, jitter: 0.4 });
      flashLight(pos.x, FALL.bigHeight, pos.z, EMBER, FALL.burnLight);
    }
    if (elite) {
      spray(pos.x, 1.3, pos.z, tint, FALL.eliteSparks, { speed: { min: 1.5, max: 5.5 }, lift: { min: 3, max: 8.5 }, life: { min: 0.45, max: 0.95 }, size: { min: 0.25, max: 0.55 }, gravity: -0.8, drag: 1.2, jitter: 0.5 });
    }
    if (big <= 0) return;
    spray(pos.x, FALL.bigHeight, pos.z, debris, Math.round(FALL.bigSparks * big), { dirX: direction.x, dirZ: direction.z, spread: 1.2, speed: { min: 6, max: 18 }, lift: { min: 1, max: 7 }, life: { min: 0.3, max: 0.8 }, size: { min: 0.25, max: 0.6 } });
    flashLight(pos.x, FALL.bigHeight, pos.z, tint, FALL.bigLight * big);
  };

  return {
    handle(events: readonly WorldEvent[], world: World): void {
      const shares: Map<number, number> = new Map<number, number>();
      const burnedOut: Set<number> = new Set<number>();
      const fallen: Fallen[] = [];
      for (const event of events) {
        if (event.type === 'damage' && event.killed && event.targetTeam === 'monster') {
          const monster: MonsterState | undefined = world.monsters.find((candidate: MonsterState): boolean => candidate.id === event.targetId);
          shares.set(event.targetId, Math.max(shares.get(event.targetId) ?? 0, blowShare(event.amount, monster?.maxLife ?? 0)));
          if (event.burn || event.skill.burn !== null) burnedOut.add(event.targetId);
        }
        if (event.type !== 'death') continue;
        if (event.team === 'player') {
          if (event.actorId === world.player.id) deps.trauma(FALL.playerShake);
          spray(event.pos.x, 1.2, event.pos.z, deps.blood, 50, { speed: { min: 2, max: 9 }, lift: { min: 2, max: 9 }, life: { min: 0.4, max: 1 } });
          continue;
        }
        fallen.push({ id: event.actorId, pos: event.pos });
      }
      const delays: ReadonlyMap<number, number> = rippleDelays(fallen, world.player.pos);
      for (const event of events) {
        if (event.type !== 'death' || event.team === 'player') continue;
        const monster: MonsterState | undefined = world.monsters.find((candidate: MonsterState): boolean => candidate.id === event.actorId);
        const tint: Color = monster === undefined ? bone : deps.colorOf(monster.def.color);
        const debris: Color = debrisColor(monster?.def.bodyMaterial ?? null, bone);
        const burning: boolean = (monster !== undefined && monster.burn !== null) || burnedOut.has(event.actorId);
        const elite: boolean = monster !== undefined && (monster.def.mods.length > 0 || monster.def.boss !== null);
        falls.add(delays.get(event.actorId) ?? 0, { pos: event.pos, direction: event.direction, debris, tint, big: bigBurst(shares.get(event.actorId) ?? 0), burning, elite });
      }
      for (const fall of falls.take(0)) draw(fall);
    },
    update(dt: number): void {
      for (const fall of falls.take(dt)) draw(fall);
    },
    clear(): void {
      falls.clear();
    },
  };
}
