import '@fontsource-variable/archivo/wdth.css';
import '@phosphor-icons/web/regular';
import './styles.css';
import { Game } from './game.js';
import { UI } from './ui.js';
import { AudioEngine } from './audio.js';
import { loadSettings, loadProgress } from './storage.js';
import { TOUCH } from './device.js';
import { TouchControls } from './touch.js';

const settings = loadSettings();
const ui = new UI(settings);
const audio = new AudioEngine(settings);
const canvas = document.getElementById('view');
const game = new Game(canvas, ui, audio, settings);
document.body.classList.toggle('touch', TOUCH);
if (TOUCH) game.touch = new TouchControls(game);

const actions = {
  new: () => (loadProgress() ? ui.show('confirm', { push: true }) : game.begin()),
  'new-confirm': () => game.begin(),
  continue: () => { const s = loadProgress(); if (s) game.begin(s); },
  options: () => ui.show('options', { push: true }),
  controls: () => ui.show('controls', { push: true }),
  back: () => ui.back(),
  defaults: () => game.resetSettings(),
  resume: () => game.resume(),
  pause: () => game.pause(),
  'close-reader': () => game.closeReader(),
  checkpoint: () => game.respawn(true),
  retry: () => game.respawn(true),
  menu: async () => { await ui.fade(true, 300); game.toMenu(); ui.fade(false, 500); },
  // Un navigateur ne laisse fermer que les fenêtres ouvertes par script : sinon, écran d'adieu
  quit: () => { window.close(); setTimeout(() => ui.show('bye'), 120); },
};
ui.onAction = (name) => { audio.start(); audio.click(); actions[name]?.(); };
ui.onSetting = (name, value) => game.setSetting(name, value);

document.addEventListener('pointerlockchange', () => game.lockChanged());
document.addEventListener('mousemove', (e) => {
  if (game.live && (game.locked || e.buttons & 1)) game.player.look(e.movementX, e.movementY);
});
window.addEventListener('keydown', (e) => { if (!e.ctrlKey && !e.metaKey && !e.altKey && game.state !== 'loading') game.key(e); });
window.addEventListener('keyup', (e) => game.player?.release(e));
window.addEventListener('blur', () => { game.player?.releaseAll(); if (game.live) game.pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && game.live) game.pause(); });
for (const el of [canvas, document.getElementById('capture')]) el.addEventListener('click', () => { if (game.live) game.lock(); });
document.addEventListener('mousedown', (e) => { if (e.button === 0 && game.locked) game.fire(); });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); ui.error('Le contexte graphique a été perdu. Rechargez la page pour reprendre votre partie.'); });

game.init().catch((err) => {
  console.error(err);
  ui.error('Votre navigateur n\'a pas pu démarrer WebGL. Activez l\'accélération matérielle, puis rechargez la page.');
});

if (import.meta.env.DEV) window.__game = game; // accès réservé aux tests en développement
