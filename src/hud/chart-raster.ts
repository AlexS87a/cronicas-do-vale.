export const CHART_RASTER = {
  growth: 1.6,
  shrink: 1.6,
  restGrowth: 1.03,
  restShrink: 1.25,
} as const;

export type HeldRaster = { readonly phase: 'fresh' } | { readonly phase: 'held'; readonly scale: number };

export const FRESH_RASTER: HeldRaster = { phase: 'fresh' };

export function stepRaster(held: HeldRaster, scale: number, resting: boolean): HeldRaster {
  if (held.phase === 'fresh') return { phase: 'held', scale };
  const growth: number = resting ? CHART_RASTER.restGrowth : CHART_RASTER.growth;
  const shrink: number = resting ? CHART_RASTER.restShrink : CHART_RASTER.shrink;
  return scale > held.scale * growth || scale * shrink < held.scale ? { phase: 'held', scale } : held;
}

export function heldScale(held: HeldRaster, scale: number): number {
  return held.phase === 'held' ? held.scale : scale;
}
