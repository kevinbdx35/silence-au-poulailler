// Textures procédurales : chaque matière est calculée pixel par pixel (couleur + relief).
import * as THREE from 'three';
import { featherAtlas } from './plumage.js';
import { sprigTexture, bladeTexture } from './flora.js';

let seed = 7;
export function rand() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
export const range = (a, b) => a + rand() * (b - a);
export const resetSeed = (s) => { seed = s; };

const hash = (x, y) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const mod = (a, n) => ((a % n) + n) % n;

function noise(x, y, px, py = px) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const x0 = mod(xi, px), x1 = mod(xi + 1, px), y0 = mod(yi, py), y1 = mod(yi + 1, py);
  const a = hash(x0, y0), b = hash(x1, y0), c = hash(x0, y1), d = hash(x1, y1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

function fbm(u, v, fx, fy = fx, oct = 4) {
  let s = 0, amp = 0.5, tot = 0;
  for (let i = 0; i < oct; i++) {
    s += amp * noise(u * fx, v * fy, fx, fy);
    tot += amp; amp *= 0.5; fx *= 2; fy *= 2;
  }
  return s / tot;
}

// Cellules de Worley répétables : [distance au centre, écart au bord, identifiant]
function cells(u, v, n, m = n) {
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

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

let anisotropy = 4;

function finish(canvas, srgb) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = anisotropy;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Calcule une texture couleur et sa normal map à partir de fn(u, v) -> [r, g, b, hauteur]. */
function bake(size, strength, fn) {
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = size; return c; };
  const c1 = mk(), c2 = mk();
  const g1 = c1.getContext('2d'), g2 = c2.getContext('2d');
  const i1 = g1.createImageData(size, size), i2 = g2.createImageData(size, size);
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const [r, g, b, z] = fn(x / size, y / size);
    const k = y * size + x;
    h[k] = z;
    i1.data[k * 4] = r; i1.data[k * 4 + 1] = g; i1.data[k * 4 + 2] = b; i1.data[k * 4 + 3] = 255;
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const at = (a, b) => h[mod(b, size) * size + mod(a, size)];
    const dx = (at(x - 1, y) - at(x + 1, y)) * strength;
    const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1), k = (y * size + x) * 4;
    i2.data[k] = (dx / l * 0.5 + 0.5) * 255;
    i2.data[k + 1] = (dy / l * 0.5 + 0.5) * 255;
    i2.data[k + 2] = (1 / l * 0.5 + 0.5) * 255;
    i2.data[k + 3] = 255;
  }
  g1.putImageData(i1, 0, 0);
  g2.putImageData(i2, 0, 0);
  return { map: finish(c1, true), normalMap: finish(c2, false) };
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

function canvas2d(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  return c;
}

