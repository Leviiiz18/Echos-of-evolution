import { SeededRandom } from '../engine/Random';
import type {
  GrassProp,
  PlantEntity,
  RockProp,
  TreeObstacle,
} from '../types/organism';
import type { SimConfig } from '../types/simulation';
import type { TerrainGenerator } from './TerrainGenerator';

/**
 * Manages static environment props (trees, rocks, grass) and
 * regenerating edible plant organisms.
 */
export class EnvironmentSystem {
  readonly trees: TreeObstacle[] = [];
  readonly rocks: RockProp[] = [];
  readonly grass: GrassProp[] = [];
  readonly plants: PlantEntity[] = [];

  private nextId = 1;

  populate(
    terrain: TerrainGenerator,
    config: SimConfig,
    rng: SeededRandom
  ): void {
    this.trees.length = 0;
    this.rocks.length = 0;
    this.grass.length = 0;
    this.plants.length = 0;
    this.nextId = 1;

    const maxR = terrain.walkableRadius;

    // 1. Place trees on gentle slopes away from center spawn cluster
    let attempts = 0;
    while (this.trees.length < config.treeCount && attempts < config.treeCount * 10) {
      attempts++;
      const pos = this.randomPointInDisk(rng, maxR * 0.95);
      const y = terrain.getHeightAt(pos.x, pos.z);
      const slope = terrain.getSlopeAt(pos.x, pos.z);
      if (y < 0.65 || slope > 0.36) continue;
      if (this.tooCloseToTrees(pos.x, pos.z, 5.5)) continue;

      const scale = rng.range(0.85, 1.45);
      this.trees.push({
        id: this.nextId++,
        x: pos.x,
        y,
        z: pos.z,
        radius: 1.05 * scale,
        scale,
        rotationY: rng.range(0, Math.PI * 2),
      });
    }

    // 2. Place decorative rocks (higher slopes allowed)
    attempts = 0;
    while (this.rocks.length < config.rockCount && attempts < config.rockCount * 6) {
      attempts++;
      const pos = this.randomPointInDisk(rng, maxR * 0.96);
      const y = terrain.getHeightAt(pos.x, pos.z);
      if (y < 0.2) continue;

      this.rocks.push({
        x: pos.x,
        y,
        z: pos.z,
        scaleX: rng.range(0.6, 1.8),
        scaleY: rng.range(0.4, 1.2),
        scaleZ: rng.range(0.6, 1.8),
        rotationY: rng.range(0, Math.PI * 2),
      });
    }

    // 3. Place instanced grass tufts on fertile meadow slopes
    attempts = 0;
    while (this.grass.length < config.grassCount && attempts < config.grassCount * 4) {
      attempts++;
      const pos = this.randomPointInDisk(rng, maxR * 0.96);
      const y = terrain.getHeightAt(pos.x, pos.z);
      const slope = terrain.getSlopeAt(pos.x, pos.z);
      if (y < 0.45 || slope > 0.4) continue;

      this.grass.push({
        x: pos.x,
        y,
        z: pos.z,
        scale: rng.range(0.75, 1.35),
        rotationY: rng.range(0, Math.PI * 2),
        tint: rng.range(0.82, 1.15),
      });
    }

    // 4. Spawn edible plant organisms
    attempts = 0;
    while (
      this.plants.length < config.initialPlants &&
      attempts < config.initialPlants * 8
    ) {
      attempts++;
      const pos = this.randomPointInDisk(rng, maxR * 0.92);
      const y = terrain.getHeightAt(pos.x, pos.z);
      const slope = terrain.getSlopeAt(pos.x, pos.z);
      if (y < 0.55 || slope > 0.35) continue;
      if (this.tooCloseToTrees(pos.x, pos.z, 2.2)) continue;

      this.plants.push({
        id: this.nextId++,
        type: 'plant',
        x: pos.x,
        y,
        z: pos.z,
        energyValue: 48,
        available: true,
        regrowTimer: 0,
        regrowDuration: config.plantRegrowDelay,
        scale: rng.range(0.85, 1.25),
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

  private randomPointInDisk(
    rng: SeededRandom,
    radius: number
  ): { x: number; z: number } {
    const angle = rng.range(0, Math.PI * 2);
    const r = Math.sqrt(rng.next()) * radius;
    return {
      x: Math.cos(angle) * r,
      z: Math.sin(angle) * r,
    };
  }

  private tooCloseToTrees(x: number, z: number, minDist: number): boolean {
    const minDistSq = minDist * minDist;
    for (let i = 0; i < this.trees.length; i++) {
      const t = this.trees[i];
      const dx = t.x - x;
      const dz = t.z - z;
      if (dx * dx + dz * dz < minDistSq) return true;
    }
    return false;
  }
}
