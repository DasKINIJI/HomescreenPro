// Layout "Lounge" (Version 1.6): Menue oben, grosse Uhr, Spiele als grosse Karten-Reihe
// (Pfeiltasten waehlen, Enter startet), vier Info-Karten und eine Statusleiste unten.
// Nutzt nur vorhandene Daten (Musik, Wetter, Termine, Rang, Discord, Streams).
import { icon } from './icons.js';
import { invoke, isApp } from './api.js';
import { settings, saveSettings, todos, saveTodos, logTodo, notes, playtime } from './store.js';
import { state, on, eventsOn, dayKey, pad, mediaControl, pollAudio } from './data.js';
import { weatherInfo, esc, isoWeek, WIDGET_IMPL } from './widgets.js';
import { tileArt } from './gameicons.js';
import { openSettings, toast } from './ui.js';
import { setFocus } from './focus.js';
import { prettyKey } from './settings.js';
import * as D14 from './data14.js';

const $ = (s) => document.querySelector(s);
let offs = [], timers = [], sel = 0, tab = 'games', tabCleanup = null;

const fmtDur = (s) => { const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return h ? `${h} h ${m} min` : `${m} min`; };
const sumDay = (k) => Object.values(playtime[k] || {}).reduce((a, b) => a + b, 0);
function weekPlay() { let s = 0; for (let i = 0; i < 7; i++) { const d = new Date(); d.setDate(d.getDate() - i); s += sumDay(dayKey(d)); } return s; }
const todayPlay = (id) => playtime[dayKey(new Date())]?.[id] || 0;

function countdown(now) {
  const y = now.getFullYear();
  const today = new Date(y, now.getMonth(), now.getDate());
  for (const [d, n] of [[new Date(y, 11, 24), 'Heiligabend'], [new Date(y, 11, 31), 'Silvester'], [new Date(y + 1, 0, 1), 'Neujahr']]) {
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

export function startLounge(launchGame) {
  stopLounge();
  const host = document.createElement('div');
  host.id = 'lounge';
  host.innerHTML = `
    <header class="lg-head"><div class="lg-time"></div><div class="lg-date"></div><div class="lg-next"></div></header>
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
  const sub = (t, ...fs) => offs.push(on(t, () => fs.forEach((f) => safe(f))));
  sub('media', draw.music); sub('audio', draw.music);
  sub('weather', draw.today, draw.head); sub('events', draw.today, draw.head); sub('newday', draw.today, draw.head);
  sub('valorant', draw.ranked, draw.stage); sub('league', draw.ranked, draw.stage); sub('lolnews', draw.ranked); sub('matches', draw.ranked);
  sub('discord', draw.discord); sub('streams', draw.discord, draw.tabs);
  sub('games', draw.stage); sub('gameicons', draw.stage); sub('running', draw.stage); sub('playtime', draw.tabs);
  sub('stats', draw.status); sub('net', draw.status);
  const win = (ev, f) => { window.addEventListener(ev, f); offs.push(() => window.removeEventListener(ev, f)); };
  win('games-changed', () => safe(draw.stage)); win('todos-changed', () => safe(draw.today)); win('events-changed', () => { safe(draw.today); safe(draw.head); });
  win('keydown', (e) => onKey(e, launchGame));
  timers.push(setInterval(() => { safe(draw.head); }, 1000));
  timers.push(setInterval(() => { if (state.media?.playing) safe(draw.music); }, 1000));
  pollAudio?.();
}

export function stopLounge() {
  offs.forEach((f) => f()); offs = [];
  timers.forEach(clearInterval); timers = [];
  tabCleanup?.(); tabCleanup = null;
  ['#lounge', '#lgStatus', '#lgTop'].forEach((s) => $(s)?.remove());
}

function safe(f) { try { f(); } catch (e) { D14.logError('Lounge', e); } }

// ---------------------------------------------------------------- Kopf
function drawHead(h) {
  const n = new Date();
  h.querySelector('.lg-time').textContent = `${pad(n.getHours())}:${pad(n.getMinutes())}`;
  const cd = countdown(n);
  const dateTxt = `<b>${n.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })} · KW ${isoWeek(n)}</b>${cd ? `<small>${cd}</small>` : ''}`;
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
    <button data-t="gallery" class="${tab === 'gallery' ? 'on' : ''}">Screenshots</button>
    <button data-t="streams" class="${tab === 'streams' ? 'on' : ''}">Streams${live ? ` <em>${live} live</em>` : ''}</button>
    <span class="lg-hint">${w ? `${fmtDur(w)} diese Woche` : ''}${tab === 'games' ? ' <kbd>←</kbd><kbd>→</kbd> wählen <kbd>↵</kbd> starten' : ''}</span>`;
  h.querySelectorAll('.lg-tabs [data-t]').forEach((b) => (b.onclick = () => { tab = b.dataset.t; drawTabs(h, onSwitch); onSwitch(); }));
}

