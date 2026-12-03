import type { SeededRandom } from '../engine/Random';
import type { SpatialGrid } from '../engine/SpatialGrid';
import {
  BRAIN_INPUT_COUNT,
  evaluateBrain,
  type BrainEvaluation,
} from '../genetics/NeuralBrain';
import type {
  CarcassEntity,
  CreatureEntity,
  PlantEntity,
  SleepSite,
  SpatialItem,
} from '../types/organism';
import type { PingBeacon } from '../types/simulation';

export interface InteractionCounters {
  eatenPlants: number;
  preyCaught: number;
  playerScored: number;
  kills?: { prey: CreatureEntity; killer: CreatureEntity }[];
  bloodHits?: { x: number; y: number; z: number }[];
}

export interface SteeringIntent {
  desiredHeading: number;
  targetSpeed: number;
}

export interface NeuralEnvCue {
  climateStress: number; // 0..1
  nightFactor?: number;  // 0..1
  elapsedTime?: number;
  sleepSiteGrid?: SpatialGrid<SleepSite> | null;
  waterSpotGrid?: SpatialGrid<SpatialItem> | null;
  swimSpotGrid?: SpatialGrid<SpatialItem> | null;
  isInTallGrass?: ((x: number, z: number) => boolean) | null;
  onNeedDen?: ((creature: CreatureEntity) => SleepSite | null) | null;
  carcassGrid?: SpatialGrid<CarcassEntity> | null;
  findCarcassById?: ((id: number) => CarcassEntity | null) | null;
  dropCarcassAt?: ((carcass: CarcassEntity, x: number, z: number) => void) | null;
  findHungryFamily?: ((hunter: CreatureEntity) => CreatureEntity | null) | null;
}

const DEFAULT_ENV_CUE: NeuralEnvCue = { climateStress: 0.1 };
const GRAZE_DURATION_SECONDS = 2.2;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Evaluates sensory queries, 8->6->4 evolving neural network decisions,
 * timed grazing, lakeside drinking, distributed herd regrouping, pack hunting,
 * and fallen-carcass delivery.
 */
export class InteractionSystem {
  private readonly nearbyPackmates: CreatureEntity[] = [];
  private readonly nearbyHerds: CreatureEntity[] = [];
  private readonly nearbyPlants: PlantEntity[] = [];
  private readonly sensoryScratch = new Float32Array(BRAIN_INPUT_COUNT);
  private readonly brainOut: BrainEvaluation = {
    explore: 0,
    forage: 0,
    caution: 0,
    effort: 0,
  };

