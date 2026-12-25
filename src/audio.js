// Tous les sons sont synthétisés avec la Web Audio API : aucun fichier audio externe.
const NOTE = (n) => 440 * 2 ** ((n - 69) / 12);

export class AudioEngine {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.listener = { x: 0, z: 0, yaw: 0 };
    this.nextCricket = 0;
    this.nextPad = 0;
    this.nextCluck = 0;
    this.padIndex = 0;
  }

  /** Doit être appelé depuis un geste utilisateur (politique d'autoplay). */
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const Ctx = window.AudioContext ?? window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = (this.ctx = new Ctx());
    this.master = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor();
    this.master.connect(limiter).connect(ctx.destination);
    this.bus = {};
    for (const name of ['music', 'ambience', 'effects']) {
      this.bus[name] = ctx.createGain();
      this.bus[name].connect(this.master);
    }
    // Réverbération légère, partagée
    const len = ctx.sampleRate * 1.8, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.2;
    }
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.28;
    this.reverb.connect(wet).connect(this.bus.effects);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const nd = this.noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.#wind();
    this.applySettings();
  }

  applySettings() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, s = this.settings;
    this.master.gain.setTargetAtTime((s.master / 100) ** 1.5, t, 0.05);
    for (const n of ['music', 'ambience', 'effects']) this.bus[n].gain.setTargetAtTime(s[n] ? 1 : 0, t, 0.05);
  }

  #wind() {
    const { ctx } = this;
    for (const [freq, gain, rate] of [[260, 0.16, 0.07], [620, 0.05, 0.13]]) {
      const src = ctx.createBufferSource();
      src.buffer = this.noise; src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.6;
      const g = ctx.createGain();
      g.gain.value = gain;
      for (const [param, amt, k] of [[g.gain, gain * 0.6, 1], [f.frequency, freq * 0.4, 0.7]]) {
        const lfo = ctx.createOscillator(), a = ctx.createGain();
        lfo.frequency.value = rate * k; a.gain.value = amt;
        lfo.connect(a).connect(param); lfo.start();
      }
      src.connect(f).connect(g).connect(this.bus.ambience);
      src.start(0, Math.random() * 2);
    }
  }

  setListener(x, z, yaw) { this.listener.x = x; this.listener.z = z; this.listener.yaw = yaw; }

  /** Sortie spatialisée : atténuation par la distance et panoramique. */
  #out(pos, bus = 'effects', range = 22, wet = true) {
    const g = this.ctx.createGain();
    let tail = g;
    if (pos) {
      const dx = pos.x - this.listener.x, dz = pos.z - this.listener.z, d = Math.hypot(dx, dz);
      const right = dx * Math.cos(this.listener.yaw) - dz * Math.sin(this.listener.yaw);
      g.gain.value = 1 / (1 + (d / (range * 0.25)) ** 2);
      const p = this.ctx.createStereoPanner();
      p.pan.value = d > 0.5 ? (right / d) * 0.75 : 0;
      g.connect(p);
      tail = p;
    }
    tail.connect(this.bus[bus]);
    if (wet && bus === 'effects') tail.connect(this.reverb);
    return g;
  }

  #burst(out, { t = 0, dur = 0.1, freq = 800, q = 1, gain = 0.3, type = 'bandpass', to, attack = 0.004 }) {
    const { ctx } = this, at = ctx.currentTime + t;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, at);
    if (to) f.frequency.exponentialRampToValueAtTime(to, at + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    s.connect(f).connect(g).connect(out);
    s.start(at, Math.random() * 2, dur + 0.05);
  }

  #tone(out, { t = 0, dur = 0.2, freq = 440, to, gain = 0.2, type = 'sine', attack = 0.005 }) {
    const { ctx } = this, at = ctx.currentTime + t;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (to) o.frequency.exponentialRampToValueAtTime(to, at + dur);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(out);
    o.start(at); o.stop(at + dur + 0.03);
  }

  step(surface, loudness) {
    if (!this.ctx) return;
    const o = this.#out(null, 'effects', 1, false);
    const v = 0.05 + loudness * 0.28, r = 0.85 + Math.random() * 0.3;
    if (surface === 'gravel') {
      for (let i = 0; i < 4; i++) this.#burst(o, { t: i * 0.018 + Math.random() * 0.012, dur: 0.05, freq: (2200 + Math.random() * 2200) * r, q: 1.4, gain: v * 0.8 });
      this.#burst(o, { dur: 0.08, freq: 300, gain: v * 0.7, type: 'lowpass' });
    } else if (surface === 'wood') {
      this.#tone(o, { dur: 0.1, freq: 140 * r, to: 70, gain: v * 1.2 });
      this.#burst(o, { dur: 0.06, freq: 700 * r, gain: v * 0.8 });
    } else if (surface === 'hay') {
      this.#burst(o, { dur: 0.17, freq: 3200 * r, q: 0.6, gain: v * 0.6, attack: 0.03 });
    } else {
      this.#burst(o, { dur: 0.14, freq: 900 * r, q: 0.5, gain: v * 0.7, attack: 0.02 });
      this.#burst(o, { dur: 0.09, freq: 180 * r, gain: v, type: 'lowpass' });
    }
  }

  jump() { if (this.ctx) this.#burst(this.#out(null), { dur: 0.16, freq: 500, to: 1100, q: 0.7, gain: 0.08, attack: 0.03 }); }
  land(v) {
    if (!this.ctx) return;
    const o = this.#out(null);
    this.#tone(o, { dur: 0.16, freq: 100, to: 42, gain: 0.2 + v * 0.3 });
    this.#burst(o, { dur: 0.12, freq: 700, gain: 0.12 + v * 0.1, q: 0.5 });
  }

  door(pos, opening, metal = false) {
    if (!this.ctx) return;
    const o = this.#out(pos), base = metal ? 460 : 190;
    const n = 9;
    for (let i = 0; i < n; i++) {
      this.#tone(o, { t: i * 0.075 + Math.random() * 0.03, dur: 0.1, freq: base * (1 + i * 0.05 + Math.random() * 0.12), to: base * (1.1 + Math.random() * 0.3), gain: 0.035, type: 'sawtooth', attack: 0.02 });
    }
    this.#burst(o, { dur: 0.05, freq: 1600, gain: 0.22 });
    if (!opening) this.#tone(o, { t: 0.62, dur: 0.18, freq: metal ? 320 : 95, to: 50, gain: 0.35, type: metal ? 'triangle' : 'sine' });
  }

  locked(pos) {
    if (!this.ctx) return;
    const o = this.#out(pos);
    for (const t of [0, 0.11]) { this.#burst(o, { t, dur: 0.05, freq: 1100, gain: 0.3 }); this.#tone(o, { t, dur: 0.07, freq: 160, to: 90, gain: 0.2 }); }
  }

  click() { if (this.ctx) this.#burst(this.#out(null, 'effects', 1, false), { dur: 0.03, freq: 2600, q: 2, gain: 0.16 }); }
  torch(on) { if (this.ctx) { const o = this.#out(null, 'effects', 1, false); this.#burst(o, { dur: 0.025, freq: on ? 3200 : 2300, q: 3, gain: 0.3 }); } }
  pickup() { if (this.ctx) { const o = this.#out(null); this.#burst(o, { dur: 0.13, freq: 2400, q: 0.6, gain: 0.12, attack: 0.03 }); this.#tone(o, { t: 0.06, dur: 0.2, freq: 520, gain: 0.07, type: 'triangle' }); } }
  success() { if (this.ctx) { const o = this.#out(null); [62, 69, 74].forEach((n, i) => this.#tone(o, { t: i * 0.1, dur: 0.7, freq: NOTE(n), gain: 0.09, type: 'triangle' })); } }
  hurt() { if (this.ctx) { const o = this.#out(null); this.#tone(o, { dur: 0.25, freq: 130, to: 60, gain: 0.35, type: 'triangle' }); this.#burst(o, { dur: 0.15, freq: 500, gain: 0.15 }); } }

  shot() {
    if (!this.ctx) return;
    const o = this.#out(null);
    this.#burst(o, { dur: 0.05, freq: 3400, q: 0.4, gain: 0.8, type: 'highpass', attack: 0.001 });
    this.#burst(o, { dur: 0.32, freq: 1500, to: 180, q: 0.5, gain: 0.9, type: 'lowpass', attack: 0.001 });
    this.#tone(o, { dur: 0.16, freq: 170, to: 42, gain: 0.6, attack: 0.002 });
    this.#burst(o, { t: 0.09, dur: 0.9, freq: 500, to: 160, q: 0.4, gain: 0.1, attack: 0.05 });
  }

  reload() {
    if (!this.ctx) return;
    const o = this.#out(null);
    for (const [t, f, g] of [[0, 1500, 0.25], [0.5, 900, 0.35], [0.82, 2300, 0.3], [0.92, 1400, 0.35]]) { this.#burst(o, { t, dur: 0.05, freq: f, q: 1.6, gain: g }); this.#tone(o, { t, dur: 0.06, freq: f * 0.3, to: f * 0.15, gain: g * 0.4, type: 'triangle' }); }
  }

  /** Impact d'une balle selon la matière. */
  impact(type, pos) {
    if (!this.ctx) return;
    const o = this.#out(pos, 'effects', 40), r = 0.85 + Math.random() * 0.3;
    if (type === 'glass' || type === 'window') {
      this.#burst(o, { t: 0.03, dur: 0.35, freq: 5200, q: 0.6, gain: 0.35, type: 'highpass' });
      for (let i = 0; i < 9; i++) this.#tone(o, { t: 0.04 + Math.random() * 0.4, dur: 0.12 + Math.random() * 0.2, freq: 2400 + Math.random() * 4200, gain: 0.05, type: 'triangle' });
    } else if (type === 'metal') {
      for (const f of [1, 1.52, 2.31]) this.#tone(o, { t: 0.03, dur: 0.5 / f, freq: 1250 * f * r, gain: 0.12 / f, type: 'triangle' });
      this.#burst(o, { t: 0.03, dur: 0.05, freq: 4200, q: 1, gain: 0.25 });
    } else if (type === 'stone') {
      this.#burst(o, { t: 0.03, dur: 0.12, freq: 1900 * r, q: 0.7, gain: 0.4 });
      if (Math.random() < 0.5) this.#tone(o, { t: 0.05, dur: 0.45, freq: 2600 * r, to: 900, gain: 0.04 });
    } else if (type === 'wood') {
      this.#burst(o, { t: 0.03, dur: 0.09, freq: 950 * r, q: 1.2, gain: 0.5 }); this.#tone(o, { t: 0.03, dur: 0.1, freq: 210 * r, to: 90, gain: 0.3 });
    } else this.#burst(o, { t: 0.03, dur: 0.14, freq: 420 * r, q: 0.6, gain: 0.4, type: 'lowpass' });
  }

  radio(pos) {
    if (!this.ctx) return;
    const o = this.#out(pos, 'effects', 30, false);
    this.#burst(o, { dur: 1.1, freq: 1400, to: 2600, q: 1.5, gain: 0.12, attack: 0.05 });
    for (let i = 0; i < 7; i++) this.#tone(o, { t: 0.25 + i * 0.09, dur: 0.07, freq: 700 + Math.random() * 900, gain: 0.05, type: 'square' });
  }
  voice(agent) {
    if (!this.ctx) return;
    const o = this.#out(null, 'effects', 1, false);
    this.#burst(o, { dur: 0.09, freq: 1900, q: 1.8, gain: agent ? 0.03 : 0.07 });
    if (!agent) this.#tone(o, { t: 0.03, dur: 0.06, freq: 1150, gain: 0.025, type: 'square' });
  }

  detect(level) {
    if (!this.ctx) return;
    this.#tone(this.#out(null, 'effects', 1, false), { dur: 0.07, freq: 620 + level * 620, gain: 0.05 + level * 0.06, type: 'triangle' });
  }
  alarm() {
    if (!this.ctx) return;
    const o = this.#out(null);
    for (let i = 0; i < 6; i++) this.#tone(o, { t: i * 0.22, dur: 0.2, freq: i % 2 ? 610 : 820, gain: 0.16, type: 'square', attack: 0.01 });
  }

  /** Voix formantique d'un coq : quatre syllabes glissées. */
  crow(pos) {
    if (!this.ctx) return;
    const { ctx } = this, out = this.#out(pos, 'effects', 60), t0 = ctx.currentTime + 0.35;
    const osc = ctx.createOscillator(), env = ctx.createGain(), vib = ctx.createOscillator(), va = ctx.createGain();
    osc.type = 'sawtooth';
    vib.frequency.value = 34; va.gain.value = 26; vib.connect(va).connect(osc.frequency);
    osc.frequency.setValueAtTime(420, t0);
    env.gain.setValueAtTime(0.0001, t0);
    const syl = [[0, 0.17, 480, 650], [0.24, 0.13, 640, 720], [0.42, 0.24, 700, 980], [0.72, 0.95, 990, 520]];
    for (const [s, d, a, b] of syl) {
      osc.frequency.setValueAtTime(a, t0 + s);
      if (d > 0.5) osc.frequency.linearRampToValueAtTime(a * 1.05, t0 + s + d * 0.35);
      osc.frequency.linearRampToValueAtTime(b, t0 + s + d);
      env.gain.setValueAtTime(0.0001, t0 + s);
      env.gain.exponentialRampToValueAtTime(0.5, t0 + s + 0.035);
      env.gain.setValueAtTime(0.5, t0 + s + d * 0.6);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + s + d);
    }
    for (const [f, q, g] of [[1050, 5, 1], [2300, 7, 0.55], [3600, 8, 0.2]]) {
      const b = ctx.createBiquadFilter(), bg = ctx.createGain();
      b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; bg.gain.value = g;
      env.connect(b).connect(bg).connect(out);
    }
    osc.connect(env);
    osc.start(t0); vib.start(t0); osc.stop(t0 + 1.8); vib.stop(t0 + 1.8);
  }

  cluck(pos, scared = false) {
    if (!this.ctx) return;
    const o = this.#out(pos, 'effects', 26), n = scared ? 5 : 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const last = i === n - 1, f = (last ? 620 : 430) * (0.9 + Math.random() * 0.2) * (scared ? 1.35 : 1);
      this.#tone(o, { t: i * (scared ? 0.11 : 0.19), dur: last ? 0.2 : 0.07, freq: f, to: f * (last ? 1.4 : 0.7), gain: scared ? 0.1 : 0.05, type: 'sawtooth', attack: 0.01 });
    }
  }
  flap(pos) { if (this.ctx) { const o = this.#out(pos); for (let i = 0; i < 5; i++) this.#burst(o, { t: i * 0.1, dur: 0.09, freq: 420, q: 0.7, gain: 0.2, attack: 0.03 }); } }

  /** Berceuse à la boîte à musique : « Au clair de la lune » (domaine public). */
  lullaby(pos) {
    if (!this.ctx) return;
    const o = this.#out(pos, 'effects', 40);
    const m = [[72, 1], [72, 1], [72, 1], [74, 1], [76, 2], [74, 2], [72, 1], [76, 1], [74, 1], [74, 1], [72, 4]];
    let t = 0.5;
    m.forEach(([n, d], i) => {
      const slow = 0.36 + i * 0.012; // le ressort se détend
      this.#tone(o, { t, dur: 1.5, freq: NOTE(n + 12), gain: 0.13 });
      this.#tone(o, { t, dur: 0.5, freq: NOTE(n + 12) * 3.01, gain: 0.03 });
      if (i % 4 === 0) this.#tone(o, { t, dur: 1.8, freq: NOTE(n - 5), gain: 0.05 });
      t += d * slow;
    });
  }
  snore(pos) { if (this.ctx) { const o = this.#out(pos); this.#burst(o, { dur: 0.9, freq: 260, to: 420, q: 3, gain: 0.12, attack: 0.4 }); this.#burst(o, { t: 1.1, dur: 0.8, freq: 700, to: 380, q: 2, gain: 0.05, attack: 0.3 }); } }

  /** Planifie les ambiances récurrentes. À appeler à chaque image. */
  update(tension) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now > this.nextCricket) {
      this.nextCricket = now + 0.35 + Math.random() * 0.9;
      const o = this.ctx.createGain(), p = this.ctx.createStereoPanner();
      o.gain.value = 0.25 + Math.random() * 0.75; p.pan.value = Math.random() * 1.8 - 0.9;
      o.connect(p).connect(this.bus.ambience);
      const f = 4100 + Math.random() * 900, n = 3 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) this.#tone(o, { t: i * 0.055, dur: 0.042, freq: f, gain: 0.018, type: 'triangle' });
    }
    if (now > this.nextPad) {
      const chords = [[38, 53, 57, 64], [34, 50, 57, 62], [36, 52, 55, 62], [33, 49, 52, 60]];
      const chord = chords[this.padIndex++ % chords.length], dur = 9;
      this.nextPad = now + dur - 1.6;
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = 420 + tension * 900; f.connect(this.bus.music);
      for (const n of chord) for (const det of [-4, 5]) {
        const o = this.ctx.createOscillator(), g = this.ctx.createGain();
        o.type = 'sawtooth'; o.frequency.value = NOTE(n); o.detune.value = det;
        g.gain.setValueAtTime(0, now);
        g.gain.linearRampToValueAtTime(0.022, now + 3);
        g.gain.linearRampToValueAtTime(0, now + dur);
        o.connect(g).connect(f); o.start(now); o.stop(now + dur + 0.1);
      }
      if (this.padIndex % 2) this.#tone(this.bus.music, { t: 2, dur: 3.5, freq: NOTE(chord[3] + 12), gain: 0.018 });
    }
  }
}
