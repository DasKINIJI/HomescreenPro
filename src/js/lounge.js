// Layout "Lounge" (Version 1.6): Menue oben, grosse Uhr, Spiele als grosse Karten-Reihe
// (Pfeiltasten waehlen, Enter startet), vier Info-Karten und eine Statusleiste unten.
// Nutzt nur vorhandene Daten (Musik, Wetter, Termine, Rang, Discord, Streams).
import { icon } from './icons.js';
import { invoke, isApp } from './api.js';
import { settings, saveSettings, todos, saveTodos, logTodo, notes, playtime } from './store.js';
import { state, on, eventsOn, dayKey, pad, mediaControl, pollAudio, playEntries } from './data.js';
import { weatherInfo, esc, firstChar, isoWeek, WIDGET_IMPL } from './widgets.js';
import { tileArt } from './gameicons.js';
import { openSettings, toast, launchFailed } from './ui.js';
import { setFocus } from './focus.js';
import { prettyKey } from './settings.js';
import * as D14 from './data14.js';
import { isPro, season, sceneFor, gameArt, yearStats, fmtH } from './pro.js';
import { feed, isFresh, sendWish, friendsActive } from './friends.js';
import { habits } from './store.js';
import { habitStreak } from './widgets3.js';

const $ = (s) => document.querySelector(s);
let offs = [], timers = [], sel = 0, tab = 'games', tabCleanup = null, sceneKey = '', shots = { n: 0, at: 0 };
// Enter ohne Fokus (BODY) startet nur, wenn zuletzt die Spiele-Reihe benutzt wurde
let armed = false;
const CANDLE_KEY = 'homescreen.pro.candles';
const SHOTS_KEY = 'homescreen.pro.shotsSeen';

const fmtDur = (s) => { const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return h ? `${h} h ${m} min` : `${m} min`; };
const sumDay = (k) => playEntries(playtime[k]).reduce((a, [, b]) => a + b, 0);
function weekPlay() { let s = 0; for (let i = 0; i < 7; i++) { const d = new Date(); d.setDate(d.getDate() - i); s += sumDay(dayKey(d)); } return s; }
const todayPlay = (id) => playtime[dayKey(new Date())]?.[id] || 0;

function countdown(now) {
  const y = now.getFullYear();
  const today = new Date(y, now.getMonth(), now.getDate());
  for (const [d, n] of [[new Date(y, 0, 1), 'Neujahr'], [new Date(y, 11, 24), 'Heiligabend'], [new Date(y, 11, 31), 'Silvester'], [new Date(y + 1, 0, 1), 'Neujahr']]) {
    const days = Math.round((d - today) / 86400000);
    if (days === 0) return `heute ist ${n}`;
    if (days > 0 && days <= 30) return `noch ${days} ${days === 1 ? 'Tag' : 'Tage'} bis ${n}`;
  }
  return '';
}
function nextEvent() {
  const now = new Date(), hm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  for (let i = 0; i < 30; i++) {
    const d = new Date(now); d.setDate(now.getDate() + i);
    const list = eventsOn(d).filter((e) => !e.birthday && (i > 0 || !e.time || e.time >= hm)).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
    if (list.length) return { ...list[0], d, i };
  }
  return null;
}
const dayShort = (d) => d.toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '') + ' ' + d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) + '.';

