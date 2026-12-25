// Commandes tactiles : joystick à gauche, regard à droite, boutons sous le pouce droit.
const $ = (id) => document.getElementById(id);

const RADIUS = 52;      // course du joystick, en pixels
const RUN_AT = 1.45;    // au-delà de cette fraction de la course, le joueur court (bruyant, donc volontaire)
const DEAD = 0.16;      // zone morte au centre
const LOOK_GAIN = 2.6;  // un doigt parcourt moins de distance qu'une souris

export class TouchControls {
  constructor(game) {
    this.game = game;
    this.stick = $('stick'); this.knob = $('stick-knob');
    this.portrait = matchMedia('(orientation: portrait)');
    this.#stick($('stick-zone'));
    this.#look($('look-zone'));
    const press = {
      'pad-jump': [() => game.player.held.set('touch', 'jump'), () => game.player.held.delete('touch')],
      'pad-crouch': [() => game.act('crouch')],
      'pad-torch': [() => game.act('torch')],
      'pad-fire': [() => game.fire()],
      'pad-use': [() => game.act('use')],
      'pad-rifle': [() => game.act('weapon')],
      'pad-journal': [() => game.act('journal')],
    };
    for (const [id, [down, up]] of Object.entries(press)) this.#button($(id), down, up);
    $('pad-pause').addEventListener('click', () => { if (game.live) game.pause(); });
    // Tenu à la verticale, le jeu attend
    const turn = () => { game.waiting = this.portrait.matches; if (game.waiting) game.player?.releaseAll(); };
    this.portrait.addEventListener('change', turn); turn();
    // Quitter le plein écran (geste retour) met en pause, comme Échap sur ordinateur
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && game.live) game.pause(); });
  }

  /** À appeler pendant un appui. Refusé par certains téléphones (iPhone) : le jeu reste alors dans la page. */
  async fullscreen() {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      await screen.orientation.lock('landscape');
    } catch { /* non disponible */ }
  }

  /** Suit un seul doigt par zone, où qu'il aille ensuite. */
  #track(zone, { down, move, up }) {
    let id = null, x = 0, y = 0;
    zone.addEventListener('pointerdown', (e) => {
      if (id !== null) return;
      id = e.pointerId; x = e.clientX; y = e.clientY;
      zone.setPointerCapture(id); down?.(e);
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      move?.(e, e.clientX - x, e.clientY - y); x = e.clientX; y = e.clientY;
    });
    const end = (e) => { if (e.pointerId !== id) return; id = null; up?.(e); };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(t, end);
  }

  #stick(zone) {
    let ox = 0, oy = 0;
    const { stick, knob } = this, out = this.game;
    const set = (dx, dy) => {
      const d = Math.hypot(dx, dy) / RADIUS, k = d > 1 ? 1 / d : 1, on = d > DEAD;
      knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
      stick.classList.toggle('run', d > RUN_AT);
      Object.assign(out.player.stick, { x: on ? dx * k / RADIUS : 0, y: on ? dy * k / RADIUS : 0, run: d > RUN_AT });
    };
    this.#track(zone, {
      down: (e) => {
        const r = stick.offsetWidth / 2, box = zone.getBoundingClientRect();
        // Le joystick se place sous le pouce, sans sortir de l'écran
        ox = Math.max(e.clientX, box.left + r + 8); oy = Math.min(e.clientY, box.bottom - r - 8);
        stick.style.transform = `translate(${ox - stick.offsetLeft - r}px, ${oy - stick.offsetTop - r}px)`;
        stick.classList.add('on'); set(e.clientX - ox, e.clientY - oy);
      },
      move: (e) => set(e.clientX - ox, e.clientY - oy),
      up: () => { stick.classList.remove('on'); stick.style.transform = ''; set(0, 0); },
    });
  }

  #turn = (e, dx, dy) => { if (this.game.live) this.game.player.look(dx * LOOK_GAIN, dy * LOOK_GAIN); };
  #look(zone) { this.#track(zone, { move: this.#turn }); }

  /** Un bouton agit dès l'appui ; en glissant dessus, on continue de viser. */
  #button(el, down, up) {
    this.#track(el, {
      down: () => { el.classList.add('down'); down(); },
      move: this.#turn,
      up: () => { el.classList.remove('down'); up?.(); },
    });
    // Lecteur d'écran ou clavier : clic sans appui préalable
    el.addEventListener('click', (e) => { if (e.detail === 0) { down(); up?.(); } });
  }
}
