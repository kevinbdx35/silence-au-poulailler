// Modèle de l'AH416 : pièces profilées et biseautées, canon vers -z, origine à la poignée. Purement décoratif.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const ALLOY = [0x2b2e31, 0.62], STEEL = [0x3d4145, 0.95], POLYMER = [0x1d1f20, 0.3], TAN = [0x51483a, 0.28], RUBBER = [0x131414, 0.12], DARK = [0x08090a, 0.2];
const BRASS = [0xa8803a, 0.9], GLOVE = [0x25282a, 0.12], PAD = [0x34383a, 0.2], SLEEVE = [0x2e3529, 0.04], MARK = [0xb9bdb8, 0.2];

function parts() {
  const list = [];
  const add = (geo, [color, gloss]) => {
    const g = geo.index ? geo.toNonIndexed() : geo, n = g.attributes.position.count, c = new THREE.Color(color), a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.setAttribute('gloss', new THREE.BufferAttribute(new Float32Array(n).fill(gloss), 1));
    list.push(g);
  };
  return {
    list, add,
    /** Silhouette de profil [z, y] extrudée en largeur, arêtes biseautées. */
    side(points, w, mat, { x = 0, bevel = 0.0022, curve = false } = {}) {
      const v = points.map(([z, y]) => new THREE.Vector2(z, y)), s = curve ? new THREE.Shape(new THREE.SplineCurve([...v, v[0]]).getPoints(points.length * 5)) : new THREE.Shape(v);
      const d = Math.max(0.0005, w - bevel * 2);
      add(new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelOffset: -bevel * 0.8, bevelSegments: 2 }).translate(0, 0, -d / 2).rotateY(-Math.PI / 2).translate(x, 0, 0), mat);
    },
    tube(r, l, z, mat, { x = 0, y = 0.06, r2 = r, n = 20, axis = 'z' } = {}) { const g = new THREE.CylinderGeometry(r, r2, l, n); if (axis === 'z') g.rotateX(Math.PI / 2); if (axis === 'x') g.rotateZ(Math.PI / 2); add(g.translate(x, y, z), mat); },
    box(w, h, d, x, y, z, mat, rx = 0) { add(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), mat); },
    path(pts, r, mat, n = 14, radial = 10, folds = 0) {
      const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), t = new THREE.TubeGeometry(c, n, r, radial), p = t.attributes.position, q = t.attributes.normal;
      if (folds) { // plis du tissu
        for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), d = folds * (Math.sin(z * 95 + x * 60 + Math.sin(y * 70) * 1.6) + 0.6 * Math.sin(z * 41 - y * 120)); p.setXYZ(i, x + q.getX(i) * d, y + q.getY(i) * d, z + q.getZ(i) * d); }
        t.computeVertexNormals();
      }
      add(t, mat); for (const e of [pts[0], pts.at(-1)]) add(new THREE.SphereGeometry(r, radial, 8).translate(...e), mat); },
    blob(x, y, z, rx, ry, rz, mat, rot = 0) { add(new THREE.SphereGeometry(1, 18, 12).scale(rx, ry, rz).rotateX(rot).translate(x, y, z), mat); },
  };
}

