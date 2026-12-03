import type { BiomeId, WeatherType } from '../types/world';

export type TreeStyle = 'conifer' | 'broadleaf' | 'willow' | 'acacia' | 'cactus';

export interface BiomeDefinition {
  id: BiomeId;
  name: string;
  badgeColor: string;
  idealTemp: number;
  idealMoisture: number;
  treeStyle: TreeStyle;
  groundColor: [number, number, number];
  groundLowColor: [number, number, number];
  canopyLowColor: [number, number, number];
  canopyHighColor: [number, number, number];
  trunkColor: [number, number, number];
  rockColor: [number, number, number];
  grassColor: [number, number, number];
  plantLeafColor: [number, number, number];
  herbivoreCoatColor: number;
  herbivoreAccentColor: number;
  carnivoreCoatColor: number;
  carnivoreAccentColor: number;
  treeDensity: number;
  rockDensity: number;
  grassDensity: number;
  plantDensity: number;
  plantRegrowRate: number;
  baseTempC: number;
  diurnalSwingC: number;
  weatherWeights: Partial<Record<WeatherType, number>>;
}

export const ALL_WEATHERS: { id: WeatherType; label: string }[] = [
  { id: 'clear', label: 'Clear' },
  { id: 'overcast', label: 'Overcast' },
  { id: 'fog', label: 'Fog' },
  { id: 'rain', label: 'Rain' },
  { id: 'thunderstorm', label: 'Thunderstorm' },
  { id: 'snow', label: 'Snow' },
  { id: 'blizzard', label: 'Blizzard' },
  { id: 'sandstorm', label: 'Sandstorm' },
];

