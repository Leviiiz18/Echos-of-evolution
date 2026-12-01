export type SimStatus = 'idle' | 'running' | 'paused';

export type SimSpeed = 1 | 2 | 4;

export interface SimConfig {
  seed: number;
  worldHalfSize: number;
  terrainSegments: number;
  maxHeight: number;
  initialPlants: number;
  plantRegrowDelay: number;
  initialHerbivores: number;
  initialCarnivores: number;
  treeCount: number;
  rockCount: number;
  grassCount: number;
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
