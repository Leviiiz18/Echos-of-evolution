import type { SpeciesKind } from '../entities/SpeciesCatalog';
import type { Genome } from '../genetics/Genome';
import type { BiomeId } from './world';

export type OrganismType = 'plant' | 'herbivore' | 'carnivore';

export type CreatureLocomotion = 'land' | 'amphibious' | 'fish' | 'bird';

export type CreatureSex = 'male' | 'female';

export type CourtshipKind =
  | 'prance_display'
  | 'bugle_rut'
  | 'whistle_trail'
  | 'horn_strut'
  | 'howl_playbow'
  | 'yowl_scrape'
  | 'call_roll'
  | 'duet_trot';

export type EscapeStyle =
  | 'swift_dash'
  | 'zigzag_sprint'
  | 'gallop_boost'
  | 'evasive_veer';

export type BehaviorState =
  | 'available'
  | 'regrowing'
  | 'wander'
  | 'seekFood'
  | 'graze'
  | 'drink'
  | 'flee'
  | 'hunt'
  | 'mate'
  | 'sleep'
  | 'perch'
  | 'dive'
  | 'rest';

export interface SpatialItem {
  id: number;
  x: number;
  z: number;
}

export interface PlantEntity extends SpatialItem {
  type: 'plant';
  y: number;
  energyValue: number;
  available: boolean;
  regrowTimer: number;
  regrowDuration: number;
  scale: number;
  rotationY: number;
  biome: BiomeId;
}

export interface CreatureEntity extends SpatialItem {
  type: 'herbivore' | 'carnivore';
  locomotion: CreatureLocomotion;
  y: number;
  vx: number;
  vz: number;
  heading: number;
  energy: number;
  maxEnergy: number;
  health: number;
  maxHealth: number;
  hunger: number;
  thirst: number;
  speed: number;
  maxSpeed: number;
  turnRate: number;
  visionRange: number;
  catchRadius: number;
  basalDrain: number;
  moveDrain: number;
  hungerRate: number;
  state: BehaviorState;
  wanderAngle: number;
  targetId: number | null;
  alive: boolean;
  age: number;
  stridePhase: number;
  playerControlled: boolean;
  homeBiome: BiomeId;
  dashTimer: number;
  dashCooldown: number;
  hasteTimer: number;
  hasteCooldown: number;
  recoveryTimer: number;
  injuredTimer: number;
  regenDelayTimer: number;
  biteCooldown: number;
  grazingProgress: number;
  grazingPlantId: number | null;
  camouflaged: boolean;
  sleepSiteId: number | null;
  sleepTimer: number;
  sex: CreatureSex;
  courtshipTimer: number;
  courtshipCooldown: number;
  attractionProgress: number;
  attractedById: number | null;
  pregnantTimer: number;
  pregnantDuration: number;
  pendingMateGenome: Genome | null;
  pendingMateId: number | null;
  altVelY: number;
  targetAltitude: number;
  burrowed: boolean;
  burrowTimer: number;
  burrowX: number;
  burrowZ: number;
  packId: number;
  territoryX: number;
  territoryZ: number;
  escapeStyle: EscapeStyle;
  escapeDirSign: number;
  // Phase 2 & 3: Genetics, Reproduction & Lineages
  speciesKind: SpeciesKind;
  speciesName: string;
  genome: Genome;
  generation: number;
  lineageId: number;
  parentIds: [number, number] | null;
  offspringCount: number;
  mateId: number | null;
  dispersed: boolean;
  carryingCarcassId: number | null;
  reproCooldown: number;
  reproThresholdRatio: number;
  maturityAge: number;
  maxLifespan: number;
  growthScale: number;
  fitness: number;
  deathCause: string | null;
  // Phase 4: Neural brain outputs & decision label
  brainDecision: string;
  brainExplore: number;
  brainForage: number;
  brainCaution: number;
  brainEffort: number;
}

export interface TreeObstacle extends SpatialItem {
  y: number;
  radius: number;
  scale: number;
  rotationY: number;
  biome: BiomeId;
  colorVariation: number;
  isWillow?: boolean;
}

export interface LilyPadProp {
  x: number;
  z: number;
  scale: number;
  rotationY: number;
  hasFlower: boolean;
}

export interface RoadCritterProp {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotationY: number;
  kind: 'beetle' | 'lizard' | 'burrow';
}

export interface RockProp {
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  rotationY: number;
  biome: BiomeId;
  tint: number;
}

export interface GrassProp {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotationY: number;
  tint: number;
  biome: BiomeId;
  isTall: boolean;
}

export interface SleepSite extends SpatialItem {
  y: number;
  radius: number;
  biome: BiomeId;
  kind: 'grove' | 'den' | 'cave' | 'tree_shade' | 'mudbank' | 'nest';
}

export interface BloodDroplet {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
}

export interface CarcassEntity extends SpatialItem {
  y: number;
  heading: number;
  type: 'herbivore' | 'carnivore';
  speciesKind: SpeciesKind;
  coatHueShift: number;
  scale: number;
  nutrition: number;
  maxNutrition: number;
  carrierId: number | null;
  decayTimer: number;
}
