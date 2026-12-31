// world-graphics.js — Mars Survival Chapter 1, Part A (world/models/graphics).
//
// Self-contained visual layer, no external assets, no gameplay changes:
//   1. Procedural PMREM environment (Mars sky colours + sun disc) so the
//      approved GLB metals reflect something instead of rendering dull.
//      Intensity follows the day/night factor passed to update().
//   2. Distance LOD registry for cloned decoration GLBs (rocks/crystals/
//      towers): hidden beyond fog haze, shadow-casting off outside the
//      sun shadow camera, with hysteresis so nothing pops at the boundary.
//      Models themselves are untouched — no lightening, no quality loss
//      anywhere the player can actually see them.
//   3. Soft contact-shadow discs conformed to terrain height, grounding
//      the rocket, alien bases and placed models (fake AO).
//   4. Instanced dust/scorch ground patches for macro terrain variation,
//      breaking up texture tiling at distance. No colliders.
//   5. Phobos-like moon + distant mesa silhouettes for sky/horizon depth.
//
// ctx = { THREE, scene, groundH, quality, renderer, rocketPos, baseDefs }
// Returns { enhanceModel, registerLOD, addContactShadow, update, stats }.

export function createWorldGraphics(ctx = {}) {
  const THREE = ctx.THREE;
  const scene = ctx.scene;
  const groundH = typeof ctx.groundH === 'function' ? ctx.groundH : () => 0;
  const high = ctx.quality !== 'low';
  const group = new THREE.Group();
  group.name = 'world-graphics';
  scene.add(group);

  // Deterministic pseudo-random: same world every load.
  let seed = 987654321;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };

  // ---- shared soft radial texture (DataTexture: no canvas needed) ----
  function softTexture(size = 64) {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const dx = (x / (size - 1)) * 2 - 1, dy = (y / (size - 1)) * 2 - 1;
      const d = Math.min(1, Math.hypot(dx, dy));
      const a = Math.pow(1 - d, 1.8);
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(a * 255);
    }
    const tex = new THREE.DataTexture(data, size, size);
    tex.needsUpdate = true;
    return tex;
  }
  const softTex = softTexture();

  // ---- 1. environment reflections from a tiny procedural Mars sky ----
  let envApplied = false;
  if (ctx.renderer && THREE.PMREMGenerator) {
    try {
      const envScene = new THREE.Scene();
      const geo = new THREE.SphereGeometry(50, 24, 16);
      const pos = geo.attributes.position;
      const cols = new Float32Array(pos.count * 3);
      const top = new THREE.Color(0x9a5426), horizon = new THREE.Color(0xf2c184);
      const ground = new THREE.Color(0x5a2c16), c = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i) / 50;
        if (y >= 0) c.copy(horizon).lerp(top, Math.pow(y, 0.65));
        else c.copy(horizon).lerp(ground, Math.min(1, -y * 2.2));
        cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      envScene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        side: THREE.BackSide, vertexColors: true })));
      const sunBall = new THREE.Mesh(new THREE.SphereGeometry(4.5, 16, 12),
        new THREE.MeshBasicMaterial({ color: 0xfff0d0 }));
      sunBall.position.set(26, 34, 14);
      envScene.add(sunBall);
      const pmrem = new THREE.PMREMGenerator(ctx.renderer);
      scene.environment = pmrem.fromScene(envScene, 0.05).texture;
      if ('environmentIntensity' in scene) scene.environmentIntensity = 0.5;
      pmrem.dispose();
      envApplied = true;
    } catch (e) { /* lights alone still work; never block the game */ }
  }

  // ---- model material enhancement (authored colours/emissive untouched) ----
  const maxAniso = ctx.renderer
    ? Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy()) : 4;
  function enhanceModel(obj) {
    obj.traverse(o => {
      if (!o.isMesh || !o.material) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (m.map && m.map.anisotropy < maxAniso) {
          m.map.anisotropy = maxAniso; m.needsUpdate = true;
        }
        if ('envMapIntensity' in m)
          m.envMapIntensity = (m.metalness || 0) > 0.3 ? 0.85 : 0.45;
      }
    });
    return obj;
  }

  // ---- 3. contact shadows conformed to terrain ----
  const contactMats = {};
  function contactMat(opacity) {
    const key = opacity.toFixed(2);
    if (!contactMats[key]) contactMats[key] = new THREE.MeshBasicMaterial({
      color: 0x1a0b04, map: softTex, transparent: true, opacity,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    return contactMats[key];
  }
  let contactCount = 0;
  function addContactShadow(x, z, r, opacity = 0.42) {
    const geo = new THREE.CircleGeometry(r, 26);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++)
      p.setY(i, groundH(x + p.getX(i), z + p.getZ(i)) + 0.055);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, contactMat(opacity));
    m.position.set(x, 0, z);
    m.renderOrder = 1;
    m.frustumCulled = false;
    group.add(m);
    contactCount++;
    return m;
  }
  if (ctx.rocketPos) addContactShadow(ctx.rocketPos.x, ctx.rocketPos.z, 7.5, 0.5);
  for (const b of ctx.baseDefs || []) addContactShadow(b.x, b.z, 10.5, 0.46);

  // ---- 4. instanced ground patches (macro variation, no colliders) ----
  const patchN = high ? 300 : 150;
  const patchGeo = new THREE.CircleGeometry(1, 20);
  patchGeo.rotateX(-Math.PI / 2);
  const patches = new THREE.InstancedMesh(patchGeo, new THREE.MeshBasicMaterial({
    map: softTex, transparent: true, opacity: 0.34, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1 }), patchN);
  {
    const dummy = new THREE.Object3D();
    const dark = new THREE.Color(0x4a2412), pale = new THREE.Color(0xe8b07c);
    const scorch = new THREE.Color(0x241209), col = new THREE.Color();
    for (let i = 0; i < patchN; i++) {
      let x, z, s;
      if (i < 14 && ctx.rocketPos) { // scorch/dust ring around crash site
        const a = rand() * Math.PI * 2, r = 3 + rand() * 11;
        x = ctx.rocketPos.x + Math.cos(a) * r;
        z = ctx.rocketPos.z + Math.sin(a) * r;
        s = 2.2 + rand() * 3.4; col.copy(scorch);
      } else {
        const a = rand() * Math.PI * 2, r = 8 + Math.pow(rand(), 0.75) * 100;
        x = Math.cos(a) * r; z = Math.sin(a) * r;
        s = 2.5 + rand() * 6.5;
        col.copy(rand() < 0.55 ? dark : pale)
          .multiplyScalar(0.85 + rand() * 0.3);
      }
      dummy.position.set(x, groundH(x, z) + 0.045, z);
      dummy.rotation.y = rand() * Math.PI;
      dummy.scale.set(s, 1, s * (0.55 + rand() * 0.6));
      dummy.updateMatrix();
      patches.setMatrixAt(i, dummy.matrix);
      patches.setColorAt(i, col);
    }
    if (patches.instanceColor) patches.instanceColor.needsUpdate = true;
  }
  patches.renderOrder = 1;
  patches.frustumCulled = false;
  group.add(patches);

  // ---- 5. moon + distant mesas ----
  const moon = new THREE.Group();
  const moonBall = new THREE.Mesh(new THREE.SphereGeometry(11, 24, 18),
    new THREE.MeshBasicMaterial({ color: 0xe8d9c4, fog: false }));
  const moonGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: softTex, color: 0xf5deb8, transparent: true, opacity: 0.32,
    depthWrite: false, fog: false }));
  moonGlow.scale.set(64, 64, 1);
  moon.add(moonBall, moonGlow);
  moon.position.set(-230, 165, -290);
  group.add(moon);

  const mesaMat = new THREE.MeshStandardMaterial({
    color: 0x8a5638, roughness: 1, flatShading: true });
  let mesaCount = 0;
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + 0.35 + rand() * 0.25;
    const r = 198 + rand() * 46, h = 20 + rand() * 22, w = 30 + rand() * 30;
    const g = new THREE.CylinderGeometry(w * (0.55 + rand() * 0.2), w, h, 26, 3);
    const p = g.attributes.position;
    for (let j = 0; j < p.count; j++) {
      const x = p.getX(j), z = p.getZ(j);
      const n = 1 + Math.sin(Math.atan2(z, x) * 5 + i * 2) * 0.16;
      p.setX(j, x * n); p.setZ(j, z * n);
    }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mesaMat);
    m.position.set(Math.cos(a) * r, h / 2 - 7, Math.sin(a) * r);
    group.add(m);
    mesaCount++;
  }

  // ---- 2. distance LOD registry ----
  const lod = [];
  function triCount(obj) {
    let t = 0;
    obj.traverse(o => {
      if (o.isMesh && o.geometry) {
        const g = o.geometry;
        t += (g.index ? g.index.count : g.attributes.position.count) / 3;
      }
    });
    return Math.round(t);
  }
  function registerLOD(obj, opts = {}) {
    const casters = [];
    obj.traverse(o => { if (o.isMesh && o.castShadow) casters.push(o); });
    const entry = {
      obj, x: obj.position.x, z: obj.position.z,
      hide: opts.hideDist || 88, shadow: opts.shadowDist || 52,
      casters, tris: triCount(obj), hidden: false, casting: true,
    };
    lod.push(entry);
    if (opts.contactR) addContactShadow(entry.x, entry.z, opts.contactR,
      opts.contactOpacity || 0.4);
    return entry;
  }

  let lodT = 1; // run on first update
  function update(dt, focus, t = 0, dayF = 1) {
    // environment follows daylight so night stays night
    if (envApplied && 'environmentIntensity' in scene)
      scene.environmentIntensity = 0.1 + 0.42 * Math.max(0, Math.min(1, dayF));
    // moon drifts very slowly and stays unreachable (parallax anchor)
    if (focus) {
      const a = 0.9 + t * 0.0016;
      moon.position.set(focus.x + Math.cos(a) * -360, 165 + Math.sin(t * 0.01) * 6,
        focus.z + Math.sin(a) * -360);
    }
    lodT += dt;
    if (lodT < 0.25 || !focus) return;
    lodT = 0;
    for (const e of lod) {
      const d = Math.hypot(e.x - focus.x, e.z - focus.z);
      if (!e.hidden && d > e.hide) { e.hidden = true; e.obj.visible = false; }
      else if (e.hidden && d < e.hide - 9) { e.hidden = false; e.obj.visible = true; }
      const shouldCast = d < e.shadow;
      if (shouldCast !== e.casting) {
        e.casting = shouldCast;
        for (const m of e.casters) m.castShadow = shouldCast;
      }
    }
  }

  function stats() {
    let hiddenTris = 0, totalTris = 0, hidden = 0;
    for (const e of lod) {
      totalTris += e.tris;
      if (e.hidden) { hiddenTris += e.tris; hidden++; }
    }
    return { envApplied, lodEntries: lod.length, lodHidden: hidden,
      lodTris: totalTris, lodHiddenTris: hiddenTris,
      contactShadows: contactCount, patches: patchN, mesas: mesaCount };
  }

  return { enhanceModel, registerLOD, addContactShadow, update, stats, group };
}
