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

export interface ReproductionStats {
  births: number;
  mutations: number;
}

/**
 * Handles biological mate-seeking, sexual genetic crossover, bounded mutations,
 * energy investment, and offspring spawning for both herbivores and carnivores.
 */
export class ReproductionSystem {
  canReproduce(c: CreatureEntity): boolean {
    const validState =
      c.playerControlled || (c.state !== 'flee' && c.state !== 'hunt');
    return (
      c.alive &&
      c.age >= c.maturityAge &&
      c.reproCooldown <= 0 &&
      c.energy >= c.maxEnergy * c.reproThresholdRatio &&
      c.health >= c.maxHealth * 0.65 &&
      c.hunger < 58 &&
      validState
    );
  }

  /**
   * Steers an eligible wandering creature toward a nearby compatible mate and
   * returns a mating steering intent if a mate is found.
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
      (other) => other.id !== creature.id && this.canReproduce(other)
    );

    if (!mateMatch) return null;

    creature.state = 'mate';
    creature.brainDecision = 'Seek Mate';
    creature.targetId = mateMatch.item.id;
    return {
      desiredHeading: Math.atan2(
        mateMatch.item.x - creature.x,
        mateMatch.item.z - creature.z
      ),
      targetSpeed: creature.maxSpeed * 0.72,
    };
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
    if (aliveCount >= cap) return { births: 0, mutations: 0 };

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
          other.id !== parentA.id &&
          this.canReproduce(other) &&
          (other.x - parentA.x) ** 2 + (other.z - parentA.z) ** 2 <= maxDistSq
      );

      if (!mateMatch) continue;
      const parentB = mateMatch.item;

      // Energy investment & cooldowns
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
      parentA.state = 'wander';
      parentB.state = 'wander';

      // Crossover & Mutation
      const childRawGenome = crossoverGenomes(parentA.genome, parentB.genome, rng);
      const { genome: childGenome, mutationsApplied } = mutateGenome(
        childRawGenome,
        rng
      );
      mutations += mutationsApplied;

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
      births += 1;
    }

    return { births, mutations };
  }
}
