import type { SpatialGrid } from '../engine/SpatialGrid';
import type { CreatureEntity, TreeObstacle } from '../types/organism';
import type { PlayerInput } from '../types/simulation';
import {
  DEEP_WATER_LEVEL,
  type TerrainGenerator,
} from '../world/TerrainGenerator';
import type { SteeringIntent } from './InteractionSystem';

function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Updates creature headings, speeds, tree avoidance, soft open-world
 * territory steering, and exact analytical terrain height clamping.
 */
export class MovementSystem {
  private readonly nearbyTrees: TreeObstacle[] = [];
  private readonly nearbyAllies: CreatureEntity[] = [];

  stepCreature(
    creature: CreatureEntity,
    intent: SteeringIntent,
    terrain: TerrainGenerator,
    treeGrid: SpatialGrid<TreeObstacle>,
    dt: number,
    speedMultiplier = 1,
    allyGrid?: SpatialGrid<CreatureEntity> | null
  ): void {
    if (!creature.alive) return;

    if (creature.courtshipTimer > 0) {
      creature.courtshipTimer = Math.max(0, creature.courtshipTimer - dt);
    }
    if (creature.courtshipCooldown > 0) {
      creature.courtshipCooldown = Math.max(0, creature.courtshipCooldown - dt);
    }

    let steerX = Math.sin(intent.desiredHeading);
    let steerZ = Math.cos(intent.desiredHeading);

    // 1. Tree trunk avoidance
    treeGrid.queryRadius(creature.x, creature.z, 3.6, this.nearbyTrees);
    for (let i = 0; i < this.nearbyTrees.length; i++) {
      const tree = this.nearbyTrees[i];
      const dx = creature.x - tree.x;
      const dz = creature.z - tree.z;
      const distSq = dx * dx + dz * dz;
      const avoidDist = tree.radius + 1.2;
      if (distSq > 0.0001 && distSq < avoidDist * avoidDist) {
        const dist = Math.sqrt(distSq);
        const weight = ((avoidDist - dist) / avoidDist) * 2.2;
        steerX += (dx / dist) * weight;
        steerZ += (dz / dist) * weight;
      }
    }

    // 1b. Packmate & herd personal-space separation so packs travel together without stacking
    if (allyGrid) {
      allyGrid.queryRadius(creature.x, creature.z, 3.8, this.nearbyAllies);
      if (creature.state !== 'sleep') {
        for (let i = 0; i < this.nearbyAllies.length; i++) {
          const other = this.nearbyAllies[i];
          if (!other.alive || other.id === creature.id) continue;
          if (creature.state === 'mate' && other.id === creature.targetId) continue;

          const dx = creature.x - other.x;
          const dz = creature.z - other.z;
          const distSq = dx * dx + dz * dz;
          const avoidDist =
            creature.type === 'carnivore' && other.packId === creature.packId
              ? 3.2
              : 2.4;
          if (distSq < avoidDist * avoidDist) {
            const dist = Math.sqrt(Math.max(0.0001, distSq));
            const ux =
              dist > 0.02 ? dx / dist : (creature.id % 2 === 0 ? 1 : -1) * 0.7;
            const uz =
              dist > 0.02 ? dz / dist : (creature.id % 3 === 0 ? 1 : -1) * 0.7;
            const weight = ((avoidDist - dist) / avoidDist) * 2.0;
            steerX += ux * weight;
            steerZ += uz * weight;
          }
        }
      }
    } else {
      this.nearbyAllies.length = 0;
    }

    // 1c. Deep river/lake bank avoidance steering so animals turn along shores instead of walking into deep water
    const aheadX = creature.x + Math.sin(creature.heading) * 3.8;
    const aheadZ = creature.z + Math.cos(creature.heading) * 3.8;
    if (terrain.getHeightAt(aheadX, aheadZ) < DEEP_WATER_LEVEL) {
      const gx =
        terrain.getHeightAt(aheadX + 2.0, aheadZ) -
        terrain.getHeightAt(aheadX - 2.0, aheadZ);
      const gz =
        terrain.getHeightAt(aheadX, aheadZ + 2.0) -
        terrain.getHeightAt(aheadX, aheadZ - 2.0);
      const gLen = Math.hypot(gx, gz);
      if (gLen > 0.001) {
        steerX += (gx / gLen) * 2.8;
        steerZ += (gz / gLen) * 2.8;
      } else {
        steerX = -steerX;
        steerZ = -steerZ;
      }
    }

    // 2. Gentle open-world biome drift only beyond the wide ecosystem radius
    const distFromCenter = Math.sqrt(
      creature.x * creature.x + creature.z * creature.z
    );
    const softEdge = terrain.ecosystemRadius;
    if (distFromCenter > softEdge && distFromCenter > 0.001) {
      const inwardWeight = Math.min(
        3.0,
        ((distFromCenter - softEdge) / 24) * 2.2
      );
      steerX -= (creature.x / distFromCenter) * inwardWeight;
      steerZ -= (creature.z / distFromCenter) * inwardWeight;
      creature.wanderAngle = Math.atan2(-creature.x, -creature.z);
    }

    // 3. Smooth angular turn toward combined steering vector
    // Mid-air pouncing hunters commit along their jump trajectory (making prey angles matter),
    // while swift-dashing herbivores cut sharply into their escape vector.
    const targetHeading = Math.atan2(steerX, steerZ);
    const deltaAngle = normalizeAngle(targetHeading - creature.heading);
    const turnMultiplier =
      creature.dashTimer > 0
        ? creature.type === 'carnivore'
          ? 0.24
          : 1.85
        : 1.0;
    const maxTurn = creature.turnRate * turnMultiplier * dt;
    if (Math.abs(deltaAngle) <= maxTurn) {
      creature.heading = targetHeading;
    } else {
      creature.heading = normalizeAngle(
        creature.heading + Math.sign(deltaAngle) * maxTurn
      );
    }

    // 4. Smooth acceleration/deceleration with instant surge on pounce/dash start
    const desiredSpeed = intent.targetSpeed * speedMultiplier;
    if (creature.dashTimer > 0 && desiredSpeed > creature.maxSpeed) {
      const surgeFloor =
        creature.type === 'carnivore' ? desiredSpeed * 0.9 : desiredSpeed * 0.94;
      if (creature.speed < surgeFloor) {
        creature.speed = surgeFloor;
      }
    }
    const accel =
      (creature.dashTimer > 0
        ? 28
        : creature.hasteTimer > 0
          ? 22
          : 12) * dt;
    if (creature.speed < desiredSpeed) {
      creature.speed = Math.min(desiredSpeed, creature.speed + accel);
    } else {
      creature.speed = Math.max(desiredSpeed, creature.speed - accel);
    }

    creature.vx = Math.sin(creature.heading) * creature.speed;
    creature.vz = Math.cos(creature.heading) * creature.speed;

    let nextX = creature.x + creature.vx * dt;
    let nextZ = creature.z + creature.vz * dt;

    // Soft collision resolve + deep-water crossing barrier
    if (allyGrid && this.nearbyAllies.length > 0) {
      const minSep = 1.65;
      for (let i = 0; i < this.nearbyAllies.length; i++) {
        const other = this.nearbyAllies[i];
        if (!other.alive || other.id === creature.id) continue;
        if (creature.state === 'mate' && other.id === creature.targetId) continue;
        const dx = nextX - other.x;
        const dz = nextZ - other.z;
        const distSq = dx * dx + dz * dz;
        if (distSq < minSep * minSep) {
          const dist = Math.sqrt(distSq);
          const push = (minSep - dist) * 0.55;
          if (dist > 0.02) {
            nextX += (dx / dist) * push;
            nextZ += (dz / dist) * push;
          } else {
            const angle = (creature.id * 2.39996) % (Math.PI * 2);
            nextX += Math.cos(angle) * push;
            nextZ += Math.sin(angle) * push;
          }
        }
      }
    }

    const constrained = this.enforceDeepWaterBarrier(
      creature,
      creature.x,
      creature.z,
      nextX,
      nextZ,
      terrain
    );
    creature.x = constrained.x;
    creature.z = constrained.z;
    creature.y = constrained.y;
    creature.stridePhase += creature.speed * dt * 1.45;
  }

