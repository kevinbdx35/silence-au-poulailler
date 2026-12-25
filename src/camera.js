// Caméras de surveillance fictives : rotation, cône de détection visible et jauge d'alerte.
import * as THREE from 'three';

/** Configuration : angles en degrés, 0 = sud, 90 = est. sweep = amplitude, speed = vitesse de balayage. */
export const CAMERA_CONFIG = [
  { id: 'allee', name: 'Caméra de l\'allée', x: 4.2, z: 9.2, h: 4, heading: -20, sweep: 52, speed: 0.34, tilt: 27, fov: 20, range: 12.5, active: true },
  { id: 'cour', name: 'Caméra de la cour', x: -1.7, z: 0.8, h: 3.5, heading: 105, sweep: 50, speed: 0.4, tilt: 23, fov: 20, range: 12, active: true, onWall: true },
  { id: 'enclos', name: 'Caméra de l\'enclos', x: 8, z: -13.2, h: 3.8, heading: 80, sweep: 62, speed: 0.44, tilt: 27, fov: 21, range: 11.5, active: true },
];

const GLASS = new THREE.Color(0xbfe0ea), ALERT = new THREE.Color(0xff4a30);

export class SurveillanceCamera {
  constructor(cfg, scene, env) {
    Object.assign(this, cfg);
    this.phase = cfg.x;
    this.heat = 0;
    this.seeing = false;
    this.dir = new THREE.Vector3();
    const M = env.M;
    const root = (this.root = new THREE.Group());
    root.position.set(cfg.x, 0, cfg.z);
    const mesh = (parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; parent.add(m); return m;
    };
    if (cfg.onWall) mesh(root, new THREE.BoxGeometry(0.5, 0.06, 0.06), M.dark, -0.2, cfg.h + 0.16, 0);
    else {
      mesh(root, new THREE.CylinderGeometry(0.055, 0.085, cfg.h + 0.2, 12), M.metal, 0, cfg.h / 2 + 0.1, 0);
      mesh(root, new THREE.CylinderGeometry(0.2, 0.22, 0.1, 14), M.dark, 0, 0.05, 0);
      env.circles.push({ x: cfg.x, z: cfg.z, r: 0.12, h: 4 });
    }
    this.head = new THREE.Group();
    this.head.position.y = cfg.h;
    this.head.rotation.order = 'YXZ';
    root.add(this.head);
    const white = new THREE.MeshStandardMaterial({ color: 0xaab2b2, roughness: 0.5, metalness: 0.2 });
    mesh(this.head, new THREE.BoxGeometry(0.17, 0.15, 0.4), white, 0, 0, 0.05);
    mesh(this.head, new THREE.BoxGeometry(0.22, 0.02, 0.5), white, 0, 0.09, 0.1);
    mesh(this.head, new THREE.CylinderGeometry(0.062, 0.062, 0.07, 16), M.dark, 0, 0, 0.27, Math.PI / 2);
    this.lens = mesh(this.head, new THREE.CircleGeometry(0.045, 16), new THREE.MeshStandardMaterial({ color: 0x050808, emissive: 0xbfe0ea, emissiveIntensity: 1, roughness: 0.1 }), 0, 0, 0.307);
    this.led = mesh(this.head, new THREE.SphereGeometry(0.02, 8, 6), new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xff4a30, emissiveIntensity: 4 }), 0.06, 0.05, 0.255);

    const rad = Math.tan(THREE.MathUtils.degToRad(cfg.fov)) * cfg.range;
    const cone = new THREE.ConeGeometry(rad, cfg.range, 40, 1, true).translate(0, -cfg.range / 2, 0).rotateX(-Math.PI / 2);
    this.uniforms = { color: { value: GLASS.clone() }, power: { value: 1 }, range: { value: cfg.range }, time: { value: 0 } };
    this.cone = new THREE.Mesh(cone, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: this.uniforms,
      vertexShader: 'varying float k; varying vec3 n, e; uniform float range; void main(){ k = position.z / range; vec4 p = modelViewMatrix*vec4(position,1.); n = normalMatrix*normal; e = -p.xyz; gl_Position = projectionMatrix*p; }',
      fragmentShader: `varying float k; varying vec3 n, e; uniform vec3 color; uniform float power, time;
        void main(){ float f = pow(abs(dot(normalize(n), normalize(e))), .7);
          float scan = .82 + .18*sin(k*46. - time*5.); float a = power*(.34*(1.-k*.62) + .12*smoothstep(.94,1.,k))*(.35+.65*f)*scan;
          a *= mix(.5, 1., smoothstep(1., 7., length(e))); // vu de l'intérieur, le faisceau ne voile pas l'écran
          gl_FragColor = vec4(color*a, a); }`,
    }));
    this.cone.renderOrder = 5;
    this.cone.raycast = () => {}; // un faisceau n'arrête pas les balles
    this.broken = false;
    this.head.add(this.cone);
    scene.add(root);
    this.eye = new THREE.Vector3(cfg.x, cfg.h, cfg.z);
    this.update(0, 1, null);
  }

  update(dt, speedFactor, player, env) {
    if (this.active) this.phase += dt * this.speed * speedFactor * (this.seeing ? 0.55 : 1); // s'attarde sur une cible
    const yaw = THREE.MathUtils.degToRad(this.heading + Math.sin(this.phase) * this.sweep);
    const pitch = THREE.MathUtils.degToRad(this.active ? this.tilt : 62);
    this.yaw = yaw;
    this.head.rotation.y = yaw;
    this.head.rotation.x += (pitch - this.head.rotation.x) * (dt ? Math.min(1, dt * 3) : 1);
    const p = this.head.rotation.x;
    this.dir.set(Math.sin(yaw) * Math.cos(p), -Math.sin(p), Math.cos(yaw) * Math.cos(p));
    this.seeing = false;
    let rate = 0;
    if (this.active && player) {
      const v = player.chest.clone().sub(this.eye), d = v.length();
      if (d < this.range && v.dot(this.dir) / d > Math.cos(THREE.MathUtils.degToRad(this.fov)) && !env.blocked(this.eye, player.chest)) {
        this.seeing = true;
        rate = (0.46 - 0.24 * (d / this.range)) * (player.running ? 1.4 : 1) * (player.crouching ? 0.6 : 1) * (player.torchOn ? 1.25 : 1) * (player.hidden ? 0.08 : 1);
      }
    }
    this.heat += ((this.seeing ? 1 : 0) - this.heat) * Math.min(1, dt * 8);
    this.uniforms.time.value += dt;
    this.uniforms.color.value.lerpColors(GLASS, ALERT, this.heat);
    this.uniforms.power.value += ((this.active ? 1 + this.heat * 0.4 : 0) - this.uniforms.power.value) * (dt ? Math.min(1, dt * 5) : 1);
    this.led.material.emissiveIntensity = this.active ? (this.heat > 0.3 && Math.sin(this.uniforms.time.value * 22) < 0 ? 0.4 : 4) : 0;
    this.lens.material.emissiveIntensity = this.active ? 1 : 0;
    this.lens.material.emissive.copy(this.uniforms.color.value);
    return rate;
  }
}

