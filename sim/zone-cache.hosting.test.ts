import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content/content.ts';
import type { Content, ZoneDef } from './content/types.ts';
import type { ZoneCache } from './zone-cache.ts';
import { holdEveryZone, keepZones, zoneCache } from './zone-cache.ts';

const content: Content = loadContent();
const zones: readonly ZoneDef[] = [...content.zones.values()];

function zoneAt(index: number): ZoneDef {
  const zone: ZoneDef | undefined = zones[index];
  assert.ok(zone !== undefined, `the content has a zone at ${index}`);
  return zone;
}

void test('a host that holds every zone keeps them all past the limit, and the limit returns once it stops', (): void => {
  const cache: ZoneCache<number> = zoneCache<number>('hosting', { most: 2 });
  holdEveryZone(true);
  try {
    for (const index of [0, 1, 2, 3]) cache.set(zoneAt(index), index);
    assert.deepEqual(cache.zones(), [zoneAt(0), zoneAt(1), zoneAt(2), zoneAt(3)]);
  } finally {
    holdEveryZone(false);
  }
  cache.set(zoneAt(4), 4);
  assert.deepEqual(cache.zones(), [zoneAt(3), zoneAt(4)]);
  keepZones(null, new Set<ZoneDef>());
});
