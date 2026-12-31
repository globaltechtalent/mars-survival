// survival.js — health / oxygen / energy / hunger / thirst / temperature /
// dust storm for Chapter 1 (pure logic, builds on systems.js).
//
// Oxygen comes from the rocket, oxygen plants and cylinders ONLY — never
// from crystals. Thirst refills only by actually drinking (ice/water is
// consumed), not merely by carrying ice. Death is reported, not hidden:
// the caller respawns the astronaut at the rocket.

import { createSurvival, updateSurvival, stormAt } from './systems.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function createSurvivalState(saved) {
  const s = {
    health: 100, oxygen: 100, energy: 100,
    ...createSurvival(), // hunger, thirst, temp, storm
  };
  if (saved && typeof saved === 'object') {
    for (const k of ['health', 'oxygen', 'energy', 'hunger', 'thirst', 'temp', 'storm']) {
      if (Number.isFinite(saved[k])) s[k] = saved[k];
    }
    if (saved.survival && typeof saved.survival === 'object') {
      for (const k of ['hunger', 'thirst', 'temp', 'storm']) {
        if (Number.isFinite(saved.survival[k])) s[k] = saved.survival[k];
      }
    }
  }
  s.health = clamp(s.health, 0, 100);
  s.oxygen = clamp(s.oxygen, 0, 130);
  s.energy = clamp(s.energy, 0, 100);
  s.hunger = clamp(s.hunger, 0, 100);
  s.thirst = clamp(s.thirst, 0, 100);
  return s;
}

/** Oxygen change per second. Crystals deliberately contribute nothing. */
export function oxygenRate(opts = {}) {
  if (opts.inside || opts.nearRocket) return 7;
  const plants = Math.max(0, opts.oxygenPlants || 0);
  const cylinders = Math.max(0, opts.oxygenCylinders || 0);
  const drain = opts.tank ? 0.55 : 1.05;
  return plants * 0.35 + cylinders * 0.8 - drain;
}

/**
 * Advance survival by dt seconds. opts: { inside, nearRocket, nearHeat,
 * nearCamp, running, night, stormIntensity, tank, oxygenPlants,
 * oxygenCylinders, moving }.
 * Returns { warnings: [...], dead } — warnings: 'oxygen'|'health'|'energy'|
 * 'hunger'|'thirst'|'cold'|'storm'.
 */
export function updateSurvivalState(s, dt, opts = {}) {
  const step = Number.isFinite(dt) ? Math.max(0, Math.min(dt, 1)) : 0;
  if (step === 0) return { warnings: warningsOf(s), dead: s.health <= 0 };

  updateSurvival(s, step, {
    nearHeat: !!(opts.nearHeat || opts.inside || opts.nearCamp),
    nearWater: false, // drinking is an explicit consume() action
    running: !!opts.running,
    night: !!opts.night,
    storm: opts.stormIntensity ?? s.storm,
  });

  s.oxygen = clamp(s.oxygen + oxygenRate(opts) * step, 0, 130);

  if (opts.nearCamp || opts.inside) s.energy = clamp(s.energy + 5 * step, 0, 100);
  else if (opts.moving) s.energy = clamp(s.energy - (opts.running ? 2.2 : 0.7) * step, 0, 100);

  if (s.oxygen <= 0) s.health -= 4 * step;
  if (s.hunger <= 0) s.health -= 1.5 * step;
  if (s.thirst <= 0) s.health -= 2 * step;
  if (s.temp < 34 && !opts.inside) s.health -= 1.2 * step;
  if ((opts.nearRocket || opts.inside) && s.oxygen > 20 && s.hunger > 0) {
    s.health = clamp(s.health + 1.6 * step, 0, 100);
  }
  s.health = clamp(s.health, 0, 100);

  return { warnings: warningsOf(s), dead: s.health <= 0 };
}

function warningsOf(s) {
  const w = [];
  if (s.oxygen <= 25) w.push('oxygen');
  if (s.health <= 25) w.push('health');
  if (s.energy <= 15) w.push('energy');
  if (s.hunger <= 20) w.push('hunger');
  if (s.thirst <= 20) w.push('thirst');
  if (s.temp < 34.5) w.push('cold');
  if (s.storm > 0.5) w.push('storm');
  return w;
}

/** Eat/drink from inventory. Consumes the item only when it helps. */
export function consume(s, inv, item) {
  if (item === 'ice') {
    if ((inv.ice || 0) <= 0) return { ok: false, reason: 'none' };
    if (s.thirst >= 100 && s.oxygen >= 130) return { ok: false, reason: 'full' };
    inv.ice--;
    s.thirst = clamp(s.thirst + 45, 0, 100);
    s.oxygen = clamp(s.oxygen + 10, 0, 130);
    return { ok: true };
  }
  if (item === 'food') {
    if ((inv.food || 0) <= 0) return { ok: false, reason: 'none' };
    if (s.hunger >= 100) return { ok: false, reason: 'full' };
    inv.food--;
    s.hunger = clamp(s.hunger + 50, 0, 100);
    return { ok: true };
  }
  return { ok: false, reason: 'unknown' };
}

/** Sleeping in the capsule: full rest, costs a little hunger/thirst. */
export function sleep(s) {
  s.health = 100;
  s.energy = 100;
  s.oxygen = clamp(s.oxygen + 50, 0, 130);
  s.hunger = Math.max(20, s.hunger - 10);
  s.thirst = Math.max(20, s.thirst - 10);
  s.temp = 37;
  return s;
}

/** Wake up at the rocket after death — progress and inventory are kept. */
export function respawn(s) {
  s.health = 65;
  s.oxygen = 90;
  s.energy = Math.max(s.energy, 50);
  s.temp = 37;
  return s;
}

export { stormAt };
export function serializeSurvival(s) {
  return {
    health: s.health, oxygen: s.oxygen, energy: s.energy,
    survival: { hunger: s.hunger, thirst: s.thirst, temp: s.temp, storm: s.storm },
  };
}
