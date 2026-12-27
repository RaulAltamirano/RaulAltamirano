/** Motion primitives. Pure: no DOM, no Three.js, so they run under `node --test`. */

export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const lerp = (a, b, t) => a + (b - a) * t;

export const smoothstep = (t) => {
  const x = clamp(t);
  return x * x * (3 - 2 * x);
};

/**
 * Critically damped spring, integrated with its closed-form solution.
 * Unlike `x += (target - x) * 0.1`, the result does not depend on frame rate,
 * and a long frame can never make it overshoot or blow up.
 */
export class Spring {
  #velocity = 0;

  constructor(value = 0, speed = 6) {
    this.value = value;
    this.speed = speed;
  }

  step(target, dt) {
    const offset = this.value - target;
    const impulse = (this.#velocity + this.speed * offset) * dt;
    const decay = Math.exp(-this.speed * dt);
    this.value = target + (offset + impulse) * decay;
    this.#velocity = (this.#velocity - this.speed * impulse) * decay;
    return this.value;
  }

  snap(target) {
    this.value = target;
    this.#velocity = 0;
    return target;
  }
}
