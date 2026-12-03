import { OrganismFactory } from '../entities/OrganismFactory';
import { SPECIES_PROFILES } from '../entities/SpeciesCatalog';
import { EvolutionTracker } from '../genetics/EvolutionTracker';
import { InteractionSystem } from '../systems/InteractionSystem';
import { MetabolismSystem } from '../systems/MetabolismSystem';
import { MovementSystem } from '../systems/MovementSystem';
import { ReproductionSystem } from '../systems/ReproductionSystem';
import type {
  BloodDroplet,
  CarcassEntity,
  CreatureEntity,
  PlantEntity,
  SleepSite,
  SpatialItem,
  TreeObstacle,
} from '../types/organism';
import type {
  BirthNotice,
  GeneticsSummary,
  HoveredAnimalInfo,
  KeeperTool,
  NearbyAnimalInfo,
  PingBeacon,
  PlayerInput,
  PossessedSnapshot,
  SimConfig,
  SimSpeed,
  SimStats,
  SimStatus,
} from '../types/simulation';
import type { WeatherType } from '../types/world';
import { DayNightCycle } from '../world/DayNightCycle';
import { EnvironmentSystem } from '../world/EnvironmentSystem';
import { TerrainGenerator, WATER_LEVEL } from '../world/TerrainGenerator';
import { WeatherSystem } from '../world/WeatherSystem';
import { SeededRandom } from './Random';
import { SpatialGrid } from './SpatialGrid';

export function generateRandomSeed(): number {
  return Math.floor(100000 + Math.random() * 900000);
}

export const DEFAULT_SIM_CONFIG: SimConfig = {
  seed: 0,
  chunkSize: 64,
  chunkSegments: 42,
  viewChunkRadius: 4,
  ecosystemRadius: 210,
  maxHeight: 34,
  initialPlants: 420,
  plantRegrowDelay: 10,
  initialHerbivores: 56,
  initialCarnivores: 10,
  treesPerChunk: 165,
  rocksPerChunk: 14,
  grassPerChunk: 320,
  dayDurationSeconds: 300, // 5-minute full day/night cycle at 1x speed
  enableDayNight: true,
};

export const KEEPER_TOOL_COSTS: Record<KeeperTool, number> = {
  observe: 0,
  plantFood: 12,
  spawnHerbivore: 25,
  spawnCarnivore: 40,
  ping: 8,
};

const FIXED_DT = 1 / 30;
const MAX_ACCUMULATOR = 0.25;
const MAX_BIO_ENERGY = 100;
const BIO_ENERGY_REGEN_PER_SEC = 4.0;

/**
 * Decoupled fixed-timestep simulation engine for Echoes of Evolution (Phase 1),
 * supporting IRL biomes, climate-logical weather, day/night cycles,
 * Ecosystem Keeper tools, and 3rd-person Creature Possession.
 */
export class SimulationEngine {
  readonly config: SimConfig;
  terrain!: TerrainGenerator;
  readonly environment = new EnvironmentSystem();
  readonly dayNight: DayNightCycle;
  readonly weather = new WeatherSystem();

  herbivores: CreatureEntity[] = [];
  carnivores: CreatureEntity[] = [];
  carcasses: CarcassEntity[] = [];
  bloodDroplets: BloodDroplet[] = [];
  activePing: PingBeacon | null = null;

  private rng!: SeededRandom;
  private readonly factory = new OrganismFactory();
  private readonly interactionSystem = new InteractionSystem();
  private readonly movementSystem = new MovementSystem();
  private readonly metabolismSystem = new MetabolismSystem();
  private readonly reproductionSystem = new ReproductionSystem();
  private readonly evolutionTracker = new EvolutionTracker();

  private plantGrid!: SpatialGrid<PlantEntity>;
  private herbivoreGrid!: SpatialGrid<CreatureEntity>;
  private carnivoreGrid!: SpatialGrid<CreatureEntity>;
  private treeGrid!: SpatialGrid<TreeObstacle>;
  private sleepSiteGrid!: SpatialGrid<SleepSite>;
  private waterSpotGrid!: SpatialGrid<SpatialItem>;
  private swimSpotGrid!: SpatialGrid<SpatialItem>;
  private carcassGrid!: SpatialGrid<CarcassEntity>;
  private readonly creatureById = new Map<number, CreatureEntity>();
  private nextCarcassId = 1;
  private recentBirth: BirthNotice | null = null;
  private prevCarryKey = false;
  private prevDenKey = false;
  private prevMateKey = false;

  private readonly checkTallGrass = (x: number, z: number): boolean =>
    this.environment.isInTallGrass(this.terrain, this.config, x, z);

  private readonly findCarcassById = (id: number): CarcassEntity | null => {
    for (let i = 0; i < this.carcasses.length; i++) {
      if (this.carcasses[i].id === id) return this.carcasses[i];
    }
    return null;
  };

  private readonly dropCarcassAt = (
    carcass: CarcassEntity,
    x: number,
    z: number
  ): void => {
    carcass.carrierId = null;
    carcass.x = x;
    carcass.z = z;
    carcass.y = this.terrain.getHeightAt(x, z);
  };

  private readonly findHungryFamily = (
    hunter: CreatureEntity
  ): CreatureEntity | null => {
    let best: CreatureEntity | null = null;
    let bestDistSq = 140 * 140;

    if (hunter.mateId !== null) {
      const partner = this.creatureById.get(hunter.mateId);
      if (
        partner &&
        partner.alive &&
        (partner.hunger > 14 || partner.energy < partner.maxEnergy * 0.88)
      ) {
        const dSq = (partner.x - hunter.x) ** 2 + (partner.z - hunter.z) ** 2;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          best = partner;
        }
      }
    }