  evaluateHerbivore(
    herbivore: CreatureEntity,
    plantGrid: SpatialGrid<PlantEntity>,
    herbivoreGrid: SpatialGrid<CreatureEntity>,
    carnivoreGrid: SpatialGrid<CreatureEntity>,
    ping: PingBeacon | null,
    rng: SeededRandom,
    dt: number,
    counters: InteractionCounters,
    envCue: NeuralEnvCue = DEFAULT_ENV_CUE
  ): SteeringIntent {
    if (herbivore.dashTimer > 0) {
      herbivore.dashTimer = Math.max(0, herbivore.dashTimer - dt);
    }
    if (herbivore.dashCooldown > 0) {
      herbivore.dashCooldown = Math.max(0, herbivore.dashCooldown - dt);
    }
    if (herbivore.injuredTimer > 0) {
      herbivore.injuredTimer = Math.max(0, herbivore.injuredTimer - dt);
    }

    if (herbivore.locomotion === 'fish') {
      return this.evaluateFish(herbivore, carnivoreGrid, rng, dt, envCue);
    }
    if (herbivore.locomotion === 'bird') {
      return this.evaluateBird(
        herbivore,
        plantGrid,
        herbivoreGrid,
        carnivoreGrid,
        rng,
        dt,
        counters,
        envCue
      );
    }
    if (herbivore.speciesKind === 'steppe_rodent') {
      return this.evaluateSteppeRodent(
        herbivore,
        plantGrid,
        carnivoreGrid,
        rng,
        dt,
        counters
      );
    }

    // 1. Sensory queries for neural brain (camouflaged hunters in tall grass are harder to spot)
    const camoDetectRadius = herbivore.visionRange * 0.42;
    const camoDetectSq = camoDetectRadius * camoDetectRadius;
    const nearestThreat = carnivoreGrid.findNearest(
      herbivore.x,
      herbivore.z,
      herbivore.visionRange,
      (c) => {
        if (!c.alive || c.locomotion === 'bird') return false;
        if (!c.camouflaged) return true;
        const dx = c.x - herbivore.x;
        const dz = c.z - herbivore.z;
        return dx * dx + dz * dz <= camoDetectSq;
      }
    );
    herbivoreGrid.queryRadius(herbivore.x, herbivore.z, 26, this.nearbyHerds);

    // Choose an uncrowded bush/grass patch so the herd fans out instead of all crowding 1 plant
    let chosenPlant: PlantEntity | null = null;
    let chosenPlantDistSq = Infinity;
    let bestPlantScore = Infinity;
    plantGrid.queryRadius(
      herbivore.x,
      herbivore.z,
      herbivore.visionRange,
      this.nearbyPlants
    );
    for (let i = 0; i < this.nearbyPlants.length; i++) {
      const p = this.nearbyPlants[i];
      if (!p.available) continue;
      const dSq = (p.x - herbivore.x) ** 2 + (p.z - herbivore.z) ** 2;
      let penalty = 0;
      for (let j = 0; j < this.nearbyHerds.length; j++) {
        const other = this.nearbyHerds[j];
        if (!other.alive || other.id === herbivore.id) continue;
        if (other.grazingPlantId === p.id || other.targetId === p.id) {
          penalty += 18 * 18;
        } else {
          const pdSq = (other.x - p.x) ** 2 + (other.z - p.z) ** 2;
          if (pdSq < 2.8 * 2.8) penalty += 10 * 10;
        }
      }
      const score = dSq + penalty;
      if (score < bestPlantScore) {
        bestPlantScore = score;
        chosenPlant = p;
        chosenPlantDistSq = dSq;
      }
    }
    const nearestPlant = chosenPlant
      ? { item: chosenPlant, distanceSq: chosenPlantDistSq }
      : null;

    let herdAllies = 0;
    let mateNearScore = 0;
    for (let i = 0; i < this.nearbyHerds.length; i++) {
      const other = this.nearbyHerds[i];
      if (!other.alive || other.id === herbivore.id) continue;
      herdAllies++;
      if (other.age >= other.maturityAge && other.reproCooldown <= 0) {
        mateNearScore = 0.85;
      }
    }

    const hungerNorm = clamp(herbivore.hunger / 100, 0, 1);
    const energyNorm = clamp(herbivore.energy / herbivore.maxEnergy, 0, 1);
    const threatDistRatio = nearestThreat
      ? Math.sqrt(nearestThreat.distanceSq) / Math.max(1, herbivore.visionRange)
      : 1;
    const foodProx = nearestPlant
      ? 1 - Math.sqrt(nearestPlant.distanceSq) / Math.max(1, herbivore.visionRange)
      : 0;

    this.sensoryScratch[0] = hungerNorm;
    this.sensoryScratch[1] = energyNorm;
    this.sensoryScratch[2] = clamp(herbivore.health / herbivore.maxHealth, 0, 1);
    this.sensoryScratch[3] = nearestThreat ? clamp(1 - threatDistRatio, 0, 1) : 0;
    this.sensoryScratch[4] = clamp(foodProx, 0, 1);
    this.sensoryScratch[5] = mateNearScore;
    this.sensoryScratch[6] = clamp(envCue.climateStress, 0, 1);
    this.sensoryScratch[7] = Math.min(1, herdAllies / 5);

    evaluateBrain(herbivore.genome.brainWeights, this.sensoryScratch, this.brainOut);
    herbivore.brainExplore = this.brainOut.explore;
    herbivore.brainForage = this.brainOut.forage;
    herbivore.brainCaution = this.brainOut.caution;
    herbivore.brainEffort = this.brainOut.effort;

    const boldHungryHoldout =
      nearestThreat !== null &&
      threatDistRatio > 0.68 &&
      hungerNorm > 0.72 &&
      this.brainOut.caution < -0.18 &&
      this.brainOut.forage > 0.2;

    if (nearestThreat && !boldHungryHoldout) {
      // Interrupt grazing & sleeping immediately when predator threat triggers neural flee
      herbivore.grazingProgress = 0;
      herbivore.grazingPlantId = null;
      herbivore.sleepSiteId = null;

      const threat = nearestThreat.item;
      herbivore.state = 'flee';
      herbivore.targetId = threat.id;
      const awayX = herbivore.x - threat.x;
      const awayZ = herbivore.z - threat.z;
      const awayHeading = Math.atan2(awayX, awayZ);

      // If recently bitten/damaged, walk very slowly while injured before resuming run
      if (herbivore.injuredTimer > 0) {
        herbivore.dashTimer = 0;
        herbivore.brainDecision = 'Injured Limp';
        return {
          desiredHeading: awayHeading,
          targetSpeed: herbivore.maxSpeed * 0.42,
        };
      }

      // Angle-aware escape modulated by evolved caution & effort genes/synapses
      const threatDirX = Math.sin(threat.heading);
      const threatDirZ = Math.cos(threat.heading);
      const cross = threatDirX * awayZ - threatDirZ * awayX;
      const smartCutSign = cross >= 0 ? 1 : -1;

      const distSq = nearestThreat.distanceSq;
      const threatDashing = threat.dashTimer > 0;
      const hasStamina = herbivore.energy > herbivore.maxEnergy * 0.2;
      const cautionDistMult = clamp(1 + this.brainOut.caution * 0.24, 0.78, 1.3);
      const cutBias = clamp(1 + this.brainOut.caution * 0.18, 0.82, 1.24);
      const effortBoost = clamp(0.94 + this.brainOut.effort * 0.14, 0.84, 1.14);

      let escapeHeading = awayHeading;
      let speedMult = (hasStamina ? 1.02 : 0.92) * effortBoost;

      if (herbivore.escapeStyle === 'swift_dash') {
        const triggerDist = (threatDashing ? 14.5 : 11.5) * cautionDistMult;
        if (
          distSq <= triggerDist * triggerDist &&
          herbivore.dashTimer <= 0 &&
          herbivore.dashCooldown <= 0 &&
          hasStamina
        ) {
          herbivore.dashTimer = 0.95;
          herbivore.dashCooldown = 4.4;
          herbivore.escapeDirSign = smartCutSign;
        }

        if (herbivore.dashTimer > 0) {
          escapeHeading = awayHeading + herbivore.escapeDirSign * 0.95 * cutBias;
          speedMult = 1.48 * effortBoost;
        } else if (distSq < 15 * 15) {
          escapeHeading = awayHeading + smartCutSign * 0.34 * cutBias;
        }
      } else if (herbivore.escapeStyle === 'zigzag_sprint') {
        const triggerDist = 11.5 * cautionDistMult;
        if (
          distSq <= triggerDist * triggerDist &&
          herbivore.dashTimer <= 0 &&
          herbivore.dashCooldown <= 0 &&
          hasStamina
        ) {
          herbivore.dashTimer = 0.65;
          herbivore.dashCooldown = 3.4;
          herbivore.escapeDirSign = -herbivore.escapeDirSign;
        }
        const phaseFlip = Math.floor(herbivore.age * 1.25) % 2 === 0 ? 1 : -1;
        const cutSign =
          herbivore.dashTimer > 0
            ? herbivore.escapeDirSign
            : phaseFlip * smartCutSign;
        escapeHeading =
          awayHeading + cutSign * (herbivore.dashTimer > 0 ? 0.85 : 0.62) * cutBias;
        speedMult = (herbivore.dashTimer > 0 ? 1.38 : 1.04) * effortBoost;
      } else if (herbivore.escapeStyle === 'gallop_boost') {
        const triggerDist = 17 * cautionDistMult;
        if (
          distSq <= triggerDist * triggerDist &&
          herbivore.dashTimer <= 0 &&
          herbivore.dashCooldown <= 0 &&
          hasStamina
        ) {
          herbivore.dashTimer = 1.35;
          herbivore.dashCooldown = 5.0;
          herbivore.escapeDirSign = smartCutSign;
        }
        escapeHeading =
          awayHeading +
          (herbivore.dashTimer > 0
            ? smartCutSign * 0.32
            : 0.14 * smartCutSign) *
            cutBias;
        speedMult = (herbivore.dashTimer > 0 ? 1.34 : 1.03) * effortBoost;
      } else {
        const triggerDist = 12 * cautionDistMult;
        if (
          distSq <= triggerDist * triggerDist &&
          herbivore.dashTimer <= 0 &&
          herbivore.dashCooldown <= 0 &&
          hasStamina
        ) {
          herbivore.dashTimer = 0.85;
          herbivore.dashCooldown = 4.2;
          herbivore.escapeDirSign = smartCutSign;
        }
        escapeHeading =
          awayHeading +
          (herbivore.dashTimer > 0
            ? herbivore.escapeDirSign * 1.05
            : smartCutSign * 0.45) *
            cutBias;
        speedMult = (herbivore.dashTimer > 0 ? 1.42 : 1.02) * effortBoost;
      }

      herbivore.brainDecision =
        herbivore.dashTimer > 0 ? 'Sprint Escape' : 'Evasive Flee';
      return {
        desiredHeading: escapeHeading,
        targetSpeed: herbivore.maxSpeed * speedMult,
      };
    }

    const effortCruise = clamp(
      0.86 +
        this.brainOut.effort * 0.2 -
        (envCue.climateStress > 0.5 && this.brainOut.caution > 0.1 ? 0.1 : 0),
      0.72,
      1.16
    );

    // 2. Hydration priority when genuinely thirsty: seek nearest river/lake shore to drink
    if (herbivore.thirst >= 58 || (herbivore.state === 'drink' && herbivore.thirst > 12)) {
      const drinkIntent = this.evaluateDrinkIntent(herbivore, envCue, dt);
      if (drinkIntent) {
        herbivore.grazingProgress = 0;
        herbivore.grazingPlantId = null;
        return drinkIntent;
      }
    }

    // 3. Foraging check modulated by neural forage drive & effort
    const forageDrive =
      hungerNorm * 0.82 +
      (1 - energyNorm) * 0.42 +
      this.brainOut.forage * 0.28;
    const needsFood =
      forageDrive > 0.14 ||
      herbivore.hunger > 14 ||
      herbivore.energy < herbivore.maxEnergy * 0.92 ||
      herbivore.grazingPlantId !== null;

    if (needsFood && nearestPlant) {
      const plant = nearestPlant.item;
      const catchSq = herbivore.catchRadius * herbivore.catchRadius;
      if (nearestPlant.distanceSq <= catchSq) {
        this.grazePlantStep(herbivore, plant, dt, counters);
        herbivore.brainDecision = 'Graze Bush';
        return {
          desiredHeading: Math.atan2(
            plant.x - herbivore.x,
            plant.z - herbivore.z
          ),
          targetSpeed: 0,
        };
      }

      herbivore.grazingProgress = 0;
      herbivore.grazingPlantId = null;
      herbivore.state = 'seekFood';
      herbivore.targetId = plant.id;
      herbivore.brainDecision = 'Forage Food';
      return {
        desiredHeading: Math.atan2(
          plant.x - herbivore.x,
          plant.z - herbivore.z
        ),
        targetSpeed:
          herbivore.maxSpeed *
          (herbivore.injuredTimer > 0 ? 0.45 : 0.82 * effortCruise),
      };
    }

    herbivore.grazingProgress = 0;
    herbivore.grazingPlantId = null;

    // 3b. Keeper herd-lure ping attraction
    if (ping && ping.remaining > 0) {
      const dx = ping.x - herbivore.x;
      const dz = ping.z - herbivore.z;
      const distSq = dx * dx + dz * dz;
      if (distSq > 16 && distSq < 110 * 110) {
        herbivore.state = 'seekFood';
        herbivore.targetId = null;
        herbivore.brainDecision = 'Follow Lure';
        return {
          desiredHeading: Math.atan2(dx, dz),
          targetSpeed:
            herbivore.maxSpeed * (herbivore.injuredTimer > 0 ? 0.45 : 0.72),
        };
      }
    }

    // 4. Seek nearest sleeping grove/den when wounded, tired, or at night
    const nightFactor = envCue.nightFactor ?? 0;
    const minSleepMet = herbivore.sleepTimer >= 6.0;
    const needsSleep =
      herbivore.injuredTimer <= 0 &&
      hungerNorm < 0.72 &&
      (herbivore.health < herbivore.maxHealth * 0.78 ||
        energyNorm < 0.38 ||
        (nightFactor > 0.45 && energyNorm < 0.85) ||
        (herbivore.state === 'sleep' && !minSleepMet));

    if (needsSleep && envCue.sleepSiteGrid) {
      const doneSleeping =
        herbivore.state === 'sleep' &&
        minSleepMet &&
        herbivore.health >= herbivore.maxHealth * 0.96 &&
        energyNorm >= 0.86 &&
        nightFactor < 0.35;

      if (!doneSleeping) {
        let nearestSite =
          envCue.sleepSiteGrid.findNearest(
            herbivore.x,
            herbivore.z,
            82,
            (s) =>
              s.kind === 'tree_shade' ||
              s.kind === 'grove' ||
              s.kind === 'cave'
          )?.item ?? null;
        if (!nearestSite && envCue.onNeedDen) {
          nearestSite = envCue.onNeedDen(herbivore);
        }
        if (nearestSite) {
          const dx = nearestSite.x - herbivore.x;
          const dz = nearestSite.z - herbivore.z;
          const distSq = dx * dx + dz * dz;
          const restRadiusSq = (nearestSite.radius * 0.92) ** 2;
          if (distSq <= restRadiusSq) {
            herbivore.state = 'sleep';
            herbivore.sleepTimer += dt;
            herbivore.sleepSiteId = nearestSite.id;
            herbivore.targetId = nearestSite.id;
            herbivore.brainDecision = 'Sleeping';
            return {
              desiredHeading: herbivore.heading,
              targetSpeed: 0,
            };
          }

          herbivore.state = 'rest';
          herbivore.sleepTimer = 0;
          herbivore.sleepSiteId = null;
          herbivore.targetId = nearestSite.id;
          herbivore.brainDecision = 'Seek Bed';
          return {
            desiredHeading: Math.atan2(dx, dz),
            targetSpeed: herbivore.maxSpeed * 0.65,
          };
        }
      }
    }
    herbivore.sleepTimer = 0;
    herbivore.sleepSiteId = null;

    // 5. Evenly distributed herd foraging + periodic herd regrouping
    if (
      energyNorm < 0.48 &&
      hungerNorm < 0.52 &&
      this.brainOut.explore < -0.15 &&
      herbivore.injuredTimer <= 0
    ) {
      herbivore.state = 'rest';
      herbivore.targetId = null;
      herbivore.brainDecision = 'Conserve Energy';
      herbivore.wanderAngle += rng.range(-0.6, 0.6) * dt;
      return {
        desiredHeading: herbivore.wanderAngle,
        targetSpeed: herbivore.maxSpeed * 0.2,
      };
    }

    herbivore.state = 'wander';
    herbivore.targetId = null;
    herbivore.wanderAngle += rng.range(-1.4, 1.4) * dt;

    // Cyclic herd rhythm: spread evenly across meadows while grazing, then periodically regroup
    const herdPhase = Math.sin(
      (envCue.elapsedTime ?? 0) * 0.085 + herbivore.speciesKind.length * 0.7
    );
    const regroupNow = herdPhase > 0.45 || nightFactor > 0.48;

    let spreadX = 0;
    let spreadZ = 0;
    let groupSumX = 0;
    let groupSumZ = 0;
    let sameSpeciesNear = 0;

    for (let i = 0; i < this.nearbyHerds.length; i++) {
      const other = this.nearbyHerds[i];
      if (
        !other.alive ||
        other.id === herbivore.id ||
        other.speciesKind !== herbivore.speciesKind
      ) {
        continue;
      }
      sameSpeciesNear++;
      groupSumX += other.x;
      groupSumZ += other.z;
      const dx = herbivore.x - other.x;
      const dz = herbivore.z - other.z;
      const dSq = dx * dx + dz * dz;
      const desiredSpacing = regroupNow ? 5.2 : 11.5;
      if (dSq > 0.001 && dSq < desiredSpacing * desiredSpacing) {
        const d = Math.sqrt(dSq);
        const w = (desiredSpacing - d) / desiredSpacing;
        spreadX += (dx / d) * w;
        spreadZ += (dz / d) * w;
      }
    }

    if (regroupNow && sameSpeciesNear > 0) {
      const cx = groupSumX / sameSpeciesNear;
      const cz = groupSumZ / sameSpeciesNear;
      const cdx = cx - herbivore.x;
      const cdz = cz - herbivore.z;
      const cDistSq = cdx * cdx + cdz * cdz;
      if (cDistSq > 9.5 * 9.5) {
        const groupHeading = Math.atan2(cdx, cdz);
        const bx =
          Math.sin(herbivore.wanderAngle) * 0.48 +
          Math.sin(groupHeading) * 0.52 +
          spreadX * 0.35;
        const bz =
          Math.cos(herbivore.wanderAngle) * 0.48 +
          Math.cos(groupHeading) * 0.52 +
          spreadZ * 0.35;
        herbivore.wanderAngle = Math.atan2(bx, bz);
        herbivore.brainDecision = 'Herd Regroup';
        return {
          desiredHeading: herbivore.wanderAngle,
          targetSpeed: herbivore.maxSpeed * 0.62 * effortCruise,
        };
      }
    } else if (Math.hypot(spreadX, spreadZ) > 0.08) {
      const bx = Math.sin(herbivore.wanderAngle) * 0.65 + spreadX * 0.55;
      const bz = Math.cos(herbivore.wanderAngle) * 0.65 + spreadZ * 0.55;
      herbivore.wanderAngle = Math.atan2(bx, bz);
      herbivore.brainDecision = 'Spread Graze';
      return {
        desiredHeading: herbivore.wanderAngle,
        targetSpeed: herbivore.maxSpeed * 0.56 * effortCruise,
      };
    }

    herbivore.brainDecision = 'Explore';
    return {
      desiredHeading: herbivore.wanderAngle,
      targetSpeed:
        herbivore.maxSpeed *
        (herbivore.injuredTimer > 0 ? 0.42 : 0.54 * effortCruise),
    };
  }

