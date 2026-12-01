export const ACQUISITION_SOURCES = ['stream', 'clip', 'discord', 'friend', 'portal', 'creator'] as const;

export type AcquisitionSource = (typeof ACQUISITION_SOURCES)[number];

export function acquisitionSource(search: string): AcquisitionSource | null {
  const tag: string | null = new URLSearchParams(search).get('utm_source')?.toLowerCase() ?? null;
  return ACQUISITION_SOURCES.find((source: AcquisitionSource): boolean => source === tag) ?? null;
}
