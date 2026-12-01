import type { Vec2 } from '../math.ts';

export const CROWD_GRID = {
  span: 2 ** 21,
  offset: 2 ** 20,
  slack: 1.001,
} as const;

export interface CrowdGrid {
  readonly size: number;
  readonly cells: Map<number, number[]>;
  readonly keys: number[];
}

function cellOf(size: number, at: number): number {
  return Math.floor(at / size) + CROWD_GRID.offset;
}

function keyOf(size: number, pos: Vec2): number {
  return cellOf(size, pos.x) * CROWD_GRID.span + cellOf(size, pos.z);
}

function place(grid: CrowdGrid, index: number, key: number): void {
  const cell: number[] | undefined = grid.cells.get(key);
  if (cell === undefined) grid.cells.set(key, [index]);
  else cell.push(index);
}

export function crowdGrid(positions: readonly Vec2[], reach: number): CrowdGrid {
  const size: number = reach * CROWD_GRID.slack;
  const grid: CrowdGrid = { size, cells: new Map<number, number[]>(), keys: [] };
  positions.forEach((pos: Vec2, index: number): void => {
    const key: number = keyOf(size, pos);
    grid.keys.push(key);
    place(grid, index, key);
  });
  return grid;
}

export function moveInGrid(grid: CrowdGrid, index: number, pos: Vec2): boolean {
  const was: number | undefined = grid.keys[index];
  const key: number = keyOf(grid.size, pos);
  if (was === undefined || was === key) return false;
  const cell: number[] | undefined = grid.cells.get(was);
  if (cell !== undefined) {
    const at: number = cell.indexOf(index);
    if (at >= 0) cell.splice(at, 1);
  }
  grid.keys[index] = key;
  place(grid, index, key);
  return true;
}

export function neighboursAfter(grid: CrowdGrid, pos: Vec2, after: number): number[] {
  const cx: number = cellOf(grid.size, pos.x);
  const cz: number = cellOf(grid.size, pos.z);
  const found: number[] = [];
  for (let dx: number = -1; dx <= 1; dx += 1) {
    for (let dz: number = -1; dz <= 1; dz += 1) {
      const cell: number[] | undefined = grid.cells.get((cx + dx) * CROWD_GRID.span + cz + dz);
      if (cell === undefined) continue;
      for (const index of cell) if (index > after) found.push(index);
    }
  }
  return found.toSorted((a: number, b: number): number => a - b);
}
