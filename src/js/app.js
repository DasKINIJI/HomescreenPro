// Hauptprogramm der Oberflaeche: baut Seitenleiste, Kopfbereich, Widgets und rechte Leiste auf.
import { icon } from './icons.js';
import { invoke, isApp, listen, onFileDrop } from './api.js';
import { settings, saveSettings, onSettings, WIDGETS, SIZES, uid, activeProfile } from './store.js';
import { state, on, emit, startPolling, eventsOn, dayKey, pad, mediaControl, loadWeather, refreshDiscord, searchCity, keysInjected } from './data.js';
import { applyEffect, currentSeason, activeEffect, SEASONS } from './effects.js';
import { WIDGET_IMPL, esc, firstChar, weatherInfo, isoWeek } from './widgets.js';
import { WIDGETS2 } from './widgets2.js';
import { WIDGETS3 } from './widgets3.js';
import { WIDGETS4 } from './widgets4.js';
import { WIDGETS5 } from './widgets5.js';
import { initData14, watchCards, logError } from './data14.js';
import { runSetup } from './setup.js';
import { refreshLoungeTop } from './lounge.js';
import { applyShell, currentShell, launchGame } from './layouts.js';
import { initFeatures, setMini } from './features.js';
import { initFriends } from './friends.js';
import { applyBackground } from './background.js';
import { startPolling2, getApps } from './data2.js';
import { setFocus } from './focus.js';
Object.assign(WIDGET_IMPL, WIDGETS2, WIDGETS3, WIDGETS4, WIDGETS5);
import { initSettings, open as openSettingsModal, BACKGROUNDS, prettyKey } from './settings.js';
import { toast, launchFailed, syncInert } from './ui.js';
import { initJarvis, listenOnce } from './jarvis.js';

// Bilder, die nicht laden: ohne Inline-Skripte (Content Security Policy) behandeln
document.addEventListener('error', (e) => {
  const el = e.target;
  const how = el?.dataset?.err;
  if (!how) return;
  if (how === 'remove') el.remove();
  else if (how === 'hide') el.style.visibility = 'hidden';
  else if (how === 'globe') el.replaceWith(document.createTextNode('🌐'));
}, true);

const $ = (s) => document.querySelector(s);

// ---------------------------------------------------------------- Farben
function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function lighten(hex, f) {
  const [r, g, b] = hexToRgb(hex);
  const m = (c) => Math.round(c + (255 - c) * f);
  return `rgb(${m(r)}, ${m(g)}, ${m(b)})`;
}
const setAccent = (st, hex) => {
  const [r, g, b] = hexToRgb(hex);
  st.setProperty('--accent', hex);
  st.setProperty('--accent-rgb', `${r}, ${g}, ${b}`);
  st.setProperty('--accent-2', lighten(hex, 0.32));
};

// Akzent aus dem Albumcover: der satteste mittelhelle Punkt eines 24x24-Abbilds, Helligkeit begrenzt
let coverHex = null, coverSrc = null;
function coverColor(src) {
  return new Promise((done) => {
    const img = new Image();
    img.onerror = () => done(null);
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = c.height = 24;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(img, 0, 0, 24, 24);
      const d = x.getImageData(0, 0, 24, 24).data;
      let best = null, top = 0.15;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
        const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
        const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
        const score = s * (1 - Math.abs(l - 0.5) * 2);
        if (score > top) { top = score; best = [r, g, b, max, min]; }
      }
      if (!best) return done(null);
      const [r, g, b, max, min] = best;
      const dd = max - min;
      const h = max === r ? ((g - b) / dd + 6) % 6 : max === g ? (b - r) / dd + 2 : (r - g) / dd + 4;
      /* Farbton behalten, Saettigung 65 % und Helligkeit 60 % fest: lesbar auf dunklem Grund */
      const f = (n) => { const k = (n + h * 2) % 12; return Math.round(255 * (0.6 - 0.26 * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
      done('#' + [f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, '0')).join(''));
    };
    img.src = src;
  });
}
async function syncCover() {
  const t = settings.accentFromCover ? state.media?.thumbnail || null : null;
  if (t === coverSrc) return;
  coverSrc = t;
  const hex = t ? await coverColor(t) : null;
  if (coverSrc !== t) return;
  coverHex = hex;
  applyTheme();
}

function applyTheme() {
  const root = document.documentElement.style;
  setAccent(root, settings.accent);
  // Coverfarbe am body: gilt so auch im HomescreenPro-Design, das am body eigene Akzentfarben setzt
  if (coverHex) setAccent(document.body.style, coverHex);
  else ['--accent', '--accent-rgb', '--accent-2'].forEach((k) => document.body.style.removeProperty(k));
  const bg = BACKGROUNDS[settings.background] || BACKGROUNDS.black;
  ['--bg', '--bg-side', '--card', '--card-2', '--line', '--line-2'].forEach((k, i) => root.setProperty(k, bg.v[i]));
  document.body.classList.toggle('bg-gradient', !!bg.gradient);
  document.body.classList.toggle('glass', !!settings.glass);
  const app = $('#app');
  app.style.zoom = settings.scale;
  app.style.height = `calc(100vh / ${settings.scale})`;
  app.style.setProperty('--zoom', settings.scale);
  app.classList.toggle('no-right', !settings.rightbar);
  // Zusaetzliche Designs: 'classic' ist das bisherige und bleibt Standard
  if (settings.theme && settings.theme !== 'classic') document.body.dataset.theme = settings.theme;
  else delete document.body.dataset.theme;
  document.body.classList.toggle('low-power', !!settings.perf?.lowPower);
}

// ---------------------------------------------------------------- Navigation
const PAGES = {
  home: { name: 'Übersicht', icon: 'grid' },
  calendar: { name: 'Kalender', icon: 'calendar' },
  notes: { name: 'Notizen', icon: 'note' },
  games: { name: 'Spiele', icon: 'gamepad' },
  gallery: { name: 'Screenshots', icon: 'image' },
  stats: { name: 'Statistik', icon: 'chart' },
};
let page = 'home';
const pageCleanups = {};

function renderNav() {
  $('#nav').innerHTML = Object.entries(PAGES).map(([k, p]) => `<button data-page="${k}" class="${k === page ? 'active' : ''}" title="${p.name}">${icon(p.icon)} <span>${p.name}</span></button>`).join('')
    + `<button data-settings title="Einstellungen">${icon('settings')} <span>Einstellungen</span></button>`;
  $('#nav').querySelectorAll('[data-page]').forEach((b) => (b.onclick = () => showPage(b.dataset.page)));
  $('#nav').querySelector('[data-settings]').onclick = () => openSettingsModal('general');
}

function showPage(p) {
  page = p;
  for (const k of Object.keys(PAGES)) $(`#page-${k}`).hidden = k !== p;
  if (p !== 'home') setEditing(false);
  $('#editBtn').hidden = p !== 'home';
  if (p !== 'home') {
    pageCleanups[p]?.();
    const host = $(`#page-${p}`);
    host.innerHTML = `<h2 class="page-title">${icon(PAGES[p].icon)} ${PAGES[p].name}</h2>`;
    const { card, cleanup } = makeCard(p, 'f', true);
    host.appendChild(card);
    pageCleanups[p] = cleanup;
  }
  renderNav();
  $('#main').scrollTop = 0;
}

