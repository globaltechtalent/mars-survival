// elements197.js — ALL 197 approved elements placed meaningfully in Chapter 1.
// Every element is reachable/visible/usable: Earth launch zone, rocket
// interior (y=200 room), Mars base camp, workshop, repair yard, resource
// fields, natural landmarks, habitat, defence line and the 5 alien bases.
// Characters/aliens are templates (player, helper, base spawns, boss);
// weapons are rack + held view-models. Lazy-load by distance, max 3 at a
// time, nearest first. Load failures are recorded and toasted — never a
// silent procedural substitute.
import { ELEMENTS197 } from './elements-data.js';

const BASES = [{x:38,z:-54},{x:-52,z:-42},{x:62,z:18},{x:-62,z:32},{x:8,z:-84}];
const COLLECT = {37:'iron',38:'iron',77:'copper',180:'copper',178:'blue',179:'orange',
  181:'purple',184:'golden',39:'ice',193:'ice',76:'iron',78:'iron',79:'purple',85:'blue'};
const TEMPLATE_ONLY = new Set([1,2,3,4,5,6,196,197]); // player/helper/alien spawns/boss
const HELD = new Set([72,73,194,195,231,74,70]);       // rack + held when equipped

function layout(e, idxInZone) {
  const n = e.n, i = idxInZone;
  const grid = (cx, cz, cols, sp) => ({ x: cx + (i % cols) * sp, z: cz + Math.floor(i / cols) * sp });
  switch (e.zone) {
    case 'earth-launch': {
      const fixed = {7:[-72,66],8:[-64,64],9:[-78,56],10:[-50,76],11:[-64,62],12:[-82,74],
        13:[-48,58],14:[-56,50],15:[-76,48],16:[-60,84],17:[-52,66]};
      const p = fixed[n] || [-66 + i * 4, 46]; return { x: p[0], z: p[1], ry: i * .7 };
    }
    case 'space':
      if (n === 21) return { x: -66, z: 64, y: 34, anim: 'orbit' };
      if (n === 22) return { x: 55, z: -72, y: 26, anim: 'spin' };
      return { x: -54, z: 68, ry: .4 }; // control console by control building
    case 'rocket-interior': {
      // inside the y=200 rocket room, along both walls
      const side = i % 2 ? 3.4 : -3.4, row = Math.floor(i / 2);
      return { x: side, z: -30.6 + row * .78, y: 200, ry: side > 0 ? -Math.PI / 2 : Math.PI / 2, interior: true };
    }
    case 'habitat-build': { const p = grid(-30, 24, 5, 4.6); return { ...p, ry: i * .5 }; }
    case 'machines': { const p = grid(12, 16, 5, 4.4); return { ...p, ry: i * .6 }; }
    case 'defence': { const p = grid(-16, 36, 6, 6.4); return { ...p, ry: Math.PI }; }
    case 'vehicles-tools-weapons': { const p = grid(24, -4, 4, 4.6); return { ...p, ry: i * .8 }; }
    case 'vehicle-parts': { const p = grid(24, -16, 5, 3.4); return { ...p, ry: i * .9 }; }
    case 'crafting-raw': case 'crafting-materials': case 'crafting-parts': {
      const order = { 'crafting-raw': 0, 'crafting-materials': 1, 'crafting-parts': 2 }[e.zone];
      const p = grid(40, 26 + order * 8, 6, 3.1); return { ...p, ry: i * .7, pad: true };
    }
    case 'rocket-parts': {
      const a = i / 13 * Math.PI * 2;
      return { x: Math.cos(a) * 13.5, z: -26 + Math.sin(a) * 13.5, ry: -a, pad: true };
    }
    case 'resources': {
      const a = i * 2.39996, r = 18 + (i * 37 % 62);
      return { x: Math.cos(a) * r, z: Math.sin(a) * r, ry: i * 1.3, collect: COLLECT[n] || null };
    }
    case 'alien-bases': {
      const b = BASES[i % 5], a = Math.floor(i / 5) * 1.15 + i;
      const r = 11 + (Math.floor(i / 5) % 3) * 3.5;
      return { x: b.x + Math.cos(a) * r, z: b.z + Math.sin(a) * r, ry: -a };
    }
    case 'characters/aliens':
      return { x: -60, z: 58, ry: .8 }; // soldier guarding Earth launch
    default: { // mars-environment / mars-natural landmarks ring
      const a = i * 2.39996 + .6, r = 52 + (i * 29 % 44);
      return { x: Math.cos(a) * r, z: Math.sin(a) * r, ry: i * 1.1 };
    }
  }
}

