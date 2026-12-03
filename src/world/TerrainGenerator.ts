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

export const WATER_LEVEL = 4.2;
export const DEEP_WATER_LEVEL = WATER_LEVEL - 1.05; // Deeper water blocks animals from walking across rivers/lakes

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
    this.tempBias = rng.range(-0.07, 0.07);
    this.moistBias = rng.range(-0.07, 0.07);
    this.reliefScale = rng.range(0.88, 1.28);
    this.perm = this.buildPermutation(seed);
  }

  /**
   * Evaluates deterministic regional climate (temperature 0..1, moisture 0..1)
   * at world (x, z) before altitude lapse-rate adjustment.
   */
  getRawClimateAt(x: number, z: number): ClimateSample {
    const sx = x + this.offsetX;
    const sz = z + this.offsetZ;
    // Broad continental climate noise so biomes span large, natural regions
    const tempRaw = this.fbm(sx * 0.0022 + 137.4, sz * 0.0022 - 89.2, 3);
    const moistRaw = this.fbm(sx * 0.0024 - 211.7, sz * 0.0024 + 164.5, 3);

    // Gentle latitudinal / planetary climate gradient so cold tundra borders taiga/alpine,
    // temperate biomes sit in the middle, and savanna/desert form warm regions
    const waveTemp =
      Math.sin(x * 0.0026 + this.offsetX * 0.004) * 0.22 +
      Math.cos(z * 0.0021 - this.offsetZ * 0.004) * 0.14;
    const waveMoist =
      Math.cos(z * 0.0025 + this.offsetZ * 0.004) * 0.2 +
      Math.sin(x * 0.002 + this.offsetX * 0.004) * 0.12;

    const temperature = clamp01((tempRaw - 0.28) / 0.44 + this.tempBias + waveTemp);
    const moisture = clamp01((moistRaw - 0.28) / 0.44 + this.moistBias + waveMoist);
    return { temperature, moisture };
  }

  /**
   * Evaluates effective climate at world (x, z), including elevation cooling.
   */
  getClimateAt(x: number, z: number, height?: number): ClimateSample {
    const raw = this.getRawClimateAt(x, z);
    const h = height ?? this.getHeightAt(x, z);
    const heightRatio = this.maxHeight > 0 ? Math.min(1.15, h / this.maxHeight) : 0;
    const lapseCooling = Math.max(0, heightRatio - 0.45) * 0.24;
    return {
      temperature: clamp01(raw.temperature - lapseCooling),
      moisture: raw.moisture,
    };
  }

  /**
   * Returns 0..1 strength of meandering lowland/forest river channels at (x, z).
   */
  getRiverFactor(x: number, z: number): number {
    const distFromOrigin = Math.hypot(x, z);
    // Keep immediate spawn valley clear so starter animals never spawn submerged
    if (distFromOrigin < 28) return 0;

    const sx = x + this.offsetX;
    const sz = z + this.offsetZ;
    const warpA = (this.fbm(sx * 0.0065 + 41.2, sz * 0.0065 - 17.8, 2) - 0.5) * 48;
    const warpB = (this.fbm(sx * 0.0065 - 88.4, sz * 0.0065 + 63.1, 2) - 0.5) * 48;

    // Two broad winding river systems winding across forests and valleys
    const chA = Math.abs(Math.sin((x + warpA) * 0.011 + Math.cos(z * 0.008) * 0.85));
    const chB = Math.abs(Math.cos((z + warpB) * 0.01 + Math.sin(x * 0.0075) * 0.8));

    const riverA = clamp01((0.165 - chA) / 0.165);
    const riverB = clamp01((0.145 - chB) / 0.145);
    const rawRiver = Math.max(riverA, riverB * 0.92);
    if (rawRiver <= 0.01) return 0;

    const rawClimate = this.getRawClimateAt(x, z);
    const moistureAllow = clamp01((rawClimate.moisture - 0.24) / 0.26);
    const originEase = clamp01((distFromOrigin - 28) / 36);
    return clamp01(rawRiver * moistureAllow * originEase);
  }

  /**
   * Returns continuous procedural terrain height at any world (x, z).
   */
  getHeightAt(x: number, z: number): number {
    const sx = x + this.offsetX;
    const sz = z + this.offsetZ;

    // Broad continental rolling hills & wide valleys
    const macro = this.fbm(sx * 0.0052, sz * 0.0052, 3);
    // Pronounced uneven undulations and knolls so land never looks like a flat plane
    const meso = this.fbm(sx * 0.016 + 19.3, sz * 0.016 - 11.7, 3);
    const knolls = this.fbm(sx * 0.038 + 71.2, sz * 0.038 - 52.8, 2);
    // Sharp jagged mountain ridges across elevated regions
    const ridgeRaw =
      1 - Math.abs(this.fbm(sx * 0.0095 - 43.1, sz * 0.0095 + 27.9, 2) * 2 - 1);
    const ridge = Math.pow(ridgeRaw, 1.75);

    // Gentle dunes in arid warm regions
    const rawClimate = this.getRawClimateAt(x, z);
    const aridFactor =
      clamp01((rawClimate.temperature - 0.55) * 2.2) *
      clamp01((0.35 - rawClimate.moisture) * 3.0);
    const duneWave =
      (Math.sin(sx * 0.065 + sz * 0.035 + meso * 3.2) * 0.5 + 0.5) * 2.8;

    const baseHeight =
      Math.max(
        1.5,
        (macro * this.maxHeight * 0.46 +
          meso * this.maxHeight * 0.28 +
          knolls * this.maxHeight * 0.14 -
          1.4) *
          this.reliefScale
      );
    const highlandBlend = Math.max(0, (macro - 0.42) / 0.58);
    const alpineCrest = Math.pow(Math.max(0, (macro - 0.5) / 0.5), 1.3);
    // Keep the immediate origin clearing passable while lifting nearby hills & distant mountains
    const distFromOrigin = Math.hypot(x, z);
    const originValleyEase = clamp01((distFromOrigin - 18) / 58);
    const mountainBoost =
      (ridge * highlandBlend * 0.85 + alpineCrest * (0.45 + ridge * 0.75)) *
      this.maxHeight *
      this.reliefScale *
      originValleyEase;

    const rawHeight =
      baseHeight * (1 - aridFactor * 0.28) +
      mountainBoost * (1 - aridFactor * 0.55) +
      aridFactor * duneWave;

    // Carve deeper lake basins (impassable deep center, wadeable shoreline) and winding forest rivers
    const basinMask =
      clamp01((0.46 - macro) / 0.17) *
      clamp01((rawClimate.moisture - 0.28) / 0.22) *
      (1 - aridFactor) *
      originValleyEase;

    const lakeCore = basinMask * basinMask;
    const lakeFloor = Math.min(
      rawHeight,
      WATER_LEVEL - 0.7 - lakeCore * 2.9 + meso * 0.45
    );
    let h = rawHeight * (1 - basinMask * 0.88) + lakeFloor * (basinMask * 0.88);

    const riverMask = this.getRiverFactor(x, z);
    if (riverMask > 0.01) {
      const channelShape = Math.pow(riverMask, 0.85);
      const riverFloor = WATER_LEVEL - 0.45 - riverMask * riverMask * 2.65;
      if (h > riverFloor) {
        h = h * (1 - channelShape) + riverFloor * channelShape;
      }
    }

    return h;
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
    const rawClimate = this.getRawClimateAt(x, z);
    const climate = this.getClimateAt(x, z, h);
    const id = classifyBiome(climate.temperature, climate.moisture, heightRatio);
    const def = BIOME_DEFINITIONS[id];
    const airHeightRatio =
      this.maxHeight > 0 ? Math.max(WATER_LEVEL, h) / this.maxHeight : 0;
    const temperatureC = computeAmbientTemperatureC(
      id,
      rawClimate.temperature,
      timeOfDay,
      weather,
      rawClimate.moisture,
      airHeightRatio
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

    const base = evaluateBiomeGroundColor(
      climate.temperature,
      climate.moisture,
      heightRatio,
      slope,
      tint
    );

    if (height < WATER_LEVEL + 0.55) {
      const bankBlend = clamp01((WATER_LEVEL + 0.55 - height) / 0.65);
      const deepBlend = clamp01((WATER_LEVEL - height) / 1.1);
      // Warm damp shore pebbles transitioning into rich mineral lakebed
      const shoreR = 0.53 + tint * 0.6;
      const shoreG = 0.48 + tint * 0.5;
      const shoreB = 0.39 + tint * 0.4;
      const bedR = shoreR * (1 - deepBlend) + 0.21 * deepBlend;
      const bedG = shoreG * (1 - deepBlend) + 0.28 * deepBlend;
      const bedB = shoreB * (1 - deepBlend) + 0.27 * deepBlend;
      return [
        base[0] * (1 - bankBlend) + bedR * bankBlend,
        base[1] * (1 - bankBlend) + bedG * bankBlend,
        base[2] * (1 - bankBlend) + bedB * bankBlend,
      ];
    }

    return base;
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
