// Contrôleur FPS : entrées clavier/souris, physique, endurance, bruit et lampe torche.
import * as THREE from 'three';
import { surfaceAt } from './layout.js';

const RADIUS = 0.32, STEP = 0.42, GRAVITY = 17;
const STAND = 1.68, CROUCH = 0.95;
const SPEED = { walk: 2.9, run: 5.4, crouch: 1.45 };

// La touche affichée prime, puis la position physique : ZQSD et WASD marchent sur tous les claviers.
const BY_KEY = { z: 'forward', w: 'forward', s: 'back', q: 'left', a: 'left', d: 'right', arrowup: 'forward', arrowdown: 'back', arrowleft: 'left', arrowright: 'right', ' ': 'jump', shift: 'run', e: 'use', f: 'torch', c: 'crouch', j: 'journal', r: 'weapon', enter: 'enter' };
const BY_CODE = { KeyW: 'forward', KeyS: 'back', KeyA: 'left', KeyD: 'right', Space: 'jump', ShiftLeft: 'run', ShiftRight: 'run', KeyE: 'use', KeyF: 'torch', KeyC: 'crouch', KeyJ: 'journal', KeyR: 'weapon' };
export const actionOf = (e) => BY_KEY[e.key?.toLowerCase()] ?? BY_CODE[e.code] ?? null;

export class Player {
  constructor(camera, env, settings) {
    this.camera = camera;
    this.env = env;
    this.settings = settings;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.held = new Map(); // code physique -> action
    this.stick = { x: 0, y: 0, run: false }; // joystick tactile, y vers le bas
    this.eye = STAND;
    this.yaw = this.pitch = this.bob = this.stride = 0;
    this.health = this.stamina = 100;
    this.grounded = true;
    this.crouching = false;
    this.torchOn = false;
    this.hasTorch = false;
    this.frozen = false;
    this.noise = 0;
    this.airTop = 0;
    this.hidden = false;
    this.chest = new THREE.Vector3();
    this.onStep = this.onLand = this.onJump = this.onHurt = () => {};

    this.torch = new THREE.SpotLight(0xfff0d6, 0, 26, 0.42, 0.55, 0.9);
    this.torch.castShadow = true;
    this.torch.shadow.mapSize.set(1024, 1024);
    this.torch.shadow.camera.near = 0.25;
    this.torch.shadow.bias = -0.002;
    this.torch.shadow.normalBias = 0.02;
    this.torch.map = this.#cookie();
    this.torchAim = new THREE.Vector3(0, 0, -1);
    env.scene.add(this.torch, this.torch.target);
  }

  /** Motif de réflecteur projeté par la lampe : point chaud, anneaux, légères impuretés. */
  #cookie() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256);
    const r = g.createRadialGradient(128, 128, 0, 128, 128, 126);
    for (const [k, v] of [[0, 255], [0.2, 235], [0.32, 165], [0.42, 178], [0.6, 105], [0.78, 118], [0.9, 50], [1, 0]]) r.addColorStop(k, `rgb(${v},${v},${v})`);
    g.fillStyle = r; g.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  spawn(x, z, yaw = 0) {
    this.pos.set(x, 0, z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw; this.pitch = 0;
    this.grounded = true; this.crouching = false; this.eye = STAND;
    this.stamina = 100; this.airTop = 0; this.noise = 0;
    this.held.clear();
    this.#place(0);
    this.torchAim.copy(this.forward());
  }

  press(e) { const a = actionOf(e); if (a) this.held.set(e.code || e.key, a); return a; }
  release(e) { this.held.delete(e.code || e.key); if (e.key === 'Shift') { this.held.delete('ShiftLeft'); this.held.delete('ShiftRight'); } }
  releaseAll() { this.held.clear(); Object.assign(this.stick, { x: 0, y: 0, run: false }); }
  is(a) { for (const v of this.held.values()) if (v === a) return true; return false; }

  look(dx, dy) {
    if (this.frozen) return;
    const k = 0.0004 + (this.settings.sensitivity / 100) * 0.0034;
    // Certains navigateurs émettent des sauts aberrants au verrouillage de la souris
    dx = THREE.MathUtils.clamp(dx, -220, 220); dy = THREE.MathUtils.clamp(dy, -220, 220);
    this.yaw -= dx * k;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * k * (this.settings.invertY ? -1 : 1), -1.5, 1.5);
  }

