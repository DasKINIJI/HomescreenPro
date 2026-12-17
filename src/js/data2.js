// Daten fuer Version 1.2: aktive PC-Zeit, League-News, Valorant, Steam-Bibliothek, Programme fuer die Suche.
import { invoke, isApp } from './api.js';
import { settings, saveSettings, usage, saveUsage } from './store.js';
import { state, emit, dayKey } from './data.js';

Object.assign(state, { lolnews: null, lolnewsError: null, valorant: null, valorantError: null, valorantLoading: false, focus: false });

// ---------- Aktive Zeit am PC (zaehlt nur, wenn Maus/Tastatur in den letzten 5 Minuten benutzt wurden) ----------
let lastU = Date.now();
async function pollUsage() {
  const now = Date.now();
  const gap = (now - lastU) / 1000;
  lastU = now;
  if (gap <= 0 || gap > 180) return;
  let idle = 0;
  try { idle = (await invoke('idle_seconds')) || 0; } catch { /* ignorieren */ }
  if (idle > 300) return;
  const k = dayKey(new Date());
  usage[k] = (usage[k] || 0) + gap;
  saveUsage();
  emit('usage');
}

// ---------- League of Legends: Patchnotes & News (offizielle Seite) ----------
const NEWS_CACHE = 'homescreen.lolnews.cache.v1';
const NEWS_BASE = 'https://www.leagueoflegends.com';

/** Liest Artikel aus einer Riot-News-Seite (die Seite enthaelt die Daten als JSON). */
export function parseRiotNews(html) {
  const out = [];
  const seen = new Set();
  const abs = (u) => (u.startsWith('http') ? u : NEWS_BASE + (u.startsWith('/') ? '' : '/') + u);
  const push = (o) => {
    if (!o.url || seen.has(o.url) || !o.title) return;
    seen.add(o.url); out.push(o);
  };
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (m) {
    const walk = (o, depth) => {
      if (!o || typeof o !== 'object' || depth > 40) return;
      if (Array.isArray(o)) { o.forEach((x) => walk(x, depth + 1)); return; }
      const url = o.action?.payload?.url || (typeof o.url === 'string' ? o.url : o.url?.url) || o.link?.url;
      const date = o.publishedAt || o.date || o.publishDate;
      if (typeof o.title === 'string' && url && date && !isNaN(Date.parse(date))) {
        push({
          title: o.title.trim(),
          url: abs(url),
          date,
          image: o.media?.url || o.media?.mobileUrl || o.banner?.url || o.imageUrl || '',
          category: o.category?.title || o.tag?.title || (Array.isArray(o.categories) ? o.categories[0]?.title : '') || '',
          text: (typeof o.description === 'string' ? o.description : o.description?.body || '').replace(/<[^>]+>/g, '').trim(),
        });
      }
      for (const v of Object.values(o)) if (v && typeof v === 'object') walk(v, depth + 1);
    };
    try { walk(JSON.parse(m[1]), 0); } catch { /* Seite hat sich geaendert */ }
  }
  if (!out.length) {
    // Ersatz: Links direkt aus dem HTML
    const re = /<a[^>]+href="([^"]*\/news\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
    let a;
    while ((a = re.exec(html))) {
      const title = (a[2].match(/<div[^>]*data-testid="card-title"[^>]*>([^<]+)/) || a[2].match(/>([^<>]{12,120})</) || [])[1];
      const date = (a[2].match(/datetime="([^"]+)"/) || [])[1] || '';
      const img = (a[2].match(/<img[^>]+src="([^"]+)"/) || [])[1] || '';
      if (title) push({ title: title.trim(), url: abs(a[1]), date, image: img, category: '', text: '' });
    }
  }
  return out.sort((x, y) => (Date.parse(y.date) || 0) - (Date.parse(x.date) || 0));
}

export async function loadLolNews() {
  try {
    const [upd, all] = await Promise.all([
      invoke('fetch_text', { url: `${NEWS_BASE}/de-de/news/game-updates/`, headers: { 'Accept-Language': 'de-DE' } }).then(parseRiotNews),
      invoke('fetch_text', { url: `${NEWS_BASE}/de-de/news/`, headers: { 'Accept-Language': 'de-DE' } }).then(parseRiotNews).catch(() => []),
    ]);
    const patches = upd.filter((n) => /patch/i.test(n.title + ' ' + n.url));
    const seen = new Set(patches.slice(0, 1).map((n) => n.url));
    const news = [...upd, ...all].filter((n) => !seen.has(n.url) && !seen.has(n.url) && seen.add(n.url))
      .sort((x, y) => (Date.parse(y.date) || 0) - (Date.parse(x.date) || 0)).slice(0, 12);
    if (!patches.length && !news.length) throw new Error('leer');
    state.lolnews = { patch: patches[0] || null, news, at: Date.now() };
    state.lolnewsError = null;
    localStorage.setItem(NEWS_CACHE, JSON.stringify(state.lolnews));
  } catch {
    const c = JSON.parse(localStorage.getItem(NEWS_CACHE) || 'null');
    state.lolnews = c;
    state.lolnewsError = c ? null : 'News konnten nicht geladen werden (Internet?)';
  }
  emit('lolnews');
}