  private enforceDeepWaterBarrier(
    creature: CreatureEntity,
    prevX: number,
    prevZ: number,
    nextX: number,
    nextZ: number,
    terrain: TerrainGenerator
  ): { x: number; y: number; z: number } {
    const hNext = terrain.getHeightAt(nextX, nextZ);
    if (hNext >= DEEP_WATER_LEVEL) {
      return { x: nextX, y: hNext, z: nextZ };
    }

    // Slide cleanly along river/lake shore if either axis keeps dry footing
    const hSlideX = terrain.getHeightAt(nextX, prevZ);
    if (hSlideX >= DEEP_WATER_LEVEL) {
      return { x: nextX, y: hSlideX, z: prevZ };
    }
    const hSlideZ = terrain.getHeightAt(prevX, nextZ);
    if (hSlideZ >= DEEP_WATER_LEVEL) {
      return { x: prevX, y: hSlideZ, z: nextZ };
    }

    // Push slightly toward shallower bank & reverse wander angle along shore
    const prevY = terrain.getHeightAt(prevX, prevZ);
    const gx =
      terrain.getHeightAt(prevX + 1.5, prevZ) -
      terrain.getHeightAt(prevX - 1.5, prevZ);
    const gz =
      terrain.getHeightAt(prevX, prevZ + 1.5) -
      terrain.getHeightAt(prevX, prevZ - 1.5);
    const gLen = Math.hypot(gx, gz);
    if (prevY < DEEP_WATER_LEVEL && gLen > 0.001) {
      const nudgedX = prevX + (gx / gLen) * 0.35;
      const nudgedZ = prevZ + (gz / gLen) * 0.35;
      const ny = terrain.getHeightAt(nudgedX, nudgedZ);
      creature.wanderAngle = Math.atan2(gx, gz);
      return { x: nudgedX, y: ny, z: nudgedZ };
    }

    if (gLen > 0.001) {
      creature.wanderAngle = Math.atan2(gx, gz);
    }
    creature.speed *= 0.45;
    return { x: prevX, y: prevY, z: prevZ };
  }

