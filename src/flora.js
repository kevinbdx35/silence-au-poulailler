// Végétation : rameaux peints, houppiers, herbe à deux niveaux de détail, fleurs et feuilles mortes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rand, range } from './textures.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** Rameaux feuillus rayonnant du centre d'une carte. Le fond transparent garde la teinte des feuilles : pas de liseré noir. */
export function sprigTexture({ size = 512, hue, sprigs, leaf, slim = 0.42, anisotropy = 4 }) {
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
  c.width = c.height = size;
  const blade = (x, y, a, l, k) => {
    const [r, gr, b] = hue, warm = range(-0.1, 0.14), rgb = (m) => `rgb(${r * k * m * (1 + warm)},${gr * k * m},${b * k * m * (1 - warm)})`, w = l * slim * range(0.85, 1.15);
    g.save(); g.translate(x, y); g.rotate(a);
    for (const s of [-1, 1]) { g.fillStyle = rgb(s < 0 ? 1.12 : 0.86); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(l * 0.25, s * w, l * 0.7, s * w * 0.8, l, 0); g.closePath(); g.fill(); }
    g.strokeStyle = rgb(1.5); g.lineWidth = Math.max(0.8, l * 0.028); g.beginPath(); g.moveTo(0, 0); g.lineTo(l * 0.95, 0); g.stroke();
    g.strokeStyle = rgb(0.66); g.lineWidth = 0.7; for (let i = 1; i < 5; i++) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(l * i * 0.17, 0); g.lineTo(l * (i * 0.17 + 0.14), s * w * 0.5); g.stroke(); }
    g.restore();
  };
  for (let i = 0; i < sprigs; i++) {
    const depth = i / sprigs, k = 0.5 + depth * 0.55; // les rameaux du dessous sont plus sombres
    let a = i * 2.4 + range(-0.3, 0.3), x = size / 2 + Math.cos(a) * size * 0.03, y = size / 2 + Math.sin(a) * size * 0.03;
    const n = 7 + Math.floor(rand() * 3), step = (size * range(0.33, 0.42)) / n, turn = range(-0.09, 0.09);
    g.strokeStyle = `rgb(${74 * k},${58 * k},${40 * k})`; g.lineCap = 'round';
    for (let j = 0; j < n; j++) {
      const nx = x + Math.cos(a) * step, ny = y + Math.sin(a) * step;
      g.lineWidth = size * 0.009 * (1 - j / n) + 1; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
      x = nx; y = ny; a += turn;
      for (const s of [-1, 1]) blade(x, y, a + s * range(0.6, 1.15), leaf * range(0.75, 1.2) * (1 - (j / n) * 0.3), k * range(0.82, 1.18));
    }
    blade(x, y, a, leaf * 0.9, k * 1.1);
  }
  const px = g.getImageData(0, 0, size, size), d = px.data;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 40) { d[i] = hue[0] * 0.75; d[i + 1] = hue[1] * 0.75; d[i + 2] = hue[2] * 0.75; }
  const t = new THREE.DataTexture(new Uint8Array(d.buffer), size, size);
  Object.assign(t, { colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy, needsUpdate: true });
  return t;
}

