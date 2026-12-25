// Plumage : atlas de plumes détourées et pose de rangées qui se chevauchent sur une surface.
import * as THREE from 'three';

export const CONTOUR = 0, FLIGHT = 1, HACKLE = 2, SOLID = 3; // colonnes de l'atlas
const COLS = 4, col = new THREE.Color();

/** Quatre colonnes : plume de couverture, rémige, camail effilé, zone pleine pour les surfaces sans plume. */
export function featherAtlas() {
  const W = 512, H = 256, cw = W / COLS, data = new Uint8Array(W * H * 4);
  const noise = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const kind = Math.floor(x / cw), u = ((x % cw) + 0.5) / cw * 2 - 1, v = (y + 0.5) / H, a = Math.abs(u); // v : 0 à la racine, 1 à la pointe
    let half = 1, k = 0.82, alpha = 1;
    if (kind === CONTOUR) half = 0.86 * Math.min(1, 0.45 + v * 1.6) * Math.sqrt(Math.max(0, 1 - Math.max(0, (v - 0.55) / 0.41) ** 2));
    if (kind === FLIGHT) half = 0.8 * Math.min(1, 0.3 + v * 3) * Math.sqrt(Math.max(0, 1 - Math.max(0, (v - 0.8) / 0.17) ** 2)) * (u < 0 ? 0.8 : 1);
    if (kind === HACKLE) half = 0.72 * Math.min(1, 0.4 + v * 2) * Math.max(0, 1 - Math.max(0, (v - 0.35) / 0.62) ** 1.6);
    if (kind !== SOLID) {
      // Barbes obliques, plus écartées au bord, et rachis clair
      const barb = v * 62 - a * (kind === FLIGHT ? 9 : 15), n = noise(Math.floor(barb), Math.sign(u) + kind * 7), f = barb - Math.floor(barb);
      const ragged = half * (1 - 0.42 * n * (0.35 + 0.65 * v) * (kind === FLIGHT ? 0.12 : 1));
      alpha = a < ragged ? 1 : 0;
      if (n > 0.93 && a > half * 0.55) alpha = 0; // fentes entre les barbes
      k = 0.76 + 0.11 * v + 0.12 * Math.sin(f * Math.PI) - 0.07 * n;
      k *= 1 - 0.1 * (a / Math.max(0.05, half)) ** 4;
      if (kind === FLIGHT) k *= 1 - 0.38 * Math.max(0, u / Math.max(0.05, half)) ** 5; // liseré d'ombre entre les rémiges
      if (a < 0.035) k = Math.min(1, k + 0.13);
      if (kind === HACKLE) k *= 0.82 + 0.25 * Math.min(1, a / 0.3);
    }
    const i = (y * W + x) * 4, g = Math.round(255 * Math.max(0, Math.min(1, k)));
    data[i] = data[i + 1] = data[i + 2] = g; data[i + 3] = alpha * 255;
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
export const atlasU = (kind, k) => (kind + 0.04 + k * 0.92) / COLS;

/** Accumule des triangles position, normale, uv, couleur. */
export class Coat {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; }

  /** Ajoute un triangle [position, normale, uv, couleur] x 3, tourné du côté de sa normale. */
  #tri(a, b, c) {
    const g = new THREE.Vector3().subVectors(b.q, a.q).cross(new THREE.Vector3().subVectors(c.q, a.q));
    for (const w of g.dot(a.N) < 0 ? [a, c, b] : [a, b, c]) { this.p.push(w.q.x, w.q.y, w.q.z); this.n.push(w.N.x, w.N.y, w.N.z); this.uv.push(w.u, w.v); this.c.push(w.c.r, w.c.g, w.c.b); }
  }
  /** Repère local d'une surface : point, sens de la plume, normale vers l'extérieur. */
  static frame(S, u, a) {
    const e = 0.012, U = Math.min(0.985, Math.max(0.015, u)), T = S(U + e, a).sub(S(U - e, a)).normalize();
    const N = S(U, a + 0.03).sub(S(U, a - 0.03)).cross(T).normalize(), out = S(U, a).sub(S(U, a + Math.PI));
    return { P: S(Math.min(1, u), a), T, N: N.dot(out) < 0 ? N.negate() : N };
  }

  #quad(rows, kind, base, tip) {
    for (let i = 0; i < rows.length - 1; i++) {
      const [A, B] = [rows[i], rows[i + 1]];
      const at = (r, k) => ({ q: k ? r.right : r.left, N: r.n, u: atlasU(kind, k), v: 0.02 + r.t * 0.96, c: col.clone().lerpColors(base, tip, r.t) });
      this.#tri(at(A, 0), at(A, 1), at(B, 0)); this.#tri(at(A, 1), at(B, 1), at(B, 0));
    }
  }
  static shade(c, spread) { const o = new THREE.Color(c); return o.multiplyScalar(1 + (Math.random() * 2 - 1) * spread); }

  /**
   * Couvre une surface S(u, a) de rangées de plumes orientées vers les u croissants, de l'arrière vers l'avant.
   * color(u, a) donne la teinte de chaque plume.
   */
  cover(S, { rows, around, from = 0, to = 1, len, width, lift = 0.004, kind = CONTOUR, color, spread = 0.13, a0 = 0, a1 = Math.PI * 2, jitter = 0.35 }) {
    const at = (u, a) => Coat.frame(S, u, a);
    for (let r = 0; r < rows; r++) {
      const u0 = from + ((to - from) * r) / Math.max(1, rows - 1), n = typeof around === 'function' ? around(u0) : around;
      for (let i = 0; i < n; i++) {
        const a = a0 + ((a1 - a0) * (i + (r % 2) * 0.5 + (Math.random() - 0.5) * jitter)) / n, u = Math.max(0, u0 + (Math.random() - 0.5) * jitter * ((to - from) / rows));
        const L = (typeof len === 'function' ? len(u) : len) * (0.8 + Math.random() * 0.4), W = (typeof width === 'function' ? width(u) : width) * (0.85 + Math.random() * 0.3) / 2;
        const o = at(u, a), side = new THREE.Vector3().crossVectors(o.N, o.T).normalize(), c = Coat.shade(color(u, a), spread), dark = c.clone().multiplyScalar(0.74);
        const twist = (Math.random() - 0.5) * 0.55, strip = [];
        let p = o.P.clone(), f = o;
        for (let k = 0; k <= 2; k++) {
          const t = k / 2;
          if (k) {
            // Avance le long de la surface pour que la plume épouse le corps
            const d = f.T.clone().addScaledVector(side, twist).normalize();
            p = p.clone().addScaledVector(d, L / 2);
            const du = L / 2 / Math.max(0.02, S(Math.min(1, u + 0.02), a).distanceTo(S(Math.max(0, u - 0.02), a)) / 0.04), nu = u + du * k;
            if (nu < 1) { f = at(nu, a); p.lerp(f.P, 0.75); }
          }
          const q = p.clone().addScaledVector(f.N, 0.0015 + lift * t * (0.7 + Math.random() * 0.6));
          strip.push({ left: q.clone().addScaledVector(side, -W), right: q.clone().addScaledVector(side, W), n: f.N, t });
        }
        this.#quad(strip, kind, dark, c);
      }
    }
    return this;
  }

  /** Grande plume isolée le long d'une courbe ; face est la direction vers laquelle elle présente son plat. */
  plume(p0, p1, p2, width, face, color, { kind = FLIGHT, n = 5, tip = null, spread = 0.1 } = {}) {
    const curve = new THREE.QuadraticBezierCurve3(p0, p1, p2), strip = [], c = Coat.shade(color, spread), end = tip === null ? c.clone().multiplyScalar(1.1) : new THREE.Color(tip);
    for (let i = 0; i <= n; i++) {
      const t = i / n, q = curve.getPoint(t), T = curve.getTangent(t), side = new THREE.Vector3().crossVectors(face, T).normalize().multiplyScalar(width / 2);
      const N = new THREE.Vector3().crossVectors(T, side).normalize().add(new THREE.Vector3(0, 0.35, 0)).normalize();
      strip.push({ left: q.clone().sub(side), right: q.clone().add(side), n: N, t });
    }
    this.#quad(strip, kind, c, end);
    return this;
  }

  /** Surface pleine sous les plumes, pour ne jamais voir au travers. */
  skin(S, color, nu = 14, na = 18, shrink = 0) {
    const at = (i, j) => {
      const u = i / nu, a = (j / na) * Math.PI * 2, { P, N } = Coat.frame(S, u, a);
      return { q: P.addScaledVector(N, -shrink), N, u: atlasU(SOLID, 0.5), v: 0.5, c: new THREE.Color(color(u, a)).multiplyScalar(0.6) };
    };
    for (let i = 0; i < nu; i++) for (let j = 0; j < na; j++) { const A = at(i, j), B = at(i, j + 1), D = at(i + 1, j), E = at(i + 1, j + 1); this.#tri(A, B, D); this.#tri(B, E, D); }
    return this;
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    for (const [k, a, s] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.uv, 2], ['color', this.c, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
    return g;
  }
}

/** Surface de révolution déformée, interpolée entre des profils [z, y, haut, bas, largeur]. */
export function loft(profiles, axis = 'z') {
  const curves = profiles[0].map((_, k) => new THREE.CatmullRomCurve3(profiles.map((p, i) => new THREE.Vector3(i, p[k], 0)), false, 'catmullrom', 0.5));
  const val = (k, u) => { const x = THREE.MathUtils.clamp(u, 0, 1) * (profiles.length - 1), i = Math.min(profiles.length - 2, Math.floor(x)); return curves[k].getPoint((i + (x - i)) / (profiles.length - 1)).y; };
  // Table précalculée : la surface est évaluée des milliers de fois
  const N = 160, table = curves.map((_, k) => Float32Array.from({ length: N + 1 }, (_, i) => val(k, i / N)));
  const get = (k, u) => { const x = THREE.MathUtils.clamp(u, 0, 1) * N, i = Math.min(N - 1, Math.floor(x)); return table[k][i] + (table[k][i + 1] - table[k][i]) * (x - i); };
  return (u, a) => {
    const c = Math.cos(a), s = Math.sin(a), w = Math.max(0.0005, get(4, u)), up = Math.max(0.0005, get(2, u)), dn = Math.max(0.0005, get(3, u));
    if (axis === 'z') return new THREE.Vector3(s * w, get(1, u) + c * (c > 0 ? up : dn), get(0, u));
    return new THREE.Vector3(s * w, get(0, u), get(1, u) + c * (c > 0 ? up : dn));
  };
}
