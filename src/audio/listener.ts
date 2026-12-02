import { Vector2 } from 'three';
import type { StingerNear } from '../../sim/content/audio.ts';
import type { Vec2 } from '../../sim/math.ts';
import { nearestSurface } from '../../sim/world/ground-surface.ts';
import type { World } from '../../sim/world/types.ts';
import type { IsoCamera } from '../render/iso-camera.ts';
import type { Placement } from './mix.ts';
import { placement } from './mix.ts';
import type { ElementSize } from '../render/element-size.ts';
import { watchSize } from '../render/element-size.ts';
import type { StingerLocator } from './system.ts';
import type { Spot } from './speech-mix.ts';

const LISTENER = {
  soundHeight: 0.8,
} as const;

export type Listener = (position: Vec2, reach: number) => Placement | null;

export function createSpotter(camera: IsoCamera, canvas: HTMLCanvasElement, hero: () => Vec2): (position: Vec2) => Spot {
  const heroPoint: Vector2 = new Vector2();
  const soundPoint: Vector2 = new Vector2();
  const size: ElementSize = watchSize(canvas);
  return (position: Vec2): Spot => {
    const from: Vec2 = hero();
    camera.project(from.x, LISTENER.soundHeight, from.z, heroPoint);
    camera.project(position.x, LISTENER.soundHeight, position.z, soundPoint);
    const half: number = Math.max(1, size.width / 2);
    return { distance: Math.hypot(position.x - from.x, position.z - from.z), offset: (soundPoint.x - heroPoint.x) / half };
  };
}

export function createListener(spot: (position: Vec2) => Spot): Listener {
  return (position: Vec2, reach: number): Placement | null => {
    const found: Spot = spot(position);
    return placement(found.distance, found.offset, reach);
  };
}

export function locateNear(listener: Listener, world: () => World): StingerLocator {
  return (near: StingerNear): Placement | null => {
    const current: World = world();
    const at: Vec2 | null = nearestSurface(current.zone, near.surfaces, current.player.pos, near.reach);
    return at === null ? null : listener(at, near.reach);
  };
}
