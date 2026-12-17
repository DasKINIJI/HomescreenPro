// Speichert Einstellungen, Notizen und Termine dauerhaft auf dem PC.
import { toast } from './ui.js';
export const WIDGETS = {
  weather:  { name: 'Wetter',            icon: 'cloud' },
  clock:    { name: 'Uhr & Datum',       icon: 'clock' },
  media:    { name: 'Musik / Spotify',   icon: 'music' },
  system:   { name: 'CPU / RAM / GPU',   icon: 'cpu' },
  calendar: { name: 'Kalender',          icon: 'calendar' },
  games:    { name: 'Spiele',            icon: 'gamepad' },
  notes:    { name: 'Notizen',           icon: 'note' },
  discord:  { name: 'Discord',           icon: 'chat' },
  league:   { name: 'League of Legends', icon: 'trophy' },
  playtime: { name: 'Spielzeit',         icon: 'hourglass' },
  todo:     { name: 'To-do-Liste',       icon: 'todo' },
  timer:    { name: 'Timer & Wecker',    icon: 'alarm' },
  network:  { name: 'Netzwerk',          icon: 'wifi' },
  quick:    { name: 'Schnellaktionen',   icon: 'zap' },
  streams:  { name: 'Live-Streams',      icon: 'tv' },
  valorant: { name: 'Valorant',          icon: 'target' },
  lolnews:  { name: 'League News & Patches', icon: 'news' },
  habits:   { name: 'Gewohnheiten',      icon: 'flame' },
  gallery:  { name: 'Screenshots',       icon: 'image' },
  stats:    { name: 'Wochenrückblick',   icon: 'chart' },
  friends:  { name: 'Freunde',           icon: 'users' },
  soundpad: { name: 'Sound-Pad',         icon: 'volume' },
  matches:  { name: 'Match-Verlauf',     icon: 'trophy' },
  pccheck:  { name: 'Speicher & Treiber', icon: 'monitor' },
  birthdays:{ name: 'Geburtstage',       icon: 'star' },
  study:    { name: 'Lernplaner',        icon: 'todo' },
  spotify:  { name: 'Spotify-Suche & Playlists', icon: 'music' },
};
const NEW_SIZES = { league: 'm', playtime: 'm', todo: 's', timer: 's', network: 's', quick: 's', streams: 'l', valorant: 'm', lolnews: 'm', habits: 'm', gallery: 'm', stats: 'f', spotify: 'm', friends: 's', soundpad: 'm', matches: 'm', pccheck: 's', birthdays: 's', study: 'm' };
// Diese neuen Widgets starten ausgeblendet (ueber „Layout“ einblendbar)
const NEW_OFF = ['stats', 'matches', 'pccheck', 'birthdays', 'study'];

export const SIZES = { xs: 'Mini (1/4)', s: 'Klein (1/3)', m: 'Mittel (1/2)', l: 'Groß (2/3)', f: 'Volle Breite' };

