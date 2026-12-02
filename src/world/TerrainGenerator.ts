import { SeededRandom } from '../engine/Random';
import type { BiomeId, BiomeInfo, ClimateSample, WeatherType } from '../types/world';
import {
  BIOME_DEFINITIONS,
  classifyBiome,
  computeAmbientTemperatureC,
  evaluateBiomeGroundColor,
} from './BiomeSystem';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Unbounded procedural 2D FBM terrain and climate generator.
 * Evaluates deterministic terrain height, slope, normal, climate, biome, and
 * biome-blended coloring at any (x, z) coordinate in an endless open world.
 */
export class TerrainGenerator {
  readonly seed: number;
  readonly maxHeight: number;
  readonly ecosystemRadius: number;

  private readonly perm: Uint8Array;
  private readonly offsetX: number;
  private readonly offsetZ: number;
  private readonly tempBias: number;
  private readonly moistBias: number;
  private readonly reliefScale: number;

  constructor(seed: number, ecosystemRadius: number, maxHeight: number) {
    this.seed = seed;
    this.ecosystemRadius = ecosystemRadius;
    this.maxHeight = maxHeight;
    const rng = new SeededRandom(seed);
    this.offsetX = rng.range(-5000, 5000);
    this.offsetZ = rng.range(-5000, 5000);
    this.tempBias = rng.range(-0.28, 0.28);
    this.moistBias = rng.range(-0.28, 0.28);
    this.reliefScale = rng.range(0.82, 1.32);
    this.perm = this.buildPermutation(seed);
  }

  /**
   * Evaluates deterministic regional climate (temperature 0..1, moisture 0..1)
   * at world (x, z) before altitude lapse-rate adjustment.
   */
  getRawClimateAt(x: number, z: number): ClimateSample {
    const sx = x + this.offsetX;
    const sz = z + this.offsetZ;
    const tempRaw = this.fbm(sx * 0.0044 + 137.4, sz * 0.0044 - 89.2, 3);
    const moistRaw = this.fbm(sx * 0.0046 - 211.7, sz * 0.0046 + 164.5, 3);

    // Stretch FBM [0.25..0.75] range to [0..1] + per-seed regional climate shift
    const temperature = clamp01((tempRaw - 0.25) / 0.5 + this.tempBias);
    const moisture = clamp01((moistRaw - 0.25) / 0.5 + this.moistBias);
    return { temperature, moisture };
  }

  /**
   * Evaluates effective climate at world (x, z), including elevation cooling.
   */
  getClimateAt(x: number, z: number, height?: number): ClimateSample {
    const raw = this.getRawClimateAt(x, z);
    const h = height ?? this.getHeightAt(x, z);
    const heightRatio = this.maxHeight > 0 ? h / this.maxHeight : 0;
    const lapseCooling = Math.max(0, heightRatio - 0.45) * 0.36;
    return {
      temperature: clamp01(raw.temperature - lapseCooling),
      moisture: raw.moisture,
    };
  }

  /**
   * Returns continuous procedural terrain height at any world (x, z).
   */
  getHeightAt(x: number, z: number): number {
    const sx = x + this.offsetX;
    const sz = z + this.offsetZ;

    // Broad continental rolling hills & wide valleys
    const macro = this.fbm(sx * 0.0055, sz * 0.0055, 3);
    // Medium meadow undulations
    const meso = this.fbm(sx * 0.017 + 19.3, sz * 0.017 - 11.7, 3);
    // Subtle ridges in elevated regions
    const ridgeRaw =
      1 - Math.abs(this.fbm(sx * 0.011 - 43.1, sz * 0.011 + 27.9, 2) * 2 - 1);
    const ridge = ridgeRaw * ridgeRaw;

    // Gentle dunes in arid warm regions
    const rawClimate = this.getRawClimateAt(x, z);
    const aridFactor =
      clamp01((rawClimate.temperature - 0.55) * 2.2) *
      clamp01((0.35 - rawClimate.moisture) * 3.0);
    const duneWave =
      (Math.sin(sx * 0.065 + sz * 0.035 + meso * 3.2) * 0.5 + 0.5) * 2.2;

    const baseHeight =
      (macro * this.maxHeight * 0.7 + meso * this.maxHeight * 0.26) *
      this.reliefScale;
    const highlandBlend = Math.max(0, (macro - 0.5) / 0.5);
    // Keep the immediate origin clearing a gentle valley floor for starting herds
    const distFromOrigin = Math.hypot(x, z);
    const originValleyEase = clamp01((distFromOrigin - 24) / 80);
    const mountainBoost =
      ridge * highlandBlend * this.maxHeight * 0.7 * this.reliefScale * originValleyEase;

    return (
      baseHeight * (1 - aridFactor * 0.35) +
      mountainBoost * (1 - aridFactor * 0.65) +
      aridFactor * duneWave
    );
  }

  /**
   * Returns the classified IRL biome at world (x, z).
   */
  getBiomeAt(x: number, z: number, height?: number): BiomeId {
    const h = height ?? this.getHeightAt(x, z);
    const heightRatio = this.maxHeight > 0 ? h / this.maxHeight : 0;
    const climate = this.getClimateAt(x, z, h);
    return classifyBiome(climate.temperature, climate.moisture, heightRatio);
  }

  /**
   * Returns full biome metadata and realistic ambient temperature (°C) at (x, z).
   */
  getBiomeInfoAt(
    x: number,
    z: number,
    timeOfDay = 0.5,
    weather: WeatherType = 'clear'
  ): BiomeInfo {
    const h = this.getHeightAt(x, z);
    const heightRatio = this.maxHeight > 0 ? h / this.maxHeight : 0;
    const climate = this.getClimateAt(x, z, h);
    const id = classifyBiome(climate.temperature, climate.moisture, heightRatio);
    const def = BIOME_DEFINITIONS[id];
    const temperatureC = computeAmbientTemperatureC(
      id,
      climate.temperature,
      timeOfDay,
      weather
    );
    return {
      id,
      name: def.name,
      temperature: climate.temperature,
      moisture: climate.moisture,
      temperatureC,
    };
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
   * Computes smooth biome-blended RGB [0..1] vertex color from climate, elevation,
   * slope, and subtle local variation.
   */
  getColorAt(
    x: number,
    z: number,
    height: number,
    slope: number
  ): [number, number, number] {
    const tint = (this.valueNoise(x * 0.045, z * 0.045) - 0.5) * 0.075;
    const heightRatio = this.maxHeight > 0 ? height / this.maxHeight : 0;
    const climate = this.getClimateAt(x, z, height);

    return evaluateBiomeGroundColor(
      climate.temperature,
      climate.moisture,
      heightRatio,
      slope,
      tint
    );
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