export function createElements197(ctx) {
  const { THREE, scene, loader, groundH, toast, worldGfx, onCollect, onUse } = ctx;
  const entries = [], templates = {}, failures = [], anims = [];
  const zoneCount = {};
  for (const e of ELEMENTS197) {
    const i = zoneCount[e.zone] = (zoneCount[e.zone] || 0) + 1;
    const pos = layout(e, i - 1);
    entries.push({ ...e, ...pos, state: 'wait', obj: null, retries: 0,
      templateOnly: TEMPLATE_ONLY.has(e.n), held: HELD.has(e.n),
      loadDist: e.h >= 6 ? 150 : e.h >= 2 ? 95 : 62 });
  }
  const fit = (obj, targetH, targetW) => {
    const box = new THREE.Box3().setFromObject(obj), size = box.getSize(new THREE.Vector3());
    const s = targetW ? targetW / Math.max(size.x, size.z, .001)
                      : targetH / Math.max(size.y, .001); obj.scale.setScalar(s);
    const b2 = new THREE.Box3().setFromObject(obj); obj.position.y -= b2.min.y;
    const w = new THREE.Group(); w.add(obj); return w;
  };
  const label = (text, h) => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 48;
    const x = c.getContext('2d'); x.fillStyle = 'rgba(0,0,0,.55)';
    x.beginPath(); x.roundRect(2, 6, 252, 36, 10); x.fill();
    x.fillStyle = '#ffd9a8'; x.font = 'bold 19px Arial'; x.textAlign = 'center';
    x.fillText(text.slice(0, 24), 128, 31);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    const w = Math.max(1.6, h * .9); sp.scale.set(w, w * .1875, 1);
    sp.position.y = h + .55; return sp;
  };
  const prep = m => { m.traverse(o => { if (o.isMesh) {
    o.castShadow = true; o.receiveShadow = true;
    if (o.material) o.material.flatShading = false; } });
    if (worldGfx) worldGfx.enhanceModel(m); return m; };
  let inFlight = 0, earthPhase = false;
  function place(entry, model) {
    let h = entry.interior ? Math.min(entry.h, 2.3) : entry.h;
    if (entry.held && entry.n !== 74) h = Math.min(h, .65); // tools/guns are hand-size, not 2.2m statues
    const wide = {11:34, 16:20, 23:70}[entry.n];
    const o = fit(model, h, wide);
    const gy = entry.interior ? 200 : (entry.y != null ? entry.y : groundH(entry.x, entry.z));
    o.position.set(entry.x, gy - (entry.interior || entry.y != null ? 0 : .05), entry.z);
    o.rotation.y = entry.ry || 0;
    if (!entry.templateOnly && !wide) o.add(label(entry.en, h));
    scene.add(o); entry.obj = o; entry.state = 'done';
    o.visible = earthPhase ? (entry.zone === 'earth-launch' || entry.zone === 'space' || entry.n === 243)
                           : !(entry.zone === 'earth-launch' || entry.n === 243);
    if (worldGfx && !entry.interior) worldGfx.registerLOD(o, {
      hideDist: entry.h >= 6 ? 170 : entry.h >= 2 ? 105 : 70,
      shadowDist: 52, contactR: h * .45 });
    const anim = entry.anim || ({21:'orbit',75:'hover',65:'scan',228:'scan',225:'patrol',
      47:'door',111:'door',160:'door',112:'wheel',71:'drill',30:'spin',198:'spin',
      238:'spin',85:'spin',2:'patrol'}[entry.n]);
    if (anim) anims.push({ obj: o, kind: anim, x: entry.x, z: entry.z, y: o.position.y, phase: entry.n });
    if (entry.templateOnly || entry.held) templates[entry.n] = o;
    if (entry.n === 8) templates.rocketEarth = o; // same one rocket, Earth phase
  }
  function loadEntry(entry) {
    entry.state = 'loading'; inFlight++;
    loader.load(`models197/e${String(entry.n).padStart(3, '0')}.glb`,
      g => { inFlight--; try { place(entry, prep(g.scene)); }
             catch (err) { entry.state = 'failed'; failures.push({ n: entry.n, en: entry.en, err: String(err) }); } },
      undefined,
      err => { inFlight--;
        if (entry.retries < 3) { entry.retries++; entry.state = 'wait';
          entry.retryAt = performance.now() + entry.retries * 4000; }
        else { entry.state = 'failed';
          failures.push({ n: entry.n, en: entry.en, err: 'load failed' });
          console.error('ELEMENT LOAD FAILED', entry.n, entry.en, err); } });
  }
  let pumpT = 0;
  function setPhase(earth) {
    earthPhase = !!earth;
    for (const e of entries) if (e.obj)
      e.obj.visible = earth ? (e.zone === 'earth-launch' || e.zone === 'space' || e.n === 243)
                            : !(e.zone === 'earth-launch' || e.n === 243);
  }
  function update(dt, t, playerPos, inside, earth) {
    if (earth != null && !!earth !== earthPhase) setPhase(earth);
    pumpT -= dt;
    if (pumpT <= 0) { pumpT = .4;
      const now = performance.now();
      const due = entries.filter(e => e.state === 'wait' && (e.retryAt || 0) < now && (
          earthPhase
            ? (e.zone === 'earth-launch' || e.zone === 'space' || e.n === 243)
            : inside ? e.interior
            : !e.interior && e.zone !== 'earth-launch' &&
              Math.hypot(playerPos.x - e.x, playerPos.z - e.z) < e.loadDist))
        .sort((a, b) => Math.hypot(playerPos.x - a.x, playerPos.z - a.z) -
                        Math.hypot(playerPos.x - b.x, playerPos.z - b.z));
      for (const e of due) { if (inFlight >= 2) break; loadEntry(e); }
    }
    for (const a of anims) {
      if (!a.obj.visible) continue;
      if (a.kind === 'spin') a.obj.rotation.y += dt * .5;
      else if (a.kind === 'orbit') { a.obj.position.x = a.x + Math.cos(t * .12) * 16;
        a.obj.position.z = a.z + Math.sin(t * .12) * 16; a.obj.rotation.y += dt * .3; }
      else if (a.kind === 'hover') { a.obj.position.y = a.y + 2.2 + Math.sin(t * 2.4) * .35;
        a.obj.rotation.y += dt * .8; }
      else if (a.kind === 'scan') a.obj.rotation.y = Math.PI + Math.sin(t * .5 + a.phase) * 1.1;
      else if (a.kind === 'patrol') { a.obj.position.x = a.x + Math.sin(t * .35 + a.phase) * 2.4;
        a.obj.rotation.y = Math.cos(t * .35 + a.phase) > 0 ? Math.PI / 2 : -Math.PI / 2;
        a.obj.position.y = groundH(a.obj.position.x, a.z) + Math.abs(Math.sin(t * 6)) * .06; }
      else if (a.kind === 'door') a.obj.rotation.y = Math.sin(t * .7 + a.phase) * .55;
      else if (a.kind === 'wheel') a.obj.rotation.x += dt * 2;
      else if (a.kind === 'drill') a.obj.position.y = a.y + Math.abs(Math.sin(t * 9)) * .07;
    }
  }
  function nearest(playerPos, inside) {
    let best = null, bd = 4.2;
    for (const e of entries) {
      if (e.state !== 'done' || e.templateOnly || e.taken) continue;
      if (inside !== !!e.interior) continue;
      const d = Math.hypot(playerPos.x - e.x, playerPos.z - e.z);
      const reach = e.h >= 5 ? 7 : 4.2;
      if (d < reach && d < bd + (e.h >= 5 ? 2.8 : 0)) { bd = d; best = e; }
    }
    return best;
  }
  function interact(entry) {
    if (!entry) return;
    if (entry.collect && !entry.taken) {
      entry.taken = true; if (entry.obj) entry.obj.visible = false;
      if (onCollect) onCollect(entry.collect, entry);
      toast(`+1 ${entry.collect} — ${entry.en}`); return 'collect';
    }
    if (onUse) onUse(entry);
    toast(`🔍 ${entry.en} — ${entry.zone.replace(/-/g, ' ')}`);
    return 'inspect';
  }
  const stats = () => ({ total: entries.length,
    done: entries.filter(e => e.state === 'done').length,
    failed: failures.length, failures,
    waiting: entries.filter(e => e.state === 'wait').length });
  return { entries, templates, update, nearest, interact, stats, setPhase };
}
