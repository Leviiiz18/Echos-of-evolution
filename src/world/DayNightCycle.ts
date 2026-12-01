export interface DayNightState {
  timeOfDay: number; // 0..1 (0.25 sunrise, 0.5 noon, 0.75 sunset, 0/1 midnight)
  dayNumber: number;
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

function lerpColor(
  c1: [number, number, number],
  c2: [number, number, number],
  t: number
): [number, number, number] {
  return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
}

/**
 * Lightweight analytical day/night atmosphere calculator.
 * Keeps nighttime bright enough with cool moonlight for clear observation.
 */
export class DayNightCycle {
  timeOfDay = 0.42; // Start mid-morning for inviting lighting
  dayNumber = 1;
  enabled: boolean;
  private readonly dayDurationSeconds: number;

  constructor(dayDurationSeconds: number, enabled: boolean) {
    this.dayDurationSeconds = Math.max(10, dayDurationSeconds);
    this.enabled = enabled;
  }

  reset(enabled: boolean): void {
    this.timeOfDay = 0.42;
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

  evaluate(): DayNightState {
    // Angle: 0.25 -> 0 rad (horizon east), 0.5 -> PI/2 (zenith), 0.75 -> PI (west)
    const sunAngle = (this.timeOfDay - 0.25) * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle);
    const sunZ = 0.35;

    // Normalize direction
    const len = Math.sqrt(sunX * sunX + sunY * sunY + sunZ * sunZ) || 1;
    const dayFactor = Math.max(0, Math.min(1, (sunY + 0.15) / 0.45));
    const twilightFactor = Math.max(0, 1 - Math.abs(sunY) / 0.3);

    // Keep directional light above horizon using moon mirror at night so shadows remain crisp
    const lightDir: [number, number, number] =
      sunY >= -0.05
        ? [sunX / len, Math.max(0.12, sunY) / len, sunZ / len]
        : [-sunX / len, Math.max(0.25, -sunY) / len, -sunZ / len];

    const nightSky: [number, number, number] = [0.06, 0.1, 0.18];
    const dawnSky: [number, number, number] = [0.85, 0.52, 0.38];
    const daySky: [number, number, number] = [0.53, 0.78, 0.94];

    let skyColor = lerpColor(nightSky, daySky, dayFactor);
    skyColor = lerpColor(skyColor, dawnSky, twilightFactor * 0.55);

    const nightSun: [number, number, number] = [0.45, 0.58, 0.85];
    const warmSun: [number, number, number] = [1.0, 0.7, 0.42];
    const noonSun: [number, number, number] = [1.0, 0.97, 0.9];

    let sunColor = lerpColor(nightSun, noonSun, dayFactor);
    sunColor = lerpColor(sunColor, warmSun, twilightFactor * 0.65);

    const sunIntensity = lerp(0.55, 1.85, dayFactor);
    const hemiIntensity = lerp(0.45, 0.85, dayFactor);
    const hemiSkyColor = lerpColor([0.22, 0.3, 0.48], [0.76, 0.9, 1.0], dayFactor);
    const hemiGroundColor = lerpColor([0.1, 0.12, 0.14], [0.28, 0.34, 0.22], dayFactor);

    return {
      timeOfDay: this.timeOfDay,
      dayNumber: this.dayNumber,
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
