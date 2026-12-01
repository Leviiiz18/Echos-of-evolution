import type { SeededRandom } from '../engine/Random';
import type { SpatialGrid } from '../engine/SpatialGrid';
import type { CreatureEntity, PlantEntity } from '../types/organism';
import type { PingBeacon } from '../types/simulation';

export interface InteractionCounters {
  eatenPlants: number;
  preyCaught: number;
  playerScored: number;
}

export interface SteeringIntent {
  desiredHeading: number;
  targetSpeed: number;
}

/**
 * Evaluates sensory queries and resolves grazing and predator-prey interactions
 * for both autonomous AI and player-possessed creatures.
 */
export class InteractionSystem {
  evaluateHerbivore(
    herbivore: CreatureEntity,
    plantGrid: SpatialGrid<PlantEntity>,
    carnivoreGrid: SpatialGrid<CreatureEntity>,
    ping: PingBeacon | null,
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
          this.consumePlant(herbivore, plant, counters);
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

    // 3. Optional Keeper herd-lure ping attraction
    if (ping && ping.remaining > 0) {
      const dx = ping.x - herbivore.x;
      const dz = ping.z - herbivore.z;
      const distSq = dx * dx + dz * dz;
      if (distSq > 16 && distSq < 110 * 110) {
        herbivore.state = 'seekFood';
        herbivore.targetId = null;
        return {
          desiredHeading: Math.atan2(dx, dz),
          targetSpeed: herbivore.maxSpeed * 0.72,
        };
      }
    }

    // 4. Default smooth wander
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
        this.capturePrey(carnivore, prey, counters);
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

  /**
   * Resolves grazing or hunting for a player-possessed creature when it walks
   * into catch range of food or prey.
   */
  resolvePlayerInteractions(
    player: CreatureEntity,
    plantGrid: SpatialGrid<PlantEntity>,
    herbivoreGrid: SpatialGrid<CreatureEntity>,
    counters: InteractionCounters
  ): void {
    const reach = player.catchRadius + 0.7;
    if (player.type === 'herbivore') {
      const plantHit = plantGrid.findNearest(
        player.x,
        player.z,
        reach,
        (p) => p.available
      );
      if (plantHit) {
        this.consumePlant(player, plantHit.item, counters);
        counters.playerScored += 1;
      }
    } else {
      const preyHit = herbivoreGrid.findNearest(
        player.x,
        player.z,
        reach,
        (h) => h.alive && h.id !== player.id
      );
      if (preyHit) {
        this.capturePrey(player, preyHit.item, counters);
        counters.playerScored += 1;
      }
    }
  }

  private consumePlant(
    herbivore: CreatureEntity,
    plant: PlantEntity,
    counters: InteractionCounters
  ): void {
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
  }

  private capturePrey(
    carnivore: CreatureEntity,
    prey: CreatureEntity,
    counters: InteractionCounters
  ): void {
    prey.alive = false;
    prey.speed = 0;
    carnivore.energy = Math.min(carnivore.maxEnergy, carnivore.energy + 75);
    carnivore.hunger = Math.max(0, carnivore.hunger - 65);
    carnivore.state = 'rest';
    carnivore.targetId = null;
    counters.preyCaught += 1;
  }
}
