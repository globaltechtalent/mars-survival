// world-expansion.js — Mars Survival, Chapter 1 world expansion module.
//
// Procedural scenery built only from Three.js primitives via ctx.mesh().
// No external assets. Geometries are created once and shared by every mesh
// (per-mesh scale/rotation gives the variety), keeping the mesh count low.
//
// Layout (rocket / landing area is assumed to be near the origin):
//   - Defence wall ring (radius 34) around the rocket area, gate gap at +Z.
//   - Habitat dome, greenhouse and launch/control building inside the ring.
//   - Two defence towers on the ring flanking the gate, plus a firing robot.
//   - Outside the ring: crater, cave arch, dormant volcano (cold ash crater,
//     no lava, no fire, no smoke), ice deposit, crystal clusters, ancient
//     ruin, crashed old ship and scattered rock formations.
//
// ctx = { THREE, scene, S, groundH, mesh, mat, toast }
//   mesh(geo, color, x, y, z, rough, metal) -> mesh added to the scene
//   groundH(x, z) -> terrain height at (x, z)
//
// Returns { update(dt, t, ctx), colliders: [{x, z, r}], turrets, meshCount }.

export function buildExpansion(ctx) {
  const { THREE } = ctx;
  const groundH = typeof ctx.groundH === 'function' ? ctx.groundH : () => 0;
  const colliders = [];
  const turrets = [];
  let meshCount = 0;

  // ---------------------------------------------------------------- palette
  const C = {
    hull: 0xd8dde2, hullDark: 0x8b95a1, metal: 0x5b6572, darkMetal: 0x333a44,
    accent: 0xe06a28, accent2: 0xf2a03d, glass: 0x9fd4e8, window: 0xc4ecff,
    light: 0xffe9a8, redLight: 0xff5544, soil: 0x4a2e1e,
    leaf: 0x3fae4a, leafDark: 0x256b32, leafLight: 0x6fce5e,
    rock: 0x8a4a32, rockDark: 0x5d3426, rockLight: 0xa8623f,
    ash: 0x6e625c, ashDark: 0x453d38, scorch: 0x2e2420,
    ice: 0xd9f2fb, iceDeep: 0x9fd0e8,
    crystalA: 0x9a5cff, crystalB: 0x39d5e8, crystalC: 0xe86ac8,
    stone: 0xb09a7d, stoneDark: 0x8a755a, solar: 0x1d3a6e,
  };

  // ------------------------------------------------- shared geometries only
  const GEO = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 20),
    cylTaper: new THREE.CylinderGeometry(0.72, 1, 1, 18),
    cone: new THREE.ConeGeometry(1, 1, 20),
    sph: new THREE.SphereGeometry(1, 20, 14),
    dome: new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2),
    rock: new THREE.DodecahedronGeometry(1, 0),
    octa: new THREE.OctahedronGeometry(1, 0),
    torus: new THREE.TorusGeometry(1, 0.08, 10, 44),
    arch: new THREE.TorusGeometry(1, 0.16, 10, 28, Math.PI),
    dish: new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, 0.95),
  };

  // Deterministic pseudo-random so the world looks the same every load.
  let seed = 1234567;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const rr = (a, b) => a + rand() * (b - a);

  // Mesh helper: y is absolute; callers add ground height themselves.
  // o = { sx, sy, sz, rx, ry, rz, rough, metal, order }
  function M(geo, color, x, y, z, o = {}) {
    const m = ctx.mesh(geo, color, x, y, z,
      o.rough !== undefined ? o.rough : 0.85,
      o.metal !== undefined ? o.metal : 0.08);
    if (m) {
      if (o.order) m.rotation.order = o.order;
      m.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0);
      m.scale.set(o.sx !== undefined ? o.sx : 1,
                  o.sy !== undefined ? o.sy : 1,
                  o.sz !== undefined ? o.sz : 1);
    }
    meshCount++;
    return m;
  }

  const addCollider = (x, z, r) => colliders.push({ x, z, r });
  // Direction convention: angle a -> offset (sin a, cos a), facing ry = a.
  const dirX = (a) => Math.sin(a);
  const dirZ = (a) => Math.cos(a);

  const animated = { plants: [], beacons: [], crystals: [], dishes: [], robot: null };

  // ============================================================ habitat dome
  function buildHabitat(cx, cz) {
    const gy = groundH(cx, cz);
    const face = Math.atan2(-cx, -cz); // door faces the rocket area
    M(GEO.cyl, C.rockDark, cx, gy + 0.1, cz, { sx: 7.2, sy: 0.7, sz: 7.2 }); // foundation
    M(GEO.cyl, C.hullDark, cx, gy + 0.9, cz, { sx: 6.3, sy: 1.1, sz: 6.3 }); // base ring
    M(GEO.dome, C.hull, cx, gy + 1.4, cz, { sx: 6, sy: 4.4, sz: 6, rough: 0.55, metal: 0.25 });
    M(GEO.cyl, C.accent, cx, gy + 5.85, cz, { sx: 0.9, sy: 0.35, sz: 0.9 }); // top cap
    const beacon = M(GEO.sph, C.redLight, cx, gy + 6.3, cz, { sx: 0.22, sy: 0.22, sz: 0.22, rough: 0.3 });
    animated.beacons.push({ mesh: beacon, base: 0.22, phase: 0 });

    for (let i = 0; i < 6; i++) { // dome ribs leaning to the cap
      const a = (i / 6) * Math.PI * 2 + 0.3;
      M(GEO.box, C.hullDark, cx + dirX(a) * 4.6, gy + 3.4, cz + dirZ(a) * 4.6,
        { sx: 0.22, sy: 5.2, sz: 0.22, ry: a, rx: -0.62, order: 'YXZ', metal: 0.35 });
    }
    for (let i = 0; i < 5; i++) { // windows around the dome
      const a = face + (i - 2) * 0.62;
      M(GEO.box, C.window, cx + dirX(a) * 5.55, gy + 2.6, cz + dirZ(a) * 5.55,
        { sx: 1.15, sy: 0.85, sz: 0.18, ry: a, rough: 0.2, metal: 0.4 });
      M(GEO.box, C.darkMetal, cx + dirX(a) * 5.5, gy + 2.6, cz + dirZ(a) * 5.5,
        { sx: 1.35, sy: 1.05, sz: 0.1, ry: a, metal: 0.4 });
    }
    // Airlock + door + steps + lights
    const dx = cx + dirX(face) * 6.2, dz = cz + dirZ(face) * 6.2;
    M(GEO.box, C.hull, dx, gy + 1.55, dz, { sx: 2.1, sy: 3.1, sz: 1.5, ry: face, metal: 0.25 });
    M(GEO.box, C.accent, cx + dirX(face) * 7.0, gy + 1.35, cz + dirZ(face) * 7.0,
      { sx: 1.25, sy: 2.3, sz: 0.16, ry: face, metal: 0.3 });
    M(GEO.cyl, C.window, cx + dirX(face) * 7.12, gy + 1.95, cz + dirZ(face) * 7.12,
      { sx: 0.3, sy: 0.1, sz: 0.3, ry: face, rx: Math.PI / 2, order: 'YXZ', rough: 0.2 });
    for (let i = 0; i < 2; i++) {
      const d = 7.5 + i * 0.55;
      M(GEO.box, C.metal, cx + dirX(face) * d, gy + 0.32 - i * 0.16, cz + dirZ(face) * d,
        { sx: 1.9, sy: 0.32, sz: 0.6, ry: face, metal: 0.4 });
      const side = i === 0 ? -1 : 1;
      M(GEO.sph, C.light,
        dx + Math.cos(face) * side * 1.25, gy + 2.9, dz - Math.sin(face) * side * 1.25,
        { sx: 0.16, sy: 0.16, sz: 0.16, rough: 0.3 });
    }
    // Vents, antenna with dish, oxygen tanks, solar panel
    for (let i = 0; i < 3; i++) {
      const a = face + Math.PI + (i - 1) * 0.7;
      M(GEO.cyl, C.metal, cx + dirX(a) * 5.2, gy + 2.2, cz + dirZ(a) * 5.2,
        { sx: 0.42, sy: 1.5, sz: 0.42, metal: 0.5 });
    }
    const ax = cx - dirX(face) * 4.5, az = cz - dirZ(face) * 4.5;
    M(GEO.cyl, C.darkMetal, ax, gy + 6.4, az, { sx: 0.09, sy: 3.4, sz: 0.09, metal: 0.6 });
    const dish = M(GEO.dish, C.hull, ax, gy + 7.6, az,
      { sx: 1.1, sy: 1.1, sz: 1.1, rx: -2.2, order: 'YXZ', metal: 0.3 });
    animated.dishes.push({ mesh: dish, speed: 0.25, tilt: -2.2 });
    for (let i = 0; i < 2; i++) { // horizontal O2 tanks beside the dome
      const tx = cx + Math.cos(face) * (8.2) + dirX(face) * (i * 2.2 - 1.1);
      const tz = cz - Math.sin(face) * (8.2) + dirZ(face) * (i * 2.2 - 1.1);
      M(GEO.cyl, C.hull, tx, gy + 1.05, tz,
        { sx: 0.95, sy: 3.4, sz: 0.95, ry: face, rz: Math.PI / 2, order: 'YXZ', metal: 0.35 });
      M(GEO.box, C.darkMetal, tx, gy + 0.35, tz, { sx: 0.3, sy: 0.7, sz: 1.4, ry: face });
      M(GEO.box, C.accent, tx, gy + 1.05, tz, { sx: 0.2, sy: 2.0, sz: 2.0, ry: face, metal: 0.3 });
    }
    const px = cx - Math.cos(face) * 9.5, pz = cz + Math.sin(face) * 9.5;
    M(GEO.cyl, C.darkMetal, px, gy + 0.8, pz, { sx: 0.14, sy: 1.6, sz: 0.14, metal: 0.6 });
    M(GEO.box, C.solar, px, gy + 1.9, pz,
      { sx: 4.6, sy: 0.12, sz: 2.6, ry: face + 0.5, rx: -0.5, order: 'YXZ', rough: 0.35, metal: 0.5 });
    M(GEO.box, C.hullDark, px, gy + 1.82, pz,
      { sx: 4.8, sy: 0.08, sz: 2.8, ry: face + 0.5, rx: -0.5, order: 'YXZ', metal: 0.4 });
    addCollider(cx, cz, 7.0);
    addCollider(dx, dz, 1.6);
  }

  // =============================================================== greenhouse
  function buildGreenhouse(cx, cz) {
    const gy = groundH(cx, cz);
    M(GEO.box, C.hullDark, cx, gy + 0.2, cz, { sx: 11.4, sy: 0.45, sz: 7.8 }); // slab
    for (let r = -1; r <= 1; r++) // soil beds
      M(GEO.box, C.soil, cx, gy + 0.62, cz + r * 2.1, { sx: 9.6, sy: 0.5, sz: 1.5, rough: 1 });
    // Posts + low glass walls (open above so the plants stay visible)
    for (const sx of [-5.4, -1.8, 1.8, 5.4])
      for (const sz of [-3.6, 3.6])
        M(GEO.box, C.metal, cx + sx, gy + 1.9, cz + sz, { sx: 0.22, sy: 3.4, sz: 0.22, metal: 0.55 });
    for (const sz of [-3.6, 3.6])
      M(GEO.box, C.glass, cx, gy + 1.05, cz + sz, { sx: 11, sy: 1.3, sz: 0.12, rough: 0.15, metal: 0.3 });
    for (const sx of [-5.4, 5.4])
      M(GEO.box, C.glass, cx + sx, gy + 1.05, cz, { sx: 0.12, sy: 1.3, sz: 7.2, rough: 0.15, metal: 0.3 });
    // Arched roof ribs + beams + a few glass roof strips
    for (let i = 0; i < 5; i++)
      M(GEO.arch, C.metal, cx - 5.4 + i * 2.7, gy + 3.55, cz,
        { sx: 3.7, sy: 2.1, sz: 1.6, ry: Math.PI / 2, metal: 0.55 });
    M(GEO.box, C.metal, cx, gy + 5.7, cz, { sx: 11.2, sy: 0.22, sz: 0.22, metal: 0.55 }); // ridge
    for (const sz of [-3.6, 3.6])
      M(GEO.box, C.metal, cx, gy + 3.6, cz + sz, { sx: 11.2, sy: 0.2, sz: 0.2, metal: 0.55 });
    for (let i = 0; i < 4; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      M(GEO.box, C.glass, cx - 4.05 + Math.floor(i / 2) * 8.1, gy + 4.85, cz + side * 1.95,
        { sx: 3.4, sy: 0.08, sz: 3.1, rx: side * 0.62, rough: 0.15, metal: 0.3 });
    }
    // Plants: 3 rows x 5, stem + foliage, gentle sway in update()
    const greens = [C.leaf, C.leafDark, C.leafLight];
    for (let r = -1; r <= 1; r++) {
      for (let i = 0; i < 5; i++) {
        const px = cx - 3.8 + i * 1.9 + rr(-0.15, 0.15);
        const pz = cz + r * 2.1 + rr(-0.2, 0.2);
        const h = rr(0.75, 1.25);
        M(GEO.cyl, C.leafDark, px, gy + 0.85 + h / 2, pz, { sx: 0.07, sy: h, sz: 0.07 });
        const top = (r + i) % 3 === 0
          ? M(GEO.cone, greens[(r + i + 3) % 3], px, gy + 0.95 + h + 0.45, pz,
              { sx: 0.55, sy: 1.1, sz: 0.55, rough: 0.95 })
          : M(GEO.sph, greens[(r + i + 3) % 3], px, gy + 0.95 + h + 0.3, pz,
              { sx: 0.58, sy: 0.48, sz: 0.58, rough: 0.95 });
        animated.plants.push({ mesh: top, phase: rand() * Math.PI * 2 });
      }
    }
    // Grow-light bar, water tank + pipe, end door
    M(GEO.box, C.darkMetal, cx, gy + 4.6, cz, { sx: 8.6, sy: 0.14, sz: 0.3, metal: 0.5 });
    for (let i = 0; i < 4; i++)
      M(GEO.sph, C.light, cx - 3.6 + i * 2.4, gy + 4.45, cz,
        { sx: 0.17, sy: 0.17, sz: 0.17, rough: 0.3 });
    M(GEO.cyl, C.iceDeep, cx + 7.2, gy + 1.5, cz + 2.4, { sx: 1.15, sy: 3.0, sz: 1.15, metal: 0.3 });
    M(GEO.cone, C.hullDark, cx + 7.2, gy + 3.35, cz + 2.4, { sx: 1.25, sy: 0.8, sz: 1.25, metal: 0.3 });
    M(GEO.cyl, C.metal, cx + 6.1, gy + 0.75, cz + 2.4,
      { sx: 0.13, sy: 2.4, sz: 0.13, rz: Math.PI / 2, metal: 0.6 });
    M(GEO.box, C.accent, cx - 5.5, gy + 1.55, cz, { sx: 0.16, sy: 2.3, sz: 1.25, metal: 0.3 });
    addCollider(cx, cz, 6.4);
    addCollider(cx + 7.2, cz + 2.4, 1.5);
  }

  // ==================================================== launch/control building
  function buildControl(cx, cz) {
    const gy = groundH(cx, cz);
    const face = Math.atan2(-cx, -cz);
    const fx = dirX(face), fz = dirZ(face);           // toward rocket area
    const rxv = Math.cos(face), rzv = -Math.sin(face); // right vector
    const P = (right, fwd) => [cx + rxv * right + fx * fwd, cz + rzv * right + fz * fwd];

    M(GEO.box, C.rockDark, cx, gy + 0.15, cz, { sx: 12, sy: 0.4, sz: 8.6, ry: face }); // slab
    M(GEO.box, C.hull, cx, gy + 2.6, cz, { sx: 10.5, sy: 4.6, sz: 6.8, ry: face, metal: 0.2 });
    M(GEO.box, C.hullDark, cx, gy + 5.05, cz, { sx: 11.1, sy: 0.35, sz: 7.4, ry: face, metal: 0.3 });
    let [ux, uz] = P(-2.2, -0.6); // upper control cabin
    M(GEO.box, C.hull, ux, gy + 6.2, uz, { sx: 5.4, sy: 2.1, sz: 4.4, ry: face, metal: 0.2 });
    M(GEO.box, C.darkMetal, ux, gy + 7.4, uz, { sx: 5.9, sy: 0.3, sz: 4.9, ry: face, metal: 0.4 });
    for (let i = 0; i < 4; i++) { // cabin window band
      const [wx, wz] = P(-4.1 + i * 1.3, 1.65);
      M(GEO.box, C.window, wx, gy + 6.45, wz, { sx: 1.05, sy: 1.0, sz: 0.14, ry: face, rough: 0.2, metal: 0.4 });
    }
    for (let i = 0; i < 5; i++) { // main front windows
      const [wx, wz] = P(-4 + i * 2, 3.45);
      M(GEO.box, C.window, wx, gy + 3.3, wz, { sx: 1.4, sy: 1.2, sz: 0.14, ry: face, rough: 0.2, metal: 0.4 });
    }
    for (let i = 0; i < 3; i++) { // side windows
      const [wx, wz] = P(5.3, -2 + i * 2);
      M(GEO.box, C.window, wx, gy + 3.3, wz, { sx: 0.14, sy: 1.1, sz: 1.3, ry: face, rough: 0.2, metal: 0.4 });
    }
    // Door, sign panel, steps
    let [dx, dz] = P(3.4, 3.45);
    M(GEO.box, C.accent, dx, gy + 1.6, dz, { sx: 1.4, sy: 2.7, sz: 0.16, ry: face, metal: 0.3 });
    let [sx2, sz2] = P(0, 3.5);
    M(GEO.box, C.accent, sx2, gy + 4.55, sz2, { sx: 6.4, sy: 0.75, sz: 0.18, ry: face, metal: 0.25 });
    M(GEO.box, C.hull, sx2 + fx * 0.12, gy + 4.55, sz2 + fz * 0.12,
      { sx: 5.6, sy: 0.34, sz: 0.1, ry: face });
    for (let i = 0; i < 2; i++) {
      const [stx, stz] = P(3.4, 4.0 + i * 0.55);
      M(GEO.box, C.metal, stx, gy + 0.3 - i * 0.15, stz, { sx: 2.0, sy: 0.3, sz: 0.6, ry: face, metal: 0.4 });
    }
    // Annex with roller door + slats
    let [anx, anz] = P(-7.6, 0.4);
    M(GEO.box, C.hullDark, anx, gy + 1.9, anz, { sx: 4.6, sy: 3.4, sz: 5.6, ry: face, metal: 0.3 });
    let [gdx, gdz] = P(-7.6, 3.25);
    M(GEO.box, C.metal, gdx, gy + 1.55, gdz, { sx: 3.2, sy: 2.9, sz: 0.14, ry: face, metal: 0.55 });
    for (let i = 0; i < 3; i++)
      M(GEO.box, C.darkMetal, gdx + fx * 0.1, gy + 0.8 + i * 0.8, gdz + fz * 0.1,
        { sx: 3.2, sy: 0.12, sz: 0.08, ry: face, metal: 0.55 });
    // Roof gear: AC units, mast, dish, beacon
    for (let i = 0; i < 2; i++) {
      const [acx, acz] = P(3.2 + i * 2.2, -1.6);
      M(GEO.box, C.hullDark, acx, gy + 5.75, acz, { sx: 1.7, sy: 1.0, sz: 1.7, ry: face, metal: 0.4 });
      M(GEO.cyl, C.darkMetal, acx, gy + 6.3, acz, { sx: 0.62, sy: 0.14, sz: 0.62, metal: 0.5 });
    }
    let [mx, mz] = P(4.6, -2.4);
    M(GEO.cyl, C.darkMetal, mx, gy + 8.2, mz, { sx: 0.09, sy: 6.2, sz: 0.09, metal: 0.6 });
    M(GEO.box, C.darkMetal, mx, gy + 9.6, mz, { sx: 1.7, sy: 0.09, sz: 0.09, ry: face, metal: 0.6 });
    const beacon = M(GEO.sph, C.redLight, mx, gy + 11.45, mz, { sx: 0.2, sy: 0.2, sz: 0.2, rough: 0.3 });
    animated.beacons.push({ mesh: beacon, base: 0.2, phase: 2.1 });
    let [dshx, dshz] = P(1.8, 2.2);
    M(GEO.cyl, C.metal, dshx, gy + 5.8, dshz, { sx: 0.16, sy: 1.3, sz: 0.16, metal: 0.55 });
    const dish = M(GEO.dish, C.hull, dshx, gy + 6.7, dshz,
      { sx: 1.7, sy: 1.7, sz: 1.7, rx: -2.0, order: 'YXZ', metal: 0.3 });
    animated.dishes.push({ mesh: dish, speed: -0.18, tilt: -2.0 });
    // Floodlight poles in front
    for (const side of [-6.5, 6.5]) {
      const [lx, lz] = P(side, 6.4);
      M(GEO.cyl, C.darkMetal, lx, gy + 2.2, lz, { sx: 0.11, sy: 4.4, sz: 0.11, metal: 0.6 });
      M(GEO.box, C.light, lx, gy + 4.55, lz, { sx: 0.85, sy: 0.4, sz: 0.3, ry: face, rough: 0.3 });
      addCollider(lx, lz, 0.5);
    }
    addCollider(cx, cz, 7.2);
    addCollider(anx, anz, 3.4);
  }

  // ============================================ defence wall ring + gate gap
  const WALL_R = 34;
  function buildWall() {
    const segments = 48;
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2 + Math.PI / segments;
      // Gate gap centred on +Z (a = 0 in sin/cos convention): skip 2 segments.
      const da = Math.abs(((a + Math.PI) % (Math.PI * 2)) - Math.PI);
      if (da < 0.14) continue;
      const x = dirX(a) * WALL_R, z = dirZ(a) * WALL_R;
      const gy = groundH(x, z);
      const panelColor = i % 2 === 0 ? C.hullDark : C.metal;
      // Panel is sunk 0.4 into the ground so slopes leave no gap underneath.
      M(GEO.box, panelColor, x, gy + 1.55, z,
        { sx: 4.35, sy: 3.9, sz: 0.45, ry: a, metal: 0.45, rough: 0.6 });
      M(GEO.box, C.accent, x, gy + 3.55, z,
        { sx: 4.35, sy: 0.32, sz: 0.62, ry: a, metal: 0.4 }); // top rail
      if (i % 4 === 0) { // support post + brace
        M(GEO.box, C.darkMetal, x, gy + 2.0, z, { sx: 0.55, sy: 4.0, sz: 0.8, ry: a, metal: 0.5 });
        M(GEO.box, C.metal, x - dirX(a) * 1.1, gy + 1.1, z - dirZ(a) * 1.1,
          { sx: 0.28, sy: 2.6, sz: 0.28, ry: a, rx: 0.7, order: 'YXZ', metal: 0.5 });
      }
      if (i % 6 === 0)
        M(GEO.sph, C.light, x - dirX(a) * 0.45, gy + 3.15, z - dirZ(a) * 0.45,
          { sx: 0.17, sy: 0.17, sz: 0.17, rough: 0.3 });
      addCollider(x, z, 2.3);
    }
    // Gate: posts, lintel, open doors, ground pad (gap stays walkable)
    const gz = WALL_R;
    const gy = groundH(0, gz);
    for (const side of [-1, 1]) {
      M(GEO.box, C.darkMetal, side * 4.6, gy + 2.6, gz, { sx: 1.0, sy: 5.2, sz: 1.1, metal: 0.5 });
      M(GEO.sph, C.light, side * 4.6, gy + 5.45, gz, { sx: 0.24, sy: 0.24, sz: 0.24, rough: 0.3 });
      M(GEO.cyl, C.metal, side * 4.05, gy + 1.7, gz, { sx: 0.16, sy: 3.4, sz: 0.16, metal: 0.6 });
      // Door panel swung open inward
      M(GEO.box, C.hullDark, side * 3.1, gy + 1.7, gz - 2.5,
        { sx: 3.9, sy: 3.3, sz: 0.22, ry: side * 1.05, metal: 0.45, rough: 0.6 });
      M(GEO.box, C.accent, side * 3.1, gy + 3.15, gz - 2.5,
        { sx: 3.9, sy: 0.35, sz: 0.3, ry: side * 1.05, metal: 0.4 });
      addCollider(side * 4.6, gz, 1.0);
    }
    M(GEO.box, C.darkMetal, 0, gy + 5.35, gz, { sx: 10.2, sy: 0.7, sz: 1.0, metal: 0.5 }); // lintel
    M(GEO.box, C.accent, 0, gy + 5.35, gz + 0.56, { sx: 4.6, sy: 0.42, sz: 0.1, metal: 0.3 });
    M(GEO.box, C.metal, 0, gy + 0.08, gz, { sx: 8.6, sy: 0.18, sz: 7.5, metal: 0.4, rough: 0.7 });
  }

  // ============================================================ defence tower
  function buildTower(cx, cz, phase) {
    const gy = groundH(cx, cz);
    M(GEO.cyl, C.rockDark, cx, gy + 0.25, cz, { sx: 2.6, sy: 0.55, sz: 2.6 });
    M(GEO.cylTaper, C.hullDark, cx, gy + 3.0, cz, { sx: 1.85, sy: 5.2, sz: 1.85, metal: 0.4 });
    for (let i = 0; i < 3; i++) { // leg braces
      const a = (i / 3) * Math.PI * 2 + phase;
      M(GEO.box, C.darkMetal, cx + dirX(a) * 1.7, gy + 1.5, cz + dirZ(a) * 1.7,
        { sx: 0.3, sy: 3.4, sz: 0.3, ry: a, rx: 0.55, order: 'YXZ', metal: 0.55 });
    }
    for (let i = 0; i < 4; i++) // ladder rungs
      M(GEO.box, C.metal, cx, gy + 1.0 + i * 1.15, cz - 1.78,
        { sx: 0.8, sy: 0.1, sz: 0.1, metal: 0.6 });
    M(GEO.cyl, C.metal, cx, gy + 5.85, cz, { sx: 2.35, sy: 0.42, sz: 2.35, metal: 0.5 }); // platform
    M(GEO.cyl, C.hull, cx, gy + 6.85, cz, { sx: 1.55, sy: 1.6, sz: 1.55, metal: 0.3 }); // cabin
    M(GEO.cyl, C.window, cx, gy + 7.15, cz, { sx: 1.6, sy: 0.65, sz: 1.6, rough: 0.2, metal: 0.4 });
    M(GEO.cone, C.accent, cx, gy + 8.25, cz, { sx: 2.05, sy: 1.25, sz: 2.05, metal: 0.3 }); // roof
    M(GEO.box, C.darkMetal, cx + 1.7, gy + 6.5, cz + 0.8, { sx: 0.9, sy: 0.9, sz: 0.9, metal: 0.5 });
    const beacon = M(GEO.sph, C.redLight, cx, gy + 9.05, cz, { sx: 0.18, sy: 0.18, sz: 0.18, rough: 0.3 });
    animated.beacons.push({ mesh: beacon, base: 0.18, phase: phase * 2 });

    // Rotating turret on the platform edge, twin barrels (animated in update)
    const pivot = { x: cx, y: gy + 6.35, z: cz };
    const head = M(GEO.box, C.darkMetal, pivot.x, pivot.y, pivot.z,
      { sx: 1.15, sy: 0.85, sz: 1.5, metal: 0.55, rough: 0.5 });
    M(GEO.sph, C.accent2, pivot.x, pivot.y + 0.55, pivot.z,
      { sx: 0.32, sy: 0.32, sz: 0.32, metal: 0.4 }); // sensor dome (static cap)
    const barrels = [];
    for (const side of [-0.34, 0.34]) {
      const b = M(GEO.cyl, C.darkMetal, pivot.x, pivot.y + 0.12, pivot.z + 1.2,
        { sx: 0.11, sy: 2.1, sz: 0.11, rx: Math.PI / 2, order: 'YXZ', metal: 0.7, rough: 0.4 });
      barrels.push({ mesh: b, side, fwd: 1.25, yOff: 0.12 });
      const tip = M(GEO.cyl, C.accent, pivot.x, pivot.y + 0.12, pivot.z + 2.15,
        { sx: 0.16, sy: 0.35, sz: 0.16, rx: Math.PI / 2, order: 'YXZ', metal: 0.5 });
      barrels.push({ mesh: tip, side, fwd: 2.2, yOff: 0.12 });
    }
    const turret = { x: cx, z: cz, pivot, head, barrels, phase, angle: 0 };
    turrets.push(turret);
    addCollider(cx, cz, 2.6);
    return turret;
  }

  // ============================================================== firing robot
  function buildRobot(cx, cz) {
    const gy = groundH(cx, cz);
    const parts = [];
    const add = (m, bob) => { parts.push({ mesh: m, y: m.position.y, bob: bob || 0 }); return m; };
    for (const side of [-0.85, 0.85]) { // tracks + wheels
      add(M(GEO.box, C.darkMetal, cx + side, gy + 0.5, cz, { sx: 0.62, sy: 0.95, sz: 2.5, metal: 0.5 }));
      for (const wz of [-0.85, 0, 0.85])
        add(M(GEO.cyl, C.metal, cx + side * 1.18, gy + 0.5, cz + wz,
          { sx: 0.34, sy: 0.14, sz: 0.34, rz: Math.PI / 2, metal: 0.6 }));
    }
    add(M(GEO.box, C.metal, cx, gy + 1.25, cz, { sx: 1.7, sy: 0.55, sz: 1.9, metal: 0.5 })); // chassis
    add(M(GEO.box, C.hullDark, cx, gy + 2.25, cz, { sx: 1.55, sy: 1.5, sz: 1.25, metal: 0.45 }), 1); // torso
    add(M(GEO.box, C.accent, cx, gy + 2.45, cz + 0.66, { sx: 0.95, sy: 0.6, sz: 0.1, metal: 0.3 }), 1);
    add(M(GEO.sph, C.light, cx, gy + 2.45, cz + 0.74, { sx: 0.2, sy: 0.2, sz: 0.12, rough: 0.3 }), 1);
    add(M(GEO.box, C.darkMetal, cx, gy + 2.3, cz - 0.8, { sx: 1.1, sy: 1.3, sz: 0.45, metal: 0.5 }), 1); // pack
    for (const side of [-1, 1]) { // shoulder + arm
      add(M(GEO.sph, C.metal, cx + side * 1.0, gy + 2.8, cz, { sx: 0.42, sy: 0.42, sz: 0.42, metal: 0.55 }), 1);
      add(M(GEO.box, C.hullDark, cx + side * 1.12, gy + 2.0, cz + 0.25,
        { sx: 0.42, sy: 1.25, sz: 0.42, rx: -0.5, metal: 0.45 }), 1);
    }
    const head = add(M(GEO.box, C.darkMetal, cx, gy + 3.45, cz,
      { sx: 0.95, sy: 0.7, sz: 0.95, metal: 0.55 }), 1);
    const eye = add(M(GEO.box, C.redLight, cx, gy + 3.5, cz + 0.5,
      { sx: 0.6, sy: 0.18, sz: 0.08, rough: 0.3 }), 1);
    add(M(GEO.cyl, C.darkMetal, cx + 0.35, gy + 4.25, cz - 0.2,
      { sx: 0.05, sy: 1.0, sz: 0.05, metal: 0.6 }), 1); // antenna
    const barrels = [];
    for (const side of [-0.55, 0.55]) { // twin arm guns, scan with the head
      const b = M(GEO.cyl, C.darkMetal, cx + side, gy + 2.55, cz + 0.9,
        { sx: 0.1, sy: 1.7, sz: 0.1, rx: Math.PI / 2, order: 'YXZ', metal: 0.7, rough: 0.4 });
      barrels.push({ mesh: b, side, fwd: 0.95, yOff: 0 });
    }
    animated.robot = {
      x: cx, z: cz, gy, parts, head, eye, barrels,
      pivot: { x: cx, y: gy + 2.55, z: cz },
    };
    addCollider(cx, cz, 1.7);
  }

  // ==================================================================== crater
  function buildCrater(cx, cz) {
    const gy = groundH(cx, cz);
    M(GEO.cyl, C.rockDark, cx, gy + 0.05, cz, { sx: 8.6, sy: 0.5, sz: 8.6, rough: 1 }); // floor
    M(GEO.cone, C.rock, cx, gy + 0.55, cz, { sx: 7.6, sy: 1.6, sz: 7.6, rx: Math.PI, rough: 1 }); // bowl
    M(GEO.torus, C.rockLight, cx, gy + 1.05, cz,
      { sx: 8.8, sy: 8.8, sz: 9, rx: Math.PI / 2, rough: 1 }); // raised rim
    for (let i = 0; i < 9; i++) { // rim boulders
      const a = (i / 9) * Math.PI * 2 + rr(-0.15, 0.15);
      const r = rr(8.2, 9.6), s = rr(0.7, 1.7);
      M(GEO.rock, i % 2 ? C.rock : C.rockDark, cx + dirX(a) * r, gy + rr(0.5, 1.3), cz + dirZ(a) * r,
        { sx: s, sy: s * rr(0.6, 1), sz: s, ry: rand() * 3, rz: rand() * 0.8, rough: 1 });
    }
    for (let i = 0; i < 6; i++) { // inner rubble + dust patches
      const a = rand() * Math.PI * 2, r = rr(1.5, 6);
      const s = rr(0.35, 0.95);
      M(GEO.rock, C.rockDark, cx + dirX(a) * r, gy + 0.55, cz + dirZ(a) * r,
        { sx: s, sy: s * 0.7, sz: s, ry: rand() * 3, rough: 1 });
    }
    M(GEO.sph, C.rockLight, cx + 2.5, gy + 0.35, cz - 2, { sx: 2.6, sy: 0.35, sz: 2.0, rough: 1 });
    addCollider(cx, cz, 9.5);
  }

  // ================================================================= cave arch
  function buildCave(cx, cz) {
    const gy = groundH(cx, cz);
    const face = Math.atan2(-cx, -cz);
    const fx = dirX(face), fz = dirZ(face), rxv = Math.cos(face), rzv = -Math.sin(face);
    // Dark interior behind the arch
    M(GEO.cyl, C.scorch, cx - fx * 2.2, gy + 2.6, cz - fz * 2.2,
      { sx: 4.3, sy: 0.6, sz: 5.0, ry: face, rx: Math.PI / 2, order: 'YXZ', rough: 1 });
    M(GEO.box, C.rockDark, cx - fx * 1.2, gy + 0.15, cz - fz * 1.2,
      { sx: 8.5, sy: 0.35, sz: 5.5, ry: face, rough: 1 }); // cave floor pad
    // The arch itself + rock pillars either side
    M(GEO.arch, C.rock, cx, gy + 0.4, cz, { sx: 4.6, sy: 5.4, sz: 4.2, ry: face, rough: 1 });
    for (const side of [-1, 1]) {
      const px = cx + rxv * side * 4.7, pz = cz + rzv * side * 4.7;
      M(GEO.rock, C.rockDark, px, gy + 2.2, pz,
        { sx: 2.0, sy: 4.6, sz: 2.4, ry: rand() * 3, rough: 1 });
      M(GEO.rock, C.rock, px + rxv * side * 1.6, gy + 1.0, pz + rzv * side * 1.6,
        { sx: 1.5, sy: 2.0, sz: 1.6, ry: rand() * 3, rough: 1 });
      addCollider(px, pz, 2.4);
    }
    for (let i = 0; i < 3; i++) { // boulders crowning the arch
      const off = (i - 1) * 2.6;
      M(GEO.rock, i % 2 ? C.rockLight : C.rock, cx + rxv * off, gy + 5.6 - Math.abs(i - 1) * 0.9,
        cz + rzv * off, { sx: 1.7, sy: 1.4, sz: 1.9, ry: rand() * 3, rough: 1 });
    }
    for (let i = 0; i < 4; i++) { // stalactites hanging in the mouth
      const off = -2.7 + i * 1.8;
      M(GEO.cone, C.rockDark, cx + rxv * off + fx * 0.4, gy + 4.6 - Math.abs(off) * 0.35,
        cz + rzv * off + fz * 0.4, { sx: 0.42, sy: rr(1.2, 2.0), sz: 0.42, rx: Math.PI, rough: 1 });
    }
    for (let i = 0; i < 5; i++) { // scattered rocks at the entrance
      const a = face + rr(-1.1, 1.1), r = rr(5.5, 8.5), s = rr(0.5, 1.3);
      M(GEO.rock, C.rock, cx + dirX(a) * r, gy + s * 0.4, cz + dirZ(a) * r,
        { sx: s, sy: s * 0.75, sz: s, ry: rand() * 3, rough: 1 });
    }
    // Two faint crystals glinting inside
    for (const side of [-2.6, 2.9]) {
      const c = M(GEO.octa, C.crystalB, cx + rxv * side - fx * 1.4, gy + 0.95, cz + rzv * side - fz * 1.4,
        { sx: 0.32, sy: 1.0, sz: 0.32, rz: side * 0.06, rough: 0.25, metal: 0.2 });
      animated.crystals.push({ mesh: c, baseY: 1.0, phase: rand() * 6 });
    }
    addCollider(cx - fx * 2.2, cz - fz * 2.2, 4.6);
  }

  // ========================================================= dormant volcano
  // Cold and quiet by design: grey ash crater, no lava, fire or smoke.
  function buildVolcano(cx, cz) {
    const gy = groundH(cx, cz);
    M(GEO.cylTaper, C.rock, cx, gy + 6.0, cz, { sx: 16, sy: 13, sz: 16, rough: 1 }); // cone body
    M(GEO.cyl, C.ashDark, cx, gy + 12.35, cz, { sx: 4.6, sy: 0.7, sz: 4.6, rough: 1 }); // ash floor
    M(GEO.torus, C.ash, cx, gy + 12.7, cz, { sx: 5.2, sy: 5.2, sz: 7, rx: Math.PI / 2, rough: 1 }); // rim
    M(GEO.cone, C.ash, cx + 0.8, gy + 12.9, cz - 0.5, { sx: 1.8, sy: 1.1, sz: 1.8, rough: 1 }); // ash mound
    for (let i = 0; i < 3; i++) { // old rock strata bands
      const y = 3.2 + i * 3.1, r = 13.6 - i * 3.1;
      M(GEO.torus, i % 2 ? C.rockDark : C.rockLight, cx, gy + y, cz,
        { sx: r, sy: r, sz: 5.5, rx: Math.PI / 2, rough: 1 });
    }
    for (let i = 0; i < 7; i++) { // erosion gullies down the flanks
      const a = (i / 7) * Math.PI * 2 + 0.4;
      M(GEO.box, C.rockDark, cx + dirX(a) * 10.6, gy + 5.4, cz + dirZ(a) * 10.6,
        { sx: 0.85, sy: 11.5, sz: 0.5, ry: a, rx: -0.72, order: 'YXZ', rough: 1 });
    }
    for (let i = 0; i < 9; i++) { // scree boulders around the base
      const a = rand() * Math.PI * 2, r = rr(15.5, 20), s = rr(0.8, 2.4);
      M(GEO.rock, i % 2 ? C.rock : C.ash, cx + dirX(a) * r, gy + s * 0.4, cz + dirZ(a) * r,
        { sx: s, sy: s * 0.75, sz: s, ry: rand() * 3, rough: 1 });
      if (s > 1.8) addCollider(cx + dirX(a) * r, cz + dirZ(a) * r, s);
    }
    addCollider(cx, cz, 15.5);
  }

  // =============================================================== ice deposit
  function buildIce(cx, cz) {
    const gy = groundH(cx, cz);
    M(GEO.cyl, C.iceDeep, cx, gy + 0.12, cz, { sx: 6.4, sy: 0.3, sz: 5.2, rough: 0.35 }); // frozen pool
    for (let i = 0; i < 3; i++)
      M(GEO.sph, C.ice, cx + rr(-3, 3), gy + 0.35, cz + rr(-2.4, 2.4),
        { sx: rr(2.2, 3.6), sy: rr(0.7, 1.1), sz: rr(1.8, 2.8), ry: rand() * 3, rough: 0.3 });
    for (let i = 0; i < 9; i++) { // tilted ice shards
      const a = rand() * Math.PI * 2, r = rr(0.5, 4.6), h = rr(1.6, 3.8);
      M(GEO.cone, i % 2 ? C.ice : C.iceDeep, cx + dirX(a) * r, gy + h * 0.42, cz + dirZ(a) * r,
        { sx: rr(0.5, 0.95), sy: h, sz: rr(0.5, 0.95), rx: rr(-0.35, 0.35), rz: rr(-0.35, 0.35), rough: 0.25, metal: 0.1 });
    }
    for (let i = 0; i < 4; i++) // broken ice blocks
      M(GEO.box, C.ice, cx + rr(-5, 5), gy + 0.45, cz + rr(-4, 4),
        { sx: rr(0.9, 1.7), sy: rr(0.6, 1.1), sz: rr(0.9, 1.5), ry: rand() * 3, rz: rr(-0.3, 0.3), rough: 0.3 });
    for (let i = 0; i < 3; i++) // sparkle points
      M(GEO.sph, 0xffffff, cx + rr(-4, 4), gy + rr(0.8, 2.4), cz + rr(-3, 3),
        { sx: 0.13, sy: 0.13, sz: 0.13, rough: 0.15 });
    addCollider(cx, cz, 5.6);
  }

  // =========================================================== crystal clusters
  function buildCrystals(cx, cz, color) {
    const gy = groundH(cx, cz);
    M(GEO.rock, C.rockDark, cx, gy + 0.35, cz, { sx: 1.7, sy: 0.8, sz: 1.7, ry: rand() * 3, rough: 1 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rand() * 0.7;
      const r = i === 0 ? 0 : rr(0.7, 1.3);
      const h = i === 0 ? rr(2.6, 3.4) : rr(1.1, 2.2);
      const c = M(GEO.octa, color, cx + dirX(a) * r, gy + h * 0.52, cz + dirZ(a) * r,
        { sx: 0.34, sy: h, sz: 0.34, rx: dirZ(a) * 0.38, rz: -dirX(a) * 0.38, rough: 0.2, metal: 0.25 });
      animated.crystals.push({ mesh: c, baseY: h, phase: rand() * 6 });
    }
    addCollider(cx, cz, 1.8);
  }

  // ============================================================== ancient ruin
  function buildRuin(cx, cz) {
    const gy = groundH(cx, cz);
    const yaw = 0.6, fx = dirX(yaw), fz = dirZ(yaw), rxv = Math.cos(yaw), rzv = -Math.sin(yaw);
    const P = (right, fwd) => [cx + rxv * right + fx * fwd, cz + rzv * right + fz * fwd];
    M(GEO.box, C.stoneDark, cx, gy + 0.3, cz, { sx: 13, sy: 0.6, sz: 10, ry: yaw, rough: 1 }); // platform
    M(GEO.box, C.stone, cx, gy + 0.85, cz, { sx: 11, sy: 0.55, sz: 8.2, ry: yaw, rough: 1 });
    for (let i = 0; i < 3; i++) { // entrance steps
      const [stx, stz] = P(0, 5.2 + i * 0.7);
      M(GEO.box, C.stone, stx, gy + 0.55 - i * 0.22, stz, { sx: 4.2, sy: 0.45, sz: 0.75, ry: yaw, rough: 1 });
    }
    // Columns: two rows, some broken short; one pair still carries a lintel
    const heights = [5.2, 5.2, 2.4, 4.4, 1.6, 3.6];
    const colPos = [[-4.2, 2.6], [4.2, 2.6], [-4.2, -0.4], [4.2, -0.4], [-4.2, -3.2], [4.2, -3.2]];
    colPos.forEach(([right, fwd], i) => {
      const [px, pz] = P(right, fwd);
      const h = heights[i];
      M(GEO.box, C.stoneDark, px, gy + 1.3, pz, { sx: 1.35, sy: 0.45, sz: 1.35, ry: yaw, rough: 1 });
      M(GEO.cyl, C.stone, px, gy + 1.5 + h / 2, pz, { sx: 0.52, sy: h, sz: 0.52, rough: 1 });
      if (h > 4)
        M(GEO.box, C.stoneDark, px, gy + 1.65 + h, pz, { sx: 1.4, sy: 0.45, sz: 1.4, ry: yaw, rough: 1 });
      addCollider(px, pz, 0.95);
    });
    const [lx, lz] = P(0, 2.6); // surviving lintel across the front pair
    M(GEO.box, C.stone, lx, gy + 7.15, lz, { sx: 10.2, sy: 0.85, sz: 1.5, ry: yaw, rough: 1 });
    M(GEO.box, C.stoneDark, lx, gy + 7.75, lz, { sx: 6.5, sy: 0.4, sz: 1.2, ry: yaw + 0.03, rough: 1 });
    // Fallen column in three drum segments
    for (let i = 0; i < 3; i++) {
      const [px, pz] = P(-1.5 + i * 1.35, -1.6 + i * 0.35);
      M(GEO.cyl, C.stone, px, gy + 1.65, pz,
        { sx: 0.52, sy: 1.25, sz: 0.52, ry: yaw + 0.25, rz: Math.PI / 2, order: 'YXZ', rough: 1 });
    }
    // Altar with glowing glyph panels
    const [alx, alz] = P(0, -2.6);
    M(GEO.box, C.stoneDark, alx, gy + 1.85, alz, { sx: 2.6, sy: 1.5, sz: 1.7, ry: yaw, rough: 1 });
    M(GEO.box, C.stone, alx, gy + 2.75, alz, { sx: 3.0, sy: 0.35, sz: 2.0, ry: yaw, rough: 1 });
    const glyphColors = [C.crystalB, C.crystalA, C.accent2, C.crystalC];
    for (let i = 0; i < 4; i++) {
      const [gx2, gz2] = P(-1.05 + i * 0.7, -1.68);
      M(GEO.box, glyphColors[i], gx2, gy + 1.95, gz2,
        { sx: 0.42, sy: 0.62, sz: 0.1, ry: yaw, rough: 0.3, metal: 0.2 });
    }
    const altarCrystal = M(GEO.octa, C.crystalA, alx, gy + 3.6, alz,
      { sx: 0.4, sy: 1.25, sz: 0.4, rough: 0.2, metal: 0.25 });
    animated.crystals.push({ mesh: altarCrystal, baseY: 1.25, phase: 1.3 });
    // Broken statue: torso + fallen head
    const [stx, stz] = P(3.1, -3.4);
    M(GEO.box, C.stoneDark, stx, gy + 1.5, stz, { sx: 1.5, sy: 0.8, sz: 1.5, ry: yaw, rough: 1 });
    M(GEO.box, C.stone, stx, gy + 2.9, stz, { sx: 1.05, sy: 2.1, sz: 0.8, ry: yaw, rz: 0.1, rough: 1 });
    M(GEO.sph, C.stone, stx + 1.3, gy + 1.45, stz + 0.8, { sx: 0.55, sy: 0.62, sz: 0.55, rough: 1 });
    for (let i = 0; i < 5; i++) { // rubble
      const [px, pz] = P(rr(-6, 6), rr(-4.5, 4.5));
      const s = rr(0.35, 0.95);
      M(GEO.rock, i % 2 ? C.stone : C.stoneDark, px, gy + 1.25, pz,
        { sx: s, sy: s * 0.7, sz: s, ry: rand() * 3, rough: 1 });
    }
    addCollider(cx, cz, 7.6);
  }

  // ============================================================ crashed old ship
  function buildCrashedShip(cx, cz) {
    const gy = groundH(cx, cz);
    const yaw = 0.75;
    const fx = Math.cos(yaw), fz = -Math.sin(yaw);   // ship forward (+X local)
    const rxv = Math.sin(yaw), rzv = Math.cos(yaw);  // ship right (+Z local)
    const P = (fwd, right) => [cx + fx * fwd + rxv * right, cz + fz * fwd + rzv * right];
    M(GEO.cyl, C.scorch, cx, gy + 0.1, cz, { sx: 8.5, sy: 0.22, sz: 5.2, ry: -yaw, rough: 1 }); // scorch
    // Hull: long cylinder lying tilted, nose buried toward +forward
    let [hx, hz] = P(0, 0);
    M(GEO.cyl, C.hullDark, hx, gy + 1.75, hz,
      { sx: 1.85, sy: 10.5, sz: 1.85, ry: yaw, rz: Math.PI / 2 - 0.1, order: 'YXZ', metal: 0.4, rough: 0.65 });
    let [nx, nz] = P(6.1, 0);
    M(GEO.cone, C.hull, nx, gy + 1.25, nz,
      { sx: 1.8, sy: 3.4, sz: 1.8, ry: yaw, rz: -Math.PI / 2 - 0.1, order: 'YXZ', metal: 0.35, rough: 0.6 });
    let [ckx, ckz] = P(4.4, 0); // cracked cockpit canopy
    M(GEO.sph, C.darkMetal, ckx, gy + 2.9, ckz,
      { sx: 1.5, sy: 0.95, sz: 1.35, ry: yaw, rough: 0.3, metal: 0.4 });
    for (const fwd of [-3.4, 0.6, 3.2]) { // hull rings / stripes
      const [px, pz] = P(fwd, 0);
      M(GEO.torus, fwd === 0.6 ? C.accent : C.metal, px, gy + 1.75 + fwd * 0.1, pz,
        { sx: 1.92, sy: 1.92, sz: 2.2, ry: yaw + Math.PI / 2, metal: 0.45 });
    }
    for (let i = 0; i < 4; i++) { // portholes along the hull
      const [px, pz] = P(-2.4 + i * 1.7, 1.82);
      M(GEO.cyl, C.darkMetal, px, gy + 2.25 + i * 0.17, pz,
        { sx: 0.34, sy: 0.12, sz: 0.34, ry: yaw, rx: Math.PI / 2, order: 'YXZ', rough: 0.35 });
    }
    // Wings: one still attached and bent, one torn off on the ground
    let [wx, wz] = P(-1.2, 3.6);
    M(GEO.box, C.hullDark, wx, gy + 1.5, wz,
      { sx: 3.4, sy: 0.22, sz: 4.6, ry: yaw + 0.35, rz: 0.22, order: 'YXZ', metal: 0.4, rough: 0.65 });
    let [wx2, wz2] = P(1.5, -6.4);
    M(GEO.box, C.hullDark, wx2, gy + 0.45, wz2,
      { sx: 3.0, sy: 0.2, sz: 4.0, ry: yaw - 0.8, rz: 0.12, order: 'YXZ', metal: 0.4, rough: 0.7 });
    M(GEO.box, C.accent, wx2, gy + 0.62, wz2,
      { sx: 3.0, sy: 0.1, sz: 0.7, ry: yaw - 0.8, order: 'YXZ', metal: 0.3 });
    let [tx, tz] = P(-4.6, 0); // tail fin, snapped
    M(GEO.box, C.accent, tx, gy + 3.6, tz,
      { sx: 2.2, sy: 2.4, sz: 0.24, ry: yaw, rz: 0.28, order: 'YXZ', metal: 0.35, rough: 0.6 });
    for (const side of [-1.15, 1.15]) { // dead engines at the rear
      const [ex, ez] = P(-5.6, side);
      M(GEO.cyl, C.metal, ex, gy + 1.45, ez,
        { sx: 0.78, sy: 1.9, sz: 0.78, ry: yaw, rz: Math.PI / 2, order: 'YXZ', metal: 0.55 });
      const [ex2, ez2] = P(-6.6, side);
      M(GEO.cyl, C.scorch, ex2, gy + 1.45, ez2,
        { sx: 0.62, sy: 0.18, sz: 0.62, ry: yaw, rz: Math.PI / 2, order: 'YXZ', rough: 0.9 });
    }
    // Snapped antenna, spilled cargo crates, debris trail
    let [anx, anz] = P(2.8, -1.2);
    M(GEO.cyl, C.darkMetal, anx, gy + 3.9, anz,
      { sx: 0.07, sy: 2.4, sz: 0.07, rz: 0.65, metal: 0.6 });
    for (let i = 0; i < 3; i++) {
      const [px, pz] = P(rr(-2, 3), rr(3.4, 5.2));
      M(GEO.box, i % 2 ? C.accent2 : C.metal, px, gy + 0.55, pz,
        { sx: 1.1, sy: 1.1, sz: 1.1, ry: rand() * 3, rz: rr(-0.25, 0.25), metal: 0.35 });
    }
    for (let i = 0; i < 7; i++) {
      const [px, pz] = P(rr(-11, 8), rr(-6.5, 6.5));
      const s = rr(0.4, 1.25);
      if (i % 3 === 0)
        M(GEO.box, C.hullDark, px, gy + 0.3, pz,
          { sx: s * 1.8, sy: 0.16, sz: s * 1.2, ry: rand() * 3, rz: rr(-0.4, 0.4), metal: 0.4, rough: 0.7 });
      else
        M(GEO.rock, C.rockDark, px, gy + s * 0.35, pz,
          { sx: s, sy: s * 0.7, sz: s, ry: rand() * 3, rough: 1 });
    }
    addCollider(cx, cz, 7.8);
    addCollider(wx, wz, 3.2);
  }

  // ============================================================ rock formations
  function buildRocks() {
    const keepOut = [
      [56, -42, 13], [-54, 30, 12], [-68, -58, 23], [48, 62, 11],
      [62, 38, 13], [-44, 62, 14], [40, -20, 6], [-38, -34, 6],
      [30, 44, 6], [-30, 48, 6], [62, 8, 6],
    ];
    let placed = 0, guard = 0;
    while (placed < 38 && guard++ < 400) {
      const a = rand() * Math.PI * 2;
      const r = rr(40, 92);
      const x = dirX(a) * r, z = dirZ(a) * r;
      if (keepOut.some(([kx, kz, kr]) => (x - kx) ** 2 + (z - kz) ** 2 < kr * kr)) continue;
      const gy = groundH(x, z);
      const s = rr(0.7, 2.9);
      const color = [C.rock, C.rockDark, C.rockLight][placed % 3];
      M(GEO.rock, color, x, gy + s * 0.42, z,
        { sx: s, sy: s * rr(0.55, 1.15), sz: s * rr(0.7, 1.1), ry: rand() * 3, rz: rand() * 0.6, rough: 1 });
      if (placed % 5 === 0) // companion boulder makes it a formation
        M(GEO.rock, C.rockDark, x + rr(-2.4, 2.4), gy + s * 0.25, z + rr(-2.4, 2.4),
          { sx: s * 0.55, sy: s * 0.4, sz: s * 0.55, ry: rand() * 3, rough: 1 });
      if (s > 1.7) addCollider(x, z, s * 0.95);
      placed++;
    }
    // A few small rocks inside the wall for ground detail (kept off paths)
    for (const [x, z] of [[-8, 20], [9, -24], [-24, 4], [24, -3], [-4, -27]]) {
      const s = rr(0.45, 0.85);
      M(GEO.rock, C.rock, x, groundH(x, z) + s * 0.4, z,
        { sx: s, sy: s * 0.7, sz: s, ry: rand() * 3, rough: 1 });
    }
  }

  // ==================================================================== build
  buildHabitat(-17, -13);
  buildGreenhouse(17, -14);
  buildControl(17, 13);
  buildWall();
  // Towers flank the gate, sitting on the wall ring.
  buildTower(dirX(0.55) * WALL_R, dirZ(0.55) * WALL_R, 0.0);
  buildTower(dirX(-0.55) * WALL_R, dirZ(-0.55) * WALL_R, 2.4);
  buildRobot(7, 25);
  buildCrater(56, -42);
  buildCave(-54, 30);
  buildVolcano(-68, -58);
  buildIce(48, 62);
  buildCrystals(40, -20, C.crystalA);
  buildCrystals(-38, -34, C.crystalB);
  buildCrystals(30, 44, C.crystalC);
  buildCrystals(-30, 48, C.crystalB);
  buildCrystals(62, 8, C.crystalA);
  buildRuin(62, 38);
  buildCrashedShip(-44, 62);
  buildRocks();

  if (typeof ctx.toast === 'function') ctx.toast('Base expansion ready');

  // =================================================================== update
  let elapsed = 0;
  function aimBarrels(pivot, barrels, angle) {
    const fx = Math.sin(angle), fz = Math.cos(angle);
    const rxv = Math.cos(angle), rzv = -Math.sin(angle);
    for (const b of barrels) {
      if (!b.mesh) continue;
      b.mesh.position.set(
        pivot.x + fx * b.fwd + rxv * b.side,
        pivot.y + b.yOff,
        pivot.z + fz * b.fwd + rzv * b.side);
      b.mesh.rotation.order = 'YXZ';
      b.mesh.rotation.y = angle;
      b.mesh.rotation.x = Math.PI / 2;
    }
  }

  function update(dt, t) {
    elapsed += dt || 0;
    const time = typeof t === 'number' ? t : elapsed;

    // Turrets sweep back and forth, scanning for aliens.
    for (const turret of turrets) {
      const angle = Math.sin(time * 0.45 + turret.phase) * 1.15;
      turret.angle = angle;
      if (turret.head) turret.head.rotation.y = angle;
      aimBarrels(turret.pivot, turret.barrels, angle);
    }

    // Firing robot: head + guns track the opposite sweep, body bobs gently.
    const robot = animated.robot;
    if (robot) {
      const angle = Math.sin(time * 0.7 + 1.2) * 0.85;
      if (robot.head) robot.head.rotation.y = angle;
      if (robot.eye) {
        robot.eye.position.set(
          robot.x + Math.sin(angle) * 0.5, robot.gy + 3.5 + Math.sin(time * 2.2) * 0.045,
          robot.z + Math.cos(angle) * 0.5);
        robot.eye.rotation.y = angle;
      }
      aimBarrels(
        { x: robot.pivot.x, y: robot.pivot.y + Math.sin(time * 2.2) * 0.045, z: robot.pivot.z },
        robot.barrels, angle);
      const bob = Math.sin(time * 2.2) * 0.045;
      for (const p of robot.parts)
        if (p.bob && p.mesh && p.mesh !== robot.eye) p.mesh.position.y = p.y + bob;
    }

    for (const p of animated.plants)
      if (p.mesh) p.mesh.rotation.z = Math.sin(time * 1.6 + p.phase) * 0.07;
    for (const b of animated.beacons)
      if (b.mesh) {
        const s = b.base * (1 + Math.max(0, Math.sin(time * 2.6 + b.phase)) * 0.9);
        b.mesh.scale.set(s, s, s);
      }
    for (const c of animated.crystals)
      if (c.mesh) c.mesh.scale.y = c.baseY * (1 + Math.sin(time * 1.8 + c.phase) * 0.045);
    for (const d of animated.dishes)
      if (d.mesh) {
        d.mesh.rotation.order = 'YXZ';
        d.mesh.rotation.y = time * d.speed;
        d.mesh.rotation.x = d.tilt;
      }
  }

  update(0, 0); // settle turret/robot aim before the first frame
  return { update, colliders, turrets, meshCount };
}
