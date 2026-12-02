import { Box3, Vector2 } from 'three';
import type { MonsterState } from '../../sim/world/types.ts';
import type { ScreenRect } from './label-stack.ts';

export interface BodyProjector {
  project(x: number, y: number, z: number, out: Vector2): boolean;
}

export interface BodyBounds {
  boundsOf(actorId: number, out: Box3): boolean;
}

const box: Box3 = new Box3();
const corner: Vector2 = new Vector2();

export function boxRect(bounds: Box3, camera: BodyProjector): ScreenRect | null {
  let left: number = Infinity;
  let top: number = Infinity;
  let right: number = -Infinity;
  let bottom: number = -Infinity;
  for (const x of [bounds.min.x, bounds.max.x]) {
    for (const y of [bounds.min.y, bounds.max.y]) {
      for (const z of [bounds.min.z, bounds.max.z]) {
        if (!camera.project(x, y, z, corner)) continue;
        left = Math.min(left, corner.x);
        top = Math.min(top, corner.y);
        right = Math.max(right, corner.x);
        bottom = Math.max(bottom, corner.y);
      }
    }
  }
  return left > right ? null : { left, top, right, bottom };
}

export function bodyRects(monsters: readonly MonsterState[], camera: BodyProjector, bodies: BodyBounds, out: ScreenRect[], first: readonly ScreenRect[] = []): void {
  for (const rect of first) out.push(rect);
  for (const monster of monsters) {
    if (!monster.alive || !bodies.boundsOf(monster.id, box)) continue;
    const rect: ScreenRect | null = boxRect(box, camera);
    if (rect !== null) out.push(rect);
  }
}

export interface LazyRects {
  reset(): void;
  get(fill: (out: ScreenRect[]) => void): ScreenRect[];
  held(): readonly ScreenRect[];
}

export function lazyRects(): LazyRects {
  const rects: ScreenRect[] = [];
  let filled: boolean = false;
  return {
    reset(): void {
      rects.length = 0;
      filled = false;
    },
    get(fill: (out: ScreenRect[]) => void): ScreenRect[] {
      if (!filled) {
        filled = true;
        fill(rects);
      }
      return rects;
    },
    held(): readonly ScreenRect[] {
      return rects;
    },
  };
}
