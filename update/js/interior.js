// Mars Survival — Chapter 1 rocket interior.
// A self-contained room built far from the surface world (0, 200, -26) so the
// player can be teleported inside without seeing the terrain through walls.
// ctx = { THREE, scene, S, mesh, mat, toast, sfx }
//   mesh(geo, color, x, y, z, roughness, metalness) -> THREE.Mesh
// Returns { group, update(dt, t), toggleLights(), pressButton(i), spawn,
//           lightsOn (getter), meshCount }.

const OX = 0, OY = 200, OZ = -26;      // room origin in world space
const W = 10, D = 12, H = 4.2;          // room width (x), depth (z), height
// Front wall is -z (main screen), back wall is +z (engine), left is -x.

const BUTTONS = [
  ['POWER', 0xff5252], ['OXYGEN', 0x69f0ae], ['FUEL', 0xffb74d],
  ['ENGINE', 0xff7043], ['LIGHTS', 0xfff176], ['RADIO', 0x64b5f6],
  ['NAV', 0x4dd0e1], ['SHIELD', 0xba68c8], ['PUMP', 0x81c784],
  ['HEAT', 0xff8a65], ['DOOR', 0xa1887f], ['ALARM', 0xe53935],
];

export function buildInterior(ctx) {
  const { THREE, scene, mesh, toast, sfx } = ctx;

  const group = new THREE.Group();
  group.name = 'rocket-interior';
  group.position.set(OX, OY, OZ);
  if (scene) scene.add(group);

  let meshCount = 0;
  const screens = [];    // { mat, base } emissive screen materials
  const bars = [];       // animated chart bars on the main screen
  const buttons = [];    // { mesh, mat, name, on, flash, phase }
  const warnLights = []; // blinking warning lamps over the engine hatch
  const stars = [];      // twinkling star dots in the windows / porthole
  const lightPanels = [];// ceiling light panel materials
  const pointLights = [];
  let lightsOn = true;
  let screensOn = true;
  let engineOn = false;
  let alarmOn = false;
  let ownT = 0;
  let scanLine = null;
  let engineCore = null;
  let fan = null;
  let capsuleStrip = null;
  const guideStrips = [];

  // ---- small builders (everything goes through ctx.mesh) -----------------
  function add(geo, color, x, y, z, rough = 0.85, metal = 0.05, parent = group) {
    const o = mesh(geo, color, x, y, z, rough, metal);
    parent.add(o);
    meshCount++;
    return o;
  }
  const box = (w, h, d, c, x, y, z, r, m, parent) =>
    add(new THREE.BoxGeometry(w, h, d), c, x, y, z, r, m, parent);
  const cyl = (rt, rb, h, c, x, y, z, seg = 16, r, m, parent) =>
    add(new THREE.CylinderGeometry(rt, rb, h, seg), c, x, y, z, r, m, parent);
  const sph = (rad, c, x, y, z, r, m, parent) =>
    add(new THREE.SphereGeometry(rad, 18, 14), c, x, y, z, r, m, parent);
  const torus = (rad, tube, c, x, y, z, arc, r, m, parent) =>
    add(new THREE.TorusGeometry(rad, tube, 10, 36, arc), c, x, y, z, r, m, parent);

  function glow(o, color, intensity) {
    o.material.emissive = new THREE.Color(color);
    o.material.emissiveIntensity = intensity;
    o.castShadow = false;
    return o;
  }
  function screen(o, color, base) {
    glow(o, color, base);
    screens.push({ mat: o.material, base });
    return o;
  }
  function glass(o, color, opacity = 0.32) {
    o.material.transparent = true;
    o.material.opacity = opacity;
    o.material.depthWrite = false;
    glow(o, color, 0.25);
    return o;
  }
  function starDots(cx, cy, cz, spread, plane) {
    // plane: 'front' dots face +z, 'right' dots face -x
    const pts = [[-0.4, 0.35], [0.25, 0.5], [0.45, -0.2], [-0.15, -0.45]];
    for (const [a, b] of pts) {
      const s = plane === 'right'
        ? sph(0.035, 0xffffff, cx, cy + b * spread, cz + a * spread)
        : sph(0.035, 0xffffff, cx + a * spread, cy + b * spread, cz);
      glow(s, 0xcfe8ff, 1.6);
      stars.push({ mat: s.material, phase: Math.random() * 6.28 });
    }
  }

  // Palette
  const HULL = 0xb8c4cc, HULL_D = 0x5d6d78, FLOOR = 0x37474f, TRIM = 0xe65100;
  const DARK = 0x263238, STEEL = 0x90a4ae, WHITE = 0xeceff1, TEAL = 0x00838f;

  // ---- shell: floor, ceiling, walls --------------------------------------
  box(W + 0.4, 0.2, D + 0.4, FLOOR, 0, -0.1, 0, 0.7, 0.35);            // floor
  box(W + 0.4, 0.2, D + 0.4, HULL_D, 0, H + 0.1, 0, 0.7, 0.3);         // ceiling
  box(W + 0.4, H + 0.4, 0.2, HULL, 0, H / 2, -D / 2 - 0.1, 0.65, 0.25); // front
  box(W + 0.4, H + 0.4, 0.2, HULL, 0, H / 2, D / 2 + 0.1, 0.65, 0.25);  // back
  box(0.2, H + 0.4, D + 0.4, HULL, -W / 2 - 0.1, H / 2, 0, 0.65, 0.25); // left
  box(0.2, H + 0.4, D + 0.4, HULL, W / 2 + 0.1, H / 2, 0, 0.65, 0.25);  // right

  // Floor detail: centre walkway, glowing guide lines, cross seams.
  box(3.4, 0.03, D - 0.6, 0x455a64, 0, 0.015, 0, 0.6, 0.4);
  for (const sx of [-1.85, 1.85]) {
    const g = box(0.09, 0.035, D - 0.8, 0x0d2b33, sx, 0.02, 0);
    glow(g, 0x00e5ff, 0.9);
    guideStrips.push(g.material);
  }
  for (let i = 0; i < 4; i++) box(W - 0.4, 0.025, 0.07, DARK, 0, 0.012, -4.5 + i * 3, 0.8, 0.3);

  // Wall ribs + glowing trim line around the room (stays on in the dark).
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 5; i++)
      box(0.1, H, 0.28, HULL_D, sx * (W / 2 - 0.05), H / 2, -4.8 + i * 2.4, 0.6, 0.4);
    const t = box(0.06, 0.07, D - 0.4, 0x0d2b33, sx * (W / 2 - 0.04), 3.7, 0);
    glow(t, 0x00b0ff, 0.8);
    guideStrips.push(t.material);
    box(0.08, 0.32, D - 0.2, TRIM, sx * (W / 2 - 0.04), 0.16, 0, 0.6, 0.2); // skirting
  }
  for (const sz of [-1, 1]) {
    const t = box(W - 0.4, 0.07, 0.06, 0x0d2b33, 0, 3.7, sz * (D / 2 - 0.04));
    glow(t, 0x00b0ff, 0.8);
    guideStrips.push(t.material);
  }
  // Ceiling beams.
  for (const z of [-4, 0, 4]) box(W - 0.2, 0.22, 0.34, HULL_D, 0, H - 0.11, z, 0.6, 0.4);

  // ---- front: main screen -------------------------------------------------
  box(4.7, 2.05, 0.14, DARK, 0, 2.58, -D / 2 + 0.08, 0.5, 0.5);        // frame
  screen(box(4.4, 1.78, 0.06, 0x04121f, 0, 2.58, -D / 2 + 0.17), 0x0a3d5c, 0.85);
  const planet = sph(0.44, 0xc1440e, -1.3, 2.78, -D / 2 + 0.24, 0.9, 0);
  planet.scale.z = 0.22;
  screen(planet, 0x8a2f08, 0.7);
  const orbit = torus(0.66, 0.018, 0x80deea, -1.3, 2.78, -D / 2 + 0.26, undefined, 0.4, 0.2);
  orbit.rotation.x = 1.15;
  screen(orbit, 0x00acc1, 0.9);
  for (let i = 0; i < 6; i++) {                                         // chart bars
    const h = 0.35 + ((i * 37) % 10) / 14;
    const b = box(0.17, h, 0.04, 0x06281c, 0.15 + i * 0.3, 1.92 + h / 2, -D / 2 + 0.23);
    screen(b, i % 2 ? 0x00e676 : 0x00b0ff, 1.15);
    bars.push({ mesh: b, h, phase: i * 0.9 });
  }
  for (let i = 0; i < 2; i++)                                           // text lines
    screen(box(1.15 - i * 0.25, 0.07, 0.03, 0x06222e, -1.35, 2.02 - i * 0.17, -D / 2 + 0.23),
      0x4dd0e1, 1.0);
  scanLine = box(0.05, 1.7, 0.03, 0x0a2e3d, 0, 2.58, -D / 2 + 0.27);
  screen(scanLine, 0x00e5ff, 1.5);
  const title = box(1.7, 0.09, 0.04, 0x2b1608, 0, 3.78, -D / 2 + 0.1);  // name strip
  glow(title, TRIM, 0.75);

  // ---- front: two windows --------------------------------------------------
  for (const sx of [-1, 1]) {
    const cx = sx * 3.6, cy = 2.62, cz = -D / 2 + 0.06;
    box(1.75, 1.75, 0.14, HULL_D, cx, cy, cz, 0.5, 0.5);               // frame
    glass(box(1.48, 1.48, 0.06, 0x050914, cx, cy, cz + 0.05), 0x123a5e, 0.92);
    box(0.09, 1.48, 0.05, STEEL, cx, cy, cz + 0.1, 0.4, 0.7);           // mullions
    box(1.48, 0.09, 0.05, STEEL, cx, cy, cz + 0.1, 0.4, 0.7);
    starDots(cx, cy, cz + 0.09, 1.15, 'front');
    if (sx > 0) {                                                       // Mars outside
      const mars = sph(0.3, 0xc1440e, cx + 0.32, cy - 0.3, cz + 0.08, 0.95, 0);
      mars.scale.z = 0.2;
      glow(mars, 0x7a2806, 0.65);
    }
  }

  // ---- front: control panel ------------------------------------------------
  box(4.9, 0.82, 1.15, HULL_D, 0, 0.41, -4.55, 0.55, 0.45);            // console body
  box(4.9, 0.16, 0.1, TRIM, 0, 0.72, -3.95, 0.55, 0.3);                // front lip
  for (const sx of [-1, 1]) box(0.16, 0.95, 1.2, DARK, sx * 2.42, 0.48, -4.55, 0.5, 0.5);
  const panelTop = box(4.7, 0.14, 1.2, DARK, 0, 1.0, -4.55, 0.45, 0.55);
  panelTop.rotation.x = 0.42;                                           // sloped toward chairs
  panelTop.name = 'control-panel';

  // Buttons: 6 x 2 grid riding on the sloped panel.
  BUTTONS.forEach(([name, color], i) => {
    const col = i % 6, row = Math.floor(i / 6);
    const b = cyl(0.095, 0.11, 0.08, color, -0.95 + col * 0.38, 0.1, -0.27 + row * 0.52,
      18, 0.35, 0.1, panelTop);
    glow(b, color, 0.55);
    b.name = 'button-' + name.toLowerCase();
    b.userData.buttonIndex = i;
    const base = cyl(0.13, 0.13, 0.03, 0x11181d, b.position.x, 0.075, b.position.z,
      18, 0.5, 0.5, panelTop);
    base.castShadow = false;
    buttons.push({ mesh: b, mat: b.material, name, on: i === 0 || i === 4, flash: 0, phase: i * 1.37 });
  });

  // Small side screens + joysticks + centre throttle lever.
  for (const sx of [-1, 1]) {
    const fr = box(0.92, 0.66, 0.09, DARK, sx * 1.92, 1.28, -4.88, 0.5, 0.5);
    fr.rotation.x = -0.32;
    const sc = box(0.78, 0.52, 0.04, 0x04121f, sx * 1.92, 1.3, -4.83);
    sc.rotation.x = -0.32;
    screen(sc, sx < 0 ? 0x0a5c46 : 0x5c2e0a, 0.95);
    const stick = cyl(0.035, 0.05, 0.42, DARK, sx * 1.78, 1.06, -4.18, 10, 0.5, 0.6);
    stick.rotation.x = 0.25;
    sph(0.085, sx < 0 ? 0xd32f2f : TRIM, sx * 1.78, 1.28, -4.13, 0.4, 0.2);
    cyl(0.14, 0.17, 0.07, STEEL, sx * 1.78, 0.88, -4.22, 16, 0.4, 0.7);
  }
  const lever = cyl(0.03, 0.045, 0.5, STEEL, 0, 1.02, -4.05, 10, 0.35, 0.8);
  lever.rotation.x = -0.35;
  sph(0.09, 0xd32f2f, 0, 1.27, -4.14, 0.35, 0.2);

  // ---- front: two pilot chairs ---------------------------------------------
  for (const sx of [-1, 1]) {
    const cx = sx * 1.25, cz = -3.3;
    cyl(0.42, 0.48, 0.09, DARK, cx, 0.05, cz, 20, 0.5, 0.6);           // base
    cyl(0.09, 0.09, 0.5, STEEL, cx, 0.34, cz, 12, 0.35, 0.8);          // post
    box(1.0, 0.17, 0.95, 0x37474f, cx, 0.66, cz, 0.85, 0.05);          // seat
    box(0.86, 0.07, 0.8, TRIM, cx, 0.77, cz - 0.02, 0.9, 0);           // cushion
    const back = box(1.0, 1.3, 0.17, 0x37474f, cx, 1.42, cz + 0.5, 0.85, 0.05);
    back.rotation.x = 0.13;
    const pad = box(0.8, 1.05, 0.08, 0x546e7a, cx, 1.42, cz + 0.4, 0.95, 0);
    pad.rotation.x = 0.13;
    box(0.52, 0.3, 0.14, TRIM, cx, 2.18, cz + 0.58, 0.9, 0);           // headrest
    for (const ax of [-1, 1]) {
      box(0.13, 0.08, 0.78, DARK, cx + ax * 0.6, 1.02, cz, 0.6, 0.3);  // armrest
      box(0.09, 0.3, 0.09, STEEL, cx + ax * 0.6, 0.85, cz + 0.28, 0.4, 0.7);
    }
    const belt = box(0.9, 0.05, 0.12, 0xffc107, cx, 0.83, cz + 0.18, 0.9, 0);
    belt.rotation.y = sx * 0.35;                                        // seat belt
  }

  // ---- left wall: sealed door ----------------------------------------------
  const doorZ = -1.3;
  box(0.16, 2.85, 1.65, HULL_D, -W / 2 + 0.08, 1.42, doorZ, 0.55, 0.45); // frame
  const door = box(0.12, 2.55, 1.32, 0x78909c, -W / 2 + 0.14, 1.3, doorZ, 0.5, 0.55);
  door.name = 'sealed-door';
  box(0.05, 2.3, 0.09, TRIM, -W / 2 + 0.21, 1.3, doorZ - 0.55, 0.55, 0.3); // seal strips
  box(0.05, 2.3, 0.09, TRIM, -W / 2 + 0.21, 1.3, doorZ + 0.55, 0.55, 0.3);
  const dWin = torus(0.27, 0.055, STEEL, -W / 2 + 0.22, 1.92, doorZ, undefined, 0.35, 0.8);
  dWin.rotation.y = Math.PI / 2;
  const dGlass = cyl(0.25, 0.25, 0.05, 0x0a1a26, -W / 2 + 0.2, 1.92, doorZ, 24, 0.2, 0.4);
  dGlass.rotation.z = Math.PI / 2;
  glass(dGlass, 0x1b4d6e, 0.9);
  const wheel = torus(0.33, 0.045, 0xd32f2f, -W / 2 + 0.34, 1.12, doorZ, undefined, 0.45, 0.5);
  wheel.rotation.y = Math.PI / 2;                                       // locking wheel
  for (let i = 0; i < 2; i++) {
    const spoke = box(0.05, 0.62, 0.05, 0xb71c1c, -W / 2 + 0.34, 1.12, doorZ, 0.45, 0.5);
    spoke.rotation.x = i * Math.PI / 2 + 0.4;
  }
  sph(0.09, STEEL, -W / 2 + 0.34, 1.12, doorZ, 0.35, 0.8);
  for (const hy of [0.55, 2.1]) box(0.14, 0.34, 0.16, DARK, -W / 2 + 0.16, hy, doorZ - 0.72, 0.5, 0.6);
  for (let i = 0; i < 3; i++) {                                         // hazard stripes
    const s = box(0.04, 0.16, 0.2, i % 2 ? 0xffc107 : DARK, -W / 2 + 0.21, 0.22, doorZ - 0.32 + i * 0.32, 0.7, 0.1);
    s.rotation.x = 0.5;
  }
  const doorLamp = sph(0.07, 0x69f0ae, -W / 2 + 0.24, 2.78, doorZ, 0.3, 0.1);
  glow(doorLamp, 0x00e676, 1.6);                                        // sealed = green
  warnLights.push({ mat: doorLamp.material, phase: 0, base: 1.6, steady: true });

  // ---- left wall: fire extinguisher ----------------------------------------
  const ex = -W / 2 + 0.42, ez = 0.25;
  box(0.5, 0.08, 0.5, DARK, ex, 0.04, ez, 0.6, 0.5);                   // stand
  cyl(0.17, 0.17, 0.66, 0xd32f2f, ex, 0.46, ez, 18, 0.4, 0.35);        // body
  sph(0.17, 0xb71c1c, ex, 0.79, ez, 0.4, 0.35).scale.y = 0.55;         // shoulder
  box(0.05, 0.3, 0.22, WHITE, ex + 0.16, 0.46, ez, 0.8, 0);            // label
  cyl(0.045, 0.045, 0.16, STEEL, ex, 0.93, ez, 10, 0.35, 0.8);         // valve
  box(0.3, 0.05, 0.07, DARK, ex, 1.03, ez, 0.5, 0.6);                  // handle
  const hose = torus(0.24, 0.035, 0x212121, ex + 0.05, 0.78, ez + 0.2, Math.PI, 0.8, 0.1);
  hose.rotation.z = Math.PI;
  const nozzle = add(new THREE.ConeGeometry(0.09, 0.22, 14), DARK, ex + 0.28, 0.6, ez + 0.2, 0.6, 0.3);
  nozzle.rotation.z = 0.7;
  const exSign = box(0.05, 0.34, 0.34, 0x7f1010, -W / 2 + 0.06, 1.55, ez, 0.7, 0.1);
  glow(exSign, 0xd32f2f, 0.55);

  // ---- left wall: storage cabinets + crates + first aid ---------------------
  for (const cz of [2.1, 3.85]) {
    box(0.72, 2.25, 1.5, 0x607d8b, -W / 2 + 0.4, 1.13, cz, 0.6, 0.4);  // carcass
    for (const dz of [-0.38, 0.38]) {
      box(0.06, 2.02, 0.66, 0x78909c, -W / 2 + 0.78, 1.13, cz + dz, 0.55, 0.45); // door
      cyl(0.03, 0.03, 0.42, STEEL, -W / 2 + 0.85, 1.15, cz + dz * 0.35, 8, 0.35, 0.8); // handle
    }
    for (let i = 0; i < 2; i++)
      box(0.04, 0.05, 0.9, DARK, -W / 2 + 0.79, 2.02 - i * 0.16, cz, 0.7, 0.3); // vents
    const tag = box(0.04, 0.14, 0.7, 0x0d2b33, -W / 2 + 0.8, 1.72, cz);
    glow(tag, cz < 3 ? 0x00b0ff : 0xffb74d, 0.85);                     // label strip
  }
  box(0.95, 0.8, 0.95, 0x8d6e63, -W / 2 + 0.62, 0.4, -4.7, 0.85, 0.05); // crates
  const crate2 = box(0.75, 0.62, 0.75, TRIM, -W / 2 + 0.58, 1.11, -4.68, 0.8, 0.1);
  crate2.rotation.y = 0.3;
  box(0.14, 0.62, 0.62, WHITE, -W / 2 + 0.12, 1.95, -3.55, 0.7, 0.1);  // first-aid box
  box(0.05, 0.42, 0.13, 0xd32f2f, -W / 2 + 0.2, 1.95, -3.55, 0.7, 0);
  box(0.05, 0.13, 0.42, 0xd32f2f, -W / 2 + 0.2, 1.95, -3.55, 0.7, 0);

  // ---- right wall: porthole -------------------------------------------------
  const pz = -2.7, py = 2.55;
  const pRing = torus(0.78, 0.12, STEEL, W / 2 - 0.08, py, pz, undefined, 0.35, 0.8);
  pRing.rotation.y = Math.PI / 2;
  const pGlass = cyl(0.74, 0.74, 0.06, 0x050914, W / 2 - 0.04, py, pz, 32, 0.2, 0.4);
  pGlass.rotation.z = Math.PI / 2;
  glass(pGlass, 0x123a5e, 0.94);
  starDots(W / 2 - 0.12, py, pz, 1.05, 'right');
  for (let i = 0; i < 6; i++) {                                         // bolts
    const a = i * Math.PI / 3;
    sph(0.055, DARK, W / 2 - 0.18, py + Math.sin(a) * 0.78, pz + Math.cos(a) * 0.78, 0.4, 0.8);
  }
  const pMars = sph(0.26, 0xc1440e, W / 2 - 0.1, py - 0.32, pz + 0.3, 0.95, 0);
  pMars.scale.x = 0.2;
  glow(pMars, 0x7a2806, 0.65);

  // ---- right wall: sleeping capsule -----------------------------------------
  const capZ = 0.55, capX = W / 2 - 0.72;
  box(1.3, 0.34, 2.75, HULL_D, capX, 0.2, capZ, 0.6, 0.4);             // base
  box(1.12, 0.22, 2.55, WHITE, capX, 0.48, capZ, 0.95, 0);             // mattress
  box(0.78, 0.16, 0.52, 0xe3f2fd, capX, 0.66, capZ - 0.92, 0.95, 0);   // pillow
  box(1.14, 0.13, 1.55, TEAL, capX, 0.62, capZ + 0.42, 0.95, 0);       // blanket
  box(1.14, 0.14, 0.3, TRIM, capX, 0.63, capZ - 0.28, 0.95, 0);        // blanket fold
  glass(box(1.24, 0.85, 2.68, 0x9fd8e8, capX, 1.02, capZ, 0.15, 0.1), 0x4db6d6, 0.16); // canopy
  for (const dx of [-0.62, 0.62]) for (const dz of [-1.34, 1.34])
    box(0.09, 0.95, 0.09, STEEL, capX + dx, 1.0, capZ + dz, 0.4, 0.7); // corner posts
  for (const dz of [-1.34, 0, 1.34])
    box(1.32, 0.09, 0.1, STEEL, capX, 1.47, capZ + dz, 0.4, 0.7);      // canopy ribs
  for (const dx of [-0.62, 0.62])
    box(0.09, 0.09, 2.72, STEEL, capX + dx, 1.47, capZ, 0.4, 0.7);
  capsuleStrip = box(0.06, 0.06, 2.3, 0x0d2b33, capX - 0.66, 1.38, capZ);
  glow(capsuleStrip, 0x69f0ae, 1.0);                                   // night strip
  const capScreen = box(0.05, 0.42, 0.6, 0x04121f, capX - 0.7, 0.95, capZ - 1.05);
  screen(capScreen, 0x0a5c46, 0.9);
  box(0.5, 0.1, 0.9, DARK, capX - 0.85, 0.05, capZ - 0.6, 0.7, 0.3);   // step

  // ---- right wall: oxygen tanks ---------------------------------------------
  const o2Sign = box(0.05, 0.3, 1.9, 0x06331f, W / 2 - 0.06, 2.75, 3.65);
  glow(o2Sign, 0x00e676, 0.9);
  for (let i = 0; i < 3; i++) {
    const tz = 2.85 + i * 0.82, tx = W / 2 - 0.48;
    cyl(0.32, 0.32, 1.65, i === 1 ? WHITE : TEAL, tx, 0.95, tz, 20, 0.4, 0.45); // body
    sph(0.32, i === 1 ? WHITE : TEAL, tx, 1.78, tz, 0.4, 0.45).scale.y = 0.6;   // dome
    cyl(0.07, 0.07, 0.2, STEEL, tx, 2.02, tz, 10, 0.35, 0.8);          // valve
    const band = torus(0.335, 0.035, TRIM, tx, 1.25, tz, undefined, 0.55, 0.3);
    band.rotation.x = Math.PI / 2;
    const gauge = cyl(0.11, 0.11, 0.05, WHITE, tx - 0.32, 1.62, tz, 16, 0.5, 0.3);
    gauge.rotation.z = Math.PI / 2;
    glow(gauge, 0xb9f6ca, 0.5);
  }
  const o2Pipe = cyl(0.06, 0.06, 2.1, STEEL, W / 2 - 0.48, 2.14, 3.67, 12, 0.35, 0.8);
  o2Pipe.rotation.x = Math.PI / 2;                                      // manifold pipe
  for (const rz of [2.55, 4.65]) box(0.09, 2.0, 0.09, HULL_D, W / 2 - 0.85, 1.0, rz, 0.55, 0.5);
  box(0.07, 0.09, 2.2, HULL_D, W / 2 - 0.85, 1.55, 3.6, 0.55, 0.5);    // rack rail

  // ---- back wall: engine wall, pipes, fuel tanks ----------------------------
  box(7.2, 3.5, 0.16, 0x455a64, 0, 1.95, D / 2 - 0.09, 0.6, 0.45);     // engine panel
  torus(1.08, 0.13, STEEL, 0, 2.05, D / 2 - 0.22, undefined, 0.35, 0.8); // hatch ring
  const hatchDisc = cyl(1.0, 1.0, 0.12, DARK, 0, 2.05, D / 2 - 0.18, 32, 0.5, 0.6);
  hatchDisc.rotation.x = Math.PI / 2;
  engineCore = sph(0.42, 0xff6d00, 0, 2.05, D / 2 - 0.3, 0.4, 0.1);
  engineCore.scale.z = 0.45;
  glow(engineCore, 0xff6d00, 1.1);
  const coreRing = torus(0.62, 0.05, TRIM, 0, 2.05, D / 2 - 0.28, undefined, 0.45, 0.5);
  glow(coreRing, 0xff9100, 0.7);
  for (let i = 0; i < 6; i++) {                                         // hatch bolts
    const a = i * Math.PI / 3;
    sph(0.06, DARK, Math.cos(a) * 1.08, 2.05 + Math.sin(a) * 1.08, D / 2 - 0.34, 0.4, 0.8);
  }
  for (let i = 0; i < 3; i++) {                                         // warning lamps
    const lamp = sph(0.09, [0xe53935, 0xffb300, 0xe53935][i], -0.55 + i * 0.55, 3.62, D / 2 - 0.2, 0.3, 0.1);
    glow(lamp, [0xe53935, 0xffb300, 0xe53935][i], 0.4);
    warnLights.push({ mat: lamp.material, phase: i * 2.1, base: 1.8, steady: false });
  }
  // Horizontal pipe runs + vertical drops with valve wheels.
  for (const [py2, pr, pc] of [[3.85, 0.09, STEEL], [3.58, 0.065, 0xb87333], [0.42, 0.08, STEEL]]) {
    const p = cyl(pr, pr, 7.6, pc, 0, py2, D / 2 - 0.32, 14, 0.35, 0.8);
    p.rotation.z = Math.PI / 2;
  }
  for (const sx of [-1, 1]) {
    cyl(0.075, 0.075, 3.1, STEEL, sx * 2.25, 2.05, D / 2 - 0.32, 14, 0.35, 0.8);
    sph(0.11, STEEL, sx * 2.25, 3.58, D / 2 - 0.32, 0.35, 0.8);        // elbow
    sph(0.11, STEEL, sx * 2.25, 0.42, D / 2 - 0.32, 0.35, 0.8);
    torus(0.24, 0.04, 0xd32f2f, sx * 2.25, 2.55, D / 2 - 0.52, undefined, 0.45, 0.5); // valve wheel
    for (let i = 0; i < 2; i++) {
      const sp = box(0.44, 0.045, 0.045, 0xb71c1c, sx * 2.25, 2.55, D / 2 - 0.52, 0.45, 0.5);
      sp.rotation.z = i * Math.PI / 2 + 0.4;
    }
  }
  // Fuel tanks flanking the hatch.
  for (const sx of [-1, 1]) {
    const tx = sx * 3.55, tz = D / 2 - 0.85;
    cyl(0.72, 0.72, 2.5, sx < 0 ? TRIM : 0xfb8c00, tx, 1.45, tz, 24, 0.45, 0.4);
    sph(0.72, sx < 0 ? TRIM : 0xfb8c00, tx, 2.7, tz, 0.45, 0.4).scale.y = 0.55;
    cyl(0.74, 0.78, 0.24, DARK, tx, 0.12, tz, 24, 0.6, 0.5);           // skirt
    for (const by of [0.85, 1.95]) {
      const band = torus(0.735, 0.045, WHITE, tx, by, tz, undefined, 0.5, 0.35);
      band.rotation.x = Math.PI / 2;
    }
    const feed = cyl(0.07, 0.07, 1.5, 0xb87333, sx * 2.85, 2.95, tz + 0.2, 12, 0.35, 0.8);
    feed.rotation.z = Math.PI / 2;                                      // feed pipe to hatch
    const gauge = cyl(0.14, 0.14, 0.06, WHITE, tx, 1.7, tz - 0.73, 18, 0.5, 0.3);
    gauge.rotation.x = Math.PI / 2;
    glow(gauge, 0xffe0b2, 0.55);
    const stripe = box(0.5, 0.18, 0.04, 0x2b1608, tx, 1.15, tz - 0.72);
    glow(stripe, 0xff9100, 0.8);
  }
  box(1.6, 0.05, 0.9, DARK, 0, 0.03, D / 2 - 0.9, 0.8, 0.4);            // floor grate

  // ---- ceiling: lights, vent fan, conduit -----------------------------------
  for (const z of [-3.4, 0, 3.4]) {
    box(2.3, 0.09, 0.78, DARK, 0, H - 0.05, z, 0.5, 0.5);              // housing
    const panel = box(2.05, 0.05, 0.58, 0xfff8e1, 0, H - 0.11, z);
    glow(panel, 0xfff3d6, 1.9);
    lightPanels.push(panel.material);
  }
  for (const z of [-2.8, 2.8]) {
    const pl = new THREE.PointLight(0xffe8c4, 34, 14, 1.8);
    pl.position.set(0, H - 0.55, z);
    group.add(pl);
    pointLights.push(pl);
  }
  // Vent fan (spins in update).
  const fanRing = torus(0.46, 0.06, STEEL, -3.7, H - 0.12, 4.5, undefined, 0.4, 0.7);
  fanRing.rotation.x = Math.PI / 2;
  fan = new THREE.Group();
  fan.position.set(-3.7, H - 0.14, 4.5);
  group.add(fan);
  sph(0.13, DARK, 0, 0, 0, 0.5, 0.6, fan);
  for (let i = 0; i < 3; i++) {
    const blade = box(0.72, 0.03, 0.2, STEEL, 0, 0, 0, 0.45, 0.7, fan);
    blade.rotation.y = i * Math.PI * 2 / 3;
    blade.rotation.z = 0.35;
  }
  const conduit = cyl(0.055, 0.055, D - 1, 0xb87333, W / 2 - 0.35, H - 0.3, 0, 10, 0.4, 0.8);
  conduit.rotation.x = Math.PI / 2;

  // ---- behaviour -------------------------------------------------------------
  function applyLights() {
    for (const pl of pointLights) pl.visible = lightsOn;
    for (const m of lightPanels) m.emissiveIntensity = lightsOn ? 1.9 : 0.04;
  }

  function toggleLights(announce = true) {
    lightsOn = !lightsOn;
    applyLights();
    const btn = buttons[4];                                             // LIGHTS button
    if (btn) btn.on = lightsOn;
    if (announce) {
      if (toast) toast(lightsOn ? '💡 Cabin lights ON' : '🌙 Cabin lights OFF');
      if (sfx && sfx.pickup) sfx.pickup();
    }
    return lightsOn;
  }

  function pressButton(i) {
    const btn = buttons[i];
    if (!btn) return false;
    btn.on = !btn.on;
    btn.flash = 1;
    if (btn.name === 'LIGHTS' && btn.on !== lightsOn) toggleLights(false);
    if (btn.name === 'POWER') screensOn = btn.on;
    if (btn.name === 'ENGINE') {
      engineOn = btn.on;
      if (engineOn && sfx && sfx.engine) sfx.engine();
    }
    if (btn.name === 'ALARM') {
      alarmOn = btn.on;
      if (alarmOn && sfx && sfx.alarm) sfx.alarm();
    }
    if (toast) toast(`🔘 ${btn.name}: ${btn.on ? 'ON' : 'OFF'}`);
    if (sfx && sfx.pickup) sfx.pickup();
    return btn.on;
  }

  function update(dt = 0.016, t) {
    const step = Math.min(Math.max(dt || 0, 0), 0.1);
    ownT += step;
    const time = (typeof t === 'number' && Number.isFinite(t)) ? t : ownT;

    // Buttons: steady-bright when on, gentle blink when off, pop on press.
    for (const b of buttons) {
      if (b.flash > 0) b.flash = Math.max(0, b.flash - step * 3.2);
      const blink = 0.35 + 0.3 * (Math.sin(time * 3.4 + b.phase) > 0 ? 1 : 0.15);
      const powerDim = (!screensOn && b.name !== 'POWER') ? 0.25 : 1;
      b.mat.emissiveIntensity = ((b.on ? 1.7 : blink) + b.flash * 2.2) * powerDim;
      const pop = 1 + b.flash * 0.18;
      b.mesh.scale.set(pop, 1 - b.flash * 0.45, pop);
    }
    // Screens breathe; POWER off drops them to a faint standby glow.
    for (const s of screens)
      s.mat.emissiveIntensity = screensOn
        ? s.base * (0.92 + 0.08 * Math.sin(time * 2.1 + s.base * 5))
        : 0.04;
    if (scanLine) {
      scanLine.position.x = Math.sin(time * 0.65) * 1.95;
      scanLine.visible = screensOn;
    }
    for (const b of bars) {
      const k = screensOn ? 0.72 + 0.28 * Math.sin(time * 2.6 + b.phase) : 0.12;
      b.mesh.scale.y = k;
      b.mesh.position.y = 1.92 + (b.h * k) / 2;
    }
    // Warning lamps: slow pulse, fast strobe while ALARM is on.
    for (const w of warnLights) {
      if (w.steady) { w.mat.emissiveIntensity = w.base; continue; }
      const rate = alarmOn ? 11 : 2.4;
      w.mat.emissiveIntensity = (Math.sin(time * rate + w.phase) > 0.25) ? w.base : 0.18;
    }
    // Engine core idles warm, surges when ENGINE is on.
    if (engineCore) {
      const pulse = engineOn
        ? 2.3 + Math.sin(time * 9) * 0.7
        : 1.0 + Math.sin(time * 2.2) * 0.25;
      engineCore.material.emissiveIntensity = pulse;
      const s = engineOn ? 1.1 + Math.sin(time * 9) * 0.05 : 1;
      engineCore.scale.set(s, s, 0.45);
    }
    for (const s of stars)
      s.mat.emissiveIntensity = 1.1 + Math.sin(time * 3 + s.phase) * 0.8;
    for (const m of guideStrips)
      m.emissiveIntensity = (lightsOn ? 0.75 : 1.25) + Math.sin(time * 1.8) * 0.12;
    if (capsuleStrip)
      capsuleStrip.material.emissiveIntensity = 0.85 + Math.sin(time * 1.4) * 0.3;
    if (fan) fan.rotation.y += step * (lightsOn ? 7 : 2.2);
  }

  applyLights();
  update(0, 0);

  return {
    group,
    update,
    toggleLights,
    pressButton,
    spawn: new THREE.Vector3(OX, OY, OZ + 3.5), // clear floor, facing the screen
    get lightsOn() { return lightsOn; },
    meshCount,
  };
}
