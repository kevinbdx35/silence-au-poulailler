// Rendu de la scène, puis ambiance : ombres de contact, nappes de brume, halo des lampes et faisceau de la torche.
// Calculée en résolution réduite à partir de la profondeur, puis recomposée sans déborder des contours.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { COOP, SHED, HOUSE, GREENHOUSE, inside } from './layout.js';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
/** Nuages de brume répétables : deux octaves de bruit précalculées. */
function mistTexture() {
  const S = 128, data = new Uint8Array(S * S * 4), R = Math.random;
  const layer = (n) => { const g = Array.from({ length: n * n }, () => R()); return (x, y) => { const a = (x / S) * n, b = (y / S) * n, i = Math.floor(a), j = Math.floor(b), s = (t) => t * t * (3 - 2 * t), u = s(a - i), v = s(b - j), at = (p, q) => g[(q % n) * n + (p % n)]; return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; }; };
  const big = layer(8), small = layer(27);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const k = Math.min(1, Math.max(0, (big(x, y) * 0.65 + small(x, y) * 0.35 - 0.3) / 0.55)); data.fill(255 * k * k * (3 - 2 * k), (y * S + x) * 4, (y * S + x) * 4 + 4); }
  const t = new THREE.DataTexture(data, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}
const DEPTH = `
  uniform sampler2D tDepth; uniform mat4 invProj;
  vec3 viewPos(vec2 uv){ vec2 n = vec2(textureSize(tDepth, 0)); uv = (floor(uv * n) + .5) / n; vec4 p = invProj * vec4(vec3(uv, texture2D(tDepth, uv).r) * 2. - 1., 1.); return p.xyz / p.w; }`;