const DEFAULTS = {
  name: '',
  brand: 'Homescreen',
  accent: '#7c6cff',
  accentFromCover: false,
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
  riot: { riotId: '', region: 'euw1', apiKey: '', installDir: '' },
  streamers: [],
  pingHost: '1.1.1.1',
  bg: { mode: 'none', dim: 55, url: '' },
  autoUpdate: true,
  valorant: { accounts: [], active: 0, apiKey: '' },
  steam: { auto: true, dir: '', hidden: [] },
  gallery: { dirs: [] },
  spotify: { clientId: '', pinned: [] },
  rightMode: 'today',
  // Hauptdesign: 'home' (bisher, Standard) oder 'pro' (HomescreenPro, ab 1.7)
  design: 'home',
  pro: { scenes: { advent: true, newyear: true, birthday: true, halloween: true }, logos: false, birthday: '' },
  jarvis: { enabled: false, wake: 'Jarvis', title: 'Sir', voice: '', rate: 1.05, pitch: 0.95, sens: 0.5, chime: true, apiKey: '', brain: '', groqKey: '', geminiKey: '', aiPrivate: false },
  shortcuts: [],
  focus: { withPomodoro: true, dnd: true, muteDiscord: false, hidePanel: true },
  gamemode: { enabled: true, calm: true, pausePolls: true, mini: false, startDiscord: false, startSpotify: false, profile: '' },
  mini: { edge: 'top' },
  briefing: { enabled: true, lastDay: '' },
  memory: [],
  reminders: [],
  discordKeys: { mute: 'Strg+Umschalt+Alt+F9', deafen: 'Strg+Umschalt+Alt+F10', leave: 'Strg+Umschalt+Alt+F11' },
  friends: { enabled: false, code: '', me: '', notify: true },
  soundpad: { sounds: [], device: '', monitor: true, volume: 0.8 },
  backup: { auto: true, dir: '', keep: 10, last: '', withKeys: false },
  birthdays: [],
  birthdayLast: '',
  birthdayEve: '',
  study: { subjects: [], tasks: [], brief: true },
  routines: [{ id: 'gaming', name: 'Gaming-Zeit', phrases: 'zockzeit, gaming zeit, lass uns zocken', steps: 'game modus an\nöffne discord\nlautstärke auf 40', time: '', days: [], last: '' }],
  perf: { pauseHidden: true, lowPower: false },
  theme: 'classic',
  shell: 'classic',
  hubGame: '',
  driver: { lastVersion: '', warned: '' },
  profiles: [],
  activeProfile: 'gaming',
  profileAuto: false,
  layout: [
    { id: 'weather', size: 's', on: true },
    { id: 'clock', size: 's', on: true },
    { id: 'media', size: 's', on: true },
    { id: 'system', size: 'f', on: true },
    { id: 'calendar', size: 'm', on: true },
    { id: 'games', size: 'm', on: true },
    { id: 'notes', size: 'm', on: true },
    { id: 'discord', size: 'm', on: true },
    { id: 'league', size: 'm', on: true },
    { id: 'playtime', size: 'm', on: true },
    { id: 'todo', size: 's', on: true },
    { id: 'timer', size: 's', on: true },
    { id: 'network', size: 's', on: true },
    { id: 'quick', size: 's', on: true },
    { id: 'streams', size: 'l', on: true },
  ],
  games: [
    {
      id: 'lol', name: 'League of Legends', icon: '⚔️', color: '#c8aa6e',
      target: 'C:\\Riot Games\\Riot Client\\RiotClientServices.exe',
      args: '--launch-product=league_of_legends --launch-patchline=live',
      process: 'LeagueClient.exe, League of Legends.exe',
    },
    { id: 'steam', name: 'Steam', icon: '🎮', color: '#1b6fa8', target: 'steam://open/games', args: '', process: 'steam.exe' },
    { id: 'discordapp', name: 'Discord', icon: '💬', color: '#5865f2', target: 'discord://', args: '', process: 'Discord.exe' },
  ],
};

// Zusaetzliche Designs. 'classic' ist das bisherige Design und bleibt der Standard.
export const THEMES = {
  classic: { name: 'Klassisch', desc: 'Das bisherige Design: dunkel mit Lila-Akzent.' },
  glass: { name: 'Milchglas', desc: 'Weiche, durchsichtige Karten mit Unschärfe und runden Ecken.' },
  neon: { name: 'Neon', desc: 'Kräftige Leuchtränder in deiner Akzentfarbe, wie ein Gaming-Setup.' },
  minimal: { name: 'Klar', desc: 'Flach und ruhig: dünne Linien, mehr Platz, keine Schatten.' },
};

const KEY = 'homescreen.settings.v1';
const THEMES_KEYS = ['classic', 'glass', 'neon', 'minimal'];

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

