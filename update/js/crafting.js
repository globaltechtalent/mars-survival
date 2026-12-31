// crafting.js — inventory, recipes, weapon unlocks, pickup/drop (pure logic).
//
// Inventory keys match the existing game: iron, copper, blue, orange,
// purple, golden, ice. Crafting is atomic: either the full cost is paid
// and the item is granted, or nothing changes. Unique items craft once;
// buildables (wall/tower/campfire/oxygen plant) can be built repeatedly.
// Weapons must be crafted before they can be equipped — no free arsenal.
// Dropping a held item returns it to the world (the fire extinguisher can
// never be deleted by dropping it).

export const RECIPES = Object.freeze([
  { id: 'laser', name: '🔫 Laser Gun', cost: { iron: 3, copper: 1 }, desc: 'Strong laser fire' },
  { id: 'laser2', name: '🔫 Laser Gun Type2', cost: { iron: 4, blue: 2, copper: 1 }, desc: 'Faster, stronger laser' },
  { id: 'energy-gun', name: '⚡ Energy Gun', cost: { iron: 4, blue: 3, orange: 1 }, desc: 'Heavy energy shots' },
  { id: 'rifle', name: '🎯 Rifle', cost: { iron: 6, copper: 2 }, desc: 'Long-range rifle' },
  { id: 'tank', name: '🫧 Oxygen Tank', cost: { iron: 2, blue: 1 }, desc: 'Oxygen drains much slower' },
  { id: 'armor', name: '🛡 Suit Armor', cost: { iron: 4, copper: 2 }, desc: 'Half alien damage' },
  { id: 'camp', name: '🔥 Campfire', cost: { iron: 1 }, desc: 'Warm light, restores energy nearby', repeatable: true },
  { id: 'repair', name: '🧰 Repair Kit', cost: { iron: 3, copper: 2, blue: 2 }, desc: 'Repair the crashed rocket' },
  { id: 'fuel', name: '⛽ Fuel Cell', cost: { orange: 2, iron: 1 }, desc: 'Rocket fuel for the return' },
  { id: 'helper-robot', name: '🤖 Helper Robot', cost: { iron: 6, copper: 3, blue: 2 }, desc: 'Follows you and collects resources' },
  { id: 'jetpack', name: '🚀 Jetpack', cost: { iron: 5, copper: 2, orange: 2 }, desc: 'Hold JUMP to fly briefly' },
  { id: 'defence-wall', name: '🧱 Defence Wall', cost: { iron: 4 }, desc: 'Wall segment around the rocket', repeatable: true },
  { id: 'defence-tower', name: '🗼 Defence Tower', cost: { iron: 8, copper: 2, blue: 2 }, desc: 'Fires on aliens in range', repeatable: true },
  { id: 'oxygen-plant', name: '🌱 Oxygen Plant', cost: { iron: 2, ice: 2, blue: 1 }, desc: 'Slowly produces oxygen', repeatable: true },
  { id: 'water-purifier', name: '💧 Water Purifier', cost: { iron: 3, copper: 2 }, desc: 'Clean drinking water from ice' },
  { id: 'solar-battery', name: '☀ Solar Battery', cost: { copper: 3, iron: 2, blue: 1 }, desc: 'Stores power for the night' },
  { id: 'drill', name: '⛏ Drill', cost: { iron: 4, copper: 1, blue: 1 }, desc: 'Mines deposits much faster' },
]);

const byId = new Map(RECIPES.map((r) => [r.id, r]));
export const recipeById = (id) => byId.get(id) || null;

export function createInventory(saved) {
  const inv = { iron: 0, copper: 0, blue: 0, orange: 0, purple: 0, golden: 0, ice: 0 };
  if (saved && typeof saved === 'object') {
    for (const k of Object.keys(inv)) {
      if (Number.isFinite(saved[k])) inv[k] = Math.max(0, Math.trunc(saved[k]));
    }
  }
  return inv;
}

