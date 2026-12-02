import type { CreatureEntity } from '../types/organism';

/**
 * Updates organism age, juvenile growth, reproduction cooldown, hunger,
 * energy drain, and reproductive fitness.
 */
export class MetabolismSystem {
  step(creatures: CreatureEntity[], dt: number): number {
    let deaths = 0;

    for (let i = 0; i < creatures.length; i++) {
      const c = creatures[i];
      if (!c.alive) continue;

      c.age += dt;
      if (c.reproCooldown > 0) {
        c.reproCooldown = Math.max(0, c.reproCooldown - dt);
      }

      if (c.maturityAge > 0 && c.age < c.maturityAge) {
        c.growthScale = 0.58 + 0.42 * Math.min(1, c.age / c.maturityAge);
      } else {
        c.growthScale = 1.0;
      }

      c.hunger = Math.min(100, c.hunger + c.hungerRate * dt);

      const speedRatio = c.maxSpeed > 0 ? c.speed / c.maxSpeed : 0;
      const drain = (c.basalDrain + c.moveDrain * speedRatio) * dt;
      c.energy = Math.max(0, c.energy - drain);
      c.fitness = c.offspringCount * 12 + c.age * 0.12;

      if (c.energy <= 0) {
        c.alive = false;
        c.speed = 0;
        c.deathCause = 'Starved';
        deaths += 1;
      }
    }

    return deaths;
  }
}
