// Dégâts des tirs : trajectoire sur la géométrie réelle, impacts selon la matière, objets cassables, volailles touchées.
import * as THREE from 'three';
import { atlasU, CONTOUR } from './plumage.js';
import { surfaceAt } from './layout.js';

const RANGE = 90, MAX_MARKS = 220;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/** Matière du décor -> comportement à l'impact. */
const SURFACE = {
  stone: 'stone', plaster: 'stone', roof: 'stone', tile: 'stone', terracotta: 'stone', gravel: 'stone', planks: 'wood', greyPlanks: 'wood', redPlanks: 'wood', beam: 'wood', paint: 'wood', bark: 'wood',
  soil: 'earth', hay: 'soft', cloth: 'soft', green: 'leaves', cabbage: 'soft', orange: 'soft', paper: 'soft', red: 'metal', metal: 'metal', dark: 'metal', litWindow: 'window', darkWindow: 'window', bulb: 'glass', glass: 'glass', wire: 'wire',
};
const MARK = { wood: 0.19, stone: 0.3, metal: 0.11, earth: 0.34, soft: 0.22, window: 0.85 };
const DEBRIS = { wood: [0x8a6a42, 0xb08a58, 0x5a4228], stone: [0xa39d92, 0x7a756c, 0xc4beb2], metal: [0xffc870, 0xffe6b0], earth: [0x4a3826, 0x2f2418, 0x5e4a32], soft: [0xc8a75a, 0xa88a44], leaves: [0x4a6b3c, 0x3a5a34, 0x6d8543], glass: [0xcfe4e6, 0xe8f4f4, 0x9fc4c0], window: [0xcfe4e6, 0x9fc4c0] };
/** Pièces qui volent en éclats : débris, et matières voisines emportées avec elles. */
const FRAGILE = {
  glass: { debris: DEBRIS.glass, n: 26, spread: 0.7 }, bulb: { debris: [0xffe0a8, 0xe8f4f4], n: 12 }, paper: { debris: [0xf0e6d0, 0xf2b83a], n: 10 }, red: { debris: [0xa83a2c, 0xc8553c], n: 8 },
  terracotta: { debris: [0x9a5236, 0x7a3e28, 0x4a3826], n: 20, takes: ['terracotta', 'soil', 'green', 'red'], r: 0.32, h: 0.85 },
  orange: { debris: [0xc4662c, 0xe89a4a, 0xf0d090], n: 18, takes: ['orange', 'green'], r: 0.2, h: 0.4 }, cabbage: { debris: [0x7d9a68, 0xa8c088], n: 14, takes: ['cabbage'], r: 0.2, h: 0.35 },
};

