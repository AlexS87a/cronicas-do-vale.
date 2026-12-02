import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../content/content.ts';
import type { Content, ZoneDef } from '../content/types.ts';
import type { TerrainRough } from '../content/terrain-types.ts';
import type { TerrainCell } from './terrain.ts';
import { latticeNoise, noiseLattice, rampAt, terrainCell, terrainNoise } from './terrain.ts';

const content: Content = loadContent();

interface RoughZone {
  readonly zone: ZoneDef;
  readonly rough: TerrainRough;
}

function nearRamp(zone: ZoneDef, x: number, z: number): boolean {
  const column: number = Math.floor(x / zone.cellSize);
  const row: number = Math.floor(z / zone.cellSize);
  for (let dr: number = -1; dr <= 1; dr += 1) {
    for (let dc: number = -1; dc <= 1; dc += 1) {
      if (rampAt(zone, column + dc, row + dr)) return true;
    }
  }
  return false;
}

function openRoughZone(): RoughZone {
  for (const zone of content.zones.values()) {
    const rough: TerrainRough | null = zone.terrain?.rough ?? null;
    if (rough !== null && rough.reach > 0 && rough.calm.length === 0) return { zone, rough };
  }
  throw new Error('no rough zone without calm tiles');
}

void test('noise read from a lattice is exactly the noise sampled directly, inside the lattice and past its edges', (): void => {
  const lattice = noiseLattice(40, 30, 3, 1);
  for (let z: number = -9.1; z < 40; z += 0.37) {
    for (let x: number = -9.1; x < 50; x += 0.41) assert.equal(latticeNoise(lattice, x, z), terrainNoise(x / 3, z / 3, 1), `${String(x)}, ${String(z)}`);
  }
});

void test('a rough zone warps each point away from ramps into the same cell as noise sampled directly would', (): void => {
  const { zone, rough } = openRoughZone();
  let checked: number = 0;
  const width: number = zone.tiles.reduce((most: number, line: string): number => Math.max(most, line.length), 0) * zone.cellSize;
  const depth: number = zone.tiles.length * zone.cellSize;
  for (let z: number = -6.3; z < depth + 6; z += 0.9) {
    for (let x: number = -6.3; x < width + 6; x += 0.7) {
      if (nearRamp(zone, x, z)) continue;
      checked += 1;
      const warpedX: number = x + rough.reach * terrainNoise(x / rough.scale, z / rough.scale, 1);
      const warpedZ: number = z + rough.reach * terrainNoise(x / rough.scale, z / rough.scale, 2);
      const expected: TerrainCell = { column: Math.floor(warpedX / zone.cellSize), row: Math.floor(warpedZ / zone.cellSize) };
      assert.deepEqual(terrainCell(zone, x, z), expected, `${zone.id} at ${String(x)}, ${String(z)}`);
    }
  }
  assert.ok(checked > 10000, String(checked));
});
