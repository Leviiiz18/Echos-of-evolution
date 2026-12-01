import { SeededRandom } from '../engine/Random';
import type {
  GrassProp,
  PlantEntity,
  RockProp,
  TreeObstacle,
} from '../types/organism';
import type { SimConfig } from '../types/simulation';
import type { TerrainGenerator } from './TerrainGenerator';

export interface ChunkProps {
  key: string;
  cx: number;
  cz: number;
  trees: TreeObstacle[];
  rocks: RockProp[];
  grass: GrassProp[];
}

export const MAX_PLANTS_CAPACITY = 800;
const MAX_CACHED_CHUNKS = 180;

function hashChunkSeed(worldSeed: number, cx: number, cz: number): number {
  let h = (worldSeed ^ Math.imul(cx, 374761393) ^ Math.imul(cz, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0 || 1;
}

/**
 * Generates deterministic static scenery props per terrain chunk across an
 * endless world and manages regenerating edible plant organisms.
 */
export class EnvironmentSystem {
  readonly ecosystemTrees: TreeObstacle[] = [];
  readonly plants: PlantEntity[] = [];

  private readonly chunkCache = new Map<string, ChunkProps>();
  private nextPlantId = 1;

  clearCache(): void {
    this.chunkCache.clear();
  }

  /**
   * Returns deterministic trees, rocks, and grass for chunk (cx, cz),
   * caching recently visited chunks in an LRU map.
   */
  getChunkProps(
    terrain: TerrainGenerator,
    config: SimConfig,
    cx: number,
    cz: number
  ): ChunkProps {
    const key = `${cx},${cz}`;
    const cached = this.chunkCache.get(key);
    if (cached) {
      // Refresh LRU position
      this.chunkCache.delete(key);
      this.chunkCache.set(key, cached);
      return cached;
    }

    const chunkSeed = hashChunkSeed(terrain.seed, cx, cz);
    const rng = new SeededRandom(chunkSeed);
    const baseX = cx * config.chunkSize;
    const baseZ = cz * config.chunkSize;

    const trees: TreeObstacle[] = [];
    const rocks: RockProp[] = [];
    const grass: GrassProp[] = [];

    let treeAttempts = 0;
    let treeLocalId = 1;
    while (
      trees.length < config.treesPerChunk &&
      treeAttempts < config.treesPerChunk * 6
    ) {
      treeAttempts++;
      const x = baseX + rng.range(2, config.chunkSize - 2);
      const z = baseZ + rng.range(2, config.chunkSize - 2);
      const slope = terrain.getSlopeAt(x, z);
      if (slope > 0.36) continue;
      if (this.tooCloseToList(trees, x, z, 6.0)) continue;

      const y = terrain.getHeightAt(x, z);
      const scale = rng.range(0.85, 1.55);
      trees.push({
        id: (cx & 0xfff) * 100000 + (cz & 0xfff) * 100 + treeLocalId++,
        x,
        y,
        z,
        radius: 1.05 * scale,
        scale,
        rotationY: rng.range(0, Math.PI * 2),
      });
    }

    let rockAttempts = 0;
    while (
      rocks.length < config.rocksPerChunk &&
      rockAttempts < config.rocksPerChunk * 4
    ) {
      rockAttempts++;
      const x = baseX + rng.range(1, config.chunkSize - 1);
      const z = baseZ + rng.range(1, config.chunkSize - 1);
      const y = terrain.getHeightAt(x, z);
      rocks.push({
        x,
        y,
        z,
        scaleX: rng.range(0.6, 1.9),
        scaleY: rng.range(0.4, 1.3),
        scaleZ: rng.range(0.6, 1.9),
        rotationY: rng.range(0, Math.PI * 2),
      });
    }

    let grassAttempts = 0;
    while (
      grass.length < config.grassPerChunk &&
      grassAttempts < config.grassPerChunk * 3
    ) {
      grassAttempts++;
      const x = baseX + rng.range(0.5, config.chunkSize - 0.5);
      const z = baseZ + rng.range(0.5, config.chunkSize - 0.5);
      const slope = terrain.getSlopeAt(x, z);
      if (slope > 0.42) continue;
      const y = terrain.getHeightAt(x, z);
      grass.push({
        x,
        y,
        z,
        scale: rng.range(0.75, 1.45),
        rotationY: rng.range(0, Math.PI * 2),
        tint: rng.range(0.8, 1.18),
      });
    }

    const entry: ChunkProps = { key, cx, cz, trees, rocks, grass };
    this.chunkCache.set(key, entry);

    if (this.chunkCache.size > MAX_CACHED_CHUNKS) {
      const oldestKey = this.chunkCache.keys().next().value;
      if (oldestKey !== undefined) {
        this.chunkCache.delete(oldestKey);
      }
    }

    return entry;
  }

  /**
   * Populates trees across the active ecosystem territory for collision avoidance
   * and spawns edible plant organisms across the open world.
   */
  populateEcosystem(
    terrain: TerrainGenerator,
    config: SimConfig,
    rng: SeededRandom
  ): void {
    this.clearCache();
    this.ecosystemTrees.length = 0;
    this.plants.length = 0;
    this.nextPlantId = 1;

    const ecoRadius = terrain.ecosystemRadius;
    const chunkSpan = Math.ceil((ecoRadius + 20) / config.chunkSize);

    for (let cz = -chunkSpan; cz <= chunkSpan; cz++) {
      for (let cx = -chunkSpan; cx <= chunkSpan; cx++) {
        const chunk = this.getChunkProps(terrain, config, cx, cz);
        for (let i = 0; i < chunk.trees.length; i++) {
          this.ecosystemTrees.push(chunk.trees[i]);
        }
      }
    }

    let attempts = 0;
    while (
      this.plants.length < config.initialPlants &&
      attempts < config.initialPlants * 8
    ) {
      attempts++;
      const angle = rng.range(0, Math.PI * 2);
      const r = Math.sqrt(rng.next()) * ecoRadius * 0.94;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      const slope = terrain.getSlopeAt(x, z);
      if (slope > 0.36) continue;
      if (this.tooCloseToList(this.ecosystemTrees, x, z, 2.2)) continue;

      const y = terrain.getHeightAt(x, z);
      this.plants.push({
        id: this.nextPlantId++,
        type: 'plant',
        x,
        y,
        z,
        energyValue: 48,
        available: true,
        regrowTimer: 0,
        regrowDuration: config.plantRegrowDelay,
        scale: rng.range(0.85, 1.28),
        rotationY: rng.range(0, Math.PI * 2),
      });
    }
  }

  update(dt: number): number {
    let availableCount = 0;
    for (let i = 0; i < this.plants.length; i++) {
      const plant = this.plants[i];
      if (!plant.available) {
        plant.regrowTimer -= dt;
        if (plant.regrowTimer <= 0) {
          plant.available = true;
          plant.regrowTimer = 0;
        }
      }
      if (plant.available) availableCount++;
    }
    return availableCount;
  }

  /**
   * Dynamically plants a new edible bush at (x, z) if under capacity.
   */
  addPlantAt(
    x: number,
    z: number,
    terrain: TerrainGenerator,
    regrowDuration: number,
    rng: SeededRandom
  ): PlantEntity | null {
    if (this.plants.length >= MAX_PLANTS_CAPACITY) return null;
    const plant: PlantEntity = {
      id: this.nextPlantId++,
      type: 'plant',
      x,
      y: terrain.getHeightAt(x, z),
      z,
      energyValue: 48,
      available: true,
      regrowTimer: 0,
      regrowDuration,
      scale: rng.range(0.9, 1.3),
      rotationY: rng.range(0, Math.PI * 2),
    };
    this.plants.push(plant);
    return plant;
  }

  private tooCloseToList(
    list: { x: number; z: number }[],
    x: number,
    z: number,
    minDist: number
  ): boolean {
    const minDistSq = minDist * minDist;
    for (let i = 0; i < list.length; i++) {
      const dx = list[i].x - x;
      const dz = list[i].z - z;
      if (dx * dx + dz * dz < minDistSq) return true;
    }
    return false;
  }
}
