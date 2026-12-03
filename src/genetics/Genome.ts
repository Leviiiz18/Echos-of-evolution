import type { SeededRandom } from '../engine/Random';
import {
  pickSpeciesKind,
  SPECIES_PROFILES,
  type SpeciesKind,
} from '../entities/SpeciesCatalog';
import type { EscapeStyle } from '../types/organism';
import type { BiomeId } from '../types/world';
import {
  createFounderBrain,
  crossoverBrains,
  mutateBrain,
} from './NeuralBrain';

export interface Genome {
  speciesKind: SpeciesKind;
  speedGene: number;
  sizeGene: number;
  visionGene: number;
  efficiencyGene: number;
  reproDriveGene: number;
  coatHueShift: number;
  escapeStyle: EscapeStyle;
  brainWeights: Float32Array;
}

export interface ExpressedPhenotype {
  maxSpeed: number;
  maxHealth: number;
  maxEnergy: number;
  visionRange: number;
  basalDrain: number;
  moveDrain: number;
  reproThresholdRatio: number;
  sizeScale: number;
}

export const GENE_BOUNDS = {
  speedGene: [0.72, 1.38] as const,
  sizeGene: [0.74, 1.36] as const,
  visionGene: [0.75, 1.35] as const,
  efficiencyGene: [0.75, 1.32] as const,
  reproDriveGene: [0.72, 1.28] as const,
  coatHueShift: [-0.15, 0.15] as const,
};