let launchGameRef = () => {};
export function startLounge(launchGame) {
  stopLounge();
  launchGameRef = launchGame;
  const host = document.createElement('div');
  host.id = 'lounge';
  host.innerHTML = `
    <header class="lg-head"><div class="lg-bg"></div><div class="lg-time"></div><div class="lg-date"></div><div class="lg-mid"></div><div class="lg-next"></div></header>
    <div class="lg-tabs"></div>
    <div class="lg-stage"></div>
    <div class="lg-cards"><section class="lg-card" data-c="music"></section><section class="lg-card" data-c="today"></section><section class="lg-card" data-c="ranked"></section><section class="lg-card" data-c="discord"></section></div>`;
  $('#page-home').prepend(host);
  const bar = document.createElement('div');
  bar.id = 'lgStatus';
  document.body.appendChild(bar);
  const extra = document.createElement('div');
  extra.id = 'lgTop';
  $('.sidebar').appendChild(extra);

  const C = (n) => host.querySelector(`[data-c="${n}"]`);
  const draw = {
    head: () => drawHead(host),
    tabs: () => drawTabs(host, () => { draw.stage(); }),
    stage: () => drawStage(host, launchGame),
    music: () => drawMusic(C('music')),
    today: () => drawToday(C('today')),
    ranked: () => drawRanked(C('ranked')),
    discord: () => drawDiscord(C('discord')),
    status: () => drawStatus(bar),
    top: () => drawTop(extra),
  };
  Object.values(draw).forEach((f) => safe(f));
  const win = (ev, f) => { window.addEventListener(ev, f); offs.push(() => window.removeEventListener(ev, f)); };
  const sub = (t, ...fs) => offs.push(on(t, () => fs.forEach((f) => safe(f))));
  sub('media', draw.music); sub('audio', draw.music);
  sub('weather', draw.today, draw.head); sub('events', draw.today, draw.head); sub('newday', draw.today, draw.head);
  sub('valorant', draw.ranked, draw.stage); sub('league', draw.ranked, draw.stage); sub('lolnews', draw.ranked); sub('matches', draw.ranked);
  sub('discord', draw.discord); sub('streams', draw.discord, draw.tabs);
  sub('games', draw.stage); sub('gameicons', draw.stage); sub('running', draw.stage); sub('playtime', draw.tabs);
  sub('stats', draw.status); sub('net', draw.status);
  sub('friends', draw.discord, draw.stage);
  win('pro-candles', () => { localStorage.setItem(CANDLE_KEY, dayKey(new Date())); sceneKey = ''; safe(draw.head); });
  host.querySelector('.lg-head').addEventListener('click', (e) => { if (e.target.closest('.pro-cake')) window.dispatchEvent(new Event('pro-candles')); });
  loadShots(() => safe(draw.tabs));
  timers.push(setInterval(() => loadShots(() => safe(draw.tabs)), 15 * 60 * 1000));
  win('games-changed', () => safe(draw.stage)); win('todos-changed', () => safe(draw.today)); win('habits-changed', () => safe(draw.today)); win('events-changed', () => { safe(draw.today); safe(draw.head); });
  win('keydown', (e) => onKey(e, launchGame));
  const arm = (e) => { armed = !!e.target.closest?.('#lounge .lg-stage'); };
  win('pointerdown', arm);
  document.addEventListener('focusin', arm); offs.push(() => document.removeEventListener('focusin', arm));
  timers.push(setInterval(() => { safe(draw.head); }, 1000));
  timers.push(setInterval(() => { if (state.media?.playing) safe(draw.music); }, 1000));
  pollAudio?.();
}

export function stopLounge() {
  offs.forEach((f) => f()); offs = [];
  timers.forEach(clearInterval); timers = [];
  tabCleanup?.(); tabCleanup = null;
  ['#lounge', '#lgStatus', '#lgTop'].forEach((s) => $(s)?.remove());
  delete document.body.dataset.season; sceneKey = '';
}

function safe(f) { try { f(); } catch (e) { D14.logError('Lounge', e); } }

// ---------------------------------------------------------------- Kopf
function drawHead(h) {
  const n = new Date();
  h.querySelector('.lg-time').textContent = `${pad(n.getHours())}:${pad(n.getMinutes())}`;
  const cd = countdown(n);
  const dLine = `${n.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })} · KW ${isoWeek(n)}`;
  let dateTxt = `<b>${dLine}</b>${cd ? `<small>${cd}</small>` : ''}`;
  if (isPro()) {
    const se = season(n);
    document.body.dataset.season = se;
    const out = localStorage.getItem(CANDLE_KEY) === dayKey(n);
    const S = sceneFor(se, n, { candlesOut: out });
    if (S.big) dateTxt = `<b class="lg-big">${S.big}</b><small>${dLine}</small>`;
    else dateTxt = `<b>${dLine}</b>${(se === 'advent' ? cd : S.sub || cd) ? `<small>${se === 'advent' ? cd : S.sub || cd}</small>` : ''}`;
    const key = `${se}|${out}|${S.extra || ''}|${n.getHours()}`;
    if (key !== sceneKey) {
      sceneKey = key;
      h.querySelector('.lg-bg').innerHTML = S.bg || '';
      h.querySelector('.lg-mid').innerHTML = `<div class="lg-artslot">${S.art || ''}</div>${S.extra || ''}`;
    }
  } else if (sceneKey) { sceneKey = ''; h.querySelector('.lg-bg').innerHTML = ''; h.querySelector('.lg-mid').innerHTML = ''; }
  const dEl = h.querySelector('.lg-date'); if (dEl.innerHTML !== dateTxt) dEl.innerHTML = dateTxt;
  const e = nextEvent();
  const nx = e ? `<small>Als Nächstes</small><b>${esc(e.title)}</b><small>${e.i === 0 ? 'heute' : dayShort(e.d)}${e.time ? ', ' + e.time : ''}${e.i > 1 ? ` · in ${e.i} Tagen` : e.i === 1 ? ' · morgen' : ''}</small>` : '<small>Als Nächstes</small><b class="dim">Keine Termine</b>';
  const nEl = h.querySelector('.lg-next'); if (nEl.innerHTML !== nx) nEl.innerHTML = nx;
}

