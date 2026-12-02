import { clamp } from "../core/utils.js";

export function applyDamage(health, amount, maximum) {
  const current = clamp(health - amount, 0, maximum);
  return { health: current, defeated: current === 0 };
}

export function restoreHealth(maximum) {
  return maximum;
}
