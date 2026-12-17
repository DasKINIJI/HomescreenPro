// Komplette Layouts (Version 1.5). 'classic' ist das bisherige Layout und bleibt Standard.
// Die anderen Layouts ordnen dieselben Bereiche per CSS (body[data-layout]) neu an und
// ergaenzen eigene Bereiche: Spiele-Dock (Kommandozentrale), Spiel-Banner (Gaming-Hub)
// und die Tages-Spalte (Tagesplaner).
import { icon } from './icons.js';
import { invoke, isApp } from './api.js';
import { settings, saveSettings, todos, saveTodos, logTodo, playtime, uid } from './store.js';
import { state, on, eventsOn, dayKey, pad, isLauncher } from './data.js';
import { weatherInfo, esc } from './widgets.js';
import { tileArt } from './gameicons.js';
import { toast, openSettings, launchFailed, syncInert } from './ui.js';
import * as D14 from './data14.js';
import { remindersOn } from './features.js';
import { startLounge, stopLounge } from './lounge.js';

export const SHELLS = {
  classic: { name: 'Klassisch', desc: 'Das bisherige Layout: Menü links, Widgets in der Mitte, „Heute“ rechts.' },
  command: { name: 'Kommandozentrale', desc: 'Menü oben, große Uhr in der Mitte, deine Spiele als Dock unten.' },
  hub: { name: 'Gaming-Hub', desc: 'Schmale Symbolleiste, großes Banner fürs Spiel, Spiele als große Kacheln.' },
  planner: { name: 'Tagesplaner', desc: 'Drei Spalten: links Uhr, Wetter und dein Tag, Mitte Widgets, rechts Musik und Discord.' },
  lounge: { name: 'Lounge', desc: 'Menü oben, große Uhr, Spiele als große Karten (Pfeiltasten + Enter), vier Info-Karten und Statusleiste unten.' },
};
// Im Hauptdesign HomescreenPro gilt immer der Lounge-Aufbau.
export const currentShell = () => (settings.design === 'pro' ? 'lounge' : SHELLS[settings.shell] ? settings.shell : 'classic');

// Kein Doppelstart: Enter gehalten, Doppelklick oder Klicks, waehrend die Windows-Rueckfrage offen ist.
// 0 = Start laeuft noch, sonst Zeitpunkt des letzten Starts (3 s Sperre).
const launching = new Map();
export async function launchGame(g) {
  if (!g) return;
  const key = g.target + '|' + (g.args || ''), t = launching.get(key);
  if (t === 0 || (t && Date.now() - t < 3000)) return;
  launching.set(key, 0);
  try {
    await invoke('launch', { target: g.target, args: g.args || '' });
    launching.set(key, Date.now());
    toast(`${g.name} wird gestartet …`);
    if (isApp) setTimeout(() => invoke('hide_window'), 800);
  } catch (e) {
    launching.delete(key);
    launchFailed(g.name, e, `${g.name} konnte nicht gestartet werden. Pfad in den Einstellungen prüfen.`);
  }
}

const $ = (s) => document.querySelector(s);
let offs = [];
let timers = [];
const sub = (topic, fn) => offs.push(on(topic, fn));
const winSub = (ev, fn) => { window.addEventListener(ev, fn); offs.push(() => window.removeEventListener(ev, fn)); };
const every = (ms, fn) => timers.push(setInterval(fn, ms));