// ---------------------------------------------------------------- Reiter
function drawTabs(h, onSwitch) {
  const live = state.streams.filter((s) => s.live).length;
  const w = weekPlay();
  h.querySelector('.lg-tabs').innerHTML = `
    <button data-t="games" class="${tab === 'games' ? 'on' : ''}">Spiele</button>
    <button data-t="gallery" class="${tab === 'gallery' ? 'on' : ''}">Screenshots${shots.n ? ` <em class="lg-cnt">${shots.n} neu</em>` : ''}</button>
    <button data-t="streams" class="${tab === 'streams' ? 'on' : ''}">Streams${live ? ` <em>${live} live</em>` : ''}</button>
    ${tab === 'spotify' ? '<button data-t="spotify" class="on">Playlists</button>' : ''}
    <span class="lg-hint">${w ? `${fmtDur(w)} diese Woche` : ''}${tab === 'games' ? ' <kbd>←</kbd><kbd>→</kbd> wählen <kbd>↵</kbd> starten' : ''}</span>`;
  h.querySelectorAll('.lg-tabs [data-t]').forEach((b) => (b.onclick = () => { tab = b.dataset.t; if (tab === 'gallery') { localStorage.setItem(SHOTS_KEY, String(Date.now())); shots.n = 0; } drawTabs(h, onSwitch); onSwitch(); }));
}

async function loadShots(done) {
  try {
    const items = (await invoke('list_media', { extra: settings.gallery.dirs, steamDir: settings.steam.dir || null, limit: 120 })) || [];
    let seen = +localStorage.getItem(SHOTS_KEY) || 0;
    if (!seen) { seen = Date.now(); localStorage.setItem(SHOTS_KEY, String(seen)); }
    shots = { n: items.filter((m) => (m.modified || 0) > seen).length, at: Date.now() };
  } catch { shots = { n: 0, at: Date.now() }; }
  done();
}
function friendPlaying(g) {
  const nm = g.name.toLowerCase();
  const match = (x) => { x = String(x || '').toLowerCase(); return x && (x.includes(nm) || nm.includes(x)); };
  const m = (state.discord.server?.members || []).find((x) => match(x.game?.name));
  if (m) return `${m.username} spielt gerade`;
  const f = feed.list.find((x) => !x.self && isFresh(x) && match(x.g));
  return f ? `${f.n} spielt gerade` : '';
}

