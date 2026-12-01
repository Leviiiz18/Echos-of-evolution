import type { SeededRandom } from '../engine/Random';
import type { SpatialGrid } from '../engine/SpatialGrid';
import type { CreatureEntity, PlantEntity } from '../types/organism';

export interface InteractionCounters {
  eatenPlants: number;
  preyCaught: number;
}

export interface SteeringIntent {
  desiredHeading: number;
  targetSpeed: number;
}

/**
 * Evaluates sensory queries and resolves grazing and predator-prey interactions.
 */
export class InteractionSystem {
  evaluateHerbivore(
    herbivore: CreatureEntity,
    plantGrid: SpatialGrid<PlantEntity>,
    carnivoreGrid: SpatialGrid<CreatureEntity>,
    rng: SeededRandom,
    dt: number,
    counters: InteractionCounters
  ): SteeringIntent {
    // 1. Threat check: flee nearest alive carnivore in vision range
    const nearestThreat = carnivoreGrid.findNearest(
      herbivore.x,
      herbivore.z,
      herbivore.visionRange,
      (c) => c.alive
    );

    if (nearestThreat) {
      herbivore.state = 'flee';
      herbivore.targetId = nearestThreat.item.id;
      const awayX = herbivore.x - nearestThreat.item.x;
      const awayZ = herbivore.z - nearestThreat.item.z;
      return {
        desiredHeading: Math.atan2(awayX, awayZ),
        targetSpeed: herbivore.maxSpeed,
      };
    }

    // 2. Foraging check: seek nearest available plant when hungry or below 92% energy
    const needsFood =
      herbivore.hunger > 14 || herbivore.energy < herbivore.maxEnergy * 0.92;
    if (needsFood) {
      const nearestPlant = plantGrid.findNearest(
        herbivore.x,
        herbivore.z,
        herbivore.visionRange,
        (p) => p.available
      );

      if (nearestPlant) {
        const plant = nearestPlant.item;
        const catchSq = herbivore.catchRadius * herbivore.catchRadius;
        if (nearestPlant.distanceSq <= catchSq) {
          // Consume plant
          plant.available = false;
          plant.regrowTimer = plant.regrowDuration;
          herbivore.energy = Math.min(
            herbivore.maxEnergy,
            herbivore.energy + plant.energyValue
          );
          herbivore.hunger = Math.max(0, herbivore.hunger - 52);
          herbivore.state = 'wander';
          herbivore.targetId = null;
          counters.eatenPlants += 1;

          return {
            desiredHeading: herbivore.heading,
            targetSpeed: herbivore.maxSpeed * 0.25,
          };
        }

        herbivore.state = 'seekFood';
        herbivore.targetId = plant.id;
        return {
          desiredHeading: Math.atan2(
            plant.x - herbivore.x,
            plant.z - herbivore.z
          ),
          targetSpeed: herbivore.maxSpeed * 0.82,
        };
      }
    }

    // 3. Default smooth wander
    herbivore.state = 'wander';
    herbivore.targetId = null;
    herbivore.wanderAngle += rng.range(-1.6, 1.6) * dt;
    return {
      desiredHeading: herbivore.wanderAngle,
      targetSpeed: herbivore.maxSpeed * 0.52,
    };
  }

  evaluateCarnivore(
    carnivore: CreatureEntity,
    herbivoreGrid: SpatialGrid<CreatureEntity>,
    rng: SeededRandom,
    dt: number,
    counters: InteractionCounters
  ): SteeringIntent {
    // Satiated predator rests/patrols slowly rather than over-hunting
    const isSatiated =
      carnivore.hunger < 16 && carnivore.energy > carnivore.maxEnergy * 0.82;
    if (isSatiated) {
      carnivore.state = 'rest';
      carnivore.targetId = null;
      carnivore.wanderAngle += rng.range(-0.7, 0.7) * dt;
      return {
        desiredHeading: carnivore.wanderAngle,
        targetSpeed: carnivore.maxSpeed * 0.22,
      };
    }

    // Seek nearest alive herbivore within vision range
    const nearestPrey = herbivoreGrid.findNearest(
      carnivore.x,
      carnivore.z,
      carnivore.visionRange,
      (h) => h.alive
    );

    if (nearestPrey) {
      const prey = nearestPrey.item;
      const catchSq = carnivore.catchRadius * carnivore.catchRadius;
      if (nearestPrey.distanceSq <= catchSq) {
        // Capture prey
        prey.alive = false;
        prey.speed = 0;
        carnivore.energy = Math.min(carnivore.maxEnergy, carnivore.energy + 75);
        carnivore.hunger = Math.max(0, carnivore.hunger - 65);
        carnivore.state = 'rest';
        carnivore.targetId = null;
        counters.preyCaught += 1;

        return {
          desiredHeading: carnivore.heading,
          targetSpeed: carnivore.maxSpeed * 0.15,
        };
      }

      carnivore.state = 'hunt';
      carnivore.targetId = prey.id;
      return {
        desiredHeading: Math.atan2(
          prey.x - carnivore.x,
          prey.z - carnivore.z
        ),
        targetSpeed: carnivore.maxSpeed,
      };
    }

    // Patrol / wander
    carnivore.state = 'wander';
    carnivore.targetId = null;
    carnivore.wanderAngle += rng.range(-1.2, 1.2) * dt;
    return {
      desiredHeading: carnivore.wanderAngle,
      targetSpeed: carnivore.maxSpeed * 0.56,
    };
  }
}
