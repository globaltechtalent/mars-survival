// Mars Survival — Chapter 1 systems (pure logic).
//
// No DOM, no Three.js, no timers, no randomness. Every function here is
// deterministic and can be unit-tested in Node; the game layer reads the
// returned values and applies them to meshes / HUD.
//
// Conventions:
//   - hunger / thirst: 0..100, where 100 is full and 0 is empty.
//   - temp: suit/body temperature in °C (healthy ≈ 37).
//   - storm: intensity 0..1 (0 = calm, 1 = full dust storm).
//   - color: a hex number, ready for THREE.Color / material.color.setHex().
//   - cost: { resourceId: amount } using the shared resource ids
//     iron, rock, crystal, silicon, titanium, water, energyCell.
//   - positions for the helper robot are on the XZ ground plane ({x, z});
//     a y component, if present, is ignored.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Weapons the player can craft / equip. `rate` is shots per second. */
export const WEAPONS = [
  {
    id: 'laser-gun-type1',
    name: 'Laser Gun Type1',
    damage: 12,
    rate: 6,
    color: 0xff3344,
    cost: { iron: 2, crystal: 1 },
    range: 40,
    energyPerShot: 1,
  },
  {
    id: 'laser-gun-type2',
    name: 'Laser Gun Type2',
    damage: 18,
    rate: 8,
    color: 0xff7722,
    cost: { iron: 4, crystal: 2, silicon: 1 },
    range: 48,
    energyPerShot: 1,
  },
  {
    id: 'energy-gun',
    name: 'Energy Gun',
    damage: 35,
    rate: 2.5,
    color: 0x22ddff,
    cost: { iron: 4, crystal: 3, energyCell: 1 },
    range: 55,
    energyPerShot: 3,
  },
  {
    id: 'rifle',
    name: 'Rifle',
    damage: 26,
    rate: 3,
    color: 0xffcc33,
    cost: { iron: 6, titanium: 2, silicon: 1 },
    range: 80,
    energyPerShot: 0,
  },
];

/**
 * Extra crafting recipes beyond the basic set.
 * `craftTime` is in seconds; the game layer owns inventory checks.
 */
export const RECIPES_EXTRA = [
  {
    id: 'helper-robot',
    name: 'Helper Robot',
    cost: { iron: 6, silicon: 3, crystal: 2 },
    craftTime: 12,
    description: 'Follows the player and collects nearby resources.',
  },
  {
    id: 'jetpack',
    name: 'Jetpack',
    cost: { iron: 5, titanium: 2, energyCell: 2 },
    craftTime: 10,
    description: 'Short powered flight for crossing craters and cliffs.',
  },
  {
    id: 'defence-wall',
    name: 'Defence Wall',
    cost: { rock: 6, iron: 2 },
    craftTime: 4,
    description: 'Wall segment that blocks aliens around the crashed rocket.',
  },
  {
    id: 'defence-tower',
    name: 'Defence Tower',
    cost: { iron: 8, silicon: 2, crystal: 2 },
    craftTime: 15,
    description: 'Automated tower that fires on aliens in range.',
  },
  {
    id: 'oxygen-plant',
    name: 'Oxygen Plant',
    cost: { iron: 2, water: 2, crystal: 1 },
    craftTime: 8,
    description: 'Grows in a planter and slowly produces oxygen.',
  },
  {
    id: 'water-purifier',
    name: 'Water Purifier',
    cost: { iron: 3, silicon: 2 },
    craftTime: 8,
    description: 'Turns melted ice into clean drinking water.',
  },
  {
    id: 'solar-battery',
    name: 'Solar Battery',
    cost: { silicon: 3, iron: 2, crystal: 1 },
    craftTime: 6,
    description: 'Stores solar power for night-time machines.',
  },
  {
    id: 'drill',
    name: 'Drill',
    cost: { iron: 4, titanium: 1, crystal: 1 },
    craftTime: 6,
    description: 'Mines rock, iron and crystal deposits much faster.',
  },
];

