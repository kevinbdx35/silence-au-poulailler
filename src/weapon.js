// Fusil AH416 caché au potager : tenue en main, chargeur, recul.
import * as THREE from 'three';
import { buildRifle } from './rifle.js';

export const MAGAZINE = 30;
const COOLDOWN = 0.11, RELOAD = 1.5;
const REST = { x: 0.2, y: -0.23, z: -0.46 };

export class Weapon {
  constructor(scene, camera, env, glow) {
    this.model = buildRifle(true);
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xffd08a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.flash.position.set(0, 0.06, -0.6); this.flash.scale.setScalar(0.34);
    this.model.add(this.flash);
    camera.add(this.model);
    // Exemplaire posé contre l'épouvantail
    this.prop = env.props.rifle = buildRifle();
    this.prop.position.set(-18.62, 0.34, 26.86); this.prop.rotation.set(1.36, 0.5, 0, 'YXZ');
    scene.add(this.prop);
    this.reset(false);
  }

  reset(owned) {
    this.owned = owned; this.drawn = false; this.ammo = MAGAZINE;
    this.cooldown = this.kick = this.raise = this.reloading = 0;
    this.prop.visible = !owned; this.model.visible = this.flash.visible = false;
  }
  take() { this.owned = this.drawn = true; this.prop.visible = false; }
  toggle() { if (this.owned) this.drawn = !this.drawn; return this.owned; }
  get ready() { return this.owned && this.drawn && this.cooldown <= 0 && this.reloading <= 0; }

  /** Consomme une cartouche : recul et flamme. La balle elle-même est suivie par damage.js. */
  discharge() { this.ammo -= 1; this.cooldown = COOLDOWN; this.kick = 1; this.flash.material.rotation = Math.random() * 6.28; }
  reload() { if (this.reloading <= 0) this.reloading = RELOAD; }

  /** lit : 0 sous la lune, 1 sous une lampe. */
  update(dt, visible, speed, bob, lit = 0) {
    const u = this.model.userData.uniforms; u.lit.value += (lit - u.lit.value) * Math.min(1, dt * 4); u.flash.value = this.flash.visible ? 1 : 0;
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.reloading > 0 && this.drawn) { this.reloading -= dt; if (this.reloading <= 0) this.ammo = MAGAZINE; }
    this.kick *= Math.exp(-13 * dt);
    this.raise += ((this.drawn && visible ? (this.reloading > 0.25 ? 0.45 : 1) : 0) - this.raise) * (1 - Math.exp(-14 * dt));
    this.model.visible = visible && this.raise > 0.03;
    this.flash.visible = this.cooldown > COOLDOWN - 0.045;
    const sway = Math.min(1, speed / 5) * 0.012, low = 1 - this.raise;
    this.model.position.set(REST.x + Math.cos(bob) * sway, REST.y - low * 0.35 + Math.abs(Math.sin(bob)) * sway, REST.z + this.kick * 0.06);
    this.model.rotation.set(this.kick * 0.07 - low * 0.7, 0.05, 0);
  }
}
