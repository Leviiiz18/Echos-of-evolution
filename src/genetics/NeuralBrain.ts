import type { SeededRandom } from '../engine/Random';

export const BRAIN_INPUT_COUNT = 8;
export const BRAIN_HIDDEN_COUNT = 6;
export const BRAIN_OUTPUT_COUNT = 4;
export const BRAIN_PARAM_COUNT =
  BRAIN_INPUT_COUNT * BRAIN_HIDDEN_COUNT +
  BRAIN_HIDDEN_COUNT +
  BRAIN_HIDDEN_COUNT * BRAIN_OUTPUT_COUNT +
  BRAIN_OUTPUT_COUNT; // 48 + 6 + 24 + 4 = 82 synapses

export const BRAIN_INPUT_LABELS = [
  'Hunger',
  'Energy',
  'Health',
  'Threat',
  'Food/Prey',
  'Mate',
  'Climate',
  'Allies',
] as const;

export const BRAIN_OUTPUT_LABELS = [
  'Explore',
  'Forage/Hunt',
  'Caution/Flee',
  'Effort',
] as const;

export interface BrainEvaluation {
  explore: number; // -1..1
  forage: number;  // -1..1
  caution: number; // -1..1
  effort: number;  // -1..1
}

const W1_OFFSET = 0;
const B1_OFFSET = BRAIN_INPUT_COUNT * BRAIN_HIDDEN_COUNT;
const W2_OFFSET = B1_OFFSET + BRAIN_HIDDEN_COUNT;
const B2_OFFSET = W2_OFFSET + BRAIN_HIDDEN_COUNT * BRAIN_OUTPUT_COUNT;

const hiddenScratch = new Float32Array(BRAIN_HIDDEN_COUNT);

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Generates baseline prior weights for Generation 1 so organisms start with
 * coherent survival instincts plus diverse heritable neural variations.
 */
export function createFounderBrain(
  type: 'herbivore' | 'carnivore',
  rng: SeededRandom
): Float32Array {
  const weights = new Float32Array(BRAIN_PARAM_COUNT);
  for (let i = 0; i < BRAIN_PARAM_COUNT; i++) {
    weights[i] = rng.range(-0.28, 0.28);
  }

  // Wire loose sensory priors through hidden units -> outputs:
  // Hidden 0: Threat awareness, Hidden 1: Hunger/Forage drive, Hidden 2: Energy/Effort, Hidden 3: Explore/Mate
  weights[W1_OFFSET + 3 * BRAIN_HIDDEN_COUNT + 0] += 0.85; // Threat -> H0
  weights[W1_OFFSET + 0 * BRAIN_HIDDEN_COUNT + 1] += 0.78; // Hunger -> H1
  weights[W1_OFFSET + 4 * BRAIN_HIDDEN_COUNT + 1] += 0.72; // Food/Prey -> H1
  weights[W1_OFFSET + 1 * BRAIN_HIDDEN_COUNT + 2] += 0.75; // Energy -> H2
  weights[W1_OFFSET + 6 * BRAIN_HIDDEN_COUNT + 2] -= 0.45; // Climate stress -> temper effort
  weights[W1_OFFSET + 5 * BRAIN_HIDDEN_COUNT + 3] += 0.65; // Mate -> H3
  weights[W1_OFFSET + 7 * BRAIN_HIDDEN_COUNT + 3] += 0.35; // Allies -> H3

  // Map hidden neurons -> 4 behavioral outputs [0:explore, 1:forage, 2:caution, 3:effort]
  weights[W2_OFFSET + 3 * BRAIN_OUTPUT_COUNT + 0] += 0.65;
  weights[W2_OFFSET + 1 * BRAIN_OUTPUT_COUNT + 1] += 0.82;
  weights[W2_OFFSET + 0 * BRAIN_OUTPUT_COUNT + 2] += type === 'herbivore' ? 0.92 : 0.62;
  weights[W2_OFFSET + 2 * BRAIN_OUTPUT_COUNT + 3] += 0.68;

  // Mild output biases for species character
  weights[B2_OFFSET + 1] += type === 'carnivore' ? 0.14 : 0.08;
  weights[B2_OFFSET + 2] += type === 'herbivore' ? 0.16 : -0.05;

  return weights;
}

