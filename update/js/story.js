// story.js — Chapter 1 complete story / objective state machine (pure logic).
//
// Full Chapter 1 arc: prepare the rocket on Earth -> launch -> travel ->
// hard Mars landing with fire inside -> extinguish -> gather -> craft ->
// clear Alien Base 1 -> gather crystals -> craft repair kit + fuel ->
// repair the SAME rocket -> defeat the Guardian at Base 5, take the Golden
// Crystal -> install it, launch, return to Earth. Chapters 2-5 are cards.
//
// Objective indices 0..8 stay compatible with the existing save/HUD;
// 9 means Chapter 1 complete. Progress is flag-based and evaluated in a
// loop, so doing things out of order (e.g. clearing Base 5 before repairing
// the rocket) can never soft-lock the story.

export const CHAPTERS = Object.freeze([
  { id: 1, name: 'Chapter 1 — Survival', status: 'playable',
    text: 'Prepare the rocket, land on Mars, survive, fight aliens, repair the rocket, return to Earth.' },
  { id: 2, name: 'Chapter 2 — Colony', status: 'coming-soon', text: 'Build a human colony on Mars.' },
  { id: 3, name: 'Chapter 3 — Alien Bases', status: 'coming-soon', text: 'Destroy the alien bases and grow the colony.' },
  { id: 4, name: 'Chapter 4 — The Big Boss', status: 'coming-soon', text: 'Defeat the big boss and build a permanent city.' },
  { id: 5, name: 'Chapter 5 — Second Home', status: 'coming-soon', text: 'Bring people from Earth and make Mars a second home.' },
]);

export const STORY_CARDS = Object.freeze([
  'EARTH — Launch day. One rocket, one astronaut, one mission: reach Mars and come home.',
  'The rocket is prepared and checked. Engines roar, and Earth falls away below you.',
  'The journey is long and silent. Then Mars fills the window — red, cold and beautiful.',
  'CRASH! The landing is hard. The engine stops, fire starts inside the rocket, and you climb out alone.',
  'Survive. Fight. Repair the same rocket. Return to Earth.',
]);

export const ENDING_TEXT =
  'The same rocket carried you home. Earth is blue again below you. ' +
  'Chapter 1 complete — Chapter 2: Colony is Coming Soon.';

export const OBJECTIVES = Object.freeze([
  { id: 'fire',    text: '🎯 Reach the crashed rocket and put out the fire' },
  { id: 'gather1', text: '🎯 Collect 5 Iron and 3 Copper' },
  { id: 'craft1',  text: '🎯 Craft a Laser Gun and an Oxygen Tank' },
  { id: 'base1',   text: '🎯 Clear Alien Base 1 (purple on map)' },
  { id: 'gather2', text: '🎯 Collect 4 Blue Crystals and 2 Orange Crystals' },
  { id: 'craft2',  text: '🎯 Craft a Repair Kit and a Fuel Cell' },
  { id: 'repair',  text: '🎯 Repair the rocket' },
  { id: 'guardian',text: '🎯 Defeat the Guardian at Alien Base 5 and take the Golden Crystal' },
  { id: 'launch',  text: '🎯 Install the Golden Crystal and launch home' },
  { id: 'complete',text: '🏆 Chapter 1 complete — welcome home' },
]);

const freshFlags = () => ({
  fireOut: false, base1Cleared: false, base5Cleared: false,
  golden: false, repaired: false, launched: false, returned: false,
});

export function createStory(saved) {
  const s = {
    objective: 0,
    storySeen: false,
    flags: freshFlags(),
  };
  if (saved && typeof saved === 'object') {
    if (Number.isFinite(saved.objective)) {
      s.objective = Math.min(OBJECTIVES.length - 1, Math.max(0, Math.trunc(saved.objective)));
    }
    s.storySeen = !!saved.storySeen;
    if (saved.flags) Object.assign(s.flags, saved.flags);
    // Migrate older saves that stored these at top level.
    if (saved.fireOut) s.flags.fireOut = true;
    if (saved.repaired) s.flags.repaired = true;
    if (Array.isArray(saved.bases)) {
      if (saved.bases[0]?.cleared) s.flags.base1Cleared = true;
      if (saved.bases[4]?.cleared) s.flags.base5Cleared = true;
    }
    if (saved.inv?.golden > 0) s.flags.golden = true;
  }
  return s;
}

function objectiveDone(story, ctx) {
  const inv = ctx.inv || {};
  const crafted = ctx.crafted || {};
  const f = story.flags;
  switch (story.objective) {
    case 0: return f.fireOut;
    case 1: return (inv.iron || 0) >= 5 && (inv.copper || 0) >= 3;
    case 2: return !!(crafted.laser && crafted.tank);
    case 3: return f.base1Cleared;
    case 4: return (inv.blue || 0) >= 4 && (inv.orange || 0) >= 2;
    case 5: return !!(crafted.repair && crafted.fuel);
    case 6: return f.repaired;
    case 7: return f.base5Cleared && (f.golden || (inv.golden || 0) > 0);
    case 8: return f.returned;
    default: return false;
  }
}

/**
 * Record a story event and advance as far as current state allows.
 * event: 'fireOut' | 'baseCleared' {index} | 'goldenTaken' | 'repaired' |
 *        'launched' | 'returned' | 'check' (inventory/craft changed)
 * ctx: { inv, crafted } current inventory + crafted map.
 * Returns { advanced, objective, text, complete }.
 */
export function storyEvent(story, event, ctx = {}) {
  const f = story.flags;
  if (event === 'fireOut') f.fireOut = true;
  else if (event === 'baseCleared') {
    if (ctx.index === 0) f.base1Cleared = true;
    if (ctx.index === 4) f.base5Cleared = true;
  } else if (event === 'goldenTaken') f.golden = true;
  else if (event === 'repaired') f.repaired = true;
  else if (event === 'launched') f.launched = true;
  else if (event === 'returned') { f.launched = true; f.returned = true; }

  const before = story.objective;
  while (story.objective < OBJECTIVES.length - 1 && objectiveDone(story, ctx)) {
    story.objective++;
  }
  return {
    advanced: story.objective > before,
    objective: story.objective,
    text: OBJECTIVES[story.objective].text,
    complete: story.objective >= OBJECTIVES.length - 1,
  };
}

/** Launch home is allowed only with the Golden Crystal in a repaired rocket. */
export function canLaunch(story, ctx = {}) {
  const golden = story.flags.golden || (ctx.inv?.golden || 0) > 0;
  return !!(story.flags.repaired && golden && !story.flags.returned);
}

export function serializeStory(story) {
  return { objective: story.objective, storySeen: story.storySeen, flags: { ...story.flags } };
}