export function applyShell() {
  const s = currentShell();
  offs.forEach((f) => f()); offs = [];
  timers.forEach(clearInterval); timers = [];
  ['#dock', '#hubBanner', '#planCol'].forEach((id) => $(id)?.remove());
  stopLounge();
  if (s === 'classic') delete document.body.dataset.layout; else document.body.dataset.layout = s;
  if (settings.design === 'pro') document.body.dataset.design = 'pro'; else delete document.body.dataset.design;
  document.body.classList.toggle('rail', s === 'hub' || s === 'planner');

  if (s === 'lounge') startLounge(launchGame);
  if (s === 'command') {
    const el = document.createElement('div');
    el.id = 'dock';
    document.body.appendChild(el);
    const draw = () => renderDock(el);
    draw();
    sub('games', draw); sub('gameicons', draw); sub('running', draw); winSub('games-changed', draw);
  }
  if (s === 'hub') {
    const el = document.createElement('section');
    el.id = 'hubBanner';
    $('#page-home').prepend(el);
    const draw = () => renderHub(el);
    draw();
    sub('games', draw); sub('gameicons', draw); sub('running', draw); sub('league', draw); sub('valorant', draw); sub('playtime', draw);
    winSub('games-changed', draw);
  }
  if (s === 'planner') {
    const el = document.createElement('aside');
    el.id = 'planCol';
    $('.sidebar').after(el);
    const draw = () => renderPlan(el);
    draw();
    ['events', 'weather', 'study', 'birthdays', 'newday'].forEach((t) => sub(t, draw));
    winSub('events-changed', draw); winSub('todos-changed', draw);
    every(1000, () => renderPlanTime(el));
    every(30000, draw);
  }
  syncInert(); // neues Dock/Statusleiste sperren, wenn das Layout in offenen Einstellungen oder im Assistenten wechselt
}

// ---------------------------------------------------------------- A: Spiele-Dock
function renderDock(el) {
  const list = settings.games.slice(0, 9);
  el.innerHTML = list.map((g) => `<button class="dk-game" data-g="${esc(g.id)}" style="--gc:${esc(g.color || '#444')}" title="${esc(g.name)} starten">
      ${tileArt(g)}${state.running[g.id] ? '<span class="run"></span>' : ''}<span class="gn">${esc(g.name)}</span></button>`).join('')
    + `<button class="dk-game dk-more" data-all title="Alle Spiele">${icon('grid')}<span class="gn">Alle</span></button>`;
  el.querySelectorAll('[data-g]').forEach((b) => (b.onclick = () => launchGame(settings.games.find((x) => x.id === b.dataset.g))));
  el.querySelector('[data-all]').onclick = () => window.dispatchEvent(new CustomEvent('show-page', { detail: 'games' }));
}

