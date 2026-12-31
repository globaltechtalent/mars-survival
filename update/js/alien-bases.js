// alien-bases.js — the five fixed alien bases (pure logic, no DOM/Three).
//
// User rules, enforced here:
//   - Aliens do NOT exist at game start and never wander the map. A base's
//     fixed aliens appear only when the player approaches that base.
//   - Each base has a fixed count. Killed aliens NEVER respawn; a cleared
//     base stays cleared forever (also across save/load).
//   - Reload safety: if the game was saved mid-fight (base activated, some
//     aliens still remaining, none alive in the new session), the REMAINING
//     aliens are restored — killed ones are not brought back.
//   - Exactly five bases; the Guardian boss lives only at Base 5.

import { ALIEN_TYPES, typeForSpawn, alienStep } from './aliens-plus.js';

export const BASE_DEFS = Object.freeze([
  { name: 'Alien Base 1', x: 38, z: -54, count: 3 },
  { name: 'Alien Base 2', x: -52, z: -42, count: 4 },
  { name: 'Alien Base 3', x: 62, z: 18, count: 5 },
  { name: 'Alien Base 4', x: -62, z: 32, count: 6 },
  { name: 'Alien Base 5 — Guardian', x: 8, z: -84, count: 9 },
]);

export const ACTIVATION_RADIUS = 24; // player must come this close
export const LEASH_RADIUS = 34;      // aliens never chase beyond this

export function createBaseStates(saved) {
  return BASE_DEFS.map((def, i) => {
    const s = Array.isArray(saved) ? saved[i] : null;
    const remaining = s && Number.isFinite(s.remaining)
      ? Math.min(def.count, Math.max(0, Math.trunc(s.remaining)))
      : def.count;
    return {
      total: def.count,
      remaining,
      activated: !!(s && s.activated),
      cleared: remaining === 0 || !!(s && s.cleared),
      alive: 0, // nothing is alive until activateBase() runs in this session
      kills: def.count - remaining,
      bossKilled: !!(s && s.bossKilled),
    };
  });
}

export function shouldActivate(states, i, playerPos) {
  const st = states[i];
  const def = BASE_DEFS[i];
  if (!st || !def || st.cleared || st.remaining <= 0 || st.alive > 0) return false;
  const d = Math.hypot((playerPos?.x || 0) - def.x, (playerPos?.z || 0) - def.z);
  return d < ACTIVATION_RADIUS;
}

/**
 * Spawn plan for base i, or [] when nothing may spawn (cleared, already
 * fighting, or nobody left). Deterministic ring positions around the base;
 * the game layer creates the meshes. Marks the base activated and alive.
 */
export function activateBase(states, i) {
  const st = states[i];
  const def = BASE_DEFS[i];
  if (!st || !def || st.cleared || st.remaining <= 0 || st.alive > 0) return [];
  st.activated = true;
  st.alive = st.remaining;
  const plan = [];
  for (let k = 0; k < st.remaining; k++) {
    const boss = i === 4 && k === 0 && !st.bossKilled;
    const type = typeForSpawn(i, st.kills + k, boss);
    const a = (k / Math.max(1, st.remaining)) * Math.PI * 2 + i * 0.7;
    const r = boss ? 10 : 9 + (k % 3) * 2.5;
    plan.push({
      base: i, type, boss,
      hp: ALIEN_TYPES[type].hp, maxHp: ALIEN_TYPES[type].hp,
      x: def.x + Math.cos(a) * r,
      z: def.z + Math.sin(a) * r,
      home: { x: def.x + Math.cos(a) * r, z: def.z + Math.sin(a) * r },
    });
  }
  return plan;
}

/**
 * Register one alien death at base i. Decrements the fixed remaining count
 * exactly once per kill; at zero the base is cleared forever.
 * Returns { remaining, cleared, drop } — drop is 'golden' for the Guardian,
 * otherwise a deterministic crystal. Extra calls on a cleared base are
 * harmless no-ops (drop: null).
 */
export function registerKill(states, i, opts = {}) {
  const st = states[i];
  if (!st || st.cleared || st.remaining <= 0) {
    return { remaining: st?.remaining ?? 0, cleared: true, drop: null };
  }
  st.remaining = Math.max(0, st.remaining - 1);
  st.alive = Math.max(0, st.alive - 1);
  st.kills++;
  if (opts.boss) st.bossKilled = true;
  st.cleared = st.remaining === 0;
  const drop = opts.boss
    ? 'golden'
    : ['blue', 'orange', 'purple'][(st.kills - 1) % 3];
  return { remaining: st.remaining, cleared: st.cleared, drop };
}

/** Guard decision for one alien: chase only inside its own base leash. */
export function guardDecision(alien, playerPos, dt) {
  const def = BASE_DEFS[alien?.base ?? 0] || BASE_DEFS[0];
  return alienStep(alien, playerPos, { x: def.x, z: def.z, leashRadius: LEASH_RADIUS }, dt);
}

export function serializeBaseStates(states) {
  return states.map((s) => ({
    remaining: s.remaining, activated: s.activated, cleared: s.cleared, bossKilled: !!s.bossKilled,
  }));
}