function gun(m) {
  // Carcasse basse : puits de chargeur, pontet, logement de poignée
  m.side([[0.088, 0.045], [0.088, 0.02], [0.072, 0.008], [0.028, 0.004], [-0.052, 0.004], [-0.056, -0.03], [-0.112, -0.022], [-0.116, 0.045]], 0.03, ALLOY);
  m.side([[-0.05, -0.022], [-0.053, -0.034], [-0.116, -0.026], [-0.113, -0.012]], 0.035, ALLOY); // lèvre du puits
  // Carcasse haute, rail et numérotation des crans
  m.side([[0.085, 0.046], [0.085, 0.079], [0.078, 0.086], [-0.122, 0.086], [-0.122, 0.046]], 0.034, ALLOY, { bevel: 0.004 });
  m.side([[0.08, 0.084], [0.08, 0.0925], [-0.385, 0.0925], [-0.385, 0.084]], 0.0165, ALLOY, { bevel: 0.0012 });
  for (let i = 0; i < 46; i++) m.side([[0.077 - i * 0.01, 0.0915], [0.0755 - i * 0.01, 0.0968], [0.0725 - i * 0.01, 0.0968], [0.071 - i * 0.01, 0.0915]], 0.0212, ALLOY, { bevel: 0.0008 });
  // Fenêtre d'éjection, culasse, volet, déflecteur, assistance de fermeture (côté droit)
  m.box(0.0015, 0.017, 0.056, 0.0172, 0.064, -0.045, DARK); m.box(0.0015, 0.0125, 0.05, 0.0178, 0.0645, -0.0455, STEEL); m.tube(0.0022, 0.012, -0.03, BRASS, { x: 0.018, y: 0.064, n: 8 });
  m.box(0.002, 0.0085, 0.058, 0.0195, 0.05, -0.045, ALLOY); m.tube(0.0018, 0.062, -0.045, STEEL, { x: 0.0185, y: 0.0548, n: 8 });
  m.side([[-0.012, 0.058], [-0.012, 0.075], [0.006, 0.066], [0.006, 0.058]], 0.007, ALLOY, { x: 0.0195 });
  m.tube(0.0058, 0.02, 0.036, ALLOY, { x: 0.0205, y: 0.071, n: 14 }); m.tube(0.0068, 0.006, 0.047, STEEL, { x: 0.0215, y: 0.071, n: 14 });
  // Levier d'armement, sélecteur, arrêtoirs, goupilles
  m.side([[0.084, 0.078], [0.084, 0.086], [0.1, 0.086], [0.1, 0.08]], 0.03, STEEL); m.box(0.05, 0.007, 0.011, 0, 0.0825, 0.094, STEEL);
  for (const s of [-1, 1]) {
    m.tube(0.0052, 0.003, 0.043, STEEL, { x: s * 0.0165, y: 0.029, axis: 'x', n: 14 }); m.side([[0.041, 0.026], [0.041, 0.032], [0.022, 0.031], [0.022, 0.028]], 0.004, STEEL, { x: s * 0.0185, bevel: 0.0008 });
    for (const [z, y, r] of [[0.066, 0.036, 0.0034], [-0.104, 0.036, 0.0034], [0.016, 0.024, 0.0022], [0.03, 0.017, 0.0022]]) m.tube(r, 0.0018, z, STEEL, { x: s * 0.0158, y, axis: 'x', n: 12 });
    m.box(0.0006, 0.0022, 0.0022, s * 0.0156, 0.036, 0.05, MARK); m.box(0.0006, 0.0022, 0.0022, s * 0.0156, 0.021, 0.05, [0xb0301c, 0.2]);
  }
  m.side([[-0.044, 0.018], [-0.044, 0.044], [-0.036, 0.044], [-0.034, 0.02]], 0.005, STEEL, { x: -0.018, bevel: 0.001 }); m.box(0.004, 0.009, 0.013, 0.0175, 0.02, -0.043, STEEL);
  for (let i = 0; i < 9; i++) m.box(0.0004, 0.003, 0.0022, -0.0156, 0.0275, -0.066 - i * 0.0036, MARK); // marquage illisible, sans marque réelle
  // Pontet et détente
  m.path([[0, 0.005, -0.05], [0, -0.013, -0.045], [0, -0.0215, -0.022], [0, -0.0195, 0.008], [0, -0.006, 0.026]], 0.0028, ALLOY, 20, 8);
  m.path([[0, 0.006, 0.0], [0, -0.004, -0.0035], [0, -0.0125, -0.0085]], 0.0026, STEEL, 8, 8);
  // Poignée galbée, quadrillée
  m.side([[0.022, 0.006], [0.03, -0.012], [0.034, -0.03], [0.047, -0.062], [0.053, -0.092], [0.088, -0.09], [0.086, -0.06], [0.074, -0.03], [0.07, -0.008], [0.08, 0.006]], 0.029, POLYMER, { bevel: 0.006, curve: true });
  for (let i = 0; i < 8; i++) for (const s of [-1, 1]) m.box(0.0012, 0.0016, 0.026, s * 0.0148, -0.018 - i * 0.0082, 0.054 + i * 0.0024, RUBBER, -0.1);
  // Chargeur courbe et nervuré
  const arc = (t, off) => { const a = -0.02 - t * 0.44, R = 0.3; return [-0.084 - R + R * Math.cos(a) + off * Math.cos(a) - 0.0, -0.012 + R * Math.sin(a) + off * Math.sin(a)]; };
  const strip = (o0, o1, t0, t1, n = 9) => [...Array.from({ length: n }, (_, i) => arc(t0 + ((t1 - t0) * i) / (n - 1), o0)), ...Array.from({ length: n }, (_, i) => arc(t1 - ((t1 - t0) * i) / (n - 1), o1))];
  m.side(strip(-0.029, 0.029, 0, 0.92), 0.0225, POLYMER, { bevel: 0.0028 }); m.side(strip(-0.033, 0.032, 0.92, 1), 0.028, POLYMER);
  for (const o of [-0.019, -0.006, 0.007, 0.02]) m.side(strip(o - 0.0022, o + 0.0022, 0.24, 0.84), 0.0252, POLYMER, { bevel: 0.0012 });
  // Garde-main octogonal : rails latéraux et inférieur, évents
  const oct = new THREE.Shape([[-0.012, 0.026], [0.012, 0.026], [0.0225, 0.014], [0.0225, -0.014], [0.012, -0.0245], [-0.012, -0.0245], [-0.0225, -0.014], [-0.0225, 0.014]].map(([x, y]) => new THREE.Vector2(x, y)));
  m.add(new THREE.ExtrudeGeometry(oct, { depth: 0.258, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.0015, bevelSegments: 2 }).translate(0, 0.058, -0.382), TAN);
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) for (const y of [0.0765, 0.0405]) { const g = new THREE.CapsuleGeometry(0.0034, 0.017, 4, 8).rotateX(Math.PI / 2).scale(0.35, 1, 1).rotateZ(s * (y > 0.058 ? 0.82 : -0.82)).translate(s * 0.0185, y, -0.15 - i * 0.041); m.add(g, DARK); }
  for (const s of [-1, 1]) { m.box(0.003, 0.0125, 0.25, s * 0.0245, 0.058, -0.253, TAN); for (let i = 0; i < 24; i++) m.box(0.003, 0.0165, 0.0052, s * 0.0272, 0.058, -0.134 - i * 0.0102, TAN); }
  for (let i = 0; i < 24; i++) m.box(0.0165, 0.003, 0.0052, 0, 0.0308, -0.134 - i * 0.0102, TAN);
  m.tube(0.0024, 0.05, -0.128, STEEL, { x: 0, y: 0.038, axis: 'x', n: 10 });
  // Canon étagé, bloc de gaz, cache-flamme à fentes
  m.tube(0.0098, 0.07, -0.4, STEEL); m.tube(0.0078, 0.09, -0.465, STEEL); m.side([[-0.388, 0.046], [-0.388, 0.082], [-0.412, 0.078], [-0.412, 0.046]], 0.021, STEEL);
  m.tube(0.0095, 0.006, -0.508, STEEL, { n: 6 }); m.tube(0.0108, 0.044, -0.535, STEEL); m.tube(0.0118, 0.006, -0.514, STEEL); m.tube(0.0112, 0.004, -0.5575, STEEL); m.tube(0.0056, 0.0012, -0.5598, DARK);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; m.add(new THREE.BoxGeometry(0.0034, 0.0016, 0.026).translate(0, 0.0105, 0).rotateZ(a).translate(0, 0.06, -0.536), DARK); }
  // Tube de crosse cranté et crosse réglable
  m.tube(0.0158, 0.008, 0.092, STEEL, { y: 0.058, n: 12 }); m.tube(0.0142, 0.15, 0.165, ALLOY, { y: 0.058 }); for (let i = 0; i < 5; i++) m.tube(0.0036, 0.001, 0.115 + i * 0.013, DARK, { y: 0.0435, axis: 'y', n: 10 });
  m.side([[0.152, 0.071], [0.158, 0.082], [0.292, 0.083], [0.3, 0.076], [0.302, -0.038], [0.29, -0.046], [0.272, -0.04], [0.238, 0.014], [0.2, 0.03], [0.16, 0.034], [0.152, 0.042]], 0.034, TAN, { bevel: 0.006 });
  for (const s of [-1, 1]) { m.side([[0.168, 0.05], [0.168, 0.068], [0.284, 0.07], [0.284, 0.052]], 0.011, TAN, { x: s * 0.0185, bevel: 0.0035 }); m.side([[0.262, 0.004], [0.284, 0.004], [0.284, -0.022], [0.275, -0.022]], 0.001, DARK, { x: s * 0.0172, bevel: 0.0002 }); }
  m.side([[0.302, 0.081], [0.312, 0.078], [0.314, -0.036], [0.302, -0.044]], 0.036, RUBBER, { bevel: 0.004 }); for (let i = 0; i < 9; i++) m.box(0.031, 0.0018, 0.002, 0, 0.068 - i * 0.012, 0.3145, POLYMER);
  m.side([[0.17, 0.034], [0.2, 0.031], [0.2, 0.022], [0.176, 0.026]], 0.018, POLYMER);
  // Organes de visée repliables et viseur point rouge
  m.box(0.021, 0.011, 0.02, 0, 0.102, -0.362, ALLOY); for (const s of [-1, 1]) m.side([[-0.37, 0.104], [-0.367, 0.131], [-0.358, 0.131], [-0.354, 0.104]], 0.003, ALLOY, { x: s * 0.0088, bevel: 0.0008 }); m.tube(0.0011, 0.02, -0.3625, STEEL, { y: 0.117, axis: 'y', n: 6 });
  m.side([[0.02, 0.096], [0.02, 0.106], [-0.045, 0.106], [-0.045, 0.096]], 0.025, ALLOY); m.box(0.008, 0.008, 0.02, 0.0155, 0.1, -0.012, STEEL);
  const ring = new THREE.TorusGeometry(0.0195, 0.0026, 10, 28);
  for (const z of [0.022, -0.05]) m.add(ring.clone().translate(0, 0.1265, z), ALLOY);
  m.add(new THREE.CylinderGeometry(0.0205, 0.0205, 0.072, 28, 1, true).rotateX(Math.PI / 2).translate(0, 0.1265, -0.014), ALLOY); m.add(new THREE.CylinderGeometry(0.018, 0.018, 0.072, 28, 1, true).scale(-1, 1, 1).rotateX(Math.PI / 2).translate(0, 0.1265, -0.014), DARK);
  m.tube(0.0075, 0.012, -0.014, ALLOY, { x: 0.0245, y: 0.13, axis: 'x', n: 16 }); m.tube(0.006, 0.01, -0.014, ALLOY, { y: 0.15, axis: 'y', n: 16 });
}

