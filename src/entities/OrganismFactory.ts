import { SeededRandom } from '../engine/Random';
import type { CreatureEntity } from '../types/organism';
import type { TerrainGenerator } from '../world/TerrainGenerator';

export class OrganismFactory {
  private nextCreatureId = 10000;

  resetIds(): void {
    this.nextCreatureId = 10000;
  }

  createHerbivore(
    terrain: TerrainGenerator,
    rng: SeededRandom,
    atPos?: { x: number; z: number }
  ): CreatureEntity {
    const pos = atPos
      ? { x: atPos.x, y: terrain.getHeightAt(atPos.x, atPos.z), z: atPos.z }
      : this.pickSpawnPoint(terrain, rng, terrain.ecosystemRadius * 0.85);
    const heading = rng.range(0, Math.PI * 2);

    return {
      id: this.nextCreatureId++,
      type: 'herbivore',
      x: pos.x,
      y: pos.y,
      z: pos.z,
      vx: 0,
      vz: 0,
      heading,
      energy: rng.range(85, 112),
      maxEnergy: 120,
      hunger: rng.range(15, 35),
      speed: 0,
      maxSpeed: rng.range(6.0, 6.8),
      turnRate: 4.2,
      visionRange: 23,
      catchRadius: 1.5,
      basalDrain: 0.85,
      moveDrain: 0.85,
      hungerRate: 2.5,
      state: 'wander',
      wanderAngle: heading,
      targetId: null,
      alive: true,
      age: 0,
      stridePhase: rng.range(0, Math.PI * 2),
      playerControlled: false,
    };
  }

  createCarnivore(
    terrain: TerrainGenerator,
    rng: SeededRandom,
    atPos?: { x: number; z: number }
  ): CreatureEntity {
    const pos = atPos
      ? { x: atPos.x, y: terrain.getHeightAt(atPos.x, atPos.z), z: atPos.z }
      : this.pickSpawnPoint(terrain, rng, terrain.ecosystemRadius * 0.85);
    const heading = rng.range(0, Math.PI * 2);

    return {
      id: this.nextCreatureId++,
      type: 'carnivore',
      x: pos.x,
      y: pos.y,
      z: pos.z,
      vx: 0,
      vz: 0,
      heading,
      energy: rng.range(120, 150),
      maxEnergy: 170,
      hunger: rng.range(20, 38),
      speed: 0,
      maxSpeed: rng.range(7.4, 8.1),
      turnRate: 3.4,
      visionRange: 27,
      catchRadius: 1.7,
      basalDrain: 1.05,
      moveDrain: 1.05,
      hungerRate: 2.0,
      state: 'wander',
      wanderAngle: heading,
      targetId: null,
      alive: true,
      age: 0,
      stridePhase: rng.range(0, Math.PI * 2),
      playerControlled: false,
    };
  }

  private pickSpawnPoint(
    terrain: TerrainGenerator,
    rng: SeededRandom,
    maxRadius: number
  ): { x: number; y: number; z: number } {
    for (let attempt = 0; attempt < 25; attempt++) {
      const angle = rng.range(0, Math.PI * 2);
      const r = Math.sqrt(rng.next()) * maxRadius;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      const y = terrain.getHeightAt(x, z);
      const slope = terrain.getSlopeAt(x, z);
      if (slope < 0.38) {
        return { x, y, z };
      }
    }
    const y = terrain.getHeightAt(0, 0);
    return { x: 0, y, z: 0 };
  }
}
