// Speichert Einstellungen, Notizen und Termine dauerhaft auf dem PC.
export const WIDGETS = {
  weather:  { name: 'Wetter',            icon: 'cloud' },
  clock:    { name: 'Uhr & Datum',       icon: 'clock' },
  media:    { name: 'Musik / Spotify',   icon: 'music' },
  system:   { name: 'CPU / RAM / GPU',   icon: 'cpu' },
  calendar: { name: 'Kalender',          icon: 'calendar' },
  games:    { name: 'Spiele',            icon: 'gamepad' },
  notes:    { name: 'Notizen',           icon: 'note' },
  discord:  { name: 'Discord',           icon: 'chat' },
};

export const SIZES = { xs: 'Mini (1/4)', s: 'Klein (1/3)', m: 'Mittel (1/2)', l: 'Groß (2/3)', f: 'Volle Breite' };

const DEFAULTS = {
  name: '',
  brand: 'Homescreen',
  accent: '#7c6cff',
  background: 'black',
  glass: false,
  scale: 1,
  effect: 'auto',
  effectAmount: 55,
  snowCaps: true,
  rightbar: true,
  fullscreen: true,
  monitor: null,
  shortcut: 'Ctrl+Alt+H',
  showSeconds: true,
  weather: { city: 'Berlin', region: 'Berlin', lat: 52.5244, lon: 13.4105 },
  icsUrls: [],
  discordServer: '',
  layout: [
    { id: 'weather', size: 's', on: true },
    { id: 'clock', size: 's', on: true },
    { id: 'media', size: 's', on: true },
    { id: 'system', size: 'f', on: true },
    { id: 'calendar', size: 'm', on: true },
    { id: 'games', size: 'm', on: true },
    { id: 'notes', size: 'm', on: true },
    { id: 'discord', size: 'm', on: true },
  ],
  games: [
    {
      id: 'lol', name: 'League of Legends', icon: '⚔️', color: '#c8aa6e',
      target: 'C:\\Riot Games\\Riot Client\\RiotClientServices.exe',
      args: '--launch-product=league_of_legends --launch-patchline=live',
      process: 'LeagueClient.exe',
    },
    { id: 'steam', name: 'Steam', icon: '🎮', color: '#1b6fa8', target: 'steam://open/games', args: '', process: 'steam.exe' },
    { id: 'discordapp', name: 'Discord', icon: '💬', color: '#5865f2', target: 'discord://', args: '', process: 'Discord.exe' },
  ],
};

const KEY = 'homescreen.settings.v1';

function load(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : structuredClone(fallback);
  } catch {
    return structuredClone(fallback);
  }
}

function merge(def, val) {
  if (Array.isArray(def)) return Array.isArray(val) ? val : structuredClone(def);
  if (def && typeof def === 'object') {
    const out = {};
    for (const k of Object.keys(def)) out[k] = merge(def[k], val?.[k]);
    for (const k of Object.keys(val || {})) if (!(k in out)) out[k] = val[k];
    return out;
  }
  return val === undefined ? def : val;
}

export const settings = merge(DEFAULTS, load(KEY, {}));
// neue Widgets aus spaeteren Versionen ergaenzen
for (const id of Object.keys(WIDGETS)) {
  if (!settings.layout.find((w) => w.id === id)) settings.layout.push({ id, size: 'm', on: false });
}

const listeners = new Set();
export function onSettings(fn) { listeners.add(fn); }
export function saveSettings(changedKey) {
  localStorage.setItem(KEY, JSON.stringify(settings));
  listeners.forEach((fn) => fn(changedKey));
}
export function resetSettings() {
  localStorage.removeItem(KEY);
  location.reload();
}

// ---------- Notizen ----------
const NKEY = 'homescreen.notes.v1';
export const notes = load(NKEY, [
  { id: 'n1', title: 'Allgemein', text: 'Willkommen im Homescreen!\n\n• Widgets verschieben: oben auf „Layout“ klicken\n• Farben & Schnee: Einstellungen (Zahnrad)\n• Ein-/Ausblenden: Strg + Alt + H', updated: Date.now() },
]);
export function saveNotes() { localStorage.setItem(NKEY, JSON.stringify(notes)); }

// ---------- Eigene Termine ----------
const EKEY = 'homescreen.events.v1';
export const events = load(EKEY, []);
export function saveEvents() { localStorage.setItem(EKEY, JSON.stringify(events)); }

// ---------- Export / Import (Sicherung) ----------
export function exportAll() {
  return JSON.stringify({ settings, notes, events, version: 1 }, null, 2);
}
export function importAll(text) {
  const data = JSON.parse(text);
  if (data.settings) localStorage.setItem(KEY, JSON.stringify(data.settings));
  if (data.notes) localStorage.setItem(NKEY, JSON.stringify(data.notes));
  if (data.events) localStorage.setItem(EKEY, JSON.stringify(data.events));
  location.reload();
}

export const uid = () => Math.random().toString(36).slice(2, 10);
