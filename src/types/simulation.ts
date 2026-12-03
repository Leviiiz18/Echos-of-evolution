import type {
  BehaviorState,
  CreatureLocomotion,
  CreatureSex,
  EscapeStyle,
} from './organism';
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
  court: boolean;
  mate: boolean;
  makeDen: boolean;
  eat: boolean;
  carry: boolean;
  ascend: boolean;
  descend: boolean;
}

export interface BirthNotice {
  id: number;
  speciesName: string;
  badgeColor: string;
  sex: CreatureSex;
  generation: number;
  isPlayerOffspring: boolean;
  timeRemaining: number;
}

export interface PingBeacon {
  x: number;
  y: number;
  z: number;
  remaining: number;
  duration: number;
}

export interface GeneticsSummary {
  totalBirths: number;
  totalMutations: number;
  maxGeneration: number;
  avgGeneration: number;
  avgHerbivoreSpeed: number;
  avgHerbivoreSize: number;
  avgHerbivoreVision: number;
  avgCarnivoreSpeed: number;
  avgCarnivoreSize: number;
  avgCarnivoreVision: number;
}

export interface GenerationMetrics {
  generation: number;
  sampleCount: number;
  avgSpeedGene: number;
  avgSizeGene: number;
  avgVisionGene: number;
  avgEfficiencyGene: number;
  avgFitness: number;
}

export interface TraitDistribution {
  speedLow: number;
  speedMid: number;
  speedHigh: number;
  sizeSmall: number;
  sizeMid: number;
  sizeLarge: number;
  effLow: number;
  effMid: number;
  effHigh: number;
  escapeCounts: Record<EscapeStyle, number>;
}

export interface SpeciesEvolutionStats {
  speciesKind: string;
  name: string;
  trophic: 'herbivore' | 'carnivore';
  badgeColor: string;
  aliveCount: number;
  peakCount: number;
  maxGeneration: number;
  avgFitness: number;
  speedDeltaPct: number;
  sizeDeltaPct: number;
  extinct: boolean;
}

export interface LineageSummary {
  lineageId: number;
  speciesName: string;
  badgeColor: string;
  livingCount: number;
  totalMembers: number;
  maxGeneration: number;
  avgFitness: number;
}

export interface ExtinctionRecord {
  id: string;
  name: string;
  kind: 'species' | 'lineage';
  badgeColor: string;
  elapsedTime: number;
  dayNumber: number;
  peakCount: number;
  maxGeneration: number;
}

export interface NeuralStats {
  avgCautionBias: number;
  avgForageBias: number;
  avgEffortBias: number;
  avgSynapticStrength: number;
  decisionBreakdown: Record<string, number>;
}

export interface EvolutionReport {
  geneticDiversity: number; // 0..1
  avgFitness: number;
  activeSpeciesCount: number;
  activeLineageCount: number;
  environmentalPressure: string;
  baselineGen: GenerationMetrics | null;
  latestGen: GenerationMetrics | null;
  generationHistory: GenerationMetrics[];
  traitDistribution: TraitDistribution;
  speciesBreakdown: SpeciesEvolutionStats[];
  topLineages: LineageSummary[];
  extinctions: ExtinctionRecord[];
  neuralStats: NeuralStats;
}

export interface NearbyAnimalInfo {
  id: number;
  name: string;
  sex: CreatureSex;
  type: 'herbivore' | 'carnivore';
  generation: number;
  distance: number;
  badgeColor: string;
  canMateWith: boolean;
  readyToMate: boolean;
  attraction: number;
  exposed?: boolean;
}

export interface HoveredAnimalInfo {
  id: number;
  name: string;
  sex: CreatureSex;
  type: 'herbivore' | 'carnivore';
  generation: number;
  health: number;
  maxHealth: number;
  badgeColor: string;
  brainDecision: string;
  brainForage: number;
  brainCaution: number;
  brainEffort: number;
}

export interface PossessedSnapshot {
  id: number;
  type: 'herbivore' | 'carnivore';
  locomotion: CreatureLocomotion;
  sex: CreatureSex;
  speciesName: string;
  courtshipLabel: string;
  courtshipActive: boolean;
  pregnantPct: number;
  partnerPregnantPct: number;
  mateAttracted: boolean;
  badgeColor: string;
  generation: number;
  age: number;
  offspringCount: number;
  livingOffspringCount: number;
  deathCause: string | null;
  nearbyAnimal: NearbyAnimalInfo | null;
  energy: number;
  maxEnergy: number;
  health: number;
  maxHealth: number;
  injured: boolean;
  camouflaged: boolean;
  sleeping: boolean;
  drinking: boolean;
  hunger: number;
  thirst: number;
  state: BehaviorState;
  alive: boolean;
  score: number;
  escapeStyle: EscapeStyle;
  dashActive: boolean;
  dashCooldown: number;
  brainDecision: string;
  carryingKill: boolean;
  nearCarcass: boolean;
  hasFamilyNearby: boolean;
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
  hoveredAnimal: HoveredAnimalInfo | null;
  ecosystemAliveSeconds: number;
  ecosystemExtinct: boolean;
  genetics: GeneticsSummary;
  evolution: EvolutionReport;
  recentBirth: BirthNotice | null;
}
