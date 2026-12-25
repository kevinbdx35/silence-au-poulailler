// Coq et poules : modélisation, squelette articulé et comportements.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rand, range } from './textures.js';
import { Coat, loft, FLIGHT, HACKLE } from './plumage.js';

const col = new THREE.Color();
/** Teinte par sommet, avec dégradé facultatif selon la hauteur. */
function paint(geo, c, c2 = null) {
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, a = new Float32Array(p.count * 3), A = new THREE.Color(c), B = new THREE.Color(c2 ?? c);
  g.computeBoundingBox();
  const { min, max } = g.boundingBox;
  for (let i = 0; i < p.count; i++) { col.lerpColors(A, B, (p.getY(i) - min.y) / (max.y - min.y || 1)); a.set([col.r, col.g, col.b], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
const ball = (rx, ry, rz, x = 0, y = 0, z = 0, n = 16) => new THREE.SphereGeometry(1, n, Math.round(n * 0.7)).scale(rx, ry, rz).translate(x, y, z);

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export const ROOSTER = { body: 0x8a3316, belly: 0x1c1a1c, neck: 0xd98324, neckLow: 0xa8441a, wing: 0x7c2c14, wingTip: 0x173c40, tail: [0x0c2628, 0x12352f, 0x10161e, 0x1a3a30], skin: 0xc02418, leg: 0xc79a3c };
export const HENS = [
  { body: 0x9a5528, belly: 0xb87a48, neck: 0x8a4218, neckLow: 0x9a5528, wing: 0x84441c, wingTip: 0x5a2c14, tail: [0x4a2614, 0x6a3618], skin: 0xb83226, leg: 0xc79a3c },
  { body: 0xd8d2c4, belly: 0xeeeade, neck: 0xe6e0d2, neckLow: 0xd2cbbc, wing: 0xc4bdae, wingTip: 0xa49e92, tail: [0xbab4a6, 0xd2ccbe], skin: 0xc23a2c, leg: 0xd0a848 },
  { body: 0x3a3a3e, belly: 0x55555a, neck: 0x2a2a30, neckLow: 0x424248, wing: 0x323238, wingTip: 0x1c1c22, tail: [0x1c1c22, 0x2c2c32], skin: 0xb03024, leg: 0x8a8070 },
];

export class Chicken {
  constructor(scene, textures, palette, { rooster = false, area, x, z, scale = 1 }) {
    this.rooster = rooster;
    this.area = area; // { x0,x1,z0,z1, avoid: [] }
    this.home = { x, z };
    this.c = palette;
    this.mat = new THREE.MeshStandardMaterial({ map: textures.feathers, alphaTest: 0.4, vertexColors: true, roughness: 0.62, side: THREE.DoubleSide });
    this.plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48 });
    this.root = new THREE.Group();
    this.root.scale.setScalar(scale * (rooster ? 1.2 : 1));
    this.#build(rooster);
    scene.add(this.root);
    this.root.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    this.heading = rand() * 6.28;
    this.reset();
    this.onCrow = this.onCluck = this.onFlap = () => {};
  }

  reset() {
    this.root.position.set(this.home.x, 0.04, this.home.z);
    this.state = 'idle'; this.t = 0; this.wait = range(0.5, 3); this.walk = 0;
    this.target = null; this.asleep = 0; this.sleeping = this.dead = false; this.fall = 0; this.lookYaw = this.lookPitch = this.gaze = 0; this.flapAmt = 0; this.beakOpen = 0; this.untilCrow = range(5, 12);
  }

  #build(rooster) {
    const c = this.c, mix = (p, q, t) => new THREE.Color(p).lerp(new THREE.Color(q), THREE.MathUtils.clamp(t, 0, 1));
    const group = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
    const add = (g, geo, mat) => { g.add(new THREE.Mesh(geo, mat)); return g; };

    // Corps : poitrail plein, dos creusé, croupe relevée. Profils [z, y, haut, bas, largeur].
    this.body = group(this.root, 0, 0.24, 0);
    const F = rooster ? 0.9 : 1.06; // les poules sont plus rondes
    const B = loft([[0.172, 0.06, 0, 0, 0], [0.158, 0.06, 0.045, 0.05, 0.05], [0.122, 0.062, 0.072, 0.09 * F, 0.084 * F], [0.065, 0.058, 0.082, 0.122 * F, 0.106 * F], [-0.005, 0.055, 0.08, 0.132 * F, 0.114 * F], [-0.075, 0.062, 0.076, 0.124 * F, 0.106 * F], [-0.135, 0.086, 0.068, 0.1 * F, 0.082 * F], [-0.18, 0.112, 0.052, 0.062, 0.05], [-0.205, 0.128, 0, 0, 0]]);
    const bodyColor = (u, a) => mix(mix(c.belly, c.body, (Math.cos(a) + 0.75) * 0.9), c.neckLow, 0.55 - u * 2.2);
    const coat = new Coat().skin(B, bodyColor, 16, 18, 0.002)
      .cover(B, { rows: 23, around: (u) => Math.round(9 + 21 * Math.sin(Math.PI * Math.min(1, u * 0.86 + 0.1))), from: 0.02, to: 0.93, len: (u) => 0.036 + u * 0.024, width: (u) => 0.021 + u * 0.008, lift: 0.006, color: bodyColor });
    const X = (s) => V(s, 0, 0);
    if (rooster) {
      // Faucilles retombantes, puis lancettes de la selle sur les flancs
      for (let i = 0; i < 26; i++) {
        const s = i % 2 ? 1 : -1, k = (i >> 1) / 12, z = -0.16 - k * 0.012, j = Math.random() - 0.5, q = Math.random() - 0.5;
        coat.plume(V(s * 0.01, 0.135, z), V(s * (0.015 + k * 0.05 + q * 0.03), 0.48 - k * 0.2 + j * 0.05, -0.2 - k * 0.05 + q * 0.04), V(s * (0.03 + k * 0.085 + q * 0.05), 0.2 - k * 0.16 + j * 0.09, -0.5 + k * 0.16 + j * 0.06), 0.024 - k * 0.006, X(s), c.tail[i % c.tail.length], { n: 10 });
      }
      for (let i = 0; i < 12; i++) { const s = i % 2 ? 1 : -1, e = 0.35 + (i >> 1) * 0.16; coat.plume(V(s * 0.012, 0.12, -0.16), V(s * 0.024, 0.12 + Math.sin(e) * 0.1, -0.16 - Math.cos(e) * 0.1), V(s * 0.032, 0.12 + Math.sin(e) * 0.2, -0.16 - Math.cos(e) * 0.19), 0.04, X(s), c.tail[2]); }
      for (let i = 0; i < 64; i++) {
        const s = i % 2 ? 1 : -1, k = Math.random(), z = -0.045 - k * 0.115, y = 0.135 + k * 0.012, x = 0.02 + Math.random() * 0.045;
        coat.plume(V(s * x, y, z), V(s * (x + 0.055), y - 0.004, z - 0.035), V(s * (0.1 - k * 0.025 + Math.random() * 0.012), y - 0.085 - Math.random() * 0.05, z - 0.075), 0.015, V(s, 0.8, 0).normalize(), mix(c.neck, c.neckLow, Math.random() * 0.8), { kind: HACKLE, n: 4 });
      }
    } else {
      for (let i = 0; i < 14; i++) { const s = i % 2 ? 1 : -1, k = (i >> 1) / 6, e = 0.3 + k * 0.85, L = 0.135 + k * 0.02; coat.plume(V(s * 0.012, 0.115 + k * 0.012, -0.15), V(s * (0.034 - k * 0.012), 0.115 + Math.sin(e) * L * 0.55, -0.15 - Math.cos(e) * L * 0.6), V(s * (0.036 - k * 0.02), 0.115 + Math.sin(e) * L, -0.15 - Math.cos(e) * L * 0.95), 0.042, X(s), c.tail[i % c.tail.length]); }
    }
    add(this.body, coat.geometry(), this.mat);

    // Cou : le camail descend de la tête et recouvre les épaules. Profils [y, z, avant, arrière, largeur].
    this.neck = group(this.body, 0, 0.1, 0.125);
    const N = loft([[0.196, 0.018, 0.018, 0.018, 0.018], [0.172, 0.014, 0.03, 0.031, 0.028], [0.135, 0.006, 0.034, 0.036, 0.032], [0.09, -0.004, 0.042, 0.046, 0.041], [0.045, -0.016, 0.052, 0.062, 0.056], [0, -0.028, 0.062, 0.078, 0.074], [-0.045, -0.036, 0.062, 0.084, 0.082]], 'y');
    const neckColor = (u) => mix(c.neck, c.neckLow, u * 1.15 - 0.1);
    const nk = new Coat().skin(N, neckColor, 12, 16, 0.002);
    if (rooster) nk.cover(N, { rows: 11, around: (u) => Math.round(13 + u * 11), from: 0.08, to: 0.86, len: (u) => 0.05 + u * 0.05, width: 0.017, lift: 0.009, kind: HACKLE, color: neckColor, spread: 0.2 });
    else nk.cover(N, { rows: 19, around: (u) => Math.round(13 + u * 13), from: 0.06, to: 0.95, len: (u) => 0.022 + u * 0.026, width: (u) => 0.011 + u * 0.011, lift: 0.004, color: neckColor });
    add(this.neck, nk.geometry(), this.mat);

    // Tête : duvet court, puis peau nue, crête, barbillons, bec et yeux
    this.head = group(this.neck, 0, 0.185, 0.02);
    const H = loft([[0.036, 0, 0, 0, 0], [0.03, 0, 0.016, 0.016, 0.016], [0.012, 0.002, 0.026, 0.024, 0.0265], [-0.01, 0.001, 0.028, 0.03, 0.029], [-0.028, -0.006, 0.02, 0.03, 0.022], [-0.038, -0.012, 0, 0, 0]]);
    add(this.head, new Coat().skin(H, () => c.neck, 10, 14, 0.001).cover(H, { rows: 9, around: 15, from: 0.2, to: 0.9, len: 0.015, width: 0.009, lift: 0.0015, color: () => c.neck }).geometry(), this.mat);
    const k = rooster ? 1 : 0.58, skin = [], pale = new THREE.Color(c.skin).lerp(new THREE.Color(0xffa090), 0.2), deep = new THREE.Color(c.skin).multiplyScalar(0.6);
    // Crête simple dentelée, découpée d'une seule pièce
    const comb = new THREE.Shape(), teeth = 6, x0 = 0.036, x1 = -0.04;
    comb.moveTo(x0, 0);
    for (let i = 0; i < teeth; i++) {
      const p = i / teeth, q = (i + 1) / teeth, X0 = x0 + (x1 - x0) * p, X1 = x0 + (x1 - x0) * q, top = (0.018 + Math.sin((p + 0.12) * 2.9) * 0.036) * k, back = -0.006 * (p + 0.3);
      comb.quadraticCurveTo(X0 + 0.001, top * 0.75, (X0 + X1) / 2 + back, top); comb.quadraticCurveTo(X1 + back * 0.2 + 0.003, top * 0.8, X1, i === teeth - 1 ? 0.004 : 0.0125 * k + 0.004);
    }
    comb.lineTo(x1 + 0.008, -0.008); comb.lineTo(x0, -0.006); comb.closePath();
    const cg = new THREE.ExtrudeGeometry(comb, { depth: 0.0022, bevelEnabled: true, bevelThickness: 0.0022, bevelSize: 0.0018, bevelSegments: 3, curveSegments: 5 });
    cg.translate(0, 0, -0.0011).rotateY(-Math.PI / 2).translate(0, 0.025, 0.004); cg.deleteAttribute('uv');
    const flesh = (g, a = deep, b = pale) => { const o = paint(g, a, b); o.deleteAttribute('uv'); skin.push(o); return o; };
    flesh(cg);
    for (const s of [-1, 1]) {
      flesh(ball(0.0062, 0.0135, 0.0165, s * 0.0183, 0.004, 0.0165, 14)); // joue
      flesh(ball(0.0045, 0.0105, 0.0065, s * 0.0265, -0.013, -0.004, 12), rooster ? deep : 0xcfae9c, rooster ? pale : 0xe8d6c8); // oreillon
      const w = ball(0.0042, 0.0235 * (0.45 + k * 0.55), 0.0125, 0, 0, 0, 14), p = w.attributes.position;
      for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setZ(i, p.getZ(i) * (1 - y * 14)); p.setX(i, p.getX(i) + s * Math.max(0, -y) * 0.12); }
      w.computeVertexNormals(); flesh(w.translate(s * 0.0105, -0.03 * (0.6 + k * 0.4), 0.03));
    }
    flesh(ball(0.0125, 0.0105, 0.0115, 0, -0.003, 0.0285, 12));
    const beak = (len, r, bend, color, dark) => {
      const g = new THREE.ConeGeometry(r, len, 14, 6).rotateX(Math.PI / 2).translate(0, 0, len / 2), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const z = p.getZ(i) / len; p.setX(i, p.getX(i) * 0.82); p.setY(i, p.getY(i) * 1.05 - bend * z * z); }
      g.computeVertexNormals(); const o = paint(g, dark, color); o.deleteAttribute('uv'); return o;
    };
    const horn = new THREE.Color(c.leg).lerp(new THREE.Color(0x9a7a48), 0.5), hornDark = horn.clone().multiplyScalar(0.5);
    skin.push(beak(0.036, 0.0115, 0.0085, horn, hornDark).translate(0, 0.0005, 0.033));
    for (const s of [-1, 1]) flesh(ball(0.0012, 0.0011, 0.003, s * 0.0068, 0.004, 0.044, 6), 0x140c08, 0x140c08);
    add(this.head, mergeGeometries(skin), this.plain);
    const eyes = [];
    for (const s of [-1, 1]) for (const [r, x, color] of [[0.0068, 0.0215, 0x1a0d06], [0.0061, 0.0226, 0xb8621c], [0.0036, 0.0254, 0x040404]]) { const e = paint(ball(r * 0.8, r, r, s * x, 0.008, 0.02, 14), color); e.deleteAttribute('uv'); eyes.push(e); }
    add(this.head, mergeGeometries(eyes), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08 }));
    this.jaw = add(group(this.head, 0, -0.0055, 0.032), beak(0.026, 0.0088, 0.001, horn, hornDark), this.plain);
    this.lids = add(group(this.head, 0, 0.008, 0.02), mergeGeometries([-1, 1].map((s) => paint(ball(0.0066, 0.0084, 0.0084, s * 0.0232, 0, 0, 12), deep, pale))), this.plain);

    // Ailes repliées : couvertures en rangées, rémiges étagées dessous
    this.wings = [-1, 1].map((s) => {
      const g = group(this.body, s * (rooster ? 0.1 : 0.114), 0.105, 0.05), w = new Coat();
      const W = (u, a) => { // a de 0 à 2π : face externe puis interne d'une palette bombée
        const z = 0.04 - 0.155 * u, h = 0.056 * Math.sin(Math.PI * (0.06 + 0.8 * Math.min(1, u))) ** 0.6, tuck = -0.03 * u * u;
        return V(s * (0.004 + tuck + Math.max(-0.006, Math.sin(a) * 0.024 * Math.sin(Math.PI * (0.05 + 0.85 * u)) ** 0.5)), -0.034 - u * 0.012 + Math.cos(a) * h, z);
      };
      const S = s > 0 ? W : (u, a) => W(u, -a + Math.PI * 2);
      // Rémiges d'abord, de la plus basse à la plus haute
      for (let i = 0; i < 11; i++) {
        const t = i / 10, y = -0.082 + t * 0.066;
        w.plume(V(s * (0.012 + t * 0.006), y + 0.012, 0.0 - t * 0.022), V(s * (0.016 + t * 0.007), y + 0.002, -0.09), V(s * (-0.02 + t * 0.008), y + 0.012 - t * 0.012, -0.205 + (1 - t) * 0.028), 0.027, V(s, 0.12, 0).normalize(), mix(c.wingTip, c.wing, t * 0.75), { kind: FLIGHT, n: 5 });
      }
      w.skin(W, () => c.wing, 10, 14, 0.002);
      const arc = s > 0 ? [0.25, Math.PI - 0.25] : [Math.PI + 0.25, Math.PI * 2 - 0.25];
      w.cover(S, { rows: 9, around: 8, from: 0, to: 0.86, len: (u) => 0.03 + u * 0.026, width: (u) => 0.024 + u * 0.008, lift: 0.005, color: (u, a) => mix(c.wing, c.body, 0.35 + Math.cos(a) * 0.35), a0: arc[0], a1: arc[1] });
      return add(g, w.geometry(), this.mat);
    });

    // Pattes : cuisse emplumée, tarse écailleux, doigts articulés et griffes
    const scale = new THREE.Color(c.leg), shade = scale.clone().multiplyScalar(0.5);
    this.legs = [-1, 1].map((s) => {
      const leg = group(this.root, s * 0.05, 0.215, -0.005), g = [];
      const part = (geo, a = shade, b = scale) => { const o = paint(geo, a, b); o.deleteAttribute('uv'); g.push(o); };
      const shank = new THREE.CylinderGeometry(0.0098, 0.0078, 0.135, 10, 26), p = shank.attributes.position;
      for (let i = 0; i < p.count; i++) { const r = 1 + 0.1 * Math.abs(Math.sin(p.getY(i) * 230)); p.setX(i, p.getX(i) * r); p.setZ(i, p.getZ(i) * r * 1.12); }
      shank.computeVertexNormals(); part(shank.translate(0, -0.132, 0));
      part(ball(0.0125, 0.013, 0.0135, 0, -0.068, -0.002, 10)); part(ball(0.0125, 0.0085, 0.0135, 0, -0.2, 0.002, 10));
      for (const [a, l] of [[0, 0.07], [0.5, 0.056], [-0.5, 0.056], [Math.PI - s * 0.25, 0.03]]) {
        const bones = l > 0.04 ? 3 : 2;
        for (let i = 0; i < bones; i++) { const L = l / bones, r = 0.0068 - i * 0.0011; part(new THREE.CapsuleGeometry(r, L * 0.72, 3, 8).rotateX(Math.PI / 2 + 0.05).translate(0, -0.2045 - i * 0.0012, L * (i + 0.55)).rotateY(a)); }
        part(new THREE.ConeGeometry(0.0032, 0.017, 7).rotateX(Math.PI / 2 + 0.35).translate(0, -0.2085, l + 0.007).rotateY(a), 0x2c2418, 0x6a5a40);
      }
      if (rooster) part(new THREE.ConeGeometry(0.0048, 0.03, 8).rotateX(-1.9).translate(0, -0.158, -0.022), 0x7a6a48, 0xd0c09a);
      add(leg, mergeGeometries(g), this.plain);
      const T = loft([[0.045, 0.004, 0.03, 0.03, 0.02], [0.015, 0.004, 0.044, 0.048, 0.036], [-0.025, 0, 0.038, 0.042, 0.034], [-0.058, -0.002, 0.024, 0.026, 0.022], [-0.082, -0.002, 0.012, 0.013, 0.0125]], 'y'), tc = (u) => mix(mix(c.belly, c.body, 0.4), c.belly, u);
      return add(leg, new Coat().skin(T, tc, 8, 12, 0.001).cover(T, { rows: 8, around: 11, from: 0.02, to: 0.9, len: 0.03, width: 0.02, lift: 0.004, color: tc }).geometry(), this.mat);
    });
  }

  get position() { return this.root.position; }

  crow() { if (!this.sleeping && this.state !== 'crow') { this.state = 'crow'; this.t = 0; this.untilCrow = range(14, 26); this.onCrow(this); } }
  flap() { if (!this.sleeping) { this.state = 'flap'; this.t = 0; this.onFlap(this); } }
  /** Réaction à un bruit ou à une alarme. */
  startle(from) {
    if (this.sleeping) return;
    this.state = 'flee'; this.t = 0; this.onFlap(this); this.onCluck(this, true);
    const a = Math.atan2(this.position.x - from.x, this.position.z - from.z) + range(-0.6, 0.6);
    this.target = this.#clampToArea(this.position.x + Math.sin(a) * 2.4, this.position.z + Math.cos(a) * 2.4);
  }
  walkTo(x, z) { this.state = 'walk'; this.scripted = true; this.t = 0; this.target = { x, z }; }
  sleep() { this.sleeping = true; this.state = 'sleep'; this.t = 0; this.scripted = false; }

  /** Touché : il bascule sur le flanc et ne bouge plus. */
  die(instant = false) { this.sleep(); this.dead = true; if (instant) this.asleep = this.fall = 1; }

  #clampToArea(x, z) {
    const a = this.area;
    x = THREE.MathUtils.clamp(x, a.x0, a.x1); z = THREE.MathUtils.clamp(z, a.z0, a.z1);
    for (const o of a.avoid) {
      if (x <= o.x0 || x >= o.x1 || z <= o.z0 || z >= o.z1) continue;
      // Sortie par le bord le plus proche, parmi ceux qui restent dans la zone autorisée
      const exits = [[x - o.x0, o.x0, z], [o.x1 - x, o.x1, z], [z - o.z0, x, o.z0], [o.z1 - z, x, o.z1]]
        .filter(([, ex, ez]) => ex >= a.x0 && ex <= a.x1 && ez >= a.z0 && ez <= a.z1).sort((m, n) => m[0] - n[0]);
      if (exits.length) [, x, z] = exits[0];
    }
    return { x, z };
  }

  update(dt, player, others) {
    const pos = this.position, dx = player.x - pos.x, dz = player.z - pos.z, dist = Math.hypot(dx, dz);
    this.root.visible = dist < 32;
    this.t += dt;
    this.untilCrow -= dt;
    let speed = 0, neckLift = 0, neckFwd = 0, peck = 0, flap = 0, beak = 0;
    switch (this.state) {
      case 'idle':
        if (this.t > this.wait) {
          this.t = 0;
          const r = rand();
          if (this.rooster && this.untilCrow <= 0) this.crow();
          else if (r < 0.45) { this.state = 'walk'; this.target = this.#clampToArea(pos.x + range(-2, 2), pos.z + range(-2, 2)); } else if (r < 0.68) this.state = 'peck';
          else if (r < 0.86) this.flap();
          else { this.wait = range(1, 3.5); if (dist < 14) this.onCluck(this, false); }
        }
        break;
      case 'walk': case 'flee': {
        const run = this.state === 'flee', tx = this.target.x - pos.x, tz = this.target.z - pos.z, d = Math.hypot(tx, tz);
        if (d < 0.08 || this.t > (this.scripted ? 9 : 5)) { this.state = 'idle'; this.t = 0; this.wait = range(0.6, 3); this.arrived = this.scripted; break; }
        speed = run ? 1.7 : 0.48;
        const want = Math.atan2(tx, tz), diff = Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading));
        this.heading += THREE.MathUtils.clamp(diff, -dt * 6, dt * 6);
        const go = Math.min(d, speed * Math.max(0.15, Math.cos(diff)) * dt);
        pos.x += Math.sin(this.heading) * go; pos.z += Math.cos(this.heading) * go;
        const q = this.scripted ? pos : this.#clampToArea(pos.x, pos.z); pos.x = q.x; pos.z = q.z;
        this.walk += go * 26;
        if (run) { flap = 0.8; beak = 0.3; }
        break;
      }
      case 'peck':
        peck = Math.max(0, Math.sin(this.t * 5.5)) ** 0.6;
        if (this.t > 3.2) { this.state = 'idle'; this.t = 0; this.wait = range(0.4, 2); }
        break;
      case 'flap':
        flap = Math.sin(Math.min(1, this.t / 1.1) * Math.PI); neckLift = flap * 0.5;
        if (this.t > 1.1) { this.state = 'idle'; this.t = 0; }
        break;
      case 'crow': {
        // Battement d'ailes d'élan, cou dressé, puis quatre syllabes calées sur le son
        const s = this.t - 0.35;
        flap = this.t < 0.45 ? Math.sin((this.t / 0.45) * Math.PI) : 0;
        neckLift = THREE.MathUtils.smoothstep(this.t, 0.1, 0.45) * (1 - THREE.MathUtils.smoothstep(this.t, 2, 2.5));
        for (const [a, d] of [[0, 0.17], [0.24, 0.13], [0.42, 0.24], [0.72, 0.95]]) if (s > a && s < a + d) beak = Math.sin(((s - a) / d) * Math.PI) ** 0.4;
        neckFwd = beak * 0.35;
        if (this.t > 2.6) { this.state = 'idle'; this.t = 0; this.wait = range(1, 3); }
        break;
      }
      default: break;
    }
    // Les volatiles s'écartent les uns des autres
    if (!this.sleeping && !this.scripted) for (const o of others) if (o !== this) {
      const ox = pos.x - o.position.x, oz = pos.z - o.position.z, d = Math.hypot(ox, oz);
      if (d < 0.42 && d > 1e-3) { pos.x += (ox / d) * dt * 0.6; pos.z += (oz / d) * dt * 0.6; }
    }
    if (!this.sleeping && !this.scripted) { const q = this.#clampToArea(pos.x, pos.z); pos.x = q.x; pos.z = q.z; }
    // Regard : suit le joueur proche, sinon balayage saccadé typique
    this.gaze -= dt;
    if (dist < 4.5 && !this.sleeping && this.state !== 'crow') {
      const a = Math.atan2(dx, dz) - this.heading;
      this.wantYaw = THREE.MathUtils.clamp(Math.atan2(Math.sin(a), Math.cos(a)), -1.35, 1.35);
    } else if (this.gaze <= 0) { this.gaze = range(0.5, 1.8); this.wantYaw = range(-0.9, 0.9); }
    const snap = Math.min(1, dt * 13);
    this.lookYaw += ((this.sleeping ? 0.5 : this.wantYaw ?? 0) - this.lookYaw) * (this.sleeping ? Math.min(1, dt * 1.5) : snap);

    this.asleep += ((this.sleeping ? 1 : 0) - this.asleep) * Math.min(1, dt * 1.4);
    const z = this.asleep, breathe = Math.sin(performance.now() * 0.0022 + this.home.x) * (this.dead ? 0 : 0.5 + z * 0.9);
    this.flapAmt += (flap - this.flapAmt) * Math.min(1, dt * 14);
    this.beakOpen += (beak - this.beakOpen) * Math.min(1, dt * 26);
    this.peckAmt = (this.peckAmt ?? 0) + (peck - (this.peckAmt ?? 0)) * Math.min(1, dt * 18);
    this.lift = (this.lift ?? 0) + (neckLift - (this.lift ?? 0)) * Math.min(1, dt * 10);
    const stepping = speed > 0 ? Math.sin(this.walk) : 0, P = this.peckAmt, L = this.lift;
    if (this.dead) this.fall = Math.min(1, this.fall + dt * 2.6);
    this.root.rotation.set(0, this.heading, this.fall ** 2 * 1.45); this.root.position.y = 0.04 + this.fall ** 2 * 0.08;
    this.body.position.y = 0.24 - z * 0.13 + Math.abs(stepping) * 0.008 + this.flapAmt * 0.02;
    this.body.rotation.set(P * 0.5 - L * 0.42 + z * 0.08, 0, stepping * 0.045);
    this.body.scale.set(1 + breathe * 0.012, 1 + breathe * 0.014, 1);
    // Tête stabilisée pendant la marche : avancée puis pause
    this.neck.rotation.x = 0.22 + P * 1.25 - L * 0.12 + neckFwd - z * 0.75 + (speed > 0 ? Math.sin(this.walk * 2) * 0.16 : 0);
    this.neck.scale.set(1, 1 + L * 0.35 - z * 0.42, 1);
    this.head.scale.set(1, 1 / this.neck.scale.y, 1);
    this.head.rotation.set(-0.22 + P * 0.35 - L * 0.55 + z * 1.05, this.lookYaw * (1 - P), 0);
    this.jaw.rotation.x = this.beakOpen * 0.75;
    const blink = z > 0.5 ? 1 : Math.sin(performance.now() * 0.0011 + this.home.z * 5) > 0.985 ? 1 : 0;
    this.lids.visible = blink > 0;
    const beatW = Math.sin(performance.now() * 0.034);
    this.wings.forEach((w, i) => { const s = i ? 1 : -1; w.rotation.set(0, s * this.flapAmt * -0.35, s * this.flapAmt * (1.35 + beatW * 0.75)); w.scale.setScalar(1 + this.flapAmt * 0.35); });
    this.legs.forEach((l, i) => { l.rotation.x = speed > 0 ? Math.sin(this.walk + i * Math.PI) * 0.62 : 0; l.position.y = 0.215 - z * 0.12; l.scale.y = 1 - z * 0.55; });
  }
}

