// Construction de la propriété : terrain, bâtiments, végétation, ciel, lumières et colliders.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rand, range, resetSeed } from './textures.js';
import { foliageMaterial, canopy, ivy, Meadow } from './flora.js';
import { weather, Tiler, litWindowTexture } from './weathering.js';
import { BOUNDS, GATE, HOUSE, SHED, GREENHOUSE, COOP, RUN, WELL, GARDEN, ORCHARD, PATHS, pathDistance, inside } from './layout.js';

const WARM = 0xffb566;
const NIGHT = 1.05; // lumière du ciel nocturne
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export class Environment {
  constructor(scene, textures) {
    this.scene = scene;
    this.T = textures;
    this.boxes = []; // { x0,x1,y0,y1,z0,z1, wall, enabled }
    this.circles = []; // { x, z, r, h }
    this.bushes = []; // cachettes { x, z, r }
    this.nettles = []; // { x, z, r }
    this.doors = {};
    this.props = {};
    this.smoke = [];
    this.hittable = []; // maillages que les balles peuvent toucher
    this.glows = []; // halos des ampoules
    this.time = { value: 0 };
    this.batches = new Map();
    resetSeed(4242);
  }

  /** Étapes de construction, étalées pour l'écran de chargement. */
  steps() {
    return [
      () => { resetSeed(1986043404); this.#materials(); this.#sky(); },
      () => this.#ground(),
      () => { this.#fence(); this.#house(); },
      () => { this.#shed(); this.#greenhouse(); },
      () => { this.#coop(); this.#gardenProps(); },
      () => { this.#lanterns(); this.#flush(); },
      () => this.#vegetation(),
      () => { this.#grass(); this.#mist(); },
    ];
  }

  // ---------------------------------------------------------------- matériaux
  #materials() {
    const T = this.T;
    // Lambert pour les surfaces mates (bien moins coûteux), PBR seulement là où un reflet se voit
    const std = (tex, o = {}) => new (o.metalness || o.roughness ? THREE.MeshStandardMaterial : THREE.MeshLambertMaterial)({ ...(tex ? { map: tex.map, normalMap: tex.normalMap } : {}), ...o });
    const dye = (r, g, b) => new THREE.Color(...[r, g, b].map((v) => (v / 150) ** 2.2));
    this.M = {
      stone: std(T.stone), plaster: std(T.plaster), roof: std(T.roof, { color: 0x9a8c84 }),
      planks: std(T.planks, { color: dye(150, 118, 84) }), greyPlanks: std(T.planks, { color: dye(140, 132, 118) }), redPlanks: std(T.planks, { color: dye(146, 84, 68) }), beam: std(T.beam), paint: std(T.planks, { color: dye(74, 104, 104) }),
      soil: std(T.soil), hay: std(T.hay), bark: std(T.bark), gravel: std(T.gravel),
      metal: std(T.metal, { metalness: 0.25, roughness: 0.85 }),
      dark: std(null, { color: 0x14181a, roughness: 0.6, metalness: 0.4 }),
      tile: std(null, { color: 0xffffff, side: THREE.DoubleSide }), terracotta: std(T.plaster, { color: 0xb0603f }), cloth: std(null, { color: 0x596a4a }),
      green: std(null, { map: T.blade, color: 0x5c7f42, side: THREE.DoubleSide }), cabbage: std(null, { map: T.blade, color: 0x8fae7a, side: THREE.DoubleSide }),
      orange: std(null, { color: 0xc4662c }), paper: std(null, { color: 0xd8cfb4 }), red: std(null, { color: 0xa83a2c, roughness: 0.6 }),
      litWindow: new THREE.MeshStandardMaterial({ color: 0x20140a, emissive: 0xffc890, emissiveMap: litWindowTexture(), emissiveIntensity: 1.7, roughness: 0.2 }),
      darkWindow: new THREE.MeshStandardMaterial({ color: 0x0c1418, roughness: 0.12, metalness: 0.6 }),
      bulb: new THREE.MeshStandardMaterial({ color: 0x332211, emissive: 0xffb060, emissiveIntensity: 4 }),
      glass: new THREE.MeshStandardMaterial({ color: 0x9fc4c0, transparent: true, opacity: 0.16, roughness: 0.35, metalness: 0, side: THREE.DoubleSide, depthWrite: false }),
      wire: new THREE.MeshStandardMaterial({ map: T.wire, transparent: true, alphaTest: 0.25, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.5 }),
    };
    for (const [n, k] of Object.entries({ plaster: 'plaster', stone: 'stone', planks: 'wood', greyPlanks: 'wood', redPlanks: 'wood', beam: 'wood', paint: 'wood', roof: 'tile', tile: 'tile' })) weather(this.M[n], k, T);
    this.tiler = new Tiler();
    this.woods = new Set(['planks', 'greyPlanks', 'redPlanks', 'beam', 'paint']);
  }

  // ---------------------------------------------------------------- outils de modélisation
  #put(mat, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, order = 'XYZ') {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, order)).setPosition(x, y, z));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!this.batches.has(mat)) this.batches.set(mat, []);
    this.batches.get(mat).push(g);
    return g;
  }

  /** Boîte dont les UV suivent les dimensions réelles, dans le sens du fil pour le bois. */
  #box(w, h, d, mat, scale = 0.5) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    const wood = this.woods.has(mat), alongX = wood && w > h && w >= d, alongZ = wood && d > h && d > w;
    const ou = rand(), ov = rand();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      let u, v;
      if (Math.abs(n.getX(i)) > 0.5) [u, v] = alongZ ? [y, z] : [z, y];
      else if (Math.abs(n.getY(i)) > 0.5) [u, v] = alongX ? [z, x] : [x, z];
      else [u, v] = alongX ? [y, x] : [x, y];
      uv.setXY(i, u * scale + ou, v * scale + ov);
    }
    return g;
  }

  #block(mat, x, y, z, w, h, d, { solid = false, wall = false, rot = [0, 0, 0], scale } = {}) {
    this.#put(mat, this.#box(w, h, d, mat, scale), x, y, z, ...rot);
    if (solid) this.solid(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y - h / 2, y + h / 2, wall);
  }

  solid(x0, x1, z0, z1, y0 = 0, y1 = 3, wall = false) {
    const b = { x0, x1, y0, y1, z0, z1, wall, enabled: true };
    this.boxes.push(b);
    return b;
  }

  /** Mur percé d'ouvertures [{ a, b, y0, y1 }], le long de l'axe x ou z. */
  #wall(mat, axis, a0, a1, c, h, t, openings = [], y = 0) {
    const seg = (a, b, y0, y1) => {
      if (b - a < 0.01 || y1 - y0 < 0.01) return;
      const m = (a + b) / 2, my = y + (y0 + y1) / 2;
      if (axis === 'x') this.#block(mat, m, my, c, b - a, y1 - y0, t, { solid: true, wall: true });
      else this.#block(mat, c, my, m, t, y1 - y0, b - a, { solid: true, wall: true });
    };
    let cur = a0;
    for (const o of [...openings].sort((p, q) => p.a - q.a)) {
      seg(cur, o.a, 0, h);
      seg(o.a, o.b, 0, o.y0);
      seg(o.a, o.b, o.y1, h);
      cur = o.b;
    }
    seg(cur, a1, 0, h);
  }

  /** Toit à deux pans, faîtage selon x ou z. */
  #gable(r, y, rise, over, matRoof, matGable, axis, t = 0.14) {
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    const len = axis === 'x' ? r.x1 - r.x0 : r.z1 - r.z0, span = (axis === 'x' ? r.z1 - r.z0 : r.x1 - r.x0) / 2;
    const ang = Math.atan2(rise, span), slope = Math.hypot(rise, span) + over;
    for (const s of [-1, 1]) {
      const g = this.#box(len + over * 2, t, slope, matRoof, 0.4);
      // Milieu du pan, décalé pour que le débord dépasse du mur
      const off = slope / 2, dz = Math.cos(ang) * off * s, dy = rise - Math.sin(ang) * off + t * 0.6;
      if (s < 0) g.rotateY(Math.PI);
      g.rotateX(ang * s);
      g.translate(0, y + dy, dz);
      if (axis === 'z') g.rotateY(Math.PI / 2);
      this.#put(matRoof, g, cx, 0, cz);
      if (matRoof === 'roof') {
        const m = new THREE.Matrix4().makeTranslation(cx, 0, cz);
        if (axis === 'z') m.multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2));
        m.multiply(new THREE.Matrix4().makeTranslation(0, y + dy, dz)).multiply(new THREE.Matrix4().makeRotationX(ang * s));
        if (s < 0) m.multiply(new THREE.Matrix4().makeRotationY(Math.PI));
        this.tiler.slope(m, len + over * 2, slope, t / 2 - 0.01);
      }
    }
    if (matRoof === 'roof') { const m = new THREE.Matrix4().makeTranslation(cx, y + rise + t * 1.1 + 0.07, cz); if (axis === 'z') m.multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)); this.tiler.ridge(m, len + over * 2 + 0.05); }
    const ridge = this.#box(len + over * 2 + 0.05, 0.14, 0.3, matRoof, 0.8);
    if (axis === 'z') ridge.rotateY(Math.PI / 2);
    this.#put(matRoof, ridge, cx, y + rise + t * 1.1, cz);
    for (const s of [-1, 1]) {
      const sh = new THREE.Shape([new THREE.Vector2(-span, 0), new THREE.Vector2(span, 0), new THREE.Vector2(0, rise)]);
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.16, bevelEnabled: false });
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i) * 0.5);
      g.translate(0, y, s * (len / 2 - 0.08) - 0.08);
      if (axis === 'x') g.rotateY(Math.PI / 2);
      this.#put(matGable, g, cx, 0, cz);
    }
  }

  /** Porte animée sur charnière, avec son collider. width s'étend depuis la charnière. */
  #door(id, { x, z, width, height, axis, dir = 1, open, mat = 'planks', y = 0, metal = false, build }) {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    if (build) pivot.add(build());
    else {
      const parts = [this.#box(width, height, 0.06, 'planksV')];
      parts[0].translate((width / 2) * dir, height / 2, 0);
      for (const by of [0.3, height - 0.3]) {
        const b = this.#box(width - 0.06, 0.13, 0.1, 'beam'); b.translate((width / 2) * dir, by, 0); parts.push(b);
      }
      const diag = this.#box(Math.hypot(width, height) * 0.78, 0.11, 0.09, 'beam');
      diag.rotateZ(Math.atan2(height - 0.6, width)); diag.translate((width / 2) * dir, height / 2, 0); parts.push(diag);
      const mesh = new THREE.Mesh(mergeGeometries(parts), this.M[mat]);
      const knob = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.014, 6, 14), this.M.dark);
      knob.position.set((width - 0.13) * dir, height * 0.47, 0.06);
      const knob2 = knob.clone(); knob2.position.z = -0.06;
      pivot.add(mesh, knob, knob2);
    }
    const base = axis === 'z' ? -Math.PI / 2 : 0;
    pivot.rotation.y = base;
    pivot.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.scene.add(pivot);
    const a = x, b = axis === 'x' ? x + width * dir : x, c = z, d = axis === 'z' ? z + width * dir : z;
    const box = this.solid(Math.min(a, b) - 0.06, Math.max(a, b) + 0.06, Math.min(c, d) - 0.06, Math.max(c, d) + 0.06, y, y + height, true);
    this.doors[id] = { pivot, base, angle: open, t: 0, target: 0, box, metal, pos: V((a + b) / 2, y + height * 0.55, (c + d) / 2) };
  }

  setDoor(id, open, instant = false) {
    const d = this.doors[id];
    d.target = open ? 1 : 0;
    d.box.enabled = !open;
    if (instant) d.t = d.target;
  }

  #flush() {
    for (const [name, geos] of this.batches) {
      const m = new THREE.Mesh(mergeGeometries(geos), this.M[name]);
      const see = name === 'glass' || name === 'wire';
      m.castShadow = !see && name !== 'bulb';
      m.receiveShadow = !see;
      if (see) m.renderOrder = 3;
      m.matrixAutoUpdate = false;
      // Bornes de chaque pièce dans le lot, pour pouvoir en casser une seule
      let start = 0;
      m.userData = { mat: name, pieces: geos.map((g) => { const count = g.attributes.position.count, p = { start, count }; start += count; return p; }) };
      this.hittable.push(m);
      this.scene.add(m);
    }
    this.batches.clear();
    const tiles = this.tiler.build(this.M.tile);
    this.hittable.push(tiles); this.scene.add(tiles);
  }

  // ---------------------------------------------------------------- ciel
  #sky() {
    const s = this.scene;
    this.moonDir = V(0.45, 0.4, -0.7).normalize();
    this.skyUniforms = {
      time: this.time, moonDir: { value: this.moonDir }, dawn: { value: 0 },
    };
    const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 20), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.skyUniforms,
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `
        varying vec3 d; uniform float time; uniform float dawn; uniform vec3 moonDir;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*n(p); p=p*2.03+7.; a*=.5; } return s; }
        void main(){
          vec3 v = normalize(d); float y = max(v.y, 0.);
          vec3 c = mix(vec3(.030,.048,.062), vec3(.006,.011,.022), pow(y, .45));
          float east = pow(max(dot(normalize(vec2(v.x, v.z)), vec2(.9, .43)), 0.), 2.);
          c += dawn * (vec3(.34,.13,.06) * east * exp(-y*6.) + vec3(.03,.045,.07) * exp(-y*2.));
          float m = max(dot(v, moonDir), 0.);
          c += vec3(.55,.65,.75) * (pow(m, 900.)*.5 + pow(m, 60.)*.075 + pow(m, 8.)*.022);
          vec2 p = v.xz / (y + .22) * 1.6 + time * .006;
          float cl = smoothstep(.48, .85, fbm(p)) * smoothstep(.02, .25, y);
          c = mix(c, vec3(.045,.058,.072) + vec3(.2,.24,.28)*pow(m, 14.), cl * .75);
          // Collines, puis lisière lointaine, noyées dans l'air de la nuit
          float az = atan(v.z, v.x), hz = v.y;
          vec2 ring = vec2(cos(az), sin(az));
          float far = .075 + .075 * n(ring * 2.3 + 9.) + .02 * n(ring * 7.), mid = .045 + .05 * n(ring * 3.7 + 31.) + .012 * n(ring * 24.) + .006 * n(ring * 90.);
          vec3 haze = vec3(.026,.040,.055) + dawn * vec3(.10,.06,.045);
          c = mix(c, haze * mix(1., .62, smoothstep(0., .13, hz)), smoothstep(.004, -.004, hz - far) * .85);
          c = mix(c, haze * mix(.85, .38, smoothstep(0., .08, hz)), smoothstep(.003, -.003, hz - mid));
          // Quelques fenêtres encore allumées au village
          vec2 cell = vec2(az, hz) * 130.; vec2 id = floor(cell);
          float lamp = step(.95, h(id + 5.)) * step(3., id.y) * step(id.y, 6.) * step(.0, sin(az * 2. + 1.)) * smoothstep(.17, .04, length(fract(cell) - .5));
          c += vec3(.85,.45,.16) * lamp * step(hz, mid - .006) * .55;
          gl_FragColor = vec4(c, 1.);
        }`,
    }));
    sky.renderOrder = -10;
    const N = 1500, pos = new Float32Array(N * 3), size = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = rand() * 6.283, y = 0.04 + rand() * 0.96, r = Math.sqrt(1 - y * y);
      pos.set([Math.cos(a) * r * 170, y * 170, Math.sin(a) * r * 170], i * 3);
      size[i] = 0.7 + rand() ** 7 * 2.6;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    sg.setAttribute('size', new THREE.BufferAttribute(size, 1));
    this.starUniforms = { time: this.time, dawn: this.skyUniforms.dawn, ratio: { value: 1 } };
    const stars = new THREE.Points(sg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, uniforms: this.starUniforms,
      vertexShader: `attribute float size; uniform float time, ratio; varying float a;
        void main(){ a = .55 + .45*sin(time*(.8+size) + position.x*3.7); a *= smoothstep(18., 52., position.y);
          gl_PointSize = size*1.5*ratio; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform float dawn; varying float a;
        void main(){ float d = length(gl_PointCoord-.5); gl_FragColor = vec4(vec3(.8,.88,1.), smoothstep(.5,.1,d)*a*(1.-dawn*.85)); }`,
    }));
    stars.renderOrder = -9;
    const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.T.moon, transparent: true, fog: false, depthWrite: false, color: new THREE.Color(0.62, 0.65, 0.68) }));
    moon.position.copy(this.moonDir).multiplyScalar(165);
    moon.scale.setScalar(13); // un sprite reste rond même au bord de l'écran
    moon.renderOrder = -8;
    this.skyGroup = new THREE.Group();
    this.skyGroup.add(sky, stars, moon);
    s.add(this.skyGroup);

    s.fog = new THREE.FogExp2(0x0b1319, 0.019);
    this.hemi = new THREE.HemisphereLight(0x86a3c4, 0x2a3336, NIGHT);
    this.moonLight = new THREE.DirectionalLight(0xa9c4e2, 1.35);
    this.moonLight.castShadow = true;
    const sh = this.moonLight.shadow;
    sh.mapSize.set(2048, 2048);
    Object.assign(sh.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 110 });
    sh.bias = -0.0006; sh.normalBias = 0.05;
    sh.autoUpdate = false; sh.needsUpdate = true;
    s.add(this.hemi, this.moonLight, this.moonLight.target);
  }

  // ---------------------------------------------------------------- terrain
  #ground() {
    const size = 512, span = 90, c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d'), k = size / span, P = (v) => (v + span / 2) * k;
    g.fillStyle = '#000'; g.fillRect(0, 0, size, size);
    g.lineCap = g.lineJoin = 'round';
    g.filter = 'blur(1.5px)';
    for (const { w, pts } of PATHS) {
      g.strokeStyle = '#f00'; g.lineWidth = w * k;
      g.beginPath(); pts.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](P(x), P(z))); g.stroke();
    }
    g.fillStyle = '#f00';
    g.fillRect(P(-45), P(37.6), 90 * k, 5.4 * k); // route communale
    g.fillStyle = '#0f0'; // terre nue
    g.fillRect(P(RUN.x0), P(RUN.z0 - 6), 14 * k, 12 * k);
    g.fillRect(P(HOUSE.x0 - 0.6), P(HOUSE.z0 - 0.6), 15.2 * k, 10.2 * k);
    g.fillRect(P(GARDEN.x0), P(GARDEN.z0), 10 * k, 9 * k);
    const mask = new THREE.CanvasTexture(c);
    mask.flipY = false;
    const mat = new THREE.MeshLambertMaterial({ map: this.T.grass.map, normalMap: this.T.grass.normalMap });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uMask: { value: mask }, uGravel: { value: this.T.gravel.map }, uSoil: { value: this.T.soil.map }, uGN: { value: this.T.gravel.normalMap }, uGrime: { value: this.T.grime }, uMoon: { value: this.moonDir } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position.xz;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vW; uniform sampler2D uMask, uGravel, uSoil, uGN, uGrime; uniform vec3 uMoon; vec2 gW; float wet, pool;')
        .replace('#include <map_fragment>', `
          vec4 base = texture2D(map, vMapUv);
          float macro = texture2D(map, vW * .021, 3.).g;
          base.rgb *= .85 + macro * 6.5;
          vec2 w = texture2D(uMask, vW / ${span.toFixed(1)} + .5).rg;
          float edge = texture2D(uSoil, vW * .23).r * 1.6;
          gW = smoothstep(vec2(.25), vec2(.7), w + (edge - .25) * .7 * step(.02, w));
          base = mix(base, texture2D(uSoil, vW * .3), gW.y);
          // Allée : bords terreux, galets chassés du milieu par les passages, creux humides et flaques
          vec3 gr = texture2D(uGrime, vW * .071).rgb;
          float body = smoothstep(.45, .95, w.r + (gr.b - .5) * .9);
          vec3 earth = texture2D(uSoil, vW * .37).rgb, stones = texture2D(uGravel, vW * .36).rgb * (1.05 + gr.r * .7);
          base.rgb = mix(base.rgb, mix(earth * .95, stones, .25 + .75 * body), gW.x);
          float hollow = gr.r * .7 + gr.b * .3;
          wet = gW.x * smoothstep(.47, .60, hollow); pool = gW.x * body * smoothstep(.605, .635, hollow);
          base.rgb *= 1. - .5 * wet - .42 * pool;
          diffuseColor *= base;`)
        .replace('#include <normal_fragment_maps>', `
          vec3 mapN = mix(texture2D(normalMap, vNormalMapUv).xyz, texture2D(uGN, vW * .36).xyz, max(gW.x, gW.y * .5)) * 2. - 1.;
          mapN = mix(mapN, vec3(0., 0., 1.), pool);
          normal = normalize(tbn * mapN);`)
        // Reflets de la lune, du ciel et des lampes dans l'eau
        .replace('#include <opaque_fragment>', `
          vec3 eyeDir = normalize(cameraPosition - vec3(vW.x, 0., vW.y));
          vec3 up = normalize(vec3(mapN.x * .35 * (1. - pool), 1., -mapN.y * .35 * (1. - pool))), R = reflect(-eyeDir, up);
          float fres = .03 + .97 * pow(1. - max(eyeDir.y, 0.), 5.), shine = wet * .18 + pool * .82;
          vec3 sheen = vec3(.030, .046, .066) * (.6 + R.y) + vec3(.75, .86, 1.) * pow(max(dot(R, uMoon), 0.), mix(40., 900., pool)) * mix(.12, 3., pool);
          #if NUM_POINT_LIGHTS > 0
            vec3 rv = (viewMatrix * vec4(R, 0.)).xyz;
            for (int i = 0; i < NUM_POINT_LIGHTS; i++) { vec3 L = pointLights[i].position + vViewPosition; sheen += pointLights[i].color * pow(max(dot(normalize(L), rv), 0.), mix(30., 500., pool)) * mix(.02, .5, pool) / (1. + dot(L, L) * .02); }
          #endif
          outgoingLight += sheen * shine * (.12 + .3 * pool + fres);
          #include <opaque_fragment>`);
    };
    const geo = new THREE.PlaneGeometry(200, 200, 1, 1).rotateX(-Math.PI / 2);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 80, uv.getY(i) * 80);
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = true; m.userData.kind = 'ground'; this.hittable.push(m);
    this.scene.add(m);
  }

  // ---------------------------------------------------------------- clôture et portail
  #fence() {
    const { x: X, z: Z } = BOUNDS, h = 1.7, planks = [];
    const line = (axis, a0, a1, c) => {
      const n = Math.round((a1 - a0) / 0.19);
      for (let i = 0; i < n; i++) {
        const a = a0 + (i + 0.5) * ((a1 - a0) / n);
        planks.push([axis === 'x' ? a : c, axis === 'x' ? c : a, axis === 'x' ? 0 : Math.PI / 2, 0.92 + rand() * 0.14, rand()]);
      }
      for (const y of [0.45, 1.3]) {
        if (axis === 'x') this.#block('beam', (a0 + a1) / 2, y, c + 0.07, a1 - a0, 0.1, 0.07);
        else this.#block('beam', c + 0.07, y, (a0 + a1) / 2, 0.07, 0.1, a1 - a0);
      }
      const posts = Math.ceil((a1 - a0) / 2.6);
      for (let i = 0; i <= posts; i++) {
        const a = a0 + (i * (a1 - a0)) / posts;
        this.#block('beam', axis === 'x' ? a : c + 0.12, 0.95, axis === 'x' ? c + 0.12 : a, 0.14, 1.9, 0.14);
      }
      if (axis === 'x') this.solid(a0, a1, c - 0.15, c + 0.2, 0, 4); else this.solid(c - 0.15, c + 0.2, a0, a1, 0, 4);
    };
    line('x', -X, -2.4, Z); line('x', 2.4, X, Z); line('x', -X, X, -Z);
    line('z', -Z, Z, -X); line('z', -Z, Z, X);
    const shape = new THREE.Shape([[-0.075, 0], [0.075, 0], [0.075, h - 0.09], [0, h], [-0.075, h - 0.09]].map(([a, b]) => new THREE.Vector2(a, b)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.025, bevelEnabled: false });
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + 0.08, uv.getY(i) * 0.5);
    const mesh = new THREE.InstancedMesh(g, this.M.greyPlanks, planks.length);
    const o = new THREE.Object3D(), col = new THREE.Color();
    planks.forEach(([x, z, r, s, t], i) => {
      o.position.set(x, 0, z); o.rotation.set(0, r, range(-0.012, 0.012)); o.scale.set(1, s, 1); o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix); mesh.setColorAt(i, col.setScalar(0.65 + t * 0.5));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.fence = true; this.hittable.push(mesh);
    this.scene.add(mesh);

    // Piliers et portail en fer forgé
    for (const s of [-1, 1]) {
      this.#block('stone', s * 2.4, 1.15, Z, 0.75, 2.3, 0.75, { solid: true, wall: true });
      this.#block('stone', s * 2.4, 2.38, Z, 0.95, 0.16, 0.95);
      this.#put('stone', new THREE.SphereGeometry(0.24, 14, 10), s * 2.4, 2.66, Z);
    }
    const leaf = (dir) => () => {
      const parts = [], add = (geo, x, y) => { geo.translate(x * dir, y, 0); parts.push(geo.index ? geo.toNonIndexed() : geo); };
      const W = 2;
      for (const y of [0.18, 0.95, 1.7]) add(new THREE.BoxGeometry(W, 0.05, 0.04), W / 2, y);
      for (let i = 0; i <= 12; i++) {
        const x = 0.04 + (i * (W - 0.08)) / 12, top = 1.75 + Math.sin((i / 12) * Math.PI * 0.5) * 0.45;
        add(new THREE.CylinderGeometry(0.013, 0.013, top - 0.1, 6), x, top / 2 + 0.05);
        add(new THREE.ConeGeometry(0.03, 0.11, 6), x, top + 0.05);
      }
      for (let i = 0; i < 6; i++) add(new THREE.TorusGeometry(0.13, 0.01, 5, 16), 0.2 + i * 0.32, 1.13);
      return new THREE.Mesh(mergeGeometries(parts), this.M.dark);
    };
    this.#door('gateL', { x: -2, z: Z, width: 2, height: 2.3, axis: 'x', dir: 1, open: 1.45, metal: true, build: leaf(1) });
    this.#door('gateR', { x: 2, z: Z, width: 2, height: 2.3, axis: 'x', dir: -1, open: -1.45, metal: true, build: leaf(-1) });
    // Limites extérieures invisibles le long de la route
    this.solid(-10, 10, 43.4, 44, 0, 6); this.solid(-10.5, -10, 34, 44, 0, 6); this.solid(10, 10.5, 34, 44, 0, 6);
    // Boîte aux lettres
    this.#block('beam', 3.7, 0.55, 35.1, 0.1, 1.1, 0.1);
    this.#block('red', 3.7, 1.22, 35.1, 0.32, 0.28, 0.46);
  }

  // ---------------------------------------------------------------- maison
  #window(x, y, z, w, h, axis, lit, side) {
    const at = (mat, dx, dy, dw, dh, depth, out = 0) => {
      if (axis === 'x') this.#block(mat, x + dx, y + dy, z + side * out, dw, dh, depth);
      else this.#block(mat, x + side * out, y + dy, z + dx, depth, dh, dw);
    };
    at(lit ? 'litWindow' : 'darkWindow', 0, 0, w, h, 0.06);
    if (lit) this.#put('litWindow', new THREE.PlaneGeometry(w, h), axis === 'x' ? x : x + side * 0.032, y, axis === 'x' ? z + side * 0.032 : z, 0, axis === 'x' ? (side > 0 ? 0 : Math.PI) : side * Math.PI / 2);
    for (const s of [-1, 1]) {
      at('beam', (s * (w + 0.1)) / 2, 0, 0.1, h + 0.2, 0.16, 0.05);
      at('beam', 0, (s * (h + 0.1)) / 2, w + 0.2, 0.1, 0.16, 0.05);
      at('paint', s * (w / 2 + 0.1 + w / 4), 0, w / 2, h + 0.14, 0.05, 0.13); // volets
      for (const b of [-0.3, 0.3]) at('beam', s * (w / 2 + 0.1 + w / 4), b * h, w / 2 - 0.06, 0.08, 0.03, 0.165);
    }
    at('beam', 0, 0, 0.05, h, 0.09, 0.03); at('beam', 0, 0.1 * h, w, 0.05, 0.09, 0.03);
    at('stone', 0, -h / 2 - 0.16, w + 0.5, 0.12, 0.34, 0.12);
  }

  #house() {
    const r = HOUSE, H = 3.3, t = 0.3, cx = -9;
    const win = (c, w = 1.1) => ({ a: c - w / 2, b: c + w / 2, y0: 1, y1: 2.3 });
    this.#wall('plaster', 'x', r.x0, r.x1, r.z1 - t / 2, H, t, [win(-13.2), { a: -9.55, b: -8.45, y0: 0, y1: 2.25 }, win(-5)]);
    this.#wall('plaster', 'x', r.x0, r.x1, r.z0 + t / 2, H, t, [win(-13), win(-9), win(-5)]);
    this.#wall('plaster', 'z', r.z0 + t, r.z1 - t, r.x0 + t / 2, H, t, [win(-4)]);
    this.#wall('plaster', 'z', r.z0 + t, r.z1 - t, r.x1 - t / 2, H, t, [win(-5.6), win(-2)]);
    for (const [x, lit] of [[-13.2, true], [-5, false]]) this.#window(x, 1.65, r.z1 - 0.12, 1.1, 1.3, 'x', lit, 1);
    for (const x of [-13, -9, -5]) this.#window(x, 1.65, r.z0 + 0.12, 1.1, 1.3, 'x', false, -1);
    this.#window(r.x0 + 0.12, 1.65, -4, 1.1, 1.3, 'z', false, -1);
    this.#window(r.x1 - 0.12, 1.65, -5.6, 1.1, 1.3, 'z', false, 1);
    this.#window(r.x1 - 0.12, 1.65, -2, 1.1, 1.3, 'z', true, 1);
    // La maison n'est pas visitable : volume plein
    this.solid(r.x0 + 0.2, r.x1 - 0.2, r.z0 + 0.2, r.z1 - 0.2, 0, H, true);
    // Soubassement, chaînages d'angle, toiture
    for (const [x, z, w, d] of [[cx, r.z1, 14.2, 0.1], [cx, r.z0, 14.2, 0.1], [r.x0, -4, 0.1, 9.2], [r.x1, -4, 0.1, 9.2]]) {
      if (z === r.z1) { this.#block('stone', -12.85, 0.3, z, 6.5, 0.6, d); this.#block('stone', -5.15, 0.3, z, 6.5, 0.6, d); } else this.#block('stone', x, 0.3, z, w, 0.6, d);
    }
    for (const x of [r.x0, r.x1]) for (const z of [r.z0, r.z1]) for (let i = 0; i < 9; i++) this.#block('stone', x, 0.2 + i * 0.37, z, i % 2 ? 0.52 : 0.36, 0.35, i % 2 ? 0.36 : 0.52);
    this.#gable(r, H, 2.7, 0.55, 'roof', 'plaster', 'x', 0.16);
    this.#block('beam', cx, H - 0.05, r.z1 + 0.05, 14.4, 0.2, 0.14); this.#block('beam', cx, H - 0.05, r.z0 - 0.05, 14.4, 0.2, 0.14);
    for (const z of [r.z1 + 0.5, r.z0 - 0.5]) this.#put('metal', new THREE.CylinderGeometry(0.07, 0.07, 15, 8), cx, H - 0.38, z, 0, 0, Math.PI / 2);
    this.#put('metal', new THREE.CylinderGeometry(0.05, 0.05, H - 0.4, 8), r.x1 - 0.1, (H - 0.4) / 2, r.z1 + 0.28);
    this.#block('stone', -13, 5.7, -4.9, 0.9, 2.2, 0.7); this.#block('stone', -13, 6.85, -4.9, 1.1, 0.14, 0.9);
    for (const x of [-13.2, -12.8]) this.#put('terracotta', new THREE.CylinderGeometry(0.12, 0.15, 0.4, 10), x, 7.1, -4.9);
    this.smokeAt = V(-13, 7.4, -4.9);
    // Porte, perron, marquise
    this.#block('paint', -9, 1.12, r.z1 - 0.12, 1.1, 2.25, 0.08);
    for (const y of [0.65, 1.55]) for (const x of [-9.27, -8.73]) this.#block('paint', x, y, r.z1 - 0.06, 0.38, 0.7, 0.05);
    for (const s of [-1, 1]) this.#block('beam', -9 + s * 0.62, 1.15, r.z1 + 0.03, 0.14, 2.3, 0.14);
    this.#block('beam', -9, 2.35, r.z1 + 0.03, 1.4, 0.14, 0.14);
    this.#put('metal', new THREE.SphereGeometry(0.045, 10, 8), -8.6, 1.05, r.z1 - 0.03);
    this.#block('stone', -9, 0.1, r.z1 + 0.85, 2.6, 0.2, 1.7, { solid: true });
    this.#block('roof', -9, 2.95, r.z1 + 0.72, 2.6, 0.1, 1.55, { rot: [0.32, 0, 0] });
    this.tiler.slope(new THREE.Matrix4().makeRotationX(0.32).setPosition(-9, 2.95, r.z1 + 0.72), 2.6, 1.55, 0.04);
    for (const s of [-1, 1]) this.#block('beam', -9 + s * 1.15, 1.45, r.z1 + 1.35, 0.13, 2.6, 0.13, { solid: true });
    // Banc et pots
    this.#block('planks', -5.2, 0.46, r.z1 + 0.6, 1.7, 0.07, 0.45); this.#block('planks', -5.2, 0.8, r.z1 + 0.38, 1.7, 0.3, 0.06);
    for (const s of [-1, 1]) this.#block('beam', -5.2 + s * 0.7, 0.23, r.z1 + 0.6, 0.09, 0.46, 0.4);
    this.solid(-6.05, -4.35, r.z1 + 0.3, r.z1 + 0.85, 0, 0.5);
    for (const x of [-10.8, -7.2, -3.2]) this.#pot(x, r.z1 + 0.75, 0.24);
  }

  #pot(x, z, r) {
    this.#put('terracotta', new THREE.CylinderGeometry(r, r * 0.7, r * 1.7, 14, 1), x, r * 0.85, z);
    this.#put('terracotta', new THREE.TorusGeometry(r, 0.03, 6, 16), x, r * 1.66, z, Math.PI / 2);
    this.#put('soil', new THREE.CircleGeometry(r * 0.95, 14), x, r * 1.62, z, -Math.PI / 2);
    this.#tuft(x, r * 1.6, z, r * 1.6, 9, 'green');
    this.circles.push({ x, z, r: r * 1.1, h: r * 1.8 });
  }

  #tuft(x, y, z, s, n, mat) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + rand(), g = new THREE.PlaneGeometry(s * 0.3, s, 2, 6), p = g.attributes.position;
      g.translate(0, s / 2, 0);
      for (let k = 0; k < p.count; k++) { const t = Math.max(0, p.getY(k) / s), x = p.getX(k) * (0.25 + 1.1 * Math.sin(Math.PI * Math.min(1, t * 0.82 + 0.16))); p.setX(k, x); p.setZ(k, t ** 1.8 * s * 0.6 + Math.abs(x) * 0.55); p.setY(k, s * (t - t * t * t * 0.22)); if (mat === 'cabbage') { const c = p.getX(k) * 2.6; p.setXYZ(k, c, s * t * 0.72, s * (0.12 + 0.42 * Math.sin(t * 1.9)) - c * c * 3); } } // limbe plié sur sa nervure, pointe retombante
      g.computeVertexNormals();
      this.#put(mat, g, x, y, z, 0, a, 0);
    }
  }

  // ---------------------------------------------------------------- abri de jardin
  #shed() {
    const r = SHED, H = 2.5, t = 0.12, d = { a: 14.45, b: 15.55, y0: 0, y1: 2.08 };
    this.#wall('greyPlanks', 'z', r.z0, r.z1, r.x0, H, t, [d]);
    this.#wall('greyPlanks', 'z', r.z0, r.z1, r.x1, H, t);
    this.#wall('greyPlanks', 'x', r.x0, r.x1, r.z0, H, t, [{ a: 19.3, b: 20.7, y0: 1.1, y1: 1.95 }]);
    this.#wall('greyPlanks', 'x', r.x0, r.x1, r.z1, H, t);
    this.solid(19.3, 20.7, r.z0 - 0.06, r.z0 + 0.06, 1.1, 1.95);
    this.#block('glass', 20, 1.52, r.z0, 1.4, 0.85, 0.02);
    for (const s of [-1, 1]) { this.#block('beam', 20 + s * 0.72, 1.52, r.z0, 0.08, 1, 0.2); this.#block('beam', 20, 1.52 + s * 0.46, r.z0, 1.5, 0.08, 0.2); }
    this.#block('beam', 20, 1.52, r.z0, 0.04, 0.85, 0.06);
    for (const x of [r.x0, r.x1]) for (const z of [r.z0, r.z1]) this.#block('beam', x, H / 2, z, 0.2, H, 0.2);
    for (const s of [-1, 1]) this.#block('beam', r.x0, 1.05, 15 + s * 0.62, 0.2, 2.1, 0.13);
    this.#block('beam', r.x0, 2.15, 15, 0.2, 0.13, 1.4);
    this.#gable(r, H, 1.25, 0.4, 'planks', 'greyPlanks', 'x', 0.1);
    this.#block('planks', 20, 0.02, 15, 5.9, 0.06, 4.9);
    for (const x of [18.5, 20, 21.5]) this.#block('beam', x, H - 0.03, 15, 0.12, 0.14, 5);
    this.#door('shed', { x: 17, z: 14.45, width: 1.1, height: 2.06, axis: 'z', dir: 1, open: -1.75 });
    // Établi contre le mur est
    this.#block('planks', 22.4, 0.88, 15, 0.9, 0.08, 4.1); this.solid(21.95, 22.9, 12.95, 17.05, 0, 0.92);
    for (const z of [13.2, 16.8]) for (const x of [22.05, 22.75]) this.#block('beam', x, 0.44, z, 0.1, 0.86, 0.1);
    this.#block('planks', 22.4, 0.28, 15, 0.8, 0.05, 3.8);
    // Étagère nord, table sud
    for (const y of [0.35, 0.95, 1.55]) this.#block('planks', 18.3, y, 12.85, 1.5, 0.05, 0.42);
    for (const x of [17.6, 19]) this.#block('beam', x, 0.95, 12.85, 0.06, 1.9, 0.4);
    this.solid(17.55, 19.05, 12.6, 13.08, 0, 1.9);
    this.#block('planks', 20.1, 0.74, 16.95, 1.5, 0.06, 0.8); this.solid(19.35, 20.85, 16.55, 17.4, 0, 0.77);
    for (const x of [19.45, 20.75]) for (const z of [16.65, 17.25]) this.#block('beam', x, 0.36, z, 0.07, 0.72, 0.07);
    // Outils et bric-à-brac
    for (let i = 0; i < 4; i++) {
      this.#put('beam', new THREE.CylinderGeometry(0.018, 0.02, 1.5, 7), 21.2 + i * 0.22, 0.85, 12.68, 0.1, 0, range(-0.05, 0.05));
      this.#block('metal', 21.2 + i * 0.22, 0.13, 12.76, 0.18, 0.24, 0.03);
    }
    for (let i = 0; i < 5; i++) this.#put(i % 2 ? 'terracotta' : 'metal', new THREE.CylinderGeometry(0.07, 0.055, 0.15, 10), 17.8 + i * 0.25, 0.45, 12.85);
    for (let i = 0; i < 4; i++) this.#put(['red', 'metal', 'paint', 'dark'][i], new THREE.CylinderGeometry(0.075, 0.075, 0.17, 12), 17.85 + i * 0.3, 1.06, 12.85);
    this.#put('hay', new THREE.TorusGeometry(0.17, 0.035, 8, 20), 22.86, 1.8, 13.5, 0, Math.PI / 2, 0);
    this.#block('soil', 17.7, 0.2, 16.9, 0.75, 0.36, 0.5, { solid: true }); this.#block('soil', 17.75, 0.52, 16.9, 0.7, 0.3, 0.46, { rot: [0, 0.2, 0], solid: true });
    this.#shedItems();
  }

  #shedItems() {
    const g = (id, x, y, z, ry = 0) => {
      const o = new THREE.Group(); o.position.set(x, y, z); o.rotation.y = ry; this.scene.add(o); this.props[id] = o; return o;
    };
    const mesh = (parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, typeof mat === 'string' ? this.M[mat] : mat);
      m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
    };
    // Carte épinglée (sa texture est fournie par la mini-carte)
    const map = g('map', 22.92, 1.6, 15.2, -Math.PI / 2);
    this.mapMaterial = new THREE.MeshStandardMaterial({ color: 0xe8dfc4, roughness: 1 });
    mesh(map, new THREE.PlaneGeometry(0.92, 1), this.mapMaterial);
    for (const x of [-0.42, 0.42]) mesh(map, new THREE.SphereGeometry(0.016, 8, 6), 'red', x, 0.46, 0.01);
    // Lampe torche
    const torch = g('torch', 22.3, 0.97, 13.55, 0.7);
    mesh(torch, new THREE.CylinderGeometry(0.03, 0.03, 0.2, 14), 'dark', 0, 0, 0, 0, 0, Math.PI / 2);
    mesh(torch, new THREE.CylinderGeometry(0.052, 0.034, 0.08, 14), 'metal', 0.13, 0, 0, 0, 0, -Math.PI / 2);
    mesh(torch, new THREE.CircleGeometry(0.044, 14), 'paper', 0.171, 0, 0, 0, Math.PI / 2, 0);
    mesh(torch, new THREE.BoxGeometry(0.035, 0.012, 0.018), 'red', 0.02, 0.032, 0);
    // Radio
    const radio = g('radio', 22.45, 0.92, 16.3, -1.35);
    mesh(radio, new THREE.BoxGeometry(0.42, 0.25, 0.14), 'red', 0, 0.125, 0);
    mesh(radio, new THREE.CylinderGeometry(0.082, 0.082, 0.02, 20), 'dark', -0.1, 0.12, 0.072, Math.PI / 2);
    mesh(radio, new THREE.BoxGeometry(0.16, 0.05, 0.015), 'paper', 0.1, 0.19, 0.071);
    for (const x of [0.05, 0.14]) mesh(radio, new THREE.CylinderGeometry(0.022, 0.022, 0.03, 12), 'metal', x, 0.08, 0.08, Math.PI / 2);
    mesh(radio, new THREE.CylinderGeometry(0.004, 0.004, 0.5, 6), 'metal', 0.18, 0.48, 0, 0, 0, -0.25);
    this.radioLed = mesh(radio, new THREE.SphereGeometry(0.01, 8, 6), new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff5533, emissiveIntensity: 3 }), 0.185, 0.14, 0.074);
    // Boîte à objets, couvercle articulé
    const box = g('box', 22.42, 0.92, 14.4, -Math.PI / 2);
    mesh(box, this.#box(0.52, 0.22, 0.34, 'planks', 1.4), 'planks', 0, 0.11, 0);
    for (const x of [-0.2, 0.2]) mesh(box, new THREE.BoxGeometry(0.035, 0.235, 0.355), 'dark', x, 0.113, 0);
    const lid = new THREE.Group(); lid.position.set(0, 0.225, -0.17); box.add(lid);
    mesh(lid, this.#box(0.54, 0.05, 0.36, 'planks', 1.4), 'planks', 0, 0.02, 0.17);
    mesh(lid, new THREE.BoxGeometry(0.06, 0.07, 0.02), 'metal', 0, 0, 0.355);
    this.boxLid = lid;
    const mb = new THREE.Group(); mb.position.set(0, 0.23, 0); mb.visible = false; box.add(mb);
    mesh(mb, new THREE.BoxGeometry(0.13, 0.07, 0.1), 'paint'); mesh(mb, new THREE.CylinderGeometry(0.018, 0.018, 0.08, 10), 'metal', 0, 0.05, 0, 0, 0, Math.PI / 2);
    this.musicBox = mb;
    // Documents
    const docs = g('docs', 20.1, 0.775, 16.9, 0.15);
    for (let i = 0; i < 4; i++) mesh(docs, new THREE.BoxGeometry(0.21, 0.003, 0.297), 'paper', range(-0.09, 0.09), 0.003 + i * 0.004, range(-0.03, 0.03), 0, range(-0.4, 0.4), 0);
    mesh(docs, new THREE.BoxGeometry(0.25, 0.006, 0.33), new THREE.MeshStandardMaterial({ color: 0x9a7f52, roughness: 1 }), 0.2, 0.003, 0, 0, 0.12, 0);
  }

  // ---------------------------------------------------------------- serre
  #greenhouse() {
    const r = GREENHOUSE, H = 2.2, rise = 1.1, cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    const span = 2.5, ang = Math.atan2(rise, span), slope = Math.hypot(rise, span);
    for (const x of [r.x0, r.x1]) {
      this.#block('stone', x, 0.25, cz, 0.22, 0.5, 8, { solid: true });
      this.solid(x - 0.1, x + 0.1, r.z0, r.z1, 0.5, 2.4);
    }
    for (const z of [r.z0, r.z1]) for (const s of z === r.z1 ? [-1, 1] : [0]) {
      const w = s ? 1.9 : 5, x = cx + s * 1.55;
      this.#block('stone', x, 0.25, z, w, 0.5, 0.22, { solid: true });
      this.solid(x - w / 2, x + w / 2, z - 0.1, z + 0.1, 0.5, 2.4);
      this.#block('glass', x, 1.35, z, w, 1.7, 0.02);
    }
    const bay = 8 / 6; // une vitre par travée : elles se brisent une à une
    for (const x of [r.x0, r.x1]) for (let i = 0; i < 6; i++) this.#block('glass', x, 1.35, r.z0 + (i + 0.5) * bay, 0.02, 1.7, bay - 0.02);
    for (let i = 0; i <= 6; i++) {
      const z = r.z0 + (i * 8) / 6;
      for (const s of [-1, 1]) {
        this.#block('metal', cx + s * span, 1.35, z, 0.05, 1.75, 0.05);
        this.#block('metal', cx + (s * span) / 2, H + rise / 2, z, slope, 0.05, 0.05, { rot: [0, 0, -s * ang] });
      }
    }
    for (const s of [-1, 1]) {
      for (let i = 0; i < 6; i++) this.#block('glass', cx + (s * span) / 2, H + rise / 2, r.z0 + (i + 0.5) * bay, slope, 0.02, bay - 0.02, { rot: [0, 0, -s * ang] });
      this.#block('metal', cx + s * span, H, cz, 0.07, 0.07, 8);
      this.#block('metal', cx + s * 0.6, 1.1, r.z1, 0.06, 2.2, 0.06);
      this.#block('planks', cx + s * 1.7, 0.72, cz, 1.05, 0.06, 7.2);
      this.solid(cx + s * 1.7 - 0.52, cx + s * 1.7 + 0.52, cz - 3.6, cz + 3.6, 0, 0.75);
      for (const z of [-3.3, 0, 3.3]) this.#block('beam', cx + s * 1.7, 0.36, cz + z, 0.9, 0.7, 0.07);
      for (let i = 0; i < 9; i++) {
        const z = cz - 3.2 + i * 0.8, x = cx + s * 1.7 + range(-0.2, 0.2), pr = range(0.11, 0.16);
        this.#put('terracotta', new THREE.CylinderGeometry(pr, pr * 0.7, pr * 1.6, 10), x, 0.75 + pr * 0.8, z);
        this.#tuft(x, 0.74 + pr * 1.5, z, range(0.3, 0.6), 8, 'green');
        if (i % 3 === 0) for (let k = 0; k < 4; k++) this.#put('red', new THREE.SphereGeometry(0.035, 8, 6), x + range(-0.12, 0.12), 1.2 + range(0, 0.25), z + range(-0.12, 0.12));
      }
    }
    this.#block('metal', cx, H + rise, cz, 0.08, 0.08, 8);
    for (const z of [r.z0, r.z1]) this.#block('metal', cx, H, z, 5, 0.06, 0.06);
    this.#block('gravel', cx, 0.01, cz, 2.2, 0.04, 8);
  }

  // ---------------------------------------------------------------- poulailler
  #coop() {
    const r = COOP, H = 2.5, t = 0.14;
    this.#wall('redPlanks', 'x', r.x0, r.x1, r.z1, H, t, [{ a: 12.45, b: 13.55, y0: 0, y1: 2.08 }, { a: 9.9, b: 11.3, y0: 1.05, y1: 1.9 }, { a: 14.7, b: 16.1, y0: 1.05, y1: 1.9 }]);
    this.#wall('redPlanks', 'x', r.x0, r.x1, r.z0, H, t);
    this.#wall('redPlanks', 'z', r.z0, r.z1, r.x0, H, t);
    this.#wall('redPlanks', 'z', r.z0, r.z1, r.x1, H, t, [{ a: -24.8, b: -23.2, y0: 1.2, y1: 1.95 }]);
    for (const x of [10.6, 15.4]) {
      this.#wire(x, 1.475, r.z1, 1.4, 0.85, 'x'); this.solid(x - 0.7, x + 0.7, r.z1 - 0.05, r.z1 + 0.05, 1.05, 1.9);
      for (const s of [-1, 1]) { this.#block('greyPlanks', x, 1.475 + s * 0.47, r.z1, 1.6, 0.1, 0.22); this.#block('greyPlanks', x + s * 0.74, 1.475, r.z1, 0.1, 1.02, 0.22); }
    }
    this.#wire(r.x1, 1.575, -24, 1.6, 0.75, 'z'); this.solid(r.x1 - 0.05, r.x1 + 0.05, -24.8, -23.2, 1.2, 1.95);
    for (const x of [r.x0, r.x1]) for (const z of [r.z0, r.z1]) this.#block('greyPlanks', x, H / 2, z, 0.24, H, 0.24);
    for (const s of [-1, 1]) this.#block('greyPlanks', 13 + s * 0.62, 1.05, r.z1, 0.13, 2.1, 0.22);
    this.#block('greyPlanks', 13, 2.15, r.z1, 1.4, 0.14, 0.22);
    this.#gable(r, H, 1.7, 0.5, 'roof', 'redPlanks', 'x', 0.12);
    // Girouette
    this.#put('dark', new THREE.CylinderGeometry(0.02, 0.02, 0.9, 6), 13, 4.75, -24);
    this.#block('dark', 13, 4.95, -24, 0.7, 0.025, 0.025); this.#put('dark', new THREE.ConeGeometry(0.06, 0.16, 4), 13.4, 4.95, -24, 0, 0, -Math.PI / 2);
    this.#block('hay', 13, 0.015, -24, 7.8, 0.05, 5.8, { scale: 0.7 });
    for (const x of [10.6, 13, 15.4]) this.#block('beam', x, H - 0.05, -24, 0.14, 0.16, 5.9);
    this.#door('coop', { x: 12.45, z: r.z1, width: 1.1, height: 2.06, axis: 'x', dir: 1, open: 1.8, mat: 'greyPlanks' });
    // Nichoirs garnis de foin, mur du fond
    for (let i = 0; i < 5; i++) {
      const x = 10 + i * 0.75;
      this.#block('greyPlanks', x, 0.55, -26.6, 0.7, 0.05, 0.6); this.#block('greyPlanks', x, 1.13, -26.6, 0.74, 0.05, 0.64);
      this.#block('greyPlanks', x, 0.64, -26.3, 0.7, 0.16, 0.04);
      this.#put('hay', new THREE.SphereGeometry(0.3, 12, 8), x, 0.6, -26.62, 0, rand() * 3).scale(1, 1, 1);
      if (i % 2 === 0) for (let k = 0; k < 2; k++) { const e = new THREE.SphereGeometry(0.035, 10, 8); e.scale(1, 1.25, 1); this.#put('paper', e, x + k * 0.08 - 0.04, 0.91, -26.52, 0.6, k); }
    }
    for (let i = 0; i <= 5; i++) this.#block('greyPlanks', 9.63 + i * 0.75, 0.6, -26.6, 0.05, 1.12, 0.64);
    this.solid(9.6, 13.42, -26.95, -26.28, 0, 1.16);
    // Perchoirs
    for (const [y, z] of [[0.6, -25.3], [1.05, -25.9]]) this.#put('beam', new THREE.CylinderGeometry(0.035, 0.035, 2.8, 8), 15.4, y, z, 0, 0, Math.PI / 2);
    for (const x of [14.15, 16.65]) this.#block('beam', x, 0.55, -25.6, 0.07, 1.1, 0.8);
    this.solid(14.1, 16.7, -26.05, -25.2, 0, 1.1);
    // Bottes de foin
    this.#bale(15.9, 0.3, -21.75, 0); this.#bale(14.75, 0.3, -21.65, 0.06); this.#bale(15.4, 0.87, -21.7, 0.1);
    this.solid(14.2, 16.5, -22.05, -21.3, 0, 0.58); this.solid(14.9, 15.95, -22.05, -21.35, 0.58, 1.15);
    // Nid du coq
    this.roostSpot = V(10.3, 0, -23.2);
    this.#put('hay', new THREE.TorusGeometry(0.38, 0.13, 8, 20), 10.3, 0.09, -23.2, Math.PI / 2);
    this.#put('hay', new THREE.CylinderGeometry(0.4, 0.44, 0.08, 16), 10.3, 0.06, -23.2);
    // Mangeoires et abreuvoir
    this.#feeder(12, -24.6); this.#feeder(9.5, -17.6);
    this.#put('metal', new THREE.CylinderGeometry(0.15, 0.15, 0.32, 16), 14, 0.24, -23.6); this.#put('metal', new THREE.CylinderGeometry(0.25, 0.23, 0.08, 18), 14, 0.07, -23.6); this.#put('metal', new THREE.SphereGeometry(0.15, 14, 6, 0, 6.3, 0, 1.57), 14, 0.4, -23.6);
    this.circles.push({ x: 14, z: -23.6, r: 0.25, h: 0.5 });
    // Enclos grillagé
    const q = RUN, post = (x, z) => this.#put('beam', new THREE.CylinderGeometry(0.05, 0.06, 1.7, 8), x, 0.85, z);
    const side = (axis, a0, a1, c) => {
      const w = a1 - a0, m = (a0 + a1) / 2;
      this.#wire(axis === 'x' ? m : c, 0.75, axis === 'x' ? c : m, w, 1.5, axis);
      if (axis === 'x') { this.#block('beam', m, 1.52, c, w, 0.06, 0.06); this.solid(a0, a1, c - 0.06, c + 0.06, 0, 3); } else { this.#block('beam', c, 1.52, m, 0.06, 0.06, w); this.solid(c - 0.06, c + 0.06, a0, a1, 0, 3); }
      const n = Math.max(1, Math.round(w / 2));
      for (let i = 0; i <= n; i++) { const a = a0 + (w * i) / n; axis === 'x' ? post(a, c) : post(c, a); }
    };
    side('x', q.x0, 12.1, q.z1); side('x', 13.9, q.x1, q.z1); side('z', q.z0, q.z1, q.x0); side('z', q.z0, q.z1, q.x1);
    side('x', q.x0, r.x0, q.z0); side('x', r.x1, q.x1, q.z0);
    this.#block('beam', 13, 2.35, q.z1, 2.1, 0.12, 0.12);
    for (const x of [12.05, 13.95]) this.#block('beam', x, 1.2, q.z1, 0.13, 2.4, 0.13);
    this.#block('planks', 13, 2.02, q.z1 + 0.03, 1.2, 0.34, 0.04);
  }

  #wire(x, y, z, w, h, axis) {
    const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w * 5, uv.getY(i) * h * 5);
    this.#put('wire', g, x, y, z, 0, axis === 'z' ? Math.PI / 2 : 0);
  }
  #bale(x, y, z, ry) {
    this.#put('hay', this.#box(1.1, 0.56, 0.7, 'hay', 1), x, y, z, 0, ry);
    for (const s of [-0.28, 0.28]) this.#put('beam', this.#box(0.02, 0.575, 0.715, 'beam'), x + Math.cos(ry) * s, y, z - Math.sin(ry) * s, 0, ry);
  }
  #feeder(x, z) {
    this.#block('planks', x, 0.1, z, 1.1, 0.04, 0.26); this.#block('hay', x, 0.14, z, 1.02, 0.05, 0.2);
    for (const s of [-1, 1]) { this.#block('beam', x, 0.16, z + s * 0.14, 1.1, 0.14, 0.03); this.#block('beam', x + s * 0.55, 0.18, z, 0.04, 0.3, 0.32); }
    this.#put('beam', new THREE.CylinderGeometry(0.015, 0.015, 1.1, 6), x, 0.34, z, 0, 0, Math.PI / 2);
    this.solid(x - 0.55, x + 0.55, z - 0.16, z + 0.16, 0, 0.33);
  }

  // ---------------------------------------------------------------- potager, puits, verger
  #gardenProps() {
    const { x0, z0 } = GARDEN;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
      const cx = x0 + 2.4 + j * 5, cz = z0 + 1.7 + i * 2.9;
      this.#block('soil', cx, 0.16, cz, 3.7, 0.28, 1.5);
      for (const s of [-1, 1]) { this.#block('planks', cx, 0.19, cz + s * 0.78, 3.9, 0.36, 0.07); this.#block('planks', cx + s * 1.9, 0.19, cz, 0.07, 0.36, 1.6); }
      this.solid(cx - 1.95, cx + 1.95, cz - 0.82, cz + 0.82, 0, 0.36);
      for (let a = 0; a < 6; a++) for (let b = 0; b < 2; b++) {
        const x = cx - 1.55 + a * 0.62, z = cz - 0.38 + b * 0.76, kind = (i + j) % 3;
        if (kind === 0) { this.#tuft(x, 0.28, z, 0.28, 7, 'cabbage'); this.#put('cabbage', new THREE.SphereGeometry(0.11, 10, 8), x, 0.38, z); } else if (kind === 1) { this.#tuft(x, 0.28, z, 0.4, 6, 'green'); this.#put('orange', new THREE.ConeGeometry(0.035, 0.1, 8), x, 0.3, z, Math.PI); } else if (b === 0 || a % 2) { this.#tuft(x, 0.28, z, 0.5, 7, 'green'); if (a % 2) { const p = new THREE.SphereGeometry(0.17, 14, 10); p.scale(1, 0.75, 1); this.#put('orange', p, x, 0.4, z + 0.1); } }
      }
    }
    // Épouvantail
    const sx = -19.1, sz = 27.2;
    this.#block('beam', sx, 1, sz, 0.08, 2, 0.08); this.#block('beam', sx, 1.42, sz, 1.5, 0.07, 0.07);
    this.#block('cloth', sx, 1.18, sz, 0.5, 0.72, 0.24); for (const s of [-1, 1]) this.#block('cloth', sx + s * 0.45, 1.42, sz, 0.48, 0.18, 0.18);
    this.#put('hay', new THREE.SphereGeometry(0.17, 14, 10), sx, 1.78, sz); this.#put('hay', new THREE.CylinderGeometry(0.33, 0.35, 0.03, 18), sx, 1.9, sz); this.#put('hay', new THREE.CylinderGeometry(0.13, 0.18, 0.2, 14), sx, 2.0, sz);
    for (const s of [-1, 1]) this.#put('hay', new THREE.ConeGeometry(0.08, 0.2, 7), sx + s * 0.76, 1.42, sz, 0, 0, s * -1.57);
    this.circles.push({ x: sx, z: sz, r: 0.25, h: 2 });
    // Puits
    const { x, z } = WELL;
    this.#put('stone', new THREE.CylinderGeometry(1, 1.05, 0.9, 28, 1, true), x, 0.45, z); this.#put('stone', new THREE.CylinderGeometry(0.75, 0.75, 0.9, 28, 1, true).scale(-1, 1, 1), x, 0.45, z);
    this.#put('stone', new THREE.TorusGeometry(0.88, 0.15, 8, 28), x, 0.9, z, Math.PI / 2);
    this.#put('dark', new THREE.CircleGeometry(0.76, 24), x, 0.3, z, -Math.PI / 2);
    for (const s of [-1, 1]) { this.#block('beam', x + s * 0.92, 1.35, z, 0.13, 1.5, 0.13); this.#block('roof', x, 2.35, z + s * 0.42, 2.5, 0.08, 1.05, { rot: [s * 0.62, 0, 0] }); }
    this.#put('beam', new THREE.CylinderGeometry(0.08, 0.08, 1.75, 12), x, 1.65, z, 0, 0, Math.PI / 2);
    this.#put('hay', new THREE.CylinderGeometry(0.1, 0.1, 0.4, 12), x, 1.65, z, 0, 0, Math.PI / 2); this.#put('hay', new THREE.CylinderGeometry(0.012, 0.012, 0.5, 6), x, 1.36, z);
    this.#put('metal', new THREE.CylinderGeometry(0.15, 0.11, 0.25, 14, 1, true), x, 1.0, z);
    this.circles.push({ x, z, r: 1.08, h: 1.02 });
    // Tas de bois et brouette
    for (let row = 0; row < 4; row++) for (let i = 0; i < 9 - row; i++) this.#put('bark', new THREE.CylinderGeometry(0.13, 0.13, 0.9, 9), -1.45, 0.14 + row * 0.23, -7.8 + row * 0.13 + i * 0.27, 0, 0, Math.PI / 2);
    this.solid(-1.95, -0.95, -8, -5.3, 0, 0.85);
    this.#block('metal', 14.2, 0.42, 9.5, 0.7, 0.3, 1, { rot: [0.1, 0.5, 0] }); this.#put('dark', new THREE.TorusGeometry(0.17, 0.05, 8, 18), 13.88, 0.2, 8.95, 0, 0.5 + 1.57);
    for (const s of [-1, 1]) this.#block('beam', 14.45 + s * 0.27, 0.42, 9.95 - s * 0.14, 0.05, 0.05, 1.4, { rot: [0.12, 0.5, 0] });
    this.circles.push({ x: 14.2, z: 9.5, r: 0.65, h: 0.6 });
    // Caisses près du verger
    for (const [cx, cz, y] of [[-8.6, -17.5, 0.25], [-8.0, -18.1, 0.25], [-8.3, -17.8, 0.76]]) this.#block('planks', cx, y, cz, 0.6, 0.5, 0.5, { solid: true, scale: 1.2 });
    for (let i = 0; i < 9; i++) this.#put('red', new THREE.SphereGeometry(0.05, 10, 8), -8.3 + range(-0.22, 0.22), 1.04, -17.8 + range(-0.18, 0.18));
  }

  // ---------------------------------------------------------------- éclairage nocturne
  #lanterns() {
    this.lights = {};
    const glow = (x, y, z, s, color = WARM, o = 0.5) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.T.glow, color, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending }));
      sp.position.set(x, y, z); sp.scale.setScalar(s); this.scene.add(sp); this.glows.push(sp); return sp;
    };
    const point = (id, x, y, z, i, dist, color = WARM) => {
      this.lights[id] = { pos: V(x, y, z), base: i, power: 1, alive: 1, dist, color };
      this.lights[id].fixture = ['porch', 'shed', 'coop'].includes(id); // ampoule visible : elle diffuse un halo
    };
    const hang = (x, y, z) => { this.#put('dark', new THREE.ConeGeometry(0.16, 0.13, 14, 1, true), x, y + 0.1, z); this.#put('bulb', new THREE.SphereGeometry(0.055, 12, 10), x, y, z); this.#put('dark', new THREE.CylinderGeometry(0.008, 0.008, 0.4, 5), x, y + 0.34, z); };
    hang(-9, 2.35, 1.5); glow(-9, 2.33, 1.5, 1.8); point('porch', -9, 2.2, 1.6, 9, 13);
    hang(20, 2.05, 15); glow(20, 2.03, 15, 0.9, WARM, 0.35); point('shed', 20, 1.95, 15, 5.5, 8, 0xffd2a0);
    hang(13, 2.05, -24); glow(13, 2.03, -24, 0.9, WARM, 0.35); point('coop', 13, 1.95, -24, 8, 11, 0xffd2a0);
    // Bornes le long des allées. Deux seulement portent une vraie lumière, les autres un halo.
    const bollards = [[1.9, 28], [-1.7, 19.5], [8.8, 13.4], [15.5, 16.4], [2.9, 1.2], [5.6, -10.5], [11.3, -14.2], [-12.4, 18.6], [-6.5, 5.9]];
    for (const [x, z] of bollards) {
      this.#put('dark', new THREE.CylinderGeometry(0.055, 0.075, 0.62, 10), x, 0.31, z); this.#put('bulb', new THREE.CylinderGeometry(0.05, 0.05, 0.13, 10), x, 0.69, z);
      this.#put('dark', new THREE.CylinderGeometry(0.1, 0.11, 0.04, 12), x, 0.77, z);
      glow(x, 0.7, z, 1.1, WARM, 0.42);
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), new THREE.MeshBasicMaterial({ map: this.T.glow, color: WARM, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending }));
      pool.rotation.x = -Math.PI / 2; pool.position.set(x, 0.03, z); this.scene.add(pool); this.glows.push(pool);
      this.circles.push({ x, z, r: 0.1, h: 0.8 });
    }
    // Lanternes du portail
    for (const s of [-1, 1]) { this.#block('dark', s * 2.4, 1.95, 33.5, 0.18, 0.04, 0.2); this.#block('bulb', s * 2.4, 1.8, 33.5, 0.11, 0.2, 0.11); glow(s * 2.4, 1.8, 33.48, 1.3); }
    point('gate', 0, 2.3, 33, 7, 12);
    point('path', 4.6, 1.6, -9.5, 4, 9);
    // Trois lumières réelles seulement, attribuées aux sources les plus proches du joueur
    this.pool = [0, 1, 2].map(() => { const l = new THREE.PointLight(WARM, 0, 10, 1.7); this.scene.add(l); return { light: l, src: null, k: 0 }; });
  }

  // ---------------------------------------------------------------- végétation
  #trunk(h, r, branches) {
    const limb = (a, b, r0, r1) => {
      const len = a.distanceTo(b), g = new THREE.CylinderGeometry(r1, r0, len, 9, 4), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const k = 1 + Math.sin(p.getY(i) * 3 + Math.atan2(p.getZ(i), p.getX(i)) * 3) * 0.08; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
      const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * len * 0.6);
      g.translate(0, len / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize())); g.translate(a.x, a.y, a.z);
      return g.toNonIndexed();
    };
    const parts = [limb(V(0, -0.1, 0), V(0.08, h * 0.5, 0), r * 1.25, r * 0.85), limb(V(0.08, h * 0.49, 0), V(-0.05, h, 0.08), r * 0.85, r * 0.45)];
    for (const [y, x, by, z] of branches) parts.push(limb(V(0.03, y, 0), V(x, by, z), r * 0.42, r * 0.14));
    for (let i = 0; i < 5; i++) { const a = i * 1.26; parts.push(limb(V(0, 0.35, 0), V(Math.cos(a) * r * 2.6, -0.08, Math.sin(a) * r * 2.6), r * 0.45, r * 0.2)); }
    return mergeGeometries(parts);
  }

  #vegetation() {
    const leaf = foliageMaterial(this.T.leaves, 0.055, this.time, this.moonDir), bush = foliageMaterial(this.T.bushLeaves, 0.02, this.time, this.moonDir), o = new THREE.Object3D(), col = new THREE.Color();
    const instanced = (geo, mat, list, tintable) => {
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach(([x, z, s, y = 0], i) => { o.position.set(x, y, z); o.rotation.set(0, (x * 7.3 + z * 3.1) % 6.28, 0); o.scale.set(s, s * (0.92 + ((i * 37) % 17) / 100), s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); if (tintable) m.setColorAt(i, col.setHSL(0.24 + ((i * 13) % 10) * 0.006, 0.16, 0.66 + ((i * 29) % 20) * 0.013)); });
      m.castShadow = true; m.receiveShadow = true; m.computeBoundingSphere(); m.userData.kind = mat === this.M.bark ? 'wood' : mat === this.M.red ? 'apple' : 'leaves'; this.hittable.push(m); this.scene.add(m); return m;
    };
    const big = [], fruit = [], hedge = [];
    for (const [x, z, s] of [[-26, 3, 1.05], [-5, 13, 1], [9, 24, 1.1], [25, 26, 0.95], [26.5, 6, 1.05], [-27, 30, 1], [24, -14, 0.95], [1, -22, 1.1], [-26, -9, 1], [-9, 29, 0.9], [26, -29, 1]]) big.push([x, z, s]);
    // Lisière du bois, à l'extérieur de la clôture
    for (let i = 0; i < 64; i++) {
      const side = i % 4, t = range(-1, 1), d = range(4, 17);
      const [x, z] = side === 0 ? [t * 46, -BOUNDS.z - d] : side === 1 ? [BOUNDS.x + d, t * 44] : side === 2 ? [-BOUNDS.x - d, t * 44] : [t * 46, BOUNDS.z + 11 + d * 0.8];
      big.push([x, z, range(0.9, 1.5)]);
    }
    for (const [x, z] of ORCHARD) fruit.push([x, z, range(0.9, 1.1)]);
    for (const [x, z, s] of big) if (Math.abs(x) < 30 && Math.abs(z) < 34) this.circles.push({ x, z, r: 0.42 * s, h: 5 });
    for (const [x, z] of fruit) this.circles.push({ x, z, r: 0.24, h: 4 });
    instanced(this.#trunk(4.4, 0.32, [[2.4, 1.7, 4.3, 0.5], [2.8, -1.5, 4.7, 0.8], [3, 0.3, 4.9, -1.7], [3.5, -0.6, 5.6, 1.1]]), this.M.bark, big);
    instanced(canopy([[0, 5.7, 0, 1.9, 0.24], [1.8, 4.7, 0.6, 1.25, 0.13], [-1.7, 5, 0.9, 1.3, 0.13], [0.3, 4.9, -1.8, 1.25, 0.12], [0.2, 7.2, 0.2, 1.15, 0.12], [1.3, 6.3, -0.9, 1.05, 0.09], [-1.2, 6.5, -0.4, 1.1, 0.09], [0.5, 5.6, 1.7, 1.05, 0.08]], 270, 1.2), leaf, big, true);
    instanced(this.#trunk(2.2, 0.17, [[1.2, 0.9, 2.4, 0.3], [1.3, -0.8, 2.5, 0.4], [1.4, 0.1, 2.6, -0.9]]), this.M.bark, fruit);
    instanced(canopy([[0, 3.1, 0, 1.1, 0.4], [0.9, 2.55, 0.3, 0.8, 0.22], [-0.85, 2.7, -0.4, 0.8, 0.2], [0, 2.7, -0.9, 0.7, 0.18]], 170, 0.75), leaf, fruit, true);
    const apples = [];
    for (const [x, z] of fruit) for (let i = 0; i < 11; i++) { const a = rand() * 6.28, d = range(0.7, 1.35); apples.push([x + Math.cos(a) * d, z + Math.sin(a) * d, 1, range(2.1, 3.2)]); }
    instanced(new THREE.SphereGeometry(0.055, 8, 6), this.M.red, apples);

    this.trees = [...big.filter(([x, z]) => Math.abs(x) < 30 && Math.abs(z) < 34).map(([x, z, s]) => [x, z, 4.2 * s]), ...fruit.map(([x, z]) => [x, z, 2])];

    // Buissons : décor le long de la clôture, cachettes près des allées
    const spots = [[3.6, 20.5, 1.15], [4.8, 21.2, 1], [-3.8, 24.5, 1.1], [9.5, 11.4, 1.15], [10.6, 11, 1], [7.4, 2.5, 1.2], [8.3, 3.2, 1], [1.4, -5.2, 1.1], [9.2, -8.6, 1.2], [10.2, -8.1, 1], [2.6, -12.5, 1.15], [22.5, -11, 1.2], [-12, 8.2, 1.1], [-24.5, 14, 1.1], [-6.5, -12, 1.15], [22.5, 9.5, 1.1], [16.2, -11.2, 1.1]];
    for (const [x, z, s] of spots) { hedge.push([x, z, s]); this.bushes.push({ x, z, r: 1.15 * s }); }
    for (let i = 0; i < 70; i++) {
      const s = i % 4, t = range(-1, 1), [x, z] = s < 2 ? [(s ? 1 : -1) * 28.7, t * 32] : [t * 28, (s === 3 ? 1 : -1) * 32.6];
      if (Math.hypot(x, z - 34) < 5.5) continue;
      hedge.push([x, z, range(0.7, 1.15)]);
    }
    instanced(canopy([[0, 0.6, 0, 0.8, 0.5], [0.55, 0.45, 0.3, 0.55, 0.18], [-0.5, 0.42, -0.25, 0.55, 0.17], [0.1, 0.4, -0.6, 0.45, 0.15]], 120, 0.55), bush, hedge, true);
    // Lierre sur la maison et le poulailler
    const climb = (x, z, ry, w, h) => { const g = new THREE.InstancedMesh(ivy(w, h), bush, 1); g.setMatrixAt(0, new THREE.Matrix4().makeRotationY(ry).setPosition(x, 0, z)); g.setColorAt(0, col.set(0xb9c4a8)); g.castShadow = g.receiveShadow = true; g.userData.kind = 'leaves'; g.computeBoundingSphere(); this.hittable.push(g); this.scene.add(g); };
    climb(-2.95, HOUSE.z1 + 0.07, 0, 1.5, 2.9); climb(HOUSE.x0 - 0.07, -6.6, -Math.PI / 2, 2.2, 2.8); climb(COOP.x0 - 0.08, -25.6, -Math.PI / 2, 1.8, 2.3);
    // Orties : elles piquent
    for (const [x, z, r] of [[-3.6, -15.8, 1.1], [24.5, -5.5, 1.2], [6.6, 27.6, 1.1], [-15.5, 8.3, 1]]) this.nettles.push({ x, z, r });
    const net = [];
    for (const n of this.nettles) for (let i = 0; i < 26; i++) { const a = rand() * 6.28, d = Math.sqrt(rand()) * n.r; net.push([n.x + Math.cos(a) * d, n.z + Math.sin(a) * d, range(0.8, 1.3)]); }
    const cards = [];
    for (let i = 0; i < 5; i++) { const g = new THREE.PlaneGeometry(0.34, 0.24).toNonIndexed(); g.rotateX(-1.1); g.rotateY(i * 1.9); g.translate(0, 0.12 + i * 0.13, 0); cards.push(g); }
    instanced(mergeGeometries(cards), new THREE.MeshLambertMaterial({ map: this.T.bushLeaves, color: 0xb8e08a, alphaTest: 0.45, side: THREE.DoubleSide }), net);
  }

  #grass() {
    const zones = [HOUSE, SHED, GREENHOUSE, COOP, RUN, GARDEN];
    this.grass = new Meadow(this.scene, this.time, {
      x0: -30, x1: 30, z0: -34, z1: 37, tufts: 34000, trees: this.trees,
      spot: (x, z) => {
        const path = pathDistance(x, z);
        if (path < 0.05 || zones.some((r) => inside(r, x, z, 0.2)) || Math.hypot(x - WELL.x, z - WELL.z) < 1.2) return 0;
        // Rase au bord des allées, haute contre la clôture et les murs, là où la tondeuse ne passe pas
        const edge = Math.min(BOUNDS.x - Math.abs(x), Math.abs(BOUNDS.z - Math.abs(z))), wall = zones.some((r) => inside(r, x, z, 0.75));
        return Math.min(1, 0.5 + path * 0.45) * (1 + Math.max(0, 1 - edge / 2.2) * 0.8 + (wall ? 0.5 : 0));
      },
    });
  }

  #mist() {
    this.mist = [];
    for (let i = 0; i < 18; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.T.puff, color: 0x8ba4b4, transparent: true, opacity: 0.1, depthWrite: false, rotation: rand() * 0.5 }));
      s.position.set(range(-28, 28), range(0.5, 1.1), range(-30, 32)); s.scale.set(range(11, 17), range(2.6, 4), 1); s.userData = { v: range(0.12, 0.34), o: range(0.07, 0.15) };
      this.mist.push(s); this.scene.add(s);
    }
    for (let i = 0; i < 7; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.T.puff, color: 0x8d979e, transparent: true, depthWrite: false }));
      s.userData.t = i / 7; this.smoke.push(s); this.scene.add(s);
    }
  }

  // ---------------------------------------------------------------- animation
  update(dt, viewer) {
    this.time.value += dt;
    const t = this.time.value;
    this.skyGroup.position.set(viewer.x, 0, viewer.z);
    for (const d of Object.values(this.doors)) {
      if (d.t === d.target) continue;
      d.t = d.target > d.t ? Math.min(d.target, d.t + dt * 1.25) : Math.max(d.target, d.t - dt * 1.6);
      const e = d.t * d.t * (3 - 2 * d.t);
      d.pivot.rotation.y = d.base + d.angle * e;
      this.moonLight.shadow.needsUpdate = true;
    }
    if (this.doorsDirty) { for (const d of Object.values(this.doors)) d.pivot.rotation.y = d.base + d.angle * d.t; this.doorsDirty = false; }
    for (const s of this.mist) {
      s.position.x += s.userData.v * dt;
      if (s.position.x > 34) s.position.x = -34;
      // Le brouillard s'efface autour du joueur pour ne pas « claquer » à l'écran
      const d = Math.hypot(s.position.x - viewer.x, s.position.z - viewer.z);
      s.material.opacity = s.userData.o * Math.min(1, Math.max(0, (d - 5) / 8));
    }
    for (const s of this.smoke) {
      s.userData.t = (s.userData.t + dt * 0.09) % 1;
      const k = s.userData.t;
      s.position.set(this.smokeAt.x + k * 2.4 + Math.sin(t * 0.7 + k * 8) * 0.2, this.smokeAt.y + k * 4, this.smokeAt.z + k * 0.6);
      s.scale.setScalar(0.7 + k * 3); s.material.opacity = 0.3 * Math.sin(Math.PI * k) ** 0.7;
    }
    this.grass.update(viewer);
    const flick = (k) => 1 + Math.sin(t * 9.1 * k) * 0.02 + Math.sin(t * 23.7 * k) * 0.018;
    this.#assignLights(dt, viewer, flick);
    this.radioLed.material.emissiveIntensity = Math.sin(t * 4) > 0 ? 3 : 0.4;
    // Ombre de lune : la carte suit le joueur par paliers et n'est recalculée qu'au besoin
    const sx = Math.round(viewer.x / 4) * 4, sz = Math.round(viewer.z / 4) * 4;
    this.shadowClock = (this.shadowClock ?? 0) + dt;
    if (sx !== this.sx || sz !== this.sz || this.shadowClock > 0.12) {
      this.sx = sx; this.sz = sz; this.shadowClock = 0;
      this.moonLight.target.position.set(sx, 0, sz);
      this.moonLight.position.copy(this.moonDir).multiplyScalar(55).add(this.moonLight.target.position);
      this.moonLight.shadow.needsUpdate = true;
    }
  }

  #assignLights(dt, viewer, flick) {
    const near = Object.values(this.lights).sort((a, b) => a.pos.distanceToSquared(viewer) - b.pos.distanceToSquared(viewer)).slice(0, this.pool.length);
    const free = near.filter((s) => !this.pool.some((p) => p.src === s));
    this.pool.forEach((p, i) => {
      const keep = near.includes(p.src);
      p.k = Math.min(1, Math.max(0, p.k + (keep ? dt : -dt) * 2.5)); // fondu pour éviter tout saut
      if (!keep && p.k <= 0 && free.length) {
        p.src = free.shift();
        p.light.position.copy(p.src.pos); p.light.distance = p.src.dist; p.light.color.set(p.src.color);
      }
      p.light.intensity = p.src ? p.src.base * p.src.power * p.src.alive * p.k * flick(1 + i * 0.17) : 0;
    });
  }

  /** Le ciel, rendu une fois, sert de reflet aux vitres et aux métaux. */
  reflections(renderer) {
    const pm = new THREE.PMREMGenerator(renderer), stage = new THREE.Scene(), home = this.skyGroup.parent, at = this.skyGroup.position.clone();
    this.skyGroup.position.set(0, 0, 0); stage.add(this.skyGroup);
    const tone = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping;
    const map = pm.fromScene(stage, 0, 0.1, 400).texture;
    renderer.toneMapping = tone; home.add(this.skyGroup); this.skyGroup.position.copy(at); pm.dispose();
    for (const [n, k] of [['darkWindow', 1.1], ['litWindow', 1.2], ['glass', 1.6], ['metal', 1], ['dark', 1]]) Object.assign(this.M[n], { envMap: map, envMapIntensity: k, needsUpdate: true });
    Object.assign(this.M.darkWindow, { roughness: 0.16, metalness: 0.9 }); this.M.darkWindow.color.set(0x8fa6ad);
  }

  /** 0 = nuit profonde, 1 = premières lueurs. */
  setDawn(k) {
    this.skyUniforms.dawn.value = k;
    this.hemi.intensity = NIGHT + k * 0.55;
    this.scene.fog.color.setRGB(0.0033 + k * 0.022, 0.0065 + k * 0.018, 0.0095 + k * 0.02);
  }

  /** Une fenêtre s'éclaire : quelqu'un s'est levé. */
  setHouseAwake(on) {
    if (!this.wakeWindow) {
      this.wakeWindow = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.3), this.M.litWindow);
      this.wakeWindow.position.set(-5, 1.65, HOUSE.z1 - 0.085);
      this.scene.add(this.wakeWindow);
    }
    this.wakeWindow.visible = on;
    this.lights.porch.power = on ? 1.6 : 1;
  }

  resetDoors(state = {}) {
    for (const id of Object.keys(this.doors)) this.setDoor(id, !!state[id], true);
    this.doorsDirty = true;
  }

  /** Vrai si un obstacle opaque coupe le segment a-b. */
  blocked(a, b, wallsOnly = false) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    for (const o of this.boxes) {
      if (!o.enabled || (wallsOnly && !o.wall)) continue;
      let t0 = 0.001, t1 = 0.985;
      const slab = (p, d, lo, hi) => {
        if (Math.abs(d) < 1e-6) return p >= lo && p <= hi;
        const u = (lo - p) / d, v = (hi - p) / d;
        t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
        return t0 <= t1;
      };
      if (slab(a.x, dx, o.x0, o.x1) && slab(a.y, dy, o.y0, o.y1) && slab(a.z, dz, o.z0, o.z1)) return true;
    }
    return false;
  }
}
