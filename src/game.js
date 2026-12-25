// Orchestration : rendu, boucle principale, états du jeu et événements scénarisés.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { surfaceAt } from './layout.js';
import { textureSteps } from './textures.js';
import { Environment } from './environment.js';
import { Player } from './player.js';
import { SurveillanceSystem, CAMERA_CONFIG } from './camera.js';
import { createFlock, Floaters } from './chicken.js';
import { Interactions, DOCUMENTS } from './interactions.js';
import { Weapon } from './weapon.js';
import { Damage } from './damage.js';
import { AtmospherePass } from './atmosphere.js';
import { MissionManager, MISSIONS, REACTIONS, SHOT_JOURNAL } from './missions.js';
import { Minimap, planCanvas } from './minimap.js';
import { loadProgress, saveProgress, clearProgress, saveSettings, DEFAULT_SETTINGS } from './storage.js';
import { TOUCH } from './device.js';

const CLOCK_START = 4 * 60 + 5, CLOCK_RATE = 1 / 12; // minutes de jeu par seconde réelle
const RADIO_PAUSE = 30, RADIO_COOLDOWN = 75;
const QUALITY = {
  low: { ratio: TOUCH ? 1.2 : 0.8, // un téléphone a beaucoup de pixels sur un petit écran
    shadows: false, post: false, grass: 0.3, samples: 0 },
  medium: { ratio: 1.25, shadows: true, post: true, grass: 0.7, samples: 2, air: { samples: 6, steps: 6, scale: 1 / 3 } },
  high: { ratio: 2, shadows: true, post: true, grass: 1, samples: 4, air: { samples: 12, steps: 12, scale: 1 / 2 } },
};
const newStats = () => ({ time: 0, spotted: 0, alarms: 0, hens: [] });
const nextFrame = () => new Promise((r) => setTimeout(r, 0));

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, tension: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse; uniform float time, tension;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + time*7.)*43758.5453); }
    void main(){
      vec2 c = vUv - .5; float r = dot(c, c), k = r * (.004 + tension*.012);
      vec3 col = vec3(texture2D(tDiffuse, vUv - c*k).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv + c*k).b);
      float l = dot(col, vec3(.2126,.7152,.0722));
      // Vision nocturne : ombres relevées et bleutées, verts sourds, lumières chaudes intactes
      float night = 1. - smoothstep(.02, .42, l), warm = smoothstep(.0, .12, col.r - col.b);
      col = mix(col, vec3(l) * vec3(.84,1.,1.2), night * .36 * (1. - warm));
      col += (vec3(.006,.011,.019) + col * .4) * night * (1. - night * .35) * (1. - col);
      col *= 1. - smoothstep(.14, .7, r) * .42;
      col += (h(gl_FragCoord.xy) - .5) * .018;
      gl_FragColor = vec4(col, 1.);
    }`,
};

// Un projecteur éteint (la lampe torche) ne doit rien coûter : son calcul est sauté dans toutes les matières
const spot = 'getSpotLightInfo( spotLight, geometryPosition, directLight );', chunk = THREE.ShaderChunk.lights_fragment_begin, at = chunk.indexOf(spot);
const end = chunk.indexOf('RE_Direct( directLight', at), stop = chunk.indexOf(';', end) + 1;
if (at > 0 && end > at) THREE.ShaderChunk.lights_fragment_begin = `${chunk.slice(0, at)}if ( spotLight.color.r > 0. ) {\n${chunk.slice(at, stop)}\n}${chunk.slice(stop)}`;

export class Game {
  constructor(canvas, ui, audio, settings) {
    Object.assign(this, { canvas, ui, audio, settings });
    this.state = 'loading';
    this.time = 0;
    this.clock = CLOCK_START;
    this.radioCooldown = 0;
    this.resolution = 1;
    this.stats = newStats();
    this.fwd = new THREE.Vector3();
    this.timers = [];
  }

  // ------------------------------------------------------------ chargement
  async init() {
    const { ui } = this;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: this.settings.quality === 'low', powerPreference: 'high-performance' });
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV; // en ligne, cette vérification bloquerait le chargement
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, 1, 0.06, 400);
    this.scene.add(this.camera);

    const T = {};
    this.env = new Environment(this.scene, T);
    const textures = textureSteps(T, this.renderer.capabilities.getMaxAnisotropy());
    const jobs = [
      ...textures.steps.map((f) => [f, 'Peinture des matières']),
      ...this.env.steps().map((f) => [f, 'Construction de la propriété']),
      [() => { this.#composer(); this.#warmPasses(); }, 'Construction de la propriété'], // la carte graphique travaille pendant la suite
      [() => this.#populate(T), 'Réveil discret du poulailler'],
    ];
    try { await document.fonts.load('600 16px "Archivo Variable"'); } catch { /* police de secours */ }
    for (let i = 0; i < jobs.length; i++) {
      ui.loading(i / jobs.length * 0.6, jobs[i][1]);
      await nextFrame();
      jobs[i][0]();
    }
    ui.loading(0.62, 'Extinction des feux');
    await nextFrame();
    this.env.reflections(this.renderer);
    this.applySettings();
    window.addEventListener('resize', () => this.#resize());
    this.missions.reset(); this.damage.reset(); this.#resetWorld();
    // Les matières finissent de se peindre pendant que la carte graphique prépare ses programmes
    await Promise.all([textures.finish(), this.#compile((k) => ui.loading(0.65 + k * 0.3, 'Extinction des feux'))]);
    this.toMenu(true);
    this.last = performance.now();
    this.renderer.setAnimationLoop(() => this.#frame());
  }

  /** Prépare les programmes graphiques sans bloquer la page, pour la cible où la scène est vraiment dessinée. */
  async #compile(progress) {
    const { renderer, scene, camera } = this, target = renderer.getRenderTarget();
    renderer.setRenderTarget(this.air?.full ?? null);
    // Firefox n'a pas la préparation parallèle : on lance tout, la première image attendra ce qui manque
    const parallel = renderer.extensions.has('KHR_parallel_shader_compile'), ready = parallel ? renderer.compileAsync(scene, camera) : renderer.compile(scene, camera);
    renderer.setRenderTarget(target);
    if (!parallel) return;
    const list = [...renderer.info.programs], t = setInterval(() => progress(list.filter((p) => p.isReady()).length / list.length), 120);
    try { await ready; } finally { clearInterval(t); }
  }

  /** Lance la préparation des effets d'image (brume, halo, étalonnage) sans l'attendre. */
  #warmPasses() {
    if (!this.composer) return;
    const { renderer, air, bloom, grade } = this, quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    quad.geometry.deleteAttribute('normal'); // comme la surface plein écran des passes, sinon les programmes seraient refaits
    renderer.setRenderTarget(air.half);
    for (const m of [air.gather, air.blend, bloom.materialHighPassFilter, ...bloom.separableBlurMaterials, bloom.compositeMaterial, bloom.blendMaterial]) { quad.material = m; renderer.compile(quad, eye); }
    renderer.setRenderTarget(null); quad.material = grade.material; renderer.compile(quad, eye);
    quad.geometry.dispose();
  }

  #populate(T) {
    const { env, audio, ui } = this;
    this.player = new Player(this.camera, env, this.settings);
    if (this.air) this.air.player = this.player;
    this.surveillance = new SurveillanceSystem(this.scene, env, this.settings);
    this.flock = createFlock(this.scene, T);
    this.floaters = new Floaters(this.scene, T);
    this.missions = new MissionManager();
    this.minimap = new Minimap(document.getElementById('minimap'));
    this.weapon = new Weapon(this.scene, this.camera, env, T.glow);
    this.damage = new Damage(this.scene, env, this.surveillance, T, audio);
    this.interactions = new Interactions(this);
    const plan = new THREE.CanvasTexture(planCanvas(8, { theme: 'paper', labels: true, cameras: CAMERA_CONFIG }));
    plan.colorSpace = THREE.SRGBColorSpace; plan.anisotropy = 4;
    env.mapMaterial.map = plan; env.mapMaterial.color.set(0xffffff); env.mapMaterial.needsUpdate = true;

    // Boîte à musique tenue en main pendant la scène finale
    this.held = env.musicBox.clone(true);
    this.held.position.set(0.17, -0.17, -0.42); this.held.rotation.set(0.35, -0.5, 0); this.held.visible = false;
    this.camera.add(this.held);

    const p = this.player, s = this.surveillance, m = this.missions;
    p.onStep = (surface, loud) => audio.step(surface, loud);
    p.onJump = () => audio.jump();
    p.onLand = (v) => audio.land(v);
    p.onHurt = () => { audio.hurt(); ui.hurt(); };
    s.onBeep = (l) => audio.detect(l);
    s.onSpot = () => { this.stats.spotted += 1; };
    s.onResume = () => ui.toast('Caméras de nouveau actives', 'ph-security-camera');
    s.onAlarm = () => this.#alarm();
    for (const c of this.flock.all) {
      c.onCrow = () => { if (this.live) audio.crow(c.position); };
      c.onCluck = (_, scared) => { if (this.live) audio.cluck(c.position, scared); };
      c.onFlap = () => { if (this.live && Math.hypot(c.position.x - p.pos.x, c.position.z - p.pos.z) < 16) audio.flap(c.position); };
    }
    m.onStart = (mission) => {
      ui.mission(m); ui.chapter(mission.code, mission.title); ui.say(m.has('abattu') ? mission.introShot : mission.intro);
      if (m.index === 4) this.#dawnEvent();
      this.save();
    };
    m.onFact = (f) => { if (REACTIONS[f]) ui.say(REACTIONS[f]); ui.mission(m); this.save(); };
    m.onStep = (step) => { ui.mission(m); ui.toast(step.label.replace(' (J)', ''), 'ph-check'); audio.success(); };
    m.onComplete = () => {};
    ui.onLine = (who) => audio.voice(who !== 'Contrôle');
  }

  #composer() {
    const q = QUALITY[this.settings.quality];
    this.composer?.dispose(); this.air?.dispose();
    this.composer = this.air = null;
    for (const s of this.env.mist) s.visible = !q.post; // sans post-traitement, la brume reste faite de voiles
    if (!q.post) return;
    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.composer = new EffectComposer(this.renderer, target);
    this.air = new AtmospherePass(this.scene, this.camera, this.env, this.player, { ...q.air, msaa: q.samples });
    this.composer.addPass(this.air);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.42, 0.55, 0.9);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
  }

  #resize() {
    const w = window.innerWidth, h = window.innerHeight, q = QUALITY[this.settings.quality];
    const ratio = Math.min(window.devicePixelRatio || 1, q.ratio) * (q.ratio < 1 ? q.ratio : 1) * this.resolution;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    if (this.composer) { this.composer.setPixelRatio(ratio); this.composer.setSize(w, h); this.bloom.setSize(w * ratio * 0.5, h * ratio * 0.5); }
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.env.starUniforms.ratio.value = Math.max(1, ratio);
  }

  // ------------------------------------------------------------ paramètres
  setSetting(name, value) {
    this.settings[name] = value;
    saveSettings(this.settings);
    if (name === 'quality') { this.resolution = 1; this.#composer(); }
    if (name === 'adaptive' && !value) this.resolution = 1;
    this.applySettings();
  }
  resetSettings() { Object.assign(this.settings, DEFAULT_SETTINGS); saveSettings(this.settings); this.resolution = 1; this.#composer(); this.applySettings(); this.ui.fillOptions(); }

  applySettings() {
    const s = this.settings, q = QUALITY[s.quality];
    this.audio.applySettings();
    this.env.moonLight.castShadow = q.shadows;
    this.player.torch.castShadow = q.shadows;
    this.env.moonLight.shadow.needsUpdate = true;
    this.env.grass.density(q.grass);
    this.renderer.toneMappingExposure = 0.75 + (s.brightness / 100) * 1.3;
    this.camera.fov = this.state === 'menu' ? 50 : s.fov;
    this.#resize();
  }

  // ------------------------------------------------------------ états
  get live() { return this.state === 'playing' || this.state === 'cutscene'; }
  after(seconds, fn) { this.timers.push({ t: seconds, fn }); }

  #resetWorld() {
    const { env, missions: m, player: p } = this;
    this.timers = []; this.run = (this.run ?? 0) + 1;
    this.held.visible = false; this.cut = null;
    this.ui.cinematic(false); this.ui.clearLines(); this.floaters.clear();
    this.surveillance.reset();
    this.surveillance.boost = m.index === 4 ? 1.25 : 1;
    env.resetDoors({ gateL: m.index > 0 && m.index < 4, gateR: m.index > 0 && m.index < 4, shed: m.has('abri'), coop: m.index === 4 });
    env.boxLid.rotation.x = m.has('boite') ? -1.9 : 0;
    env.musicBox.visible = false;
    env.props.torch.visible = !m.has('torche');
    env.setHouseAwake(m.index === 4);
    this.dawn = m.index === 4 ? 0.25 : 0; env.setDawn(this.dawn);
    p.hasTorch = m.has('torche'); p.frozen = false;
    for (const c of this.flock.all) c.reset();
    this.weapon.reset(m.has('fusil')); this.damage.clearFx();
    for (const i of this.stats.hens) this.flock.hens[i]?.die(true);
    if (m.has('abattu')) this.flock.rooster.die(true);
    else if (m.has('berceuse')) { const r = this.flock.rooster; r.position.set(env.roostSpot.x, 0.1, env.roostSpot.z); r.sleep(); r.asleep = 1; }
    this.radioCooldown = 0; this.snore = 1; this.scare = 0;
  }

  #spawn() { const [x, z, yaw] = this.missions.current.checkpoint; this.player.spawn(x, z, yaw); }

  toMenu(first = false) {
    this.state = 'menu';
    if (document.pointerLockElement) document.exitPointerLock();
    this.missions.reset(); this.stats = newStats(); this.damage.reset();
    this.#resetWorld();
    this.player.torchOn = false;
    this.player.spawn(0, 60);
    this.camera.fov = 50; this.camera.updateProjectionMatrix();
    this.ui.capture(false);
    this.ui.setContinue(loadProgress());
    if (first) {
      // Première image dessinée derrière l'écran de chargement : le menu apparaît fluide
      this.menuTime = 0; this.last = performance.now(); this.#frame();
      const gl = this.renderer.getContext(); this.renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    }
    this.ui.show('menu');
  }

  async begin(save = null) {
    if (this.busy) return;
    this.busy = true;
    this.audio.start();
    this.lock();
    await this.ui.fade(true);
    const m = this.missions;
    if (save) {
      m.restore(save);
      this.stats = { ...newStats(), ...save.stats };
      this.clock = save.clock ?? CLOCK_START;
      this.player.health = Math.max(35, save.health ?? 100);
    } else {
      clearProgress(); m.reset();
      this.stats = newStats();
      this.clock = CLOCK_START; this.player.health = 100;
    }
    this.damage.reset();
    this.#resetWorld();
    this.#spawn();
    this.player.torchOn = false;
    this.camera.fov = this.settings.fov; this.camera.updateProjectionMatrix();
    this.state = 'playing';
    this.ui.show('play');
    m.start();
    this.#syncCapture();
    this.busy = false;
    this.ui.fade(false, 900);
  }

  async respawn(full = false) {
    if (this.busy) return;
    this.busy = true;
    if (full) this.lock();
    await this.ui.fade(true, 300);
    if (full) this.player.health = 100;
    this.#resetWorld();
    this.#spawn();
    this.state = 'playing';
    this.ui.show('play'); this.ui.mission(this.missions);
    this.#syncCapture();
    this.busy = false;
    this.ui.fade(false, 600);
  }

  save() {
    if (!this.live) return;
    const m = this.missions;
    saveProgress({ mission: m.index, facts: [...m.facts], clock: this.clock, health: Math.round(this.player.health), stats: this.stats });
  }

  pause() {
    if (!this.live && this.state !== 'reading') return;
    this.save();
    this.resumeTo = this.state === 'cutscene' ? 'cutscene' : 'playing';
    if (this.state === 'reading') this.#closed();
    this.state = 'paused';
    this.player.releaseAll();
    this.ui.capture(false);
    if (document.pointerLockElement) document.exitPointerLock();
    this.ui.show('pause');
  }
  resume() {
    if (this.state !== 'paused') return;
    this.audio.start();
    this.lock();
    this.state = this.resumeTo;
    this.ui.show('play');
    this.#syncCapture();
  }

  // Verrouillage de la souris. S'il est refusé, un message invite à recliquer et le glisser reste possible.
  lock() {
    if (this.touch) { this.touch.fullscreen(); return; }
    if (document.pointerLockElement === this.canvas) return;
    try { this.canvas.requestPointerLock()?.catch?.(() => this.#syncCapture()); } catch { this.#syncCapture(); }
  }
  get locked() { return document.pointerLockElement === this.canvas; }
  #syncCapture() { setTimeout(() => this.ui.capture(this.live && !this.locked && !this.touch), 350); }
  lockChanged() {
    if (this.locked) this.ui.capture(false);
    else if (this.live || this.state === 'reading') this.pause();
  }

  // ------------------------------------------------------------ entrées
  key(e) {
    if (e.key === 'Escape') {
      if (e.repeat) return;
      if (this.live || this.state === 'reading') this.pause();
      else if (['options', 'controls', 'confirm'].includes(this.ui.screen)) this.ui.back();
      else if (this.state === 'paused') this.resume();
      return;
    }
    if (this.state === 'reading') {
      const a = this.player.press(e); this.player.releaseAll();
      if (!e.repeat && ['use', 'journal', 'enter'].includes(a)) { e.preventDefault(); this.closeReader(); }
      return;
    }
    if (!this.live) return;
    if (e.repeat) { e.preventDefault(); return; }
    const a = this.player.press(e);
    if (a) e.preventDefault();
    this.act(a);
  }

  /** Une action du joueur, venue du clavier ou de l'écran tactile. */
  act(a) {
    if (this.state !== 'playing') return;
    if (a === 'use' && this.interactions.current) this.interactions.current.use();
    else if (a === 'torch') { this.player.torchOn = !this.player.torchOn; this.audio.torch(this.player.torchOn); } else if (a === 'crouch') this.player.toggleCrouch();
    else if (a === 'journal') this.openJournal();
    else if (a === 'weapon' && !this.player.frozen && this.weapon.toggle()) this.audio.click();
  }

  // ------------------------------------------------------------ actions
  say(lines) { if (!this.ui.queue.length && !this.ui.line) this.ui.say(lines); }
  toggleDoor(id) { const d = this.env.doors[id], open = !d.target; if (!open && this.#inDoorway(d)) return; this.env.setDoor(id, open); this.audio.door(d.pos, open, d.metal); }
  #inDoorway(d) { const p = this.player.pos, b = d.box; const hit = p.x > b.x0 - 0.4 && p.x < b.x1 + 0.4 && p.z > b.z0 - 0.4 && p.z < b.z1 + 0.4; if (hit) this.ui.toast('Dégagez le passage', 'ph-door'); return hit; }
  toggleGate() {
    const { gateL, gateR } = this.env.doors, open = !gateL.target;
    if (!open && (this.#inDoorway(gateL) || this.#inDoorway(gateR))) return;
    this.env.setDoor('gateL', open); this.env.setDoor('gateR', open);
    this.audio.door({ x: 0, z: 34 }, open, true);
  }
  tryHouse() { this.audio.locked(this.env.doors.shed.pos && { x: -9, z: 0.5 }); this.ui.toast('Fermé à clé', 'ph-lock'); this.say([['Agent Plume', 'Verrouillé. Et quelqu\'un ronfle derrière.']]); this.surveillance.addAlert(0.08); }

  examine(doc, fact, message) {
    this.audio.pickup();
    this.pendingFact = fact && !this.missions.has(fact) ? [fact, message] : null;
    const d = DOCUMENTS[doc];
    this.#read({ ...d, canvas: d.map ? planCanvas(8, { theme: 'paper', labels: true, cameras: CAMERA_CONFIG }) : null });
  }
  #read(content) { this.state = 'reading'; this.player.releaseAll(); this.ui.read(content); }
  closeReader() { this.state = 'playing'; this.ui.show('play'); this.audio.click(); this.#closed(); }
  #closed() {
    this.env.musicBox.visible = false;
    if (!this.pendingFact) return;
    const [fact, message] = this.pendingFact; this.pendingFact = null;
    const state = this.state; this.state = 'playing'; // la sauvegarde n'a lieu qu'en jeu
    if (message) this.ui.toast(message, 'ph-tray-arrow-down');
    this.missions.add(fact);
    this.state = state;
  }

  openBox() {
    const first = !this.missions.has('boite');
    this.audio.door({ x: 22.4, z: 14.4 }, true);
    this.lidTarget = -1.9;
    this.env.musicBox.visible = first;
    if (first) this.player.health = 100;
    this.player.frozen = true;
    this.after(first ? 0.9 : 0.2, () => { this.player.frozen = false; this.examine('box', 'boite', 'Boîte à musique ajoutée'); });
  }
  takeTorch() { this.env.props.torch.visible = false; this.player.hasTorch = true; this.player.torchOn = true; this.missions.add('torche'); this.examine('torch'); this.ui.toast('Lampe torche ajoutée', 'ph-flashlight'); }

  takeRifle() {
    this.weapon.take(); this.audio.pickup();
    this.ui.toast(TOUCH ? 'AH416 ajouté : bouton viseur pour tirer' : 'AH416 ajouté : clic gauche pour tirer, R pour ranger', 'ph-crosshair');
    this.missions.add('fusil');
  }

  /** Clic gauche, fusil en main : une cartouche par clic, puis rechargement automatique. */
  fire() {
    const w = this.weapon, p = this.player, { rooster: r, hens, all } = this.flock;
    if (this.state !== 'playing' || p.frozen || !w.ready) return;
    w.discharge(); this.audio.shot();
    if (w.ammo <= 0) { w.reload(); this.after(0.35, () => this.audio.reload()); }
    const hit = this.damage.shoot(this.camera.position, p.forward(), all), b = hit.bird, fresh = b && !b.dead;
    p.pitch = Math.min(1.5, p.pitch + 0.018);
    if (hit.camera) this.ui.toast(`${hit.camera.name} détruite`, 'ph-security-camera');
    if (hit.radio) this.ui.toast('Radio hors service', 'ph-radio');
    if (hit.light) this.ui.toast('Lampe brisée', 'ph-lightbulb');
    if (fresh) b.die();
    for (const c of all) if (!c.dead && c.position.distanceTo(p.pos) < 25) c.startle(p.pos);
    this.scare = 9;
    if (fresh && b === r) {
      this.ui.clearLines();
      this.ui.toast('Caruso est mort', 'ph-crosshair');
      this.missions.shot(); this.save();
      return;
    }
    this.surveillance.addAlert(0.08);
    if (fresh) {
      this.stats.hens.push(hens.indexOf(b));
      this.ui.toast(`Poule abattue (${this.stats.hens.length} sur ${hens.length})`, 'ph-crosshair');
      if (this.stats.hens.length === 1) this.say([['Contrôle', 'Agent Plume, les poules n\'étaient pas dans l\'ordre de mission.']]);
      this.save();
    }
  }

  useRadio() {
    const pos = this.env.props.radio.position;
    if (this.damage.radio) { this.audio.locked(pos); this.say([['Agent Plume', 'Elle a pris une balle. Plus rien.']]); return; }
    this.audio.radio(pos);
    if (this.radioCooldown > 0) { this.say([['Radio', this.surveillance.pause > 0 ? 'Caméras en veille. Profitez-en.' : `Ligne occupée. Rappelez dans ${Math.ceil(this.radioCooldown)} secondes.`]]); return; }
    this.radioCooldown = RADIO_COOLDOWN;
    this.surveillance.setPause(RADIO_PAUSE);
    this.ui.toast(`Caméras en veille pendant ${RADIO_PAUSE} secondes`, 'ph-radio');
    this.say([['Radio', 'Ici la météo marine. Avis de grand calme sur toutes les caméras.']]);
  }

  openJournal() {
    const m = this.missions;
    const shot = m.has('abattu');
    const entries = MISSIONS.slice(0, shot ? 3 : m.index).filter((x) => !shot || x.steps.every((s) => m.stepState(s).done)).map((x) => ({ head: `${x.code} : ${x.title}`, body: x.journal }));
    if (shot) entries.push(SHOT_JOURNAL);
    if (m.has('berceuse') && m.index === 3) { entries.push({ head: `${m.current.code} : ${m.current.title}`, body: m.current.journal }); this.pendingFact = ['journal', 'Journal mis à jour']; } else {
      const left = m.current.steps.filter((s) => !m.stepState(s).done).map((s) => s.label.replace(' (J)', '')).join(', ');
      entries.push({ head: `${m.current.code} : ${m.current.title}`, body: left ? `En cours. Reste à faire : ${left}.` : 'Terminé.' });
    }
    this.audio.pickup();
    this.#read({ title: 'Journal de mission', entries: entries.reverse(), canvas: m.has('carte') ? planCanvas(8, { theme: 'paper', labels: true, cameras: CAMERA_CONFIG }) : null });
  }

  /** Résolution de l'objectif : une berceuse, et Caruso va se coucher. */
  lullaby() {
    const r = this.flock.rooster, m = this.missions;
    if (m.index < 3) { this.say([['Agent Plume', m.has('boite') ? 'Pas encore. Finissons d\'abord la reconnaissance.' : 'Belle bête. Il me faut le matériel de l\'abri.']]); return; }
    this.state = 'cutscene';
    this.player.frozen = true; this.player.releaseAll(); this.player.torchOn = false;
    this.surveillance.reset();
    this.ui.clearLines(); this.ui.cinematic(true);
    this.held.visible = true;
    this.audio.lullaby(null);
    r.walkTo(this.env.roostSpot.x, this.env.roostSpot.z);
    this.cut = { t: 0, note: 0.5 };
  }
  #cutscene(dt) {
    const c = this.cut, r = this.flock.rooster, p = this.player;
    c.t += dt; c.note -= dt;
    // Le regard accompagne le coq
    const dx = r.position.x - p.pos.x, dz = r.position.z - p.pos.z, d = Math.max(0.5, Math.hypot(dx, dz));
    const yaw = Math.atan2(-dx, -dz), k = 1 - Math.exp(-2.6 * dt);
    p.yaw += Math.atan2(Math.sin(yaw - p.yaw), Math.cos(yaw - p.yaw)) * k;
    p.pitch += (Math.atan2(0.42 - p.eye, d) + 0.03 - p.pitch) * k;
    this.camera.fov += ((d > 1.6 ? 42 : 56) - this.camera.fov) * (1 - Math.exp(-1.2 * dt)); this.camera.updateProjectionMatrix();
    this.held.children[1].rotation.x += dt * 5;
    if (c.t < 6.6 && c.note <= 0) { c.note = 0.45; const v = this.held.getWorldPosition(new THREE.Vector3()); v.y += 0.08; this.floaters.emit(Math.random() < 0.5 ? '♪' : '♫', v, 0xf2ead8, 0.06); }
    if ((c.t > 6 || (r.arrived && c.t > 4.5)) && !r.sleeping) { r.position.x = this.env.roostSpot.x; r.position.z = this.env.roostSpot.z; r.position.y = 0.1; r.sleep(); }
    if (c.t > 10) {
      this.cut = null; this.state = 'playing'; p.frozen = false; this.held.visible = false;
      this.ui.cinematic(false);
      this.missions.add('berceuse');
      this.ui.say([['Contrôle', `J'entends... rien. Rien du tout. Consignez-le dans le journal${TOUCH ? '' : ', touche J'}.`]]);
    }
  }

  #dawnEvent() {
    const { env } = this;
    this.surveillance.boost = 1.25;
    this.after(3, () => { env.setHouseAwake(true); this.ui.toast('Lumière dans la maison', 'ph-lightbulb'); this.audio.door({ x: -9, z: 0 }, true); });
    env.setDoor('gateL', false); env.setDoor('gateR', false);
    this.dawnRise = true;
  }

  extract() {
    if (this.state !== 'playing') return;
    const m = this.missions;
    this.env.setDoor('gateL', true); this.env.setDoor('gateR', true);
    this.audio.door({ x: 0, z: 34 }, true, true);
    m.add('sortie');
    this.state = 'cutscene'; this.player.frozen = true; this.surveillance.reset(); this.surveillance.setPause(99);
    this.ui.cinematic(true); this.cut = null;
    this.after(2.2, async () => {
      const run = this.run;
      await this.ui.fade(true, 700);
      if (run !== this.run) return;
      this.state = 'ended'; clearProgress();
      if (document.pointerLockElement) document.exitPointerLock();
      this.ui.cinematic(false); this.ui.clearLines(); this.menuTime = 0; this.camera.fov = 50; this.camera.updateProjectionMatrix(); this.held.visible = false;
      const s = this.stats, shot = this.missions.has('abattu'), hens = s.hens.length, rank = shot || hens ? 'Tireur' : s.alarms ? 'Éléphant' : s.spotted > 2 ? 'Renard' : 'Fantôme';
      const mm = Math.floor(s.time / 60), ss = String(Math.floor(s.time % 60)).padStart(2, '0');
      this.ui.ending({ text: shot ? 'Le village dort enfin. Caruso ne chantera plus, et Mme Vasseur cherche encore qui a tiré.' : 'Le soleil se lève sur un village qui dort. Caruso rêve de grands opéras et chantera à une heure décente.' + (hens ? ' Mme Vasseur, elle, recompte ses poules.' : ''), stats: [['Temps', `${mm} min ${ss}`], ['Repérages', s.spotted], ['Alarmes', s.alarms], ...(hens ? [['Poules abattues', hens]] : []), ['Style', rank]] });
      this.ui.fade(false, 900);
    });
  }

  #alarm() {
    if (this.busy || this.state !== 'playing') return;
    this.stats.alarms += 1;
    this.audio.alarm();
    for (const c of this.flock.all) c.startle(this.player.pos);
    this.surveillance.reset();
    this.player.damage(34);
    this.ui.toast('Alarme déclenchée', 'ph-siren');
    if (this.player.health <= 0) { this.#fail(); return; }
    this.save();
    this.player.frozen = true;
    const run = this.run;
    this.after(0.9, async () => { if (run !== this.run) return; await this.respawn(); this.ui.say([['Contrôle', 'On vous a tiré de là de justesse. Restez hors des faisceaux.']]); });
  }

  #fail() {
    this.state = 'failed';
    this.player.health = 100;
    saveProgress({ mission: this.missions.index, facts: [...this.missions.facts], clock: this.clock, health: 100, stats: this.stats });
    this.ui.capture(false);
    if (document.pointerLockElement) document.exitPointerLock();
    this.ui.failed(this.missions.has('berceuse'));
  }

  // ------------------------------------------------------------ boucle
  #frame() {
    const now = performance.now(), raw = (now - this.last) / 1000;
    this.last = now;
    const dt = Math.min(raw, 0.05);
    this.#adapt(raw);
    this.tick(dt);
    if (this.composer) { this.grade.uniforms.time.value = this.time % 10; this.grade.uniforms.tension.value = this.live ? this.surveillance.alert : 0; this.composer.render(dt); } else this.renderer.render(this.scene, this.camera);
  }

  /** Avance la simulation d'un pas. */
  tick(dt) {
    if (this.state === 'paused' || this.state === 'reading' || this.state === 'failed' || (this.waiting && this.live)) { this.ui.capture(false); return; }
    this.time += dt;
    const { player: p, env, ui, missions: m, surveillance: s } = this;
    if (this.state === 'menu' || this.state === 'ended') this.#menuCamera(dt);
    else {
      this.stats.time += dt; this.clock += dt * CLOCK_RATE;
      this.radioCooldown = Math.max(0, this.radioCooldown - dt);
      for (const t of [...this.timers]) { t.t -= dt; if (t.t <= 0) { this.timers.splice(this.timers.indexOf(t), 1); t.fn(); } }
      if (this.cut) this.#cutscene(dt);
      p.update(dt);
      this.camera.updateMatrixWorld();
      p.forward(this.fwd);
      this.audio.setListener(p.pos.x, p.pos.z, p.yaw);
      if (this.state === 'playing') {
        m.update(dt, this.camera.position, this.fwd);
        this.interactions.update(p, this.camera.position, this.fwd);
        if (this.camera.fov !== this.settings.fov) { this.camera.fov += (this.settings.fov - this.camera.fov) * Math.min(1, dt * 5); if (Math.abs(this.camera.fov - this.settings.fov) < 0.05) this.camera.fov = this.settings.fov; this.camera.updateProjectionMatrix(); }
        this.#hazards(dt);
      }
    }
    if (this.lidTarget !== undefined) { const l = env.boxLid.rotation; l.x += (this.lidTarget - l.x) * Math.min(1, dt * 5); if (Math.abs(l.x - this.lidTarget) < 0.01) this.lidTarget = undefined; }
    if (this.dawnRise && this.live && this.dawn < 0.85) { this.dawn = Math.min(0.85, this.dawn + dt / 110); env.setDawn(this.dawn); }
    s.update(dt, this.state === 'playing' && !p.frozen ? p : null);
    const viewer = this.live ? p.pos : this.camera.position;
    for (const c of this.flock.all) c.update(dt, viewer, this.flock.all);
    this.floaters.update(dt);
    this.damage.update(dt);
    this.weapon.update(dt, this.live && !this.cut, p.speed ?? 0, p.bob, ['wood', 'hay'].includes(surfaceAt(p.pos.x, p.pos.z)) ? 1 : p.torchOn ? 0.35 : 0);
    env.update(dt, this.camera.position);
    this.audio.update(this.live ? s.alert : 0);
    if (!this.live) return;
    this.#ambientAnimals(dt);
    ui.updateLines(dt);
    const spots = this.state === 'playing' ? m.spots().map((x) => (x.rooster ? { ...x, x: this.flock.rooster.position.x, y: 0.85, z: this.flock.rooster.position.z } : x)) : [];
    ui.drawMarkers(spots, this.camera, p.pos, m.progress);
    const mins = Math.floor(this.clock);
    ui.hud({
      health: p.health, stamina: p.stamina, winded: p.winded, alert: s.alert, seen: s.seen, torch: p.torchOn, hasTorch: p.hasTorch, pause: s.pause,
      clock: `${String(Math.floor(mins / 60) % 24).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`,
      prompt: this.state === 'playing' && !p.frozen ? this.interactions.current?.label() : null,
      rifle: this.weapon.owned ? (this.weapon.drawn ? this.weapon.reloading > 0 ? 'Rechargement' : `AH416 ${this.weapon.ammo}` : 'AH416 rangé') : '', armed: this.weapon.drawn, ammo: this.weapon.reloading > 0 ? '' : this.weapon.ammo, crouching: p.crouching,
      stance: p.hidden ? 'Caché' : p.crouching ? 'Accroupi' : '',
    });
    this.mapTick = (this.mapTick ?? 0) + 1;
    if (this.mapTick % 2 === 0) this.minimap.draw(p.pos, p.yaw, { known: m.has('carte'), spots: spots.filter((x) => !x.near), cameras: s.cameras, rooster: m.has('poulailler') ? this.flock.rooster.position : null, time: this.time });
  }

  #hazards(dt) {
    const p = this.player, r = this.flock.rooster;
    if (p.inNettles && (p.speed ?? 0) > 0.3) {
      this.sting = (this.sting ?? 0) - dt;
      if (this.sting <= 0) { this.sting = 1.1; p.damage(4); this.ui.toast('Aïe, des orties', 'ph-plant'); }
    }
    // Caruso réagit au vacarme et à la lampe braquée sur lui
    this.scare = Math.max(0, this.scare - dt);
    const v = r.position.clone().sub(p.pos), d = v.length();
    if (!r.sleeping && this.scare <= 0) {
      if (p.noise > 0.75 && d < 8) {
        this.scare = 9; r.startle(p.pos);
        for (const h of this.flock.hens) if (h.position.distanceTo(p.pos) < 7) h.startle(p.pos);
        this.after(0.8, () => r.crow());
        this.surveillance.addAlert(0.25); this.ui.toast('Vous avez effrayé Caruso', 'ph-warning');
      } else if (p.torchOn && d < 5 && v.setY(0.3 - p.eye).normalize().dot(this.fwd) > 0.96) {
        this.glare = (this.glare ?? 0) + dt;
        if (this.glare > 1.6) { this.glare = 0; this.scare = 7; r.flap(); this.audio.cluck(r.position, true); this.surveillance.addAlert(0.1); this.ui.toast('La lampe agace Caruso', 'ph-flashlight'); }
      } else this.glare = 0;
    }
    if (p.health <= 0) this.#fail();
  }

  #ambientAnimals(dt) {
    const r = this.flock.rooster;
    this.snore -= dt;
    if (r.sleeping && !r.dead && this.snore <= 0) {
      this.snore = 2.4;
      const v = r.position.clone(); v.y += 0.42;
      this.floaters.emit('Z', v, 0xcfe0e8, 0.1); this.audio.snore(r.position);
    }
  }

  #menuCamera(dt) {
    this.menuTime = (this.menuTime ?? 0) + dt;
    const t = this.menuTime, still = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1, narrow = this.camera.aspect < 0.8;
    this.camera.position.set(6.2 + Math.sin(t * 0.07) * 0.7 * still, 1.75 + Math.sin(t * 0.11) * 0.12 * still, -9.2 + Math.cos(t * 0.05) * 0.5 * still);
    this.camera.lookAt((narrow ? 12.5 : 7.4) + Math.sin(t * 0.06) * 0.4 * still, narrow ? 3.2 : 3.9, -24);
  }

  /** Baisse la résolution interne si la machine peine, puis la remonte prudemment. */
  #adapt(raw) {
    if (!this.settings.adaptive || raw > 0.4 || document.hidden) return;
    this.acc = (this.acc ?? 0) + raw; this.frames = (this.frames ?? 0) + 1;
    if (this.acc < 1.5) return;
    const fps = this.frames / this.acc;
    this.acc = this.frames = 0; this.fps = fps;
    if (fps < 40 && this.resolution > 0.5) { this.resolution = Math.max(0.5, this.resolution * 0.85); this.upAt = this.time + 25; this.#resize(); } else if (fps > 57 && this.resolution < 1 && this.time > (this.upAt ?? 0)) { this.resolution = Math.min(1, this.resolution * 1.1); this.upAt = this.time + 25; this.#resize(); }
  }
}
