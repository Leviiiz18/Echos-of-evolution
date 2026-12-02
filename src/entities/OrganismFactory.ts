import { SeededRandom } from '../engine/Random';
import type { CreatureEntity, EscapeStyle } from '../types/organism';
import type { BiomeId } from '../types/world';
import type { TerrainGenerator } from '../world/TerrainGenerator';

function pickEscapeStyle(biome: BiomeId, rng: SeededRandom): EscapeStyle {
  const r = rng.next();
  if (biome === 'temperate_meadow' || biome === 'taiga' || biome === 'alpine') {
    if (r < 0.45) return 'swift_dash';
    if (r < 0.72) return 'gallop_boost';
    if (r < 0.88) return 'zigzag_sprint';
    return 'evasive_veer';
  }
  if (biome === 'temperate_forest' || biome === 'rainforest') {
    if (r < 0.36) return 'evasive_veer';
    if (r < 0.68) return 'swift_dash';
    if (r < 0.88) return 'zigzag_sprint';
    return 'gallop_boost';
  }
  if (biome === 'savanna' || biome === 'desert') {
    if (r < 0.4) return 'zigzag_sprint';
    if (r < 0.72) return 'gallop_boost';
    if (r < 0.92) return 'swift_dash';
    return 'evasive_veer';
  }
  // tundra
  if (r < 0.45) return 'swift_dash';
  if (r < 0.75) return 'gallop_boost';
  return 'zigzag_sprint';
}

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
    const homeBiome = terrain.getBiomeAt(pos.x, pos.z, pos.y);
    const heading = rng.range(0, Math.PI * 2);
    const escapeStyle = pickEscapeStyle(homeBiome, rng);

    const speedBonus =
      homeBiome === 'savanna' || homeBiome === 'desert' ? 1.06 : 1.0;
    const energyBonus =
      homeBiome === 'tundra' || homeBiome === 'alpine' ? 1.1 : 1.0;
    const maxEnergy = Math.round(125 * energyBonus);

    return {
      id: this.nextCreatureId++,
      type: 'herbivore',
      x: pos.x,
      y: pos.y,
      z: pos.z,
      vx: 0,
      vz: 0,
      heading,
      energy: rng.range(90, 118) * energyBonus,
      maxEnergy,
      health: Math.round(100 * energyBonus),
      maxHealth: Math.round(100 * energyBonus),
      hunger: rng.range(15, 35),
      speed: 0,
      maxSpeed: rng.range(6.2, 6.9) * speedBonus,
      turnRate:
        escapeStyle === 'zigzag_sprint'
          ? 5.8
          : escapeStyle === 'swift_dash'
            ? 5.4
            : homeBiome === 'rainforest'
              ? 5.2
              : 4.8,
      visionRange: escapeStyle === 'gallop_boost' ? 28 : 26,
      catchRadius: 1.65,
      basalDrain: 0.72,
      moveDrain: 0.76,
      hungerRate: 2.3,
      state: 'wander',
      wanderAngle: heading,
      targetId: null,
      alive: true,
      age: 0,
      stridePhase: rng.range(0, Math.PI * 2),
      playerControlled: false,
      homeBiome,
      dashTimer: 0,
      dashCooldown: 0,
      hasteTimer: 0,
      hasteCooldown: 0,
      recoveryTimer: 0,
      injuredTimer: 0,
      biteCooldown: 0,
      grazingProgress: 0,
      grazingPlantId: null,
      packId: 0,
      territoryX: pos.x,
      territoryZ: pos.z,
      escapeStyle,
      escapeDirSign: rng.next() < 0.5 ? 1 : -1,
    };
  }

  createCarnivore(
    terrain: TerrainGenerator,
    rng: SeededRandom,
    atPos?: { x: number; z: number },
    packInfo?: { packId: number; territoryX: number; territoryZ: number }
  ): CreatureEntity {
    const pos = atPos
      ? { x: atPos.x, y: terrain.getHeightAt(atPos.x, atPos.z), z: atPos.z }
      : this.pickSpawnPoint(terrain, rng, terrain.ecosystemRadius * 0.85);
    const homeBiome = terrain.getBiomeAt(pos.x, pos.z, pos.y);
    const heading = rng.range(0, Math.PI * 2);

    const speedBonus =
      homeBiome === 'savanna' || homeBiome === 'desert' ? 1.05 : 1.0;
    const energyBonus =
      homeBiome === 'tundra' || homeBiome === 'alpine' ? 1.1 : 1.0;
    const maxEnergy = Math.round(210 * energyBonus);

    return {
      id: this.nextCreatureId++,
      type: 'carnivore',
      x: pos.x,
      y: pos.y,
      z: pos.z,
      vx: 0,
      vz: 0,
      heading,
      energy: rng.range(160, 195) * energyBonus,
      maxEnergy,
      health: Math.round(140 * energyBonus),
      maxHealth: Math.round(140 * energyBonus),
      hunger: rng.range(38, 62),
      speed: 0,
      maxSpeed: rng.range(7.6, 8.4) * speedBonus,
      turnRate: homeBiome === 'rainforest' ? 4.3 : 4.0,
      visionRange: 34,
      catchRadius: 1.95,
      basalDrain: 0.45,
      moveDrain: 0.5,
      hungerRate: 1.55,
      state: 'wander',
      wanderAngle: heading,
      targetId: null,
      alive: true,
      age: 0,
      stridePhase: rng.range(0, Math.PI * 2),
      playerControlled: false,
      homeBiome,
      dashTimer: 0,
      dashCooldown: 0,
      hasteTimer: 0,
      hasteCooldown: 0,
      recoveryTimer: 0,
      injuredTimer: 0,
      biteCooldown: 0,
      grazingProgress: 0,
      grazingPlantId: null,
      packId: packInfo?.packId ?? 1,
      territoryX: packInfo?.territoryX ?? pos.x,
      territoryZ: packInfo?.territoryZ ?? pos.z,
      escapeStyle: 'gallop_boost',
      escapeDirSign: 1,
    };
  }

  /**
   * Picks separated terrain anchors so rival carnivore packs own distinct territories.
   */
  pickPackAnchors(
    terrain: TerrainGenerator,
    rng: SeededRandom,
    count: number
  ): { packId: number; territoryX: number; territoryZ: number }[] {
    const anchors: { packId: number; territoryX: number; territoryZ: number }[] = [];
    const minSepSq = 95 * 95;

    for (let p = 0; p < count; p++) {
      let best = this.pickSpawnPoint(terrain, rng, terrain.ecosystemRadius * 0.74);
      for (let attempt = 0; attempt < 25; attempt++) {
        const candidate = this.pickSpawnPoint(
          terrain,
          rng,
          terrain.ecosystemRadius * 0.74
        );
        let farEnough = true;
        for (const existing of anchors) {
          const dx = candidate.x - existing.territoryX;
          const dz = candidate.z - existing.territoryZ;
          if (dx * dx + dz * dz < minSepSq) {
            farEnough = false;
            break;
          }
        }
        if (farEnough) {
          best = candidate;
          break;
        }
      }
      anchors.push({
        packId: p + 1,
        territoryX: best.x,
        territoryZ: best.z,
      });
    }
    return anchors;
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
