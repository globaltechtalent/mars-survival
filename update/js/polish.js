// Gameplay polish helpers: pooled particles (one draw call per pool, no
// per-frame allocation) and frame-rate independent damping.
// Natural effects only: dust, sparks, spray, embers. No music anywhere.

export function damp(current, target, lambda, dt) {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export function createParticlePool(THREE, scene, opts = {}) {
  const max = opts.max || 500;
  const positions = new Float32Array(max * 3);
  const colors = new Float32Array(max * 3);
  const baseColors = new Float32Array(max * 3);
  const velocities = new Float32Array(max * 3);
  const life = new Float32Array(max);
  const maxLife = new Float32Array(max);
  const gravity = new Float32Array(max);
  const drag = new Float32Array(max);
  for (let i = 0; i < max; i++) positions[i * 3 + 1] = -999;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.PointsMaterial({
    size: opts.size || 0.16,
    map: opts.map || null,
    vertexColors: true,
    transparent: true,
    opacity: opts.opacity != null ? opts.opacity : 0.9,
    depthWrite: false,
    blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  points.renderOrder = 5;
  scene.add(points);

  const tmpColor = new THREE.Color();
  let cursor = 0;

  // burst(x, y, z, {count, color, speed, life, up, gravity, drag, vx, vz, spread})
  function burst(x, y, z, o = {}) {
    const count = Math.min(o.count || 14, max);
    const speed = o.speed != null ? o.speed : 2.4;
    const lifeBase = o.life != null ? o.life : 0.7;
    const up = o.up != null ? o.up : 1.6;
    const spread = o.spread != null ? o.spread : 0.35;
    tmpColor.set(o.color != null ? o.color : 0xffcc99);
    for (let n = 0; n < count; n++) {
      const i = cursor;
      cursor = (cursor + 1) % max;
      const i3 = i * 3;
      positions[i3] = x + (Math.random() - 0.5) * spread;
      positions[i3 + 1] = y + (Math.random() - 0.5) * spread;
      positions[i3 + 2] = z + (Math.random() - 0.5) * spread;
      const a = Math.random() * Math.PI * 2;
      const r = speed * (0.25 + Math.random() * 0.75);
      velocities[i3] = Math.cos(a) * r + (o.vx || 0);
      velocities[i3 + 1] = up * (0.35 + Math.random() * 0.9);
      velocities[i3 + 2] = Math.sin(a) * r + (o.vz || 0);
      const shade = 0.75 + Math.random() * 0.45;
      baseColors[i3] = tmpColor.r * shade;
      baseColors[i3 + 1] = tmpColor.g * shade;
      baseColors[i3 + 2] = tmpColor.b * shade;
      colors[i3] = baseColors[i3];
      colors[i3 + 1] = baseColors[i3 + 1];
      colors[i3 + 2] = baseColors[i3 + 2];
      maxLife[i] = life[i] = lifeBase * (0.55 + Math.random() * 0.8);
      gravity[i] = o.gravity != null ? o.gravity : 3.2;
      drag[i] = o.drag != null ? o.drag : 1.6;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  }

  function update(dt) {
    let anyAlive = false;
    for (let i = 0; i < max; i++) {
      if (life[i] <= 0) continue;
      anyAlive = true;
      life[i] -= dt;
      const i3 = i * 3;
      if (life[i] <= 0) {
        positions[i3 + 1] = -999;
        colors[i3] = colors[i3 + 1] = colors[i3 + 2] = 0;
        continue;
      }
      const dampF = Math.max(0, 1 - drag[i] * dt);
      velocities[i3] *= dampF;
      velocities[i3 + 2] *= dampF;
      velocities[i3 + 1] = velocities[i3 + 1] * dampF - gravity[i] * dt;
      positions[i3] += velocities[i3] * dt;
      positions[i3 + 1] += velocities[i3 + 1] * dt;
      positions[i3 + 2] += velocities[i3 + 2] * dt;
      const fade = Math.min(1, (life[i] / maxLife[i]) * 1.6);
      colors[i3] = baseColors[i3] * fade;
      colors[i3 + 1] = baseColors[i3 + 1] * fade;
      colors[i3 + 2] = baseColors[i3 + 2] * fade;
    }
    if (anyAlive) {
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    }
  }

  return { burst, update, points };
}
