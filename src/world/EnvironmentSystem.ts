import { SeededRandom } from '../engine/Random';
import type {
  GrassProp,
  LilyPadProp,
  PlantEntity,
  RockProp,
  SleepSite,
  SpatialItem,
  TreeObstacle,
} from '../types/organism';
import type { SimConfig } from '../types/simulation';
import { BIOME_DEFINITIONS } from './BiomeSystem';
import { WATER_LEVEL, type TerrainGenerator } from './TerrainGenerator';

export interface ChunkProps {
  key: string;
  cx: number;
  cz: number;
  trees: TreeObstacle[];
  rocks: RockProp[];
  grass: GrassProp[];
  tallGrassPoints: { x: number; z: number }[];
  lilyPads: LilyPadProp[];
}

export const MAX_PLANTS_CAPACITY = 800;
export const MAX_SLEEP_SITES = 60;
const MAX_CACHED_CHUNKS = 180;

function hashChunkSeed(worldSeed: number, cx: number, cz: number): number {
  let h = (worldSeed ^ Math.imul(cx, 374761393) ^ Math.imul(cz, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0 || 1;
}

/**
 * Generates deterministic biome-aware static scenery props per terrain chunk
 * across an endless world and manages regenerating edible plant organisms.
 */
export class EnvironmentSystem {
  readonly ecosystemTrees: TreeObstacle[] = [];
  readonly plants: PlantEntity[] = [];
  readonly sleepSites: SleepSite[] = [];
  readonly waterSpots: SpatialItem[] = [];

  private readonly chunkCache = new Map<string, ChunkProps>();
  private nextPlantId = 1;
  private nextSleepSiteId = 1;

  clearCache(): void {
    this.chunkCache.clear();
  }

  /**
   * Returns deterministic trees, rocks, and grass for chunk (cx, cz),
   * adapting density and biome identity per sample coordinate.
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
    const tallGrassPoints: { x: number; z: number }[] = [];
    const lilyPads: LilyPadProp[] = [];

    // 1. Vast Dense Forests, Weeping Willows near waterbanks, & Savanna/Desert Flora
    const seedPhaseForest = (terrain.seed % 997) * 0.017;
    let treeLocalId = 1;
    for (let slot = 0; slot < config.treesPerChunk; slot++) {
      let placed = false;
      for (let retry = 0; retry < 3 && !placed; retry++) {
        const x = baseX + rng.range(1.5, config.chunkSize - 1.5);
        const z = baseZ + rng.range(1.5, config.chunkSize - 1.5);
        const slope = terrain.getSlopeAt(x, z);
        if (slope > 0.44) continue;

        const y = terrain.getHeightAt(x, z);
        if (y < WATER_LEVEL + 0.22) continue;
        const biome = terrain.getBiomeAt(x, z, y);
        const def = BIOME_DEFINITIONS[biome];

        // Broad forest clearing wave (vast continuous forests with natural glades)
        const gladeWave =
          Math.sin(x * 0.017 + z * 0.013 + seedPhaseForest) *
            Math.cos(z * 0.016 - x * 0.012 - seedPhaseForest) +
          Math.sin((x - z) * 0.011 + seedPhaseForest) * 0.35;
        const isVastForestBiome =
          biome === 'temperate_forest' ||
          biome === 'rainforest' ||
          biome === 'taiga';
        const groveMult =
          isVastForestBiome
            ? gladeWave > -0.42
              ? 1.9
              : 0.45
            : gladeWave > 0.25
              ? 1.35
              : 0.45;
        const acceptProb = Math.min(1, (def.treeDensity / 1.35) * groveMult);
        // Consume this slot whether accepted or rejected so desert/tundra stay open
        if (rng.next() > acceptProb) break;
        const minTreeSep = isVastForestBiome ? 2.05 : 4.6;
        if (this.tooCloseToList(trees, x, z, minTreeSep)) continue;

        const isNearWater = y < WATER_LEVEL + 2.3;
        const isWillow =
          isNearWater &&
          biome !== 'desert' &&
          biome !== 'alpine' &&
          biome !== 'tundra' &&
          rng.next() < 0.42;

        const scaleBase = isWillow
          ? rng.range(1.05, 1.48)
          : biome === 'tundra' || biome === 'alpine'
            ? rng.range(0.65, 1.05)
            : isVastForestBiome
              ? rng.range(1.02, 1.82)
              : biome === 'desert'
                ? rng.range(0.8, 1.35)
                : rng.range(0.88, 1.55);

        const radius =
          biome === 'desert' ? 0.65 * scaleBase : 0.88 * scaleBase;

        trees.push({
          id: (cx & 0xfff) * 100000 + (cz & 0xfff) * 100 + treeLocalId++,
          x,
          y,
          z,
          radius,
          scale: scaleBase,
          rotationY: rng.range(0, Math.PI * 2),
          biome,
          colorVariation: rng.range(0.84, 1.16),
          isWillow,
        });
        placed = true;
      }
    }

    // 2. Rocks (fixed candidate budget)
    for (let slot = 0; slot < config.rocksPerChunk; slot++) {
      const x = baseX + rng.range(1, config.chunkSize - 1);
      const z = baseZ + rng.range(1, config.chunkSize - 1);
      const y = terrain.getHeightAt(x, z);
      const biome = terrain.getBiomeAt(x, z, y);
      const def = BIOME_DEFINITIONS[biome];
      const acceptProb = Math.min(1, def.rockDensity / 1.8);
      if (rng.next() > acceptProb) continue;

      rocks.push({
        x,
        y,
        z,
        scaleX: biome === 'desert' ? rng.range(1.1, 2.5) : rng.range(0.6, 1.9),
        scaleY: biome === 'desert' ? rng.range(0.9, 2.2) : rng.range(0.4, 1.3),
        scaleZ: biome === 'desert' ? rng.range(1.0, 2.4) : rng.range(0.6, 1.9),
        rotationY: rng.range(0, Math.PI * 2),
        biome,
        tint: rng.range(0.86, 1.14),
      });
    }

    // 3. Short & Tall grass tufts (tall grass forms natural ambush thickets)
    const seedPhase = (terrain.seed % 997) * 0.017;
    for (let slot = 0; slot < config.grassPerChunk; slot++) {
      const x = baseX + rng.range(0.5, config.chunkSize - 0.5);
      const z = baseZ + rng.range(0.5, config.chunkSize - 0.5);
      const slope = terrain.getSlopeAt(x, z);
      if (slope > 0.42) continue;

      const y = terrain.getHeightAt(x, z);
      if (y < WATER_LEVEL + 0.18) continue;
      const biome = terrain.getBiomeAt(x, z, y);
      const def = BIOME_DEFINITIONS[biome];
      const acceptProb = Math.min(1, def.grassDensity / 1.45);
      if (rng.next() > acceptProb) continue;

      // Coherent tall-grass thicket field so tall & short grass patches sit much closer together
      const thicketWave =
        Math.sin(x * 0.088 + z * 0.052 + seedPhase) *
          Math.cos(z * 0.082 - x * 0.048 - seedPhase) +
        Math.sin((x - z) * 0.045 + seedPhase) * 0.45;
      const tallAllowed =
        biome !== 'desert' && biome !== 'tundra' && biome !== 'alpine';
      const tallBias =
        biome === 'savanna' || biome === 'rainforest'
          ? 0.08
          : biome === 'temperate_meadow' || biome === 'temperate_forest'
            ? 0.14
            : 0.28;
      const isTall = tallAllowed && thicketWave > tallBias && rng.next() < 0.78;
      const inPatch = isTall || thicketWave > -0.34;
      if (!inPatch && rng.next() > 0.35) continue;

      if (isTall) {
        tallGrassPoints.push({ x, z });
      }

      grass.push({
        x,
        y,
        z,
        scale: isTall ? rng.range(1.15, 1.65) : rng.range(0.65, 1.12),
        rotationY: rng.range(0, Math.PI * 2),
        tint: rng.range(0.8, 1.2),
        biome,
        isTall,
      });
    }

    // 4. Floating Lily Pads in quiet forest rivers & sheltered lake coves
    for (let slot = 0; slot < 65 && lilyPads.length < 24; slot++) {
      const x = baseX + rng.range(1, config.chunkSize - 1);
      const z = baseZ + rng.range(1, config.chunkSize - 1);
      const y = terrain.getHeightAt(x, z);
      if (y > WATER_LEVEL - 0.12 || y < WATER_LEVEL - 2.9) continue;
      const biome = terrain.getBiomeAt(x, z, y);
      if (biome === 'tundra' || biome === 'alpine' || biome === 'desert') continue;
      const river = terrain.getRiverFactor(x, z);
      const isForest =
        biome === 'temperate_forest' ||
        biome === 'rainforest' ||
        biome === 'taiga';
      if (!isForest && river < 0.08 && rng.next() > 0.45) continue;
      if (this.tooCloseToList(lilyPads, x, z, 0.9)) continue;
      lilyPads.push({
        x,
        z,
        scale: rng.range(0.82, 1.4),
        rotationY: rng.range(0, Math.PI * 2),
        hasFlower: rng.next() < 0.36,
      });
    }

    const entry: ChunkProps = {
      key,
      cx,
      cz,
      trees,
      rocks,
      grass,
      tallGrassPoints,
      lilyPads,
    };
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
    this.sleepSites.length = 0;
    this.waterSpots.length = 0;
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
      attempts < config.initialPlants * 10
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
      if (y < WATER_LEVEL + 0.22) continue;
      const biome = terrain.getBiomeAt(x, z, y);
      const def = BIOME_DEFINITIONS[biome];
      const fertilityAccept = Math.max(0.22, Math.min(1, def.plantDensity / 1.35));
      if (rng.next() > fertilityAccept) continue;

      this.plants.push({
        id: this.nextPlantId++,
        type: 'plant',
        x,
        y,
        z,
        energyValue: 48,
        available: true,
        regrowTimer: 0,
        regrowDuration: config.plantRegrowDelay / def.plantRegrowRate,
        scale: rng.range(0.85, 1.28),
        rotationY: rng.range(0, Math.PI * 2),
        biome,
      });
    }

    // Sample shallow riverbank & lake-edge drinking points via systematic shore sweep
    let waterId = 1;
    const scanStep = 8;
    for (
      let x = -ecoRadius * 0.92;
      x <= ecoRadius * 0.92 && this.waterSpots.length < 90;
      x += scanStep
    ) {
      for (
        let z = -ecoRadius * 0.92;
        z <= ecoRadius * 0.92 && this.waterSpots.length < 90;
        z += scanStep
      ) {
        if (x * x + z * z > (ecoRadius * 0.94) ** 2) continue;
        const y0 = terrain.getHeightAt(x, z);
        if (y0 >= WATER_LEVEL - 0.25 && y0 <= WATER_LEVEL + 0.65) {
          if (!this.tooCloseToList(this.waterSpots, x, z, 12)) {
            this.waterSpots.push({ id: waterId++, x, z });
          }
          continue;
        }
        const yX = terrain.getHeightAt(x + scanStep, z);
        if ((y0 < WATER_LEVEL && yX >= WATER_LEVEL) || (y0 >= WATER_LEVEL && yX < WATER_LEVEL)) {
          const t = (WATER_LEVEL + 0.12 - y0) / (yX - y0 || 1);
          const sx = x + Math.max(0, Math.min(1, t)) * scanStep;
          const sy = terrain.getHeightAt(sx, z);
          if (
            sy >= WATER_LEVEL - 0.35 &&
            sy <= WATER_LEVEL + 0.7 &&
            !this.tooCloseToList(this.waterSpots, sx, z, 12)
          ) {
            this.waterSpots.push({ id: waterId++, x: sx, z });
          }
        }
        const yZ = terrain.getHeightAt(x, z + scanStep);
        if ((y0 < WATER_LEVEL && yZ >= WATER_LEVEL) || (y0 >= WATER_LEVEL && yZ < WATER_LEVEL)) {
          const t = (WATER_LEVEL + 0.12 - y0) / (yZ - y0 || 1);
          const sz = z + Math.max(0, Math.min(1, t)) * scanStep;
          const sy = terrain.getHeightAt(x, sz);
          if (
            sy >= WATER_LEVEL - 0.35 &&
            sy <= WATER_LEVEL + 0.7 &&
            !this.tooCloseToList(this.waterSpots, x, sz, 12)
          ) {
            this.waterSpots.push({ id: waterId++, x, z: sz });
          }
        }
      }
    }

    // Populate natural sleep habitats: willow groves, forest hollows, lakeshores, rock dens, & mountain caves
    let sleepAttempts = 0;
    this.nextSleepSiteId = 1;
    while (this.sleepSites.length < 28 && sleepAttempts < 520) {
      sleepAttempts++;
      let x: number;
      let z: number;
      // Bias ~1/3 of initial sleep habitats beneath willow / riverside shores or forest stands
      if (sleepAttempts % 3 === 0 && this.waterSpots.length > 0) {
        const ws = this.waterSpots[sleepAttempts % this.waterSpots.length];
        const a = rng.range(0, Math.PI * 2);
        const d = rng.range(3.5, 9.0);
        x = ws.x + Math.cos(a) * d;
        z = ws.z + Math.sin(a) * d;
      } else {
        const angle = rng.range(0, Math.PI * 2);
        const r = Math.sqrt(rng.next()) * ecoRadius * 0.9;
        x = Math.cos(angle) * r;
        z = Math.sin(angle) * r;
      }

      const slope = terrain.getSlopeAt(x, z);
      if (slope > 0.36) continue;
      const y = terrain.getHeightAt(x, z);
      if (y < WATER_LEVEL + 0.35) continue;
      if (this.tooCloseToList(this.ecosystemTrees, x, z, 2.2)) continue;
      if (this.tooCloseToList(this.sleepSites, x, z, 24)) continue;

      const biome = terrain.getBiomeAt(x, z, y);
      const kind: 'grove' | 'den' | 'cave' =
        slope > 0.21 || (biome === 'alpine' && slope > 0.14)
          ? 'cave'
          : slope > 0.12 ||
              biome === 'taiga' ||
              biome === 'tundra' ||
              biome === 'desert'
            ? 'den'
            : 'grove';

      this.sleepSites.push({
        id: this.nextSleepSiteId++,
        x,
        y,
        z,
        radius: 4.5,
        biome,
        kind,
      });
    }
  }

  /**
   * Returns true if world (x, z) is nestled inside a tall-grass patch where
   * hunters can crouch and camouflage.
   */
  isInTallGrass(
    terrain: TerrainGenerator,
    config: SimConfig,
    x: number,
    z: number
  ): boolean {
    const cx = Math.floor(x / config.chunkSize);
    const cz = Math.floor(z / config.chunkSize);
    const props = this.getChunkProps(terrain, config, cx, cz);
    const pts = props.tallGrassPoints;
    const hideRadiusSq = 3.0 * 3.0;
    for (let i = 0; i < pts.length; i++) {
      const dx = pts[i].x - x;
      const dz = pts[i].z - z;
      if (dx * dx + dz * dz <= hideRadiusSq) {
        return true;
      }
    }
    return false;
  }

  update(dt: number, weatherRegrowMultiplier = 1): number {
    let availableCount = 0;
    const stepDt = dt * weatherRegrowMultiplier;
    for (let i = 0; i < this.plants.length; i++) {
      const plant = this.plants[i];
      if (!plant.available) {
        plant.regrowTimer -= stepDt;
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
    const y = terrain.getHeightAt(x, z);
    const biome = terrain.getBiomeAt(x, z, y);
    const def = BIOME_DEFINITIONS[biome];
    const plant: PlantEntity = {
      id: this.nextPlantId++,
      type: 'plant',
      x,
      y,
      z,
      energyValue: 48,
      available: true,
      regrowTimer: 0,
      regrowDuration: regrowDuration / def.plantRegrowRate,
      scale: rng.range(0.9, 1.3),
      rotationY: rng.range(0, Math.PI * 2),
      biome,
    };
    this.plants.push(plant);
    return plant;
  }

  /**
   * Creates a new sleeping den or sheltered grove at (x, z) when animals sleep
   * away from existing dens or the player digs a den. Returns null if underwater,
   * too close to an existing site, or at capacity.
   */
  addSleepSiteAt(
    x: number,
    z: number,
    terrain: TerrainGenerator,
    kind: 'grove' | 'den' | 'cave' = 'den',
    minSpacing = 28
  ): SleepSite | null {
    if (this.sleepSites.length >= MAX_SLEEP_SITES) return null;
    const y = terrain.getHeightAt(x, z);
    if (y < WATER_LEVEL + 0.45) return null;
    if (this.tooCloseToList(this.sleepSites, x, z, minSpacing)) return null;

    const biome = terrain.getBiomeAt(x, z, y);
    const site: SleepSite = {
      id: this.nextSleepSiteId++,
      x,
      y,
      z,
      radius: 4.6,
      biome,
      kind,
    };
    this.sleepSites.push(site);
    return site;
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
