import type { SpatialItem } from '../types/organism';

/**
 * Uniform 2D spatial hash grid over the X/Z plane.
 * Pre-allocates cell buckets so per-tick rebuilds avoid GC pressure.
 */
export class SpatialGrid<T extends SpatialItem> {
  private readonly halfSize: number;
  private readonly cellSize: number;
  private readonly gridDim: number;
  private readonly cells: T[][];

  constructor(worldHalfSize: number, cellSize: number) {
    this.halfSize = worldHalfSize;
    this.cellSize = cellSize;
    this.gridDim = Math.max(1, Math.ceil((worldHalfSize * 2) / cellSize));
    const totalCells = this.gridDim * this.gridDim;
    this.cells = new Array<T[]>(totalCells);
    for (let i = 0; i < totalCells; i++) {
      this.cells[i] = [];
    }
  }

  clear(): void {
    for (let i = 0; i < this.cells.length; i++) {
      this.cells[i].length = 0;
    }
  }

  insert(item: T): void {
    const cx = this.toCellCoord(item.x);
    const cz = this.toCellCoord(item.z);
    this.cells[cz * this.gridDim + cx].push(item);
  }

  /**
   * Finds the nearest item within `radius` matching an optional predicate,
   * without allocating temporary arrays.
   */
  findNearest(
    x: number,
    z: number,
    radius: number,
    predicate?: (item: T) => boolean
  ): { item: T; distanceSq: number } | null {
    const radiusSq = radius * radius;
    const minCx = this.toCellCoord(x - radius);
    const maxCx = this.toCellCoord(x + radius);
    const minCz = this.toCellCoord(z - radius);
    const maxCz = this.toCellCoord(z + radius);

    let bestItem: T | null = null;
    let bestDistSq = radiusSq;

    for (let cz = minCz; cz <= maxCz; cz++) {
      const rowOffset = cz * this.gridDim;
      for (let cx = minCx; cx <= maxCx; cx++) {
        const bucket = this.cells[rowOffset + cx];
        for (let i = 0; i < bucket.length; i++) {
          const candidate = bucket[i];
          if (predicate && !predicate(candidate)) continue;
          const dx = candidate.x - x;
          const dz = candidate.z - z;
          const distSq = dx * dx + dz * dz;
          if (distSq < bestDistSq) {
            bestDistSq = distSq;
            bestItem = candidate;
          }
        }
      }
    }

    if (!bestItem) return null;
    return { item: bestItem, distanceSq: bestDistSq };
  }

  /**
   * Appends all items within `radius` into `out` (cleared before populating).
   */
  queryRadius(
    x: number,
    z: number,
    radius: number,
    out: T[],
    predicate?: (item: T) => boolean
  ): T[] {
    out.length = 0;
    const radiusSq = radius * radius;
    const minCx = this.toCellCoord(x - radius);
    const maxCx = this.toCellCoord(x + radius);
    const minCz = this.toCellCoord(z - radius);
    const maxCz = this.toCellCoord(z + radius);

    for (let cz = minCz; cz <= maxCz; cz++) {
      const rowOffset = cz * this.gridDim;
      for (let cx = minCx; cx <= maxCx; cx++) {
        const bucket = this.cells[rowOffset + cx];
        for (let i = 0; i < bucket.length; i++) {
          const candidate = bucket[i];
          if (predicate && !predicate(candidate)) continue;
          const dx = candidate.x - x;
          const dz = candidate.z - z;
          if (dx * dx + dz * dz <= radiusSq) {
            out.push(candidate);
          }
        }
      }
    }

    return out;
  }

  private toCellCoord(coord: number): number {
    const raw = Math.floor((coord + this.halfSize) / this.cellSize);
    if (raw < 0) return 0;
    if (raw >= this.gridDim) return this.gridDim - 1;
    return raw;
  }
}