/** Fresh survival state for a new game / respawn. */
export function createSurvival() {
  return { hunger: 100, thirst: 100, temp: 37, storm: 0 };
}

/**
 * Advance survival state by `dt` seconds. Mutates and returns `sv`.
 *
 * opts:
 *   nearHeat  — beside a heater / fire / inside the rocket: temp recovers.
 *   nearWater — beside drinkable water: thirst refills.
 *   running   — sprinting: hunger and thirst drain faster, body warms a bit.
 *   night     — night-time cold pulls temp down.
 *   storm     — true/false, or an intensity 0..1 (e.g. stormAt(t).intensity).
 *               Omit it to leave the current storm intensity unchanged.
 */
export function updateSurvival(sv, dt, opts = {}) {
  const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
  if (step === 0) return sv;

  const { nearHeat = false, nearWater = false, running = false, night = false } = opts;

  // Storm intensity eases toward its target instead of snapping.
  const stormTarget =
    opts.storm === undefined
      ? sv.storm
      : typeof opts.storm === 'number'
        ? clamp(opts.storm, 0, 1)
        : opts.storm
          ? 1
          : 0;
  const stormBlend = 1 - Math.exp(-0.12 * step);
  sv.storm = clamp(sv.storm + (stormTarget - sv.storm) * stormBlend, 0, 1);

  // Hunger: ~37 min idle, much faster while running; a storm adds strain.
  const hungerRate = 0.045 * (running ? 1.8 : 1) * (1 + 0.15 * sv.storm);
  sv.hunger = clamp(sv.hunger - hungerRate * step, 0, 100);

  // Thirst drains faster than hunger; drinking refills it quickly.
  if (nearWater) {
    sv.thirst = clamp(sv.thirst + 8 * step, 0, 100);
  } else {
    const thirstRate = 0.07 * (running ? 2 : 1) * (nearHeat ? 1.1 : 1);
    sv.thirst = clamp(sv.thirst - thirstRate * step, 0, 100);
  }

  // Temperature drifts toward an environment target; heat recovers fastest.
  let tempTarget = night ? 34.5 : 36.2;
  if (sv.storm > 0) tempTarget -= 1.2 * sv.storm;
  if (running) tempTarget += 0.4;
  if (nearHeat) tempTarget = 37;
  const tempBlend = 1 - Math.exp(-(nearHeat ? 0.25 : 0.05) * step);
  sv.temp = clamp(sv.temp + (tempTarget - sv.temp) * tempBlend, 30, 42);

  return sv;
}

// Dust-storm schedule: one 600 s (10 min) cycle.
//   0–359    calm      intensity 0
//   360–419  warning   intensity ramps 0 → 0.6 (wind picking up)
//   420–539  storm     intensity 1 (active)
//   540–599  clearing  intensity ramps 1 → 0
export const STORM_CYCLE_SECONDS = 600;
const STORM_WARNING_START = 360;
const STORM_START = 420;
const STORM_END = 540;

/**
 * Deterministic dust-storm state at `timeSeconds` (game time, may wrap).
 * Returns { active, intensity, phase, cycle, timeInCycle, nextStormIn }.
 * `nextStormIn` is seconds until the active storm starts (0 while active).
 */
export function stormAt(timeSeconds) {
  const t = Number.isFinite(timeSeconds) ? timeSeconds : 0;
  const cycle = Math.floor(t / STORM_CYCLE_SECONDS);
  const timeInCycle = t - cycle * STORM_CYCLE_SECONDS;

  let phase;
  let intensity;
  if (timeInCycle < STORM_WARNING_START) {
    phase = 'calm';
    intensity = 0;
  } else if (timeInCycle < STORM_START) {
    phase = 'warning';
    intensity = 0.6 * ((timeInCycle - STORM_WARNING_START) / (STORM_START - STORM_WARNING_START));
  } else if (timeInCycle < STORM_END) {
    phase = 'storm';
    intensity = 1;
  } else {
    phase = 'clearing';
    intensity = 1 - (timeInCycle - STORM_END) / (STORM_CYCLE_SECONDS - STORM_END);
  }

  const active = phase === 'storm';
  const nextStormIn = active
    ? 0
    : timeInCycle < STORM_START
      ? STORM_START - timeInCycle
      : STORM_CYCLE_SECONDS - timeInCycle + STORM_START;

  return { active, intensity, phase, cycle, timeInCycle, nextStormIn };
}

