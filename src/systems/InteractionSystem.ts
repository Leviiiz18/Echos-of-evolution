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

const GRAZE_DURATION_SECONDS = 2.2;

/**
 * Evaluates sensory queries, timed grazing, pack hunting, multi-bite combat,
 * injury slow-down, and angle-based escape mechanics.
 */
export class InteractionSystem {
  private readonly nearbyPackmates: CreatureEntity[] = [];

  evaluateHerbivore(
    herbivore: CreatureEntity,
    plantGrid: SpatialGrid<PlantEntity>,
    carnivoreGrid: SpatialGrid<CreatureEntity>,
    ping: PingBeacon | null,
    rng: SeededRandom,
    dt: number,
    counters: InteractionCounters
  ): SteeringIntent {
    if (herbivore.dashTimer > 0) {
      herbivore.dashTimer = Math.max(0, herbivore.dashTimer - dt);
    }
    if (herbivore.dashCooldown > 0) {
      herbivore.dashCooldown = Math.max(0, herbivore.dashCooldown - dt);
    }
    if (herbivore.injuredTimer > 0) {
      herbivore.injuredTimer = Math.max(0, herbivore.injuredTimer - dt);
    } else if (
      herbivore.health < herbivore.maxHealth &&
      herbivore.energy > herbivore.maxEnergy * 0.55 &&
      herbivore.hunger < 55
    ) {
      herbivore.health = Math.min(
        herbivore.maxHealth,
        herbivore.health + 1.6 * dt
      );
    }

    // 1. Threat check: flee nearest alive carnivore in vision range
    const nearestThreat = carnivoreGrid.findNearest(
      herbivore.x,
      herbivore.z,
      herbivore.visionRange,
      (c) => c.alive
    );

    if (nearestThreat) {
      // Interrupt grazing immediately when a predator approaches
      herbivore.grazingProgress = 0;
      herbivore.grazingPlantId = null;

      const threat = nearestThreat.item;
      herbivore.state = 'flee';
      herbivore.targetId = threat.id;
      const awayX = herbivore.x - threat.x;
      const awayZ = herbivore.z - threat.z;
      const awayHeading = Math.atan2(awayX, awayZ);

      // If recently bitten/damaged, walk very slowly while injured before resuming run
      if (herbivore.injuredTimer > 0) {
        herbivore.dashTimer = 0;
        return {
          desiredHeading: awayHeading,
          targetSpeed: herbivore.maxSpeed * 0.42,
        };
      }

      // Angle-aware escape: cut perpendicularly away from the hunter's heading
      const threatDirX = Math.sin(threat.heading);
      const threatDirZ = Math.cos(threat.heading);
      const cross = threatDirX * awayZ - threatDirZ * awayX;
      const smartCutSign = cross >= 0 ? 1 : -1;

      const distSq = nearestThreat.distanceSq;
      const threatDashing = threat.dashTimer > 0;
      const hasStamina = herbivore.energy > herbivore.maxEnergy * 0.2;

      let escapeHeading = awayHeading;
      let speedMult = hasStamina ? 1.02 : 0.92;

      if (herbivore.escapeStyle === 'swift_dash') {
        const triggerDist = threatDashing ? 14.5 : 11.5;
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
          escapeHeading = awayHeading + herbivore.escapeDirSign * 0.95;
          speedMult = 1.48;
        } else if (distSq < 15 * 15) {
          escapeHeading = awayHeading + smartCutSign * 0.34;
        }
      } else if (herbivore.escapeStyle === 'zigzag_sprint') {
        if (
          distSq <= 11.5 * 11.5 &&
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
          awayHeading + cutSign * (herbivore.dashTimer > 0 ? 0.85 : 0.62);
        speedMult = herbivore.dashTimer > 0 ? 1.38 : 1.04;
      } else if (herbivore.escapeStyle === 'gallop_boost') {
        if (
          distSq <= 17 * 17 &&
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
            : 0.14 * smartCutSign);
        speedMult = herbivore.dashTimer > 0 ? 1.34 : 1.03;
      } else {
        if (
          distSq <= 12 * 12 &&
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
            : smartCutSign * 0.45);
        speedMult = herbivore.dashTimer > 0 ? 1.42 : 1.02;
      }

      return {
        desiredHeading: escapeHeading,
        targetSpeed: herbivore.maxSpeed * speedMult,
      };
    }

    // 2. Foraging check: seek nearest available plant and finish grazing over time
    const needsFood =
      herbivore.hunger > 14 ||
      herbivore.energy < herbivore.maxEnergy * 0.92 ||
      herbivore.grazingPlantId !== null;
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
          this.grazePlantStep(herbivore, plant, dt, counters);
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
        return {
          desiredHeading: Math.atan2(
            plant.x - herbivore.x,
            plant.z - herbivore.z
          ),
          targetSpeed:
            herbivore.maxSpeed * (herbivore.injuredTimer > 0 ? 0.45 : 0.82),
        };
      }
    }

    herbivore.grazingProgress = 0;
    herbivore.grazingPlantId = null;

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
          targetSpeed:
            herbivore.maxSpeed * (herbivore.injuredTimer > 0 ? 0.45 : 0.72),
        };
      }
    }

    // 4. Default smooth wander
    herbivore.state = 'wander';
    herbivore.targetId = null;
    herbivore.wanderAngle += rng.range(-1.6, 1.6) * dt;
    return {
      desiredHeading: herbivore.wanderAngle,
      targetSpeed:
        herbivore.maxSpeed * (herbivore.injuredTimer > 0 ? 0.42 : 0.52),
    };
  }

  evaluateCarnivore(
    carnivore: CreatureEntity,
    herbivoreGrid: SpatialGrid<CreatureEntity>,
    carnivoreGrid: SpatialGrid<CreatureEntity>,
    rng: SeededRandom,
    dt: number,
    counters: InteractionCounters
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

    // Slow natural healing when well-fed
    if (
      carnivore.health < carnivore.maxHealth &&
      carnivore.energy > carnivore.maxEnergy * 0.5 &&
      carnivore.hunger < 55
    ) {
      carnivore.health = Math.min(
        carnivore.maxHealth,
        carnivore.health + 1.2 * dt
      );
    }

    // Gather nearby carnivores (split into own packmates vs rival packs)
    const isSolitaryHabitat =
      carnivore.homeBiome === 'rainforest' || carnivore.homeBiome === 'desert';
    const packRadius = isSolitaryHabitat ? 22 : 44;
    carnivoreGrid.queryRadius(
      carnivore.x,
      carnivore.z,
      packRadius,
      this.nearbyPackmates
    );

    // Check closest rival-pack hunter (packs hate other packs and avoid their territory)
    let nearestRival: CreatureEntity | null = null;
    let nearestRivalDistSq = 32 * 32;
    for (let i = 0; i < this.nearbyPackmates.length; i++) {
      const other = this.nearbyPackmates[i];
      if (!other.alive || other.id === carnivore.id) continue;
      if (other.packId === carnivore.packId) continue;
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

    // Satiated predator rests/patrols calmly within its own territory
    const isSatiated =
      carnivore.hunger < 22 && carnivore.energy > carnivore.maxEnergy * 0.78;
    if (isSatiated) {
      carnivore.state = 'rest';
      carnivore.targetId = null;
      carnivore.wanderAngle += rng.range(-0.7, 0.7) * dt;
      return {
        desiredHeading: carnivore.wanderAngle,
        targetSpeed: carnivore.maxSpeed * 0.22,
      };
    }

    // Find nearest herbivore prey directly in vision OR join a SAME-PACK mate's active hunt
    const directPrey = herbivoreGrid.findNearest(
      carnivore.x,
      carnivore.z,
      carnivore.visionRange,
      (h) => h.alive
    );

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
        carnivore.hunger >= 36 ||
        carnivore.energy < carnivore.maxEnergy * 0.7 ||
        rivalPrey.item.health < rivalPrey.item.maxHealth * 0.85 ||
        !chosenPrey;
      if (
        rivalThreatOrHungry &&
        (!chosenPrey || rivalPrey.distanceSq < chosenDistSq * 0.75)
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

      // Close-range pounce jump toward prey
      if (
        chosenDistSq <= 12.5 * 12.5 &&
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
          const mod = roleIndex % 3;
          flankAngle = mod === 1 ? 0.42 : mod === 2 ? -0.42 : 0;
        }
      }

      const speedMult =
        carnivore.dashTimer > 0
          ? 1.56
          : carnivore.recoveryTimer > 0
            ? 0.58
            : carnivore.hasteTimer > 0
              ? 1.26
              : 1.04;

      let chaseHeading =
        Math.atan2(chosenPrey.x - carnivore.x, chosenPrey.z - carnivore.z) +
        flankAngle;

      // Keep clear of rival packs even during a chase unless very close to kill
      if (nearestRival && nearestRivalDistSq < 14 * 14 && chosenDistSq > 8 * 8) {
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
      return {
        desiredHeading: homeHeading,
        targetSpeed: carnivore.maxSpeed * 0.72,
      };
    }

    // Territory tether so packs do not drift into another pack's territory
    if (terrDistSq > 68 * 68) {
      const homeHeading = Math.atan2(terrDx, terrDz);
      const bx = Math.sin(carnivore.wanderAngle) * 0.45 + Math.sin(homeHeading) * 0.55;
      const bz = Math.cos(carnivore.wanderAngle) * 0.45 + Math.cos(homeHeading) * 0.55;
      carnivore.wanderAngle = Math.atan2(bx, bz);
    } else if (!isSolitaryHabitat) {
      let nearestMate: CreatureEntity | null = null;
      let nearestMateDistSq = Infinity;
      for (let i = 0; i < this.nearbyPackmates.length; i++) {
        const mate = this.nearbyPackmates[i];
        if (!mate.alive || mate.id === carnivore.id) continue;
        if (mate.packId !== carnivore.packId) continue;
        const dx = mate.x - carnivore.x;
        const dz = mate.z - carnivore.z;
        const dSq = dx * dx + dz * dz;
        if (dSq > 14 * 14 && dSq < nearestMateDistSq) {
          nearestMateDistSq = dSq;
          nearestMate = mate;
        }
      }
      if (nearestMate) {
        const mateHeading = Math.atan2(
          nearestMate.x - carnivore.x,
          nearestMate.z - carnivore.z
        );
        const blendX =
          Math.sin(carnivore.wanderAngle) * 0.65 + Math.sin(mateHeading) * 0.35;
        const blendZ =
          Math.cos(carnivore.wanderAngle) * 0.65 + Math.cos(mateHeading) * 0.35;
        carnivore.wanderAngle = Math.atan2(blendX, blendZ);
      }
    }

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
        (h) => h.alive && h.id !== player.id
      );
      const carnHit = carnivoreGrid.findNearest(
        player.x,
        player.z,
        reach,
        (c) => c.alive && c.id !== player.id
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

    if (prey.health <= 0) {
      prey.alive = false;
      prey.speed = 0;
      prey.injuredTimer = 0;
      prey.deathCause = `Killed by ${carnivore.speciesName}`;

      // Share kill food with nearby same-pack hunters
      const packSharers: CreatureEntity[] = [];
      for (let i = 0; i < nearbyPackmates.length; i++) {
        const mate = nearbyPackmates[i];
        if (!mate.alive || mate.id === carnivore.id) continue;
        if (mate.packId !== carnivore.packId) continue;
        const dx = mate.x - prey.x;
        const dz = mate.z - prey.z;
        if (dx * dx + dz * dz <= 32 * 32) {
          packSharers.push(mate);
        }
      }

      if (packSharers.length > 0) {
        carnivore.energy = Math.min(carnivore.maxEnergy, carnivore.energy + 58);
        carnivore.hunger = Math.max(0, carnivore.hunger - 52);
        for (let i = 0; i < packSharers.length; i++) {
          const mate = packSharers[i];
          mate.energy = Math.min(mate.maxEnergy, mate.energy + 36);
          mate.hunger = Math.max(0, mate.hunger - 32);
          if (mate.targetId === prey.id) {
            mate.targetId = null;
          }
        }
      } else {
        carnivore.energy = Math.min(carnivore.maxEnergy, carnivore.energy + 82);
        carnivore.hunger = Math.max(0, carnivore.hunger - 70);
      }

      carnivore.dashTimer = 0;
      carnivore.hasteTimer = 0;
      carnivore.recoveryTimer = 0;
      carnivore.biteCooldown = 1.5;
      carnivore.state = 'rest';
      carnivore.targetId = null;
      counters.preyCaught += 1;
      return true;
    }

    // Non-lethal bite: prey survives, slows down injured for ~2.3s before running again
    prey.injuredTimer = 2.3;
    prey.dashTimer = 0;
    prey.grazingProgress = 0;
    prey.grazingPlantId = null;

    carnivore.energy = Math.min(carnivore.maxEnergy, carnivore.energy + 22);
    carnivore.hunger = Math.max(0, carnivore.hunger - 16);
    carnivore.dashTimer = 0;
    carnivore.recoveryTimer = 0.5;
    carnivore.biteCooldown = 2.1;
    return false;
  }
}