  evaluateCarnivore(
    carnivore: CreatureEntity,
    herbivoreGrid: SpatialGrid<CreatureEntity>,
    carnivoreGrid: SpatialGrid<CreatureEntity>,
    rng: SeededRandom,
    dt: number,
    counters: InteractionCounters,
    envCue: NeuralEnvCue = DEFAULT_ENV_CUE
  ): SteeringIntent {
    const wasPouncing = carnivore.dashTimer > 0;
    if (carnivore.dashTimer > 0) {
      carnivore.dashTimer = Math.max(0, carnivore.dashTimer - dt);
      if (wasPouncing && carnivore.dashTimer === 0) {
        carnivore.recoveryTimer = 0.4;
      }
    }
    if (carnivore.dashCooldown > 0) {
      carnivore.dashCooldown = Math.max(0, carnivore.dashCooldown - dt);
    }
    if (carnivore.hasteTimer > 0) {
      carnivore.hasteTimer = Math.max(0, carnivore.hasteTimer - dt);
    }
    if (carnivore.hasteCooldown > 0) {
      carnivore.hasteCooldown = Math.max(0, carnivore.hasteCooldown - dt);
    }
    if (carnivore.recoveryTimer > 0) {
      carnivore.recoveryTimer = Math.max(0, carnivore.recoveryTimer - dt);
    }
    if (carnivore.biteCooldown > 0) {
      carnivore.biteCooldown = Math.max(0, carnivore.biteCooldown - dt);
    }

    if (carnivore.locomotion === 'bird') {
      return this.evaluateBird(
        carnivore,
        null as unknown as SpatialGrid<PlantEntity>,
        herbivoreGrid,
        carnivoreGrid,
        rng,
        dt,
        counters,
        envCue
      );
    }

    const inTallGrass =
      envCue.isInTallGrass?.(carnivore.x, carnivore.z) ?? false;
    carnivore.camouflaged =
      inTallGrass &&
      carnivore.dashTimer <= 0 &&
      carnivore.recoveryTimer <= 0 &&
      carnivore.state !== 'sleep';

    const isCroc = carnivore.locomotion === 'amphibious';
    const isSolitaryHabitat =
      isCroc ||
      carnivore.homeBiome === 'rainforest' ||
      carnivore.homeBiome === 'desert';
    const packRadius = isSolitaryHabitat ? 22 : 44;
    carnivoreGrid.queryRadius(
      carnivore.x,
      carnivore.z,
      packRadius,
      this.nearbyPackmates
    );

    // Check closest rival-pack hunter & pack allies
    let nearestRival: CreatureEntity | null = null;
    let nearestRivalDistSq = 32 * 32;
    let packAllyCount = 0;
    let carnMateNear = 0;
    for (let i = 0; i < this.nearbyPackmates.length; i++) {
      const other = this.nearbyPackmates[i];
      if (!other.alive || other.id === carnivore.id) continue;
      if (other.packId === carnivore.packId) {
        packAllyCount++;
        if (other.age >= other.maturityAge && other.reproCooldown <= 0) {
          carnMateNear = 0.85;
        }
        continue;
      }
      const dx = other.x - carnivore.x;
      const dz = other.z - carnivore.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < nearestRivalDistSq) {
        nearestRivalDistSq = dSq;
        nearestRival = other;
      }
    }