/** Trous d'impact dessinés une fois pour toutes. */
function markTexture(kind) {
  const S = 128, c = document.createElement('canvas'), g = c.getContext('2d'), R = Math.random;
  c.width = c.height = S; g.translate(S / 2, S / 2);
  const blot = (r, jag, fill, n = 26) => { g.beginPath(); for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, q = r * (1 - jag * R()); g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); g.fillStyle = fill; g.fill(); };
  if (kind === 'window') {
    g.strokeStyle = 'rgba(225,240,242,.85)';
    const rays = Array.from({ length: 15 }, (_, i) => (i / 15) * 6.283 + R() * 0.3);
    for (const a of rays) { let r = 5, b = a; g.lineWidth = 0.5 + R(); g.beginPath(); g.moveTo(Math.cos(a) * r, Math.sin(a) * r); const end = 26 + R() * 36; while (r < end) { r += 7; b += (R() - 0.5) * 0.12; g.lineTo(Math.cos(b) * r, Math.sin(b) * r); } g.stroke(); g.save(); g.translate(1, 1); g.strokeStyle = 'rgba(20,24,26,.75)'; g.stroke(); g.restore(); }
    g.lineWidth = 0.6; for (const q of [13, 25]) { g.beginPath(); rays.forEach((a, i) => { const r = q * (0.8 + R() * 0.4); g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }); g.closePath(); g.stroke(); }
    blot(7, 0.4, 'rgba(235,245,245,.8)'); blot(4, 0.3, '#040506');
  } else if (kind === 'wood') {
    for (let i = 0; i < 26; i++) { const s = R() < 0.5 ? -1 : 1, x = (R() - 0.5) * 26, l = 18 + R() * 38; g.fillStyle = `rgba(${190 + R() * 40},${150 + R() * 30},${95 + R() * 30},${0.5 + R() * 0.5})`; g.beginPath(); g.moveTo(x - 2.5, 0); g.lineTo(x + 2.5, 0); g.lineTo(x + (R() - 0.5) * 5, s * l); g.fill(); }
    blot(20, 0.35, '#2a1a0e'); blot(14, 0.2, '#050302');
  } else if (kind === 'metal') {
    blot(40, 0.12, 'rgba(20,22,24,.55)'); g.lineWidth = 7; g.strokeStyle = '#a9b0b2'; g.beginPath(); g.arc(0, 0, 26, 0, 6.3); g.stroke(); g.lineWidth = 2; g.strokeStyle = '#e6eaea'; g.beginPath(); g.arc(-1, -2, 28, 3.4, 5.4); g.stroke(); blot(22, 0.08, '#040505');
  } else if (kind === 'stone') {
    blot(58, 0.45, 'rgba(205,198,186,.55)', 34); blot(40, 0.4, 'rgba(160,152,140,.95)', 30); blot(26, 0.4, '#5a544c'); blot(13, 0.3, '#0c0a09');
    g.strokeStyle = 'rgba(30,26,22,.7)'; for (let i = 0; i < 6; i++) { let a = R() * 6.28; g.lineWidth = 0.7 + R(); g.beginPath(); for (let r = 14; r < 40 + R() * 22; r += 8) { a += (R() - 0.5) * 0.35; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.stroke(); }
  } else {
    blot(56, 0.5, kind === 'earth' ? 'rgba(58,42,27,.8)' : 'rgba(70,52,20,.5)', 34); blot(34, 0.45, kind === 'earth' ? '#22170d' : '#33240c'); blot(17, 0.3, '#080503');
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Réserve de petits objets : plumes qui planent, éclats qui rebondissent. */
class Particles {
  constructor(scene, count, geo, material, feather) {
    this.feather = feather; this.next = 0;
    this.pool = Array.from({ length: count }, () => { const m = new THREE.Mesh(geo, material()); m.visible = false; m.userData = { v: V() }; scene.add(m); return m; });
  }
  emit(pos, colors, n, { dir = null, speed = 1, size = 1, spread = 0 } = {}) {
    const f = this.feather;
    for (let i = 0; i < n; i++) {
      const m = this.pool[this.next++ % this.pool.length], u = m.userData, a = Math.random() * 6.28, s = (0.4 + Math.random()) * speed;
      m.position.copy(pos); if (spread) m.position.add(V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(spread));
      m.material.color.set(colors[i % colors.length]); m.visible = true; m.rotation.set(Math.random() * 6, Math.random() * 6, 0);
      u.v.set(Math.cos(a) * s * 0.8, (0.5 + Math.random()) * speed, Math.sin(a) * s * 0.8); if (dir) u.v.addScaledVector(dir, speed * (0.8 + Math.random() * 1.6));
      Object.assign(u, { t: 0, life: f ? 3.5 + Math.random() * 2 : 1.1 + Math.random() * 1.2, size: size * (0.6 + Math.random() * 0.8), spin: (Math.random() - 0.5) * 16 });
    }
  }
  clear() { for (const m of this.pool) m.visible = false; }
  update(dt) {
    const f = this.feather;
    for (const m of this.pool) {
      if (!m.visible) continue;
      const u = m.userData; u.t += dt;
      if (u.t > u.life) { m.visible = false; continue; }
      const drag = Math.exp(-(f ? 2.6 : 0.6) * dt); u.v.x *= drag; u.v.z *= drag; u.v.y = Math.max(f ? -0.35 : -12, u.v.y - (f ? 2.2 : 9.5) * dt);
      m.position.addScaledVector(u.v, dt);
      if (m.position.y < 0.05) { m.position.y = 0.05; if (f) u.v.set(0, 0, 0); else { u.v.y = Math.abs(u.v.y) * 0.28; u.v.x *= 0.5; u.v.z *= 0.5; u.spin *= 0.4; } } else if (f) { m.rotation.x += dt * 2.4; m.rotation.z = Math.sin(u.t * 4 + u.life * 9) * 0.8; } else { m.rotation.x += u.spin * dt; m.rotation.y += u.spin * 0.7 * dt; }
      m.scale.setScalar(u.size * Math.min(1, (u.life - u.t) / 0.4));
    }
  }
}

export class Damage {
  constructor(scene, env, surveillance, T, audio) {
    Object.assign(this, { scene, env, surveillance, audio });
    const quill = new THREE.PlaneGeometry(0.045, 0.1), uv = quill.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, atlasU(CONTOUR, uv.getX(i)));
    this.feathers = new Particles(scene, 90, quill, () => new THREE.MeshLambertMaterial({ map: T.feathers, alphaTest: 0.4, side: THREE.DoubleSide }), true);
    this.chips = new Particles(scene, 110, new THREE.TetrahedronGeometry(0.022).scale(1, 0.35, 1.5), () => new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), false);
    this.puffs = Array.from({ length: 14 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.puff, transparent: true, depthWrite: false })); s.visible = false; scene.add(s); return s; });
    this.puffNext = 0;
    // Impacts : réserve circulaire de décalcomanies
    this.markMat = {};
    for (const k of Object.keys(MARK)) this.markMat[k] = new THREE.MeshLambertMaterial({ map: markTexture(k), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    const plane = new THREE.PlaneGeometry(1, 1);
    this.marks = Array.from({ length: MAX_MARKS }, () => { const m = new THREE.Mesh(plane, this.markMat.wood); m.visible = false; m.receiveShadow = true; m.renderOrder = 2; m.raycast = () => {}; scene.add(m); return m; });
    this.markNext = 0;

    this.names = new Map(Object.entries(env.M).map(([n, m]) => [m, n]));
    this.targets = [...env.hittable, ...Object.values(env.doors).map((d) => d.pivot), ...['map', 'docs', 'box', 'torch', 'radio'].map((k) => env.props[k]), ...surveillance.cameras.map((c) => c.root)];
    this.ray = new THREE.Raycaster(); this.ray.far = RANGE;
    // Chaque lumière dépend des ampoules proches
    this.sources = [];
    const bulbs = env.hittable.find((m) => m.userData.mat === 'bulb');
    for (const light of Object.values(env.lights)) this.sources.push({ light, bulbs: bulbs.userData.pieces.map((_, i) => i).filter((i) => { const c = this.#center(bulbs, i); return Math.hypot(c.x - light.pos.x, c.z - light.pos.z) < 2.6; }) });
    this.bulbs = bulbs;
    this.undo = []; this.gone = new Map(); this.planks = new Map();
    for (const m of env.hittable) if (m.userData.pieces) this.#index(m);
  }

  /** Accélère le lancer de rayon d'un lot : seules les pièces dont la sphère englobante est traversée sont examinées. */
  #index(mesh) {
    const p = mesh.geometry.attributes.position, v = V(), box = new THREE.Box3(), center = V(), range = mesh.geometry.drawRange;
    const spheres = mesh.userData.pieces.map(({ start, count }) => {
      box.makeEmpty(); for (let k = start; k < start + count; k++) box.expandByPoint(v.fromBufferAttribute(p, k));
      return new THREE.Sphere(box.getCenter(center).clone(), box.getSize(v).length() / 2 + 0.01);
    });
    mesh.geometry.computeBoundingSphere(); // figée : une pièce cassée ne doit pas la déplacer
    mesh.raycast = (ray, hits) => {
      const { start, count } = range;
      mesh.userData.pieces.forEach((piece, i) => {
        if (!ray.ray.intersectsSphere(spheres[i]) || this.gone.get(mesh)?.has(i)) return;
        range.start = piece.start; range.count = piece.count;
        THREE.Mesh.prototype.raycast.call(mesh, ray, hits);
      });
      range.start = start; range.count = count;
    };
  }

  /** Remet le décor à neuf (nouvelle partie, menu). */
  reset() {
    for (const f of this.undo.reverse()) f();
    this.undo = []; this.gone.clear(); this.planks.clear();
    for (const m of this.marks) { this.scene.add(m); m.visible = false; }
    for (const s of this.sources) s.light.alive = 1;
    for (const c of this.surveillance.cameras) c.broken = false;
    this.radio = false;
    this.clearFx();
  }
  clearFx() { this.feathers.clear(); this.chips.clear(); for (const p of this.puffs) p.visible = false; }

  // ------------------------------------------------------------ pièces des lots fusionnés
  #center(mesh, i) {
    const cache = (mesh.userData.centers ??= []);
    if (cache[i]) return cache[i];
    const { start, count } = mesh.userData.pieces[i], p = mesh.geometry.attributes.position, b = new THREE.Box3(), v = V();
    for (let k = start; k < start + count; k++) b.expandByPoint(v.fromBufferAttribute(p, k));
    return (cache[i] = b.getCenter(V()));
  }
  #pieceAt(mesh, vertex) { const L = mesh.userData.pieces; let a = 0, b = L.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (L[m].start <= vertex) a = m; else b = m - 1; } return a; }
  #erase(mesh, i) {
    const dead = this.gone.get(mesh) ?? this.gone.set(mesh, new Set()).get(mesh);
    if (dead.has(i)) return;
    this.#center(mesh, i); dead.add(i);
    const { start, count } = mesh.userData.pieces[i], p = mesh.geometry.attributes.position, old = p.array.slice(start * 3, (start + count) * 3);
    const push = () => { p.addUpdateRange(start * 3, count * 3); p.needsUpdate = true; };
    p.array.fill(-50, start * 3, (start + count) * 3); push();
    this.undo.push(() => { p.array.set(old, start * 3); push(); });
  }
  #shatter(mesh, index, point, dir) {
    const name = mesh.userData.mat, f = FRAGILE[name], c = this.#center(mesh, index);
    this.#erase(mesh, index);
    for (const n of f.takes ?? []) {
      const m = this.env.hittable.find((x) => x.userData.mat === n);
      m?.userData.pieces.forEach((_, i) => { const q = this.#center(m, i); if (Math.hypot(q.x - c.x, q.z - c.z) < f.r && Math.abs(q.y - c.y) < f.h) this.#erase(m, i); });
    }
    this.chips.emit(f.spread ? point : c, f.debris, f.n, { dir, speed: 1.1, size: 1.3, spread: f.spread ?? 0.12 });
    if (name === 'bulb') this.#darken(c);
    this.audio.impact(['glass', 'bulb'].includes(name) ? 'glass' : name === 'terracotta' ? 'stone' : 'soft', point);
  }
  #darken(c) {
    for (const g of this.env.glows) if (g.visible && Math.hypot(g.position.x - c.x, g.position.z - c.z) < 0.4) { g.visible = false; this.undo.push(() => { g.visible = true; }); }
    const dead = this.gone.get(this.bulbs);
    for (const s of this.sources) if (s.bulbs.length) s.light.alive = s.bulbs.filter((i) => !dead.has(i)).length / s.bulbs.length;
  }
  #hideInstance(mesh, i) {
    const old = new THREE.Matrix4(); mesh.getMatrixAt(i, old);
    mesh.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0).setPosition(0, -50, 0)); mesh.instanceMatrix.needsUpdate = true;
    this.undo.push(() => { mesh.setMatrixAt(i, old); mesh.instanceMatrix.needsUpdate = true; });
  }

  // ------------------------------------------------------------ impacts
  #mark(type, point, normal, parent) {
    if (!MARK[type]) return;
    const m = this.marks[this.markNext++ % MAX_MARKS], s = MARK[type] * (0.85 + Math.random() * 0.35);
    this.scene.add(m); m.material = this.markMat[type]; m.visible = true;
    m.position.copy(point).addScaledVector(normal, 0.004); m.scale.setScalar(s);
    m.quaternion.setFromUnitVectors(V(0, 0, 1), normal); if (type !== 'wood') m.rotateZ(Math.random() * 6.28);
    if (parent) { m.updateMatrixWorld(); parent.attach(m); }
  }
  #puff(point, normal, color, size) {
    const s = this.puffs[this.puffNext++ % this.puffs.length];
    s.position.copy(point).addScaledVector(normal, 0.05); s.material.color.set(color); s.visible = true; s.userData = { t: 0, size, n: normal.clone() };
  }
  #impact(type, point, normal, parent) {
    this.#mark(type, point, normal, parent);
    const metal = type === 'metal';
    if (DEBRIS[type]) this.chips.emit(point, DEBRIS[type], metal ? 7 : 9, { dir: normal, speed: metal ? 1.9 : 1.1, size: metal ? 0.35 : type === 'leaves' ? 1.4 : 0.8 });
    if (['stone', 'earth', 'wood', 'soft'].includes(type)) this.#puff(point, normal, { stone: 0xb8b0a4, earth: 0x5a4834, wood: 0x9a8568, soft: 0xb09a62 }[type], type === 'wood' ? 0.22 : 0.42);
    this.audio.impact(type, point);
  }

  /**
   * Suit une balle. Verre, grillage et feuillage sont traversés, le reste l'arrête.
   * Renvoie { bird, camera, light, radio } selon ce qui a été touché.
   */
  shoot(eye, dir, birds) {
    const out = {};
    let bird = null, reach = RANGE;
    for (const b of birds) {
      const c = b.position.clone().setY(b.position.y + (b.dead ? 0.12 : 0.28)), t = c.clone().sub(eye).dot(dir), r = b.rooster ? 0.29 : 0.25;
      if (t > 0 && t < reach && eye.clone().addScaledVector(dir, t).distanceTo(c) < r) { bird = b; reach = t; }
    }
    this.ray.set(eye, dir);
    this.scene.updateMatrixWorld();
    const seen = new Set();
    for (const h of this.ray.intersectObjects(this.targets, true)) {
      if (h.distance > reach) break;
      const o = h.object, name = this.names.get(o.material);
      let type = o.userData.kind ?? SURFACE[name] ?? 'metal';
      if (!h.face || !o.visible) continue;
      // Normale en repère monde, tournée vers le tireur
      const normal = h.face.normal.clone();
      if (o.isInstancedMesh) { const m = new THREE.Matrix4(); o.getMatrixAt(h.instanceId, m); normal.transformDirection(m); }
      normal.transformDirection(o.matrixWorld); if (normal.dot(dir) > 0) normal.negate();

      if (type === 'ground') type = surfaceAt(h.point.x, h.point.z) === 'gravel' ? 'stone' : 'earth';
      if (type === 'wire' || type === 'leaves') { if (seen.has(type)) continue; seen.add(type); this.chips.emit(h.point, DEBRIS[type] ?? DEBRIS.metal, type === 'wire' ? 4 : 9, { speed: 0.8, size: type === 'wire' ? 0.3 : 1.5 }); if (type === 'wire') this.audio.impact('metal', h.point); continue; }
      if (o.userData.pieces && FRAGILE[name]) { this.#shatter(o, this.#pieceAt(o, h.face.a), h.point, normal); if (name === 'glass') continue; out.light = name === 'bulb'; return out; }
      if (o.userData.kind === 'apple') { this.#hideInstance(o, h.instanceId); this.chips.emit(h.point, FRAGILE.red.debris, 10, { dir: normal }); this.audio.impact('soft', h.point); return out; }
      if (o.userData.fence) {
        // Une planche de clôture cède au troisième impact
        const n = (this.planks.get(h.instanceId) ?? 0) + 1; this.planks.set(h.instanceId, n);
        if (n >= 3) { this.#hideInstance(o, h.instanceId); this.chips.emit(h.point, DEBRIS.wood, 24, { dir: normal, size: 2.2, spread: 0.9 }); this.audio.impact('wood', h.point); for (const m of this.marks) if (m.userData.plank === h.instanceId) m.visible = false; return out; }
        const slot = this.markNext % MAX_MARKS; this.#impact('wood', h.point, normal, null); this.marks[slot].userData.plank = h.instanceId; return out;
      }
      const cam = this.surveillance.cameras.find((c) => c.head === o.parent);
      if (cam && !cam.broken) { cam.broken = true; cam.active = false; out.camera = cam; this.chips.emit(h.point, [0xffc870, 0xaab2b2, 0xffe6b0], 24, { speed: 1.8, size: 0.7 }); this.audio.impact('glass', h.point); }
      let root = o; while (root.parent && root.parent !== this.scene) root = root.parent;
      if (root === this.env.props.radio && !this.radio) { this.radio = out.radio = true; }
      this.marks[this.markNext % MAX_MARKS].userData.plank = -1;
      this.#impact(type, h.point, normal, root === o ? null : o.parent);
      return out;
    }
    if (bird) {
      const p = bird.position.clone().setY(bird.position.y + 0.3), c = bird.c;
      this.feathers.emit(p, [c.body, c.wing, c.neck, c.tail[0], c.belly], bird.dead ? 6 : 26, { dir: dir.clone().multiplyScalar(0.4), speed: 0.9, size: 1 });
      this.#puff(p, V(0, 1, 0), c.belly, 0.5);
      out.bird = bird;
    }
    return out;
  }

  update(dt) {
    this.feathers.update(dt); this.chips.update(dt);
    for (const s of this.puffs) {
      if (!s.visible) continue;
      const u = s.userData; u.t += dt;
      if (u.t > 0.9) { s.visible = false; continue; }
      const k = u.t / 0.9; s.position.addScaledVector(u.n, dt * 0.5 * (1 - k)); s.scale.setScalar(u.size * (0.4 + k * 1.5)); s.material.opacity = 0.5 * (1 - k) ** 1.5;
    }
  }
}