// ---------------------------------------------------------------- Widget-Karten
function makeCard(id, size, full = false) {
  const card = document.createElement('div');
  card.className = `card ${size}${full ? ' full' : ''}`;
  card.dataset.id = id;
  card.innerHTML = `
    <div class="card-head">${icon(WIDGETS[id].icon)}<span class="title"></span><div class="actions"></div></div>
    <div class="card-body"></div>
    ${full ? '' : `<div class="edit-bar">
      <div class="name">${WIDGETS[id].name}</div>
      <button class="btn small grip" title="Gedrückt halten und verschieben">${icon('grip')} Verschieben</button>
      <select class="btn small" data-size>${Object.entries(SIZES).map(([k, v]) => `<option value="${k}" ${k === size ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <button class="btn small danger" data-hide>${icon('eyeoff')} Ausblenden</button>
    </div>`}`;
  let cleanup = () => {};
  try {
    cleanup = WIDGET_IMPL[id].mount(card.querySelector('.card-body'), card.querySelector('.card-head'), { full }) || cleanup;
  } catch (e) {
    // Ein kaputtes Widget soll nicht den ganzen Startbildschirm mitreissen
    logError(WIDGETS[id].name, e);
    card.querySelector('.card-head .title').textContent = WIDGETS[id].name;
    card.querySelector('.card-body').innerHTML = `<div class="empty">Dieses Widget konnte nicht geladen werden. Details unter Einstellungen → Status.</div>`;
  }
  const safe = () => { try { cleanup(); } catch (e) { logError(WIDGETS[id].name, e); } };
  return { card, cleanup: safe };
}

let gridCleanups = [];
// ---------------------------------------------------------------- Profile (Gaming, Arbeit, Chill …)
function renderProfiles() {
  const bar = $('#profileBar');
  bar.innerHTML = settings.profiles.map((p) => `<button data-prof="${p.id}" class="${p.id === settings.activeProfile ? 'on' : ''}" title="${settings.profileAuto && p.from ? 'Automatisch ab ' + p.from + ' Uhr' : 'Profil wechseln'}">${icon(p.icon || 'grid')} ${esc(p.name)}</button>`).join('')
    + `<span class="pb-auto ${settings.profileAuto ? 'on' : ''}" title="${settings.profileAuto ? 'Wechselt automatisch nach Uhrzeit' : 'Automatischer Wechsel ist aus'}">${icon('clock')} ${settings.profileAuto ? 'Auto' : ''}</span>`
    + `<button class="pb-set" data-pset title="Profile bearbeiten">${icon('edit')}</button>`;
  bar.querySelectorAll('[data-prof]').forEach((b) => (b.onclick = () => switchProfile(b.dataset.prof)));
  bar.querySelector('[data-pset]').onclick = () => openSettingsModal('profiles');
  refreshLoungeTop();
}
export function switchProfile(id, quiet) {
  const p = settings.profiles.find((x) => x.id === id);
  if (!p || id === settings.activeProfile) return;
  settings.activeProfile = id;
  settings.layout = p.layout;
  saveSettings('layout');
  renderGrid(); renderProfiles(); renderEditHint();
  // Offener Einstellungs-Tab „Widgets“ zeigt sonst noch die Zeilen des alten Profils
  window.dispatchEvent(new Event('profile-switched'));
  if (!quiet) toast(`Profil: ${p.name}`);
}
window.__switchProfile = switchProfile;
// Profil, das laut Uhrzeit dran ist (das mit der spaetesten Startzeit, die schon erreicht ist)
function profileForTime(d = new Date()) {
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const list = settings.profiles.filter((p) => /^\d\d:\d\d$/.test(p.from || '')).sort((a, b) => a.from.localeCompare(b.from));
  if (!list.length) return null;
  return [...list].reverse().find((p) => p.from <= hm) || list[list.length - 1];
}
let lastAuto = null;
function checkAutoProfile(force) {
  const p = profileForTime();
  if (!p) return;
  if (p.id !== lastAuto || force) {
    lastAuto = p.id;
    if (settings.profileAuto) switchProfile(p.id, force);
  }
}

function renderGrid() {
  gridCleanups.forEach((c) => c());
  gridCleanups = [];
  const grid = $('#grid');
  grid.innerHTML = '';
  // Im Lounge-Aufbau (und in HomescreenPro) ist das Widget-Raster unsichtbar: dann gar nicht erst starten (spart Speicher)
  if (currentShell() === 'lounge') return;
  for (const w of settings.layout) {
    if (!w.on || !WIDGET_IMPL[w.id]) continue;
    const { card, cleanup } = makeCard(w.id, w.size);
    gridCleanups.push(cleanup);
    grid.appendChild(card);
    // Nach dem Neuzeichnen den Tastaturfokus nicht auf BODY fallen lassen
    card.querySelector('[data-size]').onchange = (e) => {
      const had = card.contains(document.activeElement);
      w.size = e.target.value; saveSettings('layout'); renderGrid();
      if (had) $(`#grid .card[data-id="${w.id}"] [data-size]`)?.focus();
    };
    card.querySelector('[data-hide]').onclick = () => {
      const vis = settings.layout.filter((x) => x.on && WIDGET_IMPL[x.id]);
      const next = vis[vis.indexOf(w) + 1] || vis[vis.indexOf(w) - 1];
      w.on = false; saveSettings('layout'); renderGrid(); renderEditHint();
      (next ? $(`#grid .card[data-id="${next.id}"] [data-hide]`) : $('#editBtn'))?.focus();
    };
    card.querySelector('.grip').onpointerdown = (e) => startDrag(e, w.id, card);
  }
  watchCards(grid);
}

// ---------------------------------------------------------------- Layout bearbeiten (Ziehen & Ablegen)
let editing = false;
function setEditing(v) {
  editing = v;
  document.body.classList.toggle('editing', v);
  $('#editBtn').classList.toggle('on', v);
  $('#editBtn').innerHTML = v ? `${icon('check')} Fertig` : `${icon('layout')} Layout`;
  renderEditHint();
}
function renderEditHint() {
  const hidden = settings.layout.filter((w) => !w.on);
  $('#editHint').innerHTML = `${icon('info')} <span>Karten am Griff „Verschieben“ ziehen, Größe wählen oder ausblenden.</span>
    ${hidden.length ? `<span style="margin-left:auto;color:var(--muted)">Hinzufügen:</span>${hidden.map((w) => `<button class="btn small" data-show="${w.id}">${icon('plus')} ${WIDGETS[w.id].name}</button>`).join('')}` : ''}`;
  $('#editHint').querySelectorAll('[data-show]').forEach((b) => (b.onclick = () => {
    const had = b === document.activeElement;
    settings.layout.find((w) => w.id === b.dataset.show).on = true;
    saveSettings('layout'); renderGrid(); renderEditHint();
    if (had) $(`#grid .card[data-id="${b.dataset.show}"] [data-size]`)?.focus();
  }));
}

