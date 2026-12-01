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
  worldHalfSize: 85,
  terrainSegments: 128,
  maxHeight: 9.5,
  initialPlants: 150,
  plantRegrowDelay: 10,
  initialHerbivores: 32,
  initialCarnivores: 6,
  treeCount: 46,
  rockCount: 38,
  grassCount: 1600,
  dayDurationSeconds: 90,
  enableDayNight: true,
};

const FIXED_DT = 1 / 30;
const MAX_ACCUMULATOR = 0.25;

/**
 * Decoupled fixed-timestep simulation engine for Echoes of Evolution (Phase 1).
 */
export class SimulationEngine {
  readonly config: SimConfig;
  terrain!: TerrainGenerator;
  readonly environment = new EnvironmentSystem();
  readonly dayNight: DayNightCycle;

  herbivores: CreatureEntity[] = [];
  carnivores: CreatureEntity[] = [];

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

  /**
   * Advances simulation with fixed-timestep accumulator.
   */
  update(frameDtSeconds: number): void {
    if (this.status !== 'running') return;

    const clampedDt = Math.min(frameDtSeconds, 0.1) * this.speed;
    this.accumulator = Math.min(MAX_ACCUMULATOR * this.speed, this.accumulator + clampedDt);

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
    };
  }

  private initWorld(seed: number): void {
    this.rng = new SeededRandom(seed);
    this.factory.resetIds();

    this.terrain = new TerrainGenerator(
      seed,
      this.config.worldHalfSize,
      this.config.terrainSegments,
      this.config.maxHeight
    );

    this.environment.populate(this.terrain, this.config, this.rng);
    this.dayNight.reset(this.config.enableDayNight);

    this.plantGrid = new SpatialGrid<PlantEntity>(this.config.worldHalfSize, 10);
    this.herbivoreGrid = new SpatialGrid<CreatureEntity>(
      this.config.worldHalfSize,
      10
    );
    this.carnivoreGrid = new SpatialGrid<CreatureEntity>(
      this.config.worldHalfSize,
      10
    );
    this.treeGrid = new SpatialGrid<TreeObstacle>(this.config.worldHalfSize, 8);

    for (let i = 0; i < this.environment.trees.length; i++) {
      this.treeGrid.insert(this.environment.trees[i]);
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
    this.worldVersion += 1;
  }

  private step(dt: number): void {
    this.elapsedTime += dt;
    this.tickCount += 1;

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
    for (let i = 0; i < this.herbivores.length; i++) {
      if (this.herbivores[i].alive) {
        this.herbivoreGrid.insert(this.herbivores[i]);
      }
    }

    this.carnivoreGrid.clear();
    for (let i = 0; i < this.carnivores.length; i++) {
      if (this.carnivores[i].alive) {
        this.carnivoreGrid.insert(this.carnivores[i]);
      }
    }

    // 2. Evaluate decisions + movement
    const counters = { eatenPlants: 0, preyCaught: 0 };

    for (let i = 0; i < this.herbivores.length; i++) {
      const h = this.herbivores[i];
      if (!h.alive) continue;
      const intent = this.interactionSystem.evaluateHerbivore(
        h,
        this.plantGrid,
        this.carnivoreGrid,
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

    for (let i = 0; i < this.carnivores.length; i++) {
      const c = this.carnivores[i];
      if (!c.alive) continue;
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

    this.totalEatenPlants += counters.eatenPlants;
    this.totalPreyCaught += counters.preyCaught;

    // 3. Metabolism & starvation
    this.starvedCount += this.metabolismSystem.step(this.herbivores, dt);
    this.starvedCount += this.metabolismSystem.step(this.carnivores, dt);

    // 4. Atmosphere clock
    this.dayNight.update(dt);
  }
}