// ---------------------------------------------------------------- Buehne: Spiele / Screenshots / Streams
function gameSub(g) {
  const parts = [];
  const t = todayPlay(g.id);
  if (t) parts.push(`${fmtDur(t)} heute`);
  if (state.running[g.id]) parts.push('läuft gerade');
  const fp = friendPlaying(g); if (fp) parts.push(fp);
  const txt = `${g.name} ${g.args || ''}`.toLowerCase();
  if (/league/.test(txt) && state.league) { const e = (state.league.entries || []).find((x) => x.queueType === 'RANKED_SOLO_5x5'); if (e) parts.push(`${D14.TIER_DE[e.tier] || e.tier} ${e.rank} · ${e.leaguePoints} LP`); }
  if (/valorant/.test(txt) && state.valorant?.rank) parts.push(`${state.valorant.rank.name}`);
  return parts.join(' · ') || 'Bereit';
}
// Senkrechtes Mausrad scrollt die Spiele-Reihe waagerecht, solange sie noch weiter kann
function wheelScrollX(el) {
  el.addEventListener('wheel', (e) => {
    if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    const max = el.scrollWidth - el.clientWidth;
    if (max <= 0 || (e.deltaY < 0 && el.scrollLeft <= 0) || (e.deltaY > 0 && el.scrollLeft >= max - 1)) return;
    e.preventDefault();
    el.scrollBy({ left: e.deltaY, behavior: 'auto' });
  }, { passive: false });
}
// Auswahl sichtbar halten; beim letzten Spiel ganz ans Ende, damit die Kachel „Spiel“ mit zu sehen ist
function showSel(h) {
  const row = h.querySelector('.lg-row');
  if (row && sel === settings.games.length - 1) row.scrollLeft = row.scrollWidth;
  else h.querySelector('.lg-game.sel')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
}
function drawStage(h, launchGame) {
  const st = h.querySelector('.lg-stage');
  tabCleanup?.(); tabCleanup = null;
  if (tab !== 'games') {
    st.innerHTML = `<div class="lg-embed"><div class="card-head" ${tab === 'spotify' ? '' : 'hidden'}><span class="title"></span><div class="actions"></div></div><div class="card-body"></div></div>`;
    const impl = WIDGET_IMPL[tab];
    if (impl) tabCleanup = impl.mount(st.querySelector('.card-body'), st.querySelector('.card-head'), { full: false }) || null;
    return;
  }
  const list = settings.games;
  if (!list.length) { st.innerHTML = `<div class="lg-empty">Noch keine Spiele. <button class="btn small" data-add>Spiel hinzufügen</button></div>`; st.querySelector('[data-add]').onclick = () => openSettings('games'); return; }
  sel = Math.max(0, Math.min(sel, list.length - 1));
  st.innerHTML = `<div class="lg-row">${list.map((g, i) => `
    <button class="lg-game ${i === sel ? 'sel' : ''}" data-i="${i}" style="--gc:${esc(g.color || '#555')}">
      <span class="lg-num">${i + 1}</span>
      <span class="lg-art">${isPro() && !settings.pro.logos ? gameArt(g, i === sel) : tileArt(g, i === sel)}</span>
      ${state.running[g.id] ? '<span class="lg-run">läuft</span>' : ''}
      <span class="lg-name">${esc(g.name)}</span>
      ${i === sel ? `<span class="lg-sub">${esc(gameSub(g))}</span><span class="lg-play" data-play>${icon('play')} Spielen</span>` : ''}
    </button>`).join('')}<button class="lg-game lg-add" data-add>${icon('plus')}<span class="lg-name">Spiel</span></button></div>`;
  wheelScrollX(st.querySelector('.lg-row'));
  st.querySelectorAll('[data-i]').forEach((b) => {
    b.onclick = (e) => {
      const i = +b.dataset.i;
      if (i === sel || e.target.closest('[data-play]')) return launchGame(settings.games[i]);
      sel = i; drawStage(h, launchGame);
      showSel(h);
    };
  });
  st.querySelector('[data-add]').onclick = () => openSettings('games');
}
function onKey(e, launchGame) {
  if ($('#page-home').hidden || !$('#settings').hidden || document.querySelector('.alarm-pop, .lightbox, .jv-ov.show')) return;
  const a = document.activeElement;
  if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable)) return;
  if (e.ctrlKey || e.altKey || e.metaKey || tab !== 'games') return;
  const n = settings.games.length;
  if (!n) return;
  const h = $('#lounge');
  if (e.key === 'ArrowRight') { sel = (sel + 1) % n; e.preventDefault(); }
  else if (e.key === 'ArrowLeft') { sel = (sel - 1 + n) % n; e.preventDefault(); }
  else if (/^[1-9]$/.test(e.key) && +e.key <= n) sel = +e.key - 1;
  else if (e.key === 'Enter') {
    // Ein fokussierter Knopf (Reiter, Musik, Wuensche …) behaelt sein eigenes Enter
    const g = a?.closest?.('.lg-game[data-i]');
    if (a && a !== document.body && !g) return;
    if ((!a || a === document.body) && !armed) return;
    e.preventDefault();
    if (!e.repeat) launchGame(settings.games[g ? +g.dataset.i : sel]);
    return;
  }
  else return;
  armed = true;
  drawStage(h, launchGame);
  showSel(h);
}

