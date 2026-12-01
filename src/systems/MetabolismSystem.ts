import type { CreatureEntity } from '../types/organism';

/**
 * Updates organism age, hunger, and energy drain.
 * Marks organisms dead when energy reaches 0.
 */
export class MetabolismSystem {
  step(creatures: CreatureEntity[], dt: number): number {
    let deaths = 0;

    for (let i = 0; i < creatures.length; i++) {
      const c = creatures[i];
      if (!c.alive) continue;

      c.age += dt;
      c.hunger = Math.min(100, c.hunger + c.hungerRate * dt);

      const speedRatio = c.maxSpeed > 0 ? c.speed / c.maxSpeed : 0;
      const drain = (c.basalDrain + c.moveDrain * speedRatio) * dt;
      c.energy = Math.max(0, c.energy - drain);

      if (c.energy <= 0) {
        c.alive = false;
        c.speed = 0;
        deaths += 1;
      }
    }

    return deaths;
  }
}