    for (let i = 0; i < this.carnivores.length; i++) {
      const c = this.carnivores[i];
      if (!c.alive || c.id === hunter.id) continue;
      if (!c.parentIds || !c.parentIds.includes(hunter.id)) continue;
      if (c.hunger <= 12 && c.energy >= c.maxEnergy * 0.9) continue;
      const dSq = (c.x - hunter.x) ** 2 + (c.z - hunter.z) ** 2;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = c;
      }
    }

    return best;
  };

  private readonly ensureDenForCreature = (c: CreatureEntity): SleepSite | null => {
    if (c.locomotion === 'bird') {
      const nest = this.environment.addSleepSiteAt(
        c.x,
        c.z,
        this.terrain,
        'nest',
        20,
        Math.max(this.terrain.getHeightAt(c.x, c.z) + 4.5, c.y)
      );
      if (nest) {
        this.sleepSiteGrid.insert(nest);
        return nest;
      }
      return null;
    }
    if (c.locomotion === 'amphibious') {
      const bank = this.environment.addSleepSiteAt(
        c.x,
        c.z,
        this.terrain,
        'mudbank',
        20
      );
      if (bank) {
        this.sleepSiteGrid.insert(bank);
        return bank;
      }
      return null;
    }
    const slope = this.terrain.getSlopeAt(c.x, c.z);
    const biome = this.terrain.getBiomeAt(c.x, c.z, c.y);
    const kind: SleepSite['kind'] =
      slope > 0.2 || (biome === 'alpine' && slope > 0.14)
        ? 'cave'
        : c.type === 'herbivore'
          ? 'tree_shade'
          : biome === 'taiga' || biome === 'tundra' || biome === 'desert'
            ? 'den'
            : 'den';
    const created = this.environment.addSleepSiteAt(c.x, c.z, this.terrain, kind, 24);
    if (created) {
      this.sleepSiteGrid.insert(created);
      return created;
    }
    return null;
  };

  private status: SimStatus = 'idle';
  private speed: SimSpeed = 1;
  private accumulator = 0;
  private elapsedTime = 0;
  private tickCount = 0;
  private availablePlantCount = 0;
  private totalEatenPlants = 0;
  private totalPreyCaught = 0;
  private starvedCount = 0;
  private worldVersion = 0;

  // Active focal coordinate (camera target or possessed creature)
  private focusX = 0;
  private focusZ = 0;

  // Hybrid playable state
  private bioEnergy = MAX_BIO_ENERGY;
  private activeTool: KeeperTool = 'observe';
  private possessedId: number | null = null;
  private hoveredCreatureId: number | null = null;
  private playerScore = 0;
  private playerInput: PlayerInput = {
    forward: 0,
    turn: 0,
    sprint: false,
    dash: false,
    court: false,
    mate: false,
    makeDen: false,
    eat: false,
    carry: false,
    ascend: false,
    descend: false,
  };
  private ecosystemAliveSeconds = 0;
  private ecosystemExtinct = false;
  private nextPackId = 1;
  private totalBirths = 0;
  private totalMutations = 0;
  private maxGenerationObserved = 1;

  constructor(config: Partial<SimConfig> = {}) {
    this.config = {
      ...DEFAULT_SIM_CONFIG,
      ...config,
      seed: config.seed ?? generateRandomSeed(),
    };
    this.dayNight = new DayNightCycle(
      this.config.dayDurationSeconds,
      this.config.enableDayNight
    );
    this.initWorld(this.config.seed);
  }

  getWorldVersion(): number {
    return this.worldVersion;
  }

  getStatus(): SimStatus {
    return this.status;
  }

  getSpeed(): SimSpeed {
    return this.speed;
  }

  getActiveTool(): KeeperTool {
    return this.activeTool;
  }

  setActiveTool(tool: KeeperTool): void {
    this.activeTool = tool;
    if (tool !== 'observe' && this.possessedId !== null) {
      this.releasePossession();
    }
  }

  setPlayerInput(input: PlayerInput): void {
    this.playerInput = input;
  }

  /**
   * Updates the active focal coordinate so biome-aware weather stays
   * logically valid wherever the camera or possessed creature moves.
   */
  setFocusPosition(x: number, z: number): void {
    this.focusX = x;
    this.focusZ = z;
    const focalBiome = this.terrain.getBiomeAt(x, z);
    this.weather.ensureBiomeCompatibility(focalBiome, this.rng);
  }

  setWeather(weather: WeatherType): boolean {
    const focalBiome = this.terrain.getBiomeAt(this.focusX, this.focusZ);
    return this.weather.setWeather(weather, focalBiome);
  }

  setWeatherAuto(): void {
    this.weather.setAuto(true);
  }

  setDayDuration(seconds: number): void {
    this.config.dayDurationSeconds = seconds;
    this.dayNight.setDayDuration(seconds);
  }

  getPossessedEntity(): CreatureEntity | null {
    if (this.possessedId === null) return null;
    return this.findCreatureById(this.possessedId);
  }

  setHoveredCreature(id: number | null): void {
    this.hoveredCreatureId = id;
  }

  getHoveredCreatureId(): number | null {
    return this.hoveredCreatureId;
  }

  /**
   * Continues as a living offspring of the current/deceased creature if one
   * exists, otherwise reincarnates into a random living animal.
   */
  reincarnateLegacyOrRandom(): boolean {
    if (this.possessedId !== null) {
      const child = this.findBestLivingOffspring(this.possessedId);
      if (child) {
        return this.possessById(child.id);
      }
    }
    return this.possessRandom();
  }

  /**
   * Randomly assigns the player to an alive creature in the ecosystem
   * (random species when both exist, then random individual).
   */
  possessRandom(): boolean {
    const aliveHerbivores: CreatureEntity[] = [];
    for (let i = 0; i < this.herbivores.length; i++) {
      if (this.herbivores[i].alive) aliveHerbivores.push(this.herbivores[i]);
    }

    const aliveCarnivores: CreatureEntity[] = [];
    for (let i = 0; i < this.carnivores.length; i++) {
      if (this.carnivores[i].alive) aliveCarnivores.push(this.carnivores[i]);
    }

    let pool: CreatureEntity[] = [];
    if (aliveHerbivores.length > 0 && aliveCarnivores.length > 0) {
      pool = Math.random() < 0.5 ? aliveHerbivores : aliveCarnivores;
    } else if (aliveHerbivores.length > 0) {
      pool = aliveHerbivores;
    } else if (aliveCarnivores.length > 0) {
      pool = aliveCarnivores;
    }

    if (pool.length === 0) return false;
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    return this.possessById(chosen.id);
  }

  possessById(id: number): boolean {
    const target = this.findCreatureById(id);
    if (!target || !target.alive) return false;

    this.clearPlayerFlag();
    target.playerControlled = true;
    this.possessedId = target.id;
    this.playerScore = 0;
    this.activeTool = 'observe';
    if (this.status === 'idle') {
      this.status = 'running';
    }
    return true;
  }

  releasePossession(): void {
    this.clearPlayerFlag();
    this.possessedId = null;
    this.playerInput = {
      forward: 0,
      turn: 0,
      sprint: false,
      dash: false,
      court: false,
      mate: false,
      makeDen: false,
      eat: false,
      carry: false,
      ascend: false,
      descend: false,
    };
  }

  /**
   * Executes the currently selected Ecosystem Keeper tool at world (x, z).
   */
  applyKeeperTool(x: number, z: number): boolean {
    const cost = KEEPER_TOOL_COSTS[this.activeTool];
    if (this.bioEnergy < cost) return false;

    switch (this.activeTool) {
      case 'observe':
        return false;
      case 'plantFood': {
        const created = this.environment.addPlantAt(
          x,
          z,
          this.terrain,
          this.config.plantRegrowDelay,
          this.rng
        );
        if (!created) return false;
        this.bioEnergy -= cost;
        this.availablePlantCount += 1;
        return true;
      }
      case 'spawnHerbivore': {
        const herbivore = this.factory.createHerbivore(this.terrain, this.rng, {
          x,
          z,
        });
        this.herbivores.push(herbivore);
        this.bioEnergy -= cost;
        return true;
      }
      case 'spawnCarnivore': {
        let nearestPack: {
          packId: number;
          territoryX: number;
          territoryZ: number;
        } | null = null;
        let bestDistSq = 36 * 36;
        for (let i = 0; i < this.carnivores.length; i++) {
          const other = this.carnivores[i];
          if (!other.alive) continue;
          const dx = other.x - x;
          const dz = other.z - z;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            nearestPack = {
              packId: other.packId,
              territoryX: other.territoryX,
              territoryZ: other.territoryZ,
            };
          }
        }
        const packInfo = nearestPack ?? {
          packId: this.nextPackId++,
          territoryX: x,
          territoryZ: z,
        };
        const carnivore = this.factory.createCarnivore(
          this.terrain,
          this.rng,
          { x, z },
          packInfo
        );
        this.carnivores.push(carnivore);
        this.bioEnergy -= cost;
        return true;
      }
      case 'ping': {
        this.activePing = {
          x,
          y: this.terrain.getHeightAt(x, z),
          z,
          remaining: 8.0,
          duration: 8.0,
        };
        this.bioEnergy -= cost;
        return true;
      }
    }
  }

  start(): void {
    if (this.status === 'idle' || this.status === 'paused') {
      this.status = 'running';
    }
  }

  pause(): void {
    if (this.status === 'running') {
      this.status = 'paused';
    }
  }

  toggleRun(): void {
    if (this.status === 'running') {
      this.pause();
    } else {
      this.start();
    }
  }

  setSpeed(speed: SimSpeed): void {
    this.speed = speed;
  }

  setDayNightEnabled(enabled: boolean): void {
    this.config.enableDayNight = enabled;
    this.dayNight.enabled = enabled;
  }

  reset(newSeed?: number, autoStart = false): void {
    const seed = newSeed ?? generateRandomSeed();
    this.config.seed = seed;
    this.initWorld(seed);
    this.status = autoStart ? 'running' : 'idle';
  }

  update(frameDtSeconds: number): void {
    if (this.status !== 'running') return;

    const clampedDt = Math.min(frameDtSeconds, 0.1) * this.speed;
    this.accumulator = Math.min(
      MAX_ACCUMULATOR * this.speed,
      this.accumulator + clampedDt
    );

    while (this.accumulator >= FIXED_DT) {
      this.step(FIXED_DT);
      this.accumulator -= FIXED_DT;
    }
  }

  getStats(fps: number): SimStats {
    let aliveHerbivores = 0;
    let herbGenSum = 0;
    let herbSpeedSum = 0;
    let herbSizeSum = 0;
    let herbVisionSum = 0;

    for (let i = 0; i < this.herbivores.length; i++) {
      const h = this.herbivores[i];
      if (!h.alive) continue;
      aliveHerbivores++;
      herbGenSum += h.generation;
      herbSpeedSum += h.maxSpeed;
      herbSizeSum += h.genome.sizeGene;
      herbVisionSum += h.visionRange;
      if (h.generation > this.maxGenerationObserved) {
        this.maxGenerationObserved = h.generation;
      }
    }

    let aliveCarnivores = 0;
    let carnGenSum = 0;
    let carnSpeedSum = 0;
    let carnSizeSum = 0;
    let carnVisionSum = 0;

    for (let i = 0; i < this.carnivores.length; i++) {
      const c = this.carnivores[i];
      if (!c.alive) continue;
      aliveCarnivores++;
      carnGenSum += c.generation;
      carnSpeedSum += c.maxSpeed;
      carnSizeSum += c.genome.sizeGene;
      carnVisionSum += c.visionRange;
      if (c.generation > this.maxGenerationObserved) {
        this.maxGenerationObserved = c.generation;
      }
    }

    const totalAlive = aliveHerbivores + aliveCarnivores;
    const genetics: GeneticsSummary = {
      totalBirths: this.totalBirths,
      totalMutations: this.totalMutations,
      maxGeneration: this.maxGenerationObserved,
      avgGeneration:
        totalAlive > 0 ? (herbGenSum + carnGenSum) / totalAlive : 1,
      avgHerbivoreSpeed:
        aliveHerbivores > 0 ? herbSpeedSum / aliveHerbivores : 0,
      avgHerbivoreSize:
        aliveHerbivores > 0 ? herbSizeSum / aliveHerbivores : 0,
      avgHerbivoreVision:
        aliveHerbivores > 0 ? herbVisionSum / aliveHerbivores : 0,
      avgCarnivoreSpeed:
        aliveCarnivores > 0 ? carnSpeedSum / aliveCarnivores : 0,
      avgCarnivoreSize:
        aliveCarnivores > 0 ? carnSizeSum / aliveCarnivores : 0,
      avgCarnivoreVision:
        aliveCarnivores > 0 ? carnVisionSum / aliveCarnivores : 0,
    };

    const possessedEntity = this.getPossessedEntity();
    let nearbyAnimal: NearbyAnimalInfo | null = null;
    if (possessedEntity && possessedEntity.alive) {
      const isBird = possessedEntity.locomotion === 'bird';
      let bestScore = isBird ? 72 * 72 : 14 * 14;
      let nearest: CreatureEntity | null = null;
      for (let i = 0; i < this.herbivores.length; i++) {
        const h = this.herbivores[i];
        if (!h.alive || h.id === possessedEntity.id || h.burrowed) continue;
        const dSq =
          (h.x - possessedEntity.x) ** 2 + (h.z - possessedEntity.z) ** 2;
        if (isBird && dSq > 72 * 72) continue;
        const aerialBonus =
          isBird &&
          (h.speciesKind === 'steppe_rodent' || h.locomotion === 'fish')
            ? 0.28
            : 1.0;
        const score = dSq * aerialBonus;
        if (score < bestScore) {
          bestScore = score;
          nearest = h;
        }
      }
      for (let i = 0; i < this.carnivores.length; i++) {
        const c = this.carnivores[i];
        if (!c.alive || c.id === possessedEntity.id || c.burrowed) continue;
        const dSq =
          (c.x - possessedEntity.x) ** 2 + (c.z - possessedEntity.z) ** 2;
        if (isBird && dSq > 72 * 72) continue;
        if (dSq < bestScore) {
          bestScore = dSq;
          nearest = c;
        }
      }
      if (nearest) {
        const actualDist = Math.hypot(
          nearest.x - possessedEntity.x,
          nearest.z - possessedEntity.z
        );
        const canMateWith =
          nearest.speciesKind === possessedEntity.speciesKind &&
          nearest.sex !== possessedEntity.sex &&
          nearest.age >= nearest.maturityAge;
        const exposed =
          !nearest.burrowed &&
          !nearest.camouflaged &&
          nearest.locomotion !== 'bird';
        nearbyAnimal = {
          id: nearest.id,
          name: nearest.speciesName,
          sex: nearest.sex,
          type: nearest.type,
          generation: nearest.generation,
          distance: Math.round(actualDist),
          badgeColor: SPECIES_PROFILES[nearest.speciesKind].badgeColor,
          canMateWith,
          readyToMate: canMateWith && nearest.attractionProgress >= 100,
          attraction: Math.round(nearest.attractionProgress),
          exposed,
        };
      }
    }

    const hoveredEntity =
      this.hoveredCreatureId !== null
        ? this.findCreatureById(this.hoveredCreatureId)
        : null;
    const hoveredAnimal: HoveredAnimalInfo | null =
      hoveredEntity && hoveredEntity.alive
        ? {
            id: hoveredEntity.id,
            name: hoveredEntity.speciesName,
            sex: hoveredEntity.sex,
            type: hoveredEntity.type,
            generation: hoveredEntity.generation,
            health: hoveredEntity.health,
            maxHealth: hoveredEntity.maxHealth,
            badgeColor: SPECIES_PROFILES[hoveredEntity.speciesKind].badgeColor,
            brainDecision: hoveredEntity.brainDecision,
            brainForage: hoveredEntity.brainForage,
            brainCaution: hoveredEntity.brainCaution,
            brainEffort: hoveredEntity.brainEffort,
          }
        : null;

    let livingOffspringCount = 0;
    if (possessedEntity) {
      const list =
        possessedEntity.type === 'herbivore'
          ? this.herbivores
          : this.carnivores;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (c.alive && c.parentIds && c.parentIds.includes(possessedEntity.id)) {
          livingOffspringCount++;
        }
      }
    }

    let hasFamilyNearby = false;
    let nearCarcass = false;
    if (possessedEntity && possessedEntity.alive) {
      if (possessedEntity.mateId !== null) {
        const partner = this.creatureById.get(possessedEntity.mateId);
        if (
          partner &&
          partner.alive &&
          (partner.x - possessedEntity.x) ** 2 +
            (partner.z - possessedEntity.z) ** 2 <=
            18 * 18
        ) {
          hasFamilyNearby = true;
        }
      }
      const list =
        possessedEntity.type === 'herbivore' ? this.herbivores : this.carnivores;
      for (let i = 0; i < list.length && !hasFamilyNearby; i++) {
        const c = list[i];
        if (!c.alive || !c.parentIds || !c.parentIds.includes(possessedEntity.id))
          continue;
        if (
          (c.x - possessedEntity.x) ** 2 + (c.z - possessedEntity.z) ** 2 <=
          18 * 18
        ) {
          hasFamilyNearby = true;
        }
      }
      if (possessedEntity.type === 'carnivore') {
        const cMatch = this.carcassGrid.findNearest(
          possessedEntity.x,
          possessedEntity.z,
          4.0,
          (c) => c.carrierId === null && c.nutrition > 0
        );
        nearCarcass = cMatch !== null;
      }
    }

    const possessedPartner =
      possessedEntity && possessedEntity.mateId !== null
        ? this.creatureById.get(possessedEntity.mateId) ?? null
        : null;
    const pregnantPct =
      possessedEntity && possessedEntity.pregnantDuration > 0
        ? Math.min(
            100,
            Math.round(
              (1 - possessedEntity.pregnantTimer / possessedEntity.pregnantDuration) *
                100
            )
          )
        : 0;
    const partnerPregnantPct =
      possessedPartner &&
      possessedPartner.alive &&
      possessedPartner.pregnantDuration > 0
        ? Math.min(
            100,
            Math.round(
              (1 -
                possessedPartner.pregnantTimer /
                  possessedPartner.pregnantDuration) *
                100
            )
          )
        : 0;

    const possessed: PossessedSnapshot | null = possessedEntity
      ? {
          id: possessedEntity.id,
          type: possessedEntity.type,
          locomotion: possessedEntity.locomotion,
          speciesName: possessedEntity.speciesName,
          sex: possessedEntity.sex,
          badgeColor:
            SPECIES_PROFILES[possessedEntity.speciesKind].badgeColor,
          generation: possessedEntity.generation,
          age: possessedEntity.age,
          offspringCount: possessedEntity.offspringCount,
          livingOffspringCount,
          deathCause: possessedEntity.deathCause,
          nearbyAnimal,
          energy: possessedEntity.energy,
          maxEnergy: possessedEntity.maxEnergy,
          health: possessedEntity.health,
          maxHealth: possessedEntity.maxHealth,
          injured: possessedEntity.injuredTimer > 0,
          camouflaged: possessedEntity.camouflaged,
          sleeping: possessedEntity.state === 'sleep',
          drinking: possessedEntity.state === 'drink',
          courtshipLabel:
            SPECIES_PROFILES[possessedEntity.speciesKind].courtshipLabel,
          courtshipActive: possessedEntity.courtshipTimer > 0,
          pregnantPct,
          partnerPregnantPct,
          mateAttracted: Boolean(nearbyAnimal?.readyToMate),
          hunger: possessedEntity.hunger,
          thirst: possessedEntity.thirst,
          state: possessedEntity.state,
          alive: possessedEntity.alive,
          score: this.playerScore,
          escapeStyle: possessedEntity.escapeStyle,
          dashActive: possessedEntity.dashTimer > 0,
          dashCooldown: possessedEntity.dashCooldown,
          brainDecision: possessedEntity.brainDecision,
          carryingKill: possessedEntity.carryingCarcassId !== null,
          nearCarcass,
          hasFamilyNearby,
        }
      : null;

    const activeWeather = this.weather.getActiveWeather();
    const biome = this.terrain.getBiomeInfoAt(
      this.focusX,
      this.focusZ,
      this.dayNight.timeOfDay,
      activeWeather
    );
    const evolution =
      this.evolutionTracker.getCachedReport() ??
      this.evolutionTracker.sample(
        this.herbivores,
        this.carnivores,
        this.elapsedTime,
        this.dayNight.dayNumber,
        biome,
        activeWeather
      );

    return {
      status: this.status,
      speed: this.speed,
      seed: this.config.seed,
      elapsedTime: this.elapsedTime,
      tickCount: this.tickCount,
      timeOfDay: this.dayNight.timeOfDay,
      dayPhase: this.dayNight.getPhaseLabel(),
      dayNumber: this.dayNight.dayNumber,
      dayDurationSeconds: this.dayNight.dayDurationSeconds,
      enableDayNight: this.dayNight.enabled,
      biome,
      weather: this.weather.getSnapshot(biome.id),
      plantCount: this.environment.plants.length,
      availablePlantCount: this.availablePlantCount,
      herbivoreCount: aliveHerbivores,
      carnivoreCount: aliveCarnivores,
      totalEatenPlants: this.totalEatenPlants,
      totalPreyCaught: this.totalPreyCaught,
      starvedCount: this.starvedCount,
      fps,
      bioEnergy: this.bioEnergy,
      maxBioEnergy: MAX_BIO_ENERGY,
      activeTool: this.activeTool,
      possessed,
      hoveredAnimal,
      ecosystemAliveSeconds: this.ecosystemAliveSeconds,
      ecosystemExtinct: this.ecosystemExtinct,
      genetics,
      evolution,
      recentBirth: this.recentBirth,
    };
  }

  private recordBirth(child: CreatureEntity, isPlayerOffspring: boolean): void {
    if (!isPlayerOffspring && this.recentBirth?.isPlayerOffspring) {
      return;
    }
    this.recentBirth = {
      id: child.id,
      speciesName: child.speciesName,
      badgeColor: SPECIES_PROFILES[child.speciesKind].badgeColor,
      sex: child.sex,
      generation: child.generation,
      isPlayerOffspring,
      timeRemaining: isPlayerOffspring ? 8.0 : 3.5,
    };
  }

  private handlePlayerCarcassActions(
    player: CreatureEntity,
    carryTriggered: boolean,
    dt: number
  ): void {
    if (player.type !== 'carnivore') return;

    const carried =
      player.carryingCarcassId !== null
        ? this.findCarcassById(player.carryingCarcassId)
        : null;
    if (player.carryingCarcassId !== null && (!carried || carried.nutrition <= 0)) {
      player.carryingCarcassId = null;
    }

    if (carryTriggered) {
      if (carried) {
        const dropX = player.x + Math.sin(player.heading) * 1.3;
        const dropZ = player.z + Math.cos(player.heading) * 1.3;
        this.dropCarcassAt(carried, dropX, dropZ);
        player.carryingCarcassId = null;
        const fam = this.findHungryFamily(player);
        if (
          fam &&
          (fam.x - dropX) ** 2 + (fam.z - dropZ) ** 2 <= 9 * 9
        ) {
          this.playerScore += 15;
          player.brainDecision = 'Fed Family';
        } else {
          player.brainDecision = 'Dropped Kill';
        }
      } else {
        const pickup = this.carcassGrid.findNearest(
          player.x,
          player.z,
          4.0,
          (c) => c.carrierId === null && c.nutrition > 0
        );
        if (pickup) {
          pickup.item.carrierId = player.id;
          player.carryingCarcassId = pickup.item.id;
          player.brainDecision = 'Carrying Kill';
        }
      }
    }

    if (this.playerInput.eat) {
      const targetCarcass =
        carried ??
        this.carcassGrid.findNearest(
          player.x,
          player.z,
          3.8,
          (c) => c.carrierId === null && c.nutrition > 0
        )?.item ??
        null;
      if (targetCarcass) {
        this.interactionSystem.eatCarcassStep(player, targetCarcass, dt, 1.35);
      }
    }
  }

  private initWorld(seed: number): void {
    this.rng = new SeededRandom(seed);
    this.factory.resetIds();

    this.terrain = new TerrainGenerator(
      seed,
      this.config.ecosystemRadius,
      this.config.maxHeight
    );

    this.environment.populateEcosystem(this.terrain, this.config, this.rng);
    this.dayNight.reset(this.config.enableDayNight, this.rng.range(0.28, 0.72));

    this.focusX = 0;
    this.focusZ = 0;
    const spawnBiome = this.terrain.getBiomeAt(0, 0);
    this.weather.reset(spawnBiome, this.rng);

    this.plantGrid = new SpatialGrid<PlantEntity>(12);
    this.herbivoreGrid = new SpatialGrid<CreatureEntity>(12);
    this.carnivoreGrid = new SpatialGrid<CreatureEntity>(12);
    this.treeGrid = new SpatialGrid<TreeObstacle>(10);
    this.sleepSiteGrid = new SpatialGrid<SleepSite>(16);
    this.waterSpotGrid = new SpatialGrid<SpatialItem>(20);
    this.swimSpotGrid = new SpatialGrid<SpatialItem>(20);
    this.carcassGrid = new SpatialGrid<CarcassEntity>(12);
    this.carcasses = [];
    this.bloodDroplets = [];
    this.nextCarcassId = 1;
    this.recentBirth = null;
    this.creatureById.clear();

    for (let i = 0; i < this.environment.ecosystemTrees.length; i++) {
      this.treeGrid.insert(this.environment.ecosystemTrees[i]);
    }
    for (let i = 0; i < this.environment.sleepSites.length; i++) {
      this.sleepSiteGrid.insert(this.environment.sleepSites[i]);
    }
    for (let i = 0; i < this.environment.waterSpots.length; i++) {
      this.waterSpotGrid.insert(this.environment.waterSpots[i]);
    }
    for (let i = 0; i < this.environment.swimSpots.length; i++) {
      this.swimSpotGrid.insert(this.environment.swimSpots[i]);
    }

    this.herbivores = [];
    for (let i = 0; i < this.config.initialHerbivores; i++) {
      this.herbivores.push(this.factory.createHerbivore(this.terrain, this.rng));
    }

    // Spawn River & Lake Fish schools inside submerged channels
    const swimSpots = this.environment.swimSpots;
    for (let i = 0; i < 24 && swimSpots.length > 0; i++) {
      const sp = swimSpots[(i * 7) % swimSpots.length];
      this.herbivores.push(
        this.factory.createFish(this.terrain, this.rng, {
          x: sp.x + this.rng.range(-2, 2),
          z: sp.z + this.rng.range(-2, 2),
        })
      );
    }

    // Spawn controllable herbivorous Sky Birds (Pigeons in forests, Seagulls near lakes/rivers)
    for (let i = 0; i < 6; i++) {
      this.herbivores.push(this.factory.createBird('rock_pigeon', this.terrain, this.rng));
    }
    for (let i = 0; i < 6; i++) {
      const sp =
        this.environment.waterSpots.length > 0
          ? this.environment.waterSpots[i % this.environment.waterSpots.length]
          : undefined;
      this.herbivores.push(
        this.factory.createBird(
          'coastal_gull',
          this.terrain,
          this.rng,
          sp ? { x: sp.x, z: sp.z } : undefined
        )
      );
    }

    // Spawn warm-region burrowing Steppe Rodents along sunny roads & savanna/desert plains
    const roadSpots = this.environment.roadSpots;
    for (let i = 0; i < 18; i++) {
      if (roadSpots.length > 0) {
        const rs = roadSpots[(i * 3) % roadSpots.length];
        this.herbivores.push(
          this.factory.createRodent(this.terrain, this.rng, {
            x: rs.x + this.rng.range(-4.5, 4.5),
            z: rs.z + this.rng.range(-4.5, 4.5),
          })
        );
      } else {
        const ang = (i / 18) * Math.PI * 2;
        const rad = this.config.ecosystemRadius * 0.65;
        this.herbivores.push(
          this.factory.createRodent(this.terrain, this.rng, {
            x: Math.cos(ang) * rad,
            z: Math.sin(ang) * rad,
          })
        );
      }
    }

    this.carnivores = [];
    const packCount = Math.max(2, Math.ceil(this.config.initialCarnivores / 3));
    const packAnchors = this.factory.pickPackAnchors(
      this.terrain,
      this.rng,
      packCount
    );
    this.nextPackId = packCount + 1;
    for (let i = 0; i < this.config.initialCarnivores; i++) {
      const anchor = packAnchors[i % packAnchors.length];
      const angle = this.rng.range(0, Math.PI * 2);
      const offset = this.rng.range(4, 16);
      this.carnivores.push(
        this.factory.createCarnivore(
          this.terrain,
          this.rng,
          {
            x: anchor.territoryX + Math.cos(angle) * offset,
            z: anchor.territoryZ + Math.sin(angle) * offset,
          },
          anchor
        )
      );
    }

    // Spawn Swamp & River Crocodiles along shorelines / waterbeds
    const crocSpots =
      this.environment.waterSpots.length > 0
        ? this.environment.waterSpots
        : swimSpots;
    for (let i = 0; i < 7 && crocSpots.length > 0; i++) {
      const cs = crocSpots[(i * 5) % crocSpots.length];
      this.carnivores.push(
        this.factory.createCrocodile(
          this.terrain,
          this.rng,
          { x: cs.x, z: cs.z },
          {
            packId: this.nextPackId++,
            territoryX: cs.x,
            territoryZ: cs.z,
          }
        )
      );
    }

    // Spawn controllable Golden Eagles soaring over mountains, forests & lakes
    for (let i = 0; i < 6; i++) {
      this.carnivores.push(this.factory.createBird('golden_eagle', this.terrain, this.rng));
    }

    this.accumulator = 0;
    this.elapsedTime = 0;
    this.tickCount = 0;
    this.availablePlantCount = this.environment.plants.length;
    this.totalEatenPlants = 0;
    this.totalPreyCaught = 0;
    this.starvedCount = 0;
    this.bioEnergy = MAX_BIO_ENERGY;
    this.activePing = null;
    this.possessedId = null;
    this.playerScore = 0;
    this.playerInput = {
      forward: 0,
      turn: 0,
      sprint: false,
      dash: false,
      court: false,
      mate: false,
      makeDen: false,
      eat: false,
      carry: false,
      ascend: false,
      descend: false,
    };
    this.prevCarryKey = false;
    this.prevDenKey = false;
    this.prevMateKey = false;
    this.ecosystemAliveSeconds = 0;
    this.ecosystemExtinct = false;
    this.totalBirths = 0;
    this.totalMutations = 0;
    this.maxGenerationObserved = 1;
    this.evolutionTracker.reset(this.herbivores, this.carnivores);
    const initWeather = this.weather.getActiveWeather();
    const initBiome = this.terrain.getBiomeInfoAt(
      0,
      0,
      this.dayNight.timeOfDay,
      initWeather
    );
    this.evolutionTracker.sample(
      this.herbivores,
      this.carnivores,
      0,
      this.dayNight.dayNumber,
      initBiome,
      initWeather
    );
    this.worldVersion += 1;
  }

  private step(dt: number): void {
    this.elapsedTime += dt;
    this.tickCount += 1;

    // Bio-Energy regeneration
    this.bioEnergy = Math.min(
      MAX_BIO_ENERGY,
      this.bioEnergy + BIO_ENERGY_REGEN_PER_SEC * dt
    );

    // Update ping timer
    if (this.activePing) {
      this.activePing.remaining -= dt;
      if (this.activePing.remaining <= 0) {
        this.activePing = null;
      }
    }

    // 1. Update plant regrowth (boosted by rain) & rebuild dynamic spatial grids
    const regrowMult = this.weather.getPlantRegrowMultiplier();
    this.availablePlantCount = this.environment.update(dt, regrowMult);

    this.plantGrid.clear();
    const plants = this.environment.plants;
    for (let i = 0; i < plants.length; i++) {
      if (plants[i].available) {
        this.plantGrid.insert(plants[i]);
      }
    }

    this.herbivoreGrid.clear();
    this.creatureById.clear();
    let aliveHerbivores = 0;
    for (let i = 0; i < this.herbivores.length; i++) {
      const h = this.herbivores[i];
      if (h.alive) {
        this.herbivoreGrid.insert(h);
        this.creatureById.set(h.id, h);
        aliveHerbivores++;
      }
    }

    this.carnivoreGrid.clear();
    let aliveCarnivores = 0;
    for (let i = 0; i < this.carnivores.length; i++) {
      const c = this.carnivores[i];
      if (c.alive) {
        this.carnivoreGrid.insert(c);
        this.creatureById.set(c.id, c);
        aliveCarnivores++;
      }
    }

    // Update carcasses (carrier follow, decay, & spatial index)
    this.carcassGrid.clear();
    for (let i = this.carcasses.length - 1; i >= 0; i--) {
      const car = this.carcasses[i];
      if (car.nutrition <= 0 || car.decayTimer <= 0) {
        if (car.carrierId !== null) {
          const prevCarrier = this.creatureById.get(car.carrierId);
          if (prevCarrier) prevCarrier.carryingCarcassId = null;
        }
        this.carcasses.splice(i, 1);
        continue;
      }
      if (car.carrierId !== null) {
        const carrier = this.creatureById.get(car.carrierId);
        if (!carrier || !carrier.alive) {
          car.carrierId = null;
          car.y = this.terrain.getHeightAt(car.x, car.z);
        } else {
          car.x = carrier.x + Math.sin(carrier.heading) * 1.15;
          car.z = carrier.z + Math.cos(carrier.heading) * 1.15;
          car.y = carrier.y + 0.38;
          car.heading = carrier.heading + Math.PI * 0.5;
        }
      } else {
        car.decayTimer -= dt;
      }
      if (car.carrierId === null) {
        this.carcassGrid.insert(car);
      }
    }

    const carryTriggered = this.playerInput.carry && !this.prevCarryKey;
    const denTriggered = this.playerInput.makeDen && !this.prevDenKey;
    const mateTriggered = this.playerInput.mate && !this.prevMateKey;
    this.prevCarryKey = this.playerInput.carry;
    this.prevDenKey = this.playerInput.makeDen;
    this.prevMateKey = this.playerInput.mate;

    // Advance combat blood splatter droplets
    for (let i = this.bloodDroplets.length - 1; i >= 0; i--) {
      const b = this.bloodDroplets[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.bloodDroplets.splice(i, 1);
        continue;
      }
      const floor = this.terrain.getHeightAt(b.x, b.z) + 0.04;
      if (b.y > floor || b.vy > 0) {
        b.vy -= 14 * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;
        if (b.y <= floor) {
          b.y = floor;
          b.vx = 0;
          b.vy = 0;
          b.vz = 0;
        }
      }
    }

    if (this.recentBirth) {
      this.recentBirth.timeRemaining -= dt;
      if (this.recentBirth.timeRemaining <= 0) {
        this.recentBirth = null;
      }
    }

    // 2. Evaluate neural decisions + movement
    const counters = {
      eatenPlants: 0,
      preyCaught: 0,
      playerScored: 0,
      kills: [] as { prey: CreatureEntity; killer: CreatureEntity }[],
      bloodHits: [] as { x: number; y: number; z: number }[],
    };
    const weatherSpeedMult = this.weather.getCreatureSpeedMultiplier();
    const activeWeatherNow = this.weather.getActiveWeather();
    const focalBiomeNow = this.terrain.getBiomeInfoAt(
      this.focusX,
      this.focusZ,
      this.dayNight.timeOfDay,
      activeWeatherNow
    );
    const stormSeverity =
      activeWeatherNow === 'blizzard' ||
      activeWeatherNow === 'sandstorm' ||
      activeWeatherNow === 'thunderstorm'
        ? 0.45
        : activeWeatherNow === 'rain' || activeWeatherNow === 'snow'
          ? 0.2
          : 0;
    const tempDeviation = Math.min(1, Math.abs(focalBiomeNow.temperatureC - 18) / 28);
    const dayEval = this.dayNight.evaluate();
    const envCue = {
      climateStress: Math.min(1, tempDeviation * 0.65 + stormSeverity),
      nightFactor: dayEval.nightFactor,
      elapsedTime: this.elapsedTime,
      sleepSiteGrid: this.sleepSiteGrid,
      waterSpotGrid: this.waterSpotGrid,
      swimSpotGrid: this.swimSpotGrid,
      isInTallGrass: this.checkTallGrass,
      onNeedDen: this.ensureDenForCreature,
      carcassGrid: this.carcassGrid,
      findCarcassById: this.findCarcassById,
      dropCarcassAt: this.dropCarcassAt,
      findHungryFamily: this.findHungryFamily,
    };

    let playerBirths = 0;

    for (let i = 0; i < this.herbivores.length; i++) {
      const h = this.herbivores[i];
      if (!h.alive) continue;
      if (h.playerControlled) {
        h.brainDecision = 'Manual Control';
        this.movementSystem.stepPlayerCreature(
          h,
          this.playerInput,
          this.terrain,
          this.treeGrid,
          dt,
          weatherSpeedMult
        );
        this.interactionSystem.resolvePlayerInteractions(
          h,
          this.plantGrid,
          this.herbivoreGrid,
          this.carnivoreGrid,
          dt,
          counters
        );
        if (
          this.playerInput.eat &&
          h.y <= WATER_LEVEL + 0.75
        ) {
          this.interactionSystem.drinkWaterStep(h, dt);
        }
        if (denTriggered && h.energy >= 6 && h.injuredTimer <= 0) {
          const dugKind: SleepSite['kind'] =
            h.locomotion === 'bird'
              ? 'nest'
              : this.terrain.getSlopeAt(h.x, h.z) > 0.2
                ? 'cave'
                : 'tree_shade';
          const dug = this.environment.addSleepSiteAt(
            h.x,
            h.z,
            this.terrain,
            dugKind,
            16,
            h.locomotion === 'bird' ? h.y : undefined
          );
          if (dug) {
            this.sleepSiteGrid.insert(dug);
            h.energy = Math.max(0, h.energy - 6);
            h.state = 'sleep';
            h.sleepSiteId = dug.id;
            h.sleepTimer = Math.max(h.sleepTimer, 0.1);
            h.brainDecision = h.locomotion === 'bird' ? 'Built Nest' : 'Rest Shelter';
          }
        }
        const courtRes = this.reproductionSystem.stepPlayerCourtship(
          h,
          this.playerInput.court,
          mateTriggered,
          this.herbivoreGrid,
          this.rng,
          dt
        );
        if (courtRes.mated) {
          this.playerScore += 25;
        }
        if (h.courtshipTimer > 0) {
          h.brainDecision = SPECIES_PROFILES[h.speciesKind].courtshipLabel;
        }
        if (
          this.playerInput.forward === 0 &&
          this.playerInput.turn === 0 &&
          Math.abs(h.speed) < 0.25 &&
          h.injuredTimer <= 0 &&
          h.state !== 'graze' &&
          h.courtshipTimer <= 0
        ) {
          const nearBed = this.sleepSiteGrid.findNearest(h.x, h.z, 3.8);
          if (nearBed) {
            h.state = 'sleep';
            h.sleepTimer += dt;
            h.sleepSiteId = nearBed.item.id;
            h.brainDecision = 'Sleeping';
          } else {
            h.sleepTimer = 0;
          }
        } else if (h.state === 'sleep') {
          h.sleepSiteId = null;
          h.sleepTimer = 0;
        }
      } else {
        let intent = this.interactionSystem.evaluateHerbivore(
          h,
          this.plantGrid,
          this.herbivoreGrid,
          this.carnivoreGrid,
          this.activePing,
          this.rng,
          dt,
          counters,
          envCue
        );
        if (h.state === 'wander') {
          const mateIntent =
            this.reproductionSystem.findMateIntent(h, this.herbivoreGrid) ??
            this.reproductionSystem.findFamilyIntent(h, this.creatureById);
          if (mateIntent) intent = mateIntent;
        }
        this.movementSystem.stepCreature(
          h,
          intent,
          this.terrain,
          this.treeGrid,
          dt,
          weatherSpeedMult,
          this.herbivoreGrid
        );
      }
    }

    for (let i = 0; i < this.carnivores.length; i++) {
      const c = this.carnivores[i];
      if (!c.alive) continue;
      if (c.playerControlled) {
        c.brainDecision = 'Manual Control';
        this.movementSystem.stepPlayerCreature(
          c,
          this.playerInput,
          this.terrain,
          this.treeGrid,
          dt,
          weatherSpeedMult
        );
        this.interactionSystem.resolvePlayerInteractions(
          c,
          this.plantGrid,
          this.herbivoreGrid,
          this.carnivoreGrid,
          dt,
          counters
        );
        this.handlePlayerCarcassActions(c, carryTriggered, dt);
        if (
          this.playerInput.eat &&
          c.y <= WATER_LEVEL + 0.75 &&
          c.state !== 'graze'
        ) {
          this.interactionSystem.drinkWaterStep(c, dt);
        }
        if (denTriggered && c.energy >= 6 && c.injuredTimer <= 0) {
          const dugKind: SleepSite['kind'] =
            c.locomotion === 'bird'
              ? 'nest'
              : c.locomotion === 'amphibious'
                ? 'mudbank'
                : this.terrain.getSlopeAt(c.x, c.z) > 0.2
                  ? 'cave'
                  : 'den';
          const dug = this.environment.addSleepSiteAt(
            c.x,
            c.z,
            this.terrain,
            dugKind,
            16,
            c.locomotion === 'bird' ? c.y : undefined
          );
          if (dug) {
            this.sleepSiteGrid.insert(dug);
            c.energy = Math.max(0, c.energy - 6);
            c.state = 'sleep';
            c.sleepSiteId = dug.id;
            c.sleepTimer = Math.max(c.sleepTimer, 0.1);
            c.brainDecision = c.locomotion === 'bird' ? 'Built Nest' : 'Dug Den';
          }
        }
        const courtRes = this.reproductionSystem.stepPlayerCourtship(
          c,
          this.playerInput.court,
          mateTriggered,
          this.carnivoreGrid,
          this.rng,
          dt
        );
        if (courtRes.mated) {
          this.playerScore += 25;
        }
        const inTall = this.checkTallGrass(c.x, c.z);
        c.camouflaged =
          inTall &&
          c.dashTimer <= 0 &&
          c.recoveryTimer <= 0 &&
          c.courtshipTimer <= 0 &&
          c.state !== 'sleep';
        if (
          this.playerInput.forward === 0 &&
          this.playerInput.turn === 0 &&
          Math.abs(c.speed) < 0.25 &&
          c.courtshipTimer <= 0
        ) {
          const nearBed = this.sleepSiteGrid.findNearest(c.x, c.z, 3.8);
          if (nearBed) {
            c.state = 'sleep';
            c.sleepTimer += dt;
            c.sleepSiteId = nearBed.item.id;
            c.camouflaged = false;
            c.brainDecision = 'Sleeping';
          } else {
            c.sleepTimer = 0;
          }
        } else if (c.state === 'sleep') {
          c.sleepSiteId = null;
          c.sleepTimer = 0;
        }
        if (c.courtshipTimer > 0) {
          c.brainDecision = SPECIES_PROFILES[c.speciesKind].courtshipLabel;
        } else if (c.camouflaged) {
          c.brainDecision = 'Camouflaged';
        }
      } else {
        let intent = this.interactionSystem.evaluateCarnivore(
          c,
          this.herbivoreGrid,
          this.carnivoreGrid,
          this.rng,
          dt,
          counters,
          envCue
        );
        if (c.state === 'wander') {
          const mateIntent =
            this.reproductionSystem.findMateIntent(c, this.carnivoreGrid) ??
            this.reproductionSystem.findFamilyIntent(c, this.creatureById);
          if (mateIntent) intent = mateIntent;
        }
        this.movementSystem.stepCreature(
          c,
          intent,
          this.terrain,
          this.treeGrid,
          dt,
          weatherSpeedMult,
          this.carnivoreGrid
        );
      }
    }

    // Emit combat blood splatter particles on bites
    if (this.bloodDroplets.length < 180) {
      for (let i = 0; i < counters.bloodHits.length; i++) {
        const hit = counters.bloodHits[i];
        for (let p = 0; p < 7; p++) {
          const ang = this.rng.range(0, Math.PI * 2);
          const spd = this.rng.range(1.2, 4.4);
          this.bloodDroplets.push({
            x: hit.x,
            y: hit.y,
            z: hit.z,
            vx: Math.cos(ang) * spd,
            vy: this.rng.range(2.2, 5.4),
            vz: Math.sin(ang) * spd,
            life: 7.5,
            maxLife: 7.5,
            scale: this.rng.range(0.08, 0.16),
          });
        }
      }
    }

    // Spawn physical fallen carcasses for all hunting kills
    for (let i = 0; i < counters.kills.length; i++) {
      const { prey } = counters.kills[i];
      const maxNutr = prey.type === 'herbivore' ? 115 : 85;
      this.carcasses.push({
        id: this.nextCarcassId++,
        x: prey.x,
        y: this.terrain.getHeightAt(prey.x, prey.z),
        z: prey.z,
        heading: prey.heading,
        type: prey.type,
        speciesKind: prey.speciesKind,
        coatHueShift: prey.genome.coatHueShift,
        scale: prey.genome.sizeGene * prey.growthScale,
        nutrition: maxNutr,
        maxNutrition: maxNutr,
        carrierId: null,
        decayTimer: 95,
      });
    }

    this.totalEatenPlants += counters.eatenPlants;
    this.totalPreyCaught += counters.preyCaught;
    this.playerScore += counters.playerScored;

    // 3. Metabolism, environmental selection pressure, senescence & starvation
    const activeWeather = this.weather.getActiveWeather();
    const envSelection = {
      terrain: this.terrain,
      activeWeather,
      timeOfDay: this.dayNight.timeOfDay,
    };
    const herbMetab = this.metabolismSystem.step(
      this.herbivores,
      dt,
      envSelection
    );
    const carnMetab = this.metabolismSystem.step(
      this.carnivores,
      dt,
      envSelection
    );
    this.starvedCount += herbMetab.starved;
    this.starvedCount += carnMetab.starved;

    // 3b. Biological Reproduction & Pregnancy Delivery
    const herbRepro = this.reproductionSystem.stepSpeciesReproduction(
      'herbivore',
      this.herbivores,
      this.herbivoreGrid,
      this.terrain,
      this.factory,
      this.rng
    );
    const carnRepro = this.reproductionSystem.stepSpeciesReproduction(
      'carnivore',
      this.carnivores,
      this.carnivoreGrid,
      this.terrain,
      this.factory,
      this.rng
    );
    const herbDeliveries = this.reproductionSystem.stepPregnancies(
      'herbivore',
      this.herbivores,
      this.creatureById,
      this.terrain,
      this.factory,
      this.rng,
      dt
    );
    const carnDeliveries = this.reproductionSystem.stepPregnancies(
      'carnivore',
      this.carnivores,
      this.creatureById,
      this.terrain,
      this.factory,
      this.rng,
      dt
    );
    const deliveredCount = herbDeliveries.length + carnDeliveries.length;
    playerBirths +=
      herbDeliveries.filter(
        (d) =>
          this.possessedId !== null &&
          (d.child.parentIds?.includes(this.possessedId) ?? false)
      ).length +
      carnDeliveries.filter(
        (d) =>
          this.possessedId !== null &&
          (d.child.parentIds?.includes(this.possessedId) ?? false)
      ).length;
    this.totalBirths +=
      herbRepro.births + carnRepro.births + deliveredCount;
    this.totalMutations +=
      herbRepro.mutations +
      carnRepro.mutations +
      herbDeliveries.reduce((s, d) => s + d.mutationsApplied, 0) +
      carnDeliveries.reduce((s, d) => s + d.mutationsApplied, 0);
    for (const d of herbDeliveries) {
      const isPlayerChild =
        this.possessedId !== null &&
        (d.child.parentIds?.includes(this.possessedId) ?? false);
      if (isPlayerChild) this.playerScore += 40;
      this.recordBirth(d.child, isPlayerChild);
    }
    for (const d of carnDeliveries) {
      const isPlayerChild =
        this.possessedId !== null &&
        (d.child.parentIds?.includes(this.possessedId) ?? false);
      if (isPlayerChild) this.playerScore += 40;
      this.recordBirth(d.child, isPlayerChild);
    }
    for (const child of herbRepro.children) {
      const isPlayerChild =
        this.possessedId !== null &&
        (child.parentIds?.includes(this.possessedId) ?? false);
      this.recordBirth(child, isPlayerChild);
    }
    for (const child of carnRepro.children) {
      const isPlayerChild =
        this.possessedId !== null &&
        (child.parentIds?.includes(this.possessedId) ?? false);
      this.recordBirth(child, isPlayerChild);
    }

    if (
      this.tickCount % 15 === 0 ||
      herbRepro.births > 0 ||
      carnRepro.births > 0 ||
      playerBirths > 0 ||
      herbMetab.starved > 0 ||
      herbMetab.oldAge > 0 ||
      carnMetab.starved > 0 ||
      carnMetab.oldAge > 0
    ) {
      const focalBiomeInfo = this.terrain.getBiomeInfoAt(
        this.focusX,
        this.focusZ,
        this.dayNight.timeOfDay,
        activeWeather
      );
      this.evolutionTracker.sample(
        this.herbivores,
        this.carnivores,
        this.elapsedTime,
        this.dayNight.dayNumber,
        focalBiomeInfo,
        activeWeather
      );
    }

    if (this.herbivores.length - aliveHerbivores > 45) {
      this.herbivores = this.herbivores.filter(
        (h) => h.alive || h.id === this.possessedId
      );
    }
    if (this.carnivores.length - aliveCarnivores > 20) {
      this.carnivores = this.carnivores.filter(
        (c) => c.alive || c.id === this.possessedId
      );
    }

    // 4. Ecosystem balance timer
    if (aliveHerbivores > 0 && aliveCarnivores > 0) {
      this.ecosystemAliveSeconds += dt;
      this.ecosystemExtinct = false;
    } else {
      this.ecosystemExtinct = true;
    }

    // 5. Atmosphere clocks (Day/Night & Biome-aware Weather)
    this.dayNight.update(dt);
    const focalBiome = this.terrain.getBiomeAt(this.focusX, this.focusZ);
    this.weather.update(dt, focalBiome, this.rng);
  }

  private findBestLivingOffspring(parentId: number): CreatureEntity | null {
    let best: CreatureEntity | null = null;
    const scan = (list: CreatureEntity[]) => {
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (!c.alive || !c.parentIds) continue;
        if (!c.parentIds.includes(parentId)) continue;
        if (!best || c.generation > best.generation) {
          best = c;
        }
      }
    };
    scan(this.herbivores);
    scan(this.carnivores);
    return best;
  }

  private findCreatureById(id: number): CreatureEntity | null {
    for (let i = 0; i < this.herbivores.length; i++) {
      if (this.herbivores[i].id === id) return this.herbivores[i];
    }
    for (let i = 0; i < this.carnivores.length; i++) {
      if (this.carnivores[i].id === id) return this.carnivores[i];
    }
    return null;
  }

  private clearPlayerFlag(): void {
    if (this.possessedId === null) return;
    const prev = this.findCreatureById(this.possessedId);
    if (prev) prev.playerControlled = false;
  }
}

const viteMeta = import.meta as { hot?: { decline?: () => void } };
if (viteMeta.hot?.decline) {
  viteMeta.hot.decline();
}
