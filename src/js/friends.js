// Freundes-Feed: Wer aus der Gruppe spielt gerade was?
// Freiwillig (standardmaessig aus). Alle in der Gruppe tragen denselben Gruppen-Code ein.
// Der Status (Name + Spiel) wird mit dem Code VERSCHLUESSELT (AES-GCM) und ueber den
// kostenlosen Dienst ntfy.sh ausgetauscht. ntfy.sh sieht nur unlesbaren Text, und nur wer
// den Code kennt, kann mitlesen. Nachrichten verfallen dort nach etwa 12 Stunden.
import { invoke, isApp } from './api.js';
import { settings, saveSettings } from './store.js';
import { emit } from './data.js';
import { toast } from './ui.js';

const SERVER = 'https://ntfy.sh/';
export const feed = { list: [], wishes: [], error: '', at: 0 };

/** Hat der Nutzer heute Geburtstag? (Einstellung unter HomescreenPro, nur Tag und Monat) */
export function isMyBirthday(d = new Date()) {
  const b = settings.pro?.birthday;
  return !!b && b === `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

let keyCache = null; // { code, key, topic }
const enc = new TextEncoder();
const b64 = (u8) => btoa(String.fromCharCode(...u8));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export function newCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const r = crypto.getRandomValues(new Uint8Array(16));
  const s = Array.from(r, (x) => A[x % A.length]).join('');
  return `HSF-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}-${s.slice(12)}`;
}
export const validCode = (c) => /^HSF(-[A-Z2-9]{4}){4}$/.test(String(c).trim().toUpperCase());

async function keys() {
  const code = settings.friends.code.trim().toUpperCase();
  if (keyCache?.code === code) return keyCache;
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('homescreen-friends-v1'), iterations: 150000 }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode('topic:' + code)));
  const topic = 'hsf_' + Array.from(h.slice(0, 20), (x) => x.toString(16).padStart(2, '0')).join('');
  keyCache = { code, key, topic };
  return keyCache;
}

async function seal(obj) {
  const { key } = await keys();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj))));
  const out = new Uint8Array(iv.length + ct.length); out.set(iv); out.set(ct, iv.length);
  return 'v1.' + b64(out);
}
async function open(text) {
  if (!String(text).startsWith('v1.')) return null;
  const { key } = await keys();
  const raw = unb64(text.slice(3));
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, key, raw.slice(12));
  return JSON.parse(new TextDecoder().decode(pt));
}

const active = () => (isApp || window.__frTest) && settings.friends.enabled && validCode(settings.friends.code);
function me() {
  if (!settings.friends.me) { settings.friends.me = crypto.getRandomValues(new Uint32Array(2)).join('').slice(0, 12); saveSettings('friends'); }
  return settings.friends.me;
}

let myGame = "", mySince = Date.now(), lastSent = 0;
/** Eigenen Status senden ('' = spielt nichts) */
export async function publishStatus(game) {
  if (game !== myGame) { myGame = game; mySince = Date.now(); } else if (Date.now() - lastSent < 15 * 60 * 1000) return;
  if (!active()) return;
  try {
    const { topic } = await keys();
    const body = await seal({ i: me(), n: (settings.name || 'Jemand').slice(0, 30), g: myGame.slice(0, 60), s: mySince, t: Date.now(), b: isMyBirthday() ? 1 : 0 });
    const [st] = await invoke('http_request', { method: 'POST', url: SERVER + topic, headers: { 'content-type': 'text/plain' }, body });
    if (st < 400) lastSent = Date.now();
  } catch { /* naechster Versuch beim naechsten Mal */ }
}

/** Feed laden */
export async function loadFeed() {
  if (!active()) { feed.list = []; feed.error = ''; emit('friends'); return; }
  try {
    const { topic } = await keys();
    const [st, text] = await invoke('http_request', { method: 'GET', url: `${SERVER}${topic}/json?poll=1&since=24h` });
    if (st >= 400) throw new Error('HTTP ' + st);
    const latest = {};
    const wishes = [];
    for (const line of String(text).split('\n')) {
      if (!line.trim()) continue;
      let m; try { m = JSON.parse(line); } catch { continue; }
      if (m.event !== 'message') continue;
      let d; try { d = await open(m.message); } catch { continue; }
      if (!d?.i || typeof d.t !== 'number') continue;
      if (d.k === 'w') { if (d.to === settings.friends.me && typeof d.w === 'string') wishes.push({ i: d.i, n: String(d.n || 'Jemand').slice(0, 30), w: d.w.slice(0, 200), t: d.t }); continue; }
      if (Date.now() - d.t > 12 * 3600 * 1000) continue;
      if (!latest[d.i] || latest[d.i].t < d.t) latest[d.i] = d;
    }
    const old = Object.fromEntries(feed.list.map((x) => [x.i, x]));
    feed.list = Object.values(latest).map((d) => ({ i: d.i, n: String(d.n || 'Jemand'), g: String(d.g || ''), s: d.s || d.t, t: d.t, b: !!d.b, self: d.i === settings.friends.me }))
      .sort((a, b) => (b.g ? 1 : 0) - (a.g ? 1 : 0) || b.t - a.t);
    feed.wishes = wishes.sort((a, b) => b.t - a.t).slice(0, 20);
    feed.error = ''; feed.at = Date.now();
    if (settings.friends.notify && Object.keys(old).length) {
      for (const f of feed.list) if (!f.self && f.g && isFresh(f) && old[f.i]?.g !== f.g) toast(`${f.n} spielt jetzt ${f.g}`);
    }
  } catch (e) {
    feed.error = 'Freundes-Feed nicht erreichbar (Internet?)';
  }
  emit('friends');
}

/** Glueckwunsch (oder kurze Nachricht) an einen Freund der Gruppe senden, verschluesselt wie der Status */
let lastWish = 0;
export async function sendWish(to, text) {
  const w = String(text || '').trim().slice(0, 200);
  if (!active() || !to || !w) throw new Error('Freunde-Funktion ist nicht eingerichtet');
  if (Date.now() - lastWish < 5000) throw new Error('Bitte kurz warten');
  const { topic } = await keys();
  const body = await seal({ k: 'w', i: me(), n: (settings.name || 'Jemand').slice(0, 30), to, w, t: Date.now() });
  const [st] = await invoke('http_request', { method: 'POST', url: SERVER + topic, headers: { 'content-type': 'text/plain' }, body });
  if (st >= 400) throw new Error('Senden fehlgeschlagen');
  lastWish = Date.now();
}
export const friendsActive = () => active();

/** Status gilt als aktuell, wenn er juenger als 35 Minuten ist (es wird alle 15 Min. erneuert) */
export const isFresh = (f) => Date.now() - f.t < 35 * 60 * 1000;

export function friendsSummary() {
  const playing = feed.list.filter((f) => !f.self && f.g && isFresh(f));
  if (!active()) return 'Der Freundes-Feed ist noch nicht eingerichtet. Das geht in den Einstellungen unter Freunde.';
  if (!playing.length) return 'Gerade spielt keiner deiner Freunde.';
  return playing.map((f) => `${f.n} spielt ${f.g}`).join(', ') + '.';
}

let timer;
export function initFriends() {
  clearInterval(timer);
  loadFeed();
  timer = setInterval(() => { loadFeed(); publishStatus(myGame); }, 60 * 1000);
  setTimeout(() => publishStatus(myGame), 3000);
}
export function friendsChanged() { keyCache = null; lastSent = 0; publishStatus(myGame); loadFeed(); }
