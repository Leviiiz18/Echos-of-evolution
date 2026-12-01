import { OrganismFactory } from '../entities/OrganismFactory';
import { InteractionSystem } from '../systems/InteractionSystem';
import { MetabolismSystem } from '../systems/MetabolismSystem';
import { MovementSystem } from '../systems/MovementSystem';
import type {
  CreatureEntity,
  PlantEntity,
  TreeObstacle,
} from '../types/organism';
import type {
  KeeperTool,
  PingBeacon,
  PlayerInput,
  PossessedSnapshot,
  SimConfig,
  SimSpeed,
  SimStats,
  SimStatus,
} from '../types/simulation';
import { DayNightCycle } from '../world/DayNightCycle';
import { EnvironmentSystem } from '../world/EnvironmentSystem';
import { TerrainGenerator } from '../world/TerrainGenerator';
import { SeededRandom } from './Random';
import { SpatialGrid } from './SpatialGrid';

export const DEFAULT_SIM_CONFIG: SimConfig = {
  seed: 4201,
  chunkSize: 64,
  chunkSegments: 24,
  viewChunkRadius: 4,
  ecosystemRadius: 210,
  maxHeight: 16,
  initialPlants: 420,
  plantRegrowDelay: 10,
  initialHerbivores: 56,
  initialCarnivores: 10,
  treesPerChunk: 9,
  rocksPerChunk: 7,
  grassPerChunk: 140,
  dayDurationSeconds: 90,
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
 * supporting both Ecosystem Keeper tools and 3rd-person Creature Possession.
 */
export class SimulationEngine {
  readonly config: SimConfig;
  terrain!: TerrainGenerator;
  readonly environment = new EnvironmentSystem();
  readonly dayNight: DayNightCycle;

  herbivores: CreatureEntity[] = [];
  carnivores: CreatureEntity[] = [];
  activePing: PingBeacon | null = null;

  private rng!: SeededRandom;
  private readonly factory = new OrganismFactory();
  private readonly interactionSystem = new InteractionSystem();
  private readonly movementSystem = new MovementSystem();
  private readonly metabolismSystem = new MetabolismSystem();

  private plantGrid!: SpatialGrid<PlantEntity>;
  private herbivoreGrid!: SpatialGrid<CreatureEntity>;
  private carnivoreGrid!: SpatialGrid<CreatureEntity>;
  private treeGrid!: SpatialGrid<TreeObstacle>;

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

  // Hybrid playable state
  private bioEnergy = MAX_BIO_ENERGY;
  private activeTool: KeeperTool = 'observe';
  private possessedId: number | null = null;
  private playerScore = 0;
  private playerInput: PlayerInput = { forward: 0, turn: 0, sprint: false };
  private ecosystemAliveSeconds = 0;
  private ecosystemExtinct = false;

  constructor(config: Partial<SimConfig> = {}) {
    this.config = { ...DEFAULT_SIM_CONFIG, ...config };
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

  getPossessedEntity(): CreatureEntity | null {
    if (this.possessedId === null) return null;
    return this.findCreatureById(this.possessedId);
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

  private possessById(id: number): boolean {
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
    this.playerInput = { forward: 0, turn: 0, sprint: false };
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
        const carnivore = this.factory.createCarnivore(this.terrain, this.rng, {
          x,
          z,
        });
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
    const seed = newSeed ?? this.config.seed;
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
    for (let i = 0; i < this.herbivores.length; i++) {
      if (this.herbivores[i].alive) aliveHerbivores++;
    }

    let aliveCarnivores = 0;
    for (let i = 0; i < this.carnivores.length; i++) {
      if (this.carnivores[i].alive) aliveCarnivores++;
    }

    const possessedEntity = this.getPossessedEntity();
    const possessed: PossessedSnapshot | null = possessedEntity
      ? {
          id: possessedEntity.id,
          type: possessedEntity.type,
          energy: possessedEntity.energy,
          maxEnergy: possessedEntity.maxEnergy,
          hunger: possessedEntity.hunger,
          state: possessedEntity.state,
          alive: possessedEntity.alive,
          score: this.playerScore,
        }
      : null;

    return {
      status: this.status,
      speed: this.speed,
      seed: this.config.seed,
      elapsedTime: this.elapsedTime,
      tickCount: this.tickCount,
      timeOfDay: this.dayNight.timeOfDay,
      dayNumber: this.dayNight.dayNumber,
      enableDayNight: this.dayNight.enabled,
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
      ecosystemAliveSeconds: this.ecosystemAliveSeconds,
      ecosystemExtinct: this.ecosystemExtinct,
    };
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
    this.dayNight.reset(this.config.enableDayNight);

    this.plantGrid = new SpatialGrid<PlantEntity>(12);
    this.herbivoreGrid = new SpatialGrid<CreatureEntity>(12);
    this.carnivoreGrid = new SpatialGrid<CreatureEntity>(12);
    this.treeGrid = new SpatialGrid<TreeObstacle>(10);

    for (let i = 0; i < this.environment.ecosystemTrees.length; i++) {
      this.treeGrid.insert(this.environment.ecosystemTrees[i]);
    }

    this.herbivores = [];
    for (let i = 0; i < this.config.initialHerbivores; i++) {
      this.herbivores.push(this.factory.createHerbivore(this.terrain, this.rng));
    }

    this.carnivores = [];
    for (let i = 0; i < this.config.initialCarnivores; i++) {
      this.carnivores.push(this.factory.createCarnivore(this.terrain, this.rng));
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
    this.playerInput = { forward: 0, turn: 0, sprint: false };
    this.ecosystemAliveSeconds = 0;
    this.ecosystemExtinct = false;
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

    // 1. Update plant regrowth & rebuild dynamic spatial grids
    this.availablePlantCount = this.environment.update(dt);

    this.plantGrid.clear();
    const plants = this.environment.plants;
    for (let i = 0; i < plants.length; i++) {
      if (plants[i].available) {
        this.plantGrid.insert(plants[i]);
      }
    }

    this.herbivoreGrid.clear();
    let aliveHerbivores = 0;
    for (let i = 0; i < this.herbivores.length; i++) {
      if (this.herbivores[i].alive) {
        this.herbivoreGrid.insert(this.herbivores[i]);
        aliveHerbivores++;
      }
    }

    this.carnivoreGrid.clear();
    let aliveCarnivores = 0;
    for (let i = 0; i < this.carnivores.length; i++) {
      if (this.carnivores[i].alive) {
        this.carnivoreGrid.insert(this.carnivores[i]);
        aliveCarnivores++;
      }
    }

    // 2. Evaluate decisions + movement
    const counters = { eatenPlants: 0, preyCaught: 0, playerScored: 0 };

    for (let i = 0; i < this.herbivores.length; i++) {
      const h = this.herbivores[i];
      if (!h.alive) continue;
      if (h.playerControlled) {
        this.movementSystem.stepPlayerCreature(
          h,
          this.playerInput,
          this.terrain,
          this.treeGrid,
          dt
        );
        this.interactionSystem.resolvePlayerInteractions(
          h,
          this.plantGrid,
          this.herbivoreGrid,
          counters
        );
      } else {
        const intent = this.interactionSystem.evaluateHerbivore(
          h,
          this.plantGrid,
          this.carnivoreGrid,
          this.activePing,
          this.rng,
          dt,
          counters
        );
        this.movementSystem.stepCreature(
          h,
          intent,
          this.terrain,
          this.treeGrid,
          dt
        );
      }
    }

    for (let i = 0; i < this.carnivores.length; i++) {
      const c = this.carnivores[i];
      if (!c.alive) continue;
      if (c.playerControlled) {
        this.movementSystem.stepPlayerCreature(
          c,
          this.playerInput,
          this.terrain,
          this.treeGrid,
          dt
        );
        this.interactionSystem.resolvePlayerInteractions(
          c,
          this.plantGrid,
          this.herbivoreGrid,
          counters
        );
      } else {
        const intent = this.interactionSystem.evaluateCarnivore(
          c,
          this.herbivoreGrid,
          this.rng,
          dt,
          counters
        );
        this.movementSystem.stepCreature(
          c,
          intent,
          this.terrain,
          this.treeGrid,
          dt
        );
      }
    }

    this.totalEatenPlants += counters.eatenPlants;
    this.totalPreyCaught += counters.preyCaught;
    this.playerScore += counters.playerScored;

    // 3. Metabolism & starvation
    this.starvedCount += this.metabolismSystem.step(this.herbivores, dt);
    this.starvedCount += this.metabolismSystem.step(this.carnivores, dt);

    // 4. Ecosystem balance timer
    if (aliveHerbivores > 0 && aliveCarnivores > 0) {
      this.ecosystemAliveSeconds += dt;
      this.ecosystemExtinct = false;
    } else {
      this.ecosystemExtinct = true;
    }

    // 5. Atmosphere clock
    this.dayNight.update(dt);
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
