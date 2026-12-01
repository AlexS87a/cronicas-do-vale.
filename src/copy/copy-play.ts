import { readEvents } from '../../sim/copy/events.ts';
import { applyFrame } from '../../sim/copy/frame.ts';
import type { CopyServerFrame } from '../../sim/copy/protocol.ts';
import type { ZoneDef } from '../../sim/content/zone-types.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';

export interface CopyStep {
  readonly events: WorldEvent[];
  readonly broken: boolean;
}

export interface CopyPlay {
  apply(frames: readonly CopyServerFrame[]): CopyStep;
  hero(): number | null;
}

function changedZone(events: readonly WorldEvent[]): boolean {
  return events.some((event: WorldEvent): boolean => event.type === 'zone_changed');
}

export function createCopyPlay(world: World): CopyPlay {
  let hero: number | null = null;
  let fresh: boolean = false;

  const applyOne = (frame: Extract<CopyServerFrame, { readonly type: 'copy_frame' }>, id: number, into: WorldEvent[]): void => {
    const was: ZoneDef = world.zone;
    applyFrame(world, frame.frame, id);
    const heard: WorldEvent[] = readEvents(world, frame.events);
    if ((fresh || world.zone !== was) && !changedZone(heard)) into.push({ type: 'zone_changed', from: was.id, to: world.zone.id });
    fresh = false;
    into.push(...heard);
  };

  return {
    apply(frames: readonly CopyServerFrame[]): CopyStep {
      const events: WorldEvent[] = [];
      for (const frame of frames) {
        switch (frame.type) {
          case 'copy_enter':
            hero = frame.hero;
            fresh = true;
            continue;
          case 'copy_left':
            hero = null;
            continue;
          case 'copy_frame':
            if (hero === null) continue;
            try {
              applyOne(frame, hero, events);
            } catch {
              hero = null;
              return { events, broken: true };
            }
            continue;
        }
      }
      return { events, broken: false };
    },
    hero: (): number | null => hero,
  };
}