/** Symboles flottants (notes de musique, Z du sommeil). */
export class Floaters {
  constructor(scene, textures) { this.scene = scene; this.T = textures.symbols; this.list = []; }
  emit(ch, pos, color = 0xf2ead8, size = 0.13) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.T[ch], color, transparent: true, depthWrite: false }));
    s.position.copy(pos); s.userData = { t: 0, x: pos.x, k: rand() * 6, size }; this.scene.add(s); this.list.push(s);
  }
  clear() { for (const s of this.list) { this.scene.remove(s); s.material.dispose(); } this.list = []; }
  update(dt) {
    this.list = this.list.filter((s) => {
      const u = s.userData; u.t += dt;
      s.position.y += dt * 0.26; s.position.x = u.x + Math.sin(u.t * 2.2 + u.k) * 0.09;
      s.scale.setScalar(u.size * (0.7 + u.t * 0.25)); s.material.opacity = Math.sin(Math.min(1, u.t / 2.4) * Math.PI);
      if (u.t < 2.4) return true;
      this.scene.remove(s); s.material.dispose(); return false;
    });
  }
}

export function createFlock(scene, textures) {
  const inside = { x0: 9.6, x1: 16.4, z0: -26, z1: -21.7, avoid: [{ x0: 9.4, x1: 13.7, z0: -27, z1: -25.95 }, { x0: 13.8, x1: 17, z0: -26.5, z1: -24.9 }, { x0: 13.9, x1: 16.8, z0: -22.4, z1: -21 }, { x0: 11.2, x1: 12.8, z0: -24.95, z1: -24.25 }] };
  const yard = { x0: 6.6, x1: 19.4, z0: -20.4, z1: -15.6, avoid: [{ x0: 8.7, x1: 10.3, z0: -18, z1: -17.2 }] };
  const rooster = new Chicken(scene, textures, ROOSTER, { rooster: true, area: { ...inside, x0: 10.2, x1: 14.6 }, x: 12.6, z: -23.4 });
  const spots = [[0, 10.4, -24.4, inside, 1], [1, 15.4, -23.4, inside, 1.02], [2, 14.4, -22.9, inside, 0.95], [0, 11, -22.4, inside, 0.93], [1, 9.6, -18.8, yard, 1], [2, 16.8, -17.6, yard, 1.03]];
  const hens = spots.map(([c, x, z, area, scale]) => new Chicken(scene, textures, HENS[c], { area, x, z, scale }));
  return { rooster, hens, all: [rooster, ...hens] };
}
