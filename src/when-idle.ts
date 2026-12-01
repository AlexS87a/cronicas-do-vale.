export const WHEN_IDLE = {
  waitMs: 1500,
} as const;

export function whenIdle(work: () => void): void {
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(work, { timeout: WHEN_IDLE.waitMs });
  else window.setTimeout(work, WHEN_IDLE.waitMs);
}