const ALL_ESCAPE_STYLES: EscapeStyle[] = [
  'swift_dash',
  'zigzag_sprint',
  'gallop_boost',
  'evasive_veer',
];

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function pickInitialEscapeStyle(biome: BiomeId, rng: SeededRandom): EscapeStyle {
  const r = rng.next();
  if (biome === 'temperate_meadow' || biome === 'taiga' || biome === 'alpine') {
    if (r < 0.45) return 'swift_dash';
    if (r < 0.72) return 'gallop_boost';
    if (r < 0.88) return 'zigzag_sprint';
    return 'evasive_veer';
  }
  if (biome === 'temperate_forest' || biome === 'rainforest' || biome === 'swamp') {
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
  if (r < 0.45) return 'swift_dash';
  if (r < 0.75) return 'gallop_boost';
  return 'zigzag_sprint';
}

/**
 * Generates an initial Generation-1 founder genome with mild natural variation.
 */
export function createFounderGenome(
  type: 'herbivore' | 'carnivore',
  biome: BiomeId,
  rng: SeededRandom
): Genome {
  return {
    speciesKind: pickSpeciesKind(type, biome, rng),
    speedGene: rng.range(0.92, 1.08),
    sizeGene: rng.range(0.92, 1.08),
    visionGene: rng.range(0.92, 1.08),
    efficiencyGene: rng.range(0.93, 1.07),
    reproDriveGene: rng.range(0.92, 1.08),
    coatHueShift: rng.range(-0.07, 0.07),
    escapeStyle: pickInitialEscapeStyle(biome, rng),
    brainWeights: createFounderBrain(type, rng),
  };
}

/**
 * Performs sexual genetic crossover between two parents.
 */
export function crossoverGenomes(
  a: Genome,
  b: Genome,
  rng: SeededRandom
): Genome {
  const pickOrBlend = (va: number, vb: number): number => {
    const roll = rng.next();
    if (roll < 0.38) return va;
    if (roll < 0.76) return vb;
    return (va + vb) * 0.5;
  };

  return {
    speciesKind: rng.next() < 0.5 ? a.speciesKind : b.speciesKind,
    speedGene: pickOrBlend(a.speedGene, b.speedGene),
    sizeGene: pickOrBlend(a.sizeGene, b.sizeGene),
    visionGene: pickOrBlend(a.visionGene, b.visionGene),
    efficiencyGene: pickOrBlend(a.efficiencyGene, b.efficiencyGene),
    reproDriveGene: pickOrBlend(a.reproDriveGene, b.reproDriveGene),
    coatHueShift: pickOrBlend(a.coatHueShift, b.coatHueShift),
    escapeStyle: rng.next() < 0.5 ? a.escapeStyle : b.escapeStyle,
    brainWeights: crossoverBrains(a.brainWeights, b.brainWeights, rng),
  };
}

/**
 * Applies bounded random mutations to a genome and returns the number of mutated loci.
 */
export function mutateGenome(
  genome: Genome,
  rng: SeededRandom,
  mutationRate = 0.3,
  mutationStrength = 0.09
): { genome: Genome; mutationsApplied: number } {
  let mutationsApplied = 0;

  const mutateScalar = (
    value: number,
    bounds: readonly [number, number],
    strength = mutationStrength
  ): number => {
    if (rng.next() >= mutationRate) return value;
    mutationsApplied += 1;
    // Triangular distribution centered on 0 for realistic small-step drift
    const delta = (rng.next() + rng.next() - 1) * strength;
    return clamp(value + delta, bounds[0], bounds[1]);
  };

  let escapeStyle = genome.escapeStyle;
  if (rng.next() < 0.05) {
    mutationsApplied += 1;
    escapeStyle = ALL_ESCAPE_STYLES[rng.int(0, ALL_ESCAPE_STYLES.length - 1)];
  }

  const brainMut = mutateBrain(genome.brainWeights, rng);
  mutationsApplied += brainMut.mutationsApplied;

  return {
    genome: {
      speciesKind: genome.speciesKind,
      speedGene: mutateScalar(genome.speedGene, GENE_BOUNDS.speedGene),
      sizeGene: mutateScalar(genome.sizeGene, GENE_BOUNDS.sizeGene),
      visionGene: mutateScalar(genome.visionGene, GENE_BOUNDS.visionGene),
      efficiencyGene: mutateScalar(
        genome.efficiencyGene,
        GENE_BOUNDS.efficiencyGene
      ),
      reproDriveGene: mutateScalar(
        genome.reproDriveGene,
        GENE_BOUNDS.reproDriveGene
      ),
      coatHueShift: mutateScalar(
        genome.coatHueShift,
        GENE_BOUNDS.coatHueShift,
        0.05
      ),
      escapeStyle,
      brainWeights: brainMut.weights,
    },
    mutationsApplied,
  };
}

/**
 * Maps an organism's DNA + species/habitat baseline into physical stats with realistic trade-offs.
 */
export function expressPhenotype(
  type: 'herbivore' | 'carnivore',
  homeBiome: BiomeId,
  genome: Genome
): ExpressedPhenotype {
  const species = SPECIES_PROFILES[genome.speciesKind];
  const biomeSpeedBonus =
    homeBiome === 'savanna' || homeBiome === 'desert'
      ? type === 'herbivore'
        ? 1.06
        : 1.05
      : 1.0;
  const biomeEnergyBonus =
    homeBiome === 'tundra' || homeBiome === 'alpine' ? 1.1 : 1.0;

  const effectiveSize = genome.sizeGene * species.sizeMult;
  const effectiveSpeed = genome.speedGene * species.speedMult;
  const effectiveVision = genome.visionGene * species.visionMult;
  const effectiveEfficiency = genome.efficiencyGene * species.efficiencyMult;

  if (type === 'herbivore') {
    const baseSpeed = 6.55 * biomeSpeedBonus;
    const baseEnergy = 125 * biomeEnergyBonus;
    const baseHealth = 100 * biomeEnergyBonus;
    const baseVision = genome.escapeStyle === 'gallop_boost' ? 28 : 26;

    const sizeCost = Math.pow(effectiveSize, 1.15);
    const speedCost = Math.pow(effectiveSpeed, 1.2);
    const visionCost = 0.9 + effectiveVision * 0.1;

    return {
      maxSpeed: baseSpeed * effectiveSpeed,
      maxHealth: Math.round(baseHealth * effectiveSize),
      maxEnergy: Math.round(baseEnergy * effectiveSize),
      visionRange: baseVision * effectiveVision,
      basalDrain: (0.72 * sizeCost * visionCost) / effectiveEfficiency,
      moveDrain: (0.76 * speedCost * sizeCost) / effectiveEfficiency,
      reproThresholdRatio: clamp(0.68 / genome.reproDriveGene, 0.54, 0.84),
      sizeScale: effectiveSize,
    };
  }

  const baseSpeed = 8.0 * biomeSpeedBonus;
  const baseEnergy = 210 * biomeEnergyBonus;
  const baseHealth = 140 * biomeEnergyBonus;

  const sizeCost = Math.pow(effectiveSize, 1.15);
  const speedCost = Math.pow(effectiveSpeed, 1.2);
  const visionCost = 0.9 + effectiveVision * 0.1;

  return {
    maxSpeed: baseSpeed * effectiveSpeed,
    maxHealth: Math.round(baseHealth * effectiveSize),
    maxEnergy: Math.round(baseEnergy * effectiveSize),
    visionRange: 34 * effectiveVision,
    basalDrain: (0.45 * sizeCost * visionCost) / effectiveEfficiency,
    moveDrain: (0.5 * speedCost * sizeCost) / effectiveEfficiency,
    reproThresholdRatio: clamp(0.72 / genome.reproDriveGene, 0.58, 0.86),
    sizeScale: effectiveSize,
  };
}