    // Remove non-lethal cap on territorial snap; rival carnivore encounters can escalate into full hunts
    if (nearestRival && nearestRivalDistSq <= 2.6 * 2.6 && carnivore.biteCooldown <= 0) {
      this.bitePrey(carnivore, nearestRival, counters, this.nearbyPackmates);
    }

    // Direct prey sensory scan + brain evaluation
    const directPrey = herbivoreGrid.findNearest(
      carnivore.x,
      carnivore.z,
      carnivore.visionRange,
      (h) => {
        if (!h.alive || h.locomotion === 'bird' || h.burrowed) return false;
        if (!isCroc && h.locomotion === 'fish') return false;
        if (isCroc && h.locomotion === 'land') {
          // Crocodiles ambush land prey near water edges
          return (h.x - carnivore.x) ** 2 + (h.z - carnivore.z) ** 2 <= 22 * 22;
        }
        return true;
      }
    );
    const carnHungerNorm = clamp(carnivore.hunger / 100, 0, 1);
    const carnEnergyNorm = clamp(carnivore.energy / carnivore.maxEnergy, 0, 1);
    const rivalProx = nearestRival
      ? clamp(1 - Math.sqrt(nearestRivalDistSq) / 32, 0, 1)
      : 0;
    const directPreyProx = directPrey
      ? clamp(
          1 - Math.sqrt(directPrey.distanceSq) / Math.max(1, carnivore.visionRange),
          0,
          1
        )
      : 0;

    this.sensoryScratch[0] = carnHungerNorm;
    this.sensoryScratch[1] = carnEnergyNorm;
    this.sensoryScratch[2] = clamp(carnivore.health / carnivore.maxHealth, 0, 1);
    this.sensoryScratch[3] = rivalProx;
    this.sensoryScratch[4] = directPreyProx;
    this.sensoryScratch[5] = carnMateNear;
    this.sensoryScratch[6] = clamp(envCue.climateStress, 0, 1);
    this.sensoryScratch[7] = Math.min(1, packAllyCount / 4);

    evaluateBrain(carnivore.genome.brainWeights, this.sensoryScratch, this.brainOut);
    carnivore.brainExplore = this.brainOut.explore;
    carnivore.brainForage = this.brainOut.forage;
    carnivore.brainCaution = this.brainOut.caution;
    carnivore.brainEffort = this.brainOut.effort;

    // Satiation, sleeping & energy-conservation threshold
    const nightFactor = envCue.nightFactor ?? 0;
    const hungerSatiateLimit = 22 - this.brainOut.forage * 6;
    const energyRestFloor = 0.78 - this.brainOut.effort * 0.08;
    const isSatiated =
      carnivore.hunger < hungerSatiateLimit && carnEnergyNorm > energyRestFloor;

    const minCarnSleepMet = carnivore.sleepTimer >= 6.5;
    const needsSleep =
      carnivore.hunger < 76 &&
      (carnivore.health < carnivore.maxHealth * 0.74 ||
        carnEnergyNorm < 0.36 ||
        (isSatiated && (nightFactor > 0.45 || carnEnergyNorm < 0.86)) ||
        (carnivore.state === 'sleep' &&
          carnivore.hunger < 65 &&
          (!minCarnSleepMet ||
            !(carnivore.health >= carnivore.maxHealth * 0.96 &&
              carnEnergyNorm >= 0.86 &&
              nightFactor < 0.35))));

    if (needsSleep && (!directPrey || directPrey.distanceSq > 16 * 16 || isSatiated) && envCue.sleepSiteGrid) {
      let nearestSite =
        envCue.sleepSiteGrid.findNearest(
          carnivore.x,
          carnivore.z,
          82,
          (s) =>
            isCroc
              ? s.kind === 'mudbank' || s.kind === 'grove'
              : s.kind === 'cave' || s.kind === 'den' || s.kind === 'tree_shade'
        )?.item ?? null;
      if (!nearestSite && envCue.onNeedDen) {
        nearestSite = envCue.onNeedDen(carnivore);
      }
      if (nearestSite) {
        const dx = nearestSite.x - carnivore.x;
        const dz = nearestSite.z - carnivore.z;
        const distSq = dx * dx + dz * dz;
        const restRadiusSq = (nearestSite.radius * 0.92) ** 2;
        if (distSq <= restRadiusSq) {
          carnivore.state = 'sleep';
          carnivore.sleepTimer += dt;
          carnivore.sleepSiteId = nearestSite.id;
          carnivore.camouflaged = false;
          carnivore.targetId = nearestSite.id;
          carnivore.brainDecision = isCroc ? 'Mudbank Bask (1 Eye)' : 'Sleeping';
          return {
            desiredHeading: carnivore.heading,
            targetSpeed: 0,
          };
        }

        carnivore.state = 'rest';
        carnivore.sleepTimer = 0;
        carnivore.sleepSiteId = null;
        carnivore.targetId = nearestSite.id;
        carnivore.brainDecision = isCroc ? 'Seek Mudbank' : 'Seek Cave/Den';
        return {
          desiredHeading: Math.atan2(dx, dz),
          targetSpeed: carnivore.maxSpeed * 0.64,
        };
      }
    }
    carnivore.sleepTimer = 0;
    carnivore.sleepSiteId = null;

    // Drink at nearest lake/river shoreline when thirsty and not in active combat
    if (!directPrey || directPrey.distanceSq > 14 * 14) {
      const carnDrink = this.evaluateDrinkIntent(carnivore, envCue, dt);
      if (carnDrink) return carnDrink;
    }

    // Carrying a hunted carcass: bring it home to partner/child or drop it to feed
    if (carnivore.carryingCarcassId !== null) {
      const carried = envCue.findCarcassById?.(carnivore.carryingCarcassId) ?? null;
      if (!carried || carried.nutrition <= 0) {
        carnivore.carryingCarcassId = null;
      } else {
        const familyRecipient = envCue.findHungryFamily?.(carnivore) ?? null;
        if (familyRecipient) {
          const dx = familyRecipient.x - carnivore.x;
          const dz = familyRecipient.z - carnivore.z;
          const dSq = dx * dx + dz * dz;
          if (dSq > 3.2 * 3.2) {
            carnivore.state = 'hunt';
            carnivore.targetId = familyRecipient.id;
            carnivore.brainDecision = 'Carry Kill to Family';
            return {
              desiredHeading: Math.atan2(dx, dz),
              targetSpeed: carnivore.maxSpeed * 0.84,
            };
          }
        }
        envCue.dropCarcassAt?.(carried, carnivore.x, carnivore.z);
        carnivore.carryingCarcassId = null;
      }
    }

