import type { SeededRandom } from '../engine/Random';
import type { SpatialGrid } from '../engine/SpatialGrid';
import type { OrganismFactory } from '../entities/OrganismFactory';
import { crossoverGenomes, mutateGenome } from '../genetics/Genome';
import type { CreatureEntity } from '../types/organism';
import type { TerrainGenerator } from '../world/TerrainGenerator';
import type { SteeringIntent } from './InteractionSystem';

const MAX_HERBIVORE_POPULATION = 115;
const MAX_CARNIVORE_POPULATION = 26;
const MATE_RANGE_MULTIPLIER = 1.2;
const MATE_PAIR_RADIUS = 3.4;
const PLAYER_COURT_RADIUS = 16;

export interface ReproductionStats {
  births: number;
  mutations: number;
  children: CreatureEntity[];
}

export interface PlayerCourtshipResult {
  started: boolean;
  target: CreatureEntity | null;
  mated: boolean;
  child: CreatureEntity | null;
}

/**
 * Handles biological mate-seeking, sexual genetic crossover, bounded mutations,
 * energy investment, and offspring spawning for both herbivores and carnivores.
 */
export class ReproductionSystem {
  canReproduce(c: CreatureEntity): boolean {
    const validState =
      c.playerControlled || (c.state !== 'flee' && c.state !== 'hunt');
    const minEnergyRatio = c.playerControlled
      ? 0.28
      : c.attractionProgress >= 100
        ? 0.34
        : c.reproThresholdRatio;
    const minHealthRatio = c.playerControlled ? 0.45 : 0.65;
    return (
      c.alive &&
      c.age >= c.maturityAge &&
      c.reproCooldown <= 0 &&
      c.energy >= c.maxEnergy * minEnergyRatio &&
      c.health >= c.maxHealth * minHealthRatio &&
      c.hunger < 65 &&
      validState
    );
  }

  isCompatibleMate(a: CreatureEntity, b: CreatureEntity): boolean {
    return (
      a.id !== b.id &&
      a.alive &&
      b.alive &&
      a.speciesKind === b.speciesKind &&
      a.sex !== b.sex
    );
  }

  /**
   * Steers an eligible wandering creature toward a nearby opposite-sex mate
   * of the same species and initiates brief IRL courtship display on approach.
   */
  findMateIntent(
    creature: CreatureEntity,
    sameSpeciesGrid: SpatialGrid<CreatureEntity>
  ): SteeringIntent | null {
    if (!this.canReproduce(creature)) return null;

    const mateMatch = sameSpeciesGrid.findNearest(
      creature.x,
      creature.z,
      creature.visionRange * MATE_RANGE_MULTIPLIER,
      (other) => this.isCompatibleMate(creature, other) && this.canReproduce(other)
    );

    if (!mateMatch) return null;

    if (
      mateMatch.distanceSq <= 9.5 * 9.5 &&
      creature.courtshipTimer <= 0 &&
      creature.courtshipCooldown <= 0
    ) {
      creature.courtshipTimer = 1.25;
      creature.courtshipCooldown = 4.2;
    }

    creature.state = 'mate';
    creature.brainDecision =
      creature.courtshipTimer > 0 ? 'Courtship Display' : 'Seek Mate';
    creature.targetId = mateMatch.item.id;
    return {
      desiredHeading: Math.atan2(
        mateMatch.item.x - creature.x,
        mateMatch.item.z - creature.z
      ),
      targetSpeed: creature.maxSpeed * (creature.courtshipTimer > 0 ? 0.45 : 0.72),
    };
  }