// ---------------------------------------------------------------- B: Gaming-Hub
function weekSeconds(id) {
  let s = 0;
  if (isLauncher(settings.games.find((g) => g.id === id))) return 0; // Launcher sammeln keine Spielzeit
  for (let i = 0; i < 7; i++) { const d = new Date(); d.setDate(d.getDate() - i); s += playtime[dayKey(d)]?.[id] || 0; }
  return s;
}
function featured() {
  const g = settings.games.find((x) => x.id === settings.hubGame);
  if (g) return g;
  let best = null, bs = -1;
  for (const x of settings.games) { const s = weekSeconds(x.id); if (s > bs) { bs = s; best = x; } }
  return best || settings.games[0];
}
const hours = (s) => (s >= 3600 ? `${Math.round(s / 360) / 10} Std` : `${Math.round(s / 60)} Min`);
function gameLine(g) {
  const parts = [];
  const txt = `${g.name} ${g.args || ''} ${g.process || ''}`.toLowerCase();
  if (state.running[g.id]) parts.push('<b class="good">läuft gerade</b>');
  if (/league/.test(txt) && state.league) {
    const e = (state.league.entries || []).find((x) => x.queueType === 'RANKED_SOLO_5x5') || (state.league.entries || [])[0];
    if (e) parts.push(`${D14.TIER_DE[e.tier] || e.tier} ${e.rank || ''} · ${e.leaguePoints} LP`);
  }
  if (/valorant/.test(txt) && state.valorant?.rank) parts.push(`${esc(state.valorant.rank.name)}${state.valorant.rank.rr != null ? ` · ${state.valorant.rank.rr} RR` : ''}`);
  const kind = /league/.test(txt) ? 'lol' : /valorant/.test(txt) ? 'val' : '';
  if (kind) { const m = D14.matchSummary(kind); if (m.games) parts.push(`${m.rate} % Siege in den letzten ${m.games} Runden`); }
  const w = weekSeconds(g.id);
  parts.push(w ? `diese Woche ${hours(w)} gespielt` : 'diese Woche noch nicht gespielt');
  return parts.join(' · ');
}
function renderHub(el) {
  const g = featured();
  if (!g) { el.innerHTML = `<div class="hub-empty">${icon('gamepad')} Noch keine Spiele. <button class="btn small" data-add>Spiel hinzufügen</button></div>`; el.querySelector('[data-add]').onclick = () => openSettings('games'); return; }
  const n = new Date();
  const bg = g.image ? `url("${esc(g.image)}")` : 'none';
  el.innerHTML = `<div class="hub-hero" style="--gc:${esc(g.color || '#7c6cff')};--img:${bg}">
      <div class="hub-txt">
        <div class="hub-hi">${pad(n.getHours())}:${pad(n.getMinutes())} · ${esc(greet(n))}${settings.name ? ', ' + esc(settings.name) : ''}</div>
        <h2>${esc(g.name)}</h2>
        <p>${gameLine(g)}</p>
        <div class="hub-btns"><button class="btn primary big" data-play>${icon('play')} Spielen</button>
          ${/league|valorant/i.test(g.name + g.args) ? `<button class="btn" data-mh>${icon('trophy')} Match-Verlauf</button>` : ''}
          <button class="btn" data-all>${icon('grid')} Alle Spiele</button></div>
      </div>
      <div class="hub-logo">${g.image ? '' : tileArt(g, true)}</div>
    </div>
    <div class="hub-row">${settings.games.map((x) => `<button class="hub-tile game ${x.id === g.id ? 'sel' : ''}" data-g="${esc(x.id)}" style="--gc:${esc(x.color || '#444')}" title="Klick: auswählen · Doppelklick: starten">
      ${tileArt(x)}${state.running[x.id] ? '<span class="run">läuft</span>' : ''}<span class="gn">${esc(x.name)}</span></button>`).join('')}
      <button class="hub-tile game add" data-add>${icon('plus')} Spiel</button></div>`;
  el.querySelector('[data-play]').onclick = () => launchGame(g);
  el.querySelector('[data-all]').onclick = () => window.dispatchEvent(new CustomEvent('show-page', { detail: 'games' }));
  const mh = el.querySelector('[data-mh]');
  if (mh) mh.onclick = () => { const c = document.querySelector('.card[data-id="matches"]'); if (c) c.scrollIntoView({ behavior: 'smooth' }); else toast('Schalte das Widget „Match-Verlauf“ über „Layout“ ein.'); };
  el.querySelector('[data-add]').onclick = () => openSettings('games');
  el.querySelectorAll('[data-g]').forEach((b) => {
    b.onclick = () => { settings.hubGame = b.dataset.g; saveSettings('hubGame'); renderHub(el); };
    b.ondblclick = () => launchGame(settings.games.find((x) => x.id === b.dataset.g));
  });
}
const greet = (n) => { const h = n.getHours(); return h < 5 ? 'Gute Nacht' : h < 11 ? 'Guten Morgen' : h < 18 ? 'Hallo' : 'Guten Abend'; };