/** Mains gantées et avant-bras, pour la vue à la première personne. */
function hands(m) {
  // Droite, sur la poignée
  m.blob(0.012, -0.034, 0.083, 0.03, 0.042, 0.024, GLOVE, -0.3); m.blob(0.027, -0.026, 0.066, 0.013, 0.034, 0.026, GLOVE, -0.3);
  [[-0.016, 0], [-0.037, 0.008], [-0.057, 0.017]].forEach(([y, z], i) => { m.path([[0.03, y, 0.066 + z], [0.027, y - 0.001, 0.03 + z], [0.004, y - 0.001, 0.0185 + z], [-0.02, y, 0.03 + z], [-0.0215, y + 0.001, 0.048 + z]], 0.0104 - i * 0.0006, GLOVE); m.blob(0.031, y, 0.042 + z, 0.0085, 0.009, 0.012, PAD); });
  m.path([[0.03, -0.006, 0.066], [0.03, 0.002, 0.03], [0.018, -0.004, 0.0], [0.004, -0.007, -0.011]], 0.0092, GLOVE);
  m.path([[0.004, -0.004, 0.1], [-0.022, 0.0, 0.082], [-0.026, -0.004, 0.052]], 0.0108, GLOVE);
  m.path([[0.014, -0.042, 0.095], [0.03, -0.075, 0.15], [0.05, -0.115, 0.215]], 0.029, GLOVE, 12, 14); m.path([[0.045, -0.105, 0.2], [0.09, -0.19, 0.35], [0.13, -0.27, 0.5]], 0.043, SLEEVE, 40, 24, 0.0024);
  // Gauche, sous le garde-main
  m.blob(-0.008, 0.018, -0.245, 0.036, 0.017, 0.045, GLOVE); m.blob(-0.026, 0.026, -0.225, 0.014, 0.02, 0.036, GLOVE);
  for (let i = 0; i < 4; i++) { const z = -0.214 - i * 0.0215; m.path([[-0.012, 0.014, z], [0.018, 0.017, z - 0.003], [0.037, 0.034, z - 0.006], [0.037, 0.056, z - 0.007], [0.031, 0.07, z - 0.006]], 0.0101 - (i === 3 ? 0.001 : 0), GLOVE); }
  m.path([[-0.03, 0.022, -0.2], [-0.0395, 0.045, -0.222], [-0.036, 0.068, -0.252], [-0.03, 0.079, -0.27]], 0.0108, GLOVE); m.blob(-0.0405, 0.05, -0.228, 0.0085, 0.013, 0.013, PAD);
  m.path([[-0.016, 0.01, -0.222], [-0.045, -0.02, -0.175], [-0.08, -0.06, -0.115]], 0.026, GLOVE, 12, 14); m.path([[-0.072, -0.05, -0.13], [-0.15, -0.14, 0.0], [-0.24, -0.25, 0.14]], 0.041, SLEEVE, 40, 24, 0.0024);
}

