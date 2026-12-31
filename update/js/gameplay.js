// gameplay.js — Chapter 1 gameplay facade: one integration point for
// story, controls, alien bases, crafting, survival, interior and sounds.
//
// The game layer (index.html) keeps rendering/meshes; this module owns the
// rules so they are unit-testable in Node. Typical wiring:
//   const game = createGameplay(saved);
//   game.event('fireOut'); game.craft('laser'); game.killAlien(0, {boss:false});
//   const spawns = game.activateNear(player.position); // [] until at a base
//   const frame = game.update(dt, { playerPos, inside, nearPickup, ... });
//   localStorage.setItem(KEY, JSON.stringify(game.serialize()));

import { createStory, storyEvent, canLaunch, serializeStory } from './story.js';
import { createControls, updateControls, setJoystick, setSteering, setVehicle,
  pressButton, releaseButton, setCameraMode } from './controls.js';
import { BASE_DEFS, createBaseStates, shouldActivate, activateBase,
  registerKill, guardDecision, serializeBaseStates } from './alien-bases.js';
import { createInventory, craft as craftRecipe, craftMenu, pickup, dropHeld,
  nextWeapon, weaponUnlocked } from './crafting.js';
import { createSurvivalState, updateSurvivalState, consume, sleep, respawn,
  serializeSurvival, stormAt } from './survival.js';
import { interiorInteractAt, applyInteriorAction } from './interior-controls.js';
import { createNaturalSounds } from './natural-sounds.js';

export * from './story.js';
export * from './controls.js';
export * from './alien-bases.js';
export * from './crafting.js';
export * from './survival.js';
export * from './interior-controls.js';
export * from './natural-sounds.js';

export function createGameplay(saved = {}, opts = {}) {
  const story = createStory(saved);
  const bases = createBaseStates(saved.bases);
  const inv = createInventory(saved.inv);
  const crafted = (saved.crafted && typeof saved.crafted === 'object') ? { ...saved.crafted } : {};
  const survival = createSurvivalState(saved);
  const controls = createControls({ camera: opts.camera || saved.camera });
  const sounds = createNaturalSounds({ enabled: opts.sound !== false });
  let holding = null; // never restore a held item across sessions
  let weapon = Number.isFinite(saved.weapon) ? saved.weapon : -1;
  if (!weaponUnlocked(crafted, weapon)) weapon = nextWeapon(crafted, -1);

  const ctx = () => ({ inv, crafted });

  const game = {
    story, bases, inv, crafted, survival, controls, sounds,
    get holding() { return holding; },
    get weapon() { return weapon; },
    get objective() { return story.objective; },

    /** Story event: 'fireOut'|'baseCleared'|'goldenTaken'|'repaired'|'launched'|'returned'|'check' */
    event(name, extra = {}) {
      return storyEvent(story, name, { ...ctx(), ...extra });
    },
    canLaunch() { return canLaunch(story, ctx()); },

    craft(id) {
      const r = craftRecipe(inv, crafted, id);
      if (r.ok) {
        if (weapon < 0) weapon = nextWeapon(crafted, -1);
        game.event('check');
      }
      return r;
    },
    craftMenu() { return craftMenu(inv, crafted); },
    cycleWeapon() {
      weapon = nextWeapon(crafted, weapon);
      return weapon;
    },

    pickup(item, playerPos) {
      const state = { inv, holding };
      const r = pickup(state, item, playerPos);
      holding = state.holding;
      if (r.ok && item.type !== 'extinguisher') game.event('check');
      return r;
    },
    drop(playerPos) {
      const state = { inv, holding };
      const item = dropHeld(state, playerPos);
      holding = state.holding;
      return item; // world item to re-spawn, or null
    },
    consume(item) { return consume(survival, inv, item); },

    /** Spawn plans for any base the player has just approached (else []). */
    activateNear(playerPos) {
      const plans = [];
      for (let i = 0; i < BASE_DEFS.length; i++) {
        if (shouldActivate(bases, i, playerPos)) plans.push(...activateBase(bases, i));
      }
      return plans;
    },
    killAlien(baseIdx, killOpts = {}) {
      const r = registerKill(bases, baseIdx, killOpts);
      if (r.drop) {
        inv[r.drop] = (inv[r.drop] || 0) + 1;
        if (r.drop === 'golden') game.event('goldenTaken');
      }
      if (r.cleared) game.event('baseCleared', { index: baseIdx });
      else game.event('check');
      return r;
    },
    guardDecision(alien, playerPos, dt) { return guardDecision(alien, playerPos, dt); },

    interiorAt(playerPos) { return interiorInteractAt(playerPos); },
    applyInterior(interior, action) {
      const effect = applyInteriorAction(interior, action);
      if (effect?.rest) sleep(survival);
      if (effect?.refillOxygen) survival.oxygen = Math.min(130, survival.oxygen + 60);
      return effect;
    },

    setJoystick(x, y) { return setJoystick(controls, x, y); },
    setSteering(x, y) { return setSteering(controls, x, y); },
    setVehicle(v) { return setVehicle(controls, v); },
    press(name) { pressButton(controls, name); },
    release(name) { releaseButton(controls, name); },
    setCamera(mode) { return setCameraMode(controls, mode); },

    /**
     * One frame of rules. opts: { playerPos, inside, nearRocket, nearHeat,
     * nearCamp, night, nearPickup, paused, weaponRate, gameTime }.
     * Returns { controls, survival: {warnings, dead}, storm, spawns }.
     * On death the astronaut respawns at the rocket (progress kept) and
     * `respawned` is true so the game layer can teleport the mesh.
     */
    update(dt, o = {}) {
      const storm = stormAt(o.gameTime || 0);
      const ctl = updateControls(controls, {
        dt, weaponRate: o.weaponRate, nearPickup: o.nearPickup,
        holding, inside: o.inside, paused: o.paused,
      });
      let surv = { warnings: [], dead: false };
      let respawned = false;
      if (!o.paused) {
        surv = updateSurvivalState(survival, dt, {
          inside: o.inside, nearRocket: o.nearRocket, nearHeat: o.nearHeat,
          nearCamp: o.nearCamp, running: ctl.running, moving: ctl.move.mag > 0.08,
          night: o.night, stormIntensity: storm.intensity,
          tank: !!crafted.tank,
          oxygenPlants: crafted['oxygen-plant'] || 0,
        });
        if (surv.dead) { respawn(survival); respawned = true; }
      }
      const spawns = (!o.paused && !o.inside && o.playerPos)
        ? game.activateNear(o.playerPos) : [];
      return { controls: ctl, survival: surv, storm, spawns, respawned };
    },

    serialize() {
      return {
        ...serializeStory(story),
        ...serializeSurvival(survival),
        inv: { ...inv }, crafted: { ...crafted },
        bases: serializeBaseStates(bases),
        weapon, camera: controls.camera,
        fireOut: story.flags.fireOut, repaired: story.flags.repaired,
      };
    },
  };
  // Re-evaluate objectives against restored state (out-of-order safe).
  game.event('check');
  return game;
}