    // Nearby fallen carcass: eat bites from it or pick it up to carry to hungry mate/child
    if (envCue.carcassGrid) {
      const carcassHit = envCue.carcassGrid.findNearest(
        carnivore.x,
        carnivore.z,
        44,
        (c) => c.carrierId === null && c.nutrition > 0
      );
      if (carcassHit) {
        const carcass = carcassHit.item;
        const dx = carcass.x - carnivore.x;
        const dz = carcass.z - carnivore.z;
        if (carcassHit.distanceSq <= 2.9 * 2.9) {
          const hungryFamily = envCue.findHungryFamily?.(carnivore) ?? null;
          const familyFar =
            hungryFamily !== null &&
            (hungryFamily.x - carnivore.x) ** 2 +
              (hungryFamily.z - carnivore.z) ** 2 >
              12 * 12;
          if (familyFar && carnivore.hunger < 62) {
            carcass.carrierId = carnivore.id;
            carnivore.carryingCarcassId = carcass.id;
            carnivore.state = 'hunt';
            carnivore.brainDecision = 'Carry Kill to Family';
            return {
              desiredHeading: Math.atan2(
                hungryFamily!.x - carnivore.x,
                hungryFamily!.z - carnivore.z
              ),
              targetSpeed: carnivore.maxSpeed * 0.84,
            };
          }
          if (
            carnivore.hunger > 12 ||
            carnivore.energy < carnivore.maxEnergy * 0.9
          ) {
            this.eatCarcassStep(carnivore, carcass, dt);
            return {
              desiredHeading: Math.atan2(dx, dz),
              targetSpeed: 0,
            };
          }
        } else if (
          (carnivore.hunger > 20 || envCue.findHungryFamily?.(carnivore)) &&
          (!directPrey ||
            directPrey.distanceSq > 16 * 16 ||
            carnivore.hunger > 45)
        ) {
          carnivore.state = 'seekFood';
          carnivore.targetId = carcass.id;
          carnivore.brainDecision = 'Seek Kill';
          return {
            desiredHeading: Math.atan2(dx, dz),
            targetSpeed: carnivore.maxSpeed * 0.78,
          };
        }
      }
    }

    if (isSatiated) {
      carnivore.state = 'rest';
      carnivore.targetId = null;
      carnivore.brainDecision = 'Conserve Energy';
      carnivore.wanderAngle += rng.range(-0.7, 0.7) * dt;
      return {
        desiredHeading: carnivore.wanderAngle,
        targetSpeed: carnivore.maxSpeed * 0.22,
      };
    }

    let chosenPrey: CreatureEntity | null = directPrey ? directPrey.item : null;
    let chosenDistSq = directPrey ? directPrey.distanceSq : Infinity;

    // Also allow hunting rival / other-species carnivores when hungry, injured rival is near, or no herbivore is closer
    const rivalPrey = carnivoreGrid.findNearest(
      carnivore.x,
      carnivore.z,
      carnivore.visionRange * 0.9,
      (other) =>
        other.alive &&
        other.id !== carnivore.id &&
        (other.speciesKind !== carnivore.speciesKind ||
          other.packId !== carnivore.packId)
    );
    if (rivalPrey) {
      const rivalThreatOrHungry =
        carnivore.hunger >= 54 ||
        carnivore.energy < carnivore.maxEnergy * 0.55 ||
        rivalPrey.item.health < rivalPrey.item.maxHealth * 0.85 ||
        !chosenPrey;
      if (
        rivalThreatOrHungry &&
        (!chosenPrey || rivalPrey.distanceSq < chosenDistSq * 0.65)
      ) {
        chosenPrey = rivalPrey.item;
        chosenDistSq = rivalPrey.distanceSq;
      }
    }

    if (!isSolitaryHabitat) {
      for (let i = 0; i < this.nearbyPackmates.length; i++) {
        const mate = this.nearbyPackmates[i];
        if (!mate.alive || mate.id === carnivore.id) continue;
        if (mate.packId !== carnivore.packId) continue;
        if (mate.state !== 'hunt' || mate.targetId === null) continue;
        const sharedId = mate.targetId;
        const match =
          herbivoreGrid.findNearest(
            carnivore.x,
            carnivore.z,
            48,
            (h) => h.alive && h.id === sharedId
          ) ??
          carnivoreGrid.findNearest(
            carnivore.x,
            carnivore.z,
            42,
            (other) =>
              other.alive &&
              other.id === sharedId &&
              other.id !== carnivore.id &&
              other.packId !== carnivore.packId
          );
        if (match && (!chosenPrey || match.distanceSq < chosenDistSq * 1.45)) {
          chosenPrey = match.item;
          chosenDistSq = match.distanceSq;
          break;
        }
      }
    }

    // Do not chase far deep into another pack's territory if we already strayed far from ours
    const terrDx = carnivore.territoryX - carnivore.x;
    const terrDz = carnivore.territoryZ - carnivore.z;
    const terrDistSq = terrDx * terrDx + terrDz * terrDz;
    if (
      chosenPrey &&
      terrDistSq > 105 * 105 &&
      chosenDistSq > 16 * 16 &&
      nearestRival
    ) {
      chosenPrey = null;
    }

    if (chosenPrey) {
      const catchSq = carnivore.catchRadius * carnivore.catchRadius;
      if (chosenDistSq <= catchSq) {
        if (carnivore.biteCooldown <= 0) {
          this.bitePrey(carnivore, chosenPrey, counters, this.nearbyPackmates);
        }
        return {
          desiredHeading: Math.atan2(
            chosenPrey.x - carnivore.x,
            chosenPrey.z - carnivore.z
          ),
          targetSpeed: carnivore.maxSpeed * 0.35,
        };
      }

      // Haste speed boost (~1.25s) when spotting/engaging nearby prey
      if (
        chosenDistSq <= 24 * 24 &&
        carnivore.hasteTimer <= 0 &&
        carnivore.hasteCooldown <= 0 &&
        carnivore.recoveryTimer <= 0 &&
        carnivore.energy > carnivore.maxEnergy * 0.16
      ) {
        carnivore.hasteTimer = 1.25;
        carnivore.hasteCooldown = 5.5;
      }

      // Close-range pounce jump modulated by evolved effort output
      const pounceTrigger = 12.5 * clamp(1 + this.brainOut.effort * 0.2, 0.8, 1.24);
      if (
        chosenDistSq <= pounceTrigger * pounceTrigger &&
        carnivore.dashTimer <= 0 &&
        carnivore.dashCooldown <= 0 &&
        carnivore.recoveryTimer <= 0 &&
        carnivore.biteCooldown <= 0 &&
        carnivore.energy > carnivore.maxEnergy * 0.16
      ) {
        carnivore.dashTimer = 0.68;
        carnivore.dashCooldown = 4.4;
      }

      // Same-pack flanking: fan out left/right when >= 2 packmates pursue the same prey
      let flankAngle = 0;
      let isPackChase = false;
      if (!isSolitaryHabitat && carnivore.dashTimer <= 0 && chosenDistSq > 7.5 * 7.5) {
        let packHuntingSame = 1;
        let roleIndex = 0;
        for (let i = 0; i < this.nearbyPackmates.length; i++) {
          const mate = this.nearbyPackmates[i];
          if (!mate.alive || mate.id === carnivore.id) continue;
          if (mate.packId !== carnivore.packId) continue;
          if (mate.targetId === chosenPrey.id) {
            packHuntingSame++;
            if (mate.id < carnivore.id) roleIndex++;
          }
        }
        if (packHuntingSame >= 2) {
          isPackChase = true;
          const mod = roleIndex % 3;
          flankAngle = mod === 1 ? 0.42 : mod === 2 ? -0.42 : 0;
        }
      }

      const effortHuntMult = clamp(0.96 + this.brainOut.effort * 0.16, 0.9, 1.18);
      const isStealthStalk =
        carnivore.camouflaged &&
        carnivore.dashTimer <= 0 &&
        chosenDistSq > 11 * 11;
      const speedMult =
        (carnivore.dashTimer > 0
          ? 1.56
          : carnivore.recoveryTimer > 0
            ? 0.58
            : isStealthStalk
              ? 0.8
              : carnivore.hasteTimer > 0
                ? 1.26
                : 1.04) * effortHuntMult;

      let chaseHeading =
        Math.atan2(chosenPrey.x - carnivore.x, chosenPrey.z - carnivore.z) +
        flankAngle;

      // Keep clear of rival packs guided by neural caution output
      const rivalAvoidRadius = 14 * clamp(1 + this.brainOut.caution * 0.28, 0.75, 1.3);
      if (
        nearestRival &&
        nearestRivalDistSq < rivalAvoidRadius * rivalAvoidRadius &&
        chosenDistSq > 8 * 8
      ) {
        const awayRivalHeading = Math.atan2(
          carnivore.x - nearestRival.x,
          carnivore.z - nearestRival.z
        );
        const bx = Math.sin(chaseHeading) * 0.65 + Math.sin(awayRivalHeading) * 0.35;
        const bz = Math.cos(chaseHeading) * 0.65 + Math.cos(awayRivalHeading) * 0.35;
        chaseHeading = Math.atan2(bx, bz);
      }

      carnivore.state = 'hunt';
      carnivore.targetId = chosenPrey.id;
      carnivore.brainDecision =
        carnivore.dashTimer > 0
          ? 'Pounce Strike'
          : carnivore.camouflaged
            ? 'Ambush Stealth'
            : isPackChase
              ? 'Pack Hunt'
              : 'Stalk Prey';
      return {
        desiredHeading: chaseHeading,
        targetSpeed: carnivore.maxSpeed * speedMult,
      };
    }

