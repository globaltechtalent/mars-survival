// controls.js — touch/keyboard control state (pure logic, no DOM).
//
// Layout contract (user spec): round joystick bottom-left while walking;
// round FIRE button centre-right with three small buttons (JUMP, RUN, CRAFT)
// in a row above it; real steering wheel ONLY while driving the rover;
// PICK UP only when something is in reach, DROP only while holding an item;
// camera angle (third / shoulder / first) is chosen in Settings only.
// The panel must stay compact — buttons never cover half the screen.

export const CAMERA_MODES = Object.freeze(['third', 'shoulder', 'first']);

export const CONTROL_LAYOUT = Object.freeze({
  joystick: { shape: 'round', anchor: 'bottom-left', size: 104, visibleWhen: 'walking' },
  steering: { shape: 'wheel', anchor: 'bottom-left', size: 104, visibleWhen: 'driving' },
  fire:     { shape: 'round', anchor: 'centre-right', size: 76, visibleWhen: 'walking-outside' },
  jump:     { shape: 'round', anchor: 'above-fire-left', size: 52, visibleWhen: 'walking' },
  run:      { shape: 'round', anchor: 'above-fire-centre', size: 52, visibleWhen: 'walking' },
  craft:    { shape: 'round', anchor: 'above-fire-right', size: 52, visibleWhen: 'walking' },
  pickup:   { shape: 'round', anchor: 'right', size: 64, visibleWhen: 'item-in-reach' },
  drop:     { shape: 'round', anchor: 'right', size: 64, visibleWhen: 'holding-item' },
});

const DEADZONE = 0.08;
const clamp1 = (v) => Math.min(1, Math.max(-1, Number.isFinite(v) ? v : 0));

export function createControls(saved = {}) {
  return {
    joy: { x: 0, y: 0 },          // walking joystick
    steer: { x: 0, y: 0 },        // rover steering wheel (x = turn, y = throttle)
    inVehicle: false,
    running: false,
    fireHeld: false,
    fireCooldown: 0,
    jumpQueued: false,
    camera: CAMERA_MODES.includes(saved.camera) ? saved.camera : 'third',
  };
}

function shapeVector(x, y) {
  x = clamp1(x); y = clamp1(y);
  const m = Math.hypot(x, y);
  if (m <= DEADZONE) return { x: 0, y: 0, mag: 0 };
  if (m > 1) { x /= m; y /= m; }
  return { x, y, mag: Math.min(1, m) };
}

/** Feed the walking joystick. Ignored while driving (steering wheel rules). */
export function setJoystick(c, x, y) {
  if (c.inVehicle) return c.joy;
  const v = shapeVector(x, y);
  c.joy = { x: v.x, y: v.y };
  return c.joy;
}

/** Feed the steering wheel. Ignored on foot — no wheel while walking. */
export function setSteering(c, x, y) {
  if (!c.inVehicle) return c.steer;
  c.steer = { x: clamp1(x), y: clamp1(y) };
  return c.steer;
}

export function setVehicle(c, inVehicle) {
  c.inVehicle = !!inVehicle;
  c.joy = { x: 0, y: 0 };
  c.steer = { x: 0, y: 0 };
  c.fireHeld = false;
  c.running = false;
  return c.inVehicle;
}

export function pressButton(c, name) {
  if (name === 'run') c.running = true;
  else if (name === 'fire') c.fireHeld = true;
  else if (name === 'jump') c.jumpQueued = true;
}
export function releaseButton(c, name) {
  if (name === 'run') c.running = false;
  else if (name === 'fire') c.fireHeld = false;
}

export function setCameraMode(c, mode) {
  if (CAMERA_MODES.includes(mode)) c.camera = mode;
  return c.camera;
}

const KEY_ACTIONS = {
  w: 'forward', arrowup: 'forward', s: 'back', arrowdown: 'back',
  a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right',
  ' ': 'jump', f: 'fire', e: 'interact', c: 'craft', shift: 'run',
};
export function keyToAction(key) {
  return KEY_ACTIONS[String(key || '').toLowerCase()] || null;
}

/**
 * One control step. ctx: { dt, weaponRate (shots/s), nearPickup, holding,
 * inside, paused }. Returns what the game layer should show/do this frame:
 * { move {x,y,mag}, steering {turn,throttle}, running, fireShots,
 *   jump (consumed), visible {joystick,steering,fire,jump,run,craft,
 *   pickup,drop} }.
 * Holding FIRE auto-fires at the weapon's rate; FIRE is hidden inside the
 * rocket and while driving. PICK UP/DROP follow reach/holding exactly.
 */
export function updateControls(c, ctx = {}) {
  const dt = Number.isFinite(ctx.dt) ? Math.max(0, ctx.dt) : 0;
  const paused = !!ctx.paused;
  const inside = !!ctx.inside;

  let fireShots = 0;
  const interval = 1 / Math.max(0.5, ctx.weaponRate || 6);
  c.fireCooldown -= dt;
  if (c.fireHeld && !paused && !inside && !c.inVehicle) {
    while (c.fireCooldown <= 0) {
      fireShots++;
      c.fireCooldown += interval;
      if (fireShots >= 20) { c.fireCooldown = interval; break; } // no burst after a long frame
    }
  } else if (c.fireCooldown < 0) {
    c.fireCooldown = 0; // ready to fire the moment FIRE is pressed
  }

  const jump = c.jumpQueued && !paused && !c.inVehicle && !inside;
  c.jumpQueued = false;

  const move = c.inVehicle ? { x: 0, y: 0, mag: 0 } : shapeVector(c.joy.x, c.joy.y);
  return {
    move,
    steering: c.inVehicle
      ? { turn: c.steer.x, throttle: -c.steer.y }
      : { turn: 0, throttle: 0 },
    running: c.running && !c.inVehicle && !paused,
    fireShots,
    jump,
    visible: {
      joystick: !c.inVehicle,
      steering: c.inVehicle,
      fire: !c.inVehicle && !inside,
      jump: !c.inVehicle,
      run: !c.inVehicle,
      craft: !c.inVehicle,
      pickup: !!ctx.nearPickup,
      drop: !!ctx.holding,
    },
  };
}
