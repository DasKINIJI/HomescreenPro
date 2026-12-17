// Holt regelmaessig Daten (System, Musik, Wetter, Discord, Online-Kalender)
// und verteilt sie an die Widgets.
import { invoke, fetchJson, fetchText } from './api.js';
import { settings, saveSettings, events as localEvents, playtime, savePlaytime } from './store.js';

const subs = {};
export const state = {
  stats: null, statsHistory: [], media: null, weather: null, weatherError: null,
  discord: { running: false, server: null, error: null }, icsEvents: [], icsError: null, running: {},
  net: null, netHistory: [], ping: null, pingHistory: [], temps: null, audio: null,
  league: null, leagueError: null, leagueLoading: false, streams: [],
};

export function on(topic, fn) {
  (subs[topic] ||= new Set()).add(fn);
  return () => subs[topic].delete(fn);
}
export function emit(topic) { subs[topic]?.forEach((fn) => { try { fn(state); } catch (e) { console.error(e); } }); }
// Discord-Tasten (send_keys) gehen ans Fenster vorne, oft Homescreen selbst: dessen Kuerzel kurz nicht ausloesen
export const keysInjected = () => !!state.keysBusy || Date.now() - (state.keysAt || 0) < 500;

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

// Zaehler je Abfrage: nur die neueste Antwort wird uebernommen (aeltere, langsame Antworten verwerfen)
let weatherSeq = 0, leagueSeq = 0, streamSeq = 0;
export async function loadWeather() {
  const seq = ++weatherSeq;
  const { lat, lon } = settings.weather;
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}`
    + '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,relative_humidity_2m,is_day'
    + '&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max'
    + '&timezone=auto&forecast_days=6';
  try {
    const w = await fetchJson(url);
    if (seq !== weatherSeq) return;
    state.weather = w;
    state.weatherError = null;
  } catch (e) {
    if (seq !== weatherSeq) return;
    state.weatherError = 'Wetter nicht erreichbar (Internet?)';
  }
  emit('weather');
}

export async function searchCity(name) {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=6&language=de&format=json`;
  const r = await fetchJson(url);
  return r.results || [];
}

// Treffer aus searchCity als Wetter-Ort speichern
export function setCity(r) {
  settings.weather = { city: r.name, region: r.admin1 || r.country || '', lat: r.latitude, lon: r.longitude };
  saveSettings('weather'); loadWeather();
}

const procNames = (g) => (g.process || '').split(',').map((x) => x.trim()).filter(Boolean);
// Launcher und Chat-Programme (Steam, Discord, Spotify …) sind keine Spiele: keine Spielzeit, kein Game-Modus
const LAUNCHER_NAME = /^(steam|epic games|discord|spotify|battle\.net|ea app|ubisoft connect)$/i;
const LAUNCHER_PROC = /^(steam|steamwebhelper|epicgameslauncher|discord|spotify|battle\.net|eadesktop|upc|ubisoftconnect)\.exe$/i;
export const isLauncher = (g) => !!g && (LAUNCHER_NAME.test(String(g.name || '').trim()) || (procNames(g).length > 0 && procNames(g).every((p) => LAUNCHER_PROC.test(p))));
/** Spielzeit-Eintraege eines Tages ohne Launcher (auch alte, schon gezaehlte Werte) */
export const playEntries = (day) => Object.entries(day || {}).filter(([id]) => !isLauncher(settings.games.find((g) => g.id === id)));
let lastTrack = Date.now();

