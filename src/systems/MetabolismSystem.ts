import type { CreatureEntity } from '../types/organism';
import type { WeatherType } from '../types/world';
import type { TerrainGenerator } from '../world/TerrainGenerator';

export interface EnvironmentSelectionContext {
  terrain: TerrainGenerator;
  activeWeather: WeatherType;
  timeOfDay: number;
}

/**
 * Updates organism age, juvenile growth, reproduction cooldown, hunger,
 * climate/weather-driven metabolic selection pressure, natural senescence,
 * and reproductive fitness.
 */
export class MetabolismSystem {
  step(
    creatures: CreatureEntity[],
    dt: number,
    env?: EnvironmentSelectionContext
  ): { starved: number; oldAge: number } {
    let starved = 0;
    let oldAge = 0;

    const stormPressure =
      env &&
      (env.activeWeather === 'blizzard' ||
        env.activeWeather === 'sandstorm' ||
        env.activeWeather === 'thunderstorm')
        ? 1.14
        : env && (env.activeWeather === 'rain' || env.activeWeather === 'snow')
          ? 1.05
          : 1.0;

    for (let i = 0; i < creatures.length; i++) {
      const c = creatures[i];
      if (!c.alive) continue;

      c.age += dt;
      if (c.reproCooldown > 0) {
        c.reproCooldown = Math.max(0, c.reproCooldown - dt);
      }
      if (c.regenDelayTimer > 0) {
        c.regenDelayTimer = Math.max(0, c.regenDelayTimer - dt);
      }

      if (c.maturityAge > 0 && c.age < c.maturityAge) {
        c.growthScale = 0.58 + 0.42 * Math.min(1, c.age / c.maturityAge);
      } else {
        c.growthScale = 1.0;
        if (!c.dispersed && c.parentIds !== null) {
          c.dispersed = true;
          c.brainDecision = 'Leave Nest';
        }
      }

      // Natural senescence death at end of lifespan so generations turn over
      if (c.age >= c.maxLifespan) {
        c.alive = false;
        c.speed = 0;
        c.deathCause = 'Old Age';
        oldAge += 1;
        continue;
      }

      const isSleeping = c.state === 'sleep';
      c.hunger = Math.min(
        100,
        c.hunger + c.hungerRate * (isSleeping ? 0.45 : 1.0) * dt
      );
      const speedRatio = c.maxSpeed > 0 ? c.speed / c.maxSpeed : 0;
      c.thirst = Math.min(
        100,
        c.thirst + (isSleeping ? 0.35 : 0.85 + speedRatio * 0.6) * dt
      );

      // Post-damage delayed health regeneration (significantly faster while sleeping)
      if (
        c.health < c.maxHealth &&
        c.regenDelayTimer <= 0 &&
        c.energy > c.maxEnergy * 0.25 &&
        c.hunger < 85
      ) {
        const regenRate = isSleeping ? 6.5 : 2.4;
        c.health = Math.min(c.maxHealth, c.health + regenRate * dt);
      }

      // Environmental selection pressure from local temperature & storms
      let coldMult = 1.0;
      let heatMult = 1.0;
      if (env) {
        const biomeInfo = env.terrain.getBiomeInfoAt(
          c.x,
          c.z,
          env.timeOfDay,
          env.activeWeather
        );
        if (biomeInfo.temperatureC < 10) {
          // Bergmann's rule: larger bodies lose less heat in freezing biomes
          const coldStress = (10 - biomeInfo.temperatureC) / 30;
          coldMult =
            1 + (coldStress * 0.42) / Math.pow(c.genome.sizeGene, 1.1);
        } else if (biomeInfo.temperatureC > 27) {
          // Heat stress: bulky bodies overheat faster when moving quickly
          const heatStress = (biomeInfo.temperatureC - 27) / 24;
          heatMult =
            1 + heatStress * 0.34 * c.genome.sizeGene * (0.35 + speedRatio);
        }
      }

      // Senescence drain ramp past 82% lifespan
      let ageMult = 1.0;
      if (c.age > c.maxLifespan * 0.82) {
        const t = Math.min(
          1,
          (c.age - c.maxLifespan * 0.82) / (c.maxLifespan * 0.18)
        );
        ageMult = 1.0 + t * 1.4;
      }

      const envBasalMult = coldMult * stormPressure * ageMult;
      const envMoveMult = heatMult * stormPressure;

      if (isSleeping && c.hunger < 80) {
        // Deep sleep gently restores energy while conserving basal drain
        c.energy = Math.min(c.maxEnergy * 0.88, Math.max(c.energy, c.energy + 1.4 * dt));
      } else {
        const drain =
          (c.basalDrain * envBasalMult + c.moveDrain * speedRatio * envMoveMult) *
          dt;
        c.energy = Math.max(0, c.energy - drain);
      }
      c.fitness = c.offspringCount * 12 + c.age * 0.12;

      if (c.energy <= 0) {
        c.alive = false;
        c.speed = 0;
        c.deathCause = 'Starved';
        starved += 1;
      }
    }

    return { starved, oldAge };
  }
}