export const BIOME_DEFINITIONS: Record<BiomeId, BiomeDefinition> = {
  tundra: {
    id: 'tundra',
    name: 'Arctic Tundra',
    badgeColor: '#a8d8ea',
    idealTemp: 0.12,
    idealMoisture: 0.34,
    treeStyle: 'conifer',
    groundColor: [0.76, 0.82, 0.86],
    groundLowColor: [0.62, 0.68, 0.72],
    canopyLowColor: [0.35, 0.48, 0.46],
    canopyHighColor: [0.74, 0.84, 0.88],
    trunkColor: [0.32, 0.25, 0.2],
    rockColor: [0.46, 0.5, 0.56],
    grassColor: [0.56, 0.64, 0.58],
    plantLeafColor: [0.42, 0.64, 0.58],
    herbivoreCoatColor: 0xe2e8f0,
    herbivoreAccentColor: 0xf8fafc,
    carnivoreCoatColor: 0xb8c7d9,
    carnivoreAccentColor: 0x475569,
    treeDensity: 0.16,
    rockDensity: 1.25,
    grassDensity: 0.24,
    plantDensity: 0.4,
    plantRegrowRate: 0.65,
    baseTempC: -11,
    diurnalSwingC: 6,
    weatherWeights: {
      clear: 0.28,
      overcast: 0.22,
      fog: 0.12,
      snow: 0.24,
      blizzard: 0.14,
    },
  },
  taiga: {
    id: 'taiga',
    name: 'Boreal Taiga',
    badgeColor: '#4e8c6f',
    idealTemp: 0.26,
    idealMoisture: 0.68,
    treeStyle: 'conifer',
    groundColor: [0.24, 0.38, 0.27],
    groundLowColor: [0.18, 0.31, 0.22],
    canopyLowColor: [0.13, 0.32, 0.2],
    canopyHighColor: [0.21, 0.44, 0.3],
    trunkColor: [0.31, 0.21, 0.14],
    rockColor: [0.42, 0.45, 0.48],
    grassColor: [0.26, 0.44, 0.27],
    plantLeafColor: [0.22, 0.58, 0.36],
    herbivoreCoatColor: 0x9c7a5b,
    herbivoreAccentColor: 0xd6c7b2,
    carnivoreCoatColor: 0x6b7280,
    carnivoreAccentColor: 0x262b33,
    treeDensity: 1.55,
    rockDensity: 0.95,
    grassDensity: 0.75,
    plantDensity: 0.85,
    plantRegrowRate: 0.9,
    baseTempC: 3,
    diurnalSwingC: 7,
    weatherWeights: {
      clear: 0.3,
      overcast: 0.24,
      fog: 0.16,
      snow: 0.22,
      blizzard: 0.08,
    },
  },
  alpine: {
    id: 'alpine',
    name: 'Alpine Peaks',
    badgeColor: '#cfd8dc',
    idealTemp: 0.18,
    idealMoisture: 0.55,
    treeStyle: 'conifer',
    groundColor: [0.78, 0.82, 0.86],
    groundLowColor: [0.44, 0.46, 0.49],
    canopyLowColor: [0.2, 0.36, 0.28],
    canopyHighColor: [0.68, 0.76, 0.8],
    trunkColor: [0.32, 0.23, 0.17],
    rockColor: [0.54, 0.57, 0.62],
    grassColor: [0.42, 0.52, 0.42],
    plantLeafColor: [0.34, 0.58, 0.44],
    herbivoreCoatColor: 0xcbd5e1,
    herbivoreAccentColor: 0x64748b,
    carnivoreCoatColor: 0x9aa5b1,
    carnivoreAccentColor: 0x334155,
    treeDensity: 0.12,
    rockDensity: 1.8,
    grassDensity: 0.22,
    plantDensity: 0.35,
    plantRegrowRate: 0.7,
    baseTempC: -5,
    diurnalSwingC: 8,
    weatherWeights: {
      clear: 0.32,
      overcast: 0.2,
      fog: 0.14,
      snow: 0.22,
      blizzard: 0.12,
    },
  },
  temperate_meadow: {
    id: 'temperate_meadow',
    name: 'Temperate Meadow',
    badgeColor: '#56c271',
    idealTemp: 0.5,
    idealMoisture: 0.48,
    treeStyle: 'broadleaf',
    groundColor: [0.24, 0.53, 0.2],
    groundLowColor: [0.19, 0.46, 0.17],
    canopyLowColor: [0.19, 0.47, 0.2],
    canopyHighColor: [0.28, 0.59, 0.26],
    trunkColor: [0.38, 0.26, 0.16],
    rockColor: [0.45, 0.47, 0.49],
    grassColor: [0.28, 0.6, 0.22],
    plantLeafColor: [0.24, 0.69, 0.29],
    herbivoreCoatColor: 0xd9b382,
    herbivoreAccentColor: 0xf4e4c1,
    carnivoreCoatColor: 0xb83b2e,
    carnivoreAccentColor: 0x3b2322,
    treeDensity: 0.65,
    rockDensity: 0.7,
    grassDensity: 1.2,
    plantDensity: 1.15,
    plantRegrowRate: 1.1,
    baseTempC: 19,
    diurnalSwingC: 7,
    weatherWeights: {
      clear: 0.4,
      overcast: 0.22,
      fog: 0.12,
      rain: 0.19,
      thunderstorm: 0.07,
    },
  },
  temperate_forest: {
    id: 'temperate_forest',
    name: 'Temperate Forest',
    badgeColor: '#2e8b57',
    idealTemp: 0.48,
    idealMoisture: 0.76,
    treeStyle: 'broadleaf',
    groundColor: [0.17, 0.41, 0.17],
    groundLowColor: [0.14, 0.35, 0.15],
    canopyLowColor: [0.14, 0.39, 0.18],
    canopyHighColor: [0.24, 0.52, 0.22],
    trunkColor: [0.33, 0.22, 0.13],
    rockColor: [0.41, 0.44, 0.43],
    grassColor: [0.22, 0.52, 0.2],
    plantLeafColor: [0.2, 0.64, 0.27],
    herbivoreCoatColor: 0xa47148,
    herbivoreAccentColor: 0xe6ccb2,
    carnivoreCoatColor: 0x8d3428,
    carnivoreAccentColor: 0x2b1917,
    treeDensity: 1.65,
    rockDensity: 0.8,
    grassDensity: 1.1,
    plantDensity: 1.25,
    plantRegrowRate: 1.15,
    baseTempC: 16,
    diurnalSwingC: 6,
    weatherWeights: {
      clear: 0.34,
      overcast: 0.24,
      fog: 0.14,
      rain: 0.21,
      thunderstorm: 0.07,
    },
  },
  rainforest: {
    id: 'rainforest',
    name: 'Tropical Rainforest',
    badgeColor: '#00b894',
    idealTemp: 0.82,
    idealMoisture: 0.86,
    treeStyle: 'broadleaf',
    groundColor: [0.12, 0.37, 0.16],
    groundLowColor: [0.09, 0.29, 0.13],
    canopyLowColor: [0.08, 0.38, 0.17],
    canopyHighColor: [0.14, 0.52, 0.23],
    trunkColor: [0.28, 0.2, 0.13],
    rockColor: [0.34, 0.39, 0.35],
    grassColor: [0.14, 0.54, 0.21],
    plantLeafColor: [0.14, 0.72, 0.31],
    herbivoreCoatColor: 0x8f8a4c,
    herbivoreAccentColor: 0xc9d17b,
    carnivoreCoatColor: 0xd48c2a,
    carnivoreAccentColor: 0x241911,
    treeDensity: 1.85,
    rockDensity: 0.6,
    grassDensity: 1.45,
    plantDensity: 1.35,
    plantRegrowRate: 1.35,
    baseTempC: 29,
    diurnalSwingC: 4,
    weatherWeights: {
      clear: 0.2,
      overcast: 0.22,
      fog: 0.15,
      rain: 0.29,
      thunderstorm: 0.14,
    },
  },
  swamp: {
    id: 'swamp',
    name: 'Cypress Swamp',
    badgeColor: '#52796f',
    idealTemp: 0.64,
    idealMoisture: 0.94,
    treeStyle: 'willow',
    groundColor: [0.17, 0.26, 0.15],
    groundLowColor: [0.14, 0.21, 0.12],
    canopyLowColor: [0.18, 0.34, 0.17],
    canopyHighColor: [0.26, 0.44, 0.21],
    trunkColor: [0.27, 0.22, 0.16],
    rockColor: [0.32, 0.37, 0.33],
    grassColor: [0.24, 0.43, 0.19],
    plantLeafColor: [0.22, 0.54, 0.24],
    herbivoreCoatColor: 0x5c7c58,
    herbivoreAccentColor: 0xbfd4b2,
    carnivoreCoatColor: 0x455e36,
    carnivoreAccentColor: 0x27331e,
    treeDensity: 1.55,
    rockDensity: 0.55,
    grassDensity: 1.48,
    plantDensity: 1.25,
    plantRegrowRate: 1.25,
    baseTempC: 24,
    diurnalSwingC: 5,
    weatherWeights: {
      clear: 0.22,
      overcast: 0.26,
      fog: 0.28,
      rain: 0.18,
      thunderstorm: 0.06,
    },
  },
  savanna: {
    id: 'savanna',
    name: 'Savanna',
    badgeColor: '#d9a441',
    idealTemp: 0.74,
    idealMoisture: 0.36,
    treeStyle: 'acacia',
    groundColor: [0.62, 0.55, 0.24],
    groundLowColor: [0.54, 0.48, 0.21],
    canopyLowColor: [0.36, 0.44, 0.17],
    canopyHighColor: [0.46, 0.51, 0.19],
    trunkColor: [0.38, 0.28, 0.18],
    rockColor: [0.54, 0.46, 0.36],
    grassColor: [0.68, 0.58, 0.22],
    plantLeafColor: [0.44, 0.56, 0.2],
    herbivoreCoatColor: 0xdfb16b,
    herbivoreAccentColor: 0xf7e3b5,
    carnivoreCoatColor: 0xc98a32,
    carnivoreAccentColor: 0x5c3614,
    treeDensity: 0.42,
    rockDensity: 0.9,
    grassDensity: 0.95,
    plantDensity: 0.78,
    plantRegrowRate: 0.9,
    baseTempC: 28,
    diurnalSwingC: 9,
    weatherWeights: {
      clear: 0.44,
      overcast: 0.16,
      rain: 0.17,
      thunderstorm: 0.09,
      sandstorm: 0.14,
    },
  },
  desert: {
    id: 'desert',
    name: 'Arid Desert',
    badgeColor: '#f3b760',
    idealTemp: 0.88,
    idealMoisture: 0.12,
    treeStyle: 'cactus',
    groundColor: [0.83, 0.69, 0.44],
    groundLowColor: [0.76, 0.61, 0.37],
    canopyLowColor: [0.22, 0.54, 0.27],
    canopyHighColor: [0.26, 0.6, 0.31],
    trunkColor: [0.21, 0.51, 0.25],
    rockColor: [0.66, 0.5, 0.36],
    grassColor: [0.64, 0.56, 0.28],
    plantLeafColor: [0.36, 0.58, 0.31],
    herbivoreCoatColor: 0xe6c796,
    herbivoreAccentColor: 0xfbf0d9,
    carnivoreCoatColor: 0xb87a42,
    carnivoreAccentColor: 0x4f3018,
    treeDensity: 0.36,
    rockDensity: 1.15,
    grassDensity: 0.14,
    plantDensity: 0.28,
    plantRegrowRate: 0.55,
    baseTempC: 37,
    diurnalSwingC: 14,
    weatherWeights: {
      clear: 0.56,
      overcast: 0.12,
      sandstorm: 0.32,
    },
  },
};

