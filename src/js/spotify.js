// Spotify: Songs suchen und eigene Playlists anzeigen.
// Ohne Verbindung: Suche oeffnet die Spotify-App, Playlists koennen als Links angeheftet werden.
// Mit Verbindung (eigene Client-ID von developer.spotify.com, Anmeldung per Browser):
// Suche und Playlists direkt im Homescreen, Klick spielt in der Spotify-App ab.
import { invoke } from './api.js';
import { settings } from './store.js';

const TKEY = 'homescreen.spotify.token.v1';
export const REDIRECT = 'http://127.0.0.1:8898/callback';
export const REDIRECTS = [8898, 8899, 8900].map((p) => `http://127.0.0.1:${p}/callback`);
const SCOPES = 'playlist-read-private playlist-read-collaborative user-read-playback-state user-modify-playback-state';

let tok = JSON.parse(localStorage.getItem(TKEY) || 'null');
const saveTok = () => (tok ? localStorage.setItem(TKEY, JSON.stringify(tok)) : localStorage.removeItem(TKEY));

export const connected = () => !!(tok?.refresh && settings.spotify.clientId);
export function disconnect() { tok = null; saveTok(); }

const form = (o) => Object.entries(o).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');

async function tokenRequest(params) {
  const [status, text] = await invoke('http_request', {
    method: 'POST', url: 'https://accounts.spotify.com/api/token',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form(params),
  });
  const d = JSON.parse(text || '{}');
  if (status !== 200) throw new Error(d.error_description || d.error || 'HTTP ' + status);
  tok = { access: d.access_token, refresh: d.refresh_token || tok?.refresh, exp: Date.now() + (d.expires_in - 60) * 1000 };
  saveTok();
}

/** Anmeldung: oeffnet den Browser, wartet auf die Rueckleitung und holt die Schluessel. */
export async function connect() {
  const id = settings.spotify.clientId.trim();
  if (!id) throw new Error('Bitte zuerst die Client-ID eintragen');
  const [verifier, challenge] = await invoke('pkce_pair');
  const state = Math.random().toString(36).slice(2);
  const url = 'https://accounts.spotify.com/authorize?' + form({
    client_id: id, response_type: 'code', redirect_uri: 'http://127.0.0.1:__PORT__/callback', scope: SCOPES,
    code_challenge_method: 'S256', code_challenge: challenge, state,
  }).replace(encodeURIComponent('__PORT__'), '__PORT__');
  const [path, port] = await invoke('oauth_wait', { authUrl: url });
  const redirect = `http://127.0.0.1:${port}/callback`;
  const q = new URLSearchParams(path.split('?')[1] || '');
  if (q.get('error')) throw new Error(q.get('error') === 'access_denied' ? 'Anmeldung abgelehnt' : q.get('error'));
  if (q.get('state') !== state || !q.get('code')) throw new Error('Anmeldung fehlgeschlagen');
  await tokenRequest({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: redirect, client_id: id, code_verifier: verifier });
}

async function access() {
  if (!connected()) throw new Error('NOT_CONNECTED');
  if (!tok.access || Date.now() > tok.exp) await tokenRequest({ grant_type: 'refresh_token', refresh_token: tok.refresh, client_id: settings.spotify.clientId.trim() });
  return tok.access;
}

export async function api(method, path, body) {
  const a = await access();
  const [status, text] = await invoke('http_request', {
    method, url: 'https://api.spotify.com/v1' + path,
    headers: { Authorization: 'Bearer ' + a, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : null,
  });
  if (status === 401) { tok.exp = 0; saveTok(); }
  if (status >= 400) {
    let msg = 'HTTP ' + status;
    try { msg = JSON.parse(text).error?.message || msg; } catch { /* leer */ }
    const e = new Error(msg); e.status = status; throw e;
  }
  return text ? JSON.parse(text) : null;
}

export async function search(q) {
  const d = await api('GET', `/search?type=track,playlist&limit=10&q=${encodeURIComponent(q)}`);
  return {
    tracks: (d.tracks?.items || []).filter(Boolean).map((t) => ({ uri: t.uri, name: t.name, sub: t.artists.map((a) => a.name).join(', '), img: t.album?.images?.at(-1)?.url || '', ms: t.duration_ms })),
    playlists: (d.playlists?.items || []).filter(Boolean).map((p) => ({ uri: p.uri, name: p.name, sub: p.owner?.display_name || '', img: p.images?.at(-1)?.url || p.images?.[0]?.url || '' })),
  };
}

export async function searchArtist(q) {
  const d = await api('GET', `/search?type=artist&limit=3&q=${encodeURIComponent(q)}`);
  return (d.artists?.items || []).filter(Boolean).map((a) => ({ uri: a.uri, name: a.name }));
}

export async function myPlaylists() {
  const d = await api('GET', '/me/playlists?limit=50');
  return (d.items || []).filter(Boolean).map((p) => ({ uri: p.uri, name: p.name, sub: `${p.items?.total ?? p.tracks?.total ?? ''} Songs`, img: p.images?.at(-1)?.url || p.images?.[0]?.url || '' }));
}

/** Abspielen: zuerst ueber die Spotify-API (braucht Premium und eine offene Spotify-App), sonst Link oeffnen */
export async function play(uri) {
  if (connected()) {
    try {
      const body = uri.includes(':track:') ? { uris: [uri] } : { context_uri: uri };
      await api('PUT', '/me/player/play', body);
      return true;
    } catch { /* weiter mit Link */ }
  }
  await invoke('launch', { target: uri, args: '' });
  return false;
}

export function openSearch(q) { return invoke('launch', { target: 'spotify:search:' + encodeURIComponent(q), args: '' }); }

/** open.spotify.com/playlist/ID oder spotify:playlist:ID → spotify:playlist:ID */
export function toUri(link) {
  const s = String(link).trim();
  if (/^spotify:(playlist|album|artist|track):\w+$/.test(s)) return s;
  const m = s.match(/open\.spotify\.com\/(?:intl-\w+\/)?(playlist|album|artist|track)\/(\w+)/);
  return m ? `spotify:${m[1]}:${m[2]}` : null;
}