    // Patrol / wander within own pack territory and avoid rival packs
    carnivore.state = 'wander';
    carnivore.targetId = null;
    carnivore.wanderAngle += rng.range(-1.1, 1.1) * dt;

    if (nearestRival && nearestRivalDistSq < 30 * 30) {
      // Rival pack nearby: steer away back toward own territory
      const awayX = carnivore.x - nearestRival.x;
      const awayZ = carnivore.z - nearestRival.z;
      const homeHeading = Math.atan2(terrDx + awayX, terrDz + awayZ);
      carnivore.wanderAngle = homeHeading;
      carnivore.brainDecision = 'Guard Territory';
      return {
        desiredHeading: homeHeading,
        targetSpeed: carnivore.maxSpeed * 0.72,
      };
    }

    // Territory tether + cohesive pack travel (cohesion + heading alignment without crowding)
    if (terrDistSq > 68 * 68) {
      const homeHeading = Math.atan2(terrDx, terrDz);
      const bx = Math.sin(carnivore.wanderAngle) * 0.45 + Math.sin(homeHeading) * 0.55;
      const bz = Math.cos(carnivore.wanderAngle) * 0.45 + Math.cos(homeHeading) * 0.55;
      carnivore.wanderAngle = Math.atan2(bx, bz);
    } else if (!isSolitaryHabitat) {
      let packCount = 0;
      let sumX = 0;
      let sumZ = 0;
      let alignX = 0;
      let alignZ = 0;
      for (let i = 0; i < this.nearbyPackmates.length; i++) {
        const mate = this.nearbyPackmates[i];
        if (!mate.alive || mate.id === carnivore.id) continue;
        if (mate.packId !== carnivore.packId) continue;
        if (mate.state === 'sleep') continue;
        sumX += mate.x;
        sumZ += mate.z;
        alignX += Math.sin(mate.heading);
        alignZ += Math.cos(mate.heading);
        packCount++;
      }
      if (packCount > 0) {
        const cx = sumX / packCount;
        const cz = sumZ / packCount;
        const dx = cx - carnivore.x;
        const dz = cz - carnivore.z;
        const dSq = dx * dx + dz * dz;
        const cohWeight = dSq > 9.5 * 9.5 ? 0.36 : 0.08;
        const cohHeading = Math.atan2(dx, dz);
        const alignHeading = Math.atan2(alignX, alignZ);
        const blendX =
          Math.sin(carnivore.wanderAngle) * (0.64 - cohWeight * 0.5) +
          Math.sin(cohHeading) * cohWeight +
          Math.sin(alignHeading) * 0.24;
        const blendZ =
          Math.cos(carnivore.wanderAngle) * (0.64 - cohWeight * 0.5) +
          Math.cos(cohHeading) * cohWeight +
          Math.cos(alignHeading) * 0.24;
        carnivore.wanderAngle = Math.atan2(blendX, blendZ);
      }
    }