  private spawnOffspringPair(
    type: 'herbivore' | 'carnivore',
    parentA: CreatureEntity,
    parentB: CreatureEntity,
    list: CreatureEntity[],
    terrain: TerrainGenerator,
    factory: OrganismFactory,
    rng: SeededRandom
  ): { child: CreatureEntity; mutationsApplied: number } {
    const energyCostRatio = 0.28;
    parentA.energy = Math.max(
      10,
      parentA.energy - parentA.maxEnergy * energyCostRatio
    );
    parentB.energy = Math.max(
      10,
      parentB.energy - parentB.maxEnergy * energyCostRatio
    );
    parentA.hunger = Math.min(100, parentA.hunger + 12);
    parentB.hunger = Math.min(100, parentB.hunger + 12);

    const cooldown = type === 'herbivore' ? 24 : 30;
    parentA.reproCooldown = cooldown;
    parentB.reproCooldown = cooldown;
    parentA.offspringCount += 1;
    parentB.offspringCount += 1;
    parentA.mateId = parentB.id;
    parentB.mateId = parentA.id;
    parentA.attractionProgress = 0;
    parentB.attractionProgress = 0;
    parentA.courtshipTimer = 0;
    parentB.courtshipTimer = 0;
    parentA.state = 'wander';
    parentB.state = 'wander';

    const childRawGenome = crossoverGenomes(parentA.genome, parentB.genome, rng);
    const { genome: childGenome, mutationsApplied } = mutateGenome(
      childRawGenome,
      rng
    );

    const midX = (parentA.x + parentB.x) * 0.5 + rng.range(-1.2, 1.2);
    const midZ = (parentA.z + parentB.z) * 0.5 + rng.range(-1.2, 1.2);
    const generation = Math.max(parentA.generation, parentB.generation) + 1;
    const lineageId =
      childGenome.speciesKind === parentA.speciesKind
        ? parentA.lineageId
        : parentB.lineageId;
    const offspringOpts = {
      genome: childGenome,
      generation,
      lineageId,
      parentIds: [parentA.id, parentB.id] as [number, number],
    };

    const child =
      type === 'herbivore'
        ? factory.createHerbivore(
            terrain,
            rng,
            { x: midX, z: midZ },
            offspringOpts
          )
        : factory.createCarnivore(
            terrain,
            rng,
            { x: midX, z: midZ },
            {
              packId: parentA.packId,
              territoryX: parentA.territoryX,
              territoryZ: parentA.territoryZ,
            },
            offspringOpts
          );

    list.push(child);
    return { child, mutationsApplied };
  }

  /**
   * Handles active player courtship ("rizz") toward the nearest opposite-sex
   * adult of the same species: triggers authentic species-specific display,
   * raises target attraction, and pairs once attraction reaches 100%.
   */
  stepPlayerCourtship(
    player: CreatureEntity,
    courtTriggered: boolean,
    sameSpeciesGrid: SpatialGrid<CreatureEntity>,
    list: CreatureEntity[],
    terrain: TerrainGenerator,
    factory: OrganismFactory,
    rng: SeededRandom,
    dt: number
  ): PlayerCourtshipResult {
    const cap =
      player.type === 'herbivore'
        ? MAX_HERBIVORE_POPULATION
        : MAX_CARNIVORE_POPULATION;

    const targetMatch = sameSpeciesGrid.findNearest(
      player.x,
      player.z,
      PLAYER_COURT_RADIUS,
      (other) =>
        this.isCompatibleMate(player, other) &&
        other.age >= other.maturityAge
    );
    const target = targetMatch ? targetMatch.item : null;

    let started = false;
    if (
      courtTriggered &&
      player.courtshipCooldown <= 0 &&
      player.energy > player.maxEnergy * 0.1
    ) {
      started = true;
      player.courtshipTimer = 1.65;
      player.courtshipCooldown = 2.0;
      player.energy = Math.max(0, player.energy - 2.5);

      if (target) {
        const dist = Math.sqrt(targetMatch!.distanceSq);
        const closeness = Math.max(0.45, 1 - dist / (PLAYER_COURT_RADIUS * 1.15));
        const vitality =
          0.65 +
          0.35 * (player.health / Math.max(1, player.maxHealth)) +
          0.2 * (player.energy / Math.max(1, player.maxEnergy));
        const gain = (32 + closeness * 18) * vitality;
        target.attractionProgress = Math.min(100, target.attractionProgress + gain);
        target.targetId = player.id;
        target.state = 'mate';
        target.brainDecision =
          target.attractionProgress >= 75 ? 'Attracted' : 'Observing Courtship';
        if (target.attractionProgress >= 45) {
          target.courtshipTimer = Math.max(target.courtshipTimer, 1.35);
        }
      }
    }

    // Gradual passive allure while player is actively performing courtship nearby
    if (target && player.courtshipTimer > 0 && targetMatch!.distanceSq <= 100) {
      target.attractionProgress = Math.min(100, target.attractionProgress + 16 * dt);
      target.heading = Math.atan2(player.x - target.x, player.z - target.z);
    }

    if (
      target &&
      target.attractionProgress >= 100 &&
      targetMatch!.distanceSq <= (MATE_PAIR_RADIUS * 2.2) ** 2 &&
      player.reproCooldown <= 0 &&
      target.reproCooldown <= 0 &&
      list.filter((c) => c.alive).length < cap
    ) {
      const { child } = this.spawnOffspringPair(
        player.type,
        player,
        target,
        list,
        terrain,
        factory,
        rng
      );
      return { started, target, mated: true, child };
    }

    return { started, target, mated: false, child: null };
  }

