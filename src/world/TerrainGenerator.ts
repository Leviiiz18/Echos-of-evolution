import { SeededRandom } from '../engine/Random';

/**
 * Unbounded procedural 2D FBM terrain generator.
 * Evaluates deterministic terrain height, slope, normal, and biome coloring
 * at any (x, z) coordinate in an endless open world.
 */
export class TerrainGenerator {
  readonly seed: number;
  readonly maxHeight: number;
  readonly ecosystemRadius: number;

  private readonly perm: Uint8Array;

  constructor(seed: number, ecosystemRadius: number, maxHeight: number) {
    this.seed = seed;
    this.ecosystemRadius = ecosystemRadius;
    this.maxHeight = maxHeight;
    this.perm = this.buildPermutation(seed);
  }

  /**
   * Returns continuous procedural terrain height at any world (x, z).
   */
  getHeightAt(x: number, z: number): number {
    // Broad continental rolling hills & wide valleys
    const macro = this.fbm(x * 0.0055, z * 0.0055, 3);
    // Medium meadow undulations
    const meso = this.fbm(x * 0.017 + 19.3, z * 0.017 - 11.7, 3);
    // Subtle ridges in elevated regions
    const ridgeRaw = 1 - Math.abs(this.fbm(x * 0.011 - 43.1, z * 0.011 + 27.9, 2) * 2 - 1);
    const ridge = ridgeRaw * ridgeRaw;

    // Gentle valley floor around origin so starting herds spawn in lush open terrain
    const baseHeight = macro * this.maxHeight * 0.72 + meso * this.maxHeight * 0.28;
    const highlandBlend = Math.max(0, (macro - 0.52) / 0.48);
    return baseHeight + ridge * highlandBlend * this.maxHeight * 0.65;
  }

  /**
   * Computes seamless surface normal via central finite differences.
   * Ensures zero normal seams across streamed terrain chunks.
   */
  getNormalAt(x: number, z: number, step = 1.0): [number, number, number] {
    const hL = this.getHeightAt(x - step, z);
    const hR = this.getHeightAt(x + step, z);
    const hD = this.getHeightAt(x, z - step);
    const hU = this.getHeightAt(x, z + step);

    const nx = hL - hR;
    const ny = 2 * step;
    const nz = hD - hU;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    return [nx / len, ny / len, nz / len];
  }

  /**
   * Estimates terrain slope magnitude (0 = flat, > 0.45 = steep) at world (x, z).
   */
  getSlopeAt(x: number, z: number): number {
    const eps = 1.2;
    const hx1 = this.getHeightAt(x + eps, z);
    const hx0 = this.getHeightAt(x - eps, z);
    const hz1 = this.getHeightAt(x, z + eps);
    const hz0 = this.getHeightAt(x, z - eps);
    const dx = (hx1 - hx0) / (2 * eps);
    const dz = (hz1 - hz0) / (2 * eps);
    return Math.sqrt(dx * dx + dz * dz);
  }

  /**
   * Computes RGB [0..1] vertex color from elevation, slope, and subtle noise variation.
   */
  getColorAt(x: number, z: number, height: number, slope: number): [number, number, number] {
    const tint = (this.valueNoise(x * 0.04, z * 0.04) - 0.5) * 0.08;

    if (slope > 0.42 || height > this.maxHeight * 0.92) {
      // Rocky highland ridge
      const t = Math.min(1, Math.max(0, (height - this.maxHeight * 0.65) / (this.maxHeight * 0.6)));
      return [
        0.39 + t * 0.14 + tint * 0.5,
        0.37 + t * 0.12 + tint * 0.5,
        0.32 + t * 0.11 + tint * 0.5,
      ];
    }

    if (height < this.maxHeight * 0.28) {
      // Rich lowland grass
      return [
        0.19 + tint * 0.5,
        0.47 + tint,
        0.17 + tint * 0.3,
      ];
    }

    // Rolling savanna / open meadow gradient
    const norm = Math.max(0, Math.min(1, height / this.maxHeight));
    return [
      0.24 + norm * 0.15 + tint * 0.6,
      0.5 + (1 - norm * 0.32) * 0.1 + tint,
      0.19 + norm * 0.06 + tint * 0.3,
    ];
  }

  private buildPermutation(seed: number): Uint8Array {
    const rng = new SeededRandom(seed);
    const p = new Uint8Array(512);
    const base = new Uint8Array(256);
    for (let i = 0; i < 256; i++) base[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = rng.int(0, i);
      const tmp = base[i];
      base[i] = base[j];
      base[j] = tmp;
    }
    for (let i = 0; i < 512; i++) p[i] = base[i & 255];
    return p;
  }

  private fbm(x: number, y: number, octaves: number): number {
    let value = 0;
    let amplitude = 0.5;
    let frequency = 1.0;
    let norm = 0;

    for (let i = 0; i < octaves; i++) {
      value += amplitude * this.valueNoise(x * frequency, y * frequency);
      norm += amplitude;
      amplitude *= 0.5;
      frequency *= 2.05;
    }

    return norm > 0 ? value / norm : 0;
  }

  private valueNoise(x: number, y: number): number {
    const xi = Math.floor(x) & 255;
    const yi = Math.floor(y) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);

    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);

    const aa = this.perm[this.perm[xi] + yi] / 255;
    const ab = this.perm[this.perm[xi] + yi + 1] / 255;
    const ba = this.perm[this.perm[xi + 1] + yi] / 255;
    const bb = this.perm[this.perm[xi + 1] + yi + 1] / 255;

    const x1 = aa + u * (ba - aa);
    const x2 = ab + u * (bb - ab);
    return x1 + v * (x2 - x1);
  }
}
