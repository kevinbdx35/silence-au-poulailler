// Calcul des matières pixel par pixel, sans Three.js : tourne dans des fils séparés (bake.worker.js).
export const hash = (x, y) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const mod = (a, n) => ((a % n) + n) % n;

export function noise(x, y, px, py = px) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const x0 = mod(xi, px), x1 = mod(xi + 1, px), y0 = mod(yi, py), y1 = mod(yi + 1, py);
  const a = hash(x0, y0), b = hash(x1, y0), c = hash(x0, y1), d = hash(x1, y1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

export function fbm(u, v, fx, fy = fx, oct = 4) {
  let s = 0, amp = 0.5, tot = 0;
  for (let i = 0; i < oct; i++) {
    s += amp * noise(u * fx, v * fy, fx, fy);
    tot += amp; amp *= 0.5; fx *= 2; fy *= 2;
  }
  return s / tot;
}

// Cellules de Worley répétables : [distance au centre, écart au bord, identifiant]
export function cells(u, v, n, m = n) {
  const x = u * n, y = v * m, xi = Math.floor(x), yi = Math.floor(y);
  let d1 = 9, d2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = mod(xi + i, n), cy = mod(yi + j, m);
    const dx = xi + i + 0.15 + hash(cx, cy + 91) * 0.7 - x;
    const dy = yi + j + 0.15 + hash(cx + 57, cy) * 0.7 - y;
    const d = Math.hypot(dx, dy);
    if (d < d1) { d2 = d1; d1 = d; id = hash(cx + 13, cy + 29); } else if (d < d2) d2 = d;
  }
  return [d1, d2 - d1, id];
}

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Calcule la couleur, et la normal map si strength > 0, à partir de fn(u, v) -> [r, g, b, hauteur]. */
function bake(size, strength, fn) {
  const color = new Uint8ClampedArray(size * size * 4), normal = strength ? new Uint8ClampedArray(size * size * 4) : null;
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const [r, g, b, z] = fn(x / size, y / size), k = y * size + x;
    h[k] = z;
    color[k * 4] = r; color[k * 4 + 1] = g; color[k * 4 + 2] = b; color[k * 4 + 3] = 255;
  }
  if (normal) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const at = (a, b) => h[mod(b, size) * size + mod(a, size)];
    const dx = (at(x - 1, y) - at(x + 1, y)) * strength;
    const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1), k = (y * size + x) * 4;
    normal[k] = (dx / l * 0.5 + 0.5) * 255;
    normal[k + 1] = (dy / l * 0.5 + 0.5) * 255;
    normal[k + 2] = (1 / l * 0.5 + 0.5) * 255;
    normal[k + 3] = 255;
  }
  return { color, normal };
}

const tint = (r, g, b, k, h) => [clamp(r * k, 0, 255), clamp(g * k, 0, 255), clamp(b * k, 0, 255), h];

function plankTexture(r, g, b, boards) {
  return bake(512, 3.2, (u, v) => {
    const bi = Math.floor(u * boards), f = u * boards - bi, t = hash(bi, 5), t2 = hash(bi, 17);
    // Fil du bois dévié autour des noeuds
    const ky = (v + t) % 1 - 0.5, kx = (f - 0.3 - t2 * 0.4) / boards * 6, knot = Math.exp(-(kx * kx * 26 + ky * ky * 420));
    const fibre = fbm(u + knot * 0.012 + t, v + t2, boards * 26, 5, 3), fine = noise(u * 200, v * 12, 200, 12);
    const split = smooth(0.7, 0.78, fbm(u + t2, v + t, boards * 14, 2, 2)); // fentes de séchage
    const gap = smooth(0, 0.035, f) * smooth(0, 0.035, 1 - f), wear = fbm(u + t, v, 3, 3, 4);
    const nv = Math.min(Math.abs(v - 0.08), Math.abs(v - 0.58)), nail = Math.min(Math.hypot((f - 0.18) / boards, nv), Math.hypot((f - 0.82) / boards, nv)) < 0.0055 ? 1 : 0;
    const k = (0.5 + fibre * 0.62 + fine * 0.14 + (t - 0.5) * 0.34) * (0.72 + wear * 0.5) * (0.16 + 0.84 * gap) * (1 - split * 0.55) * (1 - knot * 0.38) * (nail ? 0.3 : 1);
    const grey = smooth(0.45, 0.7, wear) * 0.35, m = (r + g + b) / 3;
    return tint(r + (m - r) * grey, g + (m - g) * grey, b + (m - b) * grey, k, gap * 0.8 + fibre * 0.3 - split * 0.4 - nail * 0.3);
  });
}

// Taille de chaque matière, connue avant le calcul pour réserver la texture
export const SIZE = { gravel: 384, stone: 512, plaster: 512, roof: 512, planks: 512, beam: 512, bark: 256, soil: 256, metal: 256, grime: 256, grass: 512, hay: 512 };

const fromPixels = (size, strength, px, channel, div) => bake(size, strength, (u, v) => { const k = (Math.round(v * size) * size + Math.round(u * size)) * 4; return [px[k], px[k + 1], px[k + 2], px[k + channel] / div]; });