// ---------------------------------------------------------------- Karten
function drawMusic(c) {
  const m = state.media;
  const a = state.audio;
  if (!m?.title) {
    c.innerHTML = `<div class="lg-ct"><b>Läuft gerade</b></div><div class="lg-empty">Gerade läuft keine Musik. Starte Spotify oder einen anderen Player.</div>`;
    return;
  }
  const pos = m.playing ? (m.position || 0) + (Date.now() - (state.mediaAt || Date.now())) / 1000 : (m.position || 0);
  const pct = m.duration ? Math.min(100, (pos / m.duration) * 100) : 0;
  const t = (s) => `${Math.floor(s / 60)}:${pad(Math.floor(s % 60))}`;
  const vol = a ? Math.round(a.volume * 100) : null;
  if (c.dataset.key === `${m.title}|${m.artist}|${m.playing}|${m.thumbnail ? 1 : 0}|${vol}`) {
    c.querySelector('.lg-prog i').style.width = pct + '%';
    c.querySelector('.lg-pos').textContent = t(pos);
    return;
  }
  c.dataset.key = `${m.title}|${m.artist}|${m.playing}|${m.thumbnail ? 1 : 0}|${vol}`;
  c.innerHTML = `<div class="lg-ct"><b>Läuft gerade</b><small>${esc(String(m.app || '').replace(/\.exe$/i, ''))}</small></div>
    <div class="lg-music"><div class="lg-cover" ${m.thumbnail ? `style="background-image:url('${m.thumbnail}')"` : ''}>${m.thumbnail ? '' : icon('music')}</div>
      <div class="lg-mtxt"><b>${esc(m.title)}</b><small>${esc([m.artist, m.album].filter(Boolean).join(' · '))}</small>
        <div class="lg-prog"><i style="width:${pct}%"></i></div><div class="lg-times"><span class="lg-pos">${t(pos)}</span><span>${m.duration ? t(m.duration) : ''}</span></div>
        <div class="lg-ctrl"><button data-a="prev">${icon('prev')}</button><button data-a="toggle" class="on">${icon(m.playing ? 'pause' : 'play')}</button><button data-a="next">${icon('next')}</button></div></div></div>
    ${a ? `<div class="lg-vol"><button data-mute title="Stumm">${icon(a.muted ? 'mute' : 'volume')}</button><span>${esc((a.devices || []).find((d) => d.default)?.name || 'Lautsprecher')}</span><input type="range" min="0" max="100" value="${vol}"><em>${vol} %</em>${WIDGET_IMPL.spotify ? '<button class="lg-pl" data-pl>☰ Playlists</button>' : ''}</div>` : ''}`;
  c.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => mediaControl(b.dataset.a)));
  const r = c.querySelector('input[type=range]');
  if (r) {
    r.oninput = () => { c.querySelector('.lg-vol em').textContent = r.value + ' %'; };
    r.onchange = async () => { await invoke('set_volume', { level: +r.value / 100 }).catch(() => {}); pollAudio(); };
  }
  const pl = c.querySelector('[data-pl]');
  if (pl) pl.onclick = () => { tab = 'spotify'; const h = $('#lounge'); drawTabs(h, () => drawStage(h, launchGameRef)); drawStage(h, launchGameRef); };
  const mu = c.querySelector('[data-mute]');
  if (mu) mu.onclick = async () => { await invoke('set_mute', { mute: !a.muted }).catch(() => {}); pollAudio(); };
}

function drawToday(c) {
  const w = state.weather;
  const now = new Date();
  const sunset = w?.daily?.sunset?.[0]?.slice(11);
  let html = `<div class="lg-ct"><b>Heute</b><small>${esc(settings.weather.city || '')}${isPro() && sunset ? ` · Sonnenuntergang ${sunset}` : ''}</small></div>`;
  if (w) {
    const wi = weatherInfo(w.current.weather_code, w.current.is_day);
    const D = w.daily;
    const lo = Math.min(...D.temperature_2m_min.slice(1, 6)), hi = Math.max(...D.temperature_2m_max.slice(1, 6));
    html += `<div class="lg-wnow"><b>${Math.round(w.current.temperature_2m)} °C</b><span>${wi.t} · gefühlt ${Math.round(w.current.apparent_temperature)} °C · ${Math.round(D.temperature_2m_max[0])}°/${Math.round(D.temperature_2m_min[0])}°</span></div>
      <div class="lg-fc">${D.time.slice(1, 6).map((d, i) => { const k = i + 1; const l = ((D.temperature_2m_min[k] - lo) / Math.max(1, hi - lo)) * 100, r = ((D.temperature_2m_max[k] - lo) / Math.max(1, hi - lo)) * 100;
        return `<div><small>${new Date(d + 'T12:00').toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '')}</small><i><u style="left:${l}%;right:${100 - r}%"></u></i><small>${Math.round(D.temperature_2m_max[k])}°/${Math.round(D.temperature_2m_min[k])}°</small></div>`; }).join('')}</div>`;
  }
  const ev = [];
  for (let i = 0; i < 14 && ev.length < 3; i++) { const d = new Date(now); d.setDate(now.getDate() + i); for (const e of eventsOn(d)) if (ev.length < 3 && (i > 0 || !e.time || e.time >= `${pad(now.getHours())}:${pad(now.getMinutes())}`)) ev.push({ ...e, d, i }); }
  if (ev.length) html += `<div class="lg-ev">${ev.map((e) => `<div><small>${e.i === 0 ? 'Heute' : dayShort(e.d)}</small><span>${esc(e.title)}</span><small>${e.time || ''}</small></div>`).join('')}</div>`;
  const open = todos.filter((t) => !t.done).slice(0, 2);
  const done = todos.filter((t) => t.done).slice(0, Math.max(0, 2 - open.length));
  if (open.length || done.length) html += `<div class="lg-todo">${[...open, ...done].map((t) => `<label class="${t.done ? 'done' : ''}"><input type="checkbox" data-t="${esc(t.id)}" ${t.done ? 'checked' : ''}><span>${esc(t.text)}</span></label>`).join('')}</div>`;
  if (isPro()) {
    const hs = habits.list.map((x) => [x, habitStreak(x)]).filter(([, n]) => n > 0).slice(0, 3);
    if (hs.length) html += `<div class="lg-hab">${hs.map(([x, n]) => `<span>${esc(x.name)} ${n} ${n === 1 ? 'Tag' : 'Tage'}</span>`).join('')}</div>`;
  }
  const note = notes[0];
  if (note?.text) html += `<button class="lg-link" data-note>Notiz: ${esc(note.title || 'Notiz')} ${icon('chevR')}</button>`;
  c.innerHTML = html;
  c.querySelectorAll('[data-t]').forEach((x) => (x.onchange = () => {
    const t = todos.find((y) => y.id === x.dataset.t); if (!t) return;
    const prevAt = t.doneAt;
    t.done = x.checked; t.doneAt = x.checked ? Date.now() : null; logTodo(x.checked, x.checked ? t.doneAt : prevAt); saveTodos();
    window.dispatchEvent(new Event('todos-changed'));
  }));
  const nb = c.querySelector('[data-note]');
  if (nb) nb.onclick = () => window.dispatchEvent(new CustomEvent('show-page', { detail: 'notes' }));
}

