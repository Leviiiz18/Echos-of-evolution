export interface DayNightState {
  timeOfDay: number; // 0..1 (0.25 sunrise, 0.5 noon, 0.75 sunset, 0/1 midnight)
  dayNumber: number;
  dayFactor: number; // 0 (deep night) .. 1 (full daylight)
  nightFactor: number; // 1 (deep night) .. 0 (daylight)
  sunDir: [number, number, number];
  sunColor: [number, number, number];
  sunIntensity: number;
  hemiSkyColor: [number, number, number];
  hemiGroundColor: [number, number, number];
  hemiIntensity: number;
  skyColor: [number, number, number];
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function lerpColor(
  c1: [number, number, number],
  c2: [number, number, number],
  t: number
): [number, number, number] {
  return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
}

/**
 * Analytical day/night atmosphere calculator with configurable cycle duration.
 * Keeps nighttime bright enough with cool moonlight for clear observation.
 */
export class DayNightCycle {
  timeOfDay = 0.42; // Start mid-morning for inviting lighting
  dayNumber = 1;
  enabled: boolean;
  dayDurationSeconds: number;

  constructor(dayDurationSeconds: number, enabled: boolean) {
    this.dayDurationSeconds = Math.max(30, dayDurationSeconds);
    this.enabled = enabled;
  }

  setDayDuration(seconds: number): void {
    this.dayDurationSeconds = Math.max(30, seconds);
  }

  reset(enabled: boolean, startTimeOfDay = 0.42): void {
    this.timeOfDay = startTimeOfDay;
    this.dayNumber = 1;
    this.enabled = enabled;
  }

  update(dt: number): void {
    if (!this.enabled) return;
    this.timeOfDay += dt / this.dayDurationSeconds;
    if (this.timeOfDay >= 1) {
      this.timeOfDay -= Math.floor(this.timeOfDay);
      this.dayNumber += 1;
    }
  }

  getPhaseLabel(): string {
    const t = this.timeOfDay;
    if (t >= 0.21 && t < 0.31) return 'Dawn';
    if (t >= 0.31 && t < 0.5) return 'Morning';
    if (t >= 0.5 && t < 0.7) return 'Afternoon';
    if (t >= 0.7 && t < 0.8) return 'Dusk';
    return 'Night';
  }

  evaluate(): DayNightState {
    // Angle: 0.25 -> 0 rad (horizon east), 0.5 -> PI/2 (zenith), 0.75 -> PI (west)
    const sunAngle = (this.timeOfDay - 0.25) * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle);
    const sunZ = 0.35;

    // Normalize direction
    const len = Math.sqrt(sunX * sunX + sunY * sunY + sunZ * sunZ) || 1;
    const dayFactor = smoothstep(-0.22, 0.34, sunY);
    const nightFactor = smoothstep(0.08, -0.34, sunY);
    const twilightFactor = Math.pow(
      Math.max(0, 1 - Math.abs(sunY + 0.02) / 0.32),
      1.6
    );

    // Fade sun shadow cleanly down to 0 before swapping to moon so dusk/dawn never pops
    const sunStrength = smoothstep(-0.08, 0.24, sunY);
    const moonStrength = smoothstep(-0.08, -0.34, sunY);
    const useSun = sunY >= -0.08;
    const lightDir: [number, number, number] = useSun
      ? [sunX / len, Math.max(0.08, sunY) / len, sunZ / len]
      : [-sunX / len, Math.max(0.14, -sunY) / len, -sunZ / len];

    const nightSky: [number, number, number] = [0.05, 0.08, 0.16];
    const dawnSky: [number, number, number] = [0.92, 0.54, 0.36];
    const daySky: [number, number, number] = [0.53, 0.78, 0.94];

    let skyColor = lerpColor(nightSky, daySky, dayFactor);
    skyColor = lerpColor(skyColor, dawnSky, twilightFactor * 0.62);

    const nightSun: [number, number, number] = [0.46, 0.6, 0.88];
    const warmSun: [number, number, number] = [1.0, 0.65, 0.34];
    const noonSun: [number, number, number] = [1.0, 0.97, 0.9];

    let sunColor = lerpColor(nightSun, noonSun, dayFactor);
    sunColor = lerpColor(sunColor, warmSun, twilightFactor * 0.72);

    const sunIntensity = 0.05 + 1.85 * sunStrength + 0.48 * moonStrength;
    const hemiIntensity = lerp(0.44, 0.86, dayFactor);
    const hemiSkyColor = lerpColor(
      [0.2, 0.28, 0.46],
      [0.76, 0.9, 1.0],
      dayFactor
    );
    const hemiGroundColor = lerpColor(
      [0.09, 0.11, 0.14],
      [0.28, 0.34, 0.22],
      dayFactor
    );

    return {
      timeOfDay: this.timeOfDay,
      dayNumber: this.dayNumber,
      dayFactor,
      nightFactor,
      sunDir: lightDir,
      sunColor,
      sunIntensity,
      hemiSkyColor,
      hemiGroundColor,
      hemiIntensity,
      skyColor,
    };
  }
}
