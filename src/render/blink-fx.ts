import type { Group, Mesh, Object3D } from 'three';
import { Color, Vector3 } from 'three';
import type { VfxImpact, VfxLightning } from '../../sim/content/types.ts';
import type { VfxShadow } from '../../sim/content/vfx-types.ts';
import type { Vec2 } from '../../sim/math.ts';
import type { WorldEvent } from '../../sim/world/types.ts';
import type { EffectKit } from './effect-kit.ts';
import { glow, lightningLine } from './effect-shapes.ts';
import type { GroundLight, GroundLightForm } from './ground-light.ts';
import { createGroundLight, GROUND_LIGHT } from './ground-light.ts';
import type { BurstOptions } from './particles.ts';
import { floorUp } from './terrain-lift.ts';

export const BLINK_FX = {
  blinkTime: 0.3,
  blinkHeight: 1,
  poolFill: 1,
  poolSoft: 0.45,
  poolWobble: 0.14,
  poolTint: 0.08,
  stepPool: 1.4,
  stepMotes: 16,
  stepWakeEvery: 0.25,
  stepWakeLift: 1.3,
  wakeHeight: 0.9,
  veilWake: 1.6,
  strikeReach: 0.5,
  fireSparks: 16,
  fireEmbers: 10,
  fireTrailStep: 0.45,
  fireTrailCap: 16,
  fireLight: 30,
  fireHot: 0xffe090,
  lightningSparks: 16,
  lightningLight: 36,
  ringDuration: 0.35,
} as const;

export interface BlinkKit {
  readonly add: (object: Mesh | Group, duration: number, tick: (t: number) => void, owner: number | null) => void;
  readonly spray: (x: number, y: number, z: number, color: Color, count: number, overrides: Partial<BurstOptions>) => void;
  readonly ring: (x: number, z: number, radius: number, color: Color, duration: number) => void;
  readonly flashLight: (x: number, y: number, z: number, color: Color, intensity: number) => void;
  readonly colorOf: (hex: string) => Color;
  readonly kit: EffectKit;
  readonly addObject: (object: Object3D) => void;
}

interface Spot {
  x: number;
  y: number;
  z: number;
}

const MIST: Color = new Color(0xc9d6e2);
const HOT_FIRE: Color = new Color(BLINK_FX.fireHot);
const START: Spot = { x: 0, y: 0, z: 0 };
const END: Spot = { x: 0, y: 0, z: 0 };

function placed(target: Spot, at: Vec2, y: number): Spot {
  target.x = at.x;
  target.y = y;
  target.z = at.z;
  return target;
}

function shadowStep(kit: BlinkKit, fading: GroundLight[], event: Extract<WorldEvent, { type: 'blink' }>, shadow: VfxShadow): void {
  const shade: Color = kit.colorOf(shadow.color);
  const wake: Color = shade.clone().multiplyScalar(BLINK_FX.veilWake);
  const round: GroundLightForm = { kind: 'round', radius: BLINK_FX.stepPool, inner: 0, arc: Math.PI * 2 };
  for (const spot of [event.from, event.to]) {
    const pool: GroundLight = createGroundLight(shade.clone().multiplyScalar(BLINK_FX.poolTint), round, { fill: BLINK_FX.poolFill, band: 0, width: BLINK_FX.stepPool * BLINK_FX.poolSoft, wobble: BLINK_FX.stepPool * BLINK_FX.poolWobble }, 'shade');
    pool.mesh.position.set(spot.x, floorUp(spot.x, GROUND_LIGHT.height, spot.z), spot.z);
    pool.setNow(shadow.strength);
    pool.show(0);
    kit.addObject(pool.mesh);
    fading.push(pool);
    kit.spray(spot.x, BLINK_FX.wakeHeight, spot.z, wake, BLINK_FX.stepMotes, { speed: { min: 0.3, max: 1.6 }, lift: { min: 0.4, max: 2 }, life: { min: 0.4, max: 0.8 }, size: { min: 0.4, max: 0.75 }, gravity: -0.4, drag: 1.5, jitter: 0.4 });
  }
  const span: number = Math.hypot(event.to.x - event.from.x, event.to.z - event.from.z);
  const motes: number = Math.max(1, Math.ceil(span / BLINK_FX.stepWakeEvery));
  for (let mote: number = 0; mote <= motes; mote += 1) {
    const along: number = mote / motes;
    const x: number = event.from.x + (event.to.x - event.from.x) * along;
    const z: number = event.from.z + (event.to.z - event.from.z) * along;
    kit.spray(x, BLINK_FX.stepWakeLift * Math.random(), z, wake, 1, { speed: { min: 0, max: 0.4 }, lift: { min: 0.2, max: 0.8 }, life: { min: 0.4, max: 0.8 }, size: { min: 0.45, max: 0.85 }, gravity: 0, drag: 1 });
  }
}

