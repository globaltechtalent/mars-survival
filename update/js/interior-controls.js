// interior-controls.js — working rocket-interior interactions (pure logic).
//
// Zones match the room built by interior.js (origin 0,200,-26; room
// x -5..5, z -6..6 local): control panel at the front (z ≈ -4.55) with its
// 12 real buttons, sealed door on the LEFT wall (x ≈ -5, z ≈ -1.3),
// sleeping capsule on the right wall (x ≈ 4.28, z ≈ 0.55), oxygen tanks
// back-right (x ≈ 4.5, z ≈ 3.65). Interaction is nearest-zone within
// reach only — standing in the middle of the room offers nothing, and the
// panel presses the actual nearest button, never a random one.

export const INTERIOR_ORIGIN = Object.freeze({ x: 0, y: 200, z: -26 });

export const PANEL_BUTTONS = Object.freeze([
  'POWER', 'OXYGEN', 'FUEL', 'ENGINE', 'LIGHTS', 'RADIO',
  'NAV', 'SHIELD', 'PUMP', 'HEAT', 'DOOR', 'ALARM',
]);

// Button grid on the sloped panel: 6 columns x 2 rows (interior.js layout).
export function panelButtonPos(index) {
  const col = index % 6;
  const row = Math.floor(index / 6);
  return { x: -0.95 + col * 0.38, z: -4.55 + (-0.27 + row * 0.52) * 0.9 };
}

const ZONES = [
  { type: 'panel', label: '🎛<br>PANEL', x: 0, z: -4.55, reach: 2.2 },
  { type: 'exitInterior', label: '🚪<br>EXIT', x: -4.6, z: -1.3, reach: 1.9 },
  { type: 'sleep', label: '🛏<br>SLEEP', x: 4.28, z: 0.55, reach: 2.0 },
  { type: 'oxygen', label: '🫧<br>OXYGEN', x: 4.5, z: 3.65, reach: 1.9 },
];

/** World position -> room-local position. */
export function toLocal(pos) {
  return {
    x: (pos?.x || 0) - INTERIOR_ORIGIN.x,
    z: (pos?.z || 0) - INTERIOR_ORIGIN.z,
  };
}
export const clampInside = (local) => ({
  x: Math.min(4.3, Math.max(-4.3, local.x)),
  z: Math.min(5.3, Math.max(-3.6, local.z)),
});

/**
 * Nearest interior interaction for a world position, or null.
 * Panel results carry the nearest button as the default plus the full
 * 12-button list, so the game layer can show a button grid and press any
 * real button (LIGHTS, ENGINE, OXYGEN, ...) via applyInteriorAction.
 */
export function interiorInteractAt(worldPos) {
  const p = toLocal(worldPos);
  let best = null;
  let bestScore = Infinity;
  for (const zone of ZONES) {
    const d = Math.hypot(p.x - zone.x, p.z - zone.z);
    if (d > zone.reach) continue;
    // Prefer the most specific (smallest-reach) zone the player is close to.
    const score = d / zone.reach;
    if (score < bestScore) { bestScore = score; best = { ...zone, distance: d }; }
  }
  if (!best) return null;
  if (best.type === 'panel') {
    let bi = 0;
    let bd = Infinity;
    for (let i = 0; i < PANEL_BUTTONS.length; i++) {
      const b = panelButtonPos(i);
      const d = Math.hypot(p.x - b.x, p.z - b.z);
      if (d < bd) { bd = d; bi = i; }
    }
    best.buttonIndex = bi;
    best.buttonName = PANEL_BUTTONS[bi];
    best.buttons = PANEL_BUTTONS.map((name, index) => ({ index, name }));
    best.label = `🎛<br>${best.buttonName}`;
  }
  return best;
}

/**
 * Apply an interior interaction to the built interior (interior.js API:
 * toggleLights(), pressButton(i), lightsOn). Returns an effect descriptor
 * for the game layer: { type, message, lightsOn? , rest?, refillOxygen? }.
 */
export function applyInteriorAction(interior, action) {
  if (!action) return null;
  switch (action.type) {
    case 'lights': {
      const on = interior ? interior.toggleLights() : null;
      return { type: 'lights', lightsOn: on, message: on ? '💡 Lights ON' : '💡 Lights OFF' };
    }
    case 'panel': {
      const i = action.buttonIndex ?? 0;
      const on = interior ? interior.pressButton(i) : null;
      return {
        type: 'panel', buttonIndex: i, buttonName: PANEL_BUTTONS[i], on,
        lightsOn: interior ? interior.lightsOn : null,
        message: `🔘 ${PANEL_BUTTONS[i]}: ${on ? 'ON' : 'OFF'}`,
      };
    }
    case 'sleep':
      return { type: 'sleep', rest: true, message: '🛏 Rested — health and energy restored' };
    case 'oxygen':
      return { type: 'oxygen', refillOxygen: true, message: '🫧 Oxygen refilled from the tanks' };
    case 'exitInterior':
      return { type: 'exitInterior', exit: true, message: 'Back on Mars' };
    default:
      return null;
  }
}