export class SurveillanceSystem {
  constructor(scene, env, settings) {
    this.env = env;
    this.settings = settings;
    this.cameras = CAMERA_CONFIG.map((c) => new SurveillanceCamera(c, scene, env));
    this.alert = 0;
    this.calm = 0;
    this.pause = 0;
    this.boost = 1;
    this.beep = 0;
    this.onBeep = this.onAlarm = this.onSpot = this.onResume = () => {};
  }
  reset() { this.alert = 0; this.calm = 0; this.setPause(0); }
  /** Mécanique abstraite : la radio de mission met toutes les caméras en veille. */
  setPause(seconds) { this.pause = seconds; for (const c of this.cameras) c.active = seconds <= 0 && !c.broken; }
  addAlert(v) { this.alert = Math.min(1, this.alert + v); this.calm = 0; }

  update(dt, player) {
    if (this.pause > 0) { this.pause -= dt; if (this.pause <= 0) { this.setPause(0); this.onResume(); } }
    let rate = 0;
    for (const c of this.cameras) rate = Math.max(rate, c.update(dt, (this.settings.cameraSpeed / 100) * this.boost, player, this.env));
    this.seen = rate > 0;
    if (!player) return;
    if (rate > 0) {
      if (this.calm > 1.5 || this.alert === 0) this.onSpot();
      this.calm = 0;
      this.alert = Math.min(1, this.alert + rate * dt);
      this.beep -= dt;
      if (this.beep <= 0) { this.beep = 0.42 - this.alert * 0.32; this.onBeep(this.alert); }
    } else {
      this.calm += dt; this.beep = 0;
      if (this.calm > 1.2) this.alert = Math.max(0, this.alert - dt * 0.12);
    }
    if (this.alert >= 1) this.onAlarm();
  }
}
