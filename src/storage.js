// Paramètres et progression, persistés dans LocalStorage.
const SETTINGS_KEY = 'sap.settings.v1';
const SAVE_KEY = 'sap.save.v1';

export const DEFAULT_SETTINGS = Object.freeze({
  master: 80,
  music: true,
  ambience: true,
  effects: true,
  sensitivity: 50,
  invertY: false,
  fov: 72,
  brightness: 50,
  quality: 'medium', // low | medium | high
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
  if (!['low', 'medium', 'high'].includes(out.quality)) out.quality = 'medium';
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
