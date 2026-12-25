// Plan de la propriété, partagé par le décor, la mini-carte, les missions et les caméras.
// x vers l'est, z vers le sud, en mètres.
export const BOUNDS = { x: 30, z: 34 };
export const GATE = { x: 0, z: 34, w: 4 };
export const HOUSE = { x0: -16, x1: -2, z0: -8.5, z1: 0.5 };
export const SHED = { x0: 17, x1: 23, z0: 12.5, z1: 17.5, door: { x: 17, z: 15 } };
export const GREENHOUSE = { x0: 16.5, x1: 21.5, z0: -7, z1: 1 };
export const COOP = { x0: 9, x1: 17, z0: -27, z1: -21, door: { x: 13, z: -21 } };
export const RUN = { x0: 6, x1: 20, z0: -21, z1: -15, gate: { x: 13, z: -15 } };
export const WELL = { x: -21, z: 10 };
export const GARDEN = { x0: -24, x1: -14, z0: 17, z1: 26 };
export const ORCHARD = [[-24, -26], [-18, -26], [-12, -26], [-24, -19], [-18, -19], [-12, -19]];

export const PATHS = [
  { w: 2.6, pts: [[0, 46], [0, 34], [0.3, 26], [0, 16], [-1, 8], [1.5, 4]] },
  { w: 1.7, pts: [[0, 16], [6, 14.6], [12, 15.2], [18, 15]] },
  { w: 1.8, pts: [[-1, 8], [-5, 5], [-9, 3.4], [-9, 1]] },
  { w: 1.6, pts: [[1.5, 4], [4, -2], [6, -8], [11, -12.5], [13, -15], [13, -21]] },
  { w: 1.4, pts: [[0.2, 22], [-6, 21], [-11, 20], [-14.5, 21.5]] },
  { w: 1.3, pts: [[-11, 20], [-16, 14.5], [-20, 11.5]] },
  { w: 1.3, pts: [[4, -2], [9, 0.8], [14.5, 2.8], [18.6, 2.6], [19, 1]] },
  { w: 1.3, pts: [[2, 0.5], [0.8, -8], [-3, -13], [-10, -15], [-16, -22]] },
];

export function pathDistance(x, z) {
  let best = 99;
  for (const { w, pts } of PATHS) for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
    const dx = bx - ax, dz = bz - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t) - w / 2);
  }
  return best;
}

const inside = (r, x, z, m = 0) => x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m;
export { inside };

export function surfaceAt(x, z, y = 0) {
  if (inside(SHED, x, z) || inside(HOUSE, x, z) || y > 0.4) return 'wood';
  if (inside(COOP, x, z)) return 'hay';
  if (inside(GREENHOUSE, x, z) || pathDistance(x, z) < 0.1) return 'gravel';
  return 'grass';
}
