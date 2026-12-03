import { SeededRandom } from '../engine/Random';
import {
  createFounderGenome,
  expressPhenotype,
  type Genome,
} from '../genetics/Genome';
import type { CreatureEntity, CreatureLocomotion } from '../types/organism';
import { WATER_LEVEL, type TerrainGenerator } from '../world/TerrainGenerator';
import { SPECIES_PROFILES, type SpeciesKind } from './SpeciesCatalog';

export function getLocomotionForSpecies(kind: SpeciesKind): CreatureLocomotion {
  if (kind === 'swamp_croc') return 'amphibious';
  if (kind === 'river_trout') return 'fish';
  if (
    kind === 'golden_eagle' ||
    kind === 'rock_pigeon' ||
    kind === 'coastal_gull'
  ) {
    return 'bird';
  }
  return 'land';
}

export interface OffspringOptions {
  genome: Genome;
  generation: number;
  lineageId: number;
  parentIds: [number, number];
}

export class OrganismFactory {
  private nextCreatureId = 10000;

  resetIds(): void {
    this.nextCreatureId = 10000;
  }

  createHerbivore(
    terrain: TerrainGenerator,
    rng: SeededRandom,
    atPos?: { x: number; z: number },
    offspring?: OffspringOptions
  ): CreatureEntity {
    return this.buildCreature(
      'herbivore',
      terrain,
      rng,
      atPos,
      undefined,
      offspring
    );
  }

  createCarnivore(
    terrain: TerrainGenerator,
    rng: SeededRandom,
    atPos?: { x: number; z: number },
    packInfo?: { packId: number; territoryX: number; territoryZ: number },
    offspring?: OffspringOptions
  ): CreatureEntity {
    return this.buildCreature(
      'carnivore',
      terrain,
      rng,
      atPos,
      packInfo,
      offspring
    );
  }

  createCrocodile(
    terrain: TerrainGenerator,
    rng: SeededRandom,
    atPos: { x: number; z: number },
    packInfo: { packId: number; territoryX: number; territoryZ: number },
    offspring?: OffspringOptions
  ): CreatureEntity {
    return this.buildCreature(
      'carnivore',
      terrain,
      rng,
      atPos,
      packInfo,
      offspring,
      'swamp_croc'
    );
  }

  createFish(
    terrain: TerrainGenerator,
    rng: SeededRandom,
    atPos: { x: number; z: number },
    offspring?: OffspringOptions
  ): CreatureEntity {
    return this.buildCreature(
      'herbivore',
      terrain,
      rng,
      atPos,
      undefined,
      offspring,
      'river_trout'
    );
  }

  createRodent(
    terrain: TerrainGenerator,
    rng: SeededRandom,
    atPos: { x: number; z: number },
    offspring?: OffspringOptions
  ): CreatureEntity {
    return this.buildCreature(
      'herbivore',
      terrain,
      rng,
      atPos,
      undefined,
      offspring,
      'steppe_rodent'
    );
  }

  createBird(
    speciesKind: 'golden_eagle' | 'rock_pigeon' | 'coastal_gull',
    terrain: TerrainGenerator,
    rng: SeededRandom,
    atPos?: { x: number; z: number },
    offspring?: OffspringOptions
  ): CreatureEntity {
    const type = speciesKind === 'golden_eagle' ? 'carnivore' : 'herbivore';
    return this.buildCreature(
      type,
      terrain,
      rng,
      atPos,
      undefined,
      offspring,
      speciesKind
    );
  }