  /**
   * Keeps mother, father, and juvenile children together as a family;
   * once a child grows into an adult, it leaves its parents to establish its own life.
   */
  findFamilyIntent(
    creature: CreatureEntity,
    creatureById: Map<number, CreatureEntity>
  ): SteeringIntent | null {
    // 1. Juvenile children stay closely with Mother & Father
    if (creature.parentIds && creature.age < creature.maturityAge) {
      let closestParent: CreatureEntity | null = null;
      let closestDistSq = Infinity;
      for (let i = 0; i < creature.parentIds.length; i++) {
        const parent = creatureById.get(creature.parentIds[i]);
        if (!parent || !parent.alive) continue;
        const dSq =
          (parent.x - creature.x) ** 2 + (parent.z - creature.z) ** 2;
        if (dSq < closestDistSq) {
          closestDistSq = dSq;
          closestParent = parent;
        }
      }
      if (closestParent && closestDistSq > 5.5 * 5.5 && closestDistSq < 120 * 120) {
        creature.state = 'wander';
        creature.targetId = closestParent.id;
        creature.brainDecision = 'Follow Parents';
        return {
          desiredHeading: Math.atan2(
            closestParent.x - creature.x,
            closestParent.z - creature.z
          ),
          targetSpeed:
            creature.maxSpeed * (closestDistSq > 13 * 13 ? 0.82 : 0.62),
        };
      }
    }

    // 2. Newly adult children disperse away from parents to live independently
    if (
      creature.parentIds &&
      creature.age >= creature.maturityAge &&
      creature.age < creature.maturityAge + 16 &&
      creature.mateId === null
    ) {
      let nearestParent: CreatureEntity | null = null;
      let nearestParentDistSq = 28 * 28;
      for (let i = 0; i < creature.parentIds.length; i++) {
        const parent = creatureById.get(creature.parentIds[i]);
        if (!parent || !parent.alive) continue;
        const dSq =
          (parent.x - creature.x) ** 2 + (parent.z - creature.z) ** 2;
        if (dSq < nearestParentDistSq) {
          nearestParentDistSq = dSq;
          nearestParent = parent;
        }
      }
      if (nearestParent) {
        creature.dispersed = true;
        creature.state = 'wander';
        creature.targetId = null;
        creature.brainDecision = 'Leave Nest';
        const awayHeading = Math.atan2(
          creature.x - nearestParent.x,
          creature.z - nearestParent.z
        );
        return {
          desiredHeading: awayHeading,
          targetSpeed: creature.maxSpeed * 0.72,
        };
      }
    }

    // 3. Mated partners (Mother & Dad) stay together
    if (creature.mateId !== null) {
      const partner = creatureById.get(creature.mateId);
      if (partner && partner.alive) {
        const dSq =
          (partner.x - creature.x) ** 2 + (partner.z - creature.z) ** 2;
        if (dSq > 10 * 10 && dSq < 100 * 100) {
          creature.state = 'wander';
          creature.targetId = partner.id;
          creature.brainDecision = 'With Partner';
          return {
            desiredHeading: Math.atan2(
              partner.x - creature.x,
              partner.z - creature.z
            ),
            targetSpeed: creature.maxSpeed * (dSq > 20 * 20 ? 0.74 : 0.56),
          };
        }
      }
    }

    return null;
  }

  /**
   * Resolves reproduction pairings for all eligible creatures in a species list.
   */
  stepSpeciesReproduction(
    type: 'herbivore' | 'carnivore',
    list: CreatureEntity[],
    sameSpeciesGrid: SpatialGrid<CreatureEntity>,
    terrain: TerrainGenerator,
    factory: OrganismFactory,
    rng: SeededRandom
  ): ReproductionStats {
    const cap =
      type === 'herbivore' ? MAX_HERBIVORE_POPULATION : MAX_CARNIVORE_POPULATION;

    let aliveCount = 0;
    for (let i = 0; i < list.length; i++) {
      if (list[i].alive) aliveCount++;
    }
    const children: CreatureEntity[] = [];
    if (aliveCount >= cap) return { births: 0, mutations: 0, children };

    let births = 0;
    let mutations = 0;
    for (let i = 0; i < list.length; i++) {
      if (aliveCount + births >= cap) break;
      const parentA = list[i];
      if (!this.canReproduce(parentA)) continue;

      const searchRadius = parentA.playerControlled
        ? MATE_PAIR_RADIUS * 1.45
        : MATE_PAIR_RADIUS;
      const maxDistSq = searchRadius * searchRadius;
      const mateMatch = sameSpeciesGrid.findNearest(
        parentA.x,
        parentA.z,
        searchRadius,
        (other) =>
          this.isCompatibleMate(parentA, other) &&
          this.canReproduce(other) &&
          (other.x - parentA.x) ** 2 + (other.z - parentA.z) ** 2 <= maxDistSq
      );

      if (!mateMatch) continue;
      const parentB = mateMatch.item;
      const res = this.spawnOffspringPair(
        type,
        parentA,
        parentB,
        list,
        terrain,
        factory,
        rng
      );
      children.push(res.child);
      mutations += res.mutationsApplied;
      births += 1;
    }

    return { births, mutations, children };
  }
}