const CLIMATE_BIOMES: BiomeDefinition[] = [
  BIOME_DEFINITIONS.tundra,
  BIOME_DEFINITIONS.taiga,
  BIOME_DEFINITIONS.temperate_meadow,
  BIOME_DEFINITIONS.temperate_forest,
  BIOME_DEFINITIONS.rainforest,
  BIOME_DEFINITIONS.swamp,
  BIOME_DEFINITIONS.savanna,
  BIOME_DEFINITIONS.desert,
];

/**
 * Classifies a point (temperature, moisture, heightRatio) into one of the 8 IRL biomes.
 */
export function classifyBiome(
  temperature: number,
  moisture: number,
  heightRatio: number
): BiomeId {
  if (heightRatio > 0.98 || (heightRatio > 0.8 && temperature < 0.46)) {
    return 'alpine';
  }

  let bestId: BiomeId = 'temperate_meadow';
  let bestDistSq = Infinity;

  for (let i = 0; i < CLIMATE_BIOMES.length; i++) {
    const b = CLIMATE_BIOMES[i];
    const dt = temperature - b.idealTemp;
    const dm = moisture - b.idealMoisture;
    const distSq = dt * dt + dm * dm;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestId = b.id;
    }
  }

  return bestId;
}

/**
 * Smoothly blends terrain vertex RGB color across climate biomes, elevation,
 * and slope so biome boundaries look natural without hard seams.
 */