  /**
   * Direct player steering for a possessed creature (WASD + sprint).
   * Obeys identical tree collisions and terrain height clamping.
   */
  stepPlayerCreature(
    creature: CreatureEntity,
    input: PlayerInput,
    terrain: TerrainGenerator,
    treeGrid: SpatialGrid<TreeObstacle>,
    dt: number,
    speedMultiplier = 1
  ): void {
    if (!creature.alive) return;

    const wasPouncing = creature.type === 'carnivore' && creature.dashTimer > 0;
    if (creature.dashTimer > 0) {
      creature.dashTimer = Math.max(0, creature.dashTimer - dt);
      if (wasPouncing && creature.dashTimer === 0) {
        creature.recoveryTimer = 0.42;
      }
    }
    if (creature.dashCooldown > 0) {
      creature.dashCooldown = Math.max(0, creature.dashCooldown - dt);
    }
    if (creature.recoveryTimer > 0) {
      creature.recoveryTimer = Math.max(0, creature.recoveryTimer - dt);
    }
    if (creature.injuredTimer > 0) {
      creature.injuredTimer = Math.max(0, creature.injuredTimer - dt);
    }
    if (creature.courtshipTimer > 0) {
      creature.courtshipTimer = Math.max(0, creature.courtshipTimer - dt);
    }
    if (creature.courtshipCooldown > 0) {
      creature.courtshipCooldown = Math.max(0, creature.courtshipCooldown - dt);
    }

    if (
      input.dash &&
      creature.dashTimer <= 0 &&
      creature.dashCooldown <= 0 &&
      creature.recoveryTimer <= 0 &&
      creature.injuredTimer <= 0 &&
      creature.energy > creature.maxEnergy * 0.15
    ) {
      if (creature.type === 'carnivore') {
        // Fox pounce jump
        creature.dashTimer = 0.68;
        creature.dashCooldown = 4.2;
      } else {
        // Herbivore swift dash + optional sharp angle cut
        creature.dashTimer = 0.95;
        creature.dashCooldown = 4.0;
        if (input.turn !== 0) {
          creature.heading = normalizeAngle(
            creature.heading + Math.sign(input.turn) * 0.78
          );
        }
      }
      creature.energy = Math.max(0, creature.energy - 5);
    }

    // A = +turn (CCW left), D = -turn (CW right) matching heading atan2(dx, dz)
    const turnScale =
      creature.dashTimer > 0 && creature.type === 'carnivore' ? 0.35 : 0.95;
    creature.heading = normalizeAngle(
      creature.heading + input.turn * creature.turnRate * turnScale * dt
    );

    const sprintBoost =
      creature.injuredTimer > 0
        ? 0.45
        : creature.dashTimer > 0
          ? creature.type === 'carnivore'
            ? 1.56
            : 1.48
          : creature.recoveryTimer > 0
            ? 0.58
            : input.sprint && creature.energy > 12
              ? 1.24
              : 1.0;

    const moveDir =
      creature.dashTimer > 0 && input.forward === 0 ? 1 : input.forward;
    const targetSpeed =
      (moveDir > 0
        ? creature.maxSpeed * sprintBoost * moveDir
        : moveDir < 0
          ? creature.maxSpeed * 0.45 * moveDir
          : 0) * speedMultiplier;

    if (creature.dashTimer > 0 && targetSpeed > creature.maxSpeed) {
      creature.speed = Math.max(creature.speed, targetSpeed * 0.92);
    }

    const accel = (creature.dashTimer > 0 ? 30 : 18) * dt;
    if (creature.speed < targetSpeed) {
      creature.speed = Math.min(targetSpeed, creature.speed + accel);
    } else {
      creature.speed = Math.max(targetSpeed, creature.speed - accel);
    }

    creature.state =
      Math.abs(creature.speed) > 0.4
        ? creature.type === 'carnivore'
          ? 'hunt'
          : 'seekFood'
        : creature.courtshipTimer > 0
          ? 'mate'
          : 'rest';

    let nextX = creature.x + Math.sin(creature.heading) * creature.speed * dt;
    let nextZ = creature.z + Math.cos(creature.heading) * creature.speed * dt;

    // Slide cleanly around tree trunks
    treeGrid.queryRadius(nextX, nextZ, 3.2, this.nearbyTrees);
    for (let i = 0; i < this.nearbyTrees.length; i++) {
      const tree = this.nearbyTrees[i];
      const dx = nextX - tree.x;
      const dz = nextZ - tree.z;
      const distSq = dx * dx + dz * dz;
      const minDist = tree.radius + 0.7;
      if (distSq > 0.0001 && distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq);
        nextX = tree.x + (dx / dist) * minDist;
        nextZ = tree.z + (dz / dist) * minDist;
      }
    }

    const constrained = this.enforceDeepWaterBarrier(
      creature,
      creature.x,
      creature.z,
      nextX,
      nextZ,
      terrain
    );
    creature.vx = Math.sin(creature.heading) * creature.speed;
    creature.vz = Math.cos(creature.heading) * creature.speed;
    creature.x = constrained.x;
    creature.z = constrained.z;
    creature.y = constrained.y;
    creature.stridePhase += Math.abs(creature.speed) * dt * 1.45;
  }
}
