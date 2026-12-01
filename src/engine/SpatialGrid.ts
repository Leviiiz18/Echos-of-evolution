import type { SpatialItem } from '../types/organism';

const KEY_OFFSET = 32768;

/**
 * Unbounded 2D spatial hash grid over the X/Z plane.
 * Uses packed integer cell keys and reuses bucket arrays to avoid GC churn
 * while supporting arbitrary open-world coordinates.
 */
export class SpatialGrid<T extends SpatialItem> {
  private readonly cellSize: number;
  private readonly buckets = new Map<number, T[]>();
  private readonly activeBuckets: T[][] = [];
  private readonly bucketPool: T[][] = [];

  constructor(cellSize: number) {
    this.cellSize = cellSize;
  }

  clear(): void {
    for (let i = 0; i < this.activeBuckets.length; i++) {
      const bucket = this.activeBuckets[i];
      bucket.length = 0;
      this.bucketPool.push(bucket);
    }
    this.activeBuckets.length = 0;
    this.buckets.clear();
  }

  insert(item: T): void {
    const cx = Math.floor(item.x / this.cellSize);
    const cz = Math.floor(item.z / this.cellSize);
    const key = this.packKey(cx, cz);

    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = this.bucketPool.pop() ?? [];
      this.buckets.set(key, bucket);
      this.activeBuckets.push(bucket);
    }
    bucket.push(item);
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
    const minCx = Math.floor((x - radius) / this.cellSize);
    const maxCx = Math.floor((x + radius) / this.cellSize);
    const minCz = Math.floor((z - radius) / this.cellSize);
    const maxCz = Math.floor((z + radius) / this.cellSize);

    let bestItem: T | null = null;
    let bestDistSq = radiusSq;

    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const bucket = this.buckets.get(this.packKey(cx, cz));
        if (!bucket) continue;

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
    const minCx = Math.floor((x - radius) / this.cellSize);
    const maxCx = Math.floor((x + radius) / this.cellSize);
    const minCz = Math.floor((z - radius) / this.cellSize);
    const maxCz = Math.floor((z + radius) / this.cellSize);

    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const bucket = this.buckets.get(this.packKey(cx, cz));
        if (!bucket) continue;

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

  private packKey(cx: number, cz: number): number {
    return (cx + KEY_OFFSET) * 65536 + (cz + KEY_OFFSET);
  }
}
