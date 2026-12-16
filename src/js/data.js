// Holt regelmaessig Daten (System, Musik, Wetter, Discord, Online-Kalender)
// und verteilt sie an die Widgets.
import { invoke, fetchJson, fetchText } from './api.js';
import { settings, events as localEvents } from './store.js';

const subs = {};
export const state = {
  stats: null, statsHistory: [], media: null, weather: null, weatherError: null,
  discord: { running: false, server: null, error: null }, icsEvents: [], icsError: null, running: {},
};

export function on(topic, fn) {
  (subs[topic] ||= new Set()).add(fn);
  return () => subs[topic].delete(fn);
}
export function emit(topic) { subs[topic]?.forEach((fn) => { try { fn(state); } catch (e) { console.error(e); } }); }

const HISTORY = 90;

async function pollStats() {
  try {
    const s = await invoke('system_stats');
    if (s) {
      state.stats = s;
      state.statsHistory.push({ t: Date.now(), cpu: s.cpu, ram: (s.ram_used / s.ram_total) * 100, gpu: s.gpu });
      if (state.statsHistory.length > HISTORY) state.statsHistory.shift();
      emit('stats');
    }
  } catch (e) { console.warn('stats', e); }
}

async function pollMedia() {
  try {
    state.media = await invoke('media_info');
    state.mediaAt = Date.now();
    emit('media');
  } catch (e) { console.warn('media', e); }
}

export async function mediaControl(action) {
  await invoke('media_control', { action });
  setTimeout(pollMedia, 250);
  setTimeout(pollMedia, 900);
}

export async function loadWeather() {
  const { lat, lon } = settings.weather;
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}`
    + '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,relative_humidity_2m,is_day'
    + '&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max'
    + '&timezone=auto&forecast_days=6';
  try {
    state.weather = await fetchJson(url);
    state.weatherError = null;
  } catch (e) {
    state.weatherError = 'Wetter nicht erreichbar (Internet?)';
  }
  emit('weather');
}

export async function searchCity(name) {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=6&language=de&format=json`;
  const r = await fetchJson(url);
  return r.results || [];
}

async function pollDiscord() {
  const games = settings.games.filter((g) => g.process);
  const names = ['Discord.exe', ...games.map((g) => g.process)];
  try {
    const res = await invoke('process_running', { names });
    state.discord.running = !!res?.[0];
    games.forEach((g, i) => { state.running[g.id] = !!res?.[i + 1]; });
  } catch { /* ignorieren */ }
  if (settings.discordServer) {
    try {
      state.discord.server = await fetchJson(`https://discord.com/api/guilds/${settings.discordServer.trim()}/widget.json`);
      state.discord.error = state.discord.server.code ? 'Server-Widget ist nicht aktiviert' : null;
    } catch (e) {
      state.discord.server = null;
      state.discord.error = 'Server-Widget ist nicht aktiviert oder ID falsch';
    }
  } else {
    state.discord.server = null;
    state.discord.error = null;
  }
  emit('discord');
  emit('games');
}

// ---------- Online-Kalender (ICS, z. B. Google Kalender "Geheime Adresse") ----------
function parseIcsDate(v, params = '') {
  const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/);
  if (!m) return null;
  const [, y, mo, d, h, mi, s, z] = m;
  const allDay = !h || /VALUE=DATE(?!-)/.test(params);
  if (allDay) return { date: new Date(+y, +mo - 1, +d), allDay: true };
  if (z) return { date: new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +s)), allDay: false };
  return { date: new Date(+y, +mo - 1, +d, +h, +mi, +s), allDay: false };
}

export function parseIcs(text, source) {
  const lines = text.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
  const out = [];
  let ev = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') ev = {};
    else if (line === 'END:VEVENT') {
      if (ev?.start) out.push(ev);
      ev = null;
    } else if (ev) {
      const idx = line.indexOf(':');
      if (idx < 0) continue;
      const [name, ...params] = line.slice(0, idx).split(';');
      const value = line.slice(idx + 1);
      if (name === 'SUMMARY') ev.title = value.replace(/\\,/g, ',').replace(/\\n/g, ' ').replace(/\\;/g, ';');
      else if (name === 'DTSTART') ev.start = parseIcsDate(value, params.join(';'));
      else if (name === 'RRULE') ev.rrule = Object.fromEntries(value.split(';').map((p) => p.split('=')));
    }
  }
  // Wiederholungen im Zeitraum -60 bis +400 Tage aufloesen
  const from = new Date(); from.setDate(from.getDate() - 60);
  const to = new Date(); to.setDate(to.getDate() + 400);
  const res = [];
  for (const e of out) {
    const base = e.start.date;
    const push = (d) => res.push({ date: d, allDay: e.start.allDay, title: e.title || '(ohne Titel)', source });
    if (!e.rrule) { if (base >= from && base <= to) push(base); continue; }
    const freq = e.rrule.FREQ; const interval = +(e.rrule.INTERVAL || 1);
    const until = e.rrule.UNTIL ? parseIcsDate(e.rrule.UNTIL)?.date : null;
    let count = e.rrule.COUNT ? +e.rrule.COUNT : Infinity;
    const d = new Date(base);
    for (let i = 0; i < 1000 && count > 0; i++) {
      if (until && d > until) break;
      if (d > to) break;
      if (d >= from) push(new Date(d));
      count--;
      if (freq === 'DAILY') d.setDate(d.getDate() + interval);
      else if (freq === 'WEEKLY') d.setDate(d.getDate() + 7 * interval);
      else if (freq === 'MONTHLY') d.setMonth(d.getMonth() + interval);
      else if (freq === 'YEARLY') d.setFullYear(d.getFullYear() + interval);
      else break;
    }
  }
  return res;
}

export async function loadIcs() {
  const all = [];
  state.icsError = null;
  for (const url of settings.icsUrls.filter(Boolean)) {
    try {
      const fixed = url.trim().replace(/^webcal:\/\//i, 'https://');
      all.push(...parseIcs(await fetchText(fixed), 'Online'));
    } catch (e) {
      state.icsError = 'Ein Online-Kalender konnte nicht geladen werden';
    }
  }
  state.icsEvents = all;
  emit('events');
}

/** Alle Termine (eigene + online) fuer einen Tag, sortiert. */
export function eventsOn(day) {
  const key = dayKey(day);
  const own = localEvents.filter((e) => e.date === key || (e.yearly && e.date.slice(5) === key.slice(5)))
    .map((e) => ({ ...e, own: true }));
  const ics = state.icsEvents.filter((e) => dayKey(e.date) === key).map((e) => ({
    title: e.title, time: e.allDay ? '' : `${pad(e.date.getHours())}:${pad(e.date.getMinutes())}`, source: e.source,
  }));
  return [...own, ...ics].sort((a, b) => (a.time || '').localeCompare(b.time || ''));
}

export const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// ---------- Start ----------
const timers = [];
export function startPolling() {
  pollStats(); pollMedia(); loadWeather(); pollDiscord(); loadIcs();
  timers.push(setInterval(pollStats, 2000));
  timers.push(setInterval(pollMedia, 2000));
  timers.push(setInterval(pollDiscord, 15000));
  timers.push(setInterval(loadWeather, 15 * 60 * 1000));
  timers.push(setInterval(loadIcs, 30 * 60 * 1000));
}
export const refreshDiscord = pollDiscord;