export function evaluateBiomeGroundColor(
  temperature: number,
  moisture: number,
  heightRatio: number,
  slope: number,
  tint: number
): [number, number, number] {
  let wSum = 0;
  let r = 0;
  let g = 0;
  let b = 0;

  const lowBlend = Math.max(0, Math.min(1, heightRatio / 0.35));

  for (let i = 0; i < CLIMATE_BIOMES.length; i++) {
    const def = CLIMATE_BIOMES[i];
    const dt = temperature - def.idealTemp;
    const dm = moisture - def.idealMoisture;
    const weight = Math.exp(-(dt * dt + dm * dm) * 22);
    wSum += weight;

    const br =
      def.groundLowColor[0] +
      (def.groundColor[0] - def.groundLowColor[0]) * lowBlend;
    const bg =
      def.groundLowColor[1] +
      (def.groundColor[1] - def.groundLowColor[1]) * lowBlend;
    const bb =
      def.groundLowColor[2] +
      (def.groundColor[2] - def.groundLowColor[2]) * lowBlend;

    r += br * weight;
    g += bg * weight;
    b += bb * weight;
  }

  if (wSum > 0) {
    r /= wSum;
    g /= wSum;
    b /= wSum;
  }

  if (slope > 0.26) {
    const rockFactor = Math.min(1, (slope - 0.26) / 0.28);
    const warmRock = Math.max(0, Math.min(1, (temperature - 0.45) * 2));
    const rr = 0.41 + warmRock * 0.16;
    const rg = 0.41 + warmRock * 0.05;
    const rb = 0.42 - warmRock * 0.09;
    r += (rr - r) * rockFactor;
    g += (rg - g) * rockFactor;
    b += (rb - b) * rockFactor;
  }

  const alpineThreshold = 0.72 + temperature * 0.28;
  if (heightRatio > alpineThreshold && slope < 0.56) {
    const snowFactor = Math.min(
      0.92,
      ((heightRatio - alpineThreshold) / 0.25) * (1 - slope * 0.7)
    );
    const snowR = 0.84;
    const snowG = 0.88;
    const snowB = 0.92;
    r += (snowR - r) * snowFactor;
    g += (snowG - g) * snowFactor;
    b += (snowB - b) * snowFactor;
  }

  return [
    Math.max(0, Math.min(1, r + tint * 0.55)),
    Math.max(0, Math.min(1, g + tint * 0.8)),
    Math.max(0, Math.min(1, b + tint * 0.45)),
  ];
}