export class AtmospherePass extends Pass {
  constructor(scene, camera, env, player, { samples, steps, scale, msaa }) {
    super();
    Object.assign(this, { scene, camera, env, player, scale });
    // Seule la scène a besoin de l'anticrénelage et de la profondeur : les effets suivants s'en passent
    this.full = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: msaa, depthTexture: new THREE.DepthTexture(4, 4) });
    this.half = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    const v3 = () => new THREE.Vector3();
    this.gather = new THREE.ShaderMaterial({
      defines: { SAMPLES: samples, STEPS: steps }, depthTest: false, depthWrite: false, vertexShader: VERT,
      uniforms: {
        tMist: { value: mistTexture() }, tDepth: { value: null }, invProj: { value: null }, view: { value: null }, eye: { value: v3() }, scale: { value: new THREE.Vector2() }, texel: { value: new THREE.Vector2() },
        time: env.time, moonDir: { value: env.moonDir }, dawn: env.skyUniforms.dawn,
        rooms: { value: [COOP, SHED, HOUSE, GREENHOUSE].map((r) => new THREE.Vector4(r.x0, r.z0, r.x1, r.z1)) },
        lampPos: { value: [v3(), v3(), v3()] }, lampColor: { value: [v3(), v3(), v3()] },
        torchPos: { value: v3() }, torchDir: { value: v3() }, torchCone: { value: new THREE.Vector3() },
      },
      fragmentShader: `
        varying vec2 vUv; ${DEPTH}
        uniform mat4 view; uniform vec3 eye, moonDir, torchPos, torchDir, torchCone, lampPos[3], lampColor[3]; uniform vec4 rooms[4]; uniform vec2 scale, texel; uniform float time, dawn;
        uniform sampler2D tMist;
        // Trame 4x4, exactement annulée par le flou 4x4 de la recomposition
        float bayer(vec2 p){ ivec2 a = ivec2(p) & 3; int x = a.x ^ a.y; return (float(((x & 1) << 3) | ((a.y & 1) << 2) | (x & 2) | (a.y >> 1)) + .5) / 16.; }
        void main(){
          vec3 P = viewPos(vUv); float z = -P.z, grain = bayer(gl_FragCoord.xy);

          // Ombres de contact : normale déduite des voisins les plus proches en profondeur
          float ao = 1.;
          if (z < 45. && z > .9) {
            vec3 r = viewPos(vUv + vec2(texel.x, 0.)) - P, l = P - viewPos(vUv - vec2(texel.x, 0.)), u = viewPos(vUv + vec2(0., texel.y)) - P, d = P - viewPos(vUv - vec2(0., texel.y));
            vec3 N = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
            const float R = .75; float sum = 0.; vec2 rad = min(R * scale / z, vec2(.16));
            for (int i = 0; i < SAMPLES; i++) {
              float k = (float(i) + grain) / float(SAMPLES), a = float(i) * 2.399963 + grain * 6.2832;
              vec3 v = viewPos(vUv + vec2(cos(a), sin(a)) * rad * sqrt(k)) - P; float vv = dot(v, v);
              sum += max(1. - vv / (R * R), 0.) * max(dot(v, N) - .012 - z * .0025, 0.) / (sqrt(vv) + .03);
            }
            ao = mix(clamp(1. - sum * 2.1 / float(SAMPLES), .12, 1.), 1., smoothstep(25., 45., z));
          }

          vec3 ray = (view * vec4(P, 0.)).xyz; float len = length(ray); ray /= len; len = min(len, 60.);
          vec3 light = vec3(0.); float mist = 0., prev = 0.;
          for (int i = 0; i < STEPS; i++) {
            float k = (float(i) + grain) / float(STEPS), t = k * k * len, dt = t - prev; prev = t;
            vec3 p = eye + ray * t;
            // Brume au ras du sol, absente des bâtiments
            float dens = exp(-max(p.y, 0.) * 1.15) * texture2D(tMist, p.xz * .0137 + vec2(time * .006, time * .0025)).r;
            for (int j = 0; j < 4; j++) if (p.x > rooms[j].x && p.x < rooms[j].z && p.z > rooms[j].y && p.z < rooms[j].w) dens = 0.;
            mist += dens * dt * smoothstep(0., 7., t);
            // Faisceau de la torche dans l'air humide
            vec3 q = p - torchPos; float l = length(q), c = dot(q, torchDir) / max(l, .01);
            light += vec3(1., .9, .74) * torchCone.z * smoothstep(torchCone.x, torchCone.y, c) * (.35 + dens * 1.6) * dt / (1.2 + l * l);
          }
          // Halo des lampes : intégrale exacte de la lumière diffusée le long du regard
          for (int i = 0; i < 3; i++) {
            vec3 q = eye - lampPos[i]; float b = dot(q, ray), s = 1. / sqrt(max(dot(q, q) - b * b, .015));
            light += lampColor[i] * s * (atan((len + b) * s) - atan(b * s));
          }
          float veil = 1. - exp(-mist * .085), m = max(dot(ray, moonDir), 0.);
          light += veil * (vec3(.020, .031, .043) * (1. + 1.8 * pow(m, 5.)) + dawn * vec3(.05, .035, .03));
          gl_FragColor = vec4(light, ao * (1. - veil * .75));
        }`,
    });
    this.blend = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, vertexShader: VERT,
      uniforms: { tDiffuse: { value: null }, tHalf: { value: this.half.texture }, tDepth: { value: null }, texel: { value: new THREE.Vector2() }, clip: { value: new THREE.Vector2(camera.near, camera.far) } },
      fragmentShader: `
        varying vec2 vUv; uniform sampler2D tDiffuse, tHalf, tDepth; uniform vec2 texel, clip;
        float lin(vec2 uv){ return clip.x * clip.y / (clip.y - texture2D(tDepth, uv).r * (clip.y - clip.x)); }
        void main(){
          vec4 col = texture2D(tDiffuse, vUv), acc = vec4(0.); float z = lin(vUv), w = 0.;
          vec2 mid = floor(vUv / texel + .5) * texel; // quatre lectures bilinéaires = seize points
          for (int i = 0; i < 4; i++) {
            vec2 uv = mid + (vec2(i & 1, i >> 1) * 2. - 1.) * texel; float k = 1. / (.02 + max(abs(lin(uv) - z) / z - .04, 0.) * 6.);
            acc += texture2D(tHalf, uv) * k; w += k;
          }
          acc /= w;
          // Les sources lumineuses ne sont pas assombries
          float bright = smoothstep(.35, 1.2, dot(col.rgb, vec3(.2126, .7152, .0722)));
          gl_FragColor = vec4(col.rgb * mix(acc.a, 1., bright) + acc.rgb, 1.);
        }`,
    });
    this.quad = new FullScreenQuad();
  }

  setSize(w, h) {
    const a = Math.max(1, Math.round(w * this.scale)), b = Math.max(1, Math.round(h * this.scale));
    this.full.setSize(w, h); this.half.setSize(a, b);
    this.gather.uniforms.texel.value.set(1 / a, 1 / b);
    this.blend.uniforms.texel.value.set(1 / a, 1 / b);
  }

  render(renderer, writeBuffer) {
    renderer.setRenderTarget(this.full); renderer.render(this.scene, this.camera);
    const { camera, env, player } = this, u = this.gather.uniforms, e = camera.projectionMatrix.elements;
    u.tDepth.value = this.blend.uniforms.tDepth.value = this.full.depthTexture;
    u.invProj.value = camera.projectionMatrixInverse; u.view.value = camera.matrixWorld;
    u.eye.value.setFromMatrixPosition(camera.matrixWorld);
    u.scale.value.set(e[0] / 2, e[5] / 2);
    const eye = u.eye.value;
    env.pool.forEach((p, i) => {
      const l = p.light.position, room = [COOP, SHED].find((r) => inside(r, l.x, l.z));
      // Une lampe d'intérieur ne diffuse que pour qui est dans la pièce, avec un fondu au seuil
      const out = room ? Math.max(room.x0 - eye.x, eye.x - room.x1, room.z0 - eye.z, eye.z - room.z1, 0) : 0;
      u.lampPos.value[i].copy(l); u.lampColor.value[i].setFromColor(p.light.color).multiplyScalar((p.src?.fixture ? 1 : 0) * p.light.intensity * 0.0011 * Math.max(0, 1 - out / 1.5));
    });
    const t = player.torch;
    u.torchPos.value.copy(t.position); u.torchDir.value.copy(player.torchAim);
    u.torchCone.value.set(Math.cos(t.angle), Math.cos(t.angle * 0.35), t.visible ? t.intensity * 0.0035 : 0);
    this.quad.material = this.gather; renderer.setRenderTarget(this.half); this.quad.render(renderer);
    this.blend.uniforms.tDiffuse.value = this.full.texture;
    this.quad.material = this.blend; renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.quad.render(renderer);
  }

  dispose() { this.full.depthTexture.dispose(); this.full.dispose(); this.gather.uniforms.tMist.value.dispose(); this.half.dispose(); this.gather.dispose(); this.blend.dispose(); this.quad.dispose(); }
}