  forward(out = new THREE.Vector3()) {
    return out.set(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
  }

  damage(n) { if (n <= 0) return; this.health = Math.max(0, this.health - n); this.onHurt(n); }

  toggleCrouch() {
    if (this.crouching && !this.#headroom()) return;
    this.crouching = !this.crouching;
  }

  #headroom() {
    const { x, y, z } = this.pos;
    return !this.env.boxes.some((b) => b.enabled && x > b.x0 - 0.2 && x < b.x1 + 0.2 && z > b.z0 - 0.2 && z < b.z1 + 0.2 && b.y0 < y + STAND + 0.1 && b.y1 > y + CROUCH + 0.1);
  }

  update(dt) {
    const wish = new THREE.Vector3();
    if (!this.frozen) {
      const f = +this.is('forward') - +this.is('back') - this.stick.y, r = +this.is('right') - +this.is('left') + this.stick.x;
      wish.set(-Math.sin(this.yaw) * f + Math.cos(this.yaw) * r, 0, -Math.cos(this.yaw) * f - Math.sin(this.yaw) * r);
      if (wish.lengthSq() > 1) wish.normalize(); // le joystick permet aussi d'avancer lentement
      if (this.is('jump') && this.grounded && this.stamina > 8) {
        if (this.crouching) this.toggleCrouch();
        else { this.vel.y = 5.6; this.grounded = false; this.stamina -= 8; this.airTop = this.pos.y; this.onJump(); }
        for (const [k, v] of this.held) if (v === 'jump') this.held.delete(k);
      }
    }
    const moving = wish.lengthSq() > 0;
    if (this.stamina <= 0) this.winded = true; else if (this.stamina > 22) this.winded = false;
    this.running = moving && (this.is('run') || this.stick.run) && !this.crouching && !this.winded && !this.frozen;
    this.stamina = THREE.MathUtils.clamp(this.stamina + (this.running ? -17 : moving ? 11 : 19) * dt, 0, 100);

    const speed = this.crouching ? SPEED.crouch : this.running ? SPEED.run : SPEED.walk;
    const accel = 1 - Math.exp(-(this.grounded ? 11 : 2.4) * dt);
    this.vel.x += (wish.x * speed - this.vel.x) * accel;
    this.vel.z += (wish.z * speed - this.vel.z) * accel;

    const dist = Math.hypot(this.vel.x, this.vel.z) * dt, n = Math.max(1, Math.ceil(dist / 0.12));
    const before = this.pos.clone();
    for (let i = 0; i < n; i++) {
      this.pos.x += (this.vel.x * dt) / n;
      this.pos.z += (this.vel.z * dt) / n;
      this.#collide();
    }
    const moved = Math.hypot(this.pos.x - before.x, this.pos.z - before.z);
    this.speed = moved / Math.max(dt, 1e-4);

    // Vertical
    const floor = this.#floor();
    if (this.grounded && this.pos.y - floor > 0.05 && this.pos.y - floor <= STEP) this.pos.y += (floor - this.pos.y) * Math.min(1, dt * 14);
    else if (this.pos.y > floor + 0.001 || this.vel.y > 0) {
      this.grounded = false;
      this.vel.y -= GRAVITY * dt;
      const nextY = this.pos.y + this.vel.y * dt, ceil = this.#ceiling();
      if (this.vel.y > 0 && nextY + STAND + 0.1 > ceil) this.vel.y = 0;
      else this.pos.y = nextY;
      this.airTop = Math.max(this.airTop, this.pos.y);
      if (this.pos.y <= floor) {
        this.pos.y = floor; this.grounded = true;
        const drop = this.airTop - floor;
        this.onLand(Math.min(1, -this.vel.y / 10));
        if (drop > 2.2) this.damage((drop - 2.2) * 22);
        this.vel.y = 0; this.airTop = floor;
        this.noise = Math.max(this.noise, 0.7);
      }
    } else {
      this.pos.y += (floor - this.pos.y) * Math.min(1, dt * 18);
      this.grounded = true; this.vel.y = 0; this.airTop = this.pos.y;
    }

    // Pas : cadence et volume dépendent de l'allure
    const loud = this.crouching ? 0.12 : this.running ? 1 : 0.42;
    this.noise = Math.max(0, this.noise - dt * 2.2);
    if (this.grounded && moved > 0.0005) {
      this.stride += moved;
      const len = this.running ? 1.25 : this.crouching ? 0.75 : 0.88;
      this.bob += (moved / len) * Math.PI;
      if (this.stride > len) {
        this.stride = 0;
        const surface = surfaceAt(this.pos.x, this.pos.z, this.pos.y);
        this.noise = Math.max(this.noise, loud * (surface === 'gravel' ? 1.15 : surface === 'grass' ? 0.8 : 1));
        this.onStep(surface, loud);
      }
    }
    this.hidden = this.crouching && this.env.bushes.some((b) => Math.hypot(b.x - this.pos.x, b.z - this.pos.z) < b.r);
    this.inNettles = this.pos.y < 0.4 && this.env.nettles.some((b) => Math.hypot(b.x - this.pos.x, b.z - this.pos.z) < b.r);
    this.#place(dt);
  }

  #place(dt) {
    this.eye += ((this.crouching ? CROUCH : STAND) - this.eye) * (dt ? Math.min(1, dt * 11) : 1);
    const amp = this.settings.headBob && this.grounded ? Math.min(1, (this.speed ?? 0) / SPEED.run) : 0;
    const by = Math.abs(Math.sin(this.bob)) * 0.055 * amp, bx = Math.cos(this.bob) * 0.028 * amp;
    this.camera.position.set(this.pos.x + Math.cos(this.yaw) * bx, this.pos.y + this.eye + by, this.pos.z - Math.sin(this.yaw) * bx);
    this.camera.rotation.set(this.pitch, this.yaw, -bx * 0.12, 'YXZ');
    this.chest.set(this.pos.x, this.pos.y + this.eye * 0.75, this.pos.z);
    // La lampe suit le regard avec un léger retard, comme tenue à la main
    this.torchAim.lerp(this.forward(), dt ? 1 - Math.exp(-15 * dt) : 1).normalize();
    this.torch.position.set(this.camera.position.x + Math.cos(this.yaw) * 0.22, this.camera.position.y - 0.24, this.camera.position.z - Math.sin(this.yaw) * 0.22);
    this.torch.target.position.copy(this.torch.position).addScaledVector(this.torchAim, 6);
    const goal = this.torchOn ? (this.hasTorch ? 56 : 28) : 0;
    this.torch.intensity += (goal - this.torch.intensity) * (dt ? 1 - Math.exp(-22 * dt) : 1);
    this.torch.angle = this.hasTorch ? 0.47 : 0.36;
    this.torch.distance = this.hasTorch ? 32 : 17;
    // Toujours présente dans la scène, sinon il faudrait préparer tous les programmes graphiques en double.
    // Éteinte, les matières sautent son calcul (voir game.js) et son ombre n'est plus dessinée.
    if (this.torch.intensity < 0.5) this.torch.intensity = 0;
    this.torch.shadow.autoUpdate = this.torch.intensity > 0;
  }

