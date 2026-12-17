// Spiel-Logos: holt das echte Symbol aus der installierten .exe (ueber Rust, nur Datei lesen).
// Steam-Spiele haben schon ihr Titelbild (g.image). Ergebnis wird im Speicher gehalten.
import { invoke, isApp } from './api.js';
import { emit } from './data.js';

const cache = new Map(); // key -> dataURL | null | 'loading'
const key = (g) => `${g.target}|${g.args || ''}`;

/** Logo eines Spiels (Daten-URL) oder null; laedt im Hintergrund nach und meldet 'gameicons'. */
export function gameLogo(g) {
  if (!g?.target) return null;
  const k = key(g);
  const v = cache.get(k);
  if (v === undefined) {
    cache.set(k, 'loading');
    if (isApp || window.__mockIcons) invoke('game_icon', { target: g.target, args: g.args || '' })
      .then((url) => { cache.set(k, url || null); if (url) emit('gameicons'); })
      .catch(() => cache.set(k, null));
    else cache.set(k, null);
    return null;
  }
  return v === 'loading' ? null : v;
}

/** Kachel-Inhalt: Steam-Titelbild, sonst Logo, sonst Emoji/Anfangsbuchstabe */
export function tileArt(g, big = false) {
  if (g.image) return `<img class="bg" src="${attr(g.image)}" alt="" data-err="remove">${g.icon ? `<span class="gi">${esc(g.icon)}</span>` : ''}`;
  const logo = gameLogo(g);
  if (logo) return `<img class="glogo${big ? ' big' : ''}" src="${logo}" alt="">`;
  return `<span class="gi">${esc(g.icon || g.name.slice(0, 1))}</span>`;
}

export async function resetLogos() {
  cache.clear();
  if (isApp) await invoke('game_icon_reset').catch(() => {});
  emit('gameicons');
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const attr = esc;
