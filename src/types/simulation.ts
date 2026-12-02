import type { BehaviorState, EscapeStyle } from './organism';
import type { BiomeInfo, WeatherSnapshot } from './world';

export type SimStatus = 'idle' | 'running' | 'paused';

export type SimSpeed = 1 | 2 | 4;

export type KeeperTool =
  | 'observe'
  | 'plantFood'
  | 'spawnHerbivore'
  | 'spawnCarnivore'
  | 'ping';

export interface PlayerInput {
  forward: number; // -1..1
  turn: number;    // -1..1
  sprint: boolean;
  dash: boolean;
}

export interface PingBeacon {
  x: number;
  y: number;
  z: number;
  remaining: number;
  duration: number;
}

export interface PossessedSnapshot {
  id: number;
  type: 'herbivore' | 'carnivore';
  energy: number;
  maxEnergy: number;
  health: number;
  maxHealth: number;
  injured: boolean;
  hunger: number;
  state: BehaviorState;
  alive: boolean;
  score: number;
  escapeStyle: EscapeStyle;
  dashActive: boolean;
  dashCooldown: number;
}

export interface SimConfig {
  seed: number;
  chunkSize: number;
  chunkSegments: number;
  viewChunkRadius: number;
  ecosystemRadius: number;
  maxHeight: number;
  initialPlants: number;
  plantRegrowDelay: number;
  initialHerbivores: number;
  initialCarnivores: number;
  treesPerChunk: number;
  rocksPerChunk: number;
  grassPerChunk: number;
  dayDurationSeconds: number;
  enableDayNight: boolean;
}

export interface SimStats {
  status: SimStatus;
  speed: SimSpeed;
  seed: number;
  elapsedTime: number;
  tickCount: number;
  timeOfDay: number;
  dayPhase: string;
  dayNumber: number;
  dayDurationSeconds: number;
  enableDayNight: boolean;
  biome: BiomeInfo;
  weather: WeatherSnapshot;
  plantCount: number;
  availablePlantCount: number;
  herbivoreCount: number;
  carnivoreCount: number;
  totalEatenPlants: number;
  totalPreyCaught: number;
  starvedCount: number;
  fps: number;
  bioEnergy: number;
  maxBioEnergy: number;
  activeTool: KeeperTool;
  possessed: PossessedSnapshot | null;
  ecosystemAliveSeconds: number;
  ecosystemExtinct: boolean;
}