export function missingCost(inv, cost) {
  const missing = {};
  for (const [k, v] of Object.entries(cost || {})) {
    const have = inv[k] || 0;
    if (have < v) missing[k] = v - have;
  }
  return missing;
}
export const canAfford = (inv, cost) => Object.keys(missingCost(inv, cost)).length === 0;

/**
 * Craft recipe `id`. Mutates inv/crafted only on success.
 * Returns { ok, reason?, missing?, recipe?, count? } where count is how
 * many of this item have been built (repeatables).
 */
export function craft(inv, crafted, id) {
  const recipe = byId.get(id);
  if (!recipe) return { ok: false, reason: 'unknown-recipe' };
  if (crafted[id] && !recipe.repeatable) return { ok: false, reason: 'already-owned', recipe };
  const missing = missingCost(inv, recipe.cost);
  if (Object.keys(missing).length) return { ok: false, reason: 'missing-resources', missing, recipe };
  for (const [k, v] of Object.entries(recipe.cost)) inv[k] -= v;
  crafted[id] = recipe.repeatable ? (crafted[id] || 0) + 1 : true;
  return { ok: true, recipe, count: recipe.repeatable ? crafted[id] : 1 };
}

/** Craft-menu rows with affordability for the HUD. */
export function craftMenu(inv, crafted) {
  return RECIPES.map((r) => ({
    ...r,
    owned: !!crafted[r.id] && !r.repeatable,
    count: r.repeatable ? (crafted[r.id] || 0) : (crafted[r.id] ? 1 : 0),
    affordable: canAfford(inv, r.cost),
    missing: missingCost(inv, r.cost),
  }));
}

// Weapon order matches WEAPONS in systems.js. Index 0 needs the Laser Gun;
// before crafting anything the astronaut has only a weak emergency blaster.
export const WEAPON_UNLOCKS = Object.freeze(['laser', 'laser2', 'energy-gun', 'rifle']);

export function availableWeapons(crafted) {
  return WEAPON_UNLOCKS
    .map((id, index) => ({ index, id, unlocked: !!crafted[id] }))
    .filter((w) => w.unlocked);
}

/** Next unlocked weapon index after `current` (wraps); -1 if none crafted. */
export function nextWeapon(crafted, current) {
  const avail = availableWeapons(crafted);
  if (!avail.length) return -1;
  const after = avail.find((w) => w.index > current);
  return (after || avail[0]).index;
}
export const weaponUnlocked = (crafted, index) => !!crafted[WEAPON_UNLOCKS[index]];

// ---- pickup / drop -------------------------------------------------------
export const PICKUP_REACH = 3.4;

/**
 * Try to pick up a world item { type, x, z }. Resources go to inventory;
 * 'extinguisher' goes to the hand (only when hands are empty).
 * Returns { ok, reason?, holding? } — never deletes an item it refuses.
 */
export function pickup(state, item, playerPos) {
  if (!item || item.taken) return { ok: false, reason: 'gone' };
  const d = Math.hypot((item.x || 0) - (playerPos?.x || 0), (item.z || 0) - (playerPos?.z || 0));
  if (d > PICKUP_REACH) return { ok: false, reason: 'out-of-reach' };
  if (item.type === 'extinguisher') {
    if (state.holding) return { ok: false, reason: 'hands-full' };
    item.taken = true;
    state.holding = 'extinguisher';
    return { ok: true, holding: state.holding };
  }
  item.taken = true;
  state.inv[item.type] = (state.inv[item.type] || 0) + 1;
  return { ok: true, holding: state.holding || null };
}

/**
 * Drop the held item back into the world at the player's feet.
 * Returns the world item to re-spawn, or null when hands are empty.
 */
export function dropHeld(state, playerPos) {
  if (!state.holding) return null;
  const item = {
    type: state.holding,
    x: playerPos?.x || 0, z: playerPos?.z || 0,
    taken: false,
  };
  state.holding = null;
  return item;
}