export function getAllowedWeathers(biome: BiomeId): WeatherType[] {
  const weights = BIOME_DEFINITIONS[biome].weatherWeights;
  const result: WeatherType[] = [];
  for (const w of ALL_WEATHERS) {
    if ((weights[w.id] ?? 0) > 0) {
      result.push(w.id);
    }
  }
  return result;
}

export function isWeatherValidForBiome(
  weather: WeatherType,
  biome: BiomeId
): boolean {
  return (BIOME_DEFINITIONS[biome].weatherWeights[weather] ?? 0) > 0;
}

export function pickWeatherForBiome(
  biome: BiomeId,
  rand01: number,
  avoidWeather?: WeatherType
): WeatherType {
  const weights = BIOME_DEFINITIONS[biome].weatherWeights;
  const entries: { id: WeatherType; w: number }[] = [];
  let total = 0;

  for (const item of ALL_WEATHERS) {
    const w = weights[item.id] ?? 0;
    if (w <= 0) continue;
    const adjusted = item.id === avoidWeather ? w * 0.18 : w;
    entries.push({ id: item.id, w: adjusted });
    total += adjusted;
  }

  if (entries.length === 0 || total <= 0) return 'clear';

  let pick = rand01 * total;
  for (let i = 0; i < entries.length; i++) {
    pick -= entries[i].w;
    if (pick <= 0) return entries[i].id;
  }
  return entries[entries.length - 1].id;
}

/**
 * Estimates realistic, spatially continuous ambient temperature (°C) by smoothly
 * interpolating across climate biomes, moisture, elevation lapse rate, time of day, and weather.
 */
export function computeAmbientTemperatureC(
  _biome: BiomeId,
  temperature01: number,
  timeOfDay: number,
  weather: WeatherType,
  moisture01 = 0.5,
  heightRatio = 0.25
): number {
  const diurnal = Math.sin((timeOfDay - 0.375) * Math.PI * 2);

  let wSum = 0;
  let baseTempSum = 0;
  let swingSum = 0;

  for (let i = 0; i < CLIMATE_BIOMES.length; i++) {
    const b = CLIMATE_BIOMES[i];
    const dt = temperature01 - b.idealTemp;
    const dm = moisture01 - b.idealMoisture;
    const w = Math.exp(-(dt * dt + dm * dm) * 4.5);
    wSum += w;
    baseTempSum += b.baseTempC * w;
    swingSum += b.diurnalSwingC * w;
  }

  // Gentle elevation cooling toward alpine air so climbing steep mountains cools gradually
  const clampedH = Math.max(0, Math.min(1.05, heightRatio));
  const alpineT = Math.max(0, Math.min(1, (clampedH - 0.56) / 0.44));
  const alpineSmooth = alpineT * alpineT * (3 - 2 * alpineT);
  const wAlpine = alpineSmooth * (temperature01 < 0.55 ? 0.16 : 0.1) * wSum;
  const alpineDef = BIOME_DEFINITIONS.alpine;
  baseTempSum += alpineDef.baseTempC * wAlpine;
  swingSum += alpineDef.diurnalSwingC * wAlpine;
  wSum += wAlpine;

  const baseTemp = wSum > 1e-6 ? baseTempSum / wSum : 16;
  const diurnalSwing = wSum > 1e-6 ? swingSum / wSum : 8;
  const altitudeCooling = Math.max(0, clampedH - 0.35) * 2.2;

  let tempC = baseTemp - altitudeCooling + (temperature01 - 0.5) * 4 + diurnal * diurnalSwing;

  if (weather === 'rain' || weather === 'thunderstorm') tempC -= 3;
  if (weather === 'snow') tempC -= 4;
  if (weather === 'blizzard') tempC -= 8;
  if (weather === 'overcast' || weather === 'fog') tempC -= 2;
  if (weather === 'sandstorm') tempC += 2;

  return Math.round(tempC);
}