function startDrag(e, id, card) {
  e.preventDefault();
  const ghost = document.createElement('div');
  ghost.className = 'drag-ghost';
  ghost.textContent = WIDGETS[id].name;
  document.body.appendChild(ghost);
  card.classList.add('dragging');
  let target = null, after = false;
  const move = (ev) => {
    ghost.style.left = ev.clientX + 12 + 'px';
    ghost.style.top = ev.clientY + 12 + 'px';
    document.querySelectorAll('.drop-before, .drop-after').forEach((c) => c.classList.remove('drop-before', 'drop-after'));
    const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('#grid .card');
    target = el && el !== card ? el : null;
    if (target) {
      const r = target.getBoundingClientRect();
      after = ev.clientX > r.left + r.width / 2;
      target.classList.add(after ? 'drop-after' : 'drop-before');
    }
    const main = $('#main'); const mr = main.getBoundingClientRect();
    if (ev.clientY < mr.top + 60) main.scrollTop -= 12; else if (ev.clientY > mr.bottom - 60) main.scrollTop += 12;
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    ghost.remove();
    card.classList.remove('dragging');
    document.querySelectorAll('.drop-before, .drop-after').forEach((c) => c.classList.remove('drop-before', 'drop-after'));
    if (target) {
      const from = settings.layout.findIndex((w) => w.id === id);
      const [item] = settings.layout.splice(from, 1);
      let to = settings.layout.findIndex((w) => w.id === target.dataset.id);
      if (after) to++;
      settings.layout.splice(to, 0, item);
      saveSettings('layout');
      renderGrid();
    }
  };
  move(e);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

// ---------------------------------------------------------------- Kopfbereich
function greeting(h) {
  if (h < 5) return 'Gute Nacht';
  if (h < 11) return 'Guten Morgen';
  if (h < 14) return 'Hallo';
  if (h < 18) return 'Guten Tag';
  if (h < 22) return 'Guten Abend';
  return 'Gute Nacht';
}

function countdown(now) {
  const y = now.getFullYear();
  const list = [
    [new Date(y, 0, 1), 'Neujahr'], [new Date(y, 11, 24), 'Heiligabend'], [new Date(y, 11, 31), 'Silvester'], [new Date(y + 1, 0, 1), 'Neujahr'],
  ];
  const today = new Date(y, now.getMonth(), now.getDate());
  for (const [d, n] of list) {
    const days = Math.round((d - today) / 86400000);
    if (days === 0) return `Heute ist <b>${n}</b>!`;
    if (days > 0 && days <= 30) return `Noch <b>${days} ${days === 1 ? 'Tag' : 'Tage'}</b> bis ${n}`;
  }
  return '';
}

function renderHero() {
  const n = new Date();
  $('#bigTime').innerHTML = `${pad(n.getHours())}:${pad(n.getMinutes())}${settings.showSeconds ? `<small>${pad(n.getSeconds())}</small>` : ''}`;
  $('#greeting').textContent = `${greeting(n.getHours())}${settings.name ? ', ' + settings.name : ''}`;
  const season = SEASONS[currentSeason(n)];
  const eff = activeEffect();
  const pillIcon = { snow: 'snow', blossoms: 'flower', sun: 'sun', leaves: 'leaf', stars: 'star' }[eff] || season.icon;
  const MOOD = { snow: 'Winterzauber', blossoms: 'Frühlingsgefühle', sun: 'Sommerlaune', leaves: 'Herbststimmung', stars: 'Sternenhimmel' };
  const label = settings.effect === 'auto' || eff === season.effect || eff === 'none' ? season.label : MOOD[eff];
  $('#seasonPill').innerHTML = `${icon(pillIcon)} ${label}`;
  $('#seasonIco').innerHTML = icon(pillIcon);
  const todays = eventsOn(n).length;
  const w = state.weather?.current;
  const parts = [
    `Heute ist <b>${n.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</b>`,
    `KW ${isoWeek(n)}`,
    todays ? `<b>${todays} ${todays === 1 ? 'Termin' : 'Termine'}</b> heute` : 'keine Termine heute',
  ];
  if (w) parts.push(`${Math.round(w.temperature_2m)}° in ${esc(settings.weather.city)}`);
  const cd = countdown(n); if (cd) parts.push(cd);
  $('#heroLine').innerHTML = parts.join(' · ');
}

function renderRing() {
  const s = state.stats; if (!s) return;
  const c = 232.5;
  document.querySelector('#heroRing .bar').style.strokeDashoffset = c - (c * Math.min(100, s.cpu)) / 100;
  $('#ringVal').textContent = Math.round(s.cpu) + ' %';
  const up = s.uptime;
  $('#sideInfo').textContent = `PC an seit ${Math.floor(up / 3600)}:${pad(Math.floor((up % 3600) / 60))} h`;
}

// ---------------------------------------------------------------- Rechte Leiste
// ---------------------------------------------------------------- Shortcuts (rechte Leiste)
const SC_COLORS = ['#7c6cff', '#3b82f6', '#14b8a6', '#22c55e', '#eab308', '#f97316', '#ef4444', '#ec4899', '#52525b'];
let scEdit = false, scForm = null;
function scIcon(sc) {
  if (sc.icon) return `<span class="sc-emo">${esc(sc.icon)}</span>`;
  const m = String(sc.target).match(/^https?:\/\/([^/]+)/i);
  if (m) return `<img src="https://www.google.com/s2/favicons?domain=${encodeURIComponent(m[1])}&sz=64" alt="" data-err="globe">`;
  if (/^[a-z][\w+.-]+:(?!\\)/i.test(sc.target)) return '<span class="sc-emo">🔗</span>';
  if (/\.(exe|lnk|url|bat|cmd|appref-ms)$/i.test(sc.target)) return `<span class="sc-ltr">${esc(firstChar(sc.name || '?').toUpperCase())}</span>`;
  if (/\.[a-z0-9]{2,5}$/i.test(sc.target)) return '<span class="sc-emo">📄</span>';
  return '<span class="sc-emo">📁</span>';
}
// Gespeichertes Ziel so oeffnen, wie es gemeint ist: „lemonde.fr“ als Webseite, „notepad.exe“ als Programm (Klick und Jarvis)
function scTarget(target) {
  const t = String(target || '').trim();
  const bareHost = /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(t) && !/^[a-z]:/i.test(t);
  return bareHost && (t.includes('/') || (!FILE_EXT.test(t) && !/\.(url|cmd|msc|cpl|appref-ms)$/i.test(t))) ? 'https://' + t : t;
}
function renderShortcuts(box) {
  const list = settings.shortcuts;
  box.innerHTML = `<div class="sc-grid ${scEdit ? 'editing' : ''}">${list.map((sc, i) => `
      <button class="sc" data-sc="${i}" style="--sc:${esc(sc.color || '#7c6cff')}" title="${esc(sc.name)}\n${esc(sc.target)}">
        <span class="sc-ic">${scIcon(sc)}</span><span class="sc-nm">${esc(sc.name)}</span>
        ${scEdit ? `<span class="sc-del" data-scdel="${i}" title="Entfernen">${icon('x')}</span>` : ''}
      </button>`).join('')}
      <button class="sc add" data-scadd title="Shortcut hinzufügen"><span class="sc-ic">${icon('plus')}</span><span class="sc-nm">Neu</span></button></div>
    ${scForm ? `<form class="sc-form panel">
        <h4>${icon(scForm.i == null ? 'plus' : 'edit')} ${scForm.i == null ? 'Neuer Shortcut' : 'Shortcut bearbeiten'}</h4>
        <input class="input" name="name" placeholder="Name, z. B. YouTube" value="${esc(scForm.name || '')}" maxlength="18" required>
        <input class="input" name="target" placeholder="Webseite, Programm, Datei oder Ordner" value="${esc(scForm.target || '')}" required>
        <div class="sc-row"><input class="input" name="icon" placeholder="😀" title="Emoji (optional)" value="${esc(scForm.icon || '')}" maxlength="16">
          <div class="sc-cols">${SC_COLORS.map((c) => `<button type="button" class="sw ${(scForm.color || SC_COLORS[0]) === c ? 'on' : ''}" data-col="${c}" style="background:${c}"></button>`).join('')}</div></div>
        <div class="sc-hint">Beispiele: <code>youtube.com</code>, <code>C:\\Users\\…\\Dokumente</code>, <code>steam://open/games</code>. Tipp: Datei oder Verknüpfung aufs Fenster ziehen, während Shortcuts offen sind.</div>
        <div class="sc-row"><button class="btn small primary" type="submit">${icon('check')} Speichern</button><button class="btn small" type="button" data-sccancel>Abbrechen</button></div>
      </form>` : list.length ? `<div class="sc-hint" style="text-align:center">${scEdit ? 'Klick auf eine Kachel zum Bearbeiten, ✕ zum Entfernen.' : ''}</div>` : '<div class="empty" style="padding:0 4px">Leg dir Kacheln für deine Lieblingsseiten, Programme und Ordner an.</div>'}`;
  box.querySelectorAll('[data-sc]').forEach((b) => (b.onclick = (e) => {
    const i = +b.dataset.sc;
    if (e.target.closest('[data-scdel]')) { list.splice(i, 1); saveSettings('shortcuts'); renderRight(true); return; }
    if (scEdit) { scForm = { i, ...list[i] }; renderRight(true); return; }
    const sc = list[i];
    const t = scTarget(sc.target);
    invoke('launch', { target: t, args: '' }).then(() => toast(`${sc.name} wird geöffnet …`)).catch((e) => launchFailed(sc.name, e));
  }));
  box.querySelector('[data-scadd]').onclick = () => { scForm = { i: null, color: SC_COLORS[list.length % SC_COLORS.length] }; renderRight(true); setTimeout(() => $('#rightbar .sc-form input')?.focus(), 30); };
  const f = box.querySelector('.sc-form');
  if (f) {
    f.querySelectorAll('[data-col]').forEach((c) => (c.onclick = () => { scForm = { ...scForm, ...Object.fromEntries(new FormData(f)), color: c.dataset.col }; renderRight(true); }));
    f.querySelector('[data-sccancel]').onclick = () => { scForm = null; renderRight(true); };
    f.onsubmit = (e) => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(f));
      let target = d.target.trim().replace(/^"|"$/g, '');
      if (/^(www\.)?[\w-]+(\.[\w-]+)*\.(com|de|net|org|tv|gg|io|me|app|dev|eu|co|xyz|info|at|ch|uk|fm|so|ai)(\/\S*)?$/i.test(target)) target = 'https://' + target;
      const sc = { id: scForm.id || uid(), name: d.name.trim(), target, icon: firstChar(d.icon.trim()), color: scForm.color || SC_COLORS[0] };
      if (scForm.i == null) list.push(sc); else list[scForm.i] = sc;
      scForm = null; saveSettings('shortcuts'); renderRight(true);
    };
  }
}

