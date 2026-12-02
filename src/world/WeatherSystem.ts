import type { SeededRandom } from '../engine/Random';
import type { BiomeId, WeatherSnapshot, WeatherType } from '../types/world';
import {
  ALL_WEATHERS,
  getAllowedWeathers,
  isWeatherValidForBiome,
  pickWeatherForBiome,
} from './BiomeSystem';

export interface AtmosphereModifiers {
  skyTint: [number, number, number];
  skyTintWeight: number;
  fogTint: [number, number, number];
  fogTintWeight: number;
  sunMultiplier: number;
  hemiMultiplier: number;
  fogDensity: number;
  rainIntensity: number;
  snowIntensity: number;
  sandIntensity: number;
  windX: number;
  windZ: number;
  starVisibility: number;
  lightningFlash: number;
}

interface WeatherProfile {
  label: string;
  skyTint: [number, number, number];
  skyTintWeight: number;
  fogTint: [number, number, number];
  fogTintWeight: number;
  sunMultiplier: number;
  hemiMultiplier: number;
  fogDensity: number;
  rainIntensity: number;
  snowIntensity: number;
  sandIntensity: number;
  windStrength: number;
  starVisibility: number;
}

const WEATHER_PROFILES: Record<WeatherType, WeatherProfile> = {
  clear: {
    label: 'Clear',
    skyTint: [0.53, 0.78, 0.94],
    skyTintWeight: 0,
    fogTint: [0.53, 0.78, 0.94],
    fogTintWeight: 0,
    sunMultiplier: 1.0,
    hemiMultiplier: 1.0,
    fogDensity: 0.0036,
    rainIntensity: 0,
    snowIntensity: 0,
    sandIntensity: 0,
    windStrength: 0.25,
    starVisibility: 1.0,
  },
  overcast: {
    label: 'Overcast',
    skyTint: [0.48, 0.54, 0.6],
    skyTintWeight: 0.55,
    fogTint: [0.52, 0.57, 0.62],
    fogTintWeight: 0.5,
    sunMultiplier: 0.54,
    hemiMultiplier: 0.88,
    fogDensity: 0.0052,
    rainIntensity: 0,
    snowIntensity: 0,
    sandIntensity: 0,
    windStrength: 0.45,
    starVisibility: 0.15,
  },
  fog: {
    label: 'Mist & Fog',
    skyTint: [0.68, 0.74, 0.78],
    skyTintWeight: 0.72,
    fogTint: [0.72, 0.77, 0.8],
    fogTintWeight: 0.78,
    sunMultiplier: 0.42,
    hemiMultiplier: 0.92,
    fogDensity: 0.0135,
    rainIntensity: 0,
    snowIntensity: 0,
    sandIntensity: 0,
    windStrength: 0.15,
    starVisibility: 0.05,
  },
  rain: {
    label: 'Rain',
    skyTint: [0.32, 0.4, 0.49],
    skyTintWeight: 0.68,
    fogTint: [0.36, 0.43, 0.51],
    fogTintWeight: 0.65,
    sunMultiplier: 0.38,
    hemiMultiplier: 0.76,
    fogDensity: 0.0072,
    rainIntensity: 0.72,
    snowIntensity: 0,
    sandIntensity: 0,
    windStrength: 0.8,
    starVisibility: 0,
  },
  thunderstorm: {
    label: 'Thunderstorm',
    skyTint: [0.16, 0.21, 0.29],
    skyTintWeight: 0.82,
    fogTint: [0.2, 0.25, 0.33],
    fogTintWeight: 0.78,
    sunMultiplier: 0.24,
    hemiMultiplier: 0.62,
    fogDensity: 0.0092,
    rainIntensity: 1.0,
    snowIntensity: 0,
    sandIntensity: 0,
    windStrength: 1.45,
    starVisibility: 0,
  },
  snow: {
    label: 'Snowfall',
    skyTint: [0.74, 0.81, 0.88],
    skyTintWeight: 0.66,
    fogTint: [0.78, 0.84, 0.9],
    fogTintWeight: 0.7,
    sunMultiplier: 0.64,
    hemiMultiplier: 0.95,
    fogDensity: 0.0068,
    rainIntensity: 0,
    snowIntensity: 0.65,
    sandIntensity: 0,
    windStrength: 0.55,
    starVisibility: 0.05,
  },
  blizzard: {
    label: 'Blizzard',
    skyTint: [0.8, 0.86, 0.92],
    skyTintWeight: 0.86,
    fogTint: [0.84, 0.89, 0.94],
    fogTintWeight: 0.88,
    sunMultiplier: 0.36,
    hemiMultiplier: 0.82,
    fogDensity: 0.015,
    rainIntensity: 0,
    snowIntensity: 1.0,
    sandIntensity: 0,
    windStrength: 1.8,
    starVisibility: 0,
  },
  sandstorm: {
    label: 'Sandstorm',
    skyTint: [0.78, 0.58, 0.34],
    skyTintWeight: 0.84,
    fogTint: [0.82, 0.62, 0.38],
    fogTintWeight: 0.88,
    sunMultiplier: 0.45,
    hemiMultiplier: 0.8,
    fogDensity: 0.0155,
    rainIntensity: 0,
    snowIntensity: 0,
    sandIntensity: 1.0,
    windStrength: 1.75,
    starVisibility: 0,
  },
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerp3(
  c1: [number, number, number],
  c2: [number, number, number],
  t: number
): [number, number, number] {
  return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
}

/**
 * Biome-aware dynamic weather state machine.
 * Enforces physical/climate validity (e.g. no snowstorms in deserts, no sandstorms in rainforests)
 * and smoothly crossfades atmospheric lighting, fog, wind, and precipitation.
 */
export class WeatherSystem {
  current: WeatherType = 'clear';
  target: WeatherType = 'clear';
  transition = 1;
  auto = true;
  remainingSeconds = 60;
  lightningFlash = 0;

  private windAngle = 0.65;
  private nextLightningTimer = 5.0;

  reset(biome: BiomeId, rng: SeededRandom): void {
    this.auto = true;
    const initialWeather =
      rng.next() < 0.6 && isWeatherValidForBiome('clear', biome)
        ? 'clear'
        : pickWeatherForBiome(biome, rng.next());
    this.current = initialWeather;
    this.target = initialWeather;
    this.transition = 1;
    this.remainingSeconds = rng.range(24, 52);
    this.lightningFlash = 0;
    this.nextLightningTimer = rng.range(3.0, 8.0);
    this.windAngle = rng.range(0, Math.PI * 2);
  }

  setAuto(auto: boolean): void {
    this.auto = auto;
  }

  /**
   * Requests a specific weather state. Rejects weather types that are
   * physically incompatible with the active biome.
   */
  setWeather(weather: WeatherType, biome: BiomeId): boolean {
    if (!isWeatherValidForBiome(weather, biome)) {
      return false;
    }

    this.auto = false;
    if (this.target === weather && this.transition >= 0.99) {
      return true;
    }

    // If switching away from an incompatible weather on biome change, drop it immediately
    if (!isWeatherValidForBiome(this.current, biome)) {
      this.current = 'clear';
    } else if (this.transition >= 0.5) {
      this.current = this.target;
    }

    this.target = weather;
    this.transition = this.current === this.target ? 1 : 0;
    return true;
  }

  /**
   * Ensures current and target weather remain physically valid when the camera
   * or possessed creature moves into a different biome (even while paused).
   */
  ensureBiomeCompatibility(biome: BiomeId, rng: SeededRandom): void {
    if (!isWeatherValidForBiome(this.current, biome)) {
      this.current = 'clear';
      if (this.target !== 'clear' && !isWeatherValidForBiome(this.target, biome)) {
        this.target = pickWeatherForBiome(biome, rng.next());
        this.transition = 0;
      }
    }

    if (!isWeatherValidForBiome(this.target, biome)) {
      this.target = pickWeatherForBiome(biome, rng.next(), this.current);
      this.transition = 0;
      this.remainingSeconds = rng.range(45, 90);
    }
  }

  /**
   * Advances smooth crossfade even when simulation time is paused, so
   * panning across biomes visually adapts weather cleanly.
   */
  advanceVisualTransition(dt: number): void {
    if (this.transition < 1) {
      this.transition = Math.min(1, this.transition + dt * 0.35);
      if (this.transition >= 1) {
        this.current = this.target;
      }
    }
  }

  /**
   * Advances weather timers, ensures compatibility when the focal biome changes,
   * and drives thunderstorm lightning flashes.
   */
  update(dt: number, biome: BiomeId, rng: SeededRandom): void {
    this.ensureBiomeCompatibility(biome, rng);

    // 2. Smooth crossfade over ~4.5 seconds
    if (this.transition < 1) {
      this.transition = Math.min(1, this.transition + dt * 0.24);
      if (this.transition >= 1) {
        this.current = this.target;
      }
    }

    // 3. Automatic natural weather cycle
    if (this.auto) {
      this.remainingSeconds -= dt;
      if (this.remainingSeconds <= 0) {
        const next = pickWeatherForBiome(biome, rng.next(), this.target);
        if (next !== this.target) {
          this.current = this.target;
          this.target = next;
          this.transition = 0;
        }
        this.remainingSeconds = rng.range(28, 56);
        this.windAngle += rng.range(-0.7, 0.7);
      }
    }

    // 4. Thunderstorm lightning flashes
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.6);
    }

    const activeWeather = this.transition >= 0.5 ? this.target : this.current;
    if (activeWeather === 'thunderstorm') {
      this.nextLightningTimer -= dt;
      if (this.nextLightningTimer <= 0) {
        this.lightningFlash = 1.0;
        this.nextLightningTimer = rng.range(3.5, 10.5);
      }
    }
  }

  getActiveWeather(): WeatherType {
    return this.transition >= 0.5 ? this.target : this.current;
  }

  getSnapshot(biome: BiomeId): WeatherSnapshot {
    const active = this.getActiveWeather();
    return {
      current: active,
      target: this.target,
      label: WEATHER_PROFILES[active].label,
      intensity: this.transition,
      auto: this.auto,
      lightningFlash: this.lightningFlash,
      remainingSeconds: Math.max(0, Math.round(this.remainingSeconds)),
      validWeathers: getAllowedWeathers(biome),
    };
  }

  getAtmosphereModifiers(): AtmosphereModifiers {
    const a = WEATHER_PROFILES[this.current];
    const b = WEATHER_PROFILES[this.target];
    const t = this.transition;

    const windStrength = lerp(a.windStrength, b.windStrength, t);
    return {
      skyTint: lerp3(a.skyTint, b.skyTint, t),
      skyTintWeight: lerp(a.skyTintWeight, b.skyTintWeight, t),
      fogTint: lerp3(a.fogTint, b.fogTint, t),
      fogTintWeight: lerp(a.fogTintWeight, b.fogTintWeight, t),
      sunMultiplier: lerp(a.sunMultiplier, b.sunMultiplier, t),
      hemiMultiplier: lerp(a.hemiMultiplier, b.hemiMultiplier, t),
      fogDensity: lerp(a.fogDensity, b.fogDensity, t),
      rainIntensity: lerp(a.rainIntensity, b.rainIntensity, t),
      snowIntensity: lerp(a.snowIntensity, b.snowIntensity, t),
      sandIntensity: lerp(a.sandIntensity, b.sandIntensity, t),
      windX: Math.cos(this.windAngle) * windStrength,
      windZ: Math.sin(this.windAngle) * windStrength,
      starVisibility: lerp(a.starVisibility, b.starVisibility, t),
      lightningFlash: this.lightningFlash,
    };
  }

  getCreatureSpeedMultiplier(): number {
    const active = this.getActiveWeather();
    if (active === 'blizzard' || active === 'sandstorm') return 0.86;
    if (active === 'thunderstorm') return 0.94;
    return 1.0;
  }

  getPlantRegrowMultiplier(): number {
    const active = this.getActiveWeather();
    if (active === 'rain' || active === 'thunderstorm') return 1.35;
    if (active === 'overcast' || active === 'fog') return 1.05;
    if (active === 'blizzard' || active === 'sandstorm') return 0.85;
    return 1.0;
  }

  static getLabel(weather: WeatherType): string {
    return (
      ALL_WEATHERS.find((w) => w.id === weather)?.label ??
      WEATHER_PROFILES[weather].label
    );
  }
}