const HAND_SHADER = {
  vertexShader: `attribute float gloss; varying vec3 vN, vP, vO, vC; varying float vG;
    void main() { vN = normalMatrix * normal; vec4 p = modelViewMatrix * vec4(position, 1.); vP = p.xyz; vO = position; vC = color; vG = gloss; gl_Position = projectionMatrix * p; }`,
  // Éclairage propre à l'arme tenue : la lampe torche, trop proche, la brûlerait
  fragmentShader: `uniform float lit, flash; varying vec3 vN, vP, vO, vC; varying float vG;
    float h(vec3 p) { return fract(sin(dot(floor(p), vec3(12.99, 78.23, 37.72))) * 43758.55); }
    vec3 light(vec3 n, vec3 v, vec3 l, vec3 c, vec3 albedo) { l = normalize(l); float d = max(0., dot(n, l) * .85 + .15), s = pow(max(0., dot(n, normalize(l + v))), mix(9., 46., vG)); return c * (albedo * d + s * vG * mix(.12, .34, vG)); }
    void main() {
      vec3 n = normalize(vN) * (gl_FrontFacing ? 1. : -1.), v = normalize(-vP);
      n = normalize(n + (vec3(h(vO * 1400.), h(vO * 1400. + 7.), h(vO * 1400. + 13.)) - .5) * .09);
      vec3 a = vC * (.9 + .2 * h(vO * 900.));
      vec3 key = mix(vec3(.4, .52, .74) * .85, vec3(1.25, .86, .54) * 1.7, lit), rim = mix(vec3(.22, .32, .5), vec3(.55, .36, .22), lit);
      vec3 c = a * mix(vec3(.1, .13, .18), vec3(.34, .24, .17), lit) * (.7 + .5 * n.y);
      c += light(n, v, vec3(-.45, .9, .35), key, a) + light(n, v, vec3(.9, .35, -.55), rim, a) + light(n, v, vec3(.1, .5, -1.), vec3(3., 1.9, .9) * flash, a);
      gl_FragColor = vec4(c, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

export function buildRifle(inHand = false) {
  const m = parts(), g = new THREE.Group();
  gun(m);
  if (inHand) hands(m);
  const uniforms = { lit: { value: 0 }, flash: { value: 0 } };
  const mat = inHand ? new THREE.ShaderMaterial({ ...HAND_SHADER, uniforms, vertexColors: true, side: THREE.DoubleSide }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.25 });
  const mesh = new THREE.Mesh(mergeGeometries(m.list), mat);
  mesh.castShadow = mesh.receiveShadow = !inHand;
  g.add(mesh); g.userData.uniforms = uniforms;
  // Verres du viseur, reflet bleuté
  const glass = new THREE.MeshBasicMaterial({ color: 0x3a6a86, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false });
  for (const z of [0.018, -0.046]) { const l = new THREE.Mesh(new THREE.CircleGeometry(0.018, 24), glass); l.position.set(0, 0.1265, z); g.add(l); }
  return g;
}