function drawYear(c) {
  const y = new Date().getFullYear(), Y = yearStats(y);
  const max = Y.top[0]?.s || 1;
  c.innerHTML = `<div class="lg-ct"><b>Dein Spielejahr ${y}</b><small>1.1. bis heute</small></div>
    <div class="lg-yr"><div><small>Gesamt</small><b>${Math.round(Y.total / 3600)} h</b></div><div><small>Bester Tag</small><b>${Y.best ? fmtH(Y.best.s) : '–'}</b></div></div>
    ${Y.top.length ? `<div class="lg-top4">${Y.top.map((g, i) => `<small>${i + 1}</small><span>${esc(g.n)}</span><i><u style="width:${Math.round((g.s / max) * 100)}%"></u></i><small>${Math.round(g.s / 3600)} h</small>`).join('')}</div>` : '<div class="lg-empty">Noch keine Spielzeit erfasst. Die App zählt automatisch, wenn deine Spiele laufen.</div>'}
    ${Y.monthTop ? `<div class="lg-empty">Meistgespielt im ${new Date().toLocaleDateString('de-DE', { month: 'long' })}: ${esc(Y.monthTop)}</div>` : ''}
    <button class="lg-link" data-stat>Ganze Statistik öffnen ${icon('chevR')}</button>`;
  c.querySelector('[data-stat]').onclick = () => window.dispatchEvent(new CustomEvent('show-page', { detail: 'stats' }));
}

function drawRanked(c) {
  if (isPro() && document.body.dataset.season === 'newyear') return drawYear(c);
  const V = state.valorant, L = state.league;
  let html = `<div class="lg-ct"><b>Ranked</b><small>${[V && 'Valorant', L && 'LoL'].filter(Boolean).join(' · ')}</small></div>`;
  if (V?.rank) {
    const r = V.rank;
    html += `<div class="lg-rk"><small>Valorant</small><b>${esc(r.name)}${r.rr != null ? ` <em>${r.rr} RR</em>` : ''}</b>
      <span>${r.last != null ? `<i class="${r.last >= 0 ? 'good' : 'bad'}">${r.last >= 0 ? '+' : ''}${r.last} letztes Spiel</i>` : ''}${r.peakName ? ` · Peak ${esc(r.peakName)}` : ''}</span>
      <div class="lg-maps">${(V.matches || []).slice(0, 5).map((m) => `<div><i class="${m.won === true ? 'w' : m.won === false ? 'l' : ''}"></i><small>${esc(m.map)}</small><small>${esc(m.score || (m.mode || ''))}</small></div>`).join('')}</div></div>`;
  }
  if (L) {
    const e = (L.entries || []).find((x) => x.queueType === 'RANKED_SOLO_5x5') || (L.entries || [])[0];
    const lolId = settings.games.find((g) => /league/i.test(g.name + g.args))?.id;
    html += `<div class="lg-rk"><small>League of Legends</small><b>${e ? `${D14.TIER_DE[e.tier] || e.tier} ${e.rank || ''} · ${e.leaguePoints} LP` : 'Ohne Rang'}</b>${lolId && todayPlay(lolId) ? `<span>LoL heute ${fmtDur(todayPlay(lolId))}</span>` : ''}</div>`;
  }
  if (!V && !L) html += `<div class="lg-empty">Verbinde League (Client öffnen) oder Valorant (Einstellungen → Valorant), dann steht hier dein Rang.</div>`;
  const p = state.lolnews?.patch;
  if (p) html += `<button class="lg-link" data-url="${esc(p.url)}">${icon('news')} ${esc(p.title.replace(/^League of Legends\s*[–-]\s*/i, ''))} <small>${p.date ? new Date(p.date).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' }) : ''}</small></button>`;
  c.innerHTML = html;
  const nu = c.querySelector('[data-url]');
  if (nu) nu.onclick = () => invoke('launch', { target: nu.dataset.url, args: '' }).catch((e) => launchFailed('Die Patch-Notes', e));
}