/** Étapes de création, exécutées une à une pour laisser respirer l'écran de chargement. */
export function textureSteps(T, maxAnisotropy) {
  anisotropy = Math.min(8, maxAnisotropy);
  return [
    () => {
      // Gazon : milliers de brins couchés dans tous les sens, sur un fond de terre et de mousse
      const size = 512, c = canvas2d(size, (g) => {
        g.fillStyle = '#20240f'; g.fillRect(0, 0, size, size); g.lineCap = 'round';
        const N = 15000;
        for (let i = 0; i < N; i++) {
          const x = rand() * size, y = rand() * size, a = rand() * 6.283, l = range(7, 22), big = fbm(x / size, y / size, 5, 5, 3), dry = smooth(0.52, 0.7, fbm(x / size + 0.4, y / size + 0.2, 7, 7, 3)) * (rand() < 0.6 ? 1 : 0.2);
          const k = (0.35 + (i / N) * 0.6) * (0.55 + big * 0.9) * range(0.8, 1.2);
          g.strokeStyle = `rgb(${(84 + dry * 62) * k},${(98 + dry * 28) * k},${(48 + dry * 14) * k})`; g.lineWidth = range(0.8, 1.9);
          for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
            if (x + ox < -30 || x + ox > size + 30 || y + oy < -30 || y + oy > size + 30) continue;
            g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); g.stroke();
          }
        }
      });
      const px = c.getContext('2d').getImageData(0, 0, size, size).data;
      T.grass = bake(size, 2, (u, v) => { const k = (Math.round(v * size) * size + Math.round(u * size)) * 4; return [px[k], px[k + 1], px[k + 2], px[k + 1] / 160]; });
    },
    () => { T.gravel = bake(384, 3, (u, v) => {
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
    }); },
    () => { T.stone = bake(512, 4, (u, v) => {
      const w = fbm(u, v, 6, 6, 3) * 0.05;
      const [, e, id] = cells(u + w, v + w, 7, 11);
      const s = smooth(0.03, 0.16, e), n = fbm(u, v, 26, 26, 4), m = smooth(0.55, 0.75, fbm(u, v, 4));
      if (s < 0.2) return tint(118, 111, 100, 0.55 + n * 0.5, 0.1 + n * 0.15);
      return tint(148 + id * 28 - m * 34, 138 + id * 14 - m * 8, 120 - m * 38, (0.55 + id * 0.3 + n * 0.45) * (0.7 + 0.3 * s), s * 0.7 + n * 0.35);
    }); },
    () => { T.plaster = bake(512, 1.6, (u, v) => {
      const n = fbm(u, v, 50, 50, 3), st = fbm(u, v, 9, 2, 4), sp = fbm(u, v, 4);
      const crack = 1 - (1 - smooth(0, 0.007, Math.abs(fbm(u, v, 4, 4, 5) - 0.5))) * smooth(0.5, 0.62, fbm(u + 0.3, v + 0.6, 3, 3, 2));
      return tint(206, 194, 170, (0.62 + st * 0.3 + sp * 0.22 + n * 0.12) * (0.75 + 0.25 * crack), n * 0.6 + crack * 0.3);
    }); },
    () => { T.roof = bake(512, 4, (u, v) => {
      const rows = 10, cols = 12, y = v * rows, r = Math.floor(y), fy = y - r;
      const x = u * cols + (r % 2) * 0.5, c = Math.floor(x), fx = x - c;
      const id = hash(mod(c, cols), r), curve = Math.sin(fx * Math.PI);
      const lip = smooth(0, 0.14, fy), n = fbm(u, v, 40, 40, 3), moss = smooth(0.58, 0.75, fbm(u, v, 5));
      return tint(150 - moss * 65, 78 + moss * 8, 58 - moss * 16, (0.45 + id * 0.45 + n * 0.3) * (0.35 + 0.65 * lip) * (0.55 + 0.45 * curve), curve * 0.7 + (1 - fy) * 0.5 * lip + n * 0.1);
    }); },
    () => { T.planks = plankTexture(150, 150, 150, 6); }, // bois neutre, teinté par chaque matériau
    () => { T.beam = plankTexture(104, 76, 52, 1); },
    () => { T.bark = bake(256, 4, (u, v) => {
      const r = Math.abs(fbm(u + fbm(u, v, 4) * 0.1, v, 18, 4, 4) - 0.5) * 2;
      const k = smooth(0, 0.35, r);
      return tint(96, 80, 62, 0.35 + k * 0.6 + fbm(u, v, 40, 40, 2) * 0.25, k);
    }); },
    () => { T.soil = bake(256, 3.5, (u, v) => {
      const n = fbm(u, v, 16, 16, 5), [d] = cells(u, v, 22);
      return tint(84, 62, 45, 0.4 + n * 0.8 + (1 - d) * 0.15, n + (1 - d) * 0.3);
    }); },
    () => {
      // Brins de paille dessinés un à un, puis convertis en relief
      const size = 512, c = canvas2d(size, (g) => {
        g.fillStyle = '#4a3618'; g.fillRect(0, 0, size, size);
        g.lineCap = 'round';
        for (let i = 0; i < 4200; i++) {
          const x = rand() * size, y = rand() * size, a = rand() * 6.283, l = range(18, 62), k = 0.35 + (i / 4200) * 0.65;
          const bend = range(-7, 7), dx = Math.cos(a) * l, dy = Math.sin(a) * l;
          g.strokeStyle = `rgb(${(206 + rand() * 34) * k},${(170 + rand() * 26) * k},${(98 + rand() * 34) * k})`;
          g.lineWidth = range(1.1, 2.6);
          for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
            if (x + ox < -70 || x + ox > size + 70 || y + oy < -70 || y + oy > size + 70) continue;
            g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + dx / 2 - dy * bend * 0.02, y + oy + dy / 2 + dx * bend * 0.02, x + ox + dx, y + oy + dy); g.stroke();
          }
        }
      });
      const px = c.getContext('2d').getImageData(0, 0, size, size).data;
      T.hay = bake(size, 2.5, (u, v) => { const k = (Math.round(v * size) * size + Math.round(u * size)) * 4; return [px[k], px[k + 1], px[k + 2], px[k] / 255]; });
    },
    () => { T.metal = bake(256, 1.2, (u, v) => {
      const n = fbm(u, v, 6, 6, 5), rust = smooth(0.55, 0.72, n);
      return tint(128 + rust * 30, 130 - rust * 40, 130 - rust * 74, 0.65 + fbm(u, v, 60, 60, 2) * 0.45, n * 0.4);
    }); },
    () => { T.feathers = featherAtlas(); },
    () => {
      T.leaves = sprigTexture({ hue: [122, 138, 78], sprigs: 11, leaf: 50, anisotropy });
      T.bushLeaves = sprigTexture({ hue: [104, 128, 80], sprigs: 14, leaf: 42, slim: 0.5, anisotropy });
      T.blade = bladeTexture();
      // Salissures : grandes taches, coulures verticales, grain moyen
      const n = 256, c = canvas2d(n, (g) => { const im = g.createImageData(n, n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n, v = y / n; im.data.set([fbm(u, v, 5, 5, 5) * 255, fbm(u, v, 30, 3, 3) * 255, fbm(u, v, 18, 18, 4) * 255, 255], (y * n + x) * 4); } g.putImageData(im, 0, 0); });
      T.grime = finish(c, false);
      T.wire = finish(canvas2d(128, (g, s) => {
        g.strokeStyle = '#b4bab8'; g.lineWidth = 3;
        const w = s / 2, h = s / 2; // maille hexagonale répétable
        for (let j = -1; j < 3; j++) for (let i = -1; i < 3; i++) {
          const x = i * w + (j & 1 ? w / 2 : 0), y = j * h;
          g.beginPath();
          g.moveTo(x + w / 2, y); g.lineTo(x + w, y + h * 0.3); g.lineTo(x + w, y + h * 0.75);
          g.moveTo(x + w / 2, y); g.lineTo(x, y + h * 0.3); g.lineTo(x, y + h * 0.75);
          g.stroke();
        }
      }), true);
      T.glow = finish(canvas2d(128, (g, s) => {
        const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
        r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.35)');
        r.addColorStop(0.6, 'rgba(255,255,255,.07)'); r.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = r; g.fillRect(0, 0, s, s);
      }), true);
      T.puff = finish(canvas2d(256, (g, s) => {
        for (let i = 0; i < 46; i++) {
          const a = rand() * 6.28, d = rand() * s * 0.27, r = range(24, 58);
          const x = s / 2 + Math.cos(a) * d, y = s / 2 + Math.sin(a) * d * 0.6;
          const gr = g.createRadialGradient(x, y, 0, x, y, r);
          gr.addColorStop(0, 'rgba(255,255,255,.11)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
          g.fillStyle = gr; g.fillRect(0, 0, s, s);
        }
      }), true);
      T.moon = finish(canvas2d(256, (g, s) => {
        const c = s / 2;
        g.beginPath(); g.arc(c, c, c - 3, 0, 7); g.clip();
        g.fillStyle = '#e9ecea'; g.fillRect(0, 0, s, s);
        for (let i = 0; i < 70; i++) {
          const r = i < 9 ? range(18, 44) : range(2, 9);
          g.fillStyle = `rgba(120,130,140,${range(0.08, 0.24)})`;
          g.beginPath(); g.arc(rand() * s, rand() * s, r, 0, 7); g.fill();
        }
      }), true);
      T.symbols = {};
      for (const ch of ['Z', '♪', '♫']) {
        T.symbols[ch] = finish(canvas2d(64, (g) => {
          g.fillStyle = '#fff'; g.font = '700 48px "Archivo Variable", sans-serif';
          g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 32, 34);
        }), true);
      }
    },
  ];
}
