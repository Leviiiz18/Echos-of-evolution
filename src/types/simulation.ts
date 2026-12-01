export type SimStatus = 'idle' | 'running' | 'paused';

export type SimSpeed = 1 | 2 | 4;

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
  dayNumber: number;
  enableDayNight: boolean;
  plantCount: number;
  availablePlantCount: number;
  herbivoreCount: number;
  carnivoreCount: number;
  totalEatenPlants: number;
  totalPreyCaught: number;
  starvedCount: number;
  fps: number;
}
