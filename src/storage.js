// Paramètres et progression, persistés dans LocalStorage.
import { TOUCH } from './device.js';

const SETTINGS_KEY = 'sap.settings.v1';
const SAVE_KEY = 'sap.save.v1';

export const DEFAULT_SETTINGS = Object.freeze({
  master: 80,
  music: true,
  ambience: true,
  effects: true,
  sensitivity: 50,
  invertY: false,
  fov: TOUCH ? 60 : 72, // un écran de téléphone est plus large que haut : 60 donne la même vue en largeur
  brightness: TOUCH ? 66 : 50, // en qualité basse, l'image n'a pas l'étalonnage qui éclaircit les ombres
  quality: TOUCH ? 'low' : 'medium', // low | medium | high
  adaptive: true,
  cameraSpeed: 100, // vitesse de rotation des caméras, en %
  headBob: true,
});

function read(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null; // stockage bloqué ou données corrompues
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadSettings() {
  const stored = read(SETTINGS_KEY) ?? {};
  const out = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (typeof stored[key] === typeof DEFAULT_SETTINGS[key]) out[key] = stored[key];
  }
  if (!['low', 'medium', 'high'].includes(out.quality)) out.quality = DEFAULT_SETTINGS.quality;
  return out;
}

export const saveSettings = (settings) => write(SETTINGS_KEY, settings);

export function loadProgress() {
  const s = read(SAVE_KEY);
  return s && Number.isInteger(s.mission) && Array.isArray(s.facts) ? s : null;
}

export const saveProgress = (data) => write(SAVE_KEY, data);

export function clearProgress() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    /* stockage indisponible : rien à effacer */
  }
}