async function pollDiscord() {
  const games = settings.games.filter((g) => procNames(g).length);
  const names = ['Discord.exe'];
  const ranges = games.map((g) => { const st = names.length; names.push(...procNames(g)); return [st, names.length]; });
  try {
    const res = await invoke('process_running', { names });
    state.discord.running = !!res?.[0];
    games.forEach((g, i) => { state.running[g.id] = res.slice(ranges[i][0], ranges[i][1]).some(Boolean); });
    emit('running');
    // Spielzeit mitzaehlen (nur Luecken bis 2 Minuten, sonst war der PC aus/im Ruhezustand)
    const now = Date.now();
    const gap = (now - lastTrack) / 1000;
    lastTrack = now;
    if (gap > 0 && gap < 120) {
      const k = dayKey(new Date());
      // Laufen zwei Spiele gleichzeitig, wird die Zeit geteilt (sonst zaehlt sie doppelt)
      const playing = games.filter((g) => state.running[g.id] && !isLauncher(g));
      for (const g of playing) (playtime[k] ||= {})[g.id] = (playtime[k][g.id] || 0) + gap / playing.length;
      if (playing.length) { savePlaytime(); emit('playtime'); }
    }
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

const ICS_WD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
function parseIcs(text, source) {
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
      else if (name === 'DTEND') ev.end = parseIcsDate(value, params.join(';'));
      else if (name === 'DURATION') ev.dur = value.trim();
      else if (name === 'RRULE') ev.rrule = Object.fromEntries(value.split(';').map((p) => p.split('=')));
      else if (name === 'EXDATE') for (const v of value.split(',')) { const x = parseIcsDate(v.trim(), params.join(';')); if (x) (ev.ex ||= []).push(x.date); }
      else if (name === 'RECURRENCE-ID') ev.rid = parseIcsDate(value, params.join(';'));
      else if (name === 'UID') ev.uid = value;
      else if (name === 'STATUS') ev.status = value.trim().toUpperCase();
    }
  }
  // Einzeln geaenderte oder abgesagte Termine einer Serie (RECURRENCE-ID) ersetzen den Serientermin an diesem Tag
  const moved = new Map();
  for (const e of out) if (e.uid && e.rid) { if (!moved.has(e.uid)) moved.set(e.uid, []); moved.get(e.uid).push(e.rid.date); }
  // Wiederholungen im Zeitraum -60 bis +400 Tage aufloesen
  const from = new Date(); from.setDate(from.getDate() - 60);
  const to = new Date(); to.setDate(to.getDate() + 400);
  const res = [];
  for (const e of out) {
    if (e.status === 'CANCELLED') continue;
    const base = e.start.date;
    // Mehrtaegige Termine (DTEND ist exklusiv, oder DURATION): an jedem Tag bis einschliesslich `last` zeigen
    const dm = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(e.dur || '');
    const durDays = e.start.allDay
      ? (e.end ? Math.round((new Date(e.end.date.getFullYear(), e.end.date.getMonth(), e.end.date.getDate()) - base) / 864e5) : dm ? (+dm[1] || 0) * 7 + (+dm[2] || 0) : 1)
      : 0;
    const durMs = !e.start.allDay ? (e.end ? e.end.date - base : dm ? (((+dm[1] || 0) * 7 + (+dm[2] || 0)) * 86400 + (+dm[3] || 0) * 3600 + (+dm[4] || 0) * 60 + (+dm[5] || 0)) * 1000 : 0) : 0;
    const lastDay = (d) => (e.start.allDay
      ? dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + Math.max(1, durDays) - 1))
      : dayKey(new Date(d.getTime() + Math.max(0, durMs - 1))));
    const push = (d) => res.push({ date: d, last: lastDay(d), allDay: e.start.allDay, title: e.title || '(ohne Titel)', source });
    if (!e.rrule) { if (base >= from && base <= to) push(base); continue; }
    // Ausgenommene Tage (EXDATE) und einzeln geaenderte Termine (RECURRENCE-ID) nicht doppelt bzw. gar nicht zeigen
    const key = (d) => (e.start.allDay ? dayKey(d) : `${dayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`);
    const ex = new Set([...(e.ex || []), ...(moved.get(e.uid) || [])].map(key));
    const freq = e.rrule.FREQ; const interval = Math.max(1, +(e.rrule.INTERVAL || 1) || 1);
    const until = e.rrule.UNTIL ? parseIcsDate(e.rrule.UNTIL)?.date : null;
    let count = e.rrule.COUNT ? +e.rrule.COUNT : Infinity;
    // BYDAY: "MO,WE" (woechentlich/taeglich) oder "2TU", "-1FR" (monatlich)
    const byday = String(e.rrule.BYDAY || '').split(',').map((x) => x.trim().match(/^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/)).filter(Boolean)
      .map((m) => ({ n: m[1] ? +m[1] : 0, wd: ICS_WD.indexOf(m[2]) }));
    // Ein Vorkommen: false = Serie zu Ende (UNTIL, COUNT oder Zeitraum)
    const take = (d) => {
      if ((until && d > until) || d > to) return false;
      if (d < base) return true;
      if (count <= 0) return false;
      count--;
      if (d >= from && !ex.has(key(d))) push(new Date(d));
      return true;
    };
    const at = (y, mo, day) => new Date(y, mo, day, base.getHours(), base.getMinutes(), base.getSeconds());
    if (freq === 'WEEKLY' && byday.length) {
      const days = [...new Set(byday.map((b) => (b.wd + 6) % 7))].sort((a, b) => a - b); // Montag = 0
      const mon = (base.getDay() + 6) % 7;
      week: for (let w = 0; w < 1000; w++) {
        for (const off of days) if (!take(at(base.getFullYear(), base.getMonth(), base.getDate() - mon + w * 7 * interval + off))) break week;
      }
    } else if (freq === 'MONTHLY' && byday.length) {
      month: for (let m = 0; m < 600; m++) {
        const y = base.getFullYear(), mo = base.getMonth() + m * interval;
        const last = new Date(y, mo + 1, 0).getDate();
        const hits = new Set();
        for (const b of byday) {
          const all = [];
          for (let day = 1; day <= last; day++) if (new Date(y, mo, day).getDay() === b.wd) all.push(day);
          if (!b.n) all.forEach((day) => hits.add(day));
          else { const day = b.n > 0 ? all[b.n - 1] : all[all.length + b.n]; if (day) hits.add(day); }
        }
        for (const day of [...hits].sort((a, b) => a - b)) if (!take(at(y, mo, day))) break month;
      }
    } else {
      // Jedes Vorkommen vom Starttermin aus berechnen. Gibt es den Tag im Monat nicht (31. im November,
      // 29. Februar), faellt das Vorkommen aus (RFC 5545) statt in den Folgemonat zu rutschen.
      const y = base.getFullYear(), mo = base.getMonth(), day = base.getDate();
      for (let i = 0; i < 3000; i++) {
        let d;
        if (freq === 'DAILY') d = at(y, mo, day + i * interval);
        else if (freq === 'WEEKLY') d = at(y, mo, day + i * 7 * interval);
        else if (freq === 'MONTHLY') { d = at(y, mo + i * interval, day); if (d.getDate() !== day) { if (d > to) break; continue; } }
        else if (freq === 'YEARLY') { d = at(y + i * interval, mo, day); if (d.getMonth() !== mo) { if (d > to) break; continue; } }
        else break;
        const skipDay = freq === 'DAILY' && byday.length && !byday.some((b) => b.wd === d.getDay());
        if (!skipDay && !take(d)) break;
      }
    }
  }
  return res;
}