// ---------------------------------------------------------------- C: Tagesplaner
function renderPlanTime(el) {
  const t = el.querySelector('.pl-time');
  if (!t) return;
  const n = new Date();
  t.innerHTML = `${pad(n.getHours())}:${pad(n.getMinutes())}${settings.showSeconds ? `<small>${pad(n.getSeconds())}</small>` : ''}`;
}
function renderPlan(el) {
  const n = new Date();
  const tm = new Date(n); tm.setDate(n.getDate() + 1);
  const hm = `${pad(n.getHours())}:${pad(n.getMinutes())}`;
  const items = [];
  for (const e of eventsOn(n)) if (!e.time || e.time >= hm || e.birthday) items.push({ c: e.birthday ? '#ec4899' : 'var(--accent)', t: e.time || '', x: e.title });
  for (const r of remindersOn(n)) if (r.time >= hm) items.push({ c: '#eab308', t: r.time, x: r.text });
  items.sort((a, b) => (a.t || '00').localeCompare(b.t || '00'));
  const study = D14.openStudy().filter((t) => t.due <= dayKey(tm)).slice(0, 4);
  const tomorrow = [...eventsOn(tm)].slice(0, 3);
  const w = state.weather;
  const wi = w ? weatherInfo(w.current.weather_code, w.current.is_day) : null;
  const open = todos.filter((t) => !t.done).slice(0, 6);
  el.innerHTML = `
    <div class="pl-time"></div>
    <div class="pl-date"><b>${n.toLocaleDateString('de-DE', { weekday: 'long' })}</b><span>${n.toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })}</span></div>
    ${wi ? `<div class="pl-weather">${icon(wi.i)}<div><b>${Math.round(w.current.temperature_2m)} °C</b><small>${wi.t} · ${esc(settings.weather.city)}</small></div><small class="pl-mm">${Math.round(w.daily.temperature_2m_max[0])}° / ${Math.round(w.daily.temperature_2m_min[0])}°</small></div>` : ''}
    <div class="pl-h">Heute</div>
    ${items.length || study.length ? `${items.map((i) => `<div class="pl-item" style="--c:${i.c}">${i.t ? `<span>${i.t}</span>` : ''}${esc(i.x)}</div>`).join('')}
      ${study.map((t) => { const s = D14.subjectOf(t); return `<div class="pl-item" style="--c:${esc(s?.color || '#38bdf8')}">${esc(s?.name || '')} ${esc(D14.KINDS[t.kind] || '')}${t.title ? ': ' + esc(t.title) : ''} <em>${t.overdue ? 'überfällig' : t.due === dayKey(n) ? 'heute' : 'morgen'}</em></div>`; }).join('')}`
      : '<div class="pl-empty">Heute steht nichts mehr an.</div>'}
    ${tomorrow.length ? `<div class="pl-h">Morgen</div>${tomorrow.map((e) => `<div class="pl-item dim" style="--c:var(--line-2)">${e.time ? `<span>${e.time}</span>` : ''}${esc(e.title)}</div>`).join('')}` : ''}
    <div class="pl-h">To-do <button class="icon-btn" data-addtodo title="Aufgabe hinzufügen">${icon('plus')}</button></div>
    <form class="pl-add" hidden><input class="input" maxlength="80" placeholder="Neue Aufgabe …"></form>
    ${open.length ? open.map((t) => `<label class="pl-todo"><input type="checkbox" data-t="${esc(t.id)}"><span>${esc(t.text)}</span></label>`).join('') : '<div class="pl-empty">Alles erledigt. 👍</div>'}`;
  renderPlanTime(el);
  el.querySelectorAll('[data-t]').forEach((c) => (c.onchange = () => {
    const t = todos.find((x) => x.id === c.dataset.t);
    if (!t) return;
    t.done = true; t.doneAt = Date.now(); logTodo(true); saveTodos();
    window.dispatchEvent(new Event('todos-changed'));
  }));
  const f = el.querySelector('.pl-add');
  el.querySelector('[data-addtodo]').onclick = () => { f.hidden = !f.hidden; if (!f.hidden) f.querySelector('input').focus(); };
  f.onsubmit = (e) => {
    e.preventDefault();
    const v = f.querySelector('input').value.trim();
    if (!v) return;
    todos.unshift({ id: uid(), text: v, done: false, created: Date.now() });
    saveTodos(); window.dispatchEvent(new Event('todos-changed'));
  };
}
