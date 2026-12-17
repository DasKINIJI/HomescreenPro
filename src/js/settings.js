// Einstellungsfenster
import { icon } from './icons.js';
import { invoke, isApp, listen } from './api.js';
import { settings, saveSettings, WIDGETS, SIZES, uid, exportAll, importAll, resetSettings, PROFILE_ICONS, exportDesign, parseDesign, applyDesign, THEMES } from './store.js';
import * as SP from './spotify.js';
import { VAL_REGIONS, parseTrackerUrl, riotIdFromClient, loadValorant, syncSteam, trackerUrl } from './data2.js';
import { EFFECTS } from './effects.js';
import { searchCity, loadWeather, loadIcs, refreshDiscord, loadLeague, loadStreams, RIOT_REGIONS, parseProfileUrl } from './data.js';
import { saveBgFile, applyBackground } from './background.js';
import { toast, setSettingsOpener, syncInert } from './ui.js';
import { esc } from './widgets.js';
import * as JV from './jarvis.js';
import * as FX from './features.js';
import { newCode, validCode, friendsChanged } from './friends.js';
import { emit, state } from './data.js';
import * as D14 from './data14.js';
import { SHELLS } from './layouts.js';
import { resetLogos } from './gameicons.js';
import { feed as friendFeed, loadFeed } from './friends.js';

export const ACCENTS = [
  ['Lila', '#7c6cff'], ['Violett', '#a855f7'], ['Blau', '#3b82f6'], ['Eisblau', '#38bdf8'], ['Türkis', '#14b8a6'],
  ['Grün', '#22c55e'], ['Gelb', '#eab308'], ['Orange', '#f97316'], ['Rot', '#ef4444'], ['Pink', '#ec4899'],
];
export const BACKGROUNDS = {
  black:    { name: 'Schwarz', v: ['#08080a', '#0b0b0e', '#0e0e12', '#131318', '#1e1e25', '#2a2a33'] },
  midnight: { name: 'Mitternachtsblau', v: ['#060912', '#090d18', '#0c1220', '#111829', '#1a2236', '#253049'] },
  graphite: { name: 'Graphit', v: ['#111113', '#151518', '#1a1a1e', '#202025', '#2a2a30', '#37373f'] },
  gradient: { name: 'Farbverlauf', v: ['#08080a', '#0b0b0e', '#0e0e12', '#131318', '#1e1e25', '#2a2a33'], gradient: true },
};

const PRESETS = [
  { name: 'League of Legends', icon: '⚔️', color: '#c8aa6e', target: 'C:\\Riot Games\\Riot Client\\RiotClientServices.exe', args: '--launch-product=league_of_legends --launch-patchline=live', process: 'LeagueClient.exe' },
  { name: 'Valorant', icon: '🎯', color: '#ff4655', target: 'C:\\Riot Games\\Riot Client\\RiotClientServices.exe', args: '--launch-product=valorant --launch-patchline=live', process: 'VALORANT.exe' },
  { name: 'Fortnite', icon: '🏝️', color: '#7c3aed', target: 'com.epicgames.launcher://apps/fn%3A4fe75bbc5a674f4f9b356b5c90567da5%3AFortnite?action=launch&silent=true', args: '', process: 'FortniteClient-Win64-Shipping.exe' },
  { name: 'Minecraft', icon: '⛏️', color: '#4d7c0f', target: 'minecraft://', args: '', process: 'Minecraft.exe' },
  { name: 'Counter-Strike 2', icon: '🔫', color: '#de9b35', target: 'steam://rungameid/730', args: '', process: 'cs2.exe' },
  { name: 'Rocket League', icon: '🚗', color: '#0ea5e9', target: 'com.epicgames.launcher://apps/9773aa1aa54f4f7b80e44bef04986cea%3A530145df28a24424923f5828cc9031a1%3ASugar?action=launch&silent=true', args: '', process: 'RocketLeague.exe' },
  { name: 'Steam', icon: '🎮', color: '#1b6fa8', target: 'steam://open/games', args: '', process: 'steam.exe' },
  { name: 'Epic Games', icon: '🛒', color: '#52525b', target: 'com.epicgames.launcher://store', args: '', process: 'EpicGamesLauncher.exe' },
  { name: 'Discord', icon: '💬', color: '#5865f2', target: 'discord://', args: '', process: 'Discord.exe' },
  { name: 'Spotify', icon: '🎵', color: '#1db954', target: 'spotify:', args: '', process: 'Spotify.exe' },
];

// Kategorien sind in Gruppen sortiert, damit man schneller findet, was man sucht
const TABS = {
  general: { name: 'Allgemein', icon: 'settings', group: 'Grundlagen' },
  widgets: { name: 'Widgets', icon: 'grid', group: 'Grundlagen' },
  profiles: { name: 'Profile', icon: 'layout', group: 'Grundlagen' },
  perf: { name: 'Leistung & Energie', icon: 'zap', group: 'Grundlagen' },
  design: { name: 'Farben & Design', icon: 'palette', group: 'Aussehen' },
  effects: { name: 'Jahreszeiten-Effekte', icon: 'snow', group: 'Aussehen' },
  weather: { name: 'Wetter', icon: 'cloud', group: 'Verbindungen' },
  calendar: { name: 'Kalender', icon: 'calendar', group: 'Verbindungen' },
  discord: { name: 'Discord & Spotify', icon: 'chat', group: 'Verbindungen' },
  streams: { name: 'Live-Streams', icon: 'tv', group: 'Verbindungen' },
  friends: { name: 'Freunde', icon: 'users', group: 'Verbindungen' },
  games: { name: 'Spiele', icon: 'gamepad', group: 'Spiele' },
  league: { name: 'League of Legends', icon: 'trophy', group: 'Spiele' },
  valorant: { name: 'Valorant', icon: 'target', group: 'Spiele' },
  gaming: { name: 'Game-Modus & Mini-Leiste', icon: 'gamepad', group: 'Spiele' },
  gallery: { name: 'Screenshots', icon: 'image', group: 'Spiele' },
  jarvis: { name: 'Jarvis & Mikrofon', icon: 'mic', group: 'Jarvis & Alltag' },
  routines: { name: 'Routinen', icon: 'sparkles', group: 'Jarvis & Alltag' },
  soundpad: { name: 'Sound-Pad & Discord', icon: 'volume', group: 'Jarvis & Alltag' },
  study: { name: 'Lernplaner', icon: 'todo', group: 'Jarvis & Alltag' },
  focus: { name: 'Fokus-Modus', icon: 'focus', group: 'Jarvis & Alltag' },
  status: { name: 'Status & Fehler', icon: 'activity', group: 'System' },
  updates: { name: 'Updates', icon: 'refresh', group: 'System' },
  backup: { name: 'Sichern & Teilen', icon: 'share', group: 'System' },
};

let modal, content, current = 'general';
let applyAll = () => {};

export function initSettings(apply) {
  applyAll = apply;
  modal = document.getElementById('settings');
  modal.innerHTML = `<div class="modal-box">
    <nav class="modal-nav"><h2>Einstellungen</h2>
      <label class="set-search">${icon('search')}<input id="setSearch" placeholder="Einstellung suchen …" autocomplete="off"></label>
      <div class="set-tabs">${navHtml()}</div>
      <div class="ver">Homescreen</div></nav>
    <div class="modal-content"></div></div>`;
  content = modal.querySelector('.modal-content');
  modal.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => show(b.dataset.tab)));
  const q = modal.querySelector('#setSearch');
  q.oninput = () => filterNav(q.value);
  q.onkeydown = (e) => {
    if (e.key === 'Enter') { const b = modal.querySelector('.set-tabs [data-tab]:not([hidden])'); if (b) show(b.dataset.tab); }
    if (e.key === 'Escape' && q.value) { e.stopPropagation(); q.value = ''; filterNav(''); }
  };
  modal.addEventListener('mousedown', (e) => { if (e.target === modal) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.hidden && !recording) close(); });
  // Profil im Hintergrund gewechselt (Uhrzeit, Jarvis, Game-Modus): Widget-Liste neu zeichnen, sonst aendert sie das falsche Profil
  window.addEventListener('profile-switched', () => { if (!modal.hidden && current === 'widgets') show('widgets'); });
  setSettingsOpener(open);
}

function navHtml() {
  let last = '';
  return Object.entries(TABS).map(([k, t]) => {
    const h = t.group !== last ? `<div class="nav-group" data-group="${t.group}">${t.group}</div>` : '';
    last = t.group;
    return `${h}<button data-tab="${k}" data-g="${t.group}">${icon(t.icon)} ${t.name}</button>`;
  }).join('');
}

// Suche: findet Kategorien ueber ihren Namen und ueber die Texte darin
let searchIndex = null;
const norm = (x) => String(x).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
function buildIndex() {
  searchIndex = {};
  const tmp = document.createElement('div');
  for (const k of Object.keys(TABS)) {
    try { tmp.innerHTML = tabHtml(k); } catch { tmp.innerHTML = ''; }
    tmp.querySelectorAll('button.icon-btn, select, script').forEach((n) => n.remove());
    searchIndex[k] = norm(TABS[k].name + ' ' + TABS[k].group + ' ' + tmp.textContent.replace(/\s+/g, ' '));
  }
}
function filterNav(q) {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (words.length && !searchIndex) buildIndex();
  const nav = modal.querySelector('.set-tabs');
  nav.querySelectorAll('[data-tab]').forEach((b) => { b.hidden = !!words.length && !words.every((w) => searchIndex[b.dataset.tab].includes(w)); });
  nav.querySelectorAll('[data-group]').forEach((g) => { g.hidden = !nav.querySelector(`[data-g="${g.dataset.group}"]:not([hidden])`); });
  let none = nav.querySelector('.nav-none');
  if (!nav.querySelector('[data-tab]:not([hidden])')) { if (!none) { none = document.createElement('div'); none.className = 'nav-none'; none.textContent = 'Nichts gefunden'; nav.appendChild(none); } }
  else none?.remove();
}

let returnFocus = null, returnKey = null;
export function open(tab = current) {
  // Frisch geoeffnet: oben anfangen und merken, wohin der Fokus beim Schliessen zurueck soll
  const fresh = modal.hidden;
  if (fresh) { returnFocus = document.activeElement; returnKey = selKey(returnFocus); }
  modal.hidden = false;
  syncInert(); // App dahinter sperren: Tab bleibt in den Einstellungen
  if (fresh) content.scrollTop = 0;
  searchIndex = null;
  const q = modal.querySelector('#setSearch'); if (q.value) { q.value = ''; filterNav(''); }
  show(TABS[tab] ? tab : 'general');
  modal.querySelector('[data-tab].active')?.focus({ preventScroll: true });
}
export function close() {
  stopRec?.();
  modal.hidden = true;
  syncInert();
  // Der Knopf kann inzwischen neu gezeichnet worden sein (z. B. Profil-Leiste): dann seinen Nachfolger nehmen
  const back = returnFocus?.isConnected ? returnFocus : returnKey && document.querySelector(returnKey);
  back?.focus({ preventScroll: true });
  returnFocus = returnKey = null;
}

function changed(key) { saveSettings(key); applyAll(key); }

const sw = (key, checked) => `<label class="switch"><input type="checkbox" data-key="${key}" ${checked ? 'checked' : ''}><span></span></label>`;
const row = (title, sub, control) => `<div class="row"><div class="txt"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</div>${control}</div>`;

const bkLastText = () => (settings.backup.last ? 'Letzte Sicherung: ' + new Date(settings.backup.last).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : 'Noch keine Sicherung.');

let recording = false;
// Laufender Sprachpaket-Download; ausserhalb des Tabs, damit er nach Tab-Wechsel oder neu Oeffnen sichtbar bleibt
let speechDl = null;
let stopRec = null; // beendet eine laufende Tastenkuerzel-Aufnahme (beim Schliessen oder Tab-Wechsel)

// Element fuer Fokus wiederfinden (nach dem Neuzeichnen): per id oder allen data-Attributen
function selKey(el) {
  if (!el || el === document.body || !el.attributes) return null;
  if (el.id) return '#' + CSS.escape(el.id);
  const attrs = [...el.attributes].filter((a) => a.name.startsWith('data-'));
  return attrs.length ? attrs.map((a) => `[${a.name}="${CSS.escape(a.value)}"]`).join('') : null;
}

function show(tab) {
  stopRec?.();
  // Gleiche Seite neu gezeichnet (Schalter, Loeschen …): Scroll-Position und Fokus behalten
  const sameTab = tab === current;
  const keepTop = sameTab ? content.scrollTop : 0;
  const refocus = sameTab && content.contains(document.activeElement) ? selKey(document.activeElement) : null;
  current = tab;
  modal.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  try {
    content.innerHTML = tabHtml(tab);
    bind(tab);
    if (refocus) content.querySelector(refocus)?.focus({ preventScroll: true });
  } catch (e) {
    D14.logError('Einstellungen: ' + (TABS[tab]?.name || tab), e);
    content.innerHTML = `<button class="icon-btn modal-close" data-close>${icon('x')}</button><h3>${TABS[tab]?.name || ''}</h3><p class="lead">Diese Seite konnte nicht geladen werden: ${esc(e.message || e)}</p>`;
    content.querySelector('[data-close]').onclick = close;
  }
  content.scrollTop = keepTop;
}