  #collide() {
    const p = this.pos, head = p.y + (this.crouching ? 1.1 : STAND + 0.1);
    for (const b of this.env.boxes) {
      if (!b.enabled || b.y1 <= p.y + (this.grounded ? STEP : 0.12) || b.y0 >= head) continue;
      const cx = THREE.MathUtils.clamp(p.x, b.x0, b.x1), cz = THREE.MathUtils.clamp(p.z, b.z0, b.z1);
      let dx = p.x - cx, dz = p.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= RADIUS * RADIUS) continue;
      if (d2 > 1e-9) { const d = Math.sqrt(d2), k = (RADIUS - d) / d; p.x += dx * k; p.z += dz * k; } else {
        // Centre dans la boîte : sortie par la face la plus proche
        const out = [[p.x - b.x0, -1, 0], [b.x1 - p.x, 1, 0], [p.z - b.z0, 0, -1], [b.z1 - p.z, 0, 1]].sort((m, n) => m[0] - n[0])[0];
        p.x += out[1] * (out[0] + RADIUS); p.z += out[2] * (out[0] + RADIUS);
      }
    }
    for (const c of this.env.circles) {
      if (c.h <= p.y + (this.grounded ? STEP : 0.12)) continue;
      const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), r = c.r + RADIUS;
      if (d < r && d > 1e-5) { p.x = c.x + (dx / d) * r; p.z = c.z + (dz / d) * r; }
    }
  }

  #floor() {
    const p = this.pos, r = RADIUS * 0.7, limit = p.y + (this.grounded ? STEP : 0.12);
    let y = 0;
    for (const b of this.env.boxes) if (b.enabled && b.y1 <= limit && b.y1 > y && p.x > b.x0 - r && p.x < b.x1 + r && p.z > b.z0 - r && p.z < b.z1 + r) y = b.y1;
    for (const c of this.env.circles) if (c.h <= limit && c.h > y && Math.hypot(p.x - c.x, p.z - c.z) < c.r + r * 0.5) y = c.h;
    return y;
  }

  #ceiling() {
    const p = this.pos;
    let y = this.#indoors() ? 2.45 : 99;
    for (const b of this.env.boxes) if (b.enabled && b.y0 > p.y + 1 && b.y0 < y && p.x > b.x0 - 0.2 && p.x < b.x1 + 0.2 && p.z > b.z0 - 0.2 && p.z < b.z1 + 0.2) y = b.y0;
    return y;
  }
  #indoors() { const s = surfaceAt(this.pos.x, this.pos.z); return s === 'wood' || s === 'hay'; }
}