function renderRight(force) {
  if (!settings.rightbar) return;
  if (settings.rightMode === 'shortcuts' && $('#rightbar .sc-box') && force !== true && true) return; // Shortcuts aendern sich nicht durch Wetter/Musik usw.
  const head = `<div class="rb-head"><div class="seg"><button data-rm="today" class="${settings.rightMode !== 'shortcuts' ? 'on' : ''}">${icon(SEASONS[currentSeason()].icon)} Heute</button><button data-rm="shortcuts" class="${settings.rightMode === 'shortcuts' ? 'on' : ''}">${icon('grid')} Shortcuts</button></div>
    ${settings.rightMode === 'shortcuts' ? `<button class="icon-btn ${scEdit ? 'on' : ''}" data-scedit title="Bearbeiten">${icon(scEdit ? 'check' : 'edit')}</button>` : '<span class="live"><span class="dot on"></span>live</span>'}</div>`;
  const bindHead = () => {
    $('#rightbar').querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { settings.rightMode = b.dataset.rm; scEdit = false; scForm = null; saveSettings('rightMode'); renderRight(true); }));
    const ed = $('#rightbar [data-scedit]'); if (ed) ed.onclick = () => { scEdit = !scEdit; scForm = null; renderRight(true); };
  };
  if (settings.rightMode === 'shortcuts') {
    $('#rightbar').innerHTML = head + '<div class="sc-box"></div>';
    renderShortcuts($('#rightbar .sc-box'));
    bindHead();
    return;
  }
  const now = new Date();
  const items = [];
  for (let i = 0; i < 21 && items.length < 7; i++) {
    const d = new Date(now); d.setDate(now.getDate() + i);
    for (const e of eventsOn(d)) {
      if (i === 0 && e.time && e.time < `${pad(now.getHours())}:${pad(now.getMinutes())}`) continue;
      items.push({ d, ...e });
    }
  }
  const dayLabel = (d) => {
    const diff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
    return diff === 0 ? 'Heute' : diff === 1 ? 'Morgen' : d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' });
  };
  const w = state.weather;
  const m = state.media;
  const dc = state.discord;
  const online = dc.server && !dc.error ? (dc.server.members || []).slice(0, 6) : [];
  $('#rightbar').innerHTML = head + `
    <div class="panel"><h4>${icon('calendar')} Als Nächstes</h4>
      ${items.length ? items.slice(0, 7).map((e) => `<div class="agenda-item"><span class="n">${dayLabel(e.d)}${e.time ? ' ' + e.time : ''}</span><span class="nm">${esc(e.title)}</span></div>`).join('')
        : '<div class="empty">Keine Termine in den nächsten 3 Wochen</div>'}
    </div>
    ${w ? (() => { const wi = weatherInfo(w.current.weather_code, w.current.is_day); return `<div class="panel"><h4>${icon('pin')} ${esc(settings.weather.city)}</h4>
      <div class="mini-weather">${icon(wi.i)}<div><b>${Math.round(w.current.temperature_2m)}°</b><div style="color:var(--muted);font-size:12px">${wi.t} · ${Math.round(w.daily.temperature_2m_max[0])}° / ${Math.round(w.daily.temperature_2m_min[0])}°</div></div></div></div>`; })() : ''}
    ${m?.title ? `<div class="panel"><h4>${icon('music')} Läuft gerade</h4>
      <div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(m.title)}</div>
      <div style="color:var(--muted);font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(m.artist)}</div>
      <div class="controls" style="justify-content:flex-start;margin-top:10px">
        <button data-a="prev">${icon('prev')}</button><button data-a="toggle" class="main-btn" style="width:36px;height:36px">${icon(m.playing ? 'pause' : 'play')}</button><button data-a="next">${icon('next')}</button></div></div>` : ''}
    ${state.focus && settings.focus.hidePanel ? `<div class="panel focus-panel"><h4>${icon('focus')} Fokus-Modus</h4><div class="empty">Discord und andere Benachrichtigungen sind pausiert, bis die Fokus-Runde vorbei ist.</div><button class="btn small" data-endfocus>Fokus beenden</button></div>` : `<div class="panel"><h4>${icon('chat')} Discord <span style="margin-left:auto;font-weight:500;font-size:12px;color:${dc.running ? 'var(--good)' : 'var(--muted)'}">${dc.running ? 'läuft' : 'aus'}</span></h4>
      ${online.length ? online.map((u, i) => `<div class="member"><span class="n">${i + 1}</span><div class="avatar">${u.avatar_url ? `<img src="${esc(u.avatar_url)}" alt="">` : esc(firstChar(u.username || '?'))}<span class="dot ${u.status === 'online' ? 'on' : u.status === 'idle' ? 'idle' : 'dnd'}"></span></div><span>${esc(u.username)}</span></div>`).join('')
        : `<div class="empty">${dc.server ? 'Niemand online' : 'Server in den Einstellungen verbinden, um Online-Freunde zu sehen.'}</div>`}
    </div>`}`;
  bindHead();
  const ef = $('#rightbar').querySelector('[data-endfocus]');
  if (ef) ef.onclick = () => setFocus(false);
  $('#rightbar').querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => mediaControl(b.dataset.a)));
}