function drawWishes(c) {
  const W = feed.wishes || [];
  let html = `<div class="lg-ct"><b>Glückwünsche</b><small>Freunde${W.length ? ` · ${W.length} neu` : ''}</small></div>`;
  if (!W.length && !friendsActive()) html += `<div class="lg-empty">Richte unter Einstellungen → Freunde den Gruppen-Code ein. Dann sehen deine Freunde in der App, dass du Geburtstag hast, und ihre Glückwünsche landen hier.</div>`;
  else if (!W.length) html += `<div class="lg-empty">Noch keine Glückwünsche. Deine Freunde sehen in ihrer App, dass du heute Geburtstag hast.</div>`;
  else html += `<div class="lg-wish">${W.slice(0, 4).map((x, i) => `<span class="lg-av">${esc(firstChar(x.n) || '?')}</span><b>${esc(x.n)}</b><small>${new Date(x.t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</small><span class="lg-wt">${esc(x.w)}</span><button class="lg-rep" data-rep="${i}">Antworten</button>`).join('')}</div>`;
  c.innerHTML = html;
  c.querySelectorAll('[data-rep]').forEach((b) => (b.onclick = () => {
    const x = W[+b.dataset.rep];
    b.outerHTML = `<form class="add-row lg-repf"><input class="grow" maxlength="200" value="Danke, ${esc(x.n)}!"><button class="btn small primary">Senden</button></form>`;
    const f = c.querySelector('.lg-repf'); f.querySelector('input').focus();
    f.onsubmit = async (e) => { e.preventDefault(); try { await sendWish(x.i, f.querySelector('input').value); toast('Gesendet'); drawWishes(c); } catch (err) { toast(String(err.message || err), true); } };
  }));
}

function drawDiscord(c) {
  if (isPro() && document.body.dataset.season === 'birthday') { if (!c.querySelector('.lg-repf')) drawWishes(c); return; }
  const dc = state.discord;
  const srv = dc.server && !dc.error ? dc.server : null;
  const mem = srv ? (srv.members || []) : [];
  let html = `<div class="lg-ct"><b>${esc(srv?.name || 'Discord')}</b><small>${srv ? `Discord · ${srv.presence_count ?? mem.length} online` : dc.running ? 'läuft' : 'geschlossen'}</small></div>`;
  if (srv) html += `<div class="lg-mem">${mem.slice(0, 4).map((m) => `<div><span class="lg-av">${m.avatar_url ? `<img src="${esc(m.avatar_url)}" alt="">` : esc(firstChar(m.username || '?'))}<i class="${m.status === 'online' ? 'on' : m.status === 'idle' ? 'idle' : 'dnd'}"></i></span><span>${esc(m.username)}</span><small>${esc(m.game?.name || (m.status === 'idle' ? 'abwesend' : ''))}</small></div>`).join('') || '<div class="lg-empty">Niemand online</div>'}</div>`;
  else html += `<div class="lg-empty">${settings.discordServer ? esc(dc.error || 'Server wird geladen …') : 'Trag unter Einstellungen → Discord deine Server-ID ein, dann siehst du hier, wer online ist.'}</div>`;
  const live = state.streams.filter((s) => s.live).slice(0, 3);
  if (live.length) html += `<div class="lg-sub2">Live ${live.length}</div><div class="lg-mem">${live.map((s) => `<div class="lg-stream" data-url="${esc(s.url)}"><span class="lg-av">${esc(firstChar(s.name || '?'))}</span><span>${esc(s.name)}</span><small>${esc(s.game || '')}</small>${s.viewers ? `<small class="mono">${Number(s.viewers).toLocaleString('de-DE')}</small>` : ''}</div>`).join('')}</div>`;
  const inv = srv?.instant_invite && /^https:\/\/discord\.(com|gg)\//.test(srv.instant_invite) ? srv.instant_invite : '';
  html += inv ? `<button class="lg-link" data-inv="${esc(inv)}">Sprachkanal beitreten ${icon('chevR')}</button>` : `<button class="lg-link" data-open>Discord öffnen ${icon('chevR')}</button>`;
  c.innerHTML = html;
  const ib = c.querySelector('[data-inv]'); if (ib) ib.onclick = () => invoke('launch', { target: ib.dataset.inv, args: '' }).catch((e) => launchFailed('Die Einladung', e));
  const ob = c.querySelector('[data-open]'); if (ob) ob.onclick = () => invoke('launch', { target: 'discord://', args: '' }).catch(() => toast('Discord konnte nicht geöffnet werden', true));
  c.querySelectorAll('.lg-stream').forEach((s) => (s.onclick = () => invoke('launch', { target: s.dataset.url, args: '' }).catch((e) => launchFailed('Der Stream', e))));
}

// ---------------------------------------------------------------- Statusleiste und Kopfleiste
const mb = (b) => (b >= 1e6 ? (b / 1e6).toFixed(1).replace('.', ',') + ' MB/s' : Math.round(b / 1e3) + ' KB/s');
function drawStatus(bar) {
  const s = state.stats, t = state.temps, n = state.net;
  const parts = [];
  if (s) {
    parts.push(`CPU ${Math.round(s.cpu)} %${t?.cpu ? ` ${Math.round(t.cpu)} °C` : ''}`);
    parts.push(`RAM ${(s.ram_used / 1e9).toFixed(1).replace('.', ',')}/${(s.ram_total / 1e9).toFixed(1).replace('.', ',')} GB`);
    if (s.gpu != null) parts.push(`GPU ${Math.round(s.gpu)} %${t?.gpu ? ` ${Math.round(t.gpu)} °C` : ''}`);
  }
  if (n) parts.push(`↓ ${mb(n.down)} ↑ ${mb(n.up)}`);
  if (state.ping != null) parts.push(`Ping ${Math.round(state.ping)} ms`);
  if (s?.uptime) parts.push(`läuft seit ${Math.floor(s.uptime / 3600)} h ${Math.floor((s.uptime % 3600) / 60)} min`);
  const left = `<b>${esc(settings.name || '')}</b><span>${parts.join(' · ')}</span>`;
  if (!bar.querySelector('.lg-sl')) {
    bar.innerHTML = `<div class="lg-sl"></div><div class="lg-sr">
      <button data-q="mute" title="Ton an/aus">${icon('mute')}</button>
      <button data-q="focus" title="Fokus-Modus">${icon('focus')}</button>
      <button data-q="layout" title="Layout wechseln">${icon('layout')}</button>
      <button data-q="mini" title="Mini-Leiste">${icon('shrink')}</button>
      <button data-q="lock" title="PC sperren">${icon('lock')}</button>
      <button data-q="hide" class="lg-hide" title="Ausblenden">${prettyKey(settings.shortcut).split(' + ').map((k) => `<kbd>${esc(k)}</kbd>`).join('')} Ausblenden</button></div>`;
    bar.querySelectorAll('[data-q]').forEach((b) => (b.onclick = () => quick(b.dataset.q)));
  }
  bar.querySelector('.lg-sl').innerHTML = left;
}
async function quick(q) {
  if (q === 'mute') { await invoke('set_mute', { mute: !state.audio?.muted }).catch(() => {}); pollAudio(); }
  if (q === 'focus') setFocus(!state.focus);
  if (q === 'layout') openSettings('design');
  if (q === 'mini') window.__setMini?.(true);
  if (q === 'lock') invoke('launch', { target: 'rundll32.exe', args: 'user32.dll,LockWorkStation' }).catch(() => toast('Sperren nicht möglich', true));
  if (q === 'hide') { if (isApp) invoke('hide_window'); else toast('Nur im Programm verfügbar'); }
}
function drawTop(el) {
  el.innerHTML = `<div class="lg-prof">${settings.profiles.map((p) => `<button data-p="${esc(p.id)}" class="${p.id === settings.activeProfile ? 'on' : ''}">${esc(p.name)}</button>`).join('')}</div>
    <button class="icon-btn" data-set title="Einstellungen">${icon('settings')}</button>`;
  el.querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => { window.__switchProfile?.(b.dataset.p); drawTop(el); }));
  el.querySelector('[data-set]').onclick = () => openSettings('general');
}
export function refreshLoungeTop() { const el = $('#lgTop'); if (el) drawTop(el); }