export const RECIPES = {
  gravel: () => bake(384, 3, (u, v) => {
    // Trois calibres de galets ronds posés les uns sur les autres, sur un lit de sable
    let h = fbm(u, v, 60, 60, 2) * 0.16, tone = 0.4 + fbm(u, v, 90, 90, 2) * 0.35, id = 0.5;
    for (const [n, keep, size, up] of [[84, 0.9, 0.62, 0.12], [46, 0.72, 0.6, 0.28], [25, 0.3, 0.55, 0.5]]) {
      const w = 0.35 / n, [d, , i] = cells(u + (noise(u * n, v * n, n) - 0.5) * w, v + (noise(u * n + 9, v * n + 4, n) - 0.5) * w, n);
      if ((i * 7.13) % 1 > keep) continue;
      const r = size * (0.72 + i * 0.4), dome = 1 - (d / r) ** 2; if (dome <= 0) continue;
      const z = up + Math.sqrt(dome) * up * 0.9; if (z < h) continue;
      h = z; id = i; tone = (0.5 + i * 0.55) * (0.35 + 0.65 * Math.sqrt(dome)) * (0.88 + noise(u * 180, v * 180, 180) * 0.24);
    }
    const warm = (id * 3.7) % 1;
    return tint(128 + warm * 32, 124 + warm * 16, 118 - warm * 14, tone, h);
  }),
  stone: () => bake(512, 4, (u, v) => {
    const w = fbm(u, v, 6, 6, 3) * 0.05;
    const [, e, id] = cells(u + w, v + w, 7, 11);
    const s = smooth(0.03, 0.16, e), n = fbm(u, v, 26, 26, 4), m = smooth(0.55, 0.75, fbm(u, v, 4));
    if (s < 0.2) return tint(118, 111, 100, 0.55 + n * 0.5, 0.1 + n * 0.15);
    return tint(148 + id * 28 - m * 34, 138 + id * 14 - m * 8, 120 - m * 38, (0.55 + id * 0.3 + n * 0.45) * (0.7 + 0.3 * s), s * 0.7 + n * 0.35);
  }),
  plaster: () => bake(512, 1.6, (u, v) => {
    const n = fbm(u, v, 50, 50, 3), st = fbm(u, v, 9, 2, 4), sp = fbm(u, v, 4);
    const crack = 1 - (1 - smooth(0, 0.007, Math.abs(fbm(u, v, 4, 4, 5) - 0.5))) * smooth(0.5, 0.62, fbm(u + 0.3, v + 0.6, 3, 3, 2));
    return tint(206, 194, 170, (0.62 + st * 0.3 + sp * 0.22 + n * 0.12) * (0.75 + 0.25 * crack), n * 0.6 + crack * 0.3);
  }),
  roof: () => bake(512, 4, (u, v) => {
    const rows = 10, cols = 12, y = v * rows, r = Math.floor(y), fy = y - r;
    const x = u * cols + (r % 2) * 0.5, c = Math.floor(x), fx = x - c;
    const id = hash(mod(c, cols), r), curve = Math.sin(fx * Math.PI);
    const lip = smooth(0, 0.14, fy), n = fbm(u, v, 40, 40, 3), moss = smooth(0.58, 0.75, fbm(u, v, 5));
    return tint(150 - moss * 65, 78 + moss * 8, 58 - moss * 16, (0.45 + id * 0.45 + n * 0.3) * (0.35 + 0.65 * lip) * (0.55 + 0.45 * curve), curve * 0.7 + (1 - fy) * 0.5 * lip + n * 0.1);
  }),
  planks: () => plankTexture(150, 150, 150, 6),
  beam: () => plankTexture(104, 76, 52, 1),
  bark: () => bake(256, 4, (u, v) => {
    const r = Math.abs(fbm(u + fbm(u, v, 4) * 0.1, v, 18, 4, 4) - 0.5) * 2;
    const k = smooth(0, 0.35, r);
    return tint(96, 80, 62, 0.35 + k * 0.6 + fbm(u, v, 40, 40, 2) * 0.25, k);
  }),
  soil: () => bake(256, 3.5, (u, v) => {
    const n = fbm(u, v, 16, 16, 5), [d] = cells(u, v, 22);
    return tint(84, 62, 45, 0.4 + n * 0.8 + (1 - d) * 0.15, n + (1 - d) * 0.3);
  }),
  metal: () => bake(256, 1.2, (u, v) => {
    const n = fbm(u, v, 6, 6, 5), rust = smooth(0.55, 0.72, n);
    return tint(128 + rust * 30, 130 - rust * 40, 130 - rust * 74, 0.65 + fbm(u, v, 60, 60, 2) * 0.45, n * 0.4);
  }),
  // Salissures : grandes taches, coulures verticales, grain moyen
  grime: () => bake(256, 0, (u, v) => [fbm(u, v, 5, 5, 5) * 255, fbm(u, v, 30, 3, 3) * 255, fbm(u, v, 18, 18, 4) * 255, 0]),
  // Brins dessinés un à un par textures.js, puis convertis en relief
  grass: (px) => fromPixels(512, 2, px, 1, 160),
  hay: (px) => fromPixels(512, 2.5, px, 0, 255),
};
