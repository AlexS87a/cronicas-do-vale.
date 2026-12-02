import type { Timers } from '../backend/backend.ts';

export const STALL = {
  limitMs: 30_000,
  attempts: 3,
} as const;

export class LoadStalled extends Error {}

export function withStallLimit<T>(start: (progress: () => void) => Promise<T>, timers: Timers, limitMs: number, what: string): Promise<T> {
  return new Promise<T>((resolve: (value: T) => void, reject: (reason: unknown) => void): void => {
    let settled: boolean = false;
    const fire = (): void => {
      if (settled) return;
      settled = true;
      reject(new LoadStalled(`${what} stopped loading`));
    };
    let cancel: () => void = timers.after(limitMs, fire);
    const progress = (): void => {
      if (settled) return;
      cancel();
      cancel = timers.after(limitMs, fire);
    };
    const finish = async (): Promise<void> => {
      try {
        const value: T = await start(progress);
        if (settled) return;
        settled = true;
        cancel();
        resolve(value);
      } catch (error: unknown) {
        if (settled) return;
        settled = true;
        cancel();
        reject(error);
      }
    };
    void finish();
  });
}

export function retriesLoad(error: unknown): boolean {
  return error instanceof LoadStalled || error instanceof TypeError;
}

export interface LoadAttempt<T> {
  readonly done: Promise<T>;
  readonly abort: () => void;
}

export async function withStallRetries<T>(start: (progress: () => void, attempt: number) => LoadAttempt<T>, timers: Timers, limitMs: number, what: string, attempts: number, attempt: number = 1): Promise<T> {
  const running: { current: LoadAttempt<T> | null } = { current: null };
  try {
    return await withStallLimit((progress: () => void): Promise<T> => {
      running.current = start(progress, attempt);
      return running.current.done;
    }, timers, limitMs, what);
  } catch (error: unknown) {
    if (error instanceof LoadStalled) running.current?.abort();
    if (attempt >= attempts || !retriesLoad(error)) throw error;
    return withStallRetries(start, timers, limitMs, what, attempts, attempt + 1);
  }
}