    carnivore.brainDecision = 'Patrol';
    return {
      desiredHeading: carnivore.wanderAngle,
      targetSpeed: carnivore.maxSpeed * 0.6,
    };
  }

  /**
   * Resolves timed grazing or multi-bite hunting for a player-possessed creature.
   */
  resolvePlayerInteractions(
    player: CreatureEntity,
    plantGrid: SpatialGrid<PlantEntity>,
    herbivoreGrid: SpatialGrid<CreatureEntity>,
    carnivoreGrid: SpatialGrid<CreatureEntity>,
    dt: number,
    counters: InteractionCounters
  ): void {
    if (player.biteCooldown > 0) {
      player.biteCooldown = Math.max(0, player.biteCooldown - dt);
    }

    const reach = player.catchRadius + 0.7;
    if (player.type === 'herbivore') {
      const plantHit = plantGrid.findNearest(
        player.x,
        player.z,
        reach,
        (p) => p.available
      );
      if (plantHit) {
        const finished = this.grazePlantStep(
          player,
          plantHit.item,
          dt * 1.25,
          counters
        );
        if (finished) {
          counters.playerScored += 1;
        }
      } else {
        player.grazingProgress = 0;
        player.grazingPlantId = null;
      }
    } else {
      if (player.biteCooldown > 0) return;
      const herbHit = herbivoreGrid.findNearest(
        player.x,
        player.z,
        reach,
        (h) =>
          h.alive &&
          h.id !== player.id &&
          !h.burrowed &&
          (player.locomotion !== 'bird' || Math.abs(player.y - h.y) <= 3.6)
      );
      const carnHit = carnivoreGrid.findNearest(
        player.x,
        player.z,
        reach,
        (c) =>
          c.alive &&
          c.id !== player.id &&
          (player.locomotion !== 'bird' || Math.abs(player.y - c.y) <= 3.6)
      );
      const preyHit =
        herbHit && carnHit
          ? herbHit.distanceSq <= carnHit.distanceSq
            ? herbHit
            : carnHit
          : herbHit ?? carnHit;

      if (preyHit) {
        const killed = this.bitePrey(player, preyHit.item, counters);
        if (killed) {
          counters.playerScored += 1;
        }
      }
    }
  }

  private grazePlantStep(
    herbivore: CreatureEntity,
    plant: PlantEntity,
    dt: number,
    counters: InteractionCounters
  ): boolean {
    if (herbivore.grazingPlantId !== plant.id) {
      herbivore.grazingPlantId = plant.id;
      herbivore.grazingProgress = 0;
    }

    herbivore.state = 'graze';
    herbivore.targetId = plant.id;

    const stepFrac = dt / GRAZE_DURATION_SECONDS;
    herbivore.grazingProgress += stepFrac;
    herbivore.energy = Math.min(
      herbivore.maxEnergy,
      herbivore.energy + plant.energyValue * stepFrac
    );
    herbivore.hunger = Math.max(0, herbivore.hunger - 52 * stepFrac);

    if (herbivore.grazingProgress >= 1) {
      plant.available = false;
      plant.regrowTimer = plant.regrowDuration;
      herbivore.grazingProgress = 0;
      herbivore.grazingPlantId = null;
      herbivore.state = 'wander';
      herbivore.targetId = null;
      counters.eatenPlants += 1;
      return true;
    }

    return false;
  }

  private bitePrey(
    carnivore: CreatureEntity,
    prey: CreatureEntity,
    counters: InteractionCounters,
    nearbyPackmates: CreatureEntity[] = []
  ): boolean {
    const damage = carnivore.dashTimer > 0 ? 52 : 42;
    prey.health = Math.max(0, prey.health - damage);
    if (counters.bloodHits) {
      counters.bloodHits.push({ x: prey.x, y: prey.y + 0.45, z: prey.z });
    }

    if (prey.health <= 0) {
      prey.alive = false;
      prey.speed = 0;
      prey.injuredTimer = 0;
      prey.deathCause = `Killed by ${carnivore.speciesName}`;
      if (counters.kills) {
        counters.kills.push({ prey, killer: carnivore });
      }

      // Immediate small adrenaline/first-bite recovery; the bulk remains in the fallen body
      carnivore.energy = Math.min(carnivore.maxEnergy, carnivore.energy + 16);
      carnivore.hunger = Math.max(0, carnivore.hunger - 12);
      for (let i = 0; i < nearbyPackmates.length; i++) {
        const mate = nearbyPackmates[i];
        if (!mate.alive || mate.id === carnivore.id) continue;
        if (mate.packId !== carnivore.packId) continue;
        if (mate.targetId === prey.id) {
          mate.targetId = null;
        }
      }

      carnivore.dashTimer = 0;
      carnivore.hasteTimer = 0;
      carnivore.recoveryTimer = 0;
      carnivore.biteCooldown = 1.5;
      carnivore.state = 'seekFood';
      carnivore.targetId = null;
      counters.preyCaught += 1;
      return true;
    }

    // Non-lethal bite: prey wakes, enters injured slow-down, and waits before health regen resumes
    prey.injuredTimer = 2.3;
    prey.regenDelayTimer = 6.0;
    prey.sleepSiteId = null;
    prey.dashTimer = 0;
    prey.grazingProgress = 0;
    prey.grazingPlantId = null;

    carnivore.energy = Math.min(carnivore.maxEnergy, carnivore.energy + 12);
    carnivore.hunger = Math.max(0, carnivore.hunger - 8);
    carnivore.dashTimer = 0;
    carnivore.recoveryTimer = 0.5;
    carnivore.biteCooldown = 2.1;
    return false;
  }

  /**
   * Laps water at a river/lake edge, replenishing hydration.
   */
  drinkWaterStep(creature: CreatureEntity, dt: number): void {
    creature.state = 'drink';
    creature.thirst = Math.max(0, creature.thirst - 44 * dt);
    creature.energy = Math.min(creature.maxEnergy, creature.energy + 2.8 * dt);
    creature.brainDecision = 'Drink Water';
  }

  private evaluateDrinkIntent(
    creature: CreatureEntity,
    envCue: NeuralEnvCue,
    dt: number
  ): SteeringIntent | null {
    if (!envCue.waterSpotGrid) return null;
    const isDrinking = creature.state === 'drink' && creature.thirst > 10;
    if (!isDrinking && creature.thirst < 58) return null;

    const spotHit = envCue.waterSpotGrid.findNearest(creature.x, creature.z, 110);
    if (!spotHit) return null;

    const spot = spotHit.item;
    const dx = spot.x - creature.x;
    const dz = spot.z - creature.z;
    const drinkRadiusSq = 4.6 * 4.6;
    if (spotHit.distanceSq <= drinkRadiusSq) {
      this.drinkWaterStep(creature, dt);
      creature.targetId = spot.id;
      return {
        desiredHeading: Math.atan2(dx, dz),
        targetSpeed: 0,
      };
    }

    creature.state = 'seekFood';
    creature.targetId = spot.id;
    creature.brainDecision = 'Seek Water';
    return {
      desiredHeading: Math.atan2(dx, dz),
      targetSpeed: creature.maxSpeed * 0.72,
    };
  }

  private evaluateFish(
    fish: CreatureEntity,
    carnivoreGrid: SpatialGrid<CreatureEntity>,
    rng: SeededRandom,
    dt: number,
    envCue: NeuralEnvCue
  ): SteeringIntent {
    // Aquatic fish filter organic nutrients from rivers/swamps naturally
    fish.thirst = 0;
    fish.hunger = Math.max(0, fish.hunger - 0.9 * dt);
    fish.energy = Math.min(fish.maxEnergy, fish.energy + 1.4 * dt);

    const threat = carnivoreGrid.findNearest(
      fish.x,
      fish.z,
      18,
      (c) =>
        c.alive &&
        (c.locomotion === 'amphibious' ||
          (c.locomotion === 'bird' && c.y < 14))
    );
    if (threat) {
      fish.state = 'flee';
      fish.brainDecision = 'Dart Away';
      return {
        desiredHeading: Math.atan2(
          fish.x - threat.item.x,
          fish.z - threat.item.z
        ),
        targetSpeed: fish.maxSpeed * 1.35,
      };
    }

    // Gently gravitate toward deep submerged swim channels
    if (envCue.swimSpotGrid) {
      const swimSpot = envCue.swimSpotGrid.findNearest(fish.x, fish.z, 70);
      if (swimSpot && swimSpot.distanceSq > 16 * 16) {
        const toward = Math.atan2(
          swimSpot.item.x - fish.x,
          swimSpot.item.z - fish.z
        );
        const bx = Math.sin(fish.wanderAngle) * 0.6 + Math.sin(toward) * 0.4;
        const bz = Math.cos(fish.wanderAngle) * 0.6 + Math.cos(toward) * 0.4;
        fish.wanderAngle = Math.atan2(bx, bz);
      }
    }

    fish.state = 'wander';
    fish.brainDecision = 'Swim';
    fish.wanderAngle += rng.range(-1.4, 1.4) * dt;
    return {
      desiredHeading: fish.wanderAngle,
      targetSpeed: fish.maxSpeed * 0.75,
    };
  }

  private evaluateBird(
    bird: CreatureEntity,
    plantGrid: SpatialGrid<PlantEntity> | null,
    herbivoreGrid: SpatialGrid<CreatureEntity>,
    carnivoreGrid: SpatialGrid<CreatureEntity>,
    rng: SeededRandom,
    dt: number,
    counters: InteractionCounters,
    envCue: NeuralEnvCue
  ): SteeringIntent {
    bird.thirst = Math.max(0, bird.thirst - 0.5 * dt);
    const nightFactor = envCue.nightFactor ?? 0;
    const energyNorm = bird.energy / Math.max(1, bird.maxEnergy);
    const needsPerch =
      energyNorm < 0.36 ||
      nightFactor > 0.52 ||
      (bird.state === 'sleep' && energyNorm < 0.88);

    // 1. Land & take a break / perch & sleep IRL-style (unihemispheric perched sleep)
    if (needsPerch && envCue.sleepSiteGrid) {
      let perchSite =
        envCue.sleepSiteGrid.findNearest(
          bird.x,
          bird.z,
          110,
          (s) => s.kind === 'nest' || s.kind === 'tree_shade'
        )?.item ?? null;
      if (!perchSite && envCue.onNeedDen) {
        perchSite = envCue.onNeedDen(bird);
      }
      if (perchSite) {
        const dx = perchSite.x - bird.x;
        const dz = perchSite.z - bird.z;
        const distSq = dx * dx + dz * dz;
        bird.targetAltitude = perchSite.y + 0.25;
        if (distSq <= 4.0 * 4.0) {
          bird.state = 'sleep';
          bird.sleepTimer += dt;
          bird.sleepSiteId = perchSite.id;
          bird.brainDecision = 'Perching Break (1 Eye)';
          return { desiredHeading: bird.heading, targetSpeed: 0 };
        }
        bird.state = 'perch';
        bird.brainDecision = 'Descend to Nest';
        return {
          desiredHeading: Math.atan2(dx, dz),
          targetSpeed: bird.maxSpeed * 0.78,
        };
      }
    }
    bird.sleepTimer = 0;
    bird.sleepSiteId = null;

    // 2. Hunting Dive / Stoop for Golden Eagles & Gulls (spots emerged rodents & fish clearly from high altitude)
    const isRaptor = bird.speciesKind === 'golden_eagle';
    const isGull = bird.speciesKind === 'coastal_gull';
    if ((isRaptor || isGull) && bird.hunger > 22 && bird.biteCooldown <= 0) {
      const scanRange = isRaptor ? bird.visionRange * 1.55 : bird.visionRange * 1.25;
      const preyHit = herbivoreGrid.findNearest(
        bird.x,
        bird.z,
        scanRange,
        (h) =>
          h.alive &&
          h.locomotion !== 'bird' &&
          !h.burrowed &&
          (isGull
            ? h.locomotion === 'fish' || h.speciesKind === 'steppe_rodent'
            : h.speciesKind === 'steppe_rodent' ||
              h.locomotion === 'fish' ||
              h.growthScale <= 1.05)
      );
      if (preyHit) {
        const p = preyHit.item;
        const dSq = preyHit.distanceSq;
        const dist3Sq = dSq + (bird.y - p.y) ** 2;
        if (dist3Sq <= 3.6 * 3.6) {
          this.bitePrey(bird, p, counters);
          bird.targetAltitude = p.y + 24;
          bird.state = 'wander';
          bird.brainDecision = 'Ascend with Prey';
          return { desiredHeading: bird.heading, targetSpeed: bird.maxSpeed * 1.1 };
        }
        bird.state = 'dive';
        bird.targetAltitude = p.y + 0.5;
        bird.brainDecision = 'Stoop Dive';
        return {
          desiredHeading: Math.atan2(p.x - bird.x, p.z - bird.z),
          targetSpeed: bird.maxSpeed * 1.38,
        };
      }
    }

    // 3. Pigeons descend to peck seeds/berries on the ground
    if (bird.speciesKind === 'rock_pigeon' && bird.hunger > 28 && plantGrid) {
      const threat = carnivoreGrid.findNearest(bird.x, bird.z, 18, (c) => c.alive);
      if (!threat) {
        const plantHit = plantGrid.findNearest(
          bird.x,
          bird.z,
          bird.visionRange,
          (p) => p.available
        );
        if (plantHit) {
          const pl = plantHit.item;
          bird.targetAltitude = pl.y + 0.25;
          if (plantHit.distanceSq <= 2.6 * 2.6) {
            this.grazePlantStep(bird, pl, dt, counters);
            bird.brainDecision = 'Forage Seeds';
            return { desiredHeading: bird.heading, targetSpeed: 0 };
          }
          bird.state = 'dive';
          bird.brainDecision = 'Glide to Food';
          return {
            desiredHeading: Math.atan2(pl.x - bird.x, pl.z - bird.z),
            targetSpeed: bird.maxSpeed * 0.85,
          };
        }
      }
    }

    // 4. Thermal Soaring Ascent & Gentle Circling
    const thermalWave = Math.sin((envCue.elapsedTime ?? 0) * 0.22 + bird.id * 0.9);
    bird.targetAltitude =
      Math.max(bird.y, 12) * 0.25 +
      (isRaptor ? 30 : isGull ? 18 : 16) +
      thermalWave * 7.5;
    bird.state = 'wander';
    bird.brainDecision = thermalWave > 0.2 ? 'Thermal Ascent' : 'Glide & Soar';
    bird.wanderAngle += rng.range(-0.65, 0.65) * dt;
    return {
      desiredHeading: bird.wanderAngle,
      targetSpeed: bird.maxSpeed * 0.88,
    };
  }

  /**
   * Warm-region burrowing rodents cycle between safe underground burrows (hidden)
   * and emerged foraging runs above ground & on sunny roads (clearly exposed to eagles).
   */
  private evaluateSteppeRodent(
    rodent: CreatureEntity,
    plantGrid: SpatialGrid<PlantEntity> | null,
    carnivoreGrid: SpatialGrid<CreatureEntity>,
    rng: SeededRandom,
    dt: number,
    counters: InteractionCounters
  ): SteeringIntent {
    rodent.thirst = Math.max(0, rodent.thirst - 0.35 * dt);
    rodent.burrowTimer = Math.max(0, rodent.burrowTimer - dt);

    const predatorThreat = carnivoreGrid.findNearest(
      rodent.x,
      rodent.z,
      15,
      (c) => c.alive
    );

    if (rodent.burrowed) {
      rodent.camouflaged = true;
      rodent.state = 'sleep';
      rodent.energy = Math.min(rodent.maxEnergy, rodent.energy + 3.2 * dt);
      rodent.brainDecision = 'In Burrow (Hidden)';
      if (rodent.burrowTimer <= 0 && !predatorThreat) {
        rodent.burrowed = false;
        rodent.camouflaged = false;
        rodent.burrowTimer = rng.range(15, 24);
      }
      return { desiredHeading: rodent.heading, targetSpeed: 0 };
    }

    // Emerged OUT of the ground! Clearly visible above ground & along warm trails
    rodent.camouflaged = false;
    if (predatorThreat) {
      const dx = rodent.burrowX - rodent.x;
      const dz = rodent.burrowZ - rodent.z;
      const dSq = dx * dx + dz * dz;
      if (dSq <= 2.4 * 2.4) {
        rodent.burrowed = true;
        rodent.camouflaged = true;
        rodent.burrowTimer = rng.range(5, 8.5);
        rodent.state = 'sleep';
        rodent.brainDecision = 'Duck in Burrow';
        return { desiredHeading: rodent.heading, targetSpeed: 0 };
      }
      rodent.state = 'flee';
      rodent.brainDecision = 'Bolt to Burrow';
      return {
        desiredHeading: Math.atan2(dx, dz),
        targetSpeed: rodent.maxSpeed * 1.25,
      };
    }

    if (rodent.burrowTimer <= 0) {
      const dx = rodent.burrowX - rodent.x;
      const dz = rodent.burrowZ - rodent.z;
      const dSq = dx * dx + dz * dz;
      if (dSq <= 2.2 * 2.2) {
        rodent.burrowed = true;
        rodent.camouflaged = true;
        rodent.burrowTimer = rng.range(5, 9);
        rodent.state = 'sleep';
        rodent.brainDecision = 'In Burrow (Hidden)';
        return { desiredHeading: rodent.heading, targetSpeed: 0 };
      }
      rodent.state = 'wander';
      rodent.brainDecision = 'Return to Burrow';
      return {
        desiredHeading: Math.atan2(dx, dz),
        targetSpeed: rodent.maxSpeed * 0.85,
      };
    }

    if (plantGrid && rodent.hunger > 12) {
      const plantHit = plantGrid.findNearest(
        rodent.x,
        rodent.z,
        rodent.visionRange,
        (p) => p.available
      );
      if (plantHit) {
        const pl = plantHit.item;
        if (plantHit.distanceSq <= rodent.catchRadius ** 2) {
          this.grazePlantStep(rodent, pl, dt, counters);
          rodent.brainDecision = 'OUT! (Foraging)';
          return { desiredHeading: rodent.heading, targetSpeed: 0 };
        }
        rodent.state = 'seekFood';
        rodent.brainDecision = 'OUT! (Exposed)';
        return {
          desiredHeading: Math.atan2(pl.x - rodent.x, pl.z - rodent.z),
          targetSpeed: rodent.maxSpeed * 0.82,
        };
      }
    }

    rodent.state = 'wander';
    rodent.brainDecision = 'OUT! (Warm Trail)';
    const distHomeSq =
      (rodent.x - rodent.burrowX) ** 2 + (rodent.z - rodent.burrowZ) ** 2;
    if (distHomeSq > 16 * 16) {
      const back = Math.atan2(rodent.burrowX - rodent.x, rodent.burrowZ - rodent.z);
      rodent.wanderAngle = back + rng.range(-0.4, 0.4);
    } else {
      rodent.wanderAngle += rng.range(-1.8, 1.8) * dt;
    }
    return {
      desiredHeading: rodent.wanderAngle,
      targetSpeed: rodent.maxSpeed * 0.68,
    };
  }

  /**
   * Feeds progressively from a fallen prey carcass on the ground.
   */
  eatCarcassStep(
    eater: CreatureEntity,
    carcass: CarcassEntity,
    dt: number,
    rate = 1.0
  ): void {
    const biteAmt = Math.min(carcass.nutrition, 36 * rate * dt);
    if (biteAmt <= 0) return;
    carcass.nutrition = Math.max(0, carcass.nutrition - biteAmt);
    eater.energy = Math.min(eater.maxEnergy, eater.energy + biteAmt * 0.92);
    eater.hunger = Math.max(0, eater.hunger - biteAmt * 0.85);
    eater.health = Math.min(eater.maxHealth, eater.health + biteAmt * 0.08);
    eater.state = 'graze';
    eater.brainDecision = 'Eating Kill';
  }
}