function renderSideStatus() {
  const dc = state.discord;
  const count = dc.server && !dc.error ? dc.server.presence_count : null;
  $('#sideDiscord').innerHTML = `<span class="dot ${dc.running ? 'on' : ''}"></span><span>${dc.running ? 'Discord läuft' : 'Discord geschlossen'}${count != null ? ` · ${count} online` : ''}</span>`;
}

function renderUser() {
  $('#userName').textContent = settings.name || 'Name eingeben';
  $('#avatar').textContent = firstChar(settings.name || 'I').toUpperCase();
  $('#brandName').textContent = settings.brand || 'Homescreen';
  $('#brandName').classList.toggle('brand-default', !settings.brand || settings.brand === 'Homescreen');
}

// ---------------------------------------------------------------- Suche & Sprachsteuerung (Strg + K)
let results = [], selIdx = 0, fileHits = [], fileQ = '', fileTimer;
const normName = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const FILE_EXT = /\.(docx?|xlsx?|pptx?|pdf|txt|rtf|odt|ods|csv|png|jpe?g|gif|bmp|webp|mp[34]|wav|mkv|avi|exe|lnk|bat|7z|rar)$/i;
const looksLikeUrl = (q) => /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/i.test(q) && !/\s/.test(q);
const openTarget = (target, label) => invoke('launch', { target, args: '' }).then(() => toast(`${label} wird geöffnet …`)).catch((e) => launchFailed(label, e));
function renderSearch() {
  const raw = $('#search').value.trim();
  const q = raw.toLowerCase();
  const box = $('#searchResults');
  // Leeres Feld: alte Treffer vergessen, sonst startet Enter den letzten Treffer erneut
  if (!q) { results = []; selIdx = 0; box.hidden = true; return; }
  // "counter strike" findet "Counter-Strike 2", "baldurs gate" findet "Baldur's Gate 3"
  const nq = normName(q);
  const hit = (name) => { const n = String(name || '').toLowerCase(); return n.includes(q) || (!!nq && normName(n).includes(nq)); };
  const prevSel = selIdx > 0 ? results[selIdx] : null; // Auswahl behalten, wenn spaeter Datei-Treffer dazukommen
  const files = fileQ === q ? fileHits.map((f) => ({ label: f.name, hint: f.dir ? 'Ordner' : 'Datei', ico: f.dir ? 'folder' : 'file', run: () => openTarget(f.path, f.name) })) : [];
  // "bericht.pdf" sieht aus wie eine Webadresse: Dateinamen sind keine Webseite, ein passender Datei-Treffer kommt zuerst
  const fileLike = files.some((f) => f.label.toLowerCase() === q);
  const url = looksLikeUrl(raw) && !(FILE_EXT.test(raw) && !/[/:]/.test(raw)) ? [{ label: raw.replace(/^https?:\/\//, ''), hint: 'Webseite öffnen', ico: 'globe', run: () => openTarget(/^https?:/i.test(raw) ? raw : 'https://' + raw, 'Webseite') }] : [];
  const apps = (window.__apps || []).filter((a) => hit(a.name) && !settings.games.find((g) => g.name.toLowerCase() === a.name.toLowerCase()))
    .sort((a, b) => !a.name.toLowerCase().startsWith(q) - !b.name.toLowerCase().startsWith(q)).slice(0, 6);
  // "Battle.net" oder "Paint.NET" sehen auch wie Webadressen aus: ein Spiel oder Programm mit genau diesem Namen geht vor
  const nameLike = settings.games.some((g) => g.name.toLowerCase() === q) || apps.some((a) => a.name.toLowerCase() === q);
  results = [
    ...(fileLike ? files : nameLike ? [] : url),
    ...settings.games.filter((g) => hit(g.name)).slice(0, 6).map((g) => ({ label: g.name, hint: 'Spiel starten', ico: 'gamepad', run: () => launchGame(g) })),
    ...apps.map((a) => ({ label: a.name, hint: 'Programm', ico: 'app', run: () => openTarget(a.path, a.name) })),
    ...settings.profiles.filter((p) => p.name.toLowerCase().includes(q)).map((p) => ({ label: p.name, hint: 'Profil wechseln', ico: p.icon, run: () => { showPage('home'); switchProfile(p.id); } })),
    ...Object.entries(PAGES).filter(([, p]) => p.name.toLowerCase().includes(q)).map(([k, p]) => ({ label: p.name, hint: 'Seite', ico: p.icon, run: () => showPage(k) })),
    ...(['einstellungen', 'settings', 'farbe', 'design', 'schnee'].some((w) => w.startsWith(q) || q.startsWith(w)) ? [{ label: 'Einstellungen', hint: 'öffnen', ico: 'settings', run: () => openSettingsModal('general') }] : []),
    ...(fileLike ? url : nameLike ? [...url, ...files] : files),
    { label: `„${raw}“ im Web suchen`, hint: 'Google', ico: 'search', run: () => invoke('launch', { target: 'https://www.google.com/search?q=' + encodeURIComponent(raw), args: '' }) },
  ];
  if (prevSel) { const j = results.findIndex((r) => r.label === prevSel.label && r.hint === prevSel.hint); if (j >= 0) selIdx = j; }
  selIdx = Math.min(selIdx, results.length - 1);
  box.hidden = false;
  box.innerHTML = results.map((r, i) => `<button class="${i === selIdx ? 'sel' : ''}" data-r="${i}">${icon(r.ico)} ${esc(r.label)}<small>${r.hint}</small></button>`).join('')
    + (fileQ !== q && q.length >= 2 ? '<div class="sr-note">Dateien werden gesucht …</div>' : '');
  // Nur die linke Maustaste startet einen Treffer (Rechts- oder Mittelklick nicht)
  box.querySelectorAll('[data-r]').forEach((b) => (b.onmousedown = (e) => { if (e.button !== 0) return; e.preventDefault(); runResult(+b.dataset.r); }));
  box.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
  // Dateien (Desktop, Dokumente, Downloads, Bilder …) etwas verzoegert suchen
  if (fileQ !== q && q.length >= 2) {
    clearTimeout(fileTimer);
    fileTimer = setTimeout(async () => {
      const hits = (await invoke('search_files', { query: q }).catch(() => [])) || [];
      // Feld inzwischen verlassen: Treffer merken, aber die geschlossene Liste nicht wieder aufklappen
      if ($('#search').value.trim().toLowerCase() === q) { fileHits = hits; fileQ = q; if (document.activeElement === $('#search')) renderSearch(); }
    }, 250);
  }
}
function runResult(i) {
  results[i]?.run();
  $('#search').value = ''; $('#search').blur(); renderSearch();
}
// Offener Dialog (Einstellungen, Name, Bild, Wecker, Jarvis) oder Mini-Modus
const overlayOpen = () => document.body.classList.contains('mini') || !!document.querySelector('.modal:not([hidden]), .lightbox, .alarm-pop, .jv-ov.show');

// Fokus ueber ein Neuzeichnen retten: Termin-Feld nach Enter, „+“ einer Gewohnheit, Monat vor/zurueck,
// Seiten-Tab, Profil-Knopf … (sonst landet er auf BODY, und Tab beginnt wieder oben)
// Lounge: nur die Karten und eingebetteten Widgets, nicht die Spielreihe (dort zaehlt die Auswahl, nicht der Fokus)
let lastFocus = null;
function rememberFocus(el) {
  const host = el.closest?.('.card, #nav, #profileBar, #rightbar, .lg-card, .lg-embed');
  if (!host || el === host) { lastFocus = null; return; }
  const sig = el.tagName.toLowerCase() + [...el.attributes]
    .filter((a) => /^(data-[\w-]+|name|type|placeholder)$/.test(a.name) && a.name !== 'data-err')
    .map((a) => `[${a.name}="${CSS.escape(a.value)}"]`).join('');
  // Ohne erkennbares Merkmal (nur „button“) lieber nichts raten
  lastFocus = /\[/.test(sig) || /^(input|textarea|select)$/.test(sig) ? { el, host, sig } : null;
}
function restoreFocus() {
  const f = lastFocus;
  if (!f || document.activeElement !== document.body || f.el.isConnected || !f.host.isConnected || overlayOpen()) return;
  const el = f.host.querySelector(f.sig);
  if (el && !el.closest('[hidden]')) el.focus({ preventScroll: true });
}

// Sprachbefehl: "Öffne Spotify", "Starte League", "Suche nach Wetter morgen", "Profil Arbeit"
let listening = false;
async function voice() {
  if (listening) return;
  if (!isApp) return toast('Sprachsteuerung geht nur im Programm');
  const btn = $('#micBtn');
  listening = true; btn.classList.add('rec'); toast('Ich höre zu … sag z. B. „Öffne Spotify“');
  try {
    let text = (await listenOnce()).trim().replace(/[.!?]$/, '');
    if (!text) { toast('Nichts verstanden, bitte nochmal'); return; }
    const m = text.match(/^(?:öffne|starte|start|open|zeige|zeig)\s+(.+)$/i);
    const web = text.match(/^(?:suche nach|suche|google|such nach)\s+(.+)$/i);
    const prof = text.match(/^(?:profil|modus)\s+(.+)$/i);
    if (web) { invoke('launch', { target: 'https://www.google.com/search?q=' + encodeURIComponent(web[1]), args: '' }); toast('Suche: ' + web[1]); return; }
    if (prof) {
      const p = settings.profiles.find((x) => x.name.toLowerCase() === prof[1].toLowerCase());
      if (p) { showPage('home'); switchProfile(p.id); return; }
    }
    // Waehrend des Zuhoerens geoeffneter Dialog: die Suche dahinter nicht aufklappen
    if (overlayOpen()) { toast('„' + text + '“: erst den Dialog schließen'); return; }
    const s = $('#search');
    s.value = m ? m[1] : text; selIdx = 0; s.focus(); renderSearch();
    if (m && results.length > 1 && results[0].hint !== 'Google') { toast('„' + text + '“'); runResult(0); }
  } catch (e) {
    const err = String(e);
    toast(err.includes('PRIVACY') ? 'Bitte in Windows „Online-Spracherkennung“ einschalten (Einstellungen → Datenschutz → Spracherkennung).'
      : err.includes('MIC') ? 'Kein Mikrofon-Zugriff. Windows-Einstellungen → Datenschutz → Mikrofon → „Desktop-Apps Zugriff erlauben“.'
      : err.includes('LANG') ? 'Für deine Windows-Sprache ist keine Spracherkennung installiert.' : 'Spracherkennung fehlgeschlagen: ' + err, true);
    if (err.includes('PRIVACY')) invoke('launch', { target: 'ms-settings:privacy-speech', args: '' }).catch(() => {});
  } finally { listening = false; btn.classList.remove('rec'); }
}

// Name aendern (Klick auf den Namen unten links) und Begruessung beim ersten Start
function editName() {
  const el = document.createElement('div');
  el.className = 'alarm-pop';
  el.innerHTML = `<form class="alarm-box welcome">${icon('sparkles')}<h2>${settings.name ? 'Name ändern' : 'Willkommen!'}</h2>
    <p>${settings.name ? 'So wirst du oben begrüßt.' : 'Wie heißt du? So wirst du oben begrüßt. Du kannst den Namen jederzeit mit einem Klick auf deinen Namen unten links ändern.'}</p>
    <input class="input" maxlength="24" placeholder="Dein Name" value="${esc(settings.name)}" autofocus data-nm>
    ${settings.name ? '' : `<p style="margin-top:12px">Und wo wohnst du ungefähr? Dann stimmt das Wetter.</p><input class="input" maxlength="60" placeholder="Deine Stadt (z. B. Stuttgart)" data-city>`}
    <div style="display:flex;gap:8px;justify-content:center;margin-top:14px"><button class="btn primary" type="submit">${icon('check')} Speichern</button><button class="btn" type="button" data-skip>${settings.name ? 'Abbrechen' : 'Später'}</button></div></form>`;
  const back = document.activeElement;
  // Esc schliesst den Dialog (nur den obersten, z. B. nicht unter einem Wecker)
  const onKey = (e) => { if (e.key === 'Escape' && [...document.querySelectorAll('.alarm-pop')].pop() === el) { e.preventDefault(); e.stopPropagation(); done(); } };
  const done = () => {
    el.remove(); document.removeEventListener('keydown', onKey, true); syncInert();
    localStorage.setItem('homescreen.welcomed', '1');
    if (back?.isConnected && back !== document.body && !back.closest('[inert]')) back.focus({ preventScroll: true });
  };
  el.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    settings.name = el.querySelector('[data-nm]').value.trim();
    saveSettings('name'); renderUser(); renderHero();
    const city = el.querySelector('[data-city]')?.value.trim();
    if (city) {
      try {
        const r = (await searchCity(city))[0];
        if (r) { settings.weather = { city: r.name, region: r.admin1 || r.country || '', lat: r.latitude, lon: r.longitude }; saveSettings('weather'); loadWeather(); }
        else toast('Stadt nicht gefunden. Du kannst sie unter Einstellungen → Wetter suchen.', true);
      } catch { toast('Ort konnte nicht gesucht werden. Später unter Einstellungen → Wetter.', true); }
    }
    done();
  };
  el.querySelector('[data-skip]').onclick = done;
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(el);
  syncInert(); // App dahinter sperren: Tab bleibt im Dialog
  setTimeout(() => el.isConnected && el.querySelector('input').focus(), 50);
}

// ---------------------------------------------------------------- Spiele per Datei-Drop hinzufuegen
const DROP_COLORS = ['#6366f1', '#ec4899', '#14b8a6', '#f97316', '#22c55e', '#0ea5e9', '#eab308'];
function addDroppedFiles(paths) {
  if (settings.rightbar && settings.rightMode === 'shortcuts') {
    for (const p of paths) {
      const name = p.split(/[\\/]/).pop().replace(/\.(lnk|url|exe|appref-ms)$/i, '');
      settings.shortcuts.push({ id: uid(), name: name.slice(0, 18), target: p, icon: '', color: SC_COLORS[settings.shortcuts.length % SC_COLORS.length] });
    }
    saveSettings('shortcuts'); renderRight(true);
    return toast(paths.length === 1 ? 'Shortcut hinzugefügt' : `${paths.length} Shortcuts hinzugefügt`);
  }
  let added = 0;
  for (const p of paths) {
    const file = p.split(/[\\/]/).pop();
    if (!/\.(exe|lnk|url|bat|cmd)$/i.test(file)) continue;
    const name = file.replace(/\.[^.]+$/, '');
    settings.games.push({ id: uid(), name, icon: '🎮', color: DROP_COLORS[settings.games.length % DROP_COLORS.length], target: p, args: '', process: /\.exe$/i.test(file) ? file : '' });
    added++;
  }
  if (added) {
    saveSettings('games');
    window.dispatchEvent(new Event('games-changed'));
    toast(added === 1 ? 'Spiel hinzugefügt' : `${added} Spiele hinzugefügt`);
  } else toast('Bitte eine Verknüpfung oder .exe-Datei ablegen', true);
}

// Vollbild-Knopf: Symbol, Tooltip und Vorlesetext (auch wenn Einstellungen oder Jarvis umschalten)
function drawFs() {
  const b = $('#fsBtn');
  const t = settings.fullscreen ? 'Als kleines Fenster anzeigen' : 'Vollbild';
  b.innerHTML = icon(settings.fullscreen ? 'shrink' : 'maximize');
  b.title = t;
  b.setAttribute('aria-label', t);
}

// ---------------------------------------------------------------- Start
function init() {
  applyTheme();
  applyShell();
  applyBackground();
  renderUser();
  renderNav();
  renderProfiles();
  checkAutoProfile(true);
  initSettings(onChange);
  applyEffect();
  renderGrid();
  renderHero();
  renderRight();
  setEditing(false);

  $('#searchIco').innerHTML = icon('search');
  $('#micBtn').innerHTML = icon('mic');
  $('#micBtn').onclick = voice;
  initJarvis({
    open: async (name) => {
      // Unscharf suchen: "Eldenring" findet "ELDEN RING", "League" findet "League of Legends"
      const N = (x) => String(x).toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]/g, '');
      const lev = (a, b) => { const d = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { let p = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t; } } return d[b.length]; };
      const q = N(name.replace(/^(das spiel|spiel|programm|app|die app|das programm)\s+/i, '').replace(/\s+(spiel|starten|öffnen|bitte)$/i, ''));
      if (!q) return null;
      const score = (n) => { const x = N(n); if (!x) return 0; if (x === q) return 100; if (x.startsWith(q) || q.startsWith(x)) return 85 - Math.abs(x.length - q.length) / 10; if (x.includes(q)) return 70; const d = lev(x, q); const r = 1 - d / Math.max(x.length, q.length); return r >= 0.7 ? 60 * r : 0; };
      const cands = [
        ...settings.games.map((g) => ({ name: g.name, run: () => invoke('launch', { target: g.target, args: g.args || '' }), bonus: 3 })),
        ...(settings.shortcuts || []).map((x) => ({ name: x.name, run: () => invoke('launch', { target: scTarget(x.target), args: '' }), bonus: 2 })),
        ...(window.__apps || []).map((a) => ({ name: a.name, run: () => invoke('launch', { target: a.path, args: '' }), bonus: 0 })),
      ];
      let best = null, bs = 0;
      for (const c of cands) { const sc = score(c.name); if (sc && sc + c.bonus > bs) { bs = sc + c.bonus; best = c; } }
      if (!best || bs < 55) {
        // Steam-Bibliothek direkt fragen (auch Spiele, die nicht als Kachel angelegt sind)
        const lib = await invoke('steam_library', { dir: settings.steam?.dir || null }).catch(() => []);
        for (const g of lib || []) { const sc = score(g.name); if (sc > bs) { bs = sc; best = { name: g.name, run: () => invoke('launch', { target: `steam://rungameid/${g.appid}`, args: '' }) }; } }
      }
      if (best && bs >= 55) { await best.run(); if (settings.games.some((g) => g.name === best.name) && isApp) setTimeout(() => invoke('hide_window'), 1500); return best.name; }
      const u = name.toLowerCase().replace(/\s+punkt\s+/g, '.').replace(/\s+/g, '');
      if (looksLikeUrl(u)) { await invoke('launch', { target: 'https://' + u.replace(/^https?:\/\//, ''), args: '' }); return u; }
      return null;
    },
    profile: (name) => {
      const p = settings.profiles.find((x) => x.name.toLowerCase() === name.toLowerCase());
      if (!p) return false;
      showPage('home'); switchProfile(p.id); return true;
    },
    page: (name) => {
      const q = name.toLowerCase();
      if (/einstellung/.test(q)) { openSettingsModal('general'); return true; }
      const e = Object.entries(PAGES).find(([k, p]) => p.name.toLowerCase() === q || k === q);
      if (!e) return false;
      showPage(e[0]); return true;
    },
    settings: (tab) => openSettingsModal(tab),
    set: (k) => { saveSettings(k); onChange(k); },
    rerender: () => renderGrid(),
  });
  $('#userName').onclick = editName;
  $('#avatar').onclick = editName;
  if (!settings.name && !localStorage.getItem('homescreen.welcomed')) setTimeout(() => runSetup({ onDone: () => { renderUser(); renderHero(); applyTheme(); applyShell(); renderGrid(); applyEffect(); } }), 600);
  window.__runSetup = () => runSetup({ onDone: () => { renderUser(); renderHero(); applyTheme(); applyShell(); renderGrid(); applyEffect(); } });
  if (isApp) getApps().then((a) => (window.__apps = a));
  window.addEventListener('show-page', (e) => showPage(e.detail));
  on('focus', renderRight);
  $('#hideBtn').innerHTML = icon('minus');
  $('#hideBtn').title = `Ausblenden (${prettyKey(settings.shortcut)})`;
  $('#hideBtn').onclick = () => (isApp ? invoke('hide_window') : toast('Nur im Programm verfügbar'));
  $('#editBtn').onclick = () => setEditing(!editing);
  $('#miniBtn').innerHTML = icon('shrink');
  $('#miniBtn').onclick = () => setMini(true);
  $('#minBtn').innerHTML = icon('minus');
  $('#minBtn').onclick = () => (isApp ? invoke('minimize_window') : toast('Nur im Programm verfügbar'));
  drawFs();
  $('#fsBtn').onclick = () => {
    settings.fullscreen = !settings.fullscreen;
    saveSettings('fullscreen');
    invoke('set_fullscreen', { fullscreen: settings.fullscreen });
    drawFs();
    toast(settings.fullscreen ? 'Vollbild' : 'Fenster-Modus: oben an der Titelleiste ziehen zum Verschieben');
  };
  $('#monBtn').innerHTML = icon('monitor');
  $('#monBtn').onclick = async () => {
    if (!isApp) return toast('Nur im Programm verfügbar');
    const [idx, count] = await invoke('move_to_monitor', { index: null });
    if (count < 2) return toast('Nur ein Bildschirm gefunden');
    settings.monitor = idx;
    saveSettings('monitor');
    toast(`Bildschirm ${idx + 1} von ${count} (wird gemerkt)`);
  };
  $('#addEventBtn').innerHTML = `${icon('plus')} Termin eintragen`;
  $('#addEventBtn').onclick = () => {
    showPage('calendar');
    $('#page-calendar .card-body').focusDay?.(new Date());
  };

  const search = $('#search');
  search.oninput = () => { selIdx = 0; renderSearch(); };
  search.onblur = () => setTimeout(() => { if (document.activeElement !== search) $('#searchResults').hidden = true; }, 100);
  // Mit altem Text wieder fokussiert (Strg+K): die Liste wieder zeigen, damit Enter nichts Unsichtbares startet
  search.onfocus = () => { if (search.value.trim() && $('#searchResults').hidden) { selIdx = 0; renderSearch(); } };
  search.onkeydown = (e) => {
    if (e.key === 'ArrowDown') { selIdx = Math.min(results.length - 1, selIdx + 1); renderSearch(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { selIdx = Math.max(0, selIdx - 1); renderSearch(); e.preventDefault(); }
    if (e.key === 'Enter') { e.preventDefault(); if ($('#searchResults').hidden) renderSearch(); else runResult(selIdx); }
    if (e.key === 'Escape') { search.value = ''; search.blur(); renderSearch(); }
  };
  // Neu gezeichnete Bereiche (innerHTML) verlieren den Tastaturfokus: das gleiche Element im neuen Inhalt bekommt ihn zurueck
  document.addEventListener('focusin', (e) => rememberFocus(e.target));
  // Bewusst woanders hingeklickt: ein spaeteres Neuzeichnen holt den Fokus nicht zurueck
  document.addEventListener('pointerdown', (e) => { if (lastFocus && !lastFocus.el.contains(e.target)) lastFocus = null; }, true);
  new MutationObserver(restoreFocus).observe($('#app'), { childList: true, subtree: true });
  document.addEventListener('keydown', (e) => {
    if (keysInjected()) return; // eigene Discord-Tasten (send_keys) loesen keine Homescreen-Kuerzel aus
    // Nicht aus offenen Dialogen (Name, Bild, Wecker …) heraus in die Suche dahinter springen
    if (e.ctrlKey && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!overlayOpen()) search.focus(); }
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'm') { e.preventDefault(); if (!overlayOpen()) voice(); }
  });

  on('stats', renderRing);
  on('weather', () => { renderHero(); renderRight(); });
  on('events', () => { renderHero(); renderRight(); });
  on('discord', () => { renderSideStatus(); renderRight(); });
  let lastMediaKey = '';
  on('media', () => {
    const m = state.media; const key = m ? `${m.title}|${m.artist}|${m.playing}` : '';
    if (key !== lastMediaKey) { lastMediaKey = key; renderRight(); }
    syncCover();
  });
  window.addEventListener('events-changed', () => { renderHero(); renderRight(); });

  let lastDay = dayKey(new Date());
  setInterval(() => {
    renderHero();
    emit('tick');
    const k = dayKey(new Date());
    if (k !== lastDay) { lastDay = k; emit('newday'); renderRight(); applyEffect(); }
    if (new Date().getSeconds() === 0) checkAutoProfile();
  }, 1000);

  if (isApp) {
    invoke('set_shortcut', { accelerator: settings.shortcut }).catch((e) => toast(String(e), true));
    (async () => {
      if (settings.monitor != null) await invoke('move_to_monitor', { index: settings.monitor }).catch(() => {});
      // Beide Richtungen: nach Zuruecksetzen oder Import (Neuladen) passt das Fenster sonst nicht zur Einstellung
      invoke('set_fullscreen', { fullscreen: !!settings.fullscreen });
    })();
    listen('open-settings', () => openSettingsModal('general'));
    onFileDrop(addDroppedFiles);
  }
  startPolling();
  startPolling2();
  initFeatures({
    profile: (name) => { const p = settings.profiles.find((x) => x.name.toLowerCase() === String(name).toLowerCase()); if (!p) return false; switchProfile(p.id); return true; },
  });
  initFriends();
  initData14();
  window.__setMini = setMini;
  if (isApp && settings.autoUpdate) setTimeout(() => checkForUpdate(false), 8000);
}

// ---------------------------------------------------------------- Automatische Updates
export async function checkForUpdate(manual) {
  try {
    const v = await invoke('check_update');
    if (!v) { if (manual) toast('Du hast die neueste Version'); return null; }
    const bar = document.createElement('div');
    bar.className = 'update-bar';
    bar.innerHTML = `${icon('download')} <span>Neue Version <b>${esc(v)}</b> ist da.</span><button class="btn small primary">Jetzt installieren</button><button class="icon-btn">${icon('x')}</button>`;
    bar.querySelector('.btn').onclick = async () => {
      bar.querySelector('span').textContent = 'Update wird geladen und installiert …';
      bar.querySelector('.btn').disabled = true;
      try { await invoke('install_update'); } catch (e) { toast('Update fehlgeschlagen: ' + e, true); bar.remove(); }
    };
    bar.querySelector('.icon-btn').onclick = () => bar.remove();
    document.querySelector('.update-bar')?.remove();
    $('#main').prepend(bar);
    return v;
  } catch (e) {
    if (manual) toast('Update-Prüfung fehlgeschlagen (Internet?)', true);
    return null;
  }
}
window.__checkForUpdate = checkForUpdate;

function onChange(key) {
  if (key === 'accentFromCover') syncCover();
  if (['accent', 'background', 'glass', 'scale', 'rightbar', 'theme', 'perf'].includes(key)) { applyTheme(); if (key === 'rightbar') renderRight(); if (key === 'accent') applyEffect(); }
  if (['effect', 'effectAmount', 'snowCaps'].includes(key)) { applyEffect(); renderHero(); }
  if (key === 'layout') { renderGrid(); renderEditHint(); }
  if (key === 'shell' || key === 'design') { applyShell(); renderGrid(); renderNav(); setTimeout(applyEffect, 50); }
  if (key === 'pro') applyShell();
  if (key === 'profiles') { if (!settings.profiles.find((p) => p.id === settings.activeProfile)) { settings.activeProfile = settings.profiles[0].id; settings.layout = settings.profiles[0].layout; saveSettings('layout'); } renderProfiles(); renderGrid(); renderEditHint(); }
  // Nur das Einschalten der Automatik wechselt sofort zum Uhrzeit-Profil, nicht jede Profil-Aenderung
  if (key === 'profileAuto') { renderProfiles(); lastAuto = null; checkAutoProfile(true); }
  if (key === 'name' || key === 'brand') { renderUser(); renderHero(); }
  if (key === 'showSeconds') renderHero();
  if (key === 'bg') applyBackground();
  if (key === 'fullscreen') { invoke('set_fullscreen', { fullscreen: settings.fullscreen }); drawFs(); }
}

init();
