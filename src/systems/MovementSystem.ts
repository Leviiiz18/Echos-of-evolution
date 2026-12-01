import type { SpatialGrid } from '../engine/SpatialGrid';
import type { CreatureEntity, TreeObstacle } from '../types/organism';
import type { TerrainGenerator } from '../world/TerrainGenerator';
import type { SteeringIntent } from './InteractionSystem';

function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Updates creature headings, speeds, tree avoidance, boundary steering,
 * and terrain height clamping.
 */
export class MovementSystem {
  private readonly nearbyTrees: TreeObstacle[] = [];

  stepCreature(
    creature: CreatureEntity,
    intent: SteeringIntent,
    terrain: TerrainGenerator,
    treeGrid: SpatialGrid<TreeObstacle>,
    dt: number
  ): void {
    if (!creature.alive) return;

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

    // 2. Soft boundary containment so creatures stay on walkable terrain
    const distFromCenter = Math.sqrt(
      creature.x * creature.x + creature.z * creature.z
    );
    const softEdge = terrain.walkableRadius - 7;
    if (distFromCenter > softEdge && distFromCenter > 0.001) {
      const inwardWeight = Math.min(
        3.5,
        ((distFromCenter - softEdge) / 7) * 2.8
      );
      steerX -= (creature.x / distFromCenter) * inwardWeight;
      steerZ -= (creature.z / distFromCenter) * inwardWeight;
      creature.wanderAngle = Math.atan2(-creature.x, -creature.z);
    }

    // 3. Smooth angular turn toward combined steering vector
    const targetHeading = Math.atan2(steerX, steerZ);
    const deltaAngle = normalizeAngle(targetHeading - creature.heading);
    const maxTurn = creature.turnRate * dt;
    if (Math.abs(deltaAngle) <= maxTurn) {
      creature.heading = targetHeading;
    } else {
      creature.heading = normalizeAngle(
        creature.heading + Math.sign(deltaAngle) * maxTurn
      );
    }

    // 4. Smooth acceleration/deceleration
    const accel = 12 * dt;
    if (creature.speed < intent.targetSpeed) {
      creature.speed = Math.min(intent.targetSpeed, creature.speed + accel);
    } else {
      creature.speed = Math.max(intent.targetSpeed, creature.speed - accel);
    }

    creature.vx = Math.sin(creature.heading) * creature.speed;
    creature.vz = Math.cos(creature.heading) * creature.speed;

    let nextX = creature.x + creature.vx * dt;
    let nextZ = creature.z + creature.vz * dt;

    // Hard clamp inside walkable disk
    const nextDist = Math.sqrt(nextX * nextX + nextZ * nextZ);
    if (nextDist > terrain.walkableRadius) {
      const scale = terrain.walkableRadius / nextDist;
      nextX *= scale;
      nextZ *= scale;
    }

    creature.x = nextX;
    creature.z = nextZ;
    creature.y = terrain.getHeightAt(nextX, nextZ);
    creature.stridePhase += creature.speed * dt * 1.45;
  }
}