/** Baut den Inhalt einer Kategorie (ohne Ereignisse) */
function tabHtml(tab) {
  const head = (t, lead) => `<button class="icon-btn modal-close" data-close>${icon('x')}</button><h3>${t}</h3><p class="lead">${lead}</p>`;
  let html = '';
  switch (tab) {
    case 'general':
      html = head('Allgemein', 'Name, Start mit Windows und Tastenkürzel.')
        + row('Dein Name', 'Für die Begrüßung oben. Jeder, der den Homescreen nutzt, trägt hier seinen eigenen Namen ein. Geht auch per Klick auf den Namen unten links.', `<input class="input" data-text="name" value="${esc(settings.name)}">`)
        + row('Titel in der Seitenleiste', '', `<input class="input" data-text="brand" value="${esc(settings.brand)}">`)
        + row('Mit Windows starten', 'Öffnet den Homescreen automatisch nach dem Hochfahren.', `<label class="switch"><input type="checkbox" id="autostart"><span></span></label>`)
        + row('Tastenkürzel zum Ein-/Ausblenden', 'Klicke auf das Feld und drücke die gewünschte Tastenkombination (z. B. Strg + Alt + H).',
          `<button class="btn kbd-rec" id="kbd">${esc(prettyKey(settings.shortcut))}</button>`)
        + row('Vollbild', 'Deckt auch die Taskleiste ab. Aus = normales, maximiertes Fenster.', sw('fullscreen', settings.fullscreen))
        + row('Sekunden in der großen Uhr', '', sw('showSeconds', settings.showSeconds))
        + row('Rechte Leiste „Heute“', 'Zeigt Termine, Wetter und Discord am rechten Rand.', sw('rightbar', settings.rightbar))
        + row('Ping-Ziel', 'Server, zu dem das Netzwerk-Widget den Ping misst. Standard: 1.1.1.1', `<input class="input" data-text="pingHost" value="${esc(settings.pingHost)}">`)
        + row('Ersteinrichtung', 'Den kurzen Einrichtungs-Assistenten vom ersten Start nochmal durchgehen.', `<button class="btn" id="setupAgain">${icon('sparkles')} Starten</button>`)
        + row('Programm beenden', 'Schließt den Homescreen komplett (das Fenster-X versteckt ihn nur).', `<button class="btn danger" id="quit">${icon('power')} Beenden</button>`);
      break;
    case 'widgets':
      html = head('Widgets', `An- und ausschalten, Größe wählen und Reihenfolge ändern. Das gilt für das Profil <b>${esc(settings.profiles.find((p) => p.id === settings.activeProfile)?.name || '')}</b>. Tipp: Auf der Übersicht oben auf „Layout“ klicken und Karten mit der Maus verschieben.`)
        + `<div class="w-list">${settings.layout.map((w, i) => `
          <div class="w-item ${w.on ? '' : 'off'}">
            <span class="nm">${icon(WIDGETS[w.id]?.icon || 'grid')} ${WIDGETS[w.id]?.name || w.id}</span>
            <select data-size="${i}">${Object.entries(SIZES).map(([k, v]) => `<option value="${k}" ${w.size === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
            <button class="icon-btn" data-up="${i}" title="Nach oben">${icon('chevU')}</button>
            <button class="icon-btn" data-down="${i}" title="Nach unten">${icon('chevD')}</button>
            <label class="switch"><input type="checkbox" data-on="${i}" ${w.on ? 'checked' : ''}><span></span></label>
          </div>`).join('')}</div>`;
      break;
    case 'profiles':
      html = head('Profile', 'Jedes Profil hat eigene Widgets, z. B. „Gaming“ mit Spielen und League, „Arbeit“ mit Kalender und To-dos. Oben über den Widgets wechselst du per Klick.')
        + row('Automatisch nach Uhrzeit wechseln', 'Jedes Profil startet zu seiner Uhrzeit (z. B. Arbeit ab 08:00, Gaming ab 17:00). Per Klick kannst du trotzdem jederzeit wechseln.', sw('profileAuto', settings.profileAuto))
        + `<div class="section-label">Deine Profile</div>
          ${settings.profiles.map((p, i) => `<div class="add-row prof-row" style="margin-bottom:6px">
            <select data-pi="${i}" data-pf="icon" title="Symbol">${PROFILE_ICONS.map((ic) => `<option value="${ic}" ${p.icon === ic ? 'selected' : ''}>${{ gamepad: '🎮', todo: '✅', moonz: '🌙', music: '🎵', trophy: '🏆', note: '📝', sun: '☀️', star: '⭐', flame: '🔥', zap: '⚡' }[ic]}</option>`).join('')}</select>
            <input class="grow" data-pi="${i}" data-pf="name" value="${esc(p.name)}" maxlength="20">
            <span style="color:var(--muted);font-size:12px">ab</span><input type="time" data-pi="${i}" data-pf="from" value="${esc(p.from || '')}" title="Startzeit (leer = nie automatisch)">
            <button class="btn small" data-pcopy="${i}" title="Widgets dieses Profils als Vorlage für ein neues nehmen">${icon('copy')}</button>
            <button class="icon-btn" data-pdel="${i}" title="Löschen" ${settings.profiles.length < 2 ? 'disabled' : ''}>${icon('trash')}</button></div>`).join('')}
          <div class="add-row"><input class="grow" id="profNew" placeholder="Neues Profil, z. B. Lernen" maxlength="20"><button class="btn small primary" id="profAdd">${icon('plus')} Hinzufügen</button></div>
          <div class="help">Welche Widgets ein Profil zeigt, stellst du ein, indem du das Profil oben auswählst und dann auf „Layout“ klickst (oder hier unter „Widgets“).</div>`;
      break;
    case 'valorant':
      html = head('Valorant', 'Rang, RR und letzte Spiele. Du kannst deinen eigenen und beliebige andere Accounts (z. B. von Freunden) verknüpfen.')
        + `<div class="section-label">Accounts</div>
          ${settings.valorant.accounts.map((a, i) => `<div class="add-row" style="margin-bottom:6px">
            <input class="grow" data-vi="${i}" data-vf="riotId" value="${esc(a.riotId)}">
            <select data-vi="${i}" data-vf="region">${Object.entries(VAL_REGIONS).map(([k, v]) => `<option value="${k}" ${a.region === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
            <button class="btn small ${i === settings.valorant.active ? 'primary' : ''}" data-vact="${i}">${i === settings.valorant.active ? 'Angezeigt' : 'Anzeigen'}</button>
            <button class="icon-btn" data-vtr="${i}" title="Auf tracker.gg öffnen">${icon('external')}</button>
            <button class="icon-btn" data-vdel="${i}">${icon('trash')}</button></div>`).join('') || '<div class="empty" style="padding:6px 0">Noch kein Account verknüpft.</div>'}
          <div class="add-row" style="margin-top:8px"><input class="grow" id="valNew" placeholder="Riot-ID (Name#TAG) oder tracker.gg-Link"><select id="valReg">${Object.entries(VAL_REGIONS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select><button class="btn small primary" id="valAdd">${icon('plus')} Hinzufügen</button></div>
          <div class="add-row" style="margin-top:6px"><button class="btn small" id="valClient">${icon('download')} Meinen Account aus dem Riot-Client übernehmen</button></div>`
        + row('HenrikDev-API-Schlüssel', 'Kostenlos, einmalig nötig. Beginnt mit HDEV-', `<input class="input" id="valKey" value="${esc(settings.valorant.apiKey)}" placeholder="HDEV-…" type="password">`)
        + `<div class="help"><b>Warum nicht direkt tracker.gg?</b> tracker.gg sperrt Programme mit einer Bot-Sperre und hat keine offene Schnittstelle. Deshalb öffnet der Knopf „tracker.gg“ dein Profil dort im Browser, und die Daten im Widget kommen von der HenrikDev-API. Das ist eine bekannte, kostenlose Valorant-Schnittstelle, die Riots offizielle Daten weitergibt.</div>
          <div class="help"><b>So bekommst du den kostenlosen Schlüssel (2 Minuten):</b><br>
            1. Öffne <code>api.henrikdev.xyz/dashboard</code> und melde dich mit Discord an.<br>
            2. Links auf <b>„API Keys“</b> → <b>„Generate New Key“</b>, Typ <b>„Basic“</b> wählen, kurz beschreiben (z. B. „Homescreen“) und absenden.<br>
            3. Den Schlüssel (beginnt mit <code>HDEV-</code>) kopieren und oben einfügen.<br>
            Der Basic-Schlüssel ist kostenlos und läuft nicht ab. Das ist sicher: Es werden nur öffentliche Spieldaten gelesen, Valorant und Vanguard werden nicht berührt.</div>`;
      break;
    case 'jarvis': {
      const j = settings.jarvis;
      const err = JV.wakeError();
      html = head('Jarvis & Mikrofon', 'Dein Sprachassistent: Sag „' + esc(j.wake || 'Jarvis') + '“ und gib einen Befehl, zum Beispiel „Wie wird das Wetter?“, „Timer 10 Minuten“, „Nächstes Lied“, „Lauter“ oder „Öffne Discord“.')
        + `<div class="section-label">KI-Sprachpaket (empfohlen)</div>
          <div class="sp-pack" id="spPack"><div class="muted">Wird geprüft …</div></div>`
        + `<div class="add-row" style="margin-top:6px"><button class="btn small" id="spDiag">${icon('copy')} Fehlerbericht kopieren</button><span class="muted">Falls etwas nicht klappt: kopieren und im Chat einfügen.</span></div><pre class="sp-diag" id="spDiagOut" hidden></pre>`
        + `<div class="section-label">Stimme</div>
          <div class="help" style="margin-top:0">Natürliche Stimmen laufen direkt auf deinem PC. Einmal laden, dann <b>Auswählen</b>. Mit ▶ hörst du vorher rein (nach dem Laden).</div>
          <div class="sp-voices" id="spVoices"></div>`
        + `<div class="section-label">Mikrofon</div>`
        + row('Mikrofon', 'Welches Mikrofon Windows (und damit auch Discord, Spiele …) als Standard benutzt.', `<select class="input" id="micDev"><option>Wird geladen …</option></select>`)
        + row('Eingangslautstärke', 'Wenn der Balken beim normalen Sprechen kaum ausschlägt, höher stellen.', `<input type="range" id="micVol" min="0" max="100" step="1" style="width:200px"> <span id="micVolTxt" class="muted"></span>`)
        + `<div class="row"><div class="txt"><b>Pegel</b><small>Sprich etwas, der Balken sollte sich bewegen.</small></div><div class="mic-meter"><i id="micBar"></i></div></div>`
        + row('Spracherkennung testen', 'Sag einen Satz. Danach steht hier, was verstanden wurde.', `<button class="btn" id="micTest">${icon('mic')} Test starten</button>`)
        + `<div class="help" id="micTestOut" hidden></div>`
        + `<div class="add-row" style="margin-top:6px"><button class="btn small" data-ms="ms-settings:sound">${icon('external')} Windows-Sound</button><button class="btn small" data-ms="ms-settings:privacy-microphone">${icon('external')} Mikrofon-Datenschutz</button><button class="btn small" data-ms="ms-settings:privacy-speech">${icon('external')} Online-Spracherkennung</button></div>`
        + `<div class="section-label">Assistent</div>`
        + row('Sprachassistent an', 'Das Mikrofon wartet auf das Aktivierungswort. Ausschalten geht auch mit einem Klick auf „' + esc(j.wake || 'Jarvis') + '“ unten links in der Seitenleiste.', `<label class="switch"><input type="checkbox" id="jvOn" ${j.enabled ? 'checked' : ''}><span></span></label>`)
        + (err && j.enabled ? `<div class="help warn"><b>Problem:</b> ${esc(err)}<br>Meist hilft: Windows-Einstellungen → Datenschutz → Spracherkennung → „Online-Spracherkennung“ an, und unter Mikrofon „Desktop-Apps den Zugriff erlauben“.</div>` : '')
        + row('Aktivierungswort', 'Ein gut unterscheidbares Wort mit 2–3 Silben klappt am besten.', `<input class="input" id="jvWake" value="${esc(j.wake)}" maxlength="20">`)
        + row('Empfindlichkeit', 'Nur für die Windows-Erkennung (ohne KI-Sprachpaket). Höher = reagiert leichter, aber auch öfter aus Versehen.', `<input type="range" id="jvSens" min="0" max="1" step="0.05" value="${j.sens}" style="width:200px">`)
        + row('Anrede', 'Wie Jarvis dich anspricht, z. B. „Sir“, „Chef“ oder leer lassen.', `<input class="input" id="jvTitle" value="${esc(j.title)}" maxlength="20">`)
        + row('Aktive Stimme', 'Automatisch = Thorsten, wenn geladen, sonst die Windows-Stimme.', `<select class="input" id="jvVoice"></select>`)
        + row('Sprechtempo', '', `<input type="range" id="jvRate" min="0.6" max="1.6" step="0.05" value="${j.rate}" style="width:200px">`)
        + row('Stimmhöhe', '', `<input type="range" id="jvPitch" min="0.5" max="1.5" step="0.05" value="${j.pitch}" style="width:200px">`)
        + row('Signalton', 'Kurzer Ton, wenn Jarvis zuhört.', `<label class="switch"><input type="checkbox" id="jvChime" ${j.chime ? 'checked' : ''}><span></span></label>`)
        + row('Ausprobieren', 'Oder Strg + Umschalt + J drücken bzw. Rechtsklick auf „' + esc(j.wake || 'Jarvis') + '“: Dann hört er ohne Aktivierungswort zu.', `<button class="btn" id="jvSay">${icon('play')} Stimme testen</button> <button class="btn primary" id="jvTalk">${icon('mic')} Jetzt sprechen</button>`)
        + `<div class="section-label">Morgen-Briefing, Gedächtnis & Erinnerungen</div>`
        + row('Morgen-Briefing', 'Beim ersten Mal am Tag (zwischen 5 und 13 Uhr), wenn du am PC sitzt: Jarvis sagt Wetter, Termine, Erinnerungen und Aufgaben an. Jederzeit auch mit „Jarvis, Briefing“.', `<label class="switch"><input type="checkbox" id="jvBrief" ${settings.briefing.enabled ? 'checked' : ''}><span></span></label> <button class="btn small" id="jvBriefTry">${icon('play')} Jetzt</button>`)
        + `<div class="help">Sag z. B. <b>„Merk dir, dass ich dienstags mit Max spiele“</b> oder <b>„Erinnere mich jeden Dienstag um 19 Uhr ans Zocken mit Max“</b>. Mit KI-Gehirn klappt das auch in freien Sätzen.</div>`
        + `<b style="font-size:13px">Das hat Jarvis sich gemerkt</b><div class="mem-list" id="jvMem"></div>`
        + `<div class="add-row" style="margin-top:6px"><input class="grow" id="jvMemNew" placeholder="z. B. Mein Lieblingsspiel ist Valorant"><button class="btn small primary" id="jvMemAdd">${icon('plus')} Merken</button></div>`
        + `<b style="font-size:13px;display:block;margin-top:14px">Erinnerungen</b><div class="mem-list" id="jvRem"></div>`
        + `<div class="add-row" style="margin-top:6px"><input class="grow" id="jvRemText" placeholder="Woran?"><select class="input" id="jvRemDay" style="width:150px"><option value="once">Einmalig (nächstes Mal)</option><option value="daily">Täglich</option>${FX.WEEKDAYS.map((d, i) => `<option value="${i}">Jeden ${d[0].toUpperCase() + d.slice(1)}</option>`).join('')}</select><input type="time" class="input" id="jvRemTime" value="18:00" style="width:110px"><button class="btn small primary" id="jvRemAdd">${icon('plus')}</button></div>`
        + `<div class="section-label">KI-Gehirn (versteht freie Sätze)</div>`
        + `<div class="help">Ohne KI versteht Jarvis nur feste Befehle („Öffne Elden Ring“). Mit KI-Gehirn kannst du ganz normal reden („Mach mal was Ruhiges von Linkin Park an und stell einen Timer auf 10 Minuten“), und er beantwortet auch Fragen. Die KI läuft im Internet beim Anbieter, dein PC wird dadurch nicht langsamer. <b>Groq und Gemini sind kostenlos</b> (mit Tageslimit). Ist das Limit erreicht oder kein Internet da, nimmt Jarvis automatisch die festen Befehle.</div>`
        + row('Gehirn', 'Automatisch = der erste Anbieter, für den unten ein Schlüssel eingetragen ist.', `<select class="input" id="jvBrain">
            <option value="">Automatisch</option>
            <option value="local">Nur feste Befehle (ohne Internet)</option>
            <option value="groq">Groq (kostenlos, empfohlen)</option>
            <option value="gemini">Google Gemini (kostenlos)</option>
            <option value="claude">Claude (kostet Guthaben)</option></select>`)
        + row('Groq-Schlüssel', 'Kostenlos, ohne Kreditkarte. Etwa 300 Befehle am Tag, sehr schnell. Beginnt mit gsk_', `<input class="input" id="jvKey_groq" type="password" value="${esc(j.groqKey)}" placeholder="gsk_…"> <button class="btn small" data-test="groq">Prüfen</button>`)
        + `<div class="help"><b>So bekommst du den kostenlosen Groq-Schlüssel (2 Minuten):</b><br>
            1. Öffne <code>console.groq.com</code> und melde dich an (z. B. mit deinem Google-Konto).<br>
            2. Links auf <b>„API Keys“</b> → <b>„Create API Key“</b>, irgendeinen Namen eingeben (z. B. Jarvis).<br>
            3. Den Schlüssel (beginnt mit <code>gsk_</code>) kopieren, oben einfügen und auf <b>„Prüfen“</b> klicken. Fertig.<br>
            Laut Groq werden deine Anfragen nicht zum Trainieren von KI benutzt.</div>`
        + row('Gemini-Schlüssel', 'Kostenlos, ohne Kreditkarte. Beginnt meist mit AIza', `<input class="input" id="jvKey_gemini" type="password" value="${esc(j.geminiKey)}" placeholder="AIza…"> <button class="btn small" data-test="gemini">Prüfen</button>`)
        + `<div class="help"><b>Gemini-Schlüssel:</b> <code>aistudio.google.com</code> öffnen, mit Google anmelden, links <b>„Get API key“</b> → <b>„Create API key“</b>, kopieren und oben einfügen.<br>
            Hinweis: Bei der kostenlosen Stufe darf Google die Anfragen zur Verbesserung seiner Dienste nutzen. Sag Jarvis darum nichts Privates.</div>`
        + row('Claude-Schlüssel', 'Am klügsten, kostet aber Guthaben (meist unter einem Cent pro Frage).', `<input class="input" id="jvKey_claude" type="password" value="${esc(j.apiKey)}" placeholder="sk-ant-…"> <button class="btn small" data-test="claude">Prüfen</button>`)
        + `<div class="help"><b>Claude-Schlüssel:</b> <code>console.anthropic.com</code> → Konto anlegen → unter „Billing“ Guthaben aufladen → „API Keys“ → „Create Key“. Alle Schlüssel bleiben nur auf diesem PC gespeichert.</div>
`
        + row('Privat-Modus für die KI', 'An = Jarvis schickt dem KI-Anbieter nur deinen Satz und die Liste deiner Spiele. Dein Name, Gemerktes, Erinnerungen, Schulfächer, Wetter-Ort und das laufende Lied bleiben auf dem PC. Jarvis kennt dich dann aber weniger gut.', `<label class="switch"><input type="checkbox" id="jvPrivate" ${j.aiPrivate ? 'checked' : ''}><span></span></label>`)
        + `<div class="help"><b>Was geht an die KI?</b> Nur wenn du Jarvis etwas fragst, das er nicht selbst kann, und ein KI-Gehirn eingerichtet ist. Dann bekommt der Anbieter: deinen Satz als Text, die letzten Sätze des Gesprächs und die Namen deiner Spiele und Programme${j.aiPrivate ? '.' : ', außerdem deinen Namen, was Jarvis sich gemerkt hat, deine Erinnerungen, Routinen-Namen, Schulfächer, deinen Wetter-Ort und das laufende Lied. Mit dem Privat-Modus oben lässt sich das abschalten.'}</div>
          <div class="help"><b>Datenschutz:</b> Das Aktivierungswort und deine Befehle werden direkt auf deinem PC erkannt, es wird nichts aufgenommen oder gespeichert. Ohne KI-Gehirn bleibt alles auf dem PC. Mit KI-Gehirn geht nur der erkannte Satz als Text an den gewählten Anbieter, nie eine Aufnahme deiner Stimme. Solange der Punkt bei „${esc(j.wake || 'Jarvis')}“ unten links leuchtet, hört das Mikrofon auf das Aktivierungswort.</div>`;
      break;
    }
    case 'focus':
      html = head('Fokus-Modus', 'Während einer Pomodoro-Fokusrunde (Widget „Timer & Wecker“) wirst du nicht gestört.')
        + row('Fokus-Modus mit Pomodoro', 'Startet automatisch mit jeder Fokus-Runde und endet in der Pause.', `<label class="switch"><input type="checkbox" data-fk="withPomodoro" ${settings.focus.withPomodoro ? 'checked' : ''}><span></span></label>`)
        + row('Windows „Nicht stören“ einschalten', 'Blendet alle Benachrichtigungen aus, auch die von Discord. Braucht Windows 11.', `<label class="switch"><input type="checkbox" data-fk="dnd" ${settings.focus.dnd ? 'checked' : ''}><span></span></label>`)
        + row('Discord-Töne stummschalten', 'Schaltet Discord im Windows-Lautstärkemixer stumm. Achtung: Dann hörst du auch keinen Sprachchat.', `<label class="switch"><input type="checkbox" data-fk="muteDiscord" ${settings.focus.muteDiscord ? 'checked' : ''}><span></span></label>`)
        + row('Discord-Leiste rechts ausblenden', 'Zeigt stattdessen „Fokus-Modus aktiv“.', `<label class="switch"><input type="checkbox" data-fk="hidePanel" ${settings.focus.hidePanel ? 'checked' : ''}><span></span></label>`)
        + `<div class="help">Discord selbst wird dabei nicht verändert. Der Homescreen schaltet nur Windows-Funktionen um (Nicht stören und den Lautstärkemixer). Nach der Fokus-Runde ist alles wieder wie vorher.</div>`;
      break;
    case 'gaming': {
      const gm = settings.gamemode;
      const gsw = (k, title, sub) => row(title, sub, `<label class="switch"><input type="checkbox" data-gm="${k}" ${gm[k] ? 'checked' : ''}><span></span></label>`);
      html = head('Game-Modus & Mini-Leiste', 'Sobald ein Spiel aus deinen Spiele-Kacheln läuft, stellt sich der Homescreen automatisch aufs Zocken ein. Danach ist alles wieder wie vorher.')
        + gsw('enabled', 'Game-Modus automatisch', 'Erkennt laufende Spiele wie bei der Spielzeit (sicher für Vanguard, es wird nur die Prozessliste gelesen).')
        + gsw('calm', 'Effekte und Animationen aus', 'Schnee, Blüten und Animationen pausieren, damit das Spiel die volle Leistung bekommt.')
        + gsw('pausePolls', 'Hintergrund-Abfragen pausieren', 'Netzwerk, Ping und Live-Streams werden während des Spiels nicht abgefragt.')
        + gsw('mini', 'Zur Mini-Leiste wechseln', 'Der Homescreen wird zur schmalen Leiste mit Uhr, Musik und CPU.')
        + gsw('startDiscord', 'Discord starten', 'Falls Discord noch nicht läuft.')
        + gsw('startSpotify', 'Spotify starten', 'Falls Spotify noch nicht läuft.')
        + row('Profil wechseln', 'Zum Beispiel auf „Gaming“. Nach dem Spiel kommt das vorherige Profil zurück.', `<select class="input" id="gmProfile"><option value="">Nicht wechseln</option>${settings.profiles.map((p) => `<option value="${esc(p.name)}" ${gm.profile === p.name ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>`)
        + `<div class="help">Wird ein Spiel nicht erkannt? In den Einstellungen unter <b>Spiele</b> beim Spiel den Prozessnamen eintragen (z. B. <code>VALORANT.exe</code>).</div>`
        + `<div class="section-label">Mini-Leiste</div>`
        + row('Position', 'Wo die schmale Leiste erscheint.', `<select class="input" id="miniEdge"><option value="top" ${settings.mini.edge === 'top' ? 'selected' : ''}>Oben</option><option value="bottom" ${settings.mini.edge === 'bottom' ? 'selected' : ''}>Unten (über der Taskleiste)</option></select>`)
        + row('Jetzt ausprobieren', 'Zurück geht es mit dem Pfeil-Knopf rechts in der Leiste oder per Sprache: „Mini-Modus aus“.', `<button class="btn" id="miniTry">${icon('shrink')} Mini-Leiste zeigen</button>`)
        + `<div class="help">Die Leiste bleibt über anderen Fenstern. Über Spielen im exklusiven Vollbild kann Windows sie nicht anzeigen, im „Randlosen Fenster“-Modus des Spiels schon.</div>`;
      break;
    }
    case 'soundpad': {
      const sp = settings.soundpad, dk = settings.discordKeys;
      html = head('Sound-Pad & Discord', 'Sounds und Memes per Klick oder Sprache abspielen und Discord per Sprache steuern.')
        + `<div class="section-label">Sounds</div>`
        + `<div class="mem-list">${sp.sounds.map((x, i) => `<div class="mem-item"><input class="input" style="width:52px;text-align:center" data-se="${i}" value="${esc(x.emoji || '🔊')}" maxlength="16"><input class="input grow" data-sn="${i}" value="${esc(x.name)}"><button class="icon-btn" data-sp="${i}" title="Abspielen">${icon('play')}</button><button class="icon-btn" data-sd="${i}" title="Löschen">${icon('trash')}</button></div>`).join('') || '<div class="help" style="margin:0">Noch keine Sounds.</div>'}</div>
          <div class="add-row" style="margin-top:8px"><label class="btn primary">${icon('plus')} Sound-Dateien hinzufügen<input type="file" id="spAdd" accept=".mp3,.wav,.ogg,.flac,audio/*" multiple hidden></label><span class="muted" style="font-size:12px">MP3, WAV, OGG oder FLAC, bis 15 MB</span></div>`
        + row('Ausgabegerät', 'Wohin die Sounds gespielt werden. Für Discord: „CABLE Input“ (siehe Anleitung unten).', `<select class="input" id="spDev"><option value="">Standard-Lautsprecher</option></select>`)
        + row('Selbst mithören', 'Spielt den Sound zusätzlich auf deinen normalen Lautsprechern/Kopfhörern.', `<label class="switch"><input type="checkbox" id="spMon" ${sp.monitor ? 'checked' : ''}><span></span></label>`)
        + row('Lautstärke', '', `<input type="range" id="spVol" min="0.1" max="1.5" step="0.05" value="${sp.volume}" style="width:200px">`)
        + `<div class="help"><b>Sounds im Discord-Sprachchat (einmalig einrichten):</b><br>
            1. Das kostenlose Programm <b>VB-CABLE</b> von <code>vb-audio.com/Cable</code> installieren und den PC neu starten.<br>
            2. Oben als Ausgabegerät <b>„CABLE Input“</b> wählen, „Selbst mithören“ anlassen.<br>
            3. Windows-Einstellungen → System → Sound → dein Mikrofon → Eigenschaften → <b>„Mithören“</b> (bzw. Systemsteuerung → Aufnahme → Mikrofon → Abhören → „Dieses Gerät als Wiedergabequelle verwenden“) → Wiedergabe über <b>CABLE Input</b>.<br>
            4. In Discord → Einstellungen → Sprache & Video → Eingabegerät <b>„CABLE Output“</b>.<br>
            Jetzt hören deine Freunde deine Stimme und die Sounds. Tipp: Discord hat auch ein eigenes Soundboard.</div>`
        + `<div class="section-label">Discord per Sprache</div>`
        + `<div class="help" style="margin-top:0">Jarvis versteht „Discord stumm“, „Discord Ton aus“ und „Verlass den Sprachkanal“. Dafür drückt er Tastenkürzel, die du <b>einmal in Discord einträgst</b>:<br>
            Discord → Einstellungen (Zahnrad) → <b>Tastenbelegung</b> → „Tastenbelegung hinzufügen“ → Aktion wählen → ins Feld klicken und die Tasten drücken. <b>Danach hier unten genauso</b>: ins Feld klicken und dieselben Tasten drücken (Entf löscht).</div>`
        + row('Stummschalten (an/aus)', 'Discord-Aktion: „Stummschalten umschalten“', `<input class="input" data-dk="mute" value="${esc(dk.mute)}" placeholder="Hier klicken und Tasten drücken" readonly>`)
        + row('Ton aus (an/aus)', 'Discord-Aktion: „Ein-/Ausgabe deaktivieren umschalten“', `<input class="input" data-dk="deafen" value="${esc(dk.deafen)}" placeholder="Hier klicken und Tasten drücken" readonly>`)
        + row('Sprachkanal verlassen', 'Discord-Aktion: „Sprachkanal verlassen“', `<input class="input" data-dk="leave" value="${esc(dk.leave)}" placeholder="Hier klicken und Tasten drücken" readonly>`)
        + row('Testen', 'Discord muss laufen.', `<button class="btn small" data-dkt="mute">Stumm</button> <button class="btn small" data-dkt="deafen">Ton</button>`)
        + `<div class="help">Die Kürzel sind absichtlich ungewöhnlich (Strg + Umschalt + Alt + F9 …), damit sie in Spielen nichts auslösen. Discord erlaubt keine andere Fernsteuerung ohne eigene Entwickler-App.</div>`;
      break;
    }
    case 'friends': {
      const f = settings.friends;
      html = head('Freunde', 'Sieh im Widget „Freunde“, wer aus deiner Gruppe gerade online ist und was gespielt wird. Freiwillig und standardmäßig aus.')
        + row('Freundes-Feed an', 'Teilt deinen Namen und dein aktuelles Spiel mit deiner Gruppe.', `<label class="switch"><input type="checkbox" id="frOn" ${f.enabled ? 'checked' : ''}><span></span></label>`)
        + row('Gruppen-Code', 'Alle in der Gruppe tragen denselben Code ein. Wer den Code hat, sieht eure Spiele: Nur an Freunde geben.', `<input class="input" id="frCode" value="${esc(f.code)}" placeholder="HSF-XXXX-XXXX-XXXX-XXXX" style="width:250px;font-family:var(--mono)">`)
        + row('', '', `<div style="display:flex;gap:6px"><button class="btn small" id="frNew">${icon('sparkles')} Neuen Code erstellen</button><button class="btn small" id="frCopy">${icon('copy')} Code kopieren</button></div>`)
        + row('Benachrichtigen', 'Kurze Meldung, wenn ein Freund ein Spiel startet.', `<label class="switch"><input type="checkbox" id="frNotify" ${f.notify ? 'checked' : ''}><span></span></label>`)
        + `<div class="help"><b>So geht's:</b> Einer erstellt einen neuen Code und schickt ihn per Discord an die anderen. Alle fügen ihn hier ein und schalten den Feed an. Angezeigt wird der Name aus „Allgemein“ (${esc(settings.name || 'noch keiner')}).<br><br>
            <b>Datenschutz:</b> Geteilt werden nur dein Name und das Spiel, das gerade läuft. Beides wird mit dem Gruppen-Code verschlüsselt und über den kostenlosen Dienst <code>ntfy.sh</code> ausgetauscht. Der Dienst sieht nur unlesbaren Text und löscht ihn nach etwa 12 Stunden. Ohne Code kann niemand mitlesen.</div>`;
      break;
    }
    case 'gallery':
      html = head('Screenshots', 'Das Widget zeigt deine neuesten Screenshots und Clips.')
        + `<div class="help" style="margin-top:0"><b>Wird automatisch durchsucht:</b><br>
            Bilder\\Screenshots (Win + Druck) · Videos\\Captures (Xbox Game Bar, Win + Alt + Druck) · Videos (z. B. NVIDIA-Aufnahmen) · Steam-Screenshots (F12)</div>
          <div class="section-label">Eigene Ordner</div>
          ${settings.gallery.dirs.map((d, i) => `<div class="add-row" style="margin-bottom:6px"><input class="grow" data-gd="${i}" value="${esc(d)}"><button class="icon-btn" data-gddel="${i}">${icon('trash')}</button></div>`).join('')}
          <div class="add-row"><input class="grow" id="gdNew" placeholder="z. B. D:\\Aufnahmen\\Medal"><button class="btn small primary" id="gdAdd">${icon('plus')} Hinzufügen</button></div>
          <div class="help">Tipp: Ordner im Explorer öffnen, oben in die Adresszeile klicken, Pfad kopieren und hier einfügen.</div>`;
      break;
    case 'design':
      html = head('Farben & Design', 'Design, Akzentfarbe, Hintergrund und Größe.')
        + `<div class="section-label">Hauptdesign</div>
          <div class="choice-grid theme-grid">
            <button class="choice ${settings.design !== 'pro' ? 'on' : ''}" data-design-pick="home">${shellPrev(settings.shell)}<b>Homescreen <small class="muted">(Standard)</small></b><small>Das bisherige Design mit allen Layouts und Stilen zum Auswählen.</small></button>
            <button class="choice ${settings.design === 'pro' ? 'on' : ''}" data-design-pick="pro"><div class="sh-prev sh-pro"><i class="sp-top"></i><i class="sp-scene"></i><i class="sp-lrow"><i></i><i></i><i></i><i></i><i></i></i><i class="sp-panel"></i><i class="sp-status"></i></div><b>HomescreenPro</b><small>Ruhiges Grau, große Spielkarten und ein Kopfbereich, der sich zu Advent, Silvester, Halloween und deinem Geburtstag verwandelt.</small></button>
          </div>`
        + (settings.design === 'pro' ? proOptions() : '')
        + `<div class="${settings.design === 'pro' ? 'pro-hidden' : ''}"><div class="section-label">Aufbau (Layout)</div>
          <div class="choice-grid theme-grid">${Object.entries(SHELLS).map(([k, t]) => `
            <button class="choice ${settings.shell === k ? 'on' : ''}" data-shell-pick="${k}">${shellPrev(k)}<b>${t.name}${k === 'classic' ? ' <small class="muted">(Standard)</small>' : ''}</b><small>${t.desc}</small></button>`).join('')}</div>
          <div class="section-label">Stil</div>
          <div class="choice-grid theme-grid">${Object.entries(THEMES).map(([k, t]) => `
            <button class="choice ${settings.theme === k ? 'on' : ''}" data-theme-pick="${k}"><div class="th-prev th-${k}"><i></i><i></i><i></i></div><b>${t.name}${k === 'classic' ? ' <small class="muted">(Standard)</small>' : ''}</b><small>${t.desc}</small></button>`).join('')}</div>
          <div class="section-label">Akzentfarbe</div>
          <div class="swatches">${ACCENTS.map(([n, c]) => `<button class="swatch ${settings.accent.toLowerCase() === c ? 'on' : ''}" title="${n}" data-accent="${c}" style="background:${c}"></button>`).join('')}
            <label style="display:flex;align-items:center;gap:8px;margin-left:10px;color:var(--muted);font-size:12.5px">Eigene: <input type="color" id="accentPick" value="${esc(settings.accent)}"></label></div>
          <div class="section-label">Hintergrund</div>
          <div class="choice-grid">${Object.entries(BACKGROUNDS).map(([k, b]) => `
            <button class="choice ${settings.background === k ? 'on' : ''}" data-bg="${k}">
              <div class="bg-prev" style="background:${b.gradient ? `radial-gradient(circle at 80% 0%, ${esc(settings.accent)}55, transparent 70%), ${b.v[0]}` : `linear-gradient(90deg, ${b.v[1]} 25%, ${b.v[0]} 25%, ${b.v[0]} 40%, ${b.v[2]} 40%)`}"></div>
              <b>${b.name}</b></button>`).join('')}</div></div>
          <div class="section-label">Darstellung</div>`
        + row('Farbe aus dem Albumcover', 'Die Akzentfarbe folgt dem Cover des laufenden Songs. Läuft nichts oder hat das Cover keine klare Farbe, gilt die normale Akzentfarbe.', sw('accentFromCover', settings.accentFromCover))
        + row('Glas-Effekt', 'Karten leicht durchsichtig mit Unschärfe.', sw('glass', settings.glass))
        + `<div class="section-label">Eigenes Hintergrundbild oder -video</div>`
        + row('Hintergrund', 'Ein Bild (JPG/PNG/GIF) oder Video (MP4/WebM) von deinem PC. Videos laufen ohne Ton.',
          `<div style="display:flex;gap:6px"><label class="btn small">${icon('image')} Datei wählen<input type="file" id="bgFile" accept="image/*,video/*" hidden></label>${settings.bg.mode !== 'none' ? `<button class="btn small danger" id="bgOff">Entfernen</button>` : ''}</div>`)
        + row('Oder Bild-Link', 'Adresse eines Bildes aus dem Internet (https://…).', `<input class="input" id="bgUrl" value="${esc(settings.bg.mode === 'url' ? settings.bg.url : '')}" placeholder="https://…">`)
        + row('Abdunkeln', 'Damit die Widgets gut lesbar bleiben. Tipp: Glas-Effekt einschalten.', `<input type="range" min="0" max="90" step="5" id="bgDim" value="${settings.bg.dim}">`)
        + row('Größe der Oberfläche', 'Schrift und Abstände größer oder kleiner.', `<input type="range" min="0.85" max="1.25" step="0.05" data-range="scale" value="${settings.scale}">`);
      break;
    case 'effects':
      html = head('Jahreszeiten-Effekte', '„Automatisch“ wechselt selbst: Schnee im Winter, Blüten im Frühling, Sonnenlicht im Sommer, Laub im Herbst.')
        + `<div class="choice-grid">${Object.entries(EFFECTS).map(([k, e]) => `
          <button class="choice ${settings.effect === k ? 'on' : ''}" data-effect="${k}">${icon(e.icon)}<b>${e.name}</b><small>${e.desc}</small></button>`).join('')}</div>
          <div class="section-label">Feineinstellung</div>`
        + row('Menge', 'Wie viele Flocken/Blätter gleichzeitig fallen.', `<input type="range" min="10" max="150" step="5" data-range="effectAmount" value="${settings.effectAmount}">`)
        + row('Schneehauben auf den Karten', 'Weißer Schneerand oben an jeder Karte (nur bei Schnee).', sw('snowCaps', settings.snowCaps));
      break;
    case 'weather':
      html = head('Wetter', 'Daten von Open-Meteo (kostenlos, ohne Anmeldung).')
        + row('Aktueller Ort', `${esc(settings.weather.city)}${settings.weather.region ? ', ' + esc(settings.weather.region) : ''}`, '')
        + `<div class="add-row" style="margin-top:12px"><input class="grow" id="citySearch" placeholder="Anderen Ort suchen, z. B. Stuttgart"><button class="btn small primary" id="cityGo">${icon('search')} Suchen</button></div>
           <div class="geo-results" id="geoResults"></div>`;
      break;
    case 'games':
      html = head('Spiele', 'Kacheln zum Starten deiner Spiele. Du kannst auch eine Verknüpfung vom Desktop direkt auf das Homescreen-Fenster ziehen.')
        + `<div class="game-edit" style="color:var(--dim);font-size:11.5px"><span>Symbol</span><span>Name</span><span>Pfad oder Link</span><span>Startoptionen</span><span>Prozess</span><span>Farbe</span><span></span></div>
          ${settings.games.map((g, i) => `<div class="game-edit">
            <input class="input emoji" data-g="${i}" data-f="icon" value="${esc(g.icon || '')}" maxlength="16">
            <input class="input" data-g="${i}" data-f="name" value="${esc(g.name)}">
            <input class="input" data-g="${i}" data-f="target" value="${esc(g.target)}">
            <input class="input" data-g="${i}" data-f="args" value="${esc(g.args || '')}" placeholder="optional">
            <input class="input" data-g="${i}" data-f="process" value="${esc(g.process || '')}" placeholder="z. B. game.exe" title="Name der .exe im Task-Manager (mehrere mit Komma), für Spielzeit und Game-Modus">
            <input type="color" data-g="${i}" data-f="color" value="${esc(g.color || '#555555')}">
            <button class="icon-btn" data-gdel="${i}" title="Entfernen">${icon('trash')}</button></div>`).join('')}
          <div class="add-row" style="margin-top:12px">
            <select id="preset"><option value="">Vorlage wählen …</option>${PRESETS.map((p, i) => `<option value="${i}">${p.name}</option>`).join('')}</select>
            <button class="btn small" id="addPreset">${icon('plus')} Vorlage hinzufügen</button>
            <button class="btn small" id="addEmpty">${icon('plus')} Leeres Spiel</button>
          </div>
          <div class="section-label">Logos</div>`
        + row('Spiel-Logos', 'Die Kacheln zeigen automatisch das Logo aus dem installierten Spiel (z. B. League, Valorant, Discord). Steam-Spiele zeigen ihr Titelbild. Hast du ein Spiel neu installiert oder verschoben, hier neu laden.', `<button class="btn" id="logoReset">${icon('refresh')} Logos neu laden</button>`)
        + `<div class="section-label">Steam-Bibliothek</div>`
        + row('Steam-Spiele automatisch hinzufügen', 'Alle installierten Steam-Spiele erscheinen als Kacheln (mit Bild) und ihre Spielzeit wird gezählt.', `<label class="switch"><input type="checkbox" id="steamAuto" ${settings.steam.auto ? 'checked' : ''}><span></span></label>`)
        + row('Jetzt einlesen', '', `<button class="btn" id="steamNow">${icon('refresh')} Steam-Bibliothek einlesen</button>`)
        + row('Steam-Ordner (optional)', 'Nur nötig, wenn Steam nicht gefunden wird.', `<input class="input" id="steamDir" value="${esc(settings.steam.dir)}" placeholder="z. B. D:\\Steam">`)
        + `${settings.steam.hidden.length ? row('Ausgeblendete Steam-Spiele', `${settings.steam.hidden.length} Spiel(e) werden nicht automatisch hinzugefügt.`, `<button class="btn small" id="steamUnhide">Wieder anzeigen</button>`) : ''}
          <div class="help"><b>So findest du den Pfad eines Spiels:</b><br>
            1. Rechtsklick auf die Verknüpfung des Spiels (Desktop oder Startmenü → „Dateispeicherort öffnen“) → <b>Eigenschaften</b>.<br>
            2. Alles im Feld <b>Ziel</b> kopieren. Der Teil in Anführungszeichen ist der Pfad, alles dahinter sind die Startoptionen.<br>
            <b>Steam-Spiele:</b> <code>steam://rungameid/NUMMER</code> (die Nummer steht in der Steam-Shop-Adresse).<br>
            <b>League of Legends:</b> Falls Riot woanders installiert ist, z. B. <code>D:\\Riot Games\\Riot Client\\RiotClientServices.exe</code>.</div>`;
      break;
    case 'calendar':
      html = head('Kalender', 'Eigene Termine trägst du direkt im Kalender-Widget ein. Zusätzlich kannst du Online-Kalender (z. B. Google) einblenden.')
        + `<div class="section-label">Online-Kalender (ICS-Adresse)</div>
          ${settings.icsUrls.map((u, i) => `<div class="add-row" style="margin-bottom:6px"><input class="grow" data-ics="${i}" value="${esc(u)}"><button class="icon-btn" data-icsdel="${i}">${icon('trash')}</button></div>`).join('')}
          <div class="add-row"><input class="grow" id="icsNew" placeholder="https://calendar.google.com/calendar/ical/…/basic.ics"><button class="btn small primary" id="icsAdd">${icon('plus')} Hinzufügen</button></div>
          <div class="help"><b>Google Kalender verbinden:</b><br>
            1. <code>calendar.google.com</code> öffnen → Zahnrad → <b>Einstellungen</b>.<br>
            2. Links deinen Kalender anklicken → nach unten zu <b>„Privatadresse im iCal-Format“</b>.<br>
            3. Adresse kopieren und oben einfügen. Die Termine werden alle 30 Minuten aktualisiert.<br>
            Geht genauso mit Outlook (<b>Kalender veröffentlichen → ICS-Link</b>) und iCloud.</div>`;
      break;
    case 'discord':
      html = head('Discord & Spotify', 'Beides funktioniert ohne Passwort-Eingabe im Homescreen.')
        + `<div class="section-label">Discord</div>`
        + row('Server-ID', 'Zeigt, wer auf deinem Server online ist.', `<input class="input" data-text="discordServer" value="${esc(settings.discordServer)}" placeholder="z. B. 123456789012345678">`)
        + `<div class="help"><b>So richtest du es ein (einmalig, ca. 1 Minute):</b><br>
            1. In Discord: <b>Servereinstellungen → Widget</b> → „Server-Widget aktivieren“ einschalten.<br>
            2. Auf derselben Seite steht die <b>Server-ID</b> → kopieren und oben einfügen.<br>
            Hinweis: Discord erlaubt fremden Programmen keinen Zugriff auf deine private Freundesliste. Der Server-Weg ist der offizielle und sichere.</div>
          <div class="section-label">Spotify: aktueller Song</div>
          <div class="help">Für die Anzeige des aktuellen Songs musst du <b>nichts einrichten</b>. Der Homescreen liest den aktuellen Song über die Windows-Mediensteuerung aus (dieselbe, die beim Drücken der Lautstärketasten erscheint). Starte einfach Musik in der Spotify-App. Play/Pause/Weiter funktionieren auch, und andere Player (z. B. YouTube im Browser) werden ebenfalls erkannt.</div>
          <div class="section-label">Spotify-Suche & Playlists</div>`
        + row('Status', SP.connected() ? 'Verbunden. Suche und Playlists erscheinen im Widget „Spotify-Suche & Playlists“.' : 'Nicht verbunden. Die Suche öffnet dann die Spotify-App.',
          SP.connected() ? `<button class="btn danger" id="spOff">Trennen</button>` : `<button class="btn primary" id="spOn">${icon('music')} Spotify verbinden</button>`)
        + row('Client-ID', 'Aus deiner Spotify-App auf developer.spotify.com (siehe Anleitung unten).', `<input class="input" id="spId" value="${esc(settings.spotify.clientId)}" placeholder="32 Zeichen, z. B. 1a2b3c…">`)
        + `<div class="help"><b>Einmalig einrichten (ca. 3 Minuten):</b><br>
            1. Öffne <code>developer.spotify.com/dashboard</code> und melde dich mit deinem Spotify-Konto an.<br>
            2. <b>„Create app“</b> klicken. Name z. B. „Homescreen“, Beschreibung egal.<br>
            3. Bei <b>Redirect URIs</b> genau das eintragen: <code>${SP.REDIRECT}</code> und auf <b>Add</b> klicken. Am besten auch noch <code>${SP.REDIRECTS[1]}</code> und <code>${SP.REDIRECTS[2]}</code> (Ersatz, falls ein anderes Programm den ersten Anschluss belegt).<br>
            4. Bei „Which API/SDKs are you planning to use?“ <b>Web API</b> anhaken, Bedingungen akzeptieren, <b>Save</b>.<br>
            5. In der App auf <b>Settings</b> → die <b>Client ID</b> kopieren und oben einfügen → „Spotify verbinden“.<br>
            <b>Wichtig:</b> Spotify verlangt dafür seit 2026 ein <b>Premium-Konto</b>. Deine Freunde machen sich am besten jeweils ihre eigene App, oder du trägst sie in deiner App unter <b>User Management</b> ein (max. 5 Personen).</div>
          <div class="section-label">Playlists anheften (geht auch ohne Verbindung)</div>
          ${settings.spotify.pinned.map((p, i) => `<div class="add-row" style="margin-bottom:6px"><input class="grow" data-spn="${i}" value="${esc(p.name)}"><span style="color:var(--dim);font-size:11.5px;align-self:center">${esc(p.uri)}</span><button class="icon-btn" data-spdel="${i}">${icon('trash')}</button></div>`).join('')}
          <div class="add-row"><input class="grow" id="spLink" placeholder="Playlist-Link (open.spotify.com/playlist/…)"><input id="spName" placeholder="Name" style="width:160px"><button class="btn small primary" id="spAdd">${icon('plus')} Anheften</button></div>`;
      break;
    case 'league':
      html = head('League of Legends', 'Rang, Winrate und letzte Spiele. Funktioniert ohne Schlüssel: Die Daten kommen direkt aus deinem League-Client.')
        + row('League-of-Graphs-Link', 'Füge den Link zu deinem Profil ein, dann werden Name und Region automatisch übernommen.', `<input class="input" id="logUrl" placeholder="https://www.leagueofgraphs.com/summoner/euw/…">`)
        + row('Riot-ID', 'Dein Name mit Tag, wie im Client oben rechts, z. B. Name#EUW', `<input class="input" id="riotId" value="${esc(settings.riot.riotId)}" placeholder="Name#TAG">`)
        + row('Region', '', `<select id="riotRegion">${Object.entries(RIOT_REGIONS).map(([k, v]) => `<option value="${k}" ${settings.riot.region === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`)
        + row('League-Ordner (optional)', 'Nur nötig, wenn League nicht unter C:\\Riot Games\\League of Legends installiert ist.', `<input class="input" id="riotDir" value="${esc(settings.riot.installDir || '')}" placeholder="z. B. D:\\Spiele\\League of Legends">`)
        + row('Riot-API-Schlüssel (optional)', 'Nur nötig, wenn die Daten auch ohne offenen Client aktuell sein sollen. Beginnt mit RGAPI-', `<input class="input" id="riotKey" value="${esc(settings.riot.apiKey)}" placeholder="RGAPI-…" type="password">`)
        + `<div class="add-row" style="margin-top:6px"><button class="btn small primary" id="riotSave">${icon('check')} Speichern & laden</button></div>
          <div class="help"><b>Ohne Schlüssel (empfohlen):</b> Starte einfach den League-Client. Der Homescreen liest Rang und letzte Spiele über die offizielle lokale Schnittstelle des Clients, dieselbe, die auch Porofessor oder Blitz nutzen. Das ist von Riot erlaubt und berührt das Spiel und Vanguard nicht. Wenn der Client geschlossen ist, siehst du den letzten Stand.<br>
            Den Knopf „League of Graphs“ im Widget öffnet dein Profil dort im Browser. Die Seite selbst lässt sich nicht automatisch auslesen, weil sie Programme mit einer Bot-Sperre blockiert.</div>
          <div class="help"><b>Optional, so bekommst du einen Riot-Schlüssel (2 Minuten):</b><br>
            1. Öffne <code>developer.riotgames.com</code> und melde dich mit deinem normalen Riot-Konto an.<br>
            2. Auf der Startseite steht <b>„Development API Key“</b>. Klick auf <b>„Regenerate API Key“</b> und dann auf <b>Kopieren</b>.<br>
            3. Hier einfügen und speichern.<br>
            <b>Wichtig:</b> Dieser Test-Schlüssel läuft nach <b>24 Stunden</b> ab. Wenn das Widget „Schlüssel abgelaufen“ meldet, holst du dir dort einfach einen neuen.
            Einen dauerhaften Schlüssel kannst du bei Riot als „Personal API Key“ beantragen (Formular auf derselben Seite, Prüfung dauert ein paar Tage).<br>
            Das ist sicher: Der Homescreen liest nur öffentliche Daten von Riots Servern und greift nicht auf das Spiel zu.</div>`;
      break;
    case 'streams':
      html = head('Live-Streams', 'Zeigt an, wer von deinen Streamern gerade live ist. Ohne Anmeldung.')
        + `${settings.streamers.map((u, i) => `<div class="add-row" style="margin-bottom:6px"><input class="grow" data-st="${i}" value="${esc(u)}"><button class="icon-btn" data-stdel="${i}">${icon('trash')}</button></div>`).join('')}
          <div class="add-row"><input class="grow" id="stNew" placeholder="Twitch-Name, z. B. papaplatte, oder YouTube: @handle"><button class="btn small primary" id="stAdd">${icon('plus')} Hinzufügen</button></div>
          <div class="help"><b>Twitch:</b> einfach den Kanalnamen eintragen (aus <code>twitch.tv/NAME</code>).<br>
            <b>YouTube:</b> mit @ eintragen, z. B. <code>@MrBeast</code> (aus <code>youtube.com/@NAME</code>).<br>
            Wird alle 3 Minuten geprüft. Ein Klick auf einen Streamer öffnet den Stream im Browser.</div>`;
      break;
    case 'updates':
      html = head('Updates', 'Neue Versionen werden von GitHub geladen und mit einem Klick installiert.')
        + row('Installierte Version', '', `<b id="appVer">…</b>`)
        + row('Automatisch nach Updates suchen', 'Beim Start prüfen und oben einen Hinweis zeigen.', sw('autoUpdate', settings.autoUpdate))
        + row('Jetzt prüfen', '', `<button class="btn" id="updNow">${icon('refresh')} Nach Updates suchen</button>`)
        + `<div class="help">Updates kommen aus <code>github.com/Halgoo/homescreenpro</code> und sind digital signiert. Nur echte Updates von dort werden installiert. Deine Einstellungen, Notizen und Termine bleiben erhalten.</div>`;
      break;
    case 'backup':
      html = head('Sichern & Teilen', 'Dein Design mit Freunden teilen oder alles als Datei sichern.')
        + `<div class="section-label">Design teilen</div>`
        + row('Design-Code kopieren', 'Farben, Effekte, Profile und Widget-Anordnung als Code. Ohne Name, Notizen, Accounts oder Spiele. Schick ihn einfach per Discord.', `<div style="display:flex;gap:6px"><button class="btn" id="dsCopy">${icon('copy')} Kopieren</button><button class="btn" id="dsFile">${icon('download')} Als Datei</button></div>`)
        + `<div class="add-row" style="margin-top:4px"><input class="grow" id="dsCode" placeholder="Design-Code von einem Freund einfügen (beginnt mit HSD1.)"><label class="btn small">${icon('upload')} Datei<input type="file" id="dsImp" accept=".txt,.hsdesign" hidden></label><button class="btn small primary" id="dsApply">${icon('check')} Übernehmen</button></div>
          <div class="help">Beim Übernehmen werden nur Aussehen und Widget-Anordnung ersetzt. Deine Notizen, Termine, Spiele und Accounts bleiben.</div>
          <div class="section-label">Sicherung</div>`
        + row('Automatisch sichern', 'Einmal am Tag eine Sicherung von Einstellungen, Notizen, Terminen, To-dos, Spielzeit und Layout. Die letzten 10 werden behalten. Die Tondateien des Sound-Pads sind nicht enthalten: Nach dem Wiederherstellen auf einem neuen PC die Sounds neu hinzufügen.', `<label class="switch"><input type="checkbox" id="bkAuto" ${settings.backup.auto ? 'checked' : ''}><span></span></label>`)
        + row('Sicherungs-Ordner', 'Leer = automatisch: Dokumente\\Homescreen-Sicherung. Du kannst auch einen OneDrive-Ordner eintragen, dann liegt die Sicherung zusätzlich in der Cloud.', `<input class="input" id="bkDir" value="${esc(settings.backup.dir)}" placeholder="automatisch" style="width:260px">`)
        + row('Jetzt sichern', `<span id="bkLast">${bkLastText()}</span>`, `<div style="display:flex;gap:6px"><button class="btn primary" id="bkNow">${icon('download')} Sichern</button><button class="btn" id="bkOpen">${icon('folder')} Ordner öffnen</button></div>`)
        + `<div class="bk-list" id="bkList"></div>`
        + row('Schlüssel mitsichern', 'Aus = API-Schlüssel (Groq, Gemini, Claude, Riot, HenrikDev), Freunde-Code und Online-Kalender-Links kommen nicht in die Sicherung. Beim Wiederherstellen bleiben deine aktuellen Schlüssel erhalten.', `<label class="switch"><input type="checkbox" id="bkKeys" ${settings.backup.withKeys ? 'checked' : ''}><span></span></label>`)
        + `<div class="help">${settings.backup.withKeys ? 'Achtung: Die Sicherung enthält deine Schlüssel. Gib die Datei darum nicht weiter und lege sie nicht in einen geteilten Ordner.' : 'Die Sicherung enthält keine Schlüssel.'} Zum Teilen des Aussehens ist der Design-Code oben da.</div>`
        + row('Als Datei herunterladen', 'Lädt eine .json-Datei in den Downloads-Ordner.', `<button class="btn" id="exp">${icon('download')} Exportieren</button>`)
        + row('Wiederherstellen', 'Eine gesicherte .json-Datei laden.', `<label class="btn">${icon('upload')} Importieren<input type="file" id="imp" accept=".json" hidden></label>`)
        + row('Zurücksetzen', 'Alle Einstellungen auf Anfang (Notizen und Termine bleiben).', `<button class="btn danger" id="reset">Zurücksetzen</button>`);
      break;
    case 'perf':
      html = head('Leistung & Energie', 'Damit der Homescreen beim Zocken und im Hintergrund möglichst wenig Leistung braucht.')
        + row('Im Hintergrund pausieren', 'Wenn der Homescreen ausgeblendet oder minimiert ist, werden CPU-, Musik-, Netzwerk- und Ping-Abfragen angehalten. Widgets, die man nicht sieht (z. B. weiter unten), halten ihre Animationen an.', `<label class="switch"><input type="checkbox" id="pfHidden" ${settings.perf.pauseHidden ? 'checked' : ''}><span></span></label>`)
        + row('Stromspar-Modus', 'Fragt alles nur halb so oft ab, zeigt weniger Schnee und schaltet Leuchteffekte ab. Gut für Laptops.', `<label class="switch"><input type="checkbox" id="pfLow" ${settings.perf.lowPower ? 'checked' : ''}><span></span></label>`)
        + `<div class="help">Beim Spielen hilft außerdem der <b>Game-Modus</b> (unter „Spiele“): er pausiert Effekte und Abfragen automatisch, sobald ein Spiel läuft.</div>`;
      break;
    case 'routines':
      html = head('Routinen', 'Ein Satz an Jarvis startet mehrere Sachen auf einmal. Beispiel: „Jarvis, Zockzeit“ schaltet den Game-Modus an, öffnet Discord und stellt die Lautstärke ein.')
        + settings.routines.map((r, i) => `<div class="rt-box" data-ri="${i}">
            <div class="add-row"><input class="grow" data-rf="name" value="${esc(r.name)}" placeholder="Name, z. B. Gaming-Zeit" maxlength="30"><button class="btn small" data-rtest="${i}" title="Jetzt ausführen">${icon('play')} Testen</button><button class="icon-btn" data-rdel="${i}" title="Löschen">${icon('trash')}</button></div>
            <label class="rt-l">Sätze, auf die Jarvis reagiert (mit Komma trennen)</label>
            <input class="input" data-rf="phrases" value="${esc(r.phrases || '')}" placeholder="zockzeit, lass uns zocken">
            <label class="rt-l">Schritte (ein Befehl pro Zeile, genau wie du ihn zu Jarvis sagen würdest)</label>
            <textarea class="input" rows="4" data-rf="steps" placeholder="game modus an&#10;öffne discord&#10;lautstärke auf 40">${esc(r.steps || '')}</textarea>
            <div class="rt-time"><span>Automatisch um</span><input type="time" data-rf="time" value="${esc(r.time || '')}" title="Leer = nur auf Zuruf"><span>an</span>
              ${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((d, j) => { const wd = (j + 1) % 7; return `<button class="chip ${(r.days || []).includes(wd) ? 'on' : ''}" data-rday="${wd}">${d}</button>`; }).join('')}<small>${r.time ? 'kein Tag gewählt = jeden Tag' : 'leer = nur auf Zuruf'}</small></div>
          </div>`).join('')
        + `<button class="btn" id="rtAdd">${icon('plus')} Neue Routine</button>
          <div class="help"><b>Ideen für Schritte:</b> <code>game modus an</code>, <code>öffne Spotify</code>, <code>spiele lofi</code>, <code>lautstärke auf 30</code>, <code>fokus 25 minuten</code>, <code>profil arbeit</code>, <code>timer 10 minuten</code>, <code>mini leiste an</code>, <code>wie wird das wetter</code>, <code>was steht heute an</code>. Befehle, die etwas Wichtiges tun (z. B. PC herunterfahren), fragt Jarvis trotzdem vorher nach.</div>`;
      break;
    case 'study': {
      const st = settings.study;
      const done = st.tasks.filter((t) => t.done).length;
      html = head('Lernplaner', 'Deine Fächer mit Farben. Aufgaben trägst du im Lernplaner-Widget ein oder sagst: „Jarvis, Hausaufgabe Mathe bis Freitag Seite 42“.')
        + `<div class="section-label">Fächer</div>
          ${st.subjects.map((s, i) => `<div class="add-row" style="margin-bottom:6px"><input type="color" data-sc="${i}" value="${esc(s.color)}"><input class="grow" data-sn="${i}" value="${esc(s.name)}" maxlength="24"><span class="muted" style="font-size:12px">${st.tasks.filter((t) => t.subj === s.id && !t.done).length} offen</span><button class="icon-btn" data-sdel="${i}" title="Fach löschen">${icon('trash')}</button></div>`).join('') || '<div class="help">Noch keine Fächer. Sie entstehen automatisch, wenn du eine Aufgabe einträgst.</div>'}
          <div class="add-row"><input class="grow" id="subNew" placeholder="Neues Fach, z. B. Englisch" maxlength="24"><button class="btn small primary" id="subAdd">${icon('plus')} Hinzufügen</button></div>`
        + row('Im Briefing vorlesen', 'Jarvis sagt morgens, was heute und morgen für die Schule ansteht.', `<label class="switch"><input type="checkbox" id="stBrief" ${st.brief !== false ? 'checked' : ''}><span></span></label>`)
        + row('Erledigte Aufgaben', `${done} erledigt`, `<button class="btn" id="stClean" ${done ? '' : 'disabled'}>${icon('trash')} Aufräumen</button>`);
      break;
    }
    case 'status':
      html = head('Status & Fehler', 'Hier siehst du auf einen Blick, welche Verbindung gerade klappt und welche nicht, und warum.')
        + `<div class="hs-list" id="statList">${statusRows().map(statusRow).join('')}</div>
          <div class="section-label">Fehlerprotokoll</div>
          ${D14.errors.length ? `<div class="err-list">${D14.errors.map((e) => `<div class="err-row"><small>${new Date(e.t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</small><b>${esc(e.where)}</b><span>${esc(e.msg)}</span></div>`).join('')}</div>
            <div style="display:flex;gap:6px;margin-top:8px"><button class="btn small" id="errCopy">${icon('copy')} Kopieren</button><button class="btn small" id="errClear">${icon('trash')} Leeren</button></div>`
          : '<div class="help">Keine Fehler seit dem Start. 👍</div>'}
          <div class="help">Wenn etwas nicht klappt: erst auf „Nochmal versuchen“ klicken. Hilft das nicht, öffnet „Einstellen“ die passende Seite.</div>`;
      break;
  }
  return html;
}

/** Kleine Skizze eines Layouts fuer die Auswahl */
function proOptions() {
  const sc = settings.pro.scenes;
  const t = (k, on) => `<label class="switch"><input type="checkbox" data-pro-scene="${k}" ${on ? 'checked' : ''}><span></span></label>`;
  const bd = settings.pro.birthday ? `2000-${settings.pro.birthday}` : '';
  return `<div class="section-label">HomescreenPro</div>`
    + row('Mein Geburtstag', 'Nur Tag und Monat zählen. An dem Tag gibt es Torte, und deine Freunde in der App sehen es.', `<input type="date" class="input" id="proBday" value="${bd}" style="width:170px">`)
    + row('Advent', 'Kranz mit Kerzen und Adventskalender (1. Advent bis 24.12.).', t('advent', sc.advent))
    + row('Silvester', 'Feuerwerk, Countdown und „Dein Spielejahr“ (27.12. bis 1.1.).', t('newyear', sc.newyear))
    + row('Geburtstag', 'Torte und Glückwünsche von Freunden.', t('birthday', sc.birthday))
    + row('Halloween', 'Kürbisse, Mond und Orange (24. bis 31.10.).', t('halloween', sc.halloween))
    + row('Spiel-Logos statt Formen', 'Zeigt auf den Spielkarten das Logo aus der .exe statt der gezeichneten Form.', `<label class="switch"><input type="checkbox" id="proLogos" ${settings.pro.logos ? 'checked' : ''}><span></span></label>`);
}

// Tastendruck -> Text wie "Strg+Umschalt+F9" oder "Num /" (passt zu send_keys in play.rs).
const CODE_NAMES = { Space: 'Leertaste', Enter: 'Enter', Pause: 'Pause', Insert: 'Einfg', Delete: 'Entf', Home: 'Pos1', End: 'Ende', PageUp: 'BildAuf', PageDown: 'BildAb',
  ArrowUp: 'Hoch', ArrowDown: 'Runter', ArrowLeft: 'Links', ArrowRight: 'Rechts', ScrollLock: 'Rollen', PrintScreen: 'Druck',
  NumpadDivide: 'Num /', NumpadMultiply: 'Num *', NumpadSubtract: 'Num -', NumpadAdd: 'Num +', NumpadDecimal: 'Num ,', NumpadEnter: 'Num Enter' };
export function comboFromEvent(e) {
  if (['Control', 'Shift', 'Alt', 'AltGraph', 'Meta', 'OS'].includes(e.key)) return '';
  let k = CODE_NAMES[e.code];
  if (!k && /^Key[A-Z]$/.test(e.code)) k = e.code.slice(3);
  else if (!k && /^Digit\d$/.test(e.code)) k = e.code.slice(5);
  else if (!k && /^Numpad\d$/.test(e.code)) k = 'Num ' + e.code.slice(6);
  else if (!k && /^F\d{1,2}$/.test(e.code)) k = e.code;
  else if (!k && e.code === 'Backquote') k = '^';
  else if (!k && e.key === 'Dead') k = e.code === 'Equal' ? '´' : '^';
  else if (!k && e.key && e.key.length === 1) k = e.key.toLowerCase();
  if (!k) return '';
  const m = [];
  if (e.ctrlKey) m.push('Strg');
  if (e.shiftKey && !(k.length === 1 && !/[a-z0-9]/i.test(k))) m.push('Umschalt');
  if (e.altKey) m.push('Alt');
  if (e.metaKey) m.push('Win');
  return [...m, k].join('+');
}

export function shellPrev(k) {
  const P = {
    classic: '<i class="sp-side"></i><i class="sp-main"><i></i><i></i><i></i><i></i></i><i class="sp-right"></i>',
    command: '<i class="sp-top"></i><i class="sp-clock"></i><i class="sp-cards"><i></i><i></i><i></i></i><i class="sp-dock"></i>',
    hub: '<i class="sp-rail"></i><i class="sp-banner"></i><i class="sp-tiles"><i></i><i></i><i></i><i></i></i>',
    planner: '<i class="sp-rail"></i><i class="sp-day"></i><i class="sp-mid"><i></i><i></i><i></i><i></i></i><i class="sp-right"></i>',
    lounge: '<i class="sp-top"></i><i class="sp-lclock"></i><i class="sp-lrow"><i></i><i></i><i></i><i></i><i></i></i><i class="sp-cards"><i></i><i></i><i></i><i></i></i><i class="sp-status"></i>',
  };
  return `<div class="sh-prev sh-${k}">${P[k] || ''}</div>`;
}

// ---------------------------------------------------------------- Status-Seite
const ST_ICON = { ok: 'check', warn: 'info', bad: 'x', off: 'minus' };
function statusRows() {
  const r = [];
  const add = (name, lvl, msg, fix, retry) => r.push({ name, lvl, msg, fix, retry });
  const p = state.ping;
  add('Internet', p == null ? (state.gaming ? 'off' : 'warn') : p > 150 ? 'warn' : 'ok', p == null ? (state.gaming ? 'Wird im Game-Modus nicht gemessen.' : 'Noch kein Ping gemessen oder kein Internet.') : `Ping ${Math.round(p)} ms zu ${settings.pingHost}${p > 150 ? ' (hoch)' : ''}`, 'general', 'ping');
  add('Wetter', state.weatherError ? 'bad' : state.weather ? 'ok' : 'warn', state.weatherError || (state.weather ? `${settings.weather.city}: geladen` : 'Wird geladen …'), 'weather', 'weather');
  add('Online-Kalender', !settings.icsUrls.length ? 'off' : state.icsError ? 'bad' : 'ok', !settings.icsUrls.length ? 'Kein Online-Kalender eingetragen (optional).' : state.icsError ? state.icsError + '. Ist der Link noch gültig?' : `${settings.icsUrls.length} Kalender verbunden`, 'calendar', 'ics');
  add('Musik (Spotify & Co.)', state.media ? 'ok' : 'off', state.media ? `Läuft: ${state.media.title || ''}` : 'Gerade spielt nichts. Starte Spotify, dann erscheint der Titel automatisch.', 'discord');
  add('Discord', !settings.discordServer ? (state.discord.running ? 'ok' : 'off') : state.discord.error ? 'bad' : 'ok', settings.discordServer ? (state.discord.error ? state.discord.error + '. In Discord: Servereinstellungen → Widget → „Server-Widget aktivieren“.' : `Server verbunden${state.discord.running ? ', Discord läuft' : ''}`) : state.discord.running ? 'Discord läuft (kein Server-Widget eingetragen)' : 'Discord ist nicht gestartet', 'discord', 'discord');
  const le = state.leagueError;
  add('League of Legends', !settings.riot.riotId && !state.league ? 'off' : le && le !== 'CLIENT_CLOSED' ? 'bad' : state.league ? 'ok' : 'warn', le === 'CLIENT_CLOSED' ? 'League-Client ist zu. Öffne ihn einmal, dann kommen Rang und Runden.' : le || (state.league ? 'Daten geladen' : settings.riot.riotId ? 'Noch keine Daten' : 'Nicht eingerichtet (optional)'), 'league', 'league');
  const ve = state.valorantError;
  add('Valorant', ve === 'NO_ACCOUNT' ? 'off' : ve === 'NO_KEY' ? 'warn' : ve ? 'bad' : state.valorant ? 'ok' : 'warn', ve === 'NO_ACCOUNT' ? 'Kein Account verbunden (optional).' : ve === 'NO_KEY' ? 'Es fehlt der kostenlose HenrikDev-Schlüssel.' : ve || (state.valorant ? 'Daten geladen' : 'Wird geladen …'), 'valorant', 'valorant');
  add('Live-Streams', !settings.streamers.length ? 'off' : state.streams.some((x) => x.error) ? 'warn' : 'ok', !settings.streamers.length ? 'Keine Streamer eingetragen.' : state.gaming ? 'Pausiert im Game-Modus.' : `${state.streams.filter((x) => x.live).length} von ${settings.streamers.length} live${state.streams.some((x) => x.error) ? ', manche konnten nicht geprüft werden' : ''}`, 'streams', 'streams');
  const j = settings.jarvis;
  add('Jarvis (Sprache)', !j.enabled ? 'off' : JV.eng.error || JV.wakeError() ? 'bad' : JV.eng.asr ? 'ok' : 'warn', !j.enabled ? 'Ausgeschaltet.' : JV.eng.error || JV.wakeError() || (JV.eng.asr ? `Hört auf „${j.wake}“` : 'Spracherkennung wird noch geladen oder ist nicht heruntergeladen.'), 'jarvis', 'jarvis');
  const brain = j.brain && (j.brain === 'claude' ? j.apiKey : j[j.brain + 'Key']);
  add('KI-Gehirn', !j.brain ? 'off' : brain ? 'ok' : 'bad', !j.brain ? 'Aus: Jarvis nutzt nur die eingebauten Befehle.' : brain ? `${j.brain === 'groq' ? 'Groq' : j.brain === 'gemini' ? 'Gemini' : 'Claude'} eingerichtet` : 'Schlüssel fehlt.', 'jarvis');
  add('Freunde', !settings.friends.enabled ? 'off' : friendFeed.error ? 'bad' : 'ok', !settings.friends.enabled ? 'Ausgeschaltet.' : friendFeed.error || `${friendFeed.list.length} Freunde im Feed`, 'friends', 'friends');
  add('Sicherung', !settings.backup.auto ? 'warn' : settings.backup.last && Date.now() - new Date(settings.backup.last) < 3 * 86400000 ? 'ok' : 'warn', bkLastText(), 'backup');
  const full = D14.fullDrives();
  add('Speicherplatz', !D14.pc.drives.length ? 'warn' : full.length ? 'bad' : 'ok', !D14.pc.drives.length ? 'Noch nicht gemessen.' : full.length ? `Fast voll: ${full.map((d) => d.mount.replace(/\\$/, '')).join(', ')}. Im Widget „Speicher & Treiber“ siehst du die größten Ordner.` : 'Überall genug frei.', null, 'drives');
  const g = D14.pc.gpu.find((x) => D14.vendorOf(x) === 'nvidia' || D14.vendorOf(x) === 'amd') || D14.pc.gpu[0];
  const age = g ? D14.driverAgeDays(g) : null;
  add('Grafiktreiber', !g ? 'warn' : age > 90 ? 'warn' : 'ok', !g ? 'Noch nicht geprüft.' : `${g.name}: ${g.display}${age != null ? `, ${age} Tage alt${age > 90 ? '. Ein Update lohnt sich.' : ''}` : ''}`, null, 'driver');
  add('Updates', settings.autoUpdate ? 'ok' : 'warn', settings.autoUpdate ? 'Sucht beim Start automatisch nach Updates.' : 'Automatische Updates sind aus.', 'updates');
  return r;
}
const statusRow = (s, i) => `<div class="hs-row ${s.lvl}"><span class="hs-dot">${icon(ST_ICON[s.lvl])}</span><div class="txt"><b>${esc(s.name)}</b><small>${esc(s.msg)}</small></div>
  ${s.retry && s.lvl !== 'off' ? `<button class="btn small" data-retry="${s.retry}">${icon('refresh')} Nochmal versuchen</button>` : ''}${s.fix ? `<button class="btn small" data-fix="${s.fix}">${icon('settings')} Einstellen</button>` : ''}</div>`;
const RETRY = {
  ping: () => invoke('ping', { host: settings.pingHost || '1.1.1.1' }).then((p) => { state.ping = p; }),
  weather: () => loadWeather(),
  ics: () => loadIcs(),
  discord: () => refreshDiscord(),
  league: () => loadLeague(),
  valorant: () => loadValorant(),
  streams: () => loadStreams(),
  jarvis: () => JV.refreshEngine().then(() => JV.restartWake?.()),
  friends: () => loadFeed(),
  drives: () => D14.loadDrives(),
  driver: () => D14.checkDrivers(true),
};

function bind(tab) {
  const $ = (s) => content.querySelector(s);
  const $$ = (s) => content.querySelectorAll(s);
  content.querySelector('[data-close]').onclick = close;
  $$('[data-key]').forEach((el) => (el.onchange = () => { settings[el.dataset.key] = el.checked; changed(el.dataset.key); }));
  $$('[data-text]').forEach((el) => (el.oninput = () => { settings[el.dataset.text] = el.value.trim(); changed(el.dataset.text); }));
  $$('[data-range]').forEach((el) => (el.oninput = () => { settings[el.dataset.range] = +el.value; changed(el.dataset.range); }));

  if (tab === 'general') {
    const as = $('#autostart');
    invoke('get_autostart').then((v) => (as.checked = !!v));
    as.onchange = async () => {
      try { as.checked = await invoke('set_autostart', { enabled: as.checked }); toast(as.checked ? 'Startet jetzt mit Windows' : 'Autostart aus'); } catch (e) { toast('Autostart konnte nicht geändert werden', true); }
    };
    $('#quit').onclick = () => invoke('quit_app');
    $('#setupAgain').onclick = () => { close(); window.__runSetup?.(); };
    const kbd = $('#kbd');
    kbd.onclick = () => {
      if (recording) return;
      recording = true; kbd.classList.add('rec'); kbd.textContent = 'Tasten drücken …';
      kbd.focus({ preventScroll: true }); // verlaesst der Fokus den Knopf (Klick ins Namensfeld …), endet die Aufnahme
      const handler = async (e) => {
        // Tab ohne Strg/Alt: Aufnahme abbrechen und normal zum naechsten Feld springen
        if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) return finish(settings.shortcut);
        e.preventDefault(); e.stopPropagation();
        if (e.key === 'Escape') return finish(settings.shortcut);
        // AltGr meldet sich als „AltGraph“ (mit Strg+Alt): ist nur ein Modifikator, auf die eigentliche Taste warten
        if (['Control', 'Alt', 'AltGraph', 'Shift', 'Meta', 'OS'].includes(e.key)) return;
        const mods = [];
        if (e.ctrlKey) mods.push('Ctrl');
        if (e.altKey) mods.push('Alt');
        if (e.shiftKey) mods.push('Shift');
        if (e.metaKey) mods.push('Super');
        // Buchstaben/Ziffern nach der Beschriftung (e.key), nicht nach der US-Position (e.code): auf QWERTZ ist Z sonst Y.
        // ß, ü, ö, ä, # usw. passen nicht zu den Windows-Tastencodes. F-Tasten, Pfeile, Leertaste usw. bleiben bei e.code.
        let key = e.code;
        if (/^(Key|Digit|Minus|Equal|Bracket|Semicolon|Quote|Backquote|Backslash|IntlBackslash|Comma|Period|Slash)/.test(key)) {
          const ch = e.key.length === 1 ? e.key.toUpperCase() : '';
          const punct = { '+': 'Equal', ',': 'Comma', '-': 'Minus', '.': 'Period' };
          if (/^[A-Z0-9]$/.test(ch)) key = ch;
          else if (punct[ch]) key = punct[ch];
          else if (/^(Key|Digit)/.test(key)) key = key.replace(/^(Key|Digit)/, ''); // Strg+Alt (= AltGr) liefert z. B. „@“ statt „q“
          else { toast('Bitte eine Buchstaben-, Zahlen- oder F-Taste verwenden', true); return; }
        }
        // Nur Umschalt + normale Taste wuerde jeden Grossbuchstaben in allen Programmen abfangen
        if (!mods.length || (mods.length === 1 && mods[0] === 'Shift' && !/^F\d{1,2}$/.test(key))) { toast('Bitte mit Strg oder Alt kombinieren', true); return; }
        const acc = [...mods, key].join('+');
        // Strg + Buchstabe (Kopieren, Einfügen …) und Windows-Kürzel wie Alt+F4 würden sonst in allen Programmen fehlen
        if (/^Ctrl\+[A-Z]$|^Ctrl\+(Shift\+)?(Escape|Tab)$|^Alt\+(Shift\+)?(F4|Tab|Escape|Space)$|^Ctrl\+Alt\+Delete$/.test(acc)) {
          toast(`${prettyKey(acc)} wird von Windows oder anderen Programmen gebraucht. Bitte z. B. Strg + Alt + Buchstabe nehmen.`, true);
          return;
        }
        try {
          await invoke('set_shortcut', { accelerator: acc });
          settings.shortcut = acc; saveSettings('shortcut');
          toast('Tastenkürzel gespeichert: ' + prettyKey(acc));
        } catch (err) {
          toast(String(err), true);
          await invoke('set_shortcut', { accelerator: settings.shortcut }).catch(() => {});
        }
        finish(settings.shortcut);
      };
      const finish = (acc) => {
        recording = false; stopRec = null; kbd.classList.remove('rec'); kbd.textContent = prettyKey(acc);
        window.removeEventListener('keydown', handler, true);
      };
      stopRec = () => finish(settings.shortcut);
      window.addEventListener('keydown', handler, true);
    };
    kbd.onblur = () => stopRec?.();
  }

  if (tab === 'widgets') {
    $$('[data-on]').forEach((el) => (el.onchange = () => { settings.layout[+el.dataset.on].on = el.checked; changed('layout'); show('widgets'); }));
    $$('[data-size]').forEach((el) => (el.onchange = () => { settings.layout[+el.dataset.size].size = el.value; changed('layout'); }));
    const move = (i, d) => {
      const j = i + d; if (j < 0 || j >= settings.layout.length) return;
      [settings.layout[i], settings.layout[j]] = [settings.layout[j], settings.layout[i]];
      changed('layout'); show('widgets');
      // Fokus wandert mit dem verschobenen Widget
      content.querySelector(`[data-${d < 0 ? 'up' : 'down'}="${j}"]`)?.focus({ preventScroll: true });
    };
    $$('[data-up]').forEach((el) => (el.onclick = () => move(+el.dataset.up, -1)));
    $$('[data-down]').forEach((el) => (el.onclick = () => move(+el.dataset.down, 1)));
  }

  if (tab === 'profiles') {
    $$('[data-pf]').forEach((el) => (el.onchange = () => {
      const p = settings.profiles[+el.dataset.pi];
      const old = p.name;
      p[el.dataset.pf] = el.dataset.pf === 'name' ? el.value.trim() || 'Profil' : el.value;
      // Game-Modus merkt sich das Profil per Name: Umbenennen mitziehen
      if (el.dataset.pf === 'name' && settings.gamemode.profile === old) { settings.gamemode.profile = p.name; saveSettings('gamemode'); }
      changed('profiles');
    }));
    $$('[data-pdel]').forEach((el) => (el.onclick = () => {
      if (settings.profiles.length < 2) return;
      const [gone] = settings.profiles.splice(+el.dataset.pdel, 1);
      if (settings.gamemode.profile === gone.name) { settings.gamemode.profile = ''; saveSettings('gamemode'); }
      changed('profiles'); show('profiles');
    }));
    const add = (src) => {
      // Kopie: „(Kopie)“ muss in die 20 Zeichen passen und der Name eindeutig sein (Game-Modus und Jarvis wählen per Name)
      const taken = (n) => settings.profiles.some((p) => p.name.toLowerCase() === n.toLowerCase());
      const copyName = (base) => {
        for (let k = 1; ; k++) {
          const suf = k === 1 ? ' (Kopie)' : ` (Kopie ${k})`, n = base.slice(0, 20 - suf.length).trim() + suf;
          if (!taken(n)) return n;
        }
      };
      const name = $('#profNew').value.trim().slice(0, 20).trim() || (src ? copyName(src.name) : '');
      if (!name) return toast('Bitte einen Namen eingeben', true);
      const layout = src ? structuredClone(src.layout) : Object.keys(WIDGETS).map((id) => ({ id, size: 'm', on: ['clock', 'weather'].includes(id) }));
      settings.profiles.push({ id: 'p' + uid(), name, icon: 'star', from: '', layout });
      changed('profiles'); show('profiles'); toast('Profil angelegt: ' + name);
    };
    $('#profAdd').onclick = () => add(null);
    $('#profNew').onkeydown = (e) => { if (e.key === 'Enter') add(null); };
    $$('[data-pcopy]').forEach((el) => (el.onclick = () => add(settings.profiles[+el.dataset.pcopy])));
  }

  if (tab === 'valorant') {
    const v = settings.valorant;
    const save = (reload = true) => { saveSettings('valorant'); if (reload) loadValorant(); };
    $$('[data-vf]').forEach((el) => (el.onchange = () => { v.accounts[+el.dataset.vi][el.dataset.vf] = el.value.trim(); save(); }));
    $$('[data-vact]').forEach((el) => (el.onclick = () => { v.active = +el.dataset.vact; save(); show('valorant'); }));
    $$('[data-vtr]').forEach((el) => (el.onclick = () => invoke('launch', { target: trackerUrl(v.accounts[+el.dataset.vtr].riotId), args: '' }).catch((e) => toast(String(e?.message || e), true))));
    $$('[data-vdel]').forEach((el) => (el.onclick = () => {
      const i = +el.dataset.vdel;
      v.accounts.splice(i, 1);
      if (i < v.active) v.active--; // angezeigter Account bleibt derselbe
      if (v.active >= v.accounts.length) v.active = Math.max(0, v.accounts.length - 1);
      save(); show('valorant');
    }));
    const addAcc = (id, region) => {
      if (!id.includes('#')) return toast('Bitte als Name#TAG eingeben oder einen tracker.gg-Link einfügen', true);
      if (v.accounts.find((a) => a.riotId.toLowerCase() === id.toLowerCase())) return toast('Ist schon verknüpft', true);
      v.accounts.push({ riotId: id, region });
      v.active = v.accounts.length - 1;
      save(); show('valorant'); toast('Verknüpft: ' + id);
    };
    $('#valAdd').onclick = () => { const raw = $('#valNew').value.trim(); addAcc(parseTrackerUrl(raw) || raw, $('#valReg').value); };
    $('#valNew').onkeydown = (e) => { if (e.key === 'Enter') $('#valAdd').click(); };
    $('#valClient').onclick = async () => {
      if (!isApp) return toast('Nur im Programm verfügbar');
      const id = await riotIdFromClient();
      if (!id) return toast('Riot-Client ist nicht geöffnet. Bitte starten und anmelden.', true);
      addAcc(id, $('#valReg').value);
    };
    $('#valKey').onchange = (e) => { v.apiKey = e.target.value.trim(); save(); toast('Schlüssel gespeichert, Daten werden geladen …'); };
  }

  if (tab === 'jarvis') {
    const j = settings.jarvis;
    const saveJ = (restart) => { saveSettings('jarvis'); if (restart) JV.restartWake(); };
    $$('[data-ms]').forEach((b) => (b.onclick = () => invoke('launch', { target: b.dataset.ms, args: '' }).catch((e) => toast(String(e?.message || e), true))));
    // Mikrofone
    const dev = $('#micDev'), vol = $('#micVol'), volTxt = $('#micVolTxt');
    const loadMics = async () => {
      const m = await invoke('mic_state').catch(() => null);
      if (!m || !m.devices?.length) { dev.innerHTML = '<option>Kein Mikrofon gefunden</option>'; dev.disabled = true; vol.disabled = true; return; }
      dev.innerHTML = m.devices.map((d) => `<option value="${esc(d.id)}" ${d.default ? 'selected' : ''}>${esc(d.name)}</option>`).join('');
      vol.value = Math.round(m.volume * 100); volTxt.textContent = vol.value + ' %';
    };
    loadMics();
    dev.onchange = async () => { const ok = await invoke('set_mic_device', { id: dev.value }).catch(() => false); toast(ok ? 'Mikrofon gewechselt' : 'Wechsel nicht möglich', !ok); loadMics(); if (ok) JV.restartWake(); };
    vol.oninput = () => { volTxt.textContent = vol.value + ' %'; invoke('set_mic_volume', { level: vol.value / 100 }); };
    const bar = $('#micBar');
    const meter = setInterval(async () => {
      if (!content.contains(bar) || modal.hidden) return clearInterval(meter);
      const lv = await invoke('mic_level').catch(() => 0);
      bar.style.width = Math.min(100, Math.sqrt(lv || 0) * 100) + '%';
      bar.classList.toggle('hot', lv > 0.6);
    }, 100);
    $('#micTest').onclick = async () => {
      const out = $('#micTestOut'), b = $('#micTest');
      if (!isApp) { toast('Geht nur im Programm'); return; }
      b.disabled = true; b.innerHTML = `${icon('mic')} Sprich jetzt …`; out.hidden = true;
      invoke('wake_pause', { paused: true });
      try {
        const t = String(JV.eng.engine && JV.eng.asr ? await invoke('speech_listen', { timeoutMs: 8000 }) : await invoke('voice_listen')).trim();
        out.innerHTML = t ? `Verstanden: <b>„${esc(t)}“</b>` : 'Nichts verstanden. Lauter sprechen oder die Eingangslautstärke erhöhen.';
      } catch (e) {
        const err = String(e);
        out.innerHTML = err.includes('PRIVACY') ? 'Bitte in Windows die <b>Online-Spracherkennung</b> einschalten (Knopf oben).' : err.includes('MIC') ? 'Kein Mikrofon-Zugriff. Bitte unter <b>Mikrofon-Datenschutz</b> den Desktop-Apps den Zugriff erlauben.' : err.includes('LANG') ? 'Für deine Windows-Sprache ist keine Spracherkennung installiert.' : 'Fehler: ' + esc(err);
      } finally {
        out.hidden = false; b.disabled = false; b.innerHTML = `${icon('mic')} Test starten`;
        if (j.enabled) invoke('wake_pause', { paused: false });
      }
    };
    // Assistent
    $('#jvOn').onchange = (e) => { j.enabled = e.target.checked; saveJ(true); show('jarvis'); };
    $('#jvWake').onchange = (e) => { j.wake = e.target.value.trim() || 'Jarvis'; saveJ(true); };
    $('#jvSens').onchange = (e) => { j.sens = +e.target.value; saveJ(true); };
    $('#jvTitle').onchange = (e) => { j.title = e.target.value.trim(); saveJ(); };
    $('#jvRate').onchange = (e) => { j.rate = +e.target.value; saveJ(); };
    $('#jvPitch').onchange = (e) => { j.pitch = +e.target.value; saveJ(); };
    $('#jvChime').onchange = (e) => { j.chime = e.target.checked; saveJ(); };
    const vs = $('#jvVoice');
    const fillVoices = () => {
      const win = JV.voices();
      const pv = JV.eng.voices.filter((v) => v.installed);
      vs.innerHTML = `<option value="">Automatisch</option>`
        + (pv.length ? `<optgroup label="Natürliche Stimmen">${pv.map((v) => `<option value="piper:${v.id}" ${j.voice === 'piper:' + v.id ? 'selected' : ''}>${esc(v.name)} (${esc(v.desc)})</option>`).join('')}</optgroup>` : '')
        + `<optgroup label="Windows-Stimmen">${win.map((v) => `<option value="${esc(v.name)}" ${v.name === j.voice ? 'selected' : ''}>${esc(v.name.replace(/^Microsoft /, ''))} (${esc(v.lang)})</option>`).join('')}</optgroup>`;
    };
    window.speechSynthesis?.addEventListener?.('voiceschanged', fillVoices, { once: true });
    vs.onchange = () => { j.voice = vs.value; saveJ(); JV.speak(`Guten Tag${j.title ? ', ' + j.title : ''}. So klinge ich jetzt.`); };
    // KI-Sprachpaket und Stimmen
    const pack = $('#spPack'), vbox = $('#spVoices');
    let dl = speechDl;
    const mb = (b) => (b / 1e6).toFixed(0) + ' MB';
    const renderPack = () => {
      dl = speechDl;
      const e = JV.eng;
      if (!e.engine) { pack.innerHTML = `<div class="help warn" style="margin:0"><b>Sprach-Engine nicht verfügbar:</b> ${esc(e.error || 'unbekannt')}. Bitte das Programm neu installieren.</div>`; }
      else if (dl?.what === 'asr') { pack.innerHTML = `<div class="sp-row"><div class="txt"><b>Wird geladen … ${mb(dl.done)} von ${mb(dl.total)}</b><div class="sp-bar"><i style="width:${dl.total ? (dl.done / dl.total) * 100 : 0}%"></i></div></div><button class="btn small" id="spCancel">Abbrechen</button></div>`; }
      else if (e.asr) { pack.innerHTML = `<div class="sp-row"><div class="txt"><b>${icon('check')} Installiert</b><small>Spracherkennung: NVIDIA Parakeet (lokal, versteht Deutsch sehr gut). Das Aktivierungswort darf direkt vor dem Befehl stehen: „${esc(j.wake || 'Jarvis')}, öffne Elden Ring“.</small></div><button class="btn small" id="spDel" title="Sprachpaket löschen">${icon('trash')}</button></div>`; }
      else { pack.innerHTML = `<div class="sp-row"><div class="txt"><b>Viel bessere Spracherkennung</b><small>Ein KI-Modell versteht dich direkt auf dem PC, auch „${esc(j.wake || 'Jarvis')}, öffne Elden Ring“ in einem Satz. Einmalig ca. ${(e.asrMb || 671) + 114} MB inklusive der Stimme „Thorsten“, braucht beim Zuhören etwa 1 GB Arbeitsspeicher. Ohne Paket nutzt Jarvis die Windows-Erkennung.</small></div><button class="btn primary" id="spGet">${icon('download')} Laden</button></div>`; }
      vbox.innerHTML = (e.voices || []).map((v) => {
        const busy = dl?.what === 'voice:' + v.id;
        const sel = j.voice === 'piper:' + v.id || (!j.voice && JV.piperVoice() === v.id);
        return `<div class="sp-voice ${sel ? 'sel' : ''}"><div class="txt"><b>${esc(v.name)}</b><small>${esc(v.desc)} · ${v.mb} MB</small>
          ${busy ? `<div class="sp-bar"><i style="width:${dl.total ? (dl.done / dl.total) * 100 : 0}%"></i></div>` : ''}</div>
          ${v.installed ? `<button class="icon-btn" data-vplay="${v.id}" title="Probehören">${icon('play')}</button>
            <button class="btn small ${sel ? 'primary' : ''}" data-vuse="${v.id}">${sel ? 'Aktiv' : 'Auswählen'}</button>
            <button class="icon-btn" data-vdl="${v.id}" title="Löschen">${icon('trash')}</button>`
            : `<button class="btn small" data-vget="${v.id}" ${dl || !e.engine ? 'disabled' : ''}>${icon('download')} Laden</button>`}</div>`;
      }).join('');
      fillVoices();
      const q = (sel) => content.querySelector(sel);
      if (q('#spGet')) q('#spGet').onclick = () => get('asr');
      if (q('#spCancel')) q('#spCancel').onclick = () => invoke('speech_download_cancel');
      if (q('#spDel')) q('#spDel').onclick = async () => { await invoke('speech_delete', { what: 'asr' }); await JV.restartWake(); renderPack(); toast('Sprachpaket gelöscht'); };
      vbox.querySelectorAll('[data-vget]').forEach((b) => (b.onclick = () => get('voice:' + b.dataset.vget)));
      vbox.querySelectorAll('[data-vplay]').forEach((b) => (b.onclick = () => JV.speak(`Guten Abend${j.title ? ', ' + j.title : ''}. Alle Systeme laufen. Womit kann ich dienen?`, b.dataset.vplay)));
      vbox.querySelectorAll('[data-vuse]').forEach((b) => (b.onclick = () => { j.voice = 'piper:' + b.dataset.vuse; saveJ(); renderPack(); JV.speak(`Sehr gern${j.title ? ', ' + j.title : ''}. Ab jetzt spreche ich so.`); }));
      vbox.querySelectorAll('[data-vdl]').forEach((b) => (b.onclick = async () => { await invoke('speech_delete', { what: 'voice:' + b.dataset.vdl }); if (j.voice === 'piper:' + b.dataset.vdl) { j.voice = ''; saveJ(); } await JV.refreshEngine(); renderPack(); }));
    };
    const get = async (what) => {
      if (speechDl) return; // immer nur ein Download
      let next = null;
      speechDl = { what, done: 0, total: 0 }; window.dispatchEvent(new Event('speech-dl'));
      try {
        await invoke('speech_download', { what });
        await JV.refreshEngine();
        if (what.startsWith('voice:') && !j.voice) { /* Automatisch nimmt die neue Stimme */ }
        toast(what === 'asr' ? 'Sprachpaket installiert! Jarvis versteht dich jetzt viel besser.' : 'Stimme geladen');
        if (what === 'asr' && j.enabled) JV.restartWake();
        if (what === 'asr' && !JV.eng.voices.some((v) => v.installed)) next = 'voice:thorsten-high';
        if (what.startsWith('voice:')) JV.speak(`Hallo${j.title ? ', ' + j.title : ''}. So klinge ich.`, what.slice(6));
      } catch (e) {
        if (!String(e).includes('CANCELLED')) toast('Download fehlgeschlagen: ' + e, true);
      } finally { speechDl = null; window.dispatchEvent(new Event('speech-dl')); }
      if (next) get(next);
    };
    if (!window.__spDlListen) {
      window.__spDlListen = true;
      listen('speech-dl', (ev) => { window.__spDl = ev.payload; window.dispatchEvent(new Event('speech-dl')); });
    }
    const onDl = () => { if (!content.contains(pack)) return window.removeEventListener('speech-dl', onDl); if (speechDl && window.__spDl?.what === speechDl.what) speechDl = { ...window.__spDl }; renderPack(); };
    window.addEventListener('speech-dl', onDl);
    $('#spDiag').onclick = async () => {
      const t = await invoke('speech_diagnose').catch((e) => 'Fehler: ' + e);
      const out = $('#spDiagOut'); out.textContent = t; out.hidden = false;
      try { await navigator.clipboard.writeText(t); toast('Fehlerbericht kopiert'); } catch { toast('Bericht unten markieren und kopieren'); }
    };
    renderPack();
    JV.refreshEngine().then(() => { if (content.contains(pack)) renderPack(); });
    $('#jvSay').onclick = () => JV.speak(`Alle Systeme bereit${j.title ? ', ' + j.title : ''}. Womit kann ich dienen?`);
    $('#jvTalk').onclick = () => { close(); JV.converse({ greet: false }); };
    $('#jvBrief').onchange = (e) => { settings.briefing.enabled = e.target.checked; saveSettings('briefing'); };
    $('#jvBriefTry').onclick = () => { close(); JV.briefing(); };
    const drawMem = () => {
      $('#jvMem').innerHTML = settings.memory.map((x, i) => `<div class="mem-item"><span>${esc(x.text)}</span><button class="icon-btn" data-md="${i}">${icon('trash')}</button></div>`).join('') || '<div class="help" style="margin:0">Noch nichts.</div>';
      $$('[data-md]').forEach((b) => (b.onclick = () => { settings.memory.splice(+b.dataset.md, 1); saveSettings('memory'); drawMem(); }));
      $('#jvRem').innerHTML = settings.reminders.map((r, i) => `<div class="mem-item"><span>${esc(FX.reminderText(r))}</span><button class="icon-btn" data-rd="${i}">${icon('trash')}</button></div>`).join('') || '<div class="help" style="margin:0">Keine Erinnerungen.</div>';
      $$('[data-rd]').forEach((b) => (b.onclick = () => { settings.reminders.splice(+b.dataset.rd, 1); saveSettings('reminders'); drawMem(); }));
    };
    drawMem();
    $('#jvMemAdd').onclick = () => { const v = $('#jvMemNew').value.trim(); if (!v) return; settings.memory.push({ id: uid(), text: v, at: Date.now() }); saveSettings('memory'); $('#jvMemNew').value = ''; drawMem(); };
    $('#jvRemAdd').onclick = () => {
      const text = $('#jvRemText').value.trim(); if (!text) return toast('Bitte eingeben, woran erinnert werden soll', true);
      const d = $('#jvRemDay').value, time = $('#jvRemTime').value || '18:00';
      let date = '';
      if (d === 'once') { const n = new Date(); const [h, m] = time.split(':').map(Number); if (h * 60 + m <= n.getHours() * 60 + n.getMinutes()) n.setDate(n.getDate() + 1); date = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; }
      FX.addReminder({ text, time, days: d === 'once' ? [] : d === 'daily' ? [0, 1, 2, 3, 4, 5, 6] : [+d], date });
      $('#jvRemText').value = ''; drawMem();
    };
    const brainSel = $('#jvBrain');
    brainSel.value = j.brain || '';
    $('#jvPrivate').onchange = (e) => { j.aiPrivate = e.target.checked; saveJ(); toast(j.aiPrivate ? 'Privat-Modus an: Persönliches bleibt auf dem PC' : 'Privat-Modus aus'); };
    brainSel.onchange = () => { j.brain = brainSel.value; saveJ(); toast(j.brain === 'local' ? 'Jarvis nutzt nur die festen Befehle' : 'Gehirn gespeichert'); };
    const field = (p) => (p === 'claude' ? 'apiKey' : p + 'Key');
    for (const p of ['groq', 'gemini', 'claude']) {
      $('#jvKey_' + p).onchange = (e) => { j[field(p)] = e.target.value.trim(); saveJ(); toast(j[field(p)] ? 'Schlüssel gespeichert' : 'Schlüssel entfernt'); };
    }
    content.querySelectorAll('[data-test]').forEach((b) => {
      b.onclick = async () => {
        const p = b.dataset.test, k = $('#jvKey_' + p).value.trim();
        if (!k) return toast('Bitte zuerst einen Schlüssel eintragen', true);
        b.disabled = true;
        try {
          await JV.testKey(p, k);
          j[field(p)] = k;
          if (!j.brain || j.brain === 'local') { j.brain = p; brainSel.value = p; }
          saveJ();
          toast('Schlüssel funktioniert! Jarvis nutzt jetzt ' + ({ groq: 'Groq', gemini: 'Gemini', claude: 'Claude' }[j.brain] || p) + '.');
        } catch (e) { toast('Schlüssel geht nicht: ' + e.message, true); }
        b.disabled = false;
      };
    });
  }


  if (tab === 'gaming') {
    $$('[data-gm]').forEach((el) => (el.onchange = () => { settings.gamemode[el.dataset.gm] = el.checked; saveSettings('gamemode'); }));
    $('#gmProfile').onchange = (e) => { settings.gamemode.profile = e.target.value; saveSettings('gamemode'); };
    $('#miniEdge').onchange = (e) => { settings.mini.edge = e.target.value; saveSettings('mini'); };
    $('#miniTry').onclick = () => { close(); FX.setMini(true); };
  }
  if (tab === 'soundpad') {
    const sp = settings.soundpad;
    const saveSp = () => { saveSettings('soundpad'); emit('soundpad'); };
    invoke('sound_devices').then((list) => {
      const sel = $('#spDev'); if (!sel) return;
      sel.innerHTML = '<option value="">Standard-Lautsprecher</option>' + (list || []).map((d) => `<option value="${esc(d)}" ${d === sp.device ? 'selected' : ''}>${esc(d)}</option>`).join('');
      if (sp.device && !(list || []).includes(sp.device)) sel.insertAdjacentHTML('beforeend', `<option value="${esc(sp.device)}" selected>${esc(sp.device)} (nicht gefunden)</option>`);
    }).catch(() => {});
    $('#spDev').onchange = (e) => { sp.device = e.target.value; saveSp(); };
    $('#spMon').onchange = (e) => { sp.monitor = e.target.checked; saveSp(); };
    $('#spVol').oninput = (e) => { sp.volume = +e.target.value; saveSp(); };
    $$('[data-sn]').forEach((el) => (el.onchange = () => { sp.sounds[+el.dataset.sn].name = el.value.trim() || 'Sound'; saveSp(); }));
    $$('[data-se]').forEach((el) => (el.onchange = () => { sp.sounds[+el.dataset.se].emoji = el.value.trim() || '🔊'; saveSp(); }));
    $$('[data-sp]').forEach((el) => (el.onclick = () => FX.playSound(sp.sounds[+el.dataset.sp])));
    $$('[data-sd]').forEach((el) => (el.onclick = async () => { const [x] = sp.sounds.splice(+el.dataset.sd, 1); await invoke('sound_delete', { file: x.file }).catch(() => {}); saveSp(); show('soundpad'); }));
    $('#spAdd').onchange = async (e) => {
      let n = 0;
      for (const f of e.target.files) {
        const ext = (f.name.split('.').pop() || '').toLowerCase();
        if (f.size > 15 * 1024 * 1024) { toast(`${f.name} ist zu groß (max. 15 MB)`, true); continue; }
        try {
          const id = uid();
          const file = await invoke('sound_save', new Uint8Array(await f.arrayBuffer()), { headers: { 'x-id': id, 'x-ext': ext } });
          sp.sounds.push({ id, file, name: f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 30), emoji: '🔊' });
          n++;
        } catch (err) { toast(`${f.name}: ${err}`, true); }
      }
      if (n) { saveSp(); toast(`${n} Sound${n > 1 ? 's' : ''} hinzugefügt`); }
      show('soundpad');
    };
    $$('[data-dk]').forEach((el) => (el.onkeydown = (e) => {
      if (e.key === 'Tab') return;
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Escape') { el.blur(); return; }
      if ((e.key === 'Backspace' || e.key === 'Delete') && !e.ctrlKey && !e.altKey && !e.shiftKey) { el.value = ''; }
      else { const c = comboFromEvent(e); if (!c) return; el.value = c; }
      settings.discordKeys[el.dataset.dk] = el.value; saveSettings('discordKeys');
    }));
    $$('[data-dkt]').forEach((el) => (el.onclick = async () => toast(String(await FX.discordAction(el.dataset.dkt)))));
  }
  if (tab === 'friends') {
    const f = settings.friends;
    const saveF = () => { saveSettings('friends'); friendsChanged(); };
    $('#frOn').onchange = (e) => {
      if (e.target.checked && !validCode($('#frCode').value)) { e.target.checked = false; return toast('Bitte zuerst einen Gruppen-Code erstellen oder einfügen', true); }
      if (e.target.checked && !settings.name) toast('Tipp: Trag unter „Allgemein“ deinen Namen ein, damit deine Freunde dich erkennen.');
      f.enabled = e.target.checked; saveF();
    };
    $('#frCode').onchange = (e) => {
      const c = e.target.value.trim().toUpperCase();
      if (c && !validCode(c)) return toast('Der Code sieht falsch aus. Er beginnt mit HSF-', true);
      f.code = c; e.target.value = c; saveF(); toast(c ? 'Code gespeichert' : 'Code entfernt');
    };
    $('#frNew').onclick = () => { f.code = newCode(); $('#frCode').value = f.code; saveF(); toast('Neuer Code erstellt. Jetzt kopieren und an deine Freunde schicken.'); };
    $('#frCopy').onclick = async () => { if (!f.code) return toast('Noch kein Code', true); try { await navigator.clipboard.writeText(f.code); toast('Code kopiert'); } catch { $('#frCode').select(); } };
    $('#frNotify').onchange = (e) => { f.notify = e.target.checked; saveSettings('friends'); };
  }
  if (tab === 'focus') {
    $$('[data-fk]').forEach((el) => (el.onchange = () => { settings.focus[el.dataset.fk] = el.checked; saveSettings('focus'); }));
  }

  if (tab === 'gallery') {
    const g = settings.gallery;
    $$('[data-gd]').forEach((el) => (el.onchange = () => { g.dirs[+el.dataset.gd] = el.value.trim(); saveSettings('gallery'); }));
    $$('[data-gddel]').forEach((el) => (el.onclick = () => { g.dirs.splice(+el.dataset.gddel, 1); saveSettings('gallery'); show('gallery'); }));
    $('#gdAdd').onclick = () => { const v = $('#gdNew').value.trim().replace(/^"|"$/g, ''); if (!v) return; g.dirs.push(v); saveSettings('gallery'); show('gallery'); toast('Ordner hinzugefügt. Im Widget auf Aktualisieren klicken.'); };
  }

  if (tab === 'design') {
    $$('[data-accent]').forEach((el) => (el.onclick = () => { settings.accent = el.dataset.accent; changed('accent'); show('design'); }));
    $('#accentPick').oninput = (e) => { settings.accent = e.target.value; changed('accent'); };
    $('#accentPick').onchange = () => show('design');
    $$('[data-bg]').forEach((el) => (el.onclick = () => { settings.background = el.dataset.bg; changed('background'); show('design'); }));
    $$('[data-design-pick]').forEach((el) => (el.onclick = () => { settings.design = el.dataset.designPick; changed('design'); show('design'); toast(settings.design === 'pro' ? 'Hauptdesign: HomescreenPro' : 'Hauptdesign: Homescreen'); }));
    $$('[data-pro-scene]').forEach((el) => (el.onchange = () => { settings.pro.scenes[el.dataset.proScene] = el.checked; changed('pro'); }));
    const pl = $('#proLogos'); if (pl) pl.onchange = () => { settings.pro.logos = pl.checked; changed('pro'); };
    const pb = $('#proBday'); if (pb) pb.onchange = () => { const m = pb.value.match(/^\d{4}-(\d\d-\d\d)$/); settings.pro.birthday = m ? m[1] : ''; changed('pro'); };
    $$('[data-shell-pick]').forEach((el) => (el.onclick = () => { settings.shell = el.dataset.shellPick; changed('shell'); show('design'); toast(`Layout: ${SHELLS[settings.shell].name}`); }));
    $$('[data-theme-pick]').forEach((el) => (el.onclick = () => { settings.theme = el.dataset.themePick; changed('theme'); show('design'); toast(`Design: ${THEMES[settings.theme].name}`); }));
  }

  if (tab === 'effects') {
    $$('[data-effect]').forEach((el) => (el.onclick = () => { settings.effect = el.dataset.effect; changed('effect'); show('effects'); }));
  }

  if (tab === 'weather') {
    const go = async () => {
      const q = $('#citySearch').value.trim(); if (!q) return;
      const box = $('#geoResults'); box.innerHTML = '<div class="empty">Suche …</div>';
      try {
        const res = await searchCity(q);
        box.innerHTML = res.length ? res.map((r, i) => `<button data-geo="${i}"><b>${esc(r.name)}</b> <span style="color:var(--muted)">${esc([r.admin1, r.country].filter(Boolean).join(', '))}</span></button>`).join('') : '<div class="empty">Nichts gefunden</div>';
        box.querySelectorAll('[data-geo]').forEach((b) => (b.onclick = () => {
          const r = res[+b.dataset.geo];
          settings.weather = { city: r.name, region: r.admin1 || r.country || '', lat: r.latitude, lon: r.longitude };
          saveSettings('weather'); loadWeather(); toast('Ort gespeichert: ' + r.name); show('weather');
        }));
      } catch { box.innerHTML = '<div class="empty">Suche fehlgeschlagen (Internet?)</div>'; }
    };
    $('#cityGo').onclick = go;
    $('#citySearch').onkeydown = (e) => { if (e.key === 'Enter') go(); };
  }

  if (tab === 'games') {
    $('#logoReset').onclick = async () => { await resetLogos(); toast('Logos werden neu geladen'); };
    const was = {}; // Steam-Daten vor dem ersten Tippen im Ziel-Feld (Tippfehler korrigiert: alles wiederherstellen)
    $$('[data-g]').forEach((el) => (el.oninput = () => {
      const i = +el.dataset.g, g = settings.games[i];
      g[el.dataset.f] = el.value;
      // Ziel auf ein anderes Spiel geändert: Steam-ID und Bild des alten Spiels nicht weiter verwenden,
      // bei automatisch importierten Spielen auch nicht dessen .exe
      if (el.dataset.f === 'target' && (g.steam || was[i])) {
        const w = (was[i] ??= { steam: g.steam, image: g.image, process: g.process });
        const pf = $(`[data-g="${i}"][data-f="process"]`);
        if (el.value.trim() === `steam://rungameid/${w.steam}`) {
          if (!g.steam) {
            g.steam = w.steam; g.image ||= w.image;
            if (g.auto && !g.process) { g.process = w.process; if (pf) pf.value = w.process || ''; }
          }
        } else if (g.steam) {
          if (String(g.image || '').includes(`/apps/${g.steam}/`)) g.image = '';
          if (g.auto) { g.process = ''; if (pf) pf.value = ''; }
          delete g.steam;
        }
      }
      saveSettings('games'); window.dispatchEvent(new Event('games-changed'));
    }));
    $$('[data-gdel]').forEach((el) => (el.onclick = () => {
      const g = settings.games[+el.dataset.gdel];
      if (g?.steam && !settings.steam.hidden.includes(g.steam)) settings.steam.hidden.push(g.steam);
      settings.games.splice(+el.dataset.gdel, 1); saveSettings('games'); window.dispatchEvent(new Event('games-changed')); show('games');
    }));
    $('#addPreset').onclick = () => {
      const v = $('#preset').value; if (v === '') return toast('Bitte zuerst eine Vorlage auswählen', true);
      settings.games.push({ id: uid(), ...PRESETS[+v] }); saveSettings('games'); window.dispatchEvent(new Event('games-changed')); show('games');
    };
    $('#steamAuto').onchange = (e) => { settings.steam.auto = e.target.checked; saveSettings('steam'); if (e.target.checked) $('#steamNow').click(); };
    $('#steamDir').onchange = (e) => { settings.steam.dir = e.target.value.trim(); saveSettings('steam'); };
    $('#steamNow').onclick = async () => {
      try {
        const r = await syncSteam();
        toast(`${r.count} Steam-Spiele gefunden${r.added ? `, ${r.added} neu hinzugefügt` : ''}${r.removed ? `, ${r.removed} entfernt` : ''}`);
        show('games');
      } catch (e) { toast(String(e).includes('STEAM_NOT_FOUND') ? 'Steam nicht gefunden. Bitte den Steam-Ordner eintragen.' : 'Steam konnte nicht gelesen werden', true); }
    };
    const uh = $('#steamUnhide');
    if (uh) uh.onclick = () => { settings.steam.hidden = []; saveSettings('steam'); $('#steamNow').click(); };
    $('#addEmpty').onclick = () => {
      settings.games.push({ id: uid(), name: 'Neues Spiel', icon: '🎮', color: '#6366f1', target: '', args: '', process: '' });
      saveSettings('games'); window.dispatchEvent(new Event('games-changed')); show('games');
    };
  }

  if (tab === 'calendar') {
    $$('[data-ics]').forEach((el) => (el.onchange = () => { settings.icsUrls[+el.dataset.ics] = el.value.trim(); saveSettings('ics'); loadIcs(); }));
    $$('[data-icsdel]').forEach((el) => (el.onclick = () => { settings.icsUrls.splice(+el.dataset.icsdel, 1); saveSettings('ics'); loadIcs(); show('calendar'); }));
    $('#icsAdd').onclick = () => {
      const v = $('#icsNew').value.trim(); if (!v) return;
      settings.icsUrls.push(v); saveSettings('ics'); loadIcs().then((bad) => (bad.includes(v) ? toast('Kalender konnte nicht geladen werden. Bitte die „Privatadresse im iCal-Format“ verwenden.', true) : toast('Kalender geladen'))); show('calendar');
    };
  }

  if (tab === 'discord') {
    const inp = content.querySelector('[data-text="discordServer"]');
    inp.onchange = () => refreshDiscord();
    $('#spId').onchange = (e) => { settings.spotify.clientId = e.target.value.trim(); saveSettings('spotify'); };
    const on = $('#spOn');
    if (on) on.onclick = async () => {
      settings.spotify.clientId = $('#spId').value.trim(); saveSettings('spotify');
      if (!settings.spotify.clientId) return toast('Bitte zuerst die Client-ID eintragen (Anleitung unten)', true);
      if (!isApp) return toast('Nur im Programm verfügbar');
      on.disabled = true; on.textContent = 'Bitte im Browser anmelden …';
      try { await SP.connect(); toast('Spotify ist verbunden!'); window.dispatchEvent(new Event('spotify-changed')); }
      catch (e) {
        const m = String(e.message || e);
        toast(m.includes('TIMEOUT') ? 'Anmeldung hat zu lange gedauert, bitte nochmal'
          : m.includes('CANCELLED') ? 'Alter Anmeldeversuch beendet'
          : m.includes('PORT_BUSY') ? 'Die Anschlüsse 8898 bis 8900 sind von einem anderen Programm belegt. PC neu starten und nochmal versuchen.'
          : /redirect|INVALID_CLIENT/i.test(m) ? 'Spotify kennt diese Rückleitungs-Adresse nicht. Bitte alle drei Redirect URIs aus der Anleitung in deiner Spotify-App eintragen.'
          : 'Verbinden fehlgeschlagen: ' + m, true);
      }
      show('discord');
    };
    const off = $('#spOff');
    if (off) off.onclick = () => { SP.disconnect(); window.dispatchEvent(new Event('spotify-changed')); show('discord'); };
    $$('[data-spn]').forEach((el) => (el.onchange = () => { settings.spotify.pinned[+el.dataset.spn].name = el.value.trim(); saveSettings('spotify'); window.dispatchEvent(new Event('spotify-changed')); }));
    $$('[data-spdel]').forEach((el) => (el.onclick = () => { settings.spotify.pinned.splice(+el.dataset.spdel, 1); saveSettings('spotify'); window.dispatchEvent(new Event('spotify-changed')); show('discord'); }));
    $('#spAdd').onclick = () => {
      const uri = SP.toUri($('#spLink').value);
      if (!uri) return toast('Link nicht erkannt. In Spotify: Rechtsklick auf die Playlist → Teilen → Link kopieren.', true);
      settings.spotify.pinned.push({ uri, name: $('#spName').value.trim() || 'Playlist' });
      saveSettings('spotify'); window.dispatchEvent(new Event('spotify-changed')); show('discord');
    };
  }

  if (tab === 'design') {
    $('#bgFile').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      if (f.size > 300 * 1024 * 1024) return toast('Datei ist zu groß (max. 300 MB)', true);
      try { await saveBgFile(f); settings.bg = { ...settings.bg, mode: 'file', url: '' }; saveSettings('bg'); applyBackground(); toast('Hintergrund gesetzt'); show('design'); }
      catch { toast('Datei konnte nicht gespeichert werden', true); }
    };
    const off = $('#bgOff'); if (off) off.onclick = () => { settings.bg = { ...settings.bg, mode: 'none', url: '' }; saveSettings('bg'); applyBackground(); show('design'); };
    $('#bgUrl').onchange = (e) => { const v = e.target.value.trim(); settings.bg = { ...settings.bg, mode: v ? 'url' : 'none', url: v }; saveSettings('bg'); applyBackground(); };
    $('#bgDim').oninput = (e) => { settings.bg.dim = +e.target.value; saveSettings('bg'); const d = document.querySelector('#bgMedia .dim'); if (d) d.style.opacity = settings.bg.dim / 100; };
  }

  if (tab === 'league') {
    $('#logUrl').onchange = (e) => {
      const p = parseProfileUrl(e.target.value.trim());
      if (!p) return toast('Link nicht erkannt. Bitte den ganzen Link von League of Graphs einfügen.', true);
      $('#riotId').value = p.riotId; $('#riotRegion').value = p.region;
      settings.riot.riotId = p.riotId; settings.riot.region = p.region; saveSettings('riot');
      toast('Übernommen: ' + p.riotId);
    };
    $('#riotSave').onclick = () => {
      settings.riot = { riotId: $('#riotId').value.trim(), region: $('#riotRegion').value, apiKey: $('#riotKey').value.trim(), installDir: $('#riotDir').value.trim() };
      saveSettings('riot'); loadLeague(); toast('Gespeichert, Daten werden geladen …');
    };
  }

  if (tab === 'streams') {
    $$('[data-st]').forEach((el) => (el.onchange = () => { settings.streamers[+el.dataset.st] = el.value.trim(); saveSettings('streams'); loadStreams(); }));
    $$('[data-stdel]').forEach((el) => (el.onclick = () => { settings.streamers.splice(+el.dataset.stdel, 1); saveSettings('streams'); loadStreams(); show('streams'); }));
    const add = () => { const v = $('#stNew').value.trim(); if (!v) return; settings.streamers.push(v); saveSettings('streams'); loadStreams(); show('streams'); };
    $('#stAdd').onclick = add;
    $('#stNew').onkeydown = (e) => { if (e.key === 'Enter') add(); };
  }

  if (tab === 'updates') {
    invoke('app_version').then((v) => ($('#appVer').textContent = v || '–'));
    $('#updNow').onclick = async () => {
      if (!isApp) return toast('Nur im Programm verfügbar');
      const v = await window.__checkForUpdate?.(true);
      if (v) close();
    };
  }

  if (tab === 'backup') {
    $('#dsCopy').onclick = async () => {
      const code = exportDesign();
      try { await navigator.clipboard.writeText(code); toast('Design-Code kopiert! Einfach an Freunde schicken.'); }
      catch { $('#dsCode').value = code; $('#dsCode').select(); toast('Code steht im Feld unten, bitte mit Strg + C kopieren'); }
    };
    $('#dsFile').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([exportDesign()], { type: 'text/plain' }));
      a.download = 'mein-homescreen-design.hsdesign';
      a.click(); toast('Design-Datei im Downloads-Ordner gespeichert');
    };
    const applyCode = (code) => {
      try { const d = parseDesign(code); applyDesign(d, { background: Object.keys(BACKGROUNDS), effect: Object.keys(EFFECTS), theme: Object.keys(THEMES), shell: Object.keys(SHELLS) }); toast('Design übernommen'); setTimeout(() => location.reload(), 600); }
      catch (e) { toast('Code ungültig: ' + e.message, true); }
    };
    $('#dsApply').onclick = () => applyCode($('#dsCode').value);
    $('#dsImp').onchange = async (e) => { const f = e.target.files[0]; if (f) applyCode(await f.text()); };
    $('#bkAuto').onchange = (e) => { settings.backup.auto = e.target.checked; saveSettings('backup'); };
    $('#bkKeys').onchange = (e) => { settings.backup.withKeys = e.target.checked; saveSettings('backup'); toast(e.target.checked ? 'Schlüssel kommen ab jetzt mit in die Sicherung. Datei nicht weitergeben!' : 'Sicherungen enthalten ab jetzt keine Schlüssel mehr'); };
    $('#bkDir').onchange = (e) => { settings.backup.dir = e.target.value.trim(); saveSettings('backup'); drawBk(); };
    const bkDir = async () => settings.backup.dir || (await invoke('backup_default_dir').catch(() => ''));
    const drawBk = async () => {
      const list = await invoke('backup_list', { dir: settings.backup.dir || '' }).catch(() => []);
      const el = $('#bkList'); if (!el) return;
      el.innerHTML = (list || []).slice(0, 12).map((b, i) => `<div class="mem-item"><span>${esc(new Date(b.modified).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }))} <small class="muted">${b.name.startsWith('auto') ? 'automatisch' : 'manuell'} · ${Math.max(1, Math.round(b.size / 1024))} KB</small></span><button class="btn small" data-bk="${i}">${icon('upload')} Wiederherstellen</button></div>`).join('');
      el.querySelectorAll('[data-bk]').forEach((b) => {
        b.onclick = async () => {
          if (!b.dataset.armed) { b.dataset.armed = 1; b.textContent = 'Sicher? Nochmal klicken'; return; }
          try { importAll(await invoke('backup_read', { path: list[+b.dataset.bk].path })); } catch (e) { toast('Wiederherstellen fehlgeschlagen: ' + (e?.message || e), true); }
        };
      });
    };
    if (isApp) drawBk();
    $('#bkNow').onclick = async () => {
      try { const p = await FX.backupNow(false); toast('Gesichert: ' + p); const l = $('#bkLast'); if (l) l.textContent = bkLastText(); drawBk(); } catch (e) { toast('Sicherung fehlgeschlagen: ' + e, true); }
    };
    $('#bkOpen').onclick = async () => { const d = await bkDir(); invoke('open_folder', { path: d }).catch(() => toast('Ordner gibt es noch nicht. Erst einmal sichern.', true)); };
    $('#exp').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([exportAll()], { type: 'application/json' }));
      a.download = `homescreen-sicherung-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      toast('Sicherung im Downloads-Ordner gespeichert');
    };
    $('#imp').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { importAll(await f.text()); } catch (err) { toast(err instanceof SyntaxError ? 'Datei konnte nicht gelesen werden' : err.message, true); }
    };
    const rs = $('#reset');
    rs.onclick = () => {
      if (rs.dataset.armed) return resetSettings();
      rs.dataset.armed = '1'; rs.textContent = 'Wirklich? Nochmal klicken';
    };
  }

  if (tab === 'perf') {
    $('#pfHidden').onchange = (e) => { settings.perf.pauseHidden = e.target.checked; changed('perf'); };
    $('#pfLow').onchange = (e) => { settings.perf.lowPower = e.target.checked; changed('perf'); toast(e.target.checked ? 'Stromspar-Modus an' : 'Stromspar-Modus aus'); };
  }

  if (tab === 'routines') {
    const save = () => saveSettings('routines');
    $$('[data-ri]').forEach((box) => {
      const r = settings.routines[+box.dataset.ri];
      box.querySelectorAll('[data-rf]').forEach((el) => (el.oninput = () => { r[el.dataset.rf] = el.value; if (el.dataset.rf === 'time') r.last = ''; save(); }));
      box.querySelectorAll('[data-rday]').forEach((el) => (el.onclick = () => {
        const d = +el.dataset.rday; r.days = r.days || [];
        r.days = r.days.includes(d) ? r.days.filter((x) => x !== d) : [...r.days, d];
        save(); el.classList.toggle('on');
      }));
    });
    $$('[data-rdel]').forEach((el) => (el.onclick = () => { settings.routines.splice(+el.dataset.rdel, 1); save(); show('routines'); }));
    $$('[data-rtest]').forEach((el) => (el.onclick = () => { close(); JV.runRoutine(settings.routines[+el.dataset.rtest]); }));
    $('#rtAdd').onclick = () => { settings.routines.push({ id: uid(), name: '', phrases: '', steps: '', time: '', days: [], last: '' }); save(); show('routines'); content.querySelector('.rt-box:last-of-type [data-rf="name"]')?.focus(); };
  }

  if (tab === 'study') {
    const st = settings.study;
    const save = () => { saveSettings('study'); emit('study'); };
    $$('[data-sc]').forEach((el) => (el.onchange = () => { st.subjects[+el.dataset.sc].color = el.value; save(); }));
    $$('[data-sn]').forEach((el) => (el.oninput = () => { st.subjects[+el.dataset.sn].name = el.value.trim(); save(); }));
    $$('[data-sdel]').forEach((el) => (el.onclick = () => {
      const s = st.subjects[+el.dataset.sdel];
      st.subjects.splice(+el.dataset.sdel, 1);
      st.tasks.forEach((t) => { if (t.subj === s.id) t.subj = ''; });
      save(); show('study');
    }));
    const add = () => { const v = $('#subNew').value.trim(); if (!v) return; st.subjects.push({ id: uid(), name: v, color: D14.SUB_COLORS[st.subjects.length % D14.SUB_COLORS.length] }); save(); show('study'); };
    $('#subAdd').onclick = add;
    $('#subNew').onkeydown = (e) => { if (e.key === 'Enter') add(); };
    $('#stBrief').onchange = (e) => { st.brief = e.target.checked; save(); };
    $('#stClean').onclick = () => { st.tasks = st.tasks.filter((t) => !t.done); save(); show('study'); toast('Erledigte Aufgaben entfernt'); };
  }

  if (tab === 'status') {
    const bindRows = () => {
      content.querySelectorAll('[data-fix]').forEach((b) => (b.onclick = () => show(b.dataset.fix)));
      content.querySelectorAll('[data-retry]').forEach((b) => (b.onclick = async () => {
        b.disabled = true; b.innerHTML = `${icon('refresh')} Prüfe …`;
        try { await RETRY[b.dataset.retry]?.(); } catch (e) { D14.logError(b.closest('.hs-row').querySelector('b').textContent, e); }
        setTimeout(() => { if (current !== 'status') return; $('#statList').innerHTML = statusRows().map(statusRow).join(''); bindRows(); }, 1200);
      }));
    };
    bindRows();
    const ec = $('#errCopy');
    if (ec) ec.onclick = () => { navigator.clipboard.writeText(D14.errors.map((e) => `${new Date(e.t).toLocaleString('de-DE')} [${e.where}] ${e.msg}`).join('\n')).then(() => toast('Fehlerliste kopiert')); };
    const ex = $('#errClear');
    if (ex) ex.onclick = () => { D14.errors.length = 0; show('status'); };
  }
}

export function prettyKey(acc) {
  return (acc || '').split('+').map((k) => ({ Ctrl: 'Strg', Shift: 'Umschalt', Super: 'Win', Alt: 'Alt', Equal: 'Plus', Minus: '-', Comma: ',', Period: '.' }[k] || k)).join(' + ');
}