/** Limbe clair à nervures, teinté par la couleur du matériau : potager et pots. */
export function bladeTexture() {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 64; c.height = 128;
  const r = g.createLinearGradient(0, 0, 64, 0); r.addColorStop(0, '#8d9a86'); r.addColorStop(0.46, '#cfd8c4'); r.addColorStop(0.5, '#ffffff'); r.addColorStop(0.54, '#c2ccb8'); r.addColorStop(1, '#7c8876');
  g.fillStyle = r; g.fillRect(0, 0, 64, 128); g.strokeStyle = 'rgba(40,60,36,.35)';
  for (let y = -30; y < 128; y += 9) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(32, y + 30); g.lineTo(32 + s * 32, y); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

/** Feuillage : vent, volume bombé, lumière de lune traversant les feuilles, contours stables au loin. */
export function foliageMaterial(map, amp, time, moonDir) {
  const m = new THREE.MeshLambertMaterial({ map, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = time; s.uniforms.uMoon = { value: moonDir };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform vec3 uMoon; varying vec3 vMoon;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vMoon = mat3(viewMatrix) * uMoon;
        float ph = instanceMatrix[3].x * .8 + instanceMatrix[3].z * .6;
        transformed.xz += ${amp.toFixed(3)} * vec2(sin(uTime * 1.3 + ph + position.y * 1.7), cos(uTime * 1.05 + ph + position.x * 2.1)) * (.4 + .6 * sin(uTime * .31 + ph));
        transformed.y += ${(amp * 0.4).toFixed(3)} * sin(uTime * 2.6 + position.x * 5. + position.z * 4. + ph);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMoon;')
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
      // Les niveaux réduits de la texture perdent de l'opacité : on la compense pour que les arbres lointains ne s'effilochent pas
      .replace('#include <alphatest_fragment>', `vec2 tx = vMapUv * ${map.image.width}.; float lod = .5 * log2(max(dot(dFdx(tx), dFdx(tx)), dot(dFdy(tx), dFdy(tx))));
        diffuseColor.a *= 1. + clamp(lod, 0., 6.) * .22;
        #include <alphatest_fragment>`)
      .replace('#include <opaque_fragment>', `float thru = pow(max(dot(normalize(-vViewPosition), normalize(vMoon)), 0.), 5.);
        outgoingLight += diffuseColor.rgb * vec3(.62, .80, .92) * thru * .85 * smoothstep(.35, 1., vColor.g);
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `feuillage${amp}`; // l'amplitude du vent est écrite dans le programme
  return m;
}

/** Houppier : cartes de rameaux réparties dans des masses, assombries vers le coeur et le dessous. */
export function canopy(blobs, cards, size) {
  const geos = [], n = V(0, 0, 0), q = new THREE.Quaternion(), e = new THREE.Euler(), m = new THREE.Matrix4(), one = V(1, 1, 1);
  for (const [bx, by, bz, br, share] of blobs) for (let i = 0; i < cards * share; i++) {
    n.set(range(-1, 1), range(-0.8, 1), range(-1, 1)).normalize();
    const k = Math.sqrt(range(0.2, 1)), d = br * k, s = size * range(0.7, 1.2), g = new THREE.PlaneGeometry(s, s).toNonIndexed();
    m.compose(V(bx + n.x * d, by + n.y * d * 0.8, bz + n.z * d), q.setFromEuler(e.set(rand() * 6.3, rand() * 6.3, rand() * 6.3)), one);
    g.applyMatrix4(m);
    const col = new Float32Array(18), tone = range(0.86, 1.12), warm = range(-0.06, 0.1), p = g.attributes.position;
    for (let v = 0; v < 6; v++) {
      g.attributes.normal.setXYZ(v, n.x, n.y * 0.8 + 0.35, n.z);
      const r = Math.min(1, Math.hypot(p.getX(v) - bx, (p.getY(v) - by) * 1.2, p.getZ(v) - bz) / br), shade = tone * (0.38 + 0.62 * r * r) * (0.8 + 0.2 * n.y);
      col.set([shade * (1 + warm), shade, shade * (1 - warm)], v * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geos.push(g);
  }
  return mergeGeometries(geos);
}

/** Lierre plaqué contre un mur, plus dense en bas et effrangé vers le haut. */
export function ivy(w, h) {
  const geos = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (let i = 0; i < w * h * 34; i++) {
    const y = h * rand() ** 1.35, x = (rand() - 0.5) * w * (1 - (y / h) * 0.55) + Math.sin(y * 2.3) * w * 0.14, s = range(0.2, 0.36), g = new THREE.PlaneGeometry(s, s).toNonIndexed(), shade = range(0.5, 1.05), col = new Float32Array(18).fill(shade);
    g.applyMatrix4(m.compose(V(x, y, range(0.02, 0.13)), q.setFromEuler(e.set(range(-0.55, 0.15), range(-0.5, 0.5), rand() * 6.28)), V(1, 1, 1)));
    for (let k = 0; k < 6; k++) g.attributes.normal.setXYZ(k, x * 0.2, 0.35, 0.9);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); geos.push(g);
  }
  return mergeGeometries(geos);
}

/** Touffe d'herbe. curved : brins courbés en trois triangles, sinon un triangle par brin pour le lointain. */
function tuftGeometry(blades, curved) {
  const pos = [], nor = [], col = [], idx = [];
  for (let i = 0; i < blades; i++) {
    const a = i * 2.4 + rand(), h = range(0.12, 0.29), w = curved ? range(0.0045, 0.008) : 0.014, lean = h * range(0.25, 0.75), cx = Math.cos(a), sz = Math.sin(a), ox = range(-0.13, 0.13), oz = range(-0.13, 0.13);
    const face = a + range(0.9, 2.2), c = Math.cos(face) * w, s = Math.sin(face) * w, b = pos.length / 3, t = range(0.78, 1.2), dry = rand() < 0.16 ? 1.5 : 1;
    const put = (x, y, z) => { pos.push(x, y, z); nor.push(cx * 0.25, 1, sz * 0.25); col.push(t * dry, t * (dry > 1 ? 1.15 : 1), t * 0.9); };
    put(ox - c, 0, oz - s); put(ox + c, 0, oz + s);
    if (curved) {
      const mx = ox + cx * lean * 0.32, mz = oz + sz * lean * 0.32;
      put(mx - c * 0.8, h * 0.62, mz - s * 0.8); put(mx + c * 0.8, h * 0.62, mz + s * 0.8); put(ox + cx * lean, h * 0.97, oz + sz * lean);
      idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3, b + 2, b + 3, b + 4);
    } else { put(ox + cx * lean, h, oz + sz * lean); idx.push(b, b + 1, b + 2); }
  }
  return geometry(pos, nor, col, idx);
}
function geometry(pos, nor, col, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  return g;
}
/** Petite fleur des champs : tige, pétales écartés, coeur jaune. */
function flowerGeometry() {
  const pos = [], nor = [], col = [], idx = [], H = 0.2, tri = (a, b, c, k) => { const n = pos.length / 3; for (const p of [a, b, c]) { pos.push(...p); nor.push(0, 1, 0); col.push(...k); } idx.push(n, n + 1, n + 2); };
  tri([-0.003, 0, 0], [0.003, 0, 0], [0, H, 0], [0.25, 0.42, 0.16]);
  for (let i = 0; i < 11; i++) { const a = (i / 11) * 6.283, at = (r, o, y) => [Math.cos(a + o) * r, H + y, Math.sin(a + o) * r]; tri([0, H, 0], at(0.021, -0.17, 0.006), at(0.021, 0.17, 0.006), [0.9, 0.9, 0.9]); }
  for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283, b = a + 1.2566; tri([0, H + 0.007, 0], [Math.cos(a) * 0.008, H + 0.006, Math.sin(a) * 0.008], [Math.cos(b) * 0.008, H + 0.006, Math.sin(b) * 0.008], [0.95, 0.5, 0.06]); }
  return geometry(pos, nor, col, idx);
}

const NEAR = 15, CELL = 8;

/** Prairie découpée en carrés : seuls ceux qui sont visibles sont dessinés, et les plus proches en détail. */
export class Meadow {
  /** spot(x, z) renvoie la hauteur relative de l'herbe à cet endroit, ou 0 si rien n'y pousse. */
  constructor(scene, time, { x0, x1, z0, z1, tufts, spot, trees }) {
    this.root = new THREE.Group(); scene.add(this.root);
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: true });
    mat.onBeforeCompile = (s) => {
      s.uniforms.uTime = time;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; varying float vH;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vH = position.y * 4.;
          vec2 at = instanceMatrix[3].xz; float gust = .6 + .4 * sin(uTime * .5 + at.x * .13 + at.y * .09);
          transformed.xz += position.y * position.y * 2.4 * gust * vec2(sin(uTime*1.7 + at.x*.6 + at.y*.35), .5*cos(uTime*1.2 + at.y*.7));`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= .22 + vH * .95;')
        .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
    };
    const near = tuftGeometry(9, true), far = tuftGeometry(6, false), cells = new Map(), o = new THREE.Object3D(), col = new THREE.Color();
    const wave = (x, z) => Math.sin(x * 0.31 + 1.7) * Math.sin(z * 0.27 + 0.6) + Math.sin(x * 0.83 + z * 0.61) * 0.5;
    for (let i = 0; i < tufts;) {
      const x = range(x0, x1), z = range(z0, z1), h = spot(x, z);
      if (!h) continue;
      const w = wave(x, z), key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
      if (w < -0.55 && rand() < 0.45) continue; // clairières plus rases
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push([x, z, h * (0.95 + w * 0.28) * range(0.7, 1.25), w]); i++;
    }
    this.cells = [];
    for (const list of cells.values()) {
      const a = new THREE.InstancedMesh(near, mat, list.length), b = new THREE.InstancedMesh(far, mat, list.length), mid = new THREE.Vector2();
      list.forEach(([x, z, s, w], i) => {
        o.position.set(x, 0, z); o.rotation.set(0, rand() * 6.28, 0); o.scale.set(0.9 + s * 0.25, s, 0.9 + s * 0.25); o.updateMatrix(); a.setMatrixAt(i, o.matrix);
        a.setColorAt(i, col.setHSL(range(0.17, 0.245) - (w > 0.7 ? 0.03 : 0), range(0.2, 0.36), range(0.17, 0.27))); mid.x += x / list.length; mid.y += z / list.length;
      });
      b.instanceMatrix = a.instanceMatrix; b.instanceColor = a.instanceColor;
      for (const m of [a, b]) { m.receiveShadow = true; m.raycast = () => {}; m.computeBoundingSphere(); this.root.add(m); }
      this.cells.push({ a, b, mid, total: list.length });
    }
    // Fleurs par taches
    const flowers = new THREE.InstancedMesh(flowerGeometry(), mat, 520), tints = [0xe9ecea, 0xe9ecea, 0xe6cf6a, 0xa98fc4];
    for (let i = 0; i < 520;) {
      const cx = range(x0, x1), cz = range(z0, z1), t = tints[Math.floor(rand() * 4)];
      for (let k = 0; k < 9 && i < 520; k++) {
        const x = cx + range(-1.3, 1.3), z = cz + range(-1.3, 1.3); if (!spot(x, z)) continue;
        o.position.set(x, 0, z); o.rotation.set(range(-0.35, 0.35), rand() * 6.28, range(-0.35, 0.35)); o.scale.setScalar(range(0.9, 1.6)); o.updateMatrix(); flowers.setMatrixAt(i, o.matrix); flowers.setColorAt(i++, col.set(t));
      }
    }
    // Feuilles mortes au pied des arbres et poussées sur les allées
    const L = 0.055, leaf = geometry([0, 0, -L, 0.6 * L, 0.012, 0, 0, 0.004, L, -0.6 * L, 0.014, 0], [0.2, 1, 0, 0.3, 1, 0, 0, 1, 0.2, -0.3, 1, 0], [0.8, 0.8, 0.8, 1.1, 1.1, 1.1, 0.8, 0.8, 0.8, 0.95, 0.95, 0.95], [0, 2, 1, 0, 3, 2]);
    const litter = new THREE.InstancedMesh(leaf, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: true }), 2200), browns = [0x6a4a26, 0x7d5a2a, 0x54381f, 0x8a6a30, 0x5d5a2c];
    for (let i = 0; i < 2200; i++) {
      const [tx, tz, r] = trees[i % trees.length], a = rand() * 6.28, d = 0.4 + Math.pow(rand(), 0.7) * r;
      o.position.set(tx + Math.cos(a) * d, 0.022 + rand() * 0.02, tz + Math.sin(a) * d); o.rotation.set(range(-0.3, 0.3), rand() * 6.28, range(-0.3, 0.3)); o.scale.setScalar(range(0.6, 1.25)); o.updateMatrix(); litter.setMatrixAt(i, o.matrix); litter.setColorAt(i, col.set(browns[i % 5]).multiplyScalar(range(0.7, 1.2)));
    }
    for (const m of [flowers, litter]) { m.receiveShadow = true; m.raycast = () => {}; m.computeBoundingSphere(); this.root.add(m); }
  }
  set visible(on) { this.root.visible = on; }
  /** Part des touffes affichées, selon la qualité. */
  density(k) { for (const c of this.cells) c.a.count = c.b.count = Math.round(c.total * k); }
  update(viewer) { for (const c of this.cells) { const close = Math.hypot(c.mid.x - viewer.x, c.mid.y - viewer.z) < NEAR; c.a.visible = close; c.b.visible = !close; } }
}
