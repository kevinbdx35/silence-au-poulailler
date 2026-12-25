// Plan de la propriété : mini-carte du HUD, carte du journal et carte épinglée dans l'abri.
import { BOUNDS, HOUSE, SHED, GREENHOUSE, COOP, RUN, WELL, GARDEN, ORCHARD, PATHS, GATE } from './layout.js';

const THEMES = {
  hud: { bg: '#10181a', lawn: '#17231f', path: '#3a4442', roof: '#82908d', soft: '#4c5a55', tree: '#24362c', line: '#66736f', text: '#e4eae6', cone: 'rgba(240,88,58,.28)' },
  paper: { bg: '#d9cfae', lawn: '#c9c69a', path: '#eee4c4', roof: '#7a5a42', soft: '#a58c62', tree: '#8d9a64', line: '#5c4a36', text: '#33281c', cone: 'rgba(170,50,30,.25)' },
};

export function drawPlan(g, scale, { theme = 'hud', labels = false, cameras = [], details = true } = {}) {
  const c = THEMES[theme], X = (x) => (x + BOUNDS.x + 2) * scale, Z = (z) => (z + BOUNDS.z + 2) * scale;
  const W = (BOUNDS.x * 2 + 4) * scale, H = (BOUNDS.z * 2 + 4) * scale;
  g.fillStyle = c.bg; g.fillRect(0, 0, W, H);
  g.fillStyle = c.lawn; g.fillRect(X(-BOUNDS.x), Z(-BOUNDS.z), BOUNDS.x * 2 * scale, BOUNDS.z * 2 * scale);
  if (details) {
    g.lineCap = g.lineJoin = 'round'; g.strokeStyle = c.path;
    for (const { w, pts } of PATHS) { g.lineWidth = w * scale; g.beginPath(); pts.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](X(x), Z(z))); g.stroke(); }
    const r = (o, fill) => { g.fillStyle = fill; g.fillRect(X(o.x0), Z(o.z0), (o.x1 - o.x0) * scale, (o.z1 - o.z0) * scale); };
    r(GARDEN, c.soft); r(HOUSE, c.roof); r(SHED, c.roof); r(COOP, c.roof);
    g.lineWidth = Math.max(1, scale * 0.18); g.strokeStyle = c.roof;
    for (const o of [GREENHOUSE, RUN]) g.strokeRect(X(o.x0), Z(o.z0), (o.x1 - o.x0) * scale, (o.z1 - o.z0) * scale);
    g.beginPath(); g.arc(X(WELL.x), Z(WELL.z), scale, 0, 7); g.stroke();
    g.fillStyle = c.tree;
    for (const [x, z] of ORCHARD) { g.beginPath(); g.arc(X(x), Z(z), 1.4 * scale, 0, 7); g.fill(); }
    for (const k of cameras) {
      g.fillStyle = c.cone; g.beginPath(); g.moveTo(X(k.x), Z(k.z));
      const a = Math.PI / 2 - (k.heading * Math.PI) / 180, s = ((k.sweep + k.fov) * Math.PI) / 180;
      g.arc(X(k.x), Z(k.z), k.range * 0.9 * scale, a - s, a + s); g.fill();
    }
  }
  g.strokeStyle = c.line; g.lineWidth = Math.max(1, scale * 0.25); g.lineCap = 'butt';
  g.strokeRect(X(-BOUNDS.x), Z(-BOUNDS.z), BOUNDS.x * 2 * scale, BOUNDS.z * 2 * scale);
  g.clearRect(X(-GATE.w / 2), Z(BOUNDS.z) - scale * 0.3, GATE.w * scale, scale * 0.6);
  g.fillStyle = c.path; g.fillRect(X(-GATE.w / 2), Z(BOUNDS.z) - scale * 0.3, GATE.w * scale, scale * 0.6);
  if (labels) {
    g.font = `600 ${Math.round(scale * 2.1)}px "Archivo Variable", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const [t, x, z] of [['Maison', -9, -10.4], ['Abri', 20, 19.4], ['Serre', 19, 3.6], ['Poulailler', 13, -29], ['Puits', -21, 7.4], ['Potager', -19, 28.4], ['Verger', -18, -22.5], ['Portail', 0, 31.4]]) {
      g.lineWidth = scale * 0.7; g.lineJoin = 'round'; g.strokeStyle = c.lawn; g.strokeText(t, X(x), Z(z)); g.fillStyle = c.text; g.fillText(t, X(x), Z(z));
    }
  }
}

export function planCanvas(scale, options) {
  const c = document.createElement('canvas');
  c.width = Math.round((BOUNDS.x * 2 + 4) * scale); c.height = Math.round((BOUNDS.z * 2 + 4) * scale);
  drawPlan(c.getContext('2d'), scale, options);
  return c;
}

export class Minimap {
  constructor(canvas) {
    this.canvas = canvas; this.g = canvas.getContext('2d');
    this.size = 168; this.scale = 3.4; // pixels par mètre
    const r = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = canvas.height = this.size * r;
    this.ratio = r;
    this.full = planCanvas(this.scale * r); this.bare = planCanvas(this.scale * r, { details: false });
  }

  draw(player, yaw, { known, spots, cameras, rooster, time }) {
    const { g, size, scale, ratio } = this, half = size / 2;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.fillStyle = '#0c1213'; g.fillRect(0, 0, size, size);
    const src = known ? this.full : this.bare;
    g.drawImage(src, half - (player.x + BOUNDS.x + 2) * scale, half - (player.z + BOUNDS.z + 2) * scale, src.width / ratio, src.height / ratio);
    const P = (x, z) => [half + (x - player.x) * scale, half + (z - player.z) * scale];
    if (known) for (const c of cameras) {
      const [x, y] = P(c.x, c.z), a = Math.PI / 2 - c.yaw, f = (c.fov * Math.PI) / 180;
      if (c.active) { g.fillStyle = `rgba(240,88,58,${0.22 + c.heat * 0.4})`; g.beginPath(); g.moveTo(x, y); g.arc(x, y, c.range * 0.92 * scale, a - f, a + f); g.fill(); }
      g.fillStyle = c.active ? '#f0583a' : '#66736f'; g.fillRect(x - 2.5, y - 2.5, 5, 5);
    }
    if (known && rooster) { const [x, y] = P(rooster.x, rooster.z); g.fillStyle = '#e4eae6'; g.beginPath(); g.arc(x, y, 2, 0, 7); g.fill(); }
    for (const s of spots) {
      let [x, y] = P(s.x, s.z); const m = 9;
      const k = Math.max(Math.abs(x - half), Math.abs(y - half)) / (half - m);
      if (k > 1) { x = half + (x - half) / k; y = half + (y - half) / k; }
      g.save(); g.translate(x, y); g.rotate(Math.PI / 4); const r = 4 + Math.sin(time * 4) * 0.6;
      g.fillStyle = '#e4eae6'; g.fillRect(-r, -r, r * 2, r * 2); g.fillStyle = '#10181a'; g.fillRect(-r + 2, -r + 2, r * 2 - 4, r * 2 - 4); g.restore();
    }
    g.save(); g.translate(half, half); g.rotate(-yaw);
    const cone = g.createRadialGradient(0, 0, 2, 0, 0, 36); cone.addColorStop(0, 'rgba(228,234,230,.3)'); cone.addColorStop(1, 'rgba(228,234,230,0)');
    g.fillStyle = cone; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 36, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55); g.fill();
    g.fillStyle = '#fbfdfb'; g.strokeStyle = '#0c1213'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, -7); g.lineTo(5, 5.5); g.lineTo(0, 2.6); g.lineTo(-5, 5.5); g.closePath(); g.stroke(); g.fill();
    g.restore();
  }
}