/**
 * Performs sexual crossover across parent neural weight arrays.
 */
export function crossoverBrains(
  a: Float32Array,
  b: Float32Array,
  rng: SeededRandom
): Float32Array {
  const child = new Float32Array(BRAIN_PARAM_COUNT);
  for (let i = 0; i < BRAIN_PARAM_COUNT; i++) {
    const roll = rng.next();
    if (roll < 0.4) {
      child[i] = a[i];
    } else if (roll < 0.8) {
      child[i] = b[i];
    } else {
      child[i] = (a[i] + b[i]) * 0.5;
    }
  }
  return child;
}

/**
 * Mutates synaptic weights with bounded Gaussian-like triangular drift.
 */
export function mutateBrain(
  weights: Float32Array,
  rng: SeededRandom,
  rate = 0.16,
  strength = 0.24
): { weights: Float32Array; mutationsApplied: number } {
  const next = new Float32Array(weights);
  let mutationsApplied = 0;

  for (let i = 0; i < BRAIN_PARAM_COUNT; i++) {
    if (rng.next() >= rate) continue;
    mutationsApplied += 1;
    const delta = (rng.next() + rng.next() - 1) * strength;
    next[i] = clamp(next[i] + delta, -2.5, 2.5);
  }

  return { weights: next, mutationsApplied };
}

/**
 * Fast allocation-free forward pass of an organism's 8->6->4 feedforward network.
 */
export function evaluateBrain(
  weights: Float32Array,
  inputs: Float32Array,
  out: BrainEvaluation
): void {
  for (let h = 0; h < BRAIN_HIDDEN_COUNT; h++) {
    let sum = weights[B1_OFFSET + h];
    for (let i = 0; i < BRAIN_INPUT_COUNT; i++) {
      sum += inputs[i] * weights[W1_OFFSET + i * BRAIN_HIDDEN_COUNT + h];
    }
    hiddenScratch[h] = Math.tanh(sum);
  }

  for (let o = 0; o < BRAIN_OUTPUT_COUNT; o++) {
    let sum = weights[B2_OFFSET + o];
    for (let h = 0; h < BRAIN_HIDDEN_COUNT; h++) {
      sum += hiddenScratch[h] * weights[W2_OFFSET + h * BRAIN_OUTPUT_COUNT + o];
    }
    const act = Math.tanh(sum);
    if (o === 0) out.explore = act;
    else if (o === 1) out.forage = act;
    else if (o === 2) out.caution = act;
    else out.effort = act;
  }
}

/**
 * Summarizes an organism's evolved resting bias sensitivities for telemetry.
 */
export function summarizeBrainPersonality(weights: Float32Array): {
  exploreBias: number;
  forageBias: number;
  cautionBias: number;
  effortBias: number;
  synapticEnergy: number;
} {
  let sumAbs = 0;
  for (let i = 0; i < BRAIN_PARAM_COUNT; i++) {
    sumAbs += Math.abs(weights[i]);
  }
  return {
    exploreBias: Math.tanh(weights[B2_OFFSET + 0] + weights[W2_OFFSET + 3 * BRAIN_OUTPUT_COUNT + 0] * 0.5),
    forageBias: Math.tanh(weights[B2_OFFSET + 1] + weights[W2_OFFSET + 1 * BRAIN_OUTPUT_COUNT + 1] * 0.5),
    cautionBias: Math.tanh(weights[B2_OFFSET + 2] + weights[W2_OFFSET + 0 * BRAIN_OUTPUT_COUNT + 2] * 0.5),
    effortBias: Math.tanh(weights[B2_OFFSET + 3] + weights[W2_OFFSET + 2 * BRAIN_OUTPUT_COUNT + 3] * 0.5),
    synapticEnergy: sumAbs / BRAIN_PARAM_COUNT,
  };
}
