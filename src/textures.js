// Textures procédurales. Les matières (couleur + relief) sont calculées par bake.js, le reste est dessiné ici.
import * as THREE from 'three';
import { featherAtlas } from './plumage.js';
import { sprigTexture, bladeTexture } from './flora.js';
import { fbm, smooth, SIZE, RECIPES } from './bake.js';

let seed = 7;
export function rand() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
export const range = (a, b) => a + rand() * (b - a);
export const resetSeed = (s) => { seed = s; };

let anisotropy = 4;

function finish(canvas, srgb) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = anisotropy;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function canvas2d(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d', { willReadFrequently: true }), size); // dessin par le processeur : la carte graphique est occupée pendant le chargement
  return c;
}

/** Répartit le calcul des matières entre plusieurs fils ; les textures existent tout de suite, leur contenu arrive ensuite. */
class Baker {
  constructor() {
    this.waiting = []; this.toDraw = []; this.left = 0; this.done = new Promise((r) => { this.finished = r; });
    const n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 2));
    try { this.idle = Array.from({ length: n }, () => new Worker(new URL('./bake.worker.js', import.meta.url), { type: 'module' })); } catch { this.idle = []; }
    this.workers = [...this.idle];
  }
  /** Avec draw, les pixels de départ sont dessinés plus tard, par draw(). */
  add(name, draw) {
    const size = SIZE[name], color = canvas2d(size, () => {}), normal = name === 'grime' ? null : canvas2d(size, () => {});
    const job = { name, color, normal }; this.left += 1;
    if (draw) this.toDraw.push([job, draw]); else { this.waiting.push(job); this.#next(); }
    return normal ? { map: finish(color, true), normalMap: finish(normal, false) } : finish(color, false);
  }
  /** Dessine ce qui reste ; done se résout dès que tout est peint. */
  async close() {
    for (const [job, draw] of this.toDraw) { await new Promise((r) => setTimeout(r)); job.pixels = draw(); this.waiting.push(job); this.#next(); }
    this.closed = true; this.#end(); return this.done;
  }
  #next() {
    while (this.waiting.length && (this.idle.length || !this.workers.length)) {
      const job = this.waiting.shift(), w = this.idle.pop();
      if (!w) { this.#paint(job, RECIPES[job.name](job.pixels)); continue; } // sans fil séparé, calcul sur place
      w.onmessage = ({ data }) => { this.idle.push(w); this.#paint(job, data); this.#next(); };
      w.onerror = (e) => { e.preventDefault(); w.terminate(); this.workers = this.workers.filter((o) => o !== w); this.waiting.unshift(job); this.#next(); };
      w.postMessage({ name: job.name, pixels: job.pixels });
    }
  }
  #paint(job, data) {
    for (const k of ['color', 'normal']) if (job[k]) job[k].getContext('2d').putImageData(new ImageData(data[k], job[k].width), 0, 0);
    this.left -= 1; this.#end();
  }
  #end() { if (this.closed && !this.left) { for (const w of this.workers) w.terminate(); this.finished(); } }
}

/** Étapes de création, exécutées une à une pour laisser respirer l'écran de chargement. */
export function textureSteps(T, maxAnisotropy) {
  anisotropy = Math.min(8, maxAnisotropy);
  const baker = new Baker();
  for (const name of ['gravel', 'stone', 'plaster', 'planks', 'beam', 'roof', 'grime', 'soil', 'bark', 'metal']) T[name] = baker.add(name);
  T.grass = baker.add('grass', () => {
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
    return c.getContext('2d').getImageData(0, 0, size, size).data;
  });
  T.hay = baker.add('hay', () => {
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
    return c.getContext('2d').getImageData(0, 0, size, size).data;
  });
  const steps = [
    () => { T.feathers = featherAtlas(); },
    () => {
      T.leaves = sprigTexture({ hue: [122, 138, 78], sprigs: 11, leaf: 50, anisotropy });
      T.bushLeaves = sprigTexture({ hue: [104, 128, 80], sprigs: 14, leaf: 42, slim: 0.5, anisotropy });
      T.blade = bladeTexture();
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
  return { steps, finish: () => baker.close() };
}
