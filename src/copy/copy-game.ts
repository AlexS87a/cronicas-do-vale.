import type { Command } from '../../sim/world/command-types.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import type { Timers } from '../backend/backend.ts';
import type { CopyFlow } from './copy-flow.ts';
import type { CopyPlay, CopyStep } from './copy-play.ts';
import { createCopyPlay } from './copy-play.ts';

export const COPY_GAME = {
  settleMs: 1500,
} as const;

export interface CopyGame {
  remote(): boolean;
  drives(): boolean;
  step(world: World, queue: Command[]): WorldEvent[];
  played(playing: boolean): void;
}

export interface CopyGameOptions {
  readonly flow: Pick<CopyFlow, 'phase' | 'remote' | 'drives' | 'command' | 'take' | 'resync' | 'leave' | 'subscribe'>;
  readonly reload: () => void;
  readonly timers: Timers;
  readonly clock: () => number;
}

export function startCopyGame(options: CopyGameOptions): CopyGame {
  const { flow } = options;
  let play: { readonly world: World; readonly copy: CopyPlay } | null = null;
  let returning: boolean = false;
  let wasPlaying: boolean = false;
  flow.subscribe((): void => {
    if (returning || flow.phase().kind !== 'left') return;
    returning = true;
    options.timers.after(COPY_GAME.settleMs, options.reload);
  });
  return {
    remote: (): boolean => flow.remote(),
    drives: (): boolean => flow.drives(),
    step(world: World, queue: Command[]): WorldEvent[] {
      if (play?.world !== world) play = { world, copy: createCopyPlay(world) };
      const at: number = options.clock();
      for (const command of queue.splice(0, queue.length)) {
        const seq: number | null = flow.command(command);
        if (seq !== null) play.copy.sent(seq, command, at);
      }
      const step: CopyStep = play.copy.apply(flow.take(), at);
      if (step.broken) flow.resync();
      return step.events;
    },
    played(playing: boolean): void {
      if (wasPlaying && !playing && flow.drives()) flow.leave();
      wasPlaying = playing;
    },
  };
}