  private buildCreature(
    type: 'herbivore' | 'carnivore',
    terrain: TerrainGenerator,
    rng: SeededRandom,
    atPos?: { x: number; z: number },
    packInfo?: { packId: number; territoryX: number; territoryZ: number },
    offspring?: OffspringOptions,
    forcedSpeciesKind?: SpeciesKind
  ): CreatureEntity {
    const pos = atPos
      ? { x: atPos.x, y: terrain.getHeightAt(atPos.x, atPos.z), z: atPos.z }
      : this.pickSpawnPoint(terrain, rng, terrain.ecosystemRadius * 0.85);
    const homeBiome = terrain.getBiomeAt(pos.x, pos.z, pos.y);
    const heading = rng.range(0, Math.PI * 2);

    const genome: Genome = offspring?.genome
      ? offspring.genome
      : (() => {
          const base = createFounderGenome(type, homeBiome, rng);
          if (forcedSpeciesKind) {
            base.speciesKind = forcedSpeciesKind;
          }
          return base;
        })();
    const locomotion = getLocomotionForSpecies(genome.speciesKind);
    const pheno = expressPhenotype(type, homeBiome, genome);
    const speciesProfile = SPECIES_PROFILES[genome.speciesKind];

    if (locomotion === 'fish') {
      pos.y = Math.max(pos.y + 0.35, WATER_LEVEL - rng.range(0.5, 1.4));
    } else if (locomotion === 'amphibious' && pos.y < WATER_LEVEL) {
      pos.y = WATER_LEVEL - 0.15;
    } else if (locomotion === 'bird') {
      pos.y = Math.max(pos.y, WATER_LEVEL) + rng.range(12, 26);
    }
    const isOffspring = Boolean(offspring);
    const maturityAge = type === 'herbivore' ? 16 : 22;
    const baseLifespan = type === 'herbivore' ? 165 : 215;
    const maxLifespan = Math.round(baseLifespan * Math.pow(genome.sizeGene, 0.35));
    const id = this.nextCreatureId++;

    const turnRate =
      type === 'herbivore'
        ? genome.escapeStyle === 'zigzag_sprint'
          ? 5.8
          : genome.escapeStyle === 'swift_dash'
            ? 5.4
            : homeBiome === 'rainforest'
              ? 5.2
              : 4.8
        : homeBiome === 'rainforest'
          ? 4.3
          : 4.0;

    const initialEnergyRatio = isOffspring
      ? 0.56
      : type === 'herbivore'
        ? rng.range(0.72, 0.94)
        : rng.range(0.76, 0.92);

    return {
      id,
      type,
      locomotion,
      x: pos.x,
      y: pos.y,
      z: pos.z,
      vx: 0,
      vz: 0,
      heading,
      energy: pheno.maxEnergy * initialEnergyRatio,
      maxEnergy: pheno.maxEnergy,
      health: pheno.maxHealth,
      maxHealth: pheno.maxHealth,
      hunger: isOffspring
        ? 24
        : type === 'herbivore'
          ? rng.range(15, 35)
          : rng.range(38, 62),
      thirst: isOffspring ? 14 : rng.range(10, 28),
      speed: 0,
      maxSpeed: pheno.maxSpeed,
      turnRate,
      visionRange: pheno.visionRange,
      catchRadius: type === 'herbivore' ? 1.65 : 1.95,
      basalDrain: pheno.basalDrain,
      moveDrain: pheno.moveDrain,
      hungerRate: type === 'herbivore' ? 2.3 : 1.55,
      state: 'wander',
      wanderAngle: heading,
      targetId: null,
      alive: true,
      age: isOffspring ? 0 : maturityAge,
      stridePhase: rng.range(0, Math.PI * 2),
      playerControlled: false,
      homeBiome,
      dashTimer: 0,
      dashCooldown: 0,
      hasteTimer: 0,
      hasteCooldown: 0,
      recoveryTimer: 0,
      injuredTimer: 0,
      regenDelayTimer: 0,
      biteCooldown: 0,
      grazingProgress: 0,
      grazingPlantId: null,
      camouflaged: false,
      sleepSiteId: null,
      sleepTimer: 0,
      sex: rng.next() < 0.5 ? 'male' : 'female',
      courtshipTimer: 0,
      courtshipCooldown: 0,
      attractionProgress: 0,
      attractedById: null,
      pregnantTimer: 0,
      pregnantDuration: 0,
      pendingMateGenome: null,
      pendingMateId: null,
      altVelY: 0,
      targetAltitude: locomotion === 'bird' ? pos.y : 0,
      burrowed: false,
      burrowTimer:
        genome.speciesKind === 'steppe_rodent' ? rng.range(10, 22) : 0,
      burrowX: pos.x,
      burrowZ: pos.z,
      packId: type === 'carnivore' ? (packInfo?.packId ?? 1) : 0,
      territoryX: packInfo?.territoryX ?? pos.x,
      territoryZ: packInfo?.territoryZ ?? pos.z,
      escapeStyle: type === 'herbivore' ? genome.escapeStyle : 'gallop_boost',
      escapeDirSign: rng.next() < 0.5 ? 1 : -1,
      speciesKind: genome.speciesKind,
      speciesName: speciesProfile.name,
      genome,
      generation: offspring?.generation ?? 1,
      lineageId: offspring?.lineageId ?? id,
      parentIds: offspring?.parentIds ?? null,
      offspringCount: 0,
      mateId: null,
      dispersed: false,
      carryingCarcassId: null,
      reproCooldown: isOffspring ? maturityAge : rng.range(4, 12),
      reproThresholdRatio: pheno.reproThresholdRatio,
      maturityAge,
      maxLifespan,
      growthScale: isOffspring ? 0.58 : 1.0,
      fitness: 0,
      deathCause: null,
      brainDecision: 'Explore',
      brainExplore: 0,
      brainForage: 0,
      brainCaution: 0,
      brainEffort: 0,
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
      if (slope < 0.38 && y >= WATER_LEVEL + 0.25) {
        return { x, y, z };
      }
    }
    const y = terrain.getHeightAt(0, 0);
    return { x: 0, y, z: 0 };
  }
}
