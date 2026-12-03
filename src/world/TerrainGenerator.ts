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

export const WATER_LEVEL = 5.0;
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
   * Returns 0..1 strength of broad river valley floodplain and wet river channel.
   */
  private getRiverValleyAndChannel(
    x: number,
    z: number
  ): { valley: number; channel: number } {
    const distFromOrigin = Math.hypot(x, z);
    if (distFromOrigin < 22) return { valley: 0, channel: 0 };

    const sx = x + this.offsetX;
    const sz = z + this.offsetZ;
    const warpA = (this.fbm(sx * 0.0052 + 41.2, sz * 0.0052 - 17.8, 2) - 0.5) * 56;
    const warpB = (this.fbm(sx * 0.0052 - 88.4, sz * 0.0052 + 63.1, 2) - 0.5) * 56;

    // Two wide winding river systems carving broad valleys across the world
    const chA = Math.abs(Math.sin((x + warpA) * 0.0082 + Math.cos(z * 0.0062) * 0.9));
    const chB = Math.abs(Math.cos((z + warpB) * 0.0078 + Math.sin(x * 0.0058) * 0.85));
    const minCh = Math.min(chA, chB);

    const rawClimate = this.getRawClimateAt(x, z);
    const moistureAllow = clamp01((rawClimate.moisture - 0.15) / 0.18);
    const originEase = clamp01((distFromOrigin - 22) / 38);
    const gate = moistureAllow * originEase;

    // Flat 1.0 floodplain across entire channel + immediate banks (minCh <= 0.28), tapering out smoothly to hills (minCh <= 0.68)
    const valley = clamp01((0.68 - minCh) / 0.4) * gate;
    const channel = clamp01((0.23 - minCh) / 0.23) * gate;
    return { valley, channel };
  }

  /**
   * Returns 0..1 strength of meandering lowland/forest river channels at (x, z).
   */
  getRiverFactor(x: number, z: number): number {
    return this.getRiverValleyAndChannel(x, z).channel;
  }

  /**
   * Returns 0..1 strength of warm-region sun-baked dirt roads/trails at (x, z).
   */
  getRoadFactor(x: number, z: number): number {
    const distFromOrigin = Math.hypot(x, z);
    if (distFromOrigin < 20) return 0;

    const rawClimate = this.getRawClimateAt(x, z);
    // Trade/game trails wind naturally through warm savanna, desert & warm steppe regions
    const warmAllow =
      clamp01((rawClimate.temperature - 0.47) / 0.16) *
      clamp01((0.68 - rawClimate.moisture) / 0.18);
    if (warmAllow <= 0.02) return 0;

    const sx = x + this.offsetX;
    const sz = z + this.offsetZ;
    const roadWarp =
      (this.fbm(sx * 0.0044 - 31.2, sz * 0.0044 + 52.6, 2) - 0.5) * 46;
    const chR = Math.abs(
      Math.sin((x * 0.62 + z * 0.78 + roadWarp) * 0.0072)
    );
    const rawRoad = clamp01((0.056 - chR) / 0.056);
    if (rawRoad <= 0.01) return 0;

    const { channel } = this.getRiverValleyAndChannel(x, z);
    const dryGate = 1 - clamp01(channel * 2.1);
    return clamp01(rawRoad * warmAllow * dryGate);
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
      WATER_LEVEL +
      0.85 +
      (macro * 0.4 + meso * 0.24 + knolls * 0.1) *
        this.maxHeight *
        0.34 *
        this.reliefScale;
    const highlandBlend = Math.max(0, (macro - 0.52) / 0.48);
    const alpineCrest = Math.pow(Math.max(0, (macro - 0.58) / 0.42), 1.25);
    // Keep the immediate origin clearing passable while lifting distant hills & mountains
    const distFromOrigin = Math.hypot(x, z);
    const originValleyEase = clamp01((distFromOrigin - 18) / 58);
    const { valley: valleyMask, channel: riverMask } =
      this.getRiverValleyAndChannel(x, z);
    const valleySuppression = 1 - Math.min(1, valleyMask * 1.15);
    const mountainBoost =
      (ridge * highlandBlend * 0.95 + alpineCrest * (0.55 + ridge * 0.85)) *
      this.maxHeight *
      1.15 *
      this.reliefScale *
      originValleyEase *
      valleySuppression;

    const rawHeight =
      baseHeight * (1 - aridFactor * 0.18) +
      mountainBoost * (1 - aridFactor * 0.52) +
      aridFactor * duneWave;

    // Carve lake basins (impassable deep center, gently sloping green/sandy shoreline)
    const basinMask =
      clamp01((0.45 - macro) / 0.16) *
      clamp01((rawClimate.moisture - 0.26) / 0.22) *
      (1 - aridFactor) *
      originValleyEase;

    const lakeCore = basinMask * basinMask;
    const lakeFloor = Math.min(
      rawHeight,
      WATER_LEVEL - 0.45 - lakeCore * 2.55 + meso * 0.35
    );
    let h = rawHeight * (1 - basinMask * 0.9) + lakeFloor * (basinMask * 0.9);

    if (valleyMask > 0.01) {
      // Gently ease hills down to low IRL riverbanks (~0.6m..1.5m above water) across a broad floodplain
      const floodplainHeight = WATER_LEVEL + 0.62 + meso * 0.85;
      const flatten = valleyMask * valleyMask * (3 - 2 * valleyMask);
      if (h > floodplainHeight) {
        h = h * (1 - flatten) + floodplainHeight * flatten;
      }
    }

    if (riverMask > 0.008) {
      // Broad IRL U-shaped river channel with gentle sandy banks and deep central water
      const u = riverMask;
      const bankEase = u * u * (3 - 2 * u);
      const centerT = clamp01((u - 0.2) / 0.45);
      const centerSmooth = centerT * centerT * (3 - 2 * centerT);
      const riverFloor =
        WATER_LEVEL + 0.38 - bankEase * 0.95 - centerSmooth * 2.15;
      if (h > riverFloor) {
        h = h * (1 - bankEase) + riverFloor * bankEase;
      }
    }

    // Braided murky Cypress Swamp wetlands & mud hummocks
    const swampFactor =
      clamp01((rawClimate.moisture - 0.72) / 0.22) *
      clamp01((rawClimate.temperature - 0.46) / 0.28) *
      originValleyEase;
    if (swampFactor > 0.02) {
      const marshUndulation =
        this.fbm(sx * 0.045 + 11.4, sz * 0.045 - 23.1, 2) - 0.47;
      const swampFloor = WATER_LEVEL + marshUndulation * 2.8;
      h = h * (1 - swampFactor * 0.82) + swampFloor * (swampFactor * 0.82);
    }

    // Gently level small terrain bumps along warm-region roads
    const roadMask = this.getRoadFactor(x, z);
    if (roadMask > 0.02 && h > WATER_LEVEL + 0.8) {
      const roadGrade =
        Math.max(WATER_LEVEL + 1.2, baseHeight * 0.82 + 0.6);
      const rm = roadMask * roadMask * (3 - 2 * roadMask);
      h = h * (1 - rm * 0.58) + roadGrade * (rm * 0.58);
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

    if (height < WATER_LEVEL + 1.05 && slope < 0.65) {
      const bankBlend = clamp01((WATER_LEVEL + 1.05 - height) / 1.15);
      const deepBlend = clamp01((WATER_LEVEL - height) / 1.25);
      // Warm sandy/pebble riverbank transitioning into rich mineral riverbed
      const shoreR = 0.58 + tint * 0.6;
      const shoreG = 0.51 + tint * 0.5;
      const shoreB = 0.39 + tint * 0.4;
      const bedR = shoreR * (1 - deepBlend) + 0.2 * deepBlend;
      const bedG = shoreG * (1 - deepBlend) + 0.28 * deepBlend;
      const bedB = shoreB * (1 - deepBlend) + 0.26 * deepBlend;
      return [
        base[0] * (1 - bankBlend) + bedR * bankBlend,
        base[1] * (1 - bankBlend) + bedG * bankBlend,
        base[2] * (1 - bankBlend) + bedB * bankBlend,
      ];
    }

    // Warm compacted earthen road / sunlit trade trail in warm regions
    const roadMask = this.getRoadFactor(x, z);
    if (roadMask > 0.05 && height >= WATER_LEVEL + 0.65) {
      const rMix = clamp01((roadMask - 0.05) / 0.55);
      const rutShade = roadMask > 0.5 && roadMask < 0.86 ? 0.88 : 1.0;
      const roadR = (0.74 + tint * 0.5) * rutShade;
      const roadG = (0.58 + tint * 0.45) * rutShade;
      const roadB = (0.37 + tint * 0.3) * rutShade;
      return [
        base[0] * (1 - rMix) + roadR * rMix,
        base[1] * (1 - rMix) + roadG * rMix,
        base[2] * (1 - rMix) + roadB * rMix,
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
