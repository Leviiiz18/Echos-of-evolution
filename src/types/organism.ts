export type OrganismType = 'plant' | 'herbivore' | 'carnivore';

export type BehaviorState =
  | 'available'
  | 'regrowing'
  | 'wander'
  | 'seekFood'
  | 'flee'
  | 'hunt'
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
}

export interface CreatureEntity extends SpatialItem {
  type: 'herbivore' | 'carnivore';
  y: number;
  vx: number;
  vz: number;
  heading: number;
  energy: number;
  maxEnergy: number;
  hunger: number;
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
}

export interface TreeObstacle extends SpatialItem {
  y: number;
  radius: number;
  scale: number;
  rotationY: number;
}

export interface RockProp {
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  rotationY: number;
}

export interface GrassProp {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotationY: number;
  tint: number;
}