// ---------- Valorant (HenrikDev-API, kostenloser Schluessel; Profil-Knopf oeffnet tracker.gg) ----------
export const VAL_REGIONS = { eu: 'Europa', na: 'Nordamerika', ap: 'Asien/Pazifik', kr: 'Korea', br: 'Brasilien', latam: 'Lateinamerika' };
const VAL_CACHE = 'homescreen.valorant.cache.v1';
export const VAL_TIERS = { Iron: 'Eisen', Bronze: 'Bronze', Silver: 'Silber', Gold: 'Gold', Platinum: 'Platin', Diamond: 'Diamant', Ascendant: 'Aufgestiegen', Immortal: 'Unsterblich', Radiant: 'Strahlend', Unrated: 'Ohne Rang', Unranked: 'Ohne Rang' };
export const valTier = (name) => String(name || 'Unrated').replace(/^[A-Za-z]+/, (w) => VAL_TIERS[w] || w);
export const valTierIcon = (id) => `https://media.valorant-api.com/competitivetiers/03621f52-342b-cf4e-4f86-9350a49c6d04/${id || 0}/smallicon.png`;

export function activeValAccount() {
  const v = settings.valorant;
  return v.accounts[v.active] || v.accounts[0] || null;
}
export function trackerUrl(riotId) {
  if (!riotId || !riotId.includes('#')) return 'https://tracker.gg/valorant';
  const [n, t] = riotId.split('#').map((x) => x.trim());
  return `https://tracker.gg/valorant/profile/riot/${encodeURIComponent(n)}%23${encodeURIComponent(t)}/overview`;
}
/** Riot-ID aus einem tracker.gg-Link lesen */
export function parseTrackerUrl(url) {
  const m = String(url).match(/tracker\.gg\/valorant\/profile\/riot\/([^/?#]+)/i);
  if (!m) return null;
  const id = decodeURIComponent(m[1]);
  return id.includes('#') ? id : null;
}
/** Eigene Riot-ID aus dem laufenden Riot-Client lesen (lokale Schnittstelle, kein Spielzugriff) */
export async function riotIdFromClient() {
  for (const path of ['/chat/v1/session', '/player-account/aliases/v1/active']) {
    try {
      const d = JSON.parse(await invoke('riot_client_get', { path }));
      const name = d.game_name || d.gameName;
      const tag = d.game_tag || d.tag_line || d.tagLine;
      if (name && tag) return `${name}#${tag}`;
    } catch { /* naechste Stelle versuchen */ }
  }
  return null;
}

async function henrik(path) {
  return JSON.parse(await invoke('fetch_text', { url: 'https://api.henrikdev.xyz' + path, headers: { Authorization: settings.valorant.apiKey.trim(), Accept: 'application/json' } }));
}

let valSeq = 0; // nur die neueste Abfrage schreibt state.valorant (Account-Wechsel waehrend des Ladens)
export async function loadValorant() {
  const seq = ++valSeq;
  state.valorantLoading = false; // eine aeltere, noch laufende Abfrage zaehlt nicht mehr
  const acc = activeValAccount();
  const cache = JSON.parse(localStorage.getItem(VAL_CACHE) || '{}');
  if (!acc) { state.valorant = null; state.valorantError = 'NO_ACCOUNT'; emit('valorant'); return; }
  const [name, tag] = acc.riotId.split('#').map((x) => x.trim());
  if (!name || !tag) { state.valorant = null; state.valorantError = 'Riot-ID bitte mit # angeben, z. B. Name#EUW'; emit('valorant'); return; }
  if (!settings.valorant.apiKey) { state.valorant = cache[acc.riotId.toLowerCase()] || null; state.valorantError = 'NO_KEY'; emit('valorant'); return; }
  state.valorantLoading = true; emit('valorant');
  const region = acc.region || 'eu';
  const N = encodeURIComponent(name), T = encodeURIComponent(tag);
  try {
    const [mmr, matches, account] = await Promise.all([
      henrik(`/valorant/v3/mmr/${region}/pc/${N}/${T}`),
      henrik(`/valorant/v3/matches/${region}/${N}/${T}?size=6`).catch(() => ({ data: [] })),
      henrik(`/valorant/v2/account/${N}/${T}`).catch(() => ({ data: {} })),
    ]);
    const hist = await henrik(`/valorant/v1/mmr-history/${region}/${N}/${T}`).catch(() => ({ data: [] }));
    const d = mmr.data || {};
    const cur = d.current || {};
    const puuid = d.account?.puuid || account.data?.puuid;
    const card = account.data?.card;
    const list = (matches.data || []).map((m) => {
      const all = m.players?.all_players || [];
      const me = all.find((p) => p.puuid === puuid) || all.find((p) => `${p.name}#${p.tag}`.toLowerCase() === acc.riotId.toLowerCase());
      if (!me) return null;
      const team = String(me.team || '').toLowerCase();
      const t = m.teams?.[team];
      const other = m.teams?.[team === 'red' ? 'blue' : 'red'];
      return {
        agent: me.character || '', agentImg: me.assets?.agent?.small || '',
        k: me.stats?.kills ?? 0, d: me.stats?.deaths ?? 0, a: me.stats?.assists ?? 0,
        map: m.metadata?.map || '', mode: m.metadata?.mode || '',
        won: t && typeof t.has_won === 'boolean' ? t.has_won : null,
        score: t && other ? `${t.rounds_won}:${other.rounds_won}` : '',
        start: (m.metadata?.game_start || 0) * 1000,
      };
    }).filter(Boolean);
    const data = {
      riotId: acc.riotId, name: d.account?.name || account.data?.name || name, tag: d.account?.tag || account.data?.tag || tag,
      level: account.data?.account_level || null,
      card: typeof card === 'string' ? `https://media.valorant-api.com/playercards/${card}/smallart.png` : card?.small || '',
      rank: { id: cur.tier?.id || 0, name: cur.tier?.name || 'Unrated', rr: cur.rr ?? null, last: cur.last_change ?? null, peakId: d.peak?.tier?.id || 0, peakName: d.peak?.tier?.name || '', peakSeason: d.peak?.season?.short || '' },
      matches: list, at: Date.now(),
      history: (Array.isArray(hist.data) ? hist.data : []).map((h) => ({ t: (h.date_raw || 0) * 1000, elo: h.elo, change: h.mmr_change_to_last_game, tier: h.currenttierpatched || '' })).filter((h) => h.t && typeof h.elo === 'number'),
    };
    // Cache frisch lesen: eine parallele Abfrage fuer einen anderen Account hat ihn evtl. schon ergaenzt
    const fresh = JSON.parse(localStorage.getItem(VAL_CACHE) || '{}');
    fresh[acc.riotId.toLowerCase()] = data;
    localStorage.setItem(VAL_CACHE, JSON.stringify(fresh));
    if (seq !== valSeq) return;
    state.valorant = data; state.valorantError = null;
  } catch (e) {
    if (seq !== valSeq) return;
    const msg = String(e);
    state.valorant = cache[acc.riotId.toLowerCase()] || null;
    state.valorantError = /HTTP 40[13]/.test(msg) ? 'API-Schlüssel ungültig. Bitte in den Einstellungen prüfen.'
      : /HTTP 404/.test(msg) ? 'Account nicht gefunden. Riot-ID und Region prüfen.'
      : /HTTP 429/.test(msg) ? 'Zu viele Anfragen, gleich nochmal versuchen.' : 'Valorant-Daten nicht erreichbar (Internet?)';
  }
  state.valorantLoading = false;
  emit('valorant');
}

// ---------- Steam-Bibliothek ----------
export async function syncSteam() {
  const list = await invoke('steam_library', { dir: settings.steam.dir || null });
  if (!Array.isArray(list)) return { count: 0, added: 0, removed: 0 };
  let added = 0, removed = 0;
  for (const g of list) {
    if (settings.steam.hidden.includes(g.appid)) continue;
    const ex = settings.games.find((x) => x.steam === g.appid || x.target === `steam://rungameid/${g.appid}`);
    if (ex) {
      if (!ex.process && g.exes.length) ex.process = g.exes.join(', ');
      if (!ex.steam) ex.steam = g.appid;
      continue;
    }
    settings.games.push({
      id: 'steam' + g.appid, name: g.name, icon: '', color: '#1b2838',
      target: `steam://rungameid/${g.appid}`, args: '', process: g.exes.join(', '),
      image: `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${g.appid}/header.jpg`,
      steam: g.appid, auto: true,
    });
    added++;
  }
  const ids = new Set(list.map((g) => g.appid));
  for (let i = settings.games.length - 1; i >= 0; i--) {
    const g = settings.games[i];
    if (g.auto && g.steam && !ids.has(g.steam)) { settings.games.splice(i, 1); removed++; }
  }
  if (added || removed) { saveSettings('games'); window.dispatchEvent(new Event('games-changed')); }
  return { count: list.length, added, removed };
}

// ---------- Programme aus dem Startmenue (fuer die Suche) ----------
let appsCache = null, appsAt = 0;
export async function getApps() {
  if (!appsCache || Date.now() - appsAt > 10 * 60 * 1000) {
    try { appsCache = (await invoke('start_apps')) || []; appsAt = Date.now(); } catch { appsCache = appsCache || []; }
  }
  return appsCache;
}

// ---------- Start ----------
export function startPolling2() {
  loadLolNews(); loadValorant();
  setInterval(pollUsage, 60 * 1000);
  setInterval(loadLolNews, 60 * 60 * 1000);
  setInterval(loadValorant, 5 * 60 * 1000);
  if (settings.steam.auto) syncSteam().catch(() => {});
  if (isApp) getApps();
}