// Versionsnummer des Einstellungs-Formats: bei Aenderungen hier alte Werte sicher umbauen,
// damit Updates nie an alten Einstellungen scheitern.
const SCHEMA = 2;
if ((settings.schema || 1) < 2) {
  if (!Array.isArray(settings.routines)) settings.routines = structuredClone(DEFAULTS.routines);
  if (!THEMES_KEYS.includes(settings.theme)) settings.theme = 'classic';
}
if (!['classic', 'command', 'hub', 'planner', 'lounge'].includes(settings.shell)) settings.shell = 'classic';
if (!['home', 'pro'].includes(settings.design)) settings.design = 'home';
if (!/^(\d\d-\d\d)?$/.test(settings.pro.birthday || '')) settings.pro.birthday = '';
// Design-Werte mit festem Bereich (auch aus Design-Codes): kaputte Werte auf Standard zuruecksetzen
const DESIGN_OK = { accent: (v) => /^#[0-9a-f]{6}$/i.test(v), scale: (v) => Number.isFinite(v) && v >= 0.85 && v <= 1.25, effectAmount: (v) => Number.isFinite(v) && v >= 10 && v <= 150 };
for (const [k, ok] of Object.entries(DESIGN_OK)) if (!ok(settings[k])) settings[k] = DEFAULTS[k];
settings.schema = SCHEMA;

// ---------- Seiten / Profile (Gaming, Arbeit, Chill) ----------
// Jedes Profil hat ein eigenes Widget-Layout. settings.layout zeigt immer auf das Layout
// des aktiven Profils (dasselbe Objekt), damit der restliche Code unveraendert bleibt.
function presetLayout(on) {
  const ids = [...on.map((x) => x[0]), ...Object.keys(WIDGETS).filter((id) => !on.find((x) => x[0] === id))];
  return ids.map((id) => {
    const o = on.find((x) => x[0] === id);
    return { id, size: o ? o[1] : NEW_SIZES[id] || 'm', on: !!o };
  });
}
export const PROFILE_ICONS = ['gamepad', 'todo', 'moonz', 'music', 'trophy', 'note', 'sun', 'star', 'flame', 'zap'];
if (!settings.profiles.length) {
  settings.profiles = [
    { id: 'gaming', name: 'Gaming', icon: 'gamepad', from: '17:00', layout: settings.layout },
    { id: 'work', name: 'Arbeit', icon: 'todo', from: '08:00', layout: presetLayout([['clock', 's'], ['weather', 's'], ['timer', 's'], ['calendar', 'm'], ['todo', 'm'], ['notes', 'm'], ['habits', 'm'], ['system', 'f']]) },
    { id: 'chill', name: 'Chill', icon: 'moonz', from: '22:00', layout: presetLayout([['media', 'm'], ['weather', 's'], ['clock', 's'], ['streams', 'l'], ['habits', 's'], ['gallery', 'm'], ['lolnews', 'm']]) },
  ];
}
for (const p of settings.profiles) {
  if (!Array.isArray(p.layout)) p.layout = presetLayout([]);
  // neue Widgets aus spaeteren Versionen ergaenzen
  for (const id of Object.keys(WIDGETS)) {
    if (!p.layout.find((w) => w.id === id)) p.layout.push({ id, size: NEW_SIZES[id] || 'm', on: p.id === settings.profiles[0].id && !NEW_OFF.includes(id) });
  }
  p.layout = p.layout.filter((w) => WIDGETS[w.id]);
}
if (!settings.profiles.find((p) => p.id === settings.activeProfile)) settings.activeProfile = settings.profiles[0].id;
settings.layout = settings.profiles.find((p) => p.id === settings.activeProfile).layout;
export function activeProfile() { return settings.profiles.find((p) => p.id === settings.activeProfile); }

const listeners = new Set();
export function onSettings(fn) { listeners.add(fn); }
export function saveSettings(changedKey) {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) {
    console.error('Einstellungen konnten nicht gespeichert werden', e);
    toast('Speicher voll: Änderung konnte nicht gespeichert werden. Eigene Logos oder Bilder entfernen.', true);
  }
  listeners.forEach((fn) => { try { fn(changedKey); } catch (e) { console.error(e); } });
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
// Geheime Werte: API-Schluessel, Gruppen-Code der Freunde und private Kalender-Links.
// Sie kommen nur mit in die Sicherung, wenn man das ausdruecklich einschaltet.
const SECRETS = [['riot', 'apiKey'], ['valorant', 'apiKey'], ['jarvis', 'apiKey'], ['jarvis', 'groqKey'], ['jarvis', 'geminiKey'], ['friends', 'code']];
export function exportAll(withSecrets = !!settings.backup?.withKeys) {
  const s = JSON.parse(JSON.stringify(settings));
  if (!withSecrets) {
    for (const [a, b] of SECRETS) if (s[a] && b in s[a]) s[a][b] = '';
    s.icsUrls = [];
    s.secretsRemoved = true;
  }
  return JSON.stringify({ settings: s, notes, events, todos, playtime, alarms, habits, usage, todoLog, version: 3 }, null, 2);
}
export function importAll(text) {
  const data = JSON.parse(text);
  if (!data || typeof data !== 'object' || !data.settings || typeof data.settings !== 'object' || Array.isArray(data.settings)) throw new Error('Das ist keine Homescreen-Sicherung');
  if (data.settings?.secretsRemoved) {
    // Sicherung ohne Schluessel: die aktuell eingetragenen Schluessel behalten
    for (const [a, b] of SECRETS) if (data.settings[a] && settings[a]?.[b] && !data.settings[a][b]) data.settings[a][b] = settings[a][b];
    if (!data.settings.icsUrls?.length) data.settings.icsUrls = settings.icsUrls || [];
  }
  if (data.settings) delete data.settings.secretsRemoved;
  if (data.settings) localStorage.setItem(KEY, JSON.stringify(data.settings));
  if (data.notes) localStorage.setItem(NKEY, JSON.stringify(data.notes));
  if (data.events) localStorage.setItem(EKEY, JSON.stringify(data.events));
  if (data.todos) localStorage.setItem(TKEY, JSON.stringify(data.todos));
  if (data.playtime) localStorage.setItem(PKEY, JSON.stringify(data.playtime));
  if (data.alarms) localStorage.setItem(AKEY, JSON.stringify(data.alarms));
  if (data.habits) localStorage.setItem(HKEY, JSON.stringify(data.habits));
  if (data.usage) localStorage.setItem(UKEY, JSON.stringify(data.usage));
  if (data.todoLog) localStorage.setItem(DKEY, JSON.stringify(data.todoLog));
  location.reload();
}

export const uid = () => Math.random().toString(36).slice(2, 10);

// ---------- To-dos ----------
const TKEY = 'homescreen.todos.v1';
export const todos = load(TKEY, []);
export function saveTodos() { localStorage.setItem(TKEY, JSON.stringify(todos)); }

// ---------- Spielzeit (Sekunden pro Tag und Spiel) ----------
const PKEY = 'homescreen.playtime.v1';
export const playtime = load(PKEY, {});
export function savePlaytime() { localStorage.setItem(PKEY, JSON.stringify(playtime)); }

// ---------- Wecker ----------
const AKEY = 'homescreen.alarms.v1';
export const alarms = load(AKEY, []);
export function saveAlarms() { localStorage.setItem(AKEY, JSON.stringify(alarms)); }

// ---------- Gewohnheiten (Wasser, Sport, Lernen …) ----------
const HKEY = 'homescreen.habits.v1';
export const habits = load(HKEY, {
  list: [
    { id: 'water', name: 'Wasser trinken', icon: '💧', goal: 8, unit: 'Gläser' },
    { id: 'sport', name: 'Sport', icon: '🏃', goal: 1, unit: '' },
    { id: 'learn', name: 'Lernen', icon: '📚', goal: 1, unit: '' },
  ],
  log: {},
});
export function saveHabits() { localStorage.setItem(HKEY, JSON.stringify(habits)); }

// ---------- Aktive Zeit am PC (Sekunden pro Tag) ----------
const UKEY = 'homescreen.usage.v1';
export const usage = load(UKEY, {});
export function saveUsage() { localStorage.setItem(UKEY, JSON.stringify(usage)); }

// ---------- Design teilen (ohne persoenliche Daten) ----------
const DESIGN_KEYS = ['accent', 'accentFromCover', 'background', 'glass', 'scale', 'effect', 'effectAmount', 'snowCaps', 'rightbar', 'showSeconds', 'theme', 'shell', 'design'];
export function exportDesign() {
  const d = { v: 1, profiles: settings.profiles.map((p) => ({ name: p.name, icon: p.icon, from: p.from, layout: p.layout.map((w) => [w.id, w.size, w.on ? 1 : 0]) })) };
  for (const k of DESIGN_KEYS) d[k] = settings[k];
  const bytes = new TextEncoder().encode(JSON.stringify(d));
  let bin = ''; bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return 'HSD1.' + btoa(bin);
}
export function parseDesign(code) {
  const raw = String(code).trim().replace(/\s+/g, '');
  if (!raw.startsWith('HSD1.')) throw new Error('Kein Homescreen-Design-Code');
  const bin = atob(raw.slice(5));
  const d = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
  if (d.v !== 1) throw new Error('Unbekannte Version');
  return d;
}
// allowed: erlaubte Werte je Schluessel (z. B. { theme: ['classic', …] }); unbekannte Werte werden uebersprungen
export function applyDesign(d, allowed = {}) {
  for (const k of DESIGN_KEYS) {
    if (!(k in d) || typeof d[k] !== typeof DEFAULTS[k]) continue;
    if (DESIGN_OK[k] && !DESIGN_OK[k](d[k])) continue;
    if (allowed[k] && !allowed[k].includes(d[k])) continue;
    settings[k] = d[k];
  }
  if (Array.isArray(d.profiles) && d.profiles.length) {
    settings.profiles = d.profiles.slice(0, 8).map((p, i) => {
      const layout = (p.layout || []).filter((w) => WIDGETS[w[0]] && SIZES[w[1]]).map((w) => ({ id: w[0], size: w[1], on: !!w[2] }));
      for (const id of Object.keys(WIDGETS)) if (!layout.find((w) => w.id === id)) layout.push({ id, size: NEW_SIZES[id] || 'm', on: false });
      return { id: 'p' + i + uid(), name: String(p.name || 'Profil').slice(0, 20), icon: PROFILE_ICONS.includes(p.icon) ? p.icon : 'grid', from: /^\d\d:\d\d$/.test(p.from) ? p.from : '', layout };
    });
    settings.activeProfile = settings.profiles[0].id;
    settings.layout = settings.profiles[0].layout;
  }
  localStorage.setItem(KEY, JSON.stringify(settings));
}

// ---------- Erledigte To-dos pro Tag (fuer den Wochenrueckblick) ----------
const DKEY = 'homescreen.tododone.v1';
export const todoLog = load(DKEY, {});
// at: Zeitpunkt des Erledigens (beim Abhaken rueckgaengig: der Tag, an dem es erledigt wurde)
export function logTodo(done, at = Date.now()) {
  const d = new Date(at || Date.now());
  const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  todoLog[k] = Math.max(0, (todoLog[k] || 0) + (done ? 1 : -1));
  localStorage.setItem(DKEY, JSON.stringify(todoLog));
}