function posOf(entity) {
  if (!entity) return { x: 0, z: 0 };
  const p = entity.pos ?? entity.position ?? entity;
  return { x: p.x ?? 0, z: p.z ?? 0 };
}

/**
 * One decision step for a helper robot. Pure: inputs are not mutated; the
 * caller applies `move` to the robot mesh.
 *
 * helper: { x, z } or { pos: {x, z} }, plus optional
 *         speed (m/s, default 3.5), searchRadius (default 40),
 *         pickupRange (default 1.2), followDistance (default 2.5),
 *         carrying (truthy load) or load/capacity.
 * playerPos: { x, z } (y ignored).
 * items: [{ id, x, z, ... }] collectable resources (may be empty/null).
 * dt: seconds since the last step.
 *
 * Behaviour: if carrying a full load, return to the player; otherwise go
 * to the nearest item in searchRadius and pick it up; with nothing to
 * collect, follow the player and wait at followDistance.
 *
 * Returns { action, target, targetPos, move, velocity, distance, arrived }
 * where action is 'collect' | 'pickup' | 'follow' | 'idle',
 * move is this step's XZ delta and velocity is move/dt (0 when dt is 0).
 */
export function helperStep(helper, playerPos, items, dt) {
  const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
  const speed = helper?.speed ?? 3.5;
  const searchRadius = helper?.searchRadius ?? 40;
  const pickupRange = helper?.pickupRange ?? 1.2;
  const followDistance = helper?.followDistance ?? 2.5;
  const from = posOf(helper);
  const player = posOf(playerPos);

  const load = helper?.load ?? (helper?.carrying ? 1 : 0);
  const capacity = helper?.capacity ?? 1;
  const full = load >= capacity;

  // Nearest collectable item (ties keep the earliest in the list).
  let target = null;
  let targetDist = Infinity;
  if (!full && Array.isArray(items)) {
    for (const item of items) {
      if (!item) continue;
      const p = posOf(item);
      const d = Math.hypot(p.x - from.x, p.z - from.z);
      if (d <= searchRadius && d < targetDist) {
        target = item;
        targetDist = d;
      }
    }
  }

  const idle = (action, tgt, tgtPos, distance) => ({
    action,
    target: tgt,
    targetPos: tgtPos,
    move: { x: 0, z: 0 },
    velocity: { x: 0, z: 0 },
    distance,
    arrived: true,
  });

  const moveToward = (action, tgt, tgtPos, distance, stopAt) => {
    const travel = Math.min(Math.max(0, distance - stopAt), speed * step);
    if (distance === 0 || travel === 0) {
      return { ...idle(action, tgt, tgtPos, distance), arrived: distance <= stopAt };
    }
    const ux = (tgtPos.x - from.x) / distance;
    const uz = (tgtPos.z - from.z) / distance;
    const move = { x: ux * travel, z: uz * travel };
    return {
      action,
      target: tgt,
      targetPos: tgtPos,
      move,
      velocity: step > 0 ? { x: move.x / step, z: move.z / step } : { x: 0, z: 0 },
      distance,
      arrived: distance - travel <= stopAt + 1e-9,
    };
  };

  if (target) {
    const targetPos = posOf(target);
    if (targetDist <= pickupRange) return idle('pickup', target, targetPos, targetDist);
    return moveToward('collect', target, targetPos, targetDist, pickupRange);
  }

  // Nothing to collect (or load is full): stay with the player.
  const playerDist = Math.hypot(player.x - from.x, player.z - from.z);
  if (playerDist <= followDistance) return idle('idle', null, player, playerDist);
  return moveToward('follow', null, player, playerDist, followDistance);
}
