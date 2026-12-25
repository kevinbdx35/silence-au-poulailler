// Interface : écrans, HUD, notifications, sous-titres et repères d'objectif.
import * as THREE from 'three';
import { MISSIONS } from './missions.js';
import { TOUCH } from './device.js';

const $ = (id) => document.getElementById(id);

export class UI {
  constructor(settings) {
    this.settings = settings;
    this.screen = 'loading';
    this.stack = [];
    this.queue = [];
    this.line = null;
    this.markers = new Map();
    this.cache = {};
    this.onAction = this.onSetting = this.onLine = this.onHover = () => {};
    document.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => this.onAction(b.dataset.act)));
    this.#options();
    // Navigation aux flèches dans les menus
    window.addEventListener('keydown', (e) => {
      if (!['ArrowDown', 'ArrowUp'].includes(e.key) || e.target.matches?.('input')) return;
      const list = [...document.querySelectorAll('.screen.on .menu button:not(:disabled)')];
      if (!list.length) return;
      e.preventDefault();
      const i = list.indexOf(document.activeElement), d = e.key === 'ArrowDown' ? 1 : -1;
      list[i < 0 ? 0 : (i + d + list.length) % list.length].focus();
    });
  }

  // ------------------------------------------------------------ écrans
  show(name, { push = false } = {}) {
    if (push) this.stack.push(this.screen); else this.stack = [];
    this.#apply(name);
  }
  back() { this.#apply(this.stack.pop() ?? 'menu'); }
  #apply(name) {
    this.screen = name;
    document.body.dataset.screen = name;
    document.querySelectorAll('.screen').forEach((s) => { const on = s.dataset.name === name; s.classList.toggle('on', on); s.inert = !on; });
    if (name !== 'play' && name !== 'reader') document.querySelector(`.screen[data-name="${name}"] button:not(:disabled)`)?.focus({ preventScroll: true });
    else document.activeElement?.blur();
    const on = document.querySelector('.screen.on');
    if (on) on.scrollTop = 0;
  }
  loading(k, text) { $('load-bar').style.transform = `scaleX(${k})`; $('load-text').textContent = text; }
  error(message) { $('error-text').textContent = message; this.show('error'); }
  setContinue(save) {
    $('btn-continue').disabled = !save;
    $('continue-info').textContent = save ? `${MISSIONS[save.mission]?.code ?? ''} : ${MISSIONS[save.mission]?.title ?? ''}` : 'Aucune partie enregistrée';
  }

  #options() {
    const form = $('options-form');
    this.form = form;
    form.addEventListener('submit', (e) => e.preventDefault());
    form.addEventListener('input', (e) => {
      const el = e.target;
      const v = el.type === 'checkbox' ? el.checked : el.type === 'range' ? Number(el.value) : el.value;
      this.onSetting(el.name, v);
      this.#output(el);
    });
    this.fillOptions();
  }
  #output(el) { if (el.type === 'range') { el.parentElement.querySelector('output').textContent = el.value + el.dataset.unit; el.style.setProperty('--v', `${((el.value - el.min) / (el.max - el.min)) * 100}%`); } }
  fillOptions() {
    for (const el of this.form.elements) {
      if (!el.name) continue;
      const v = this.settings[el.name];
      if (el.type === 'checkbox') el.checked = v; else if (el.type === 'radio') el.checked = el.value === v; else el.value = v;
      this.#output(el);
    }
  }

  // ------------------------------------------------------------ HUD
  #set(id, prop, v) { const k = id + prop; if (this.cache[k] === v) return; this.cache[k] = v; const el = $(id); if (prop === 'text') el.textContent = v; else if (prop === 'bar') el.style.transform = `scaleX(${v})`; else el.classList.toggle(prop, v); }

  hud({ health, stamina, alert, seen, torch, hasTorch, clock, pause, prompt, stance, winded, rifle, armed, ammo, crouching }) {
    this.#set('health-bar', 'bar', (health / 100).toFixed(3)); this.#set('vital-health', 'low', health < 35);
    this.#set('stamina-bar', 'bar', (stamina / 100).toFixed(3)); this.#set('vital-stamina', 'low', winded);
    this.#set('detect-bar', 'bar', alert.toFixed(3)); this.#set('detect', 'on', alert > 0.01 || seen); this.#set('detect', 'seen', seen);
    this.#set('detect-text', 'text', alert < 0.01 && !seen ? 'Non détecté' : `${seen ? 'Repéré' : 'Méfiance'} ${Math.round(alert * 100)} %`);
    this.#set('torch-box', 'on', torch); this.#set('torch-text', 'text', torch ? (hasTorch ? 'Longue portée' : 'Lampe de poche') : 'Éteinte');
    this.#set('rifle-box', 'owned', !!rifle); this.#set('rifle-box', 'on', armed); if (rifle) this.#set('rifle-text', 'text', rifle);
    this.#set('clock', 'text', clock); this.#set('cam-pause', 'text', pause > 0 ? `Caméras en veille ${Math.ceil(pause)} s` : '');
    this.#set('stance', 'text', stance);
    this.#set('prompt', 'on', !!prompt); this.#set('reticle', 'on', !!prompt);
    if (prompt) this.#set('prompt-text', 'text', prompt);
    if (TOUCH) {
      this.#set('pad-use', 'on', !!prompt); if (prompt) this.#set('pad-use-text', 'text', prompt);
      this.#set('pad-torch', 'active', torch); this.#set('pad-crouch', 'active', crouching);
      this.#set('pad', 'owned', !!rifle); this.#set('pad', 'armed', armed); this.#set('pad-rifle', 'active', armed);
      this.#set('pad-ammo', 'text', String(ammo ?? ''));
    }
    $('fx-detect').style.opacity = (alert * 0.85).toFixed(2);
  }

  mission(manager) {
    const m = manager.current;
    $('mission-title').textContent = `${m.code} : ${m.title}`;
    $('mission-steps').replaceChildren(...m.steps.map((s) => {
      const st = manager.stepState(s), li = document.createElement('li');
      li.classList.toggle('done', st.done); li.classList.toggle('locked', st.locked);
      const i = document.createElement('i'); i.className = `ph ${st.done ? 'ph-check-square' : 'ph-square'}`;
      li.append(i, (TOUCH ? s.label.replace(' (J)', '') : s.label) + (st.total > 1 ? ` ${st.count}/${st.total}` : ''));
      return li;
    }));
  }

  chapter(code, title) {
    const el = $('chapter');
    $('chapter-code').textContent = code; $('chapter-title').textContent = title;
    clearTimeout(this.chapterTimer);
    el.classList.add('on');
    this.chapterTimer = setTimeout(() => el.classList.remove('on'), 3200);
  }

  toast(text, icon = 'ph-info') {
    const el = document.createElement('p'), i = document.createElement('i');
    i.className = `ph ${icon}`; el.append(i, text);
    const box = $('toasts');
    box.append(el);
    while (box.children.length > 4) box.firstChild.remove();
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 220); }, 3800);
  }

  // Sous-titres en file d'attente
  say(lines) { this.queue.push(...lines); }
  clearLines() { this.queue = []; this.line = null; $('subtitle').classList.remove('on'); }
  updateLines(dt) {
    if (this.line) { this.line -= dt; if (this.line > 0) return; this.line = null; if (!this.queue.length) { $('subtitle').classList.remove('on'); return; } }
    if (!this.queue.length) return;
    const [who, text] = this.queue.shift();
    $('sub-who').textContent = who; $('sub-text').textContent = text;
    $('subtitle').classList.add('on');
    this.line = 1.5 + text.length * 0.052;
    this.onLine(who);
  }

  read({ title, text, entries, canvas }) {
    $('reader-title').textContent = title;
    $('reader-text').replaceChildren(...(entries ?? text.map((t) => ({ body: t }))).flatMap(({ head, body }) => {
      const out = [];
      if (head) { const h = document.createElement('h3'); h.textContent = head; out.push(h); }
      const p = document.createElement('p'); p.textContent = body; out.push(p);
      return out;
    }));
    $('reader-map').replaceChildren(...(canvas ? [canvas] : []));
    $('reader-text').scrollTop = 0;
    this.show('reader');
  }

  /** Projette les repères d'objectif à l'écran, bloqués en bordure s'ils sont hors champ. */
  drawMarkers(spots, camera, player, progress) {
    const w = window.innerWidth, h = window.innerHeight, seen = new Set(), v = (this.v ??= new THREE.Vector3());
    // Hors champ, seul le repère le plus proche est affiché : la mini-carte montre les autres
    let nearestOff = null, best = Infinity;
    for (const s of spots) {
      const d = Math.hypot(s.x - player.x, s.z - player.z);
      if (s.near && d > 7) continue;
      const m = this.#project(s, camera, w, h, v);
      if (m.off && d < best) { best = d; nearestOff = s.fact; }
    }
    for (const s of spots) {
      const d = Math.hypot(s.x - player.x, s.z - player.z);
      if (s.near && d > 7) continue;
      const { x, y, off } = this.#project(s, camera, w, h, v);
      if (off && s.fact !== nearestOff) continue;
      seen.add(s.fact);
      let el = this.markers.get(s.fact);
      if (!el) {
        el = document.createElement('div'); el.className = 'marker';
        el.innerHTML = '<i></i><span></span><b></b>';
        el.children[1].textContent = s.label; $('markers').append(el); this.markers.set(s.fact, el);
      }
      el.style.transform = `translate(${((x * 0.5 + 0.5) * w).toFixed(1)}px, ${((-y * 0.5 + 0.5) * h).toFixed(1)}px)`;
      el.classList.toggle('off', off); el.classList.toggle('dim', d < 2.6 && !s.scan);
      el.children[2].textContent = `${Math.round(d)} m`;
      el.firstChild.style.setProperty('--p', `${(progress[s.fact] ?? 0) * 360}deg`);
    }
    for (const [k, el] of this.markers) if (!seen.has(k)) { el.remove(); this.markers.delete(k); }
  }

  #project(s, camera, w, h, v) {
    v.set(s.x, s.y, s.z).applyMatrix4(camera.matrixWorldInverse);
    const behind = v.z > -0.1;
    v.applyMatrix4(camera.projectionMatrix);
    let { x, y } = v;
    if (behind) y = -Math.abs(y) - 1; // la division par un z négatif a déjà inversé x
    const k = Math.max(Math.abs(x) / (1 - 150 / w), Math.abs(y) / (1 - Math.min(260, h * 0.5) / h)), off = behind || k > 1;
    if (off) { x /= k; y /= k; }
    if (behind) x = -x;
    return { x, y, off };
  }

  failed(silenced) { $('fail-text').textContent = silenced ? 'L\'agence vous a récupéré à temps. Il ne restait que le portail à franchir.' : 'L\'agence vous a récupéré à temps. Caruso, lui, chante encore.'; this.show('failed'); }
  hurt() { const el = $('fx-hurt'); el.getAnimations().forEach((a) => a.cancel()); el.animate([{ opacity: 0.9 }, { opacity: 0 }], { duration: 650, easing: 'cubic-bezier(.23,1,.32,1)' }); }
  cinematic(on) { document.body.classList.toggle('cinematic', on); }
  capture(on) { $('capture').classList.toggle('on', on); }
  fade(on, ms = 450) {
    const el = $('fade'); el.style.transitionDuration = `${ms}ms`; el.classList.toggle('on', on);
    return new Promise((r) => setTimeout(r, ms));
  }
  ending({ text, stats }) {
    $('end-text').textContent = text;
    $('end-stats').replaceChildren(...stats.map(([k, v]) => { const d = document.createElement('div'), a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = k; b.textContent = v; d.append(a, b); return d; }));
    this.show('ending');
  }
}