// ---------------------------------------------------------------- Buehne: Spiele / Screenshots / Streams
function gameSub(g) {
  const parts = [];
  const t = todayPlay(g.id);
  if (t) parts.push(`${fmtDur(t)} heute`);
  if (state.running[g.id]) parts.push('läuft gerade');
  const txt = `${g.name} ${g.args || ''}`.toLowerCase();
  if (/league/.test(txt) && state.league) { const e = (state.league.entries || []).find((x) => x.queueType === 'RANKED_SOLO_5x5'); if (e) parts.push(`${D14.TIER_DE[e.tier] || e.tier} ${e.rank} · ${e.leaguePoints} LP`); }
  if (/valorant/.test(txt) && state.valorant?.rank) parts.push(`${state.valorant.rank.name}`);
  return parts.join(' · ') || 'Bereit';
}
function drawStage(h, launchGame) {
  const st = h.querySelector('.lg-stage');
  tabCleanup?.(); tabCleanup = null;
  if (tab !== 'games') {
    st.innerHTML = `<div class="lg-embed"><div class="card-head" hidden><span class="title"></span><div class="actions"></div></div><div class="card-body"></div></div>`;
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
      <span class="lg-art">${tileArt(g, i === sel)}</span>
      ${state.running[g.id] ? '<span class="lg-run">läuft</span>' : ''}
      <span class="lg-name">${esc(g.name)}</span>
      ${i === sel ? `<span class="lg-sub">${esc(gameSub(g))}</span><span class="lg-play" data-play>${icon('play')} Spielen</span>` : ''}
    </button>`).join('')}<button class="lg-game lg-add" data-add>${icon('plus')}<span class="lg-name">Spiel</span></button></div>`;
  st.querySelectorAll('[data-i]').forEach((b) => {
    b.onclick = (e) => {
      const i = +b.dataset.i;
      if (i === sel || e.target.closest('[data-play]')) return launchGame(settings.games[i]);
      sel = i; drawStage(h, launchGame);
      st.querySelector('.lg-game.sel')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    };
  });
  st.querySelector('[data-add]').onclick = () => openSettings('games');
}
function onKey(e, launchGame) {
  if ($('#page-home').hidden || !$('#settings').hidden || document.querySelector('.alarm-pop')) return;
  const a = document.activeElement;
  if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable)) return;
  if (e.ctrlKey || e.altKey || e.metaKey || tab !== 'games') return;
  const n = settings.games.length;
  if (!n) return;
  const h = $('#lounge');
  if (e.key === 'ArrowRight') { sel = (sel + 1) % n; e.preventDefault(); }
  else if (e.key === 'ArrowLeft') { sel = (sel - 1 + n) % n; e.preventDefault(); }
  else if (/^[1-9]$/.test(e.key) && +e.key <= n) sel = +e.key - 1;
  else if (e.key === 'Enter') { e.preventDefault(); return launchGame(settings.games[sel]); }
  else return;
  drawStage(h, launchGame);
  h.querySelector('.lg-game.sel')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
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
    ${a ? `<div class="lg-vol"><button data-mute title="Stumm">${icon(a.muted ? 'mute' : 'volume')}</button><span>${esc((a.devices || []).find((d) => d.default)?.name || 'Lautsprecher')}</span><input type="range" min="0" max="100" value="${vol}"><em>${vol} %</em></div>` : ''}`;
  c.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => mediaControl(b.dataset.a)));
  const r = c.querySelector('input[type=range]');
  if (r) {
    r.oninput = () => { c.querySelector('.lg-vol em').textContent = r.value + ' %'; };
    r.onchange = async () => { await invoke('set_volume', { level: +r.value / 100 }).catch(() => {}); pollAudio(); };
  }
  const mu = c.querySelector('[data-mute]');
  if (mu) mu.onclick = async () => { await invoke('set_mute', { mute: !a.muted }).catch(() => {}); pollAudio(); };
}

function drawToday(c) {
  const w = state.weather;
  const now = new Date();
  let html = `<div class="lg-ct"><b>Heute</b><small>${esc(settings.weather.city || '')}</small></div>`;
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
  const note = notes[0];
  if (note?.text) html += `<button class="lg-link" data-note>Notiz: ${esc(note.title || 'Notiz')} ${icon('chevR')}</button>`;
  c.innerHTML = html;
  c.querySelectorAll('[data-t]').forEach((x) => (x.onchange = () => {
    const t = todos.find((y) => y.id === x.dataset.t); if (!t) return;
    t.done = x.checked; t.doneAt = x.checked ? Date.now() : null; logTodo(x.checked); saveTodos();
    window.dispatchEvent(new Event('todos-changed'));
  }));
  const nb = c.querySelector('[data-note]');
  if (nb) nb.onclick = () => window.dispatchEvent(new CustomEvent('show-page', { detail: 'notes' }));
}

function drawRanked(c) {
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
  if (nu) nu.onclick = () => invoke('launch', { target: nu.dataset.url, args: '' });
}

function drawDiscord(c) {
  const dc = state.discord;
  const srv = dc.server && !dc.error ? dc.server : null;
  const mem = srv ? (srv.members || []) : [];
  let html = `<div class="lg-ct"><b>${esc(srv?.name || 'Discord')}</b><small>${srv ? `Discord · ${srv.presence_count ?? mem.length} online` : dc.running ? 'läuft' : 'geschlossen'}</small></div>`;
  if (srv) html += `<div class="lg-mem">${mem.slice(0, 4).map((m) => `<div><span class="lg-av">${m.avatar_url ? `<img src="${esc(m.avatar_url)}" alt="">` : esc((m.username || '?')[0])}<i class="${m.status === 'online' ? 'on' : m.status === 'idle' ? 'idle' : 'dnd'}"></i></span><span>${esc(m.username)}</span><small>${esc(m.game?.name || (m.status === 'idle' ? 'abwesend' : ''))}</small></div>`).join('') || '<div class="lg-empty">Niemand online</div>'}</div>`;
  else html += `<div class="lg-empty">${settings.discordServer ? esc(dc.error || 'Server wird geladen …') : 'Trag unter Einstellungen → Discord deine Server-ID ein, dann siehst du hier, wer online ist.'}</div>`;
  const live = state.streams.filter((s) => s.live).slice(0, 3);
  if (live.length) html += `<div class="lg-sub2">Live ${live.length}</div><div class="lg-mem">${live.map((s) => `<div class="lg-stream" data-url="${esc(s.url)}"><span class="lg-av">${esc((s.name || '?')[0])}</span><span>${esc(s.name)}</span><small>${esc(s.game || '')}</small>${s.viewers ? `<small class="mono">${Number(s.viewers).toLocaleString('de-DE')}</small>` : ''}</div>`).join('')}</div>`;
  html += `<button class="lg-link" data-open>Discord öffnen ${icon('chevR')}</button>`;
  c.innerHTML = html;
  c.querySelector('[data-open]').onclick = () => invoke('launch', { target: 'discord://', args: '' }).catch(() => toast('Discord konnte nicht geöffnet werden', true));
  c.querySelectorAll('.lg-stream').forEach((s) => (s.onclick = () => invoke('launch', { target: s.dataset.url, args: '' })));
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
