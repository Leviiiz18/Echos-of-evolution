export type BiomeId =
  | 'tundra'
  | 'taiga'
  | 'temperate_meadow'
  | 'temperate_forest'
  | 'rainforest'
  | 'swamp'
  | 'savanna'
  | 'desert'
  | 'alpine';

export type WeatherType =
  | 'clear'
  | 'overcast'
  | 'fog'
  | 'rain'
  | 'thunderstorm'
  | 'snow'
  | 'blizzard'
  | 'sandstorm';

export interface ClimateSample {
  temperature: number; // 0..1 (cold -> hot)
  moisture: number;    // 0..1 (arid -> wet)
}

export interface BiomeInfo {
  id: BiomeId;
  name: string;
  temperature: number;
  moisture: number;
  temperatureC: number;
}

export interface WeatherOptionInfo {
  id: WeatherType;
  label: string;
  allowed: boolean;
}

export interface WeatherSnapshot {
  current: WeatherType;
  target: WeatherType;
  label: string;
  intensity: number;
  auto: boolean;
  lightningFlash: number;
  remainingSeconds: number;
  validWeathers: WeatherType[];
}