export async function loadIcs() {
  const all = [], bad = [];
  state.icsError = null;
  for (const url of settings.icsUrls.filter(Boolean)) {
    try {
      const fixed = url.trim().replace(/^webcal:\/\//i, 'https://');
      const text = await fetchText(fixed);
      // Eine normale Webseite (z. B. die Kalender-Ansicht statt der iCal-Adresse) ist kein Kalender
      if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error('keine iCal-Datei');
      all.push(...parseIcs(text, 'Online'));
    } catch (e) {
      bad.push(url);
      state.icsError = 'Ein Online-Kalender konnte nicht geladen werden';
    }
  }
  state.icsEvents = all;
  emit('events');
  return bad; // Adressen, die nicht geladen werden konnten
}

/** Alle Termine (eigene + online) fuer einen Tag, sortiert. */
export function eventsOn(day) {
  const key = dayKey(day);
  // Jaehrlich am 29.02.: in Jahren ohne Schalttag am 28.02. zeigen
  const leap = new Date(day.getFullYear(), 1, 29).getDate() === 29;
  const md = key.slice(5);
  const sameDay = (d) => d === md || (!leap && md === '02-28' && d === '02-29');
  const own = localEvents.filter((e) => e.date === key || (e.yearly && sameDay(e.date.slice(5))))
    .map((e) => ({ ...e, own: true }));
  // Mehrtaegige Termine an jedem ihrer Tage; an Folgetagen ohne Uhrzeit (laeuft schon)
  const ics = state.icsEvents.filter((e) => { const k = dayKey(e.date); return k === key || (k < key && e.last >= key); }).map((e) => ({
    title: e.title, time: e.allDay || dayKey(e.date) !== key ? '' : `${pad(e.date.getHours())}:${pad(e.date.getMinutes())}`, source: e.source,
  }));
  const bd = (settings.birthdays || []).filter((b) => sameDay(b.date)).map((b) => ({ title: `🎂 ${b.name}${b.year ? ` (${day.getFullYear() - b.year})` : ''}`, time: '', birthday: true }));
  return [...bd, ...own, ...ics].sort((a, b) => (a.time || '').localeCompare(b.time || ''));
}

export const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// ---------- Netzwerk, Ping, Temperaturen, Audio ----------
async function pollNet() {
  if (state.gaming) return;
  try {
    state.net = await invoke('net_stats');
    if (state.net) { state.netHistory.push(state.net); if (state.netHistory.length > 60) state.netHistory.shift(); }
    emit('net');
  } catch { /* ignorieren */ }
}
async function pollPing() {
  if (state.gaming) return;
  try {
    state.ping = await invoke('ping', { host: settings.pingHost || '1.1.1.1' });
    state.pingHistory.push(state.ping); if (state.pingHistory.length > 60) state.pingHistory.shift();
    emit('net');
  } catch { /* ignorieren */ }
}
async function pollTemps() {
  try { state.temps = await invoke('temps'); emit('stats'); } catch { /* ignorieren */ }
}
export async function pollAudio() {
  try { state.audio = await invoke('audio_state'); emit('audio'); } catch { /* ignorieren */ }
}

// ---------- League of Legends (offizielle Riot-API) ----------
const RIOT_ROUTING = { euw1: 'europe', eun1: 'europe', tr1: 'europe', ru: 'europe', na1: 'americas', br1: 'americas', la1: 'americas', la2: 'americas', kr: 'asia', jp1: 'asia', oc1: 'sea' };
export const RIOT_REGIONS = { euw1: 'EU West', eun1: 'EU Nordic & East', na1: 'Nordamerika', tr1: 'Türkei', kr: 'Korea', br1: 'Brasilien', oc1: 'Ozeanien' };
async function riot(url) {
  return JSON.parse(await invoke('fetch_text', { url, headers: { 'X-Riot-Token': settings.riot.apiKey.trim() } }));
}
// Region-Kuerzel wie bei League of Graphs / op.gg
const LOG_REGIONS = { euw1: 'euw', eun1: 'eune', na1: 'na', tr1: 'tr', kr: 'kr', br1: 'br', oc1: 'oce' };

/** Liest Riot-ID und Region aus einem League-of-Graphs-Link. */
export function parseProfileUrl(url) {
  const m = String(url).match(/leagueofgraphs\.com\/(?:[a-z]{2}\/)?summoner\/([a-z]+)\/([^/?#]+)/i);
  if (!m) return null;
  const region = Object.entries(LOG_REGIONS).find(([, v]) => v === m[1].toLowerCase())?.[0] || 'euw1';
  const raw = decodeURIComponent(m[2].replace(/\+/g, ' '));
  const i = raw.lastIndexOf('-');
  if (i < 1) return null;
  return { riotId: `${raw.slice(0, i)}#${raw.slice(i + 1)}`, region };
}
export function profileUrl() {
  const r = settings.riot;
  if (!r.riotId.includes('#')) return '';
  const [n, t] = r.riotId.split('#');
  return `https://www.leagueofgraphs.com/summoner/${LOG_REGIONS[r.region] || 'euw'}/${encodeURIComponent(n.trim()).replace(/%20/g, '+')}-${encodeURIComponent(t.trim())}`;
}

// ---------- Daten aus dem League-Client (ohne Schluessel) ----------
const LCACHE = 'homescreen.league.cache.v1';
async function lcu(path) {
  return JSON.parse(await invoke('lcu_get', { path, installDir: settings.riot.installDir || null }));
}
let champMap = null;
async function champions(ver) {
  if (champMap) return champMap;
  try {
    const d = JSON.parse(await invoke('fetch_text', { url: `https://ddragon.leagueoflegends.com/cdn/${ver}/data/de_DE/champion.json` }));
    champMap = {};
    for (const c of Object.values(d.data)) champMap[c.key] = c.id;
  } catch { champMap = {}; }
  return champMap;
}
async function loadFromClient(stale) {
  try {
    const summ = await lcu('/lol-summoner/v1/current-summoner');
    const [ranked, hist, versions] = await Promise.all([
      lcu('/lol-ranked/v1/current-ranked-stats').catch(() => ({ queues: [] })),
      lcu('/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=0&endIndex=9').catch(() => ({ games: { games: [] } })),
      invoke('fetch_text', { url: 'https://ddragon.leagueoflegends.com/api/versions.json' }).then(JSON.parse).catch(() => ['15.1.1']),
    ]);
    const cm = await champions(versions[0]);
    const entries = (ranked.queues || []).filter((q) => q.tier && q.tier !== 'NONE')
      .map((q) => ({ queueType: q.queueType, tier: q.tier, rank: q.division, leaguePoints: q.leaguePoints, wins: q.wins, losses: q.losses }));
    const matches = (hist.games?.games || []).map((g) => {
      const p = g.participants?.[0] || {}; const st = p.stats || {};
      return { champ: cm[String(p.championId)] || 'Unknown', k: st.kills, d: st.deaths, a: st.assists, win: !!st.win, queue: g.queueId, end: g.gameCreation + (g.gameDuration || 0) * 1000, dur: g.gameDuration };
    }).sort((a, b) => b.end - a.end).slice(0, 8);
    const data = {
      name: summ.gameName || summ.displayName, tag: summ.tagLine || '', level: summ.summonerLevel, icon: summ.profileIconId,
      ver: versions[0], entries, matches, source: 'client', at: Date.now(),
    };
    localStorage.setItem(LCACHE, JSON.stringify(data));
    if (stale()) return;
    if (data.tag && !settings.riot.riotId) { settings.riot.riotId = `${data.name}#${data.tag}`; }
    state.league = data; state.leagueError = null; state.leagueNote = null;
  } catch (e) {
    if (stale()) return;
    const cached = JSON.parse(localStorage.getItem(LCACHE) || 'null');
    if (cached) {
      state.league = cached;
      state.leagueNote = `Stand: ${new Date(cached.at).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })} · öffne den League-Client zum Aktualisieren`;
      state.leagueError = null;
    } else {
      state.league = null;
      state.leagueError = String(e).includes('CLIENT_CLOSED') ? 'CLIENT_CLOSED' : 'Daten aus dem League-Client konnten nicht gelesen werden.';
    }
  }
}

export async function loadLeague() {
  const seq = ++leagueSeq;
  const stale = () => seq !== leagueSeq;
  const r = settings.riot;
  state.leagueLoading = false; // eine aeltere, noch laufende Abfrage zaehlt nicht mehr
  if (!r.apiKey) { await loadFromClient(stale); if (!stale()) emit('league'); return; }
  state.leagueNote = null;
  if (!r.riotId) { state.leagueError = 'Riot-ID fehlt (Einstellungen → League of Legends).'; emit('league'); return; }
  const [name, tag] = r.riotId.split('#').map((x) => x.trim());
  if (!tag) { state.leagueError = 'Riot-ID bitte mit # angeben, z. B. Name#EUW'; emit('league'); return; }
  const route = RIOT_ROUTING[r.region] || 'europe';
  state.leagueLoading = true; emit('league');
  try {
    const acc = await riot(`https://${route}.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(name)}/${encodeURIComponent(tag)}`);
    const [summ, entries, ids, versions] = await Promise.all([
      riot(`https://${r.region}.api.riotgames.com/lol/summoner/v4/summoners/by-puuid/${acc.puuid}`),
      riot(`https://${r.region}.api.riotgames.com/lol/league/v4/entries/by-puuid/${acc.puuid}`),
      riot(`https://${route}.api.riotgames.com/lol/match/v5/matches/by-puuid/${acc.puuid}/ids?start=0&count=8`),
      invoke('fetch_text', { url: 'https://ddragon.leagueoflegends.com/api/versions.json' }).then(JSON.parse).catch(() => ['15.1.1']),
    ]);
    const matches = [];
    for (const id of ids) {
      try {
        const m = await riot(`https://${route}.api.riotgames.com/lol/match/v5/matches/${id}`);
        const p = m.info.participants.find((x) => x.puuid === acc.puuid);
        if (p) matches.push({ champ: p.championName, k: p.kills, d: p.deaths, a: p.assists, win: p.win, queue: m.info.queueId, end: m.info.gameEndTimestamp || m.info.gameCreation, dur: m.info.gameDuration });
      } catch { /* einzelnes Spiel ueberspringen */ }
    }
    if (stale()) return;
    state.league = { name: acc.gameName, tag: acc.tagLine, level: summ.summonerLevel, icon: summ.profileIconId, ver: versions[0], entries, matches, source: 'api' };
    state.leagueError = null;
  } catch (e) {
    if (stale()) return;
    const msg = String(e);
    state.leagueError = /HTTP 40[13]/.test(msg) ? 'API-Schlüssel ungültig oder abgelaufen. Neuen Schlüssel in den Einstellungen eintragen.'
      : /HTTP 404/.test(msg) ? 'Riot-ID nicht gefunden. Schreibweise und Region prüfen.'
      : /HTTP 429/.test(msg) ? 'Zu viele Anfragen, gleich nochmal versuchen.' : 'Riot-Server nicht erreichbar.';
  }
  state.leagueLoading = false;
  emit('league');
}

// ---------- Twitch / YouTube live ----------
export async function loadStreams() {
  if (state.gaming) return;
  const seq = ++streamSeq;
  const out = [];
  for (const raw of settings.streamers) {
    const s = raw.trim(); if (!s) continue;
    const yt = /youtube|^@/i.test(s);
    const name = s.replace(/^(https?:\/\/)?(www\.|m\.)?(twitch\.tv|youtube\.com)\//i, '').replace(/\/.*$/, '');
    const item = { name, platform: yt ? 'YouTube' : 'Twitch', live: false, title: '', game: '', url: '' };
    try {
      if (yt) {
        const handle = name.startsWith('@') ? name : '@' + name;
        item.url = `https://www.youtube.com/${handle}/live`;
        const html = await invoke('fetch_text', { url: item.url, headers: { Cookie: 'SOCS=CAI; CONSENT=YES+1', 'Accept-Language': 'de-DE' } });
        item.live = /"isLiveNow":true/.test(html) || /"isLive":true/.test(html);
        item.title = (html.match(/<meta name="title" content="([^"]*)"/) || [])[1] || '';
      } else {
        item.url = `https://www.twitch.tv/${name}`;
        const up = await invoke('fetch_text', { url: `https://decapi.me/twitch/uptime/${encodeURIComponent(name)}` });
        item.live = !/offline|not found|error/i.test(up);
        item.uptime = item.live ? up.replace(/, \d+ seconds?/, '').replace(/(\d+) days?/, '$1 T.').replace(/(\d+) hours?/, '$1 Std.').replace(/(\d+) minutes?/, '$1 Min.').replace(/,/g, '') : '';
        if (item.live) {
          item.title = await invoke('fetch_text', { url: `https://decapi.me/twitch/title/${encodeURIComponent(name)}` }).catch(() => '');
          item.game = await invoke('fetch_text', { url: `https://decapi.me/twitch/game/${encodeURIComponent(name)}` }).catch(() => '');
        }
      }
    } catch { item.error = true; }
    if (seq !== streamSeq) return; // Liste inzwischen geaendert (Streamer geloescht …): neuere Abfrage laeuft
    out.push(item);
  }
  state.streams = out;
  emit('streams');
}

// ---------- Start ----------
export function startPolling() {
  pollStats(); pollMedia(); loadWeather(); pollDiscord(); loadIcs();
  pollNet(); pollPing(); pollTemps(); pollAudio(); loadLeague(); loadStreams();
  // Laeuft das Fenster versteckt/minimiert, werden Anzeige-Abfragen pausiert (weniger Last).
  // Spiele-Erkennung (pollDiscord), Wetter, Kalender und LoL laufen weiter.
  // Beim Einblenden wird sofort nachgeholt, was versteckt ausgelassen wurde.
  const due = new Set();
  const vis = (fn, slow = 1) => { let n = 0; return () => { if (settings.perf?.pauseHidden && document.hidden) { due.add(fn); return; } if (settings.perf?.lowPower && ++n % (slow + 1)) return; fn(); }; };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { due.forEach((fn) => fn()); due.clear(); } });
  setInterval(vis(pollNet), 2000);
  setInterval(vis(pollPing), 5000);
  setInterval(vis(pollTemps), 10000);
  setInterval(vis(pollAudio), 5000);
  setInterval(loadLeague, 2 * 60 * 1000);
  setInterval(vis(loadStreams, 0), 3 * 60 * 1000);
  setInterval(vis(pollStats), 2000);
  setInterval(vis(pollMedia), 2000);
  setInterval(pollDiscord, 15000);
  setInterval(loadWeather, 15 * 60 * 1000);
  setInterval(loadIcs, 30 * 60 * 1000);
}
export const refreshDiscord = pollDiscord;
