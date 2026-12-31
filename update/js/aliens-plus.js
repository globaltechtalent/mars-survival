// aliens-plus.js — Chapter 1 alien types and guard behaviour (pure logic, no DOM).
//
// Caller responsibilities:
//   - Spawning / respawning: aliens NEVER respawn. Once killed, the caller
//     removes them permanently; nothing in this module revives or replaces one.
//   - Applying movement: alienStep() only decides { dest, speed, attack }.
//     The caller moves the alien toward `dest` at `speed` (units/second),
//     applies `damage` from ALIEN_TYPES when `attack` is true (with its own
//     cooldown), and renders the model at `scale` / `color`.
//
// Positions are plain { x, y, z } objects (y may be omitted, treated as 0).
// An alien `a` is { type, pos, hp, maxHp?, home? } where `type` is a key of
// ALIEN_TYPES, `pos` its current position and `home` its guard post
// (defaults to the base centre). A baseDef is
// { x, z, leashRadius? | radius? } — or { center: { x, z }, ... }.

export const ALIEN_TYPES = Object.freeze({
  worker: Object.freeze({
    id: 'worker', name: 'Worker',
    hp: 40, speed: 2.2, damage: 6, scale: 0.9, color: 0x7fae4c,
    ranged: false, flyHeight: 0, attackRange: 2.0, aggroRange: 30,
  }),
  guard: Object.freeze({
    id: 'guard', name: 'Guard',
    hp: 110, speed: 2.8, damage: 14, scale: 1.25, color: 0x4c7a3f,
    ranged: false, flyHeight: 0, attackRange: 2.6, aggroRange: 38,
  }),
  fastHunter: Object.freeze({
    id: 'fastHunter', name: 'Fast Hunter',
    hp: 70, speed: 5.2, damage: 12, scale: 1.0, color: 0xb03a2e,
    ranged: false, flyHeight: 0, attackRange: 2.2, aggroRange: 45,
  }),
  flying: Object.freeze({
    id: 'flying', name: 'Flying',
    hp: 60, speed: 4.5, damage: 10, scale: 0.9, color: 0x6c3483,
    ranged: true, flyHeight: 6, attackRange: 16, aggroRange: 42,
  }),
  guardianBoss: Object.freeze({
    id: 'guardianBoss', name: 'Guardian Boss',
    hp: 1200, speed: 2.4, damage: 35, scale: 3.0, color: 0x922b21,
    ranged: true, flyHeight: 0, attackRange: 20, aggroRange: 55,
  }),
});

const DEFAULT_LEASH_RADIUS = 55;

// Deterministic spawn mix per alien base (0 = first/easiest base).
// Later bases field tougher mixes; the guardian boss is never in the mix —
// it is spawned explicitly via isBoss so each base gets at most one.
const SPAWN_MIXES = [
  ['worker', 'worker', 'guard', 'worker', 'guard'],
  ['worker', 'guard', 'fastHunter', 'worker', 'guard', 'fastHunter'],
  ['guard', 'fastHunter', 'flying', 'worker', 'guard', 'flying'],
  ['guard', 'fastHunter', 'flying', 'guard', 'fastHunter', 'flying', 'worker'],
  ['guard', 'flying', 'fastHunter', 'guard', 'flying', 'fastHunter', 'guard'],
];

/**
 * Type key for the `index`-th alien spawned at base `baseIdx`.
 * Pure and deterministic: same inputs always give the same type.
 * isBoss=true always yields the guardian boss, regardless of base/index.
 */
export function typeForSpawn(baseIdx, index, isBoss) {
  if (isBoss) return 'guardianBoss';
  const base = Number.isFinite(baseIdx) ? Math.trunc(baseIdx) : 0;
  const mix = SPAWN_MIXES[Math.min(Math.max(base, 0), SPAWN_MIXES.length - 1)];
  const i = Number.isFinite(index) ? Math.trunc(index) : 0;
  return mix[((i % mix.length) + mix.length) % mix.length];
}

