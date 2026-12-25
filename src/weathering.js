// Usure des bâtiments : salissures, coulures, terre et mousse au pied des murs, enduit tombé, tuiles en relief.
import * as THREE from 'three';
import { rand, range } from './textures.js';

const KIND = { plaster: 1, wood: 2, stone: 3, tile: 4 };

/** Ajoute à une matière une usure calée sur la position dans le monde : aucun mur ne se répète. */
export function weather(material, kind, T) {
  const u = { uGrime: { value: T.grime }, uStone: { value: T.stone.map }, uKind: { value: KIND[kind] } };
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP, vWN;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 wp = vec4(position, 1.); vec3 wn = normal;
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp; wn = mat3(instanceMatrix) * wn;
        #endif
        vWP = (modelMatrix * wp).xyz; vWN = mat3(modelMatrix) * wn;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP, vWN; uniform sampler2D uGrime, uStone; uniform float uKind;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 an = abs(normalize(vWN));
        vec2 q = an.y > .7 ? vWP.xz : an.x > an.z ? vWP.zy : vWP.xy;
        vec3 gr = texture2D(uGrime, q * .13).rgb;
        diffuseColor.rgb *= (.58 + gr.r * .84) * (uKind < 1.5 ? 1. : uKind < 2.5 ? 1.75 : 1.3);
        float low = 1. - smoothstep(0., .85, vWP.y + (gr.r - .5) * 1.1);
        if (uKind < 1.5) {
          // Enduit : coulures sous le toit, plaques tombées qui laissent voir la pierre
          float run = texture2D(uGrime, vec2(q.x * .42, q.y * .045)).g;
          diffuseColor.rgb *= 1. - .42 * smoothstep(.5, .78, run) * smoothstep(.8, 3., vWP.y);
          float hole = gr.r * .55 + gr.b * .45 + (1. - smoothstep(.5, 2.4, vWP.y)) * .1;
          vec3 rock = texture2D(uStone, q * .5).rgb * .8;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * .45, smoothstep(.655, .675, hole));
          diffuseColor.rgb = mix(diffuseColor.rgb, rock, smoothstep(.675, .69, hole));
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.40, .37, .29), low * .75);
        float moss = uKind > 3.5 ? smoothstep(.52, .72, gr.r * .5 + gr.b * .5) * .75 : low * smoothstep(.42, .62, gr.b) * .6;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.050, .066, .024) * (.6 + gr.b), moss);`);
  };
  material.customProgramCacheKey = () => 'usure';
  return material;
}

/** Tuile canal : demi-cylindre légèrement conique, relevé côté aval pour recouvrir la rangée suivante. */
function tileGeometry(length, r) {
  const pos = [], uv = [], idx = [], N = 6;
  for (let j = 0; j < 2; j++) for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI, k = r * (j ? 1 : 0.84);
    pos.push(-Math.cos(a) * k, Math.sin(a) * k * 0.72 + (j ? 0.028 : 0), (j - 0.5) * length); uv.push(i / N, j);
  }
  // Chant visible de la tuile, tourné vers l'aval
  for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI; pos.push(-Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.6 + 0.02, length / 2); uv.push(i / N, 0.9); }
  for (let j = 0; j < 2; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const flat = g.toNonIndexed(); flat.computeVertexNormals();
  // Galbe lissé sur le dessus, chant net
  const p = flat.attributes.position, n = flat.attributes.normal;
  for (let i = 0; i < N * 6; i++) { const l = Math.hypot(p.getX(i), p.getY(i)) || 1; n.setXYZ(i, p.getX(i) / l, p.getY(i) / l, 0); }
  return flat;
}

/** Rassemble les tuiles de tous les toits dans un seul maillage. */
export class Tiler {
  constructor() { this.list = []; }
  /** Pan de toit : matrix place son centre ; x suit le faîtage, z descend la pente. */
  slope(matrix, width, depth, y) {
    const cols = Math.round(width / 0.27), rows = Math.round(depth / 0.33), o = new THREE.Object3D();
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      o.position.set((c + 0.5) * (width / cols) - width / 2 + range(-0.008, 0.008), y + range(0, 0.008), (r + 0.55) * (depth / rows) - depth / 2 + range(-0.02, 0.02));
      o.rotation.set(range(-0.02, 0.02), range(-0.035, 0.035), range(-0.03, 0.03)); o.scale.set(1, 1, 1); o.updateMatrix();
      this.list.push(new THREE.Matrix4().multiplyMatrices(matrix, o.matrix));
    }
  }
  /** Faîtières posées bout à bout. */
  ridge(matrix, length) {
    const n = Math.round(length / 0.36), o = new THREE.Object3D();
    for (let i = 0; i < n; i++) { o.position.set((i + 0.5) * (length / n) - length / 2, 0, 0); o.rotation.set(0, Math.PI / 2 + range(-0.03, 0.03), 0); o.scale.set(1.5, 1.35, 1); o.updateMatrix(); this.list.push(new THREE.Matrix4().multiplyMatrices(matrix, o.matrix)); }
  }
  build(material) {
    const m = new THREE.InstancedMesh(tileGeometry(0.42, 0.13), material, this.list.length), col = new THREE.Color();
    this.list.forEach((x, i) => { m.setMatrixAt(i, x); const old = rand() < 0.14; m.setColorAt(i, col.setHSL(range(0.025, 0.055), old ? 0.18 : range(0.36, 0.5), old ? range(0.16, 0.24) : range(0.25, 0.4))); });
    m.castShadow = m.receiveShadow = true; m.computeBoundingSphere();
    return m;
  }
}

/** Fenêtre éclairée vue du dehors : rideaux, abat-jour, plafond plus sombre. */
export function litWindowTexture() {
  const c = document.createElement('canvas'), g = c.getContext('2d'), W = 256, H = 300; c.width = W; c.height = H;
  let r = g.createLinearGradient(0, 0, 0, H); r.addColorStop(0, '#8a5a2c'); r.addColorStop(0.35, '#d69a58'); r.addColorStop(1, '#a86c34'); g.fillStyle = r; g.fillRect(0, 0, W, H);
  r = g.createRadialGradient(150, 130, 6, 150, 130, 150); r.addColorStop(0, 'rgba(255,240,200,1)'); r.addColorStop(0.25, 'rgba(255,214,150,.7)'); r.addColorStop(1, 'rgba(255,190,110,0)'); g.fillStyle = r; g.fillRect(0, 0, W, H);
  g.fillStyle = '#6b4322'; g.beginPath(); g.moveTo(132, 100); g.lineTo(170, 100); g.lineTo(186, 136); g.lineTo(116, 136); g.fill(); g.fillRect(149, 136, 4, 60); // abat-jour
  g.fillStyle = '#5a3819'; g.fillRect(0, 214, W, 86); g.fillRect(56, 172, 34, 44); // buffet, vase
  for (const s of [0, 1]) for (let i = 0; i < 15; i++) {
    const x = s ? W - i * 5 : i * 5, k = 0.55 + 0.45 * Math.sin(i * 1.9) ** 2;
    g.fillStyle = `rgba(${225 * k},${168 * k},${104 * k},.93)`; g.beginPath(); g.moveTo(x - 4, 0); g.lineTo(x + 5, 0); g.lineTo(x + 5 + (s ? 1 : -1) * i * 0.6, H); g.lineTo(x - 4 + (s ? 1 : -1) * i * 0.6, H); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