function fireStep(kit: BlinkKit, event: Extract<WorldEvent, { type: 'blink' }>, color: Color): void {
  for (const spot of [event.from, event.to]) {
    kit.spray(spot.x, BLINK_FX.wakeHeight, spot.z, color, BLINK_FX.fireSparks, { speed: { min: 1.4, max: 5.2 }, lift: { min: 1.2, max: 4.4 }, life: { min: 0.22, max: 0.52 }, size: { min: 0.25, max: 0.6 }, gravity: -1.4, drag: 2.2, jitter: 0.45 });
    kit.spray(spot.x, BLINK_FX.wakeHeight, spot.z, HOT_FIRE, BLINK_FX.fireEmbers, { speed: { min: 0.6, max: 2.4 }, lift: { min: 1.8, max: 4.8 }, life: { min: 0.3, max: 0.65 }, size: { min: 0.12, max: 0.28 }, gravity: -1.8, drag: 1.4, jitter: 0.5 });
  }
  const span: number = Math.hypot(event.to.x - event.from.x, event.to.z - event.from.z);
  const steps: number = Math.min(BLINK_FX.fireTrailCap, Math.max(1, Math.ceil(span / BLINK_FX.fireTrailStep)));
  for (let step: number = 0; step <= steps; step += 1) {
    const along: number = step / steps;
    const x: number = event.from.x + (event.to.x - event.from.x) * along;
    const z: number = event.from.z + (event.to.z - event.from.z) * along;
    kit.spray(x, BLINK_FX.stepWakeLift * (0.25 + 0.75 * Math.random()), z, step % 2 === 0 ? color : HOT_FIRE, 1, { speed: { min: 0.1, max: 0.9 }, lift: { min: 0.8, max: 2.4 }, life: { min: 0.25, max: 0.55 }, size: { min: 0.18, max: 0.42 }, gravity: -1.2, drag: 1.6, jitter: 0.25 });
  }
  const light: number = Math.max(0.5, event.skill.vfx.light);
  kit.flashLight(event.from.x, BLINK_FX.blinkHeight, event.from.z, color, BLINK_FX.fireLight * light);
  const impact: VfxImpact | null = event.skill.vfx.impact;
  if (impact !== null) kit.kit.impact(event.to.x, event.to.z, color, impact, light, 0);
  else kit.flashLight(event.to.x, BLINK_FX.blinkHeight, event.to.z, color, BLINK_FX.fireLight * light);
}

function lightningStep(kit: BlinkKit, event: Extract<WorldEvent, { type: 'blink' }>, color: Color, lightning: VfxLightning): void {
  kit.kit.strike(placed(START, event.from, BLINK_FX.blinkHeight), placed(END, event.to, BLINK_FX.blinkHeight), color, lightning, 0);
  kit.spray(event.from.x, BLINK_FX.wakeHeight, event.from.z, color, BLINK_FX.lightningSparks, { speed: { min: 1.6, max: 6.4 }, lift: { min: 0.8, max: 4.2 }, life: { min: 0.16, max: 0.38 }, size: { min: 0.16, max: 0.36 }, gravity: 2, drag: 2.8, jitter: 0.4 });
  const light: number = Math.max(0.5, event.skill.vfx.light);
  kit.flashLight(event.from.x, BLINK_FX.blinkHeight, event.from.z, color, BLINK_FX.lightningLight * light);
  const delivery = event.skill.delivery;
  const impact: VfxImpact | null = event.skill.vfx.impact;
  if (delivery.type === 'blink' && delivery.radius > 0) kit.kit.skyStrike(event.to.x, event.to.z, color, lightning, delivery.radius * BLINK_FX.strikeReach, impact, light, 0);
  else if (impact !== null) kit.kit.impact(event.to.x, event.to.z, color, impact, light, 0);
}

function mistStep(kit: BlinkKit, event: Extract<WorldEvent, { type: 'blink' }>, color: Color): void {
  for (const spot of [event.from, event.to]) {
    kit.spray(spot.x, BLINK_FX.wakeHeight, spot.z, MIST, 26, { speed: { min: 0.4, max: 2.4 }, lift: { min: 0.2, max: 1.6 }, life: { min: 0.4, max: 0.9 }, size: { min: 0.8, max: 1.7 }, gravity: -0.6, drag: 2.4, jitter: 0.6 });
  }
  const lightning: VfxLightning | null = event.skill.vfx.lightning;
  if (lightning !== null) kit.kit.strike(placed(START, event.from, BLINK_FX.blinkHeight), placed(END, event.to, BLINK_FX.blinkHeight), color, lightning, 0);
  else {
    const streak = lightningLine(new Vector3(event.from.x, floorUp(event.from.x, BLINK_FX.blinkHeight, event.from.z), event.from.z), new Vector3(event.to.x, floorUp(event.to.x, BLINK_FX.blinkHeight, event.to.z), event.to.z), glow(color, 0.5), 0.15, 0.5);
    kit.add(
      streak,
      BLINK_FX.blinkTime,
      (t: number): void => {
        streak.material.opacity = (1 - t) * 0.5;
      },
      null,
    );
  }
}

export function renderBlink(kit: BlinkKit, fading: GroundLight[], event: Extract<WorldEvent, { type: 'blink' }>): void {
  const color: Color = kit.colorOf(event.skill.vfx.color);
  const shadow: VfxShadow | null = event.skill.vfx.shadow;
  const lightning: VfxLightning | null = event.skill.vfx.lightning;
  if (shadow !== null) shadowStep(kit, fading, event, shadow);
  else if (event.skill.vfx.style === 'fire') fireStep(kit, event, color);
  else if (event.skill.vfx.style !== 'mist' && lightning !== null) lightningStep(kit, event, color, lightning);
  else mistStep(kit, event, color);
  const delivery = event.skill.delivery;
  if (delivery.type === 'blink' && delivery.radius > 0) kit.ring(event.to.x, event.to.z, delivery.radius, color, BLINK_FX.ringDuration);
}