function posOf(p) {
  if (!p || typeof p !== 'object') return { x: 0, y: 0, z: 0 };
  const q = p.pos || p.position || p;
  return { x: q.x || 0, y: q.y || 0, z: q.z || 0 };
}

function baseCenter(baseDef) {
  if (!baseDef || typeof baseDef !== 'object') return { x: 0, y: 0, z: 0 };
  return posOf(baseDef.center || baseDef);
}

function dist2D(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

// Clamp a point into the leash circle around the base centre (XZ plane).
function clampToLeash(point, center, leashRadius) {
  const dx = point.x - center.x;
  const dz = point.z - center.z;
  const d = Math.hypot(dx, dz);
  if (d <= leashRadius || d === 0) return { x: point.x, y: point.y, z: point.z };
  const s = leashRadius / d;
  return { x: center.x + dx * s, y: point.y, z: center.z + dz * s };
}

/**
 * One movement decision for alien `a` guarding `baseDef`.
 * Returns { dest, speed, attack } and mutates nothing.
 *
 * Rules (aliens only guard their base):
 *   - Dead (hp <= 0): stay put, never attack. Removal / no-respawn is the
 *     caller's job.
 *   - Player outside the base leash, or alien dragged beyond it: break off
 *     and return to its home post; never chase across the map.
 *   - Player inside the leash and within aggro range: chase, with `dest`
 *     clamped inside the leash circle; flying aliens hold their flyHeight.
 *   - Player within attack range: stop and attack (melee or ranged).
 *   - Otherwise: return to / hold the home post.
 * `dt` is the frame step in seconds; a non-positive dt means no movement.
 */
export function alienStep(a, playerPos, baseDef, dt) {
  const type = ALIEN_TYPES[a?.type] || ALIEN_TYPES.worker;
  const pos = posOf(a);
  const center = baseCenter(baseDef);
  const home = a?.home ? posOf(a.home) : center;
  const leashRadius =
    baseDef?.leashRadius ?? baseDef?.radius ?? DEFAULT_LEASH_RADIUS;
  const groundY = type.flyHeight || 0;
  const stay = { dest: { x: pos.x, y: pos.y, z: pos.z }, speed: 0, attack: false };

  if (!a || (Number.isFinite(a.hp) && a.hp <= 0)) return stay;
  if (!Number.isFinite(dt) || dt <= 0) return stay;

  const player = posOf(playerPos);
  const playerInLeash = dist2D(player, center) <= leashRadius;
  const alienInLeash = dist2D(pos, center) <= leashRadius;

  const goHome = () => {
    const dest = clampToLeash({ x: home.x, y: groundY, z: home.z }, center, leashRadius);
    const arrived = dist2D(pos, dest) < 0.5;
    return { dest, speed: arrived ? 0 : type.speed, attack: false };
  };

  // Only guard the base: no chasing beyond the leash, ever.
  if (!playerInLeash || !alienInLeash) return goHome();

  const distToPlayer = dist2D(pos, player);
  if (distToPlayer > type.aggroRange) return goHome();

  if (distToPlayer <= type.attackRange) {
    return { dest: { x: pos.x, y: groundY, z: pos.z }, speed: 0, attack: true };
  }

  const dest = clampToLeash(
    { x: player.x, y: groundY, z: player.z }, center, leashRadius,
  );
  return { dest, speed: type.speed, attack: false };
}

/**
 * Remaining health of a (boss) alien as a fraction in [0, 1], for a boss
 * health bar. Uses a.maxHp when present, else the type's full hp.
 */
export function bossHealthFraction(a) {
  if (!a || !Number.isFinite(a.hp)) return 0;
  const maxHp = Number.isFinite(a.maxHp) && a.maxHp > 0
    ? a.maxHp
    : (ALIEN_TYPES[a.type]?.hp ?? ALIEN_TYPES.guardianBoss.hp);
  return Math.min(1, Math.max(0, a.hp / maxHp));
}
