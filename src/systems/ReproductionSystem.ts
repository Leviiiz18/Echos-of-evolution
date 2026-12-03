import type { SeededRandom } from '../engine/Random';
import type { SpatialGrid } from '../engine/SpatialGrid';
import type { OrganismFactory } from '../entities/OrganismFactory';
import { crossoverGenomes, mutateGenome } from '../genetics/Genome';
import type { CreatureEntity } from '../types/organism';
import type { TerrainGenerator } from '../world/TerrainGenerator';
import type { SteeringIntent } from './InteractionSystem';

const MAX_HERBIVORE_POPULATION = 145;
const MAX_CARNIVORE_POPULATION = 42;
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
    parentA.attractedById = null;
    parentB.attractedById = null;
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
   * Begins gestation/pregnancy on the female partner (player or AI mate) instead
   * of an instantaneous birth; both Mother & Father remain bonded during pregnancy.
   */
  private beginPregnancyPair(
    parentA: CreatureEntity,
    parentB: CreatureEntity,
    _rng: SeededRandom
  ): void {
    const type = parentA.type;
    const energyCostRatio = 0.24;
    parentA.energy = Math.max(
      10,
      parentA.energy - parentA.maxEnergy * energyCostRatio
    );
    parentB.energy = Math.max(
      10,
      parentB.energy - parentB.maxEnergy * energyCostRatio
    );

    const cooldown = type === 'herbivore' ? 28 : 34;
    parentA.reproCooldown = cooldown;
    parentB.reproCooldown = cooldown;
    parentA.mateId = parentB.id;
    parentB.mateId = parentA.id;
    parentA.attractionProgress = 0;
    parentB.attractionProgress = 0;
    parentA.attractedById = null;
    parentB.attractedById = null;
    parentA.courtshipTimer = 0;
    parentB.courtshipTimer = 0;

    const mother = parentA.sex === 'female' ? parentA : parentB;
    const father = mother.id === parentA.id ? parentB : parentA;
    const gestationSec =
      mother.locomotion === 'bird' ? 10.0 : type === 'herbivore' ? 13.0 : 15.0;

    mother.pregnantTimer = gestationSec;
    mother.pregnantDuration = gestationSec;
    mother.pendingMateGenome = father.genome;
    mother.pendingMateId = father.id;
    mother.brainDecision = 'Pregnant';
    father.brainDecision = 'With Partner';
  }

  /**
   * Advances pregnancy gestation timers and delivers newborn offspring cleanly
   * once gestation reaches term, keeping newborns beside Mother & Father without stacking.
   */
  stepPregnancies(
    type: 'herbivore' | 'carnivore',
    list: CreatureEntity[],
    creatureById: Map<number, CreatureEntity>,
    terrain: TerrainGenerator,
    factory: OrganismFactory,
    rng: SeededRandom,
    dt: number
  ): { child: CreatureEntity; mutationsApplied: number; motherId: number }[] {
    const deliveries: {
      child: CreatureEntity;
      mutationsApplied: number;
      motherId: number;
    }[] = [];
    const cap =
      type === 'herbivore' ? MAX_HERBIVORE_POPULATION : MAX_CARNIVORE_POPULATION;
    let aliveCount = 0;
    for (let i = 0; i < list.length; i++) if (list[i].alive) aliveCount++;

    for (let i = 0; i < list.length; i++) {
      const mother = list[i];
      if (!mother.alive || mother.pregnantTimer <= 0) continue;
      mother.pregnantTimer = Math.max(0, mother.pregnantTimer - dt);
      if (mother.pregnantTimer > 0) continue;

      mother.pregnantDuration = 0;
      const father =
        mother.pendingMateId !== null
          ? creatureById.get(mother.pendingMateId) ?? null
          : null;
      const fatherGenome = mother.pendingMateGenome ?? father?.genome ?? mother.genome;
      const fatherId = father?.id ?? mother.pendingMateId ?? mother.id;
      mother.pendingMateGenome = null;
      mother.pendingMateId = null;

      const isPlayerParented =
        mother.playerControlled || Boolean(father?.playerControlled);
      if (aliveCount >= (isPlayerParented ? cap + 8 : cap)) continue;

      const rawGenome = crossoverGenomes(mother.genome, fatherGenome, rng);
      const { genome: childGenome, mutationsApplied } = mutateGenome(rawGenome, rng);
      const generation = Math.max(mother.generation, father?.generation ?? 1) + 1;
      const angle = rng.range(0, Math.PI * 2);
      const bx = mother.x + Math.cos(angle) * 2.4;
      const bz = mother.z + Math.sin(angle) * 2.4;

      const offspringOpts = {
        genome: childGenome,
        generation,
        lineageId: mother.lineageId,
        parentIds: [mother.id, fatherId] as [number, number],
      };

      const child =
        mother.locomotion === 'bird'
          ? factory.createBird(
              mother.speciesKind as 'golden_eagle' | 'rock_pigeon' | 'coastal_gull',
              terrain,
              rng,
              { x: bx, z: bz },
              offspringOpts
            )
          : mother.locomotion === 'amphibious'
            ? factory.createCrocodile(
                terrain,
                rng,
                { x: bx, z: bz },
                {
                  packId: mother.packId,
                  territoryX: mother.territoryX,
                  territoryZ: mother.territoryZ,
                },
                offspringOpts
              )
            : mother.locomotion === 'fish'
              ? factory.createFish(terrain, rng, { x: bx, z: bz }, offspringOpts)
              : type === 'herbivore'
                ? factory.createHerbivore(terrain, rng, { x: bx, z: bz }, offspringOpts)
                : factory.createCarnivore(
                    terrain,
                    rng,
                    { x: bx, z: bz },
                    {
                      packId: mother.packId,
                      territoryX: mother.territoryX,
                      territoryZ: mother.territoryZ,
                    },
                    offspringOpts
                  );

      mother.offspringCount += 1;
      if (father) father.offspringCount += 1;
      list.push(child);
      aliveCount++;
      deliveries.push({ child, mutationsApplied, motherId: mother.id });
    }

    return deliveries;
  }

  /**
   * Handles active player courtship ("rizz") toward the nearest opposite-sex
   * adult of the same species: [E] attracts incrementally up to 100% (releasing
   * scent signal once fully attracted); pressing [M] initiates mating & pregnancy.
   */
  stepPlayerCourtship(
    player: CreatureEntity,
    courtTriggered: boolean,
    mateTriggered: boolean,
    sameSpeciesGrid: SpatialGrid<CreatureEntity>,
    rng: SeededRandom,
    dt: number
  ): { started: boolean; target: CreatureEntity | null; mated: boolean } {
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
      player.courtshipCooldown = 1.8;
      player.energy = Math.max(0, player.energy - 2.2);

      if (target) {
        const dist = Math.sqrt(targetMatch!.distanceSq);
        const closeness = Math.max(0.45, 1 - dist / (PLAYER_COURT_RADIUS * 1.15));
        const vitality =
          0.65 +
          0.35 * (player.health / Math.max(1, player.maxHealth)) +
          0.2 * (player.energy / Math.max(1, player.maxEnergy));
        const gain = (20 + closeness * 12) * vitality;
        target.attractionProgress = Math.min(100, target.attractionProgress + gain);
        target.targetId = player.id;
        target.state = 'mate';
        if (target.attractionProgress >= 100) {
          target.attractedById = player.id;
          target.brainDecision = 'Attracted (Press M)';
        } else {
          target.brainDecision =
            target.attractionProgress >= 70 ? 'Attracted' : 'Observing Courtship';
        }
        if (target.attractionProgress >= 45) {
          target.courtshipTimer = Math.max(target.courtshipTimer, 1.35);
        }
      }
    }

    // Gradual passive allure while player is performing display nearby
    if (target && player.courtshipTimer > 0 && targetMatch!.distanceSq <= 100) {
      target.attractionProgress = Math.min(100, target.attractionProgress + 12 * dt);
      if (target.attractionProgress >= 100) {
        target.attractedById = player.id;
        target.brainDecision = 'Attracted (Press M)';
      }
      target.heading = Math.atan2(player.x - target.x, player.z - target.z);
    }

    // Explicit [M] to mate once partner is 100% attracted & nearby (initiates pregnancy)
    if (
      mateTriggered &&
      target &&
      target.attractionProgress >= 100 &&
      targetMatch!.distanceSq <= (MATE_PAIR_RADIUS * 2.4) ** 2 &&
      player.reproCooldown <= 0 &&
      target.reproCooldown <= 0 &&
      player.pregnantTimer <= 0 &&
      target.pregnantTimer <= 0
    ) {
      this.beginPregnancyPair(player, target, rng);
      return { started, target, mated: true };
    }

    return { started, target, mated: false };
  }

  /**
   * Keeps attracted mates, Mother, Father, and juvenile children together as a
   * spaced family group; once a child grows into an adult, it leaves its parents.
   */
  findFamilyIntent(
    creature: CreatureEntity,
    creatureById: Map<number, CreatureEntity>
  ): SteeringIntent | null {
    // 0. Fully attracted opposite-sex partner stays beside suitor showing scent attraction until mating
    if (creature.attractedById !== null && creature.attractionProgress >= 100) {
      const suitor = creatureById.get(creature.attractedById);
      if (suitor && suitor.alive) {
        const dSq =
          (suitor.x - creature.x) ** 2 + (suitor.z - creature.z) ** 2;
        if (dSq > 4.2 * 4.2 && dSq < 48 * 48) {
          creature.state = 'mate';
          creature.targetId = suitor.id;
          creature.brainDecision = 'Attracted (Press M)';
          return {
            desiredHeading: Math.atan2(
              suitor.x - creature.x,
              suitor.z - creature.z
            ),
            targetSpeed: creature.maxSpeed * 0.65,
          };
        }
      } else {
        creature.attractedById = null;
      }
    }

    // 1. Juvenile children stay in a spaced group with Mother & Father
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
      if (!this.canReproduce(parentA) || parentA.playerControlled) continue;
      if (parentA.pregnantTimer > 0) continue;

      const searchRadius = MATE_PAIR_RADIUS;
      const maxDistSq = searchRadius * searchRadius;
      const mateMatch = sameSpeciesGrid.findNearest(
        parentA.x,
        parentA.z,
        searchRadius,
        (other) =>
          !other.playerControlled &&
          other.pregnantTimer <= 0 &&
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
