// Version 1.3: Game-Modus, Mini-Modus, Erinnerungen, Morgen-Briefing, Discord-Befehle,
// Sound-Pad und automatische Sicherung.
// Vanguard-sicher: Spiele werden nur ueber die Prozessliste (Toolhelp-Snapshot) erkannt.
import { invoke, isApp } from './api.js';
import { settings, saveSettings, exportAll, uid } from './store.js';
import { state, on, emit, dayKey, pad, isLauncher } from './data.js';
import { pauseEffects } from './effects.js';
import { toast } from './ui.js';
import { icon } from './icons.js';
import { esc } from './widgets.js';
import * as JV from './jarvis.js';
import { publishStatus } from './friends.js';
import { birthdaysOn, nextBirthday, logError } from './data14.js';

let ctx = { profile: () => false };

// ---------------------------------------------------------------- Game-Modus
let gaming = null; // { id, name, since, before: { profile, mini } }

export const currentGame = () => gaming;

function runningGame() {
  // Launcher (Steam, Epic, Discord, Spotify) zaehlen nicht als Spiel
  return settings.games.find((g) => state.running[g.id] && !isLauncher(g));
}

async function checkGame() {
  const g = runningGame();
  if (g && !gaming) await enterGame(g);
  else if (!g && gaming && !gaming.manual) await leaveGame();
  else if (g && gaming && g.id !== gaming.id) { gaming.id = g.id; gaming.name = g.name; publishStatus(g.name); emit('gamemode'); }
}

export async function enterGame(g, manual = false) {
  const gm = settings.gamemode;
  gaming = { id: g?.id || 'manual', name: g?.name || 'Spiel', since: Date.now(), manual, before: { profile: settings.activeProfile, mini: miniOn } };
  publishStatus(gaming.name);
  if (gm.enabled || manual) {
    if (gm.calm) { pauseEffects(true); document.body.classList.add('calm'); }
    if (gm.pausePolls) state.gaming = true;
    if (gm.profile) ctx.profile(gm.profile);
    if (gm.startDiscord && !state.discord.running) invoke('launch', { target: 'discord://', args: '' }).catch(() => {});
    if (gm.startSpotify && !state.media?.app?.toLowerCase().includes('spotify')) invoke('launch', { target: 'spotify:', args: '' }).catch(() => {});
    if (gm.mini && !miniOn) setMini(true);
    toast(`Game-Modus an: ${gaming.name}. Viel Spaß!`);
  }
  emit('gamemode');
}

export async function leaveGame() {
  if (!gaming) return;
  const before = gaming.before;
  const name = gaming.name;
  gaming = null;
  publishStatus('');
  pauseEffects(false);
  document.body.classList.remove('calm');
  state.gaming = false;
  if (settings.gamemode.profile && before.profile && before.profile !== settings.activeProfile) ctx.profile(settings.profiles.find((p) => p.id === before.profile)?.name || '');
  if (miniOn && !before.mini) setMini(false);
  if (settings.gamemode.enabled) toast(`Game-Modus aus. ${name} ist beendet.`);
  emit('gamemode');
}

// ---------------------------------------------------------------- Mini-Modus
let miniOn = false;
export const isMini = () => miniOn;

export async function setMini(on) {
  miniOn = !!on;
  document.body.classList.toggle('mini', miniOn);
  if (miniOn) renderMiniBar();
  if (isApp) {
    await invoke('mini_mode', { on: miniOn, bottom: settings.mini.edge === 'bottom', height: 44 }).catch(() => {});
    if (!miniOn) await invoke('set_fullscreen', { fullscreen: settings.fullscreen }).catch(() => {});
  }
  emit('mini');
}

let miniBar;
function renderMiniBar() {
  if (!miniBar) {
    miniBar = document.createElement('div');
    miniBar.id = 'miniBar';
    miniBar.className = 'mini-bar';
    document.body.appendChild(miniBar);
    const upd = () => miniOn && drawMini();
    on('stats', upd); on('media', upd); on('tick', upd); on('gamemode', upd); on('friends', upd);
  }
  miniBar.innerHTML = `
    <div class="mb-sec mb-time"><b id="mbTime"></b><small id="mbDate"></small></div>
    <div class="mb-sec mb-media">${icon('music')}<span id="mbTrack">–</span>
      <button class="icon-btn" data-mb="prev">${icon('prev')}</button><button class="icon-btn" data-mb="toggle" id="mbPlay">${icon('play')}</button><button class="icon-btn" data-mb="next">${icon('next')}</button></div>
    <div class="mb-sec mb-stats"><span>CPU <b id="mbCpu">–</b></span><span>RAM <b id="mbRam">–</b></span><span>GPU <b id="mbGpu">–</b></span></div>
    <div class="mb-sec mb-game" id="mbGame"></div>
    <div class="mb-sec mb-right"><button class="icon-btn" id="mbJarvis" title="Jarvis fragen">${icon('mic')}</button><button class="icon-btn" id="mbExpand" title="Homescreen groß anzeigen">${icon('maximize')}</button></div>`;
  miniBar.querySelectorAll('[data-mb]').forEach((b) => (b.onclick = async () => { const { mediaControl } = await import('./data.js'); mediaControl(b.dataset.mb); }));
  miniBar.querySelector('#mbExpand').onclick = () => setMini(false);
  miniBar.querySelector('#mbJarvis').onclick = () => JV.converse({ greet: false });
  drawMini();
}

function drawMini() {
  const $ = (id) => miniBar.querySelector('#' + id);
  const now = new Date();
  $('mbTime').textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  $('mbDate').textContent = now.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' });
  const m = state.media;
  $('mbTrack').textContent = m?.title ? `${m.title}${m.artist ? ' · ' + m.artist : ''}` : 'Keine Musik';
  $('mbPlay').innerHTML = icon(m?.playing ? 'pause' : 'play');
  const s = state.stats;
  if (s) {
    $('mbCpu').textContent = Math.round(s.cpu) + ' %';
    $('mbRam').textContent = Math.round((s.ram_used / s.ram_total) * 100) + ' %';
    $('mbGpu').textContent = s.gpu == null ? '–' : Math.round(s.gpu) + ' %';
  }
  const g = gaming;
  $('mbGame').innerHTML = g ? `${icon('gamepad')} ${esc(g.name)} <small>${Math.max(1, Math.round((Date.now() - g.since) / 60000))} Min</small>` : '';
}

// ---------------------------------------------------------------- Erinnerungen
export const WEEKDAYS = ['sonntag', 'montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag'];

/** Neue Erinnerung: days = Wochentage 0-6 (wiederholt) oder date = 'JJJJ-MM-TT' (einmalig) */
export function addReminder({ text, time = '18:00', days = [], date = '' }) {
  const r = { id: uid(), text: String(text).trim(), time, days, date, last: '' };
  settings.reminders.push(r);
  saveSettings('reminders');
  return r;
}
export function reminderText(r) {
  const when = r.days?.length ? (r.days.length === 7 ? 'täglich' : 'jeden ' + r.days.map((d) => WEEKDAYS[d][0].toUpperCase() + WEEKDAYS[d].slice(1)).join(', '))
    : r.date === dayKey(new Date()) ? 'heute' : new Date(r.date + 'T12:00').toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
  const [h, m] = r.time.split(':').map(Number);
  return `${when} um ${h} Uhr${m ? ' ' + m : ''}: ${r.text}`;
}
export function remindersOn(day) {
  const k = dayKey(day), wd = day.getDay();
  return settings.reminders.filter((r) => (r.days?.length ? r.days.includes(wd) : r.date === k)).sort((a, b) => a.time.localeCompare(b.time));
}

function checkReminders() {
  const now = new Date();
  const hhmm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const k = dayKey(now);
  let changed = false;
  for (const r of remindersOn(now)) {
    if (r.time <= hhmm && r.last !== k) {
      r.last = k; changed = true;
      // Nur melden, wenn die Uhrzeit hoechstens 10 Minuten her ist (PC war sonst aus)
      const [h, m] = r.time.split(':').map(Number);
      if ((now - new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m)) / 60000 <= 10) {
        toast('Erinnerung: ' + r.text);
        JV.announce(`Eine Erinnerung: ${r.text}.`);
      }
    }
  }
  // Abgelaufene einmalige Erinnerungen aufraeumen
  const before = settings.reminders.length;
  settings.reminders = settings.reminders.filter((r) => r.days?.length || !r.date || r.date >= k);
  if (changed || before !== settings.reminders.length) saveSettings('reminders');
  checkRoutines(now, hhmm, k);
}

// ---------------------------------------------------------------- Routinen mit Uhrzeit
function checkRoutines(now, hhmm, k) {
  let changed = false;
  for (const r of settings.routines) {
    if (!/^\d\d:\d\d$/.test(r.time || '') || r.last === k || r.time > hhmm) continue;
    if (r.days?.length && !r.days.includes(now.getDay())) continue;
    r.last = k; changed = true;
    const [h, m] = r.time.split(':').map(Number);
    if ((now - new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m)) / 60000 <= 10) JV.runRoutine(r).catch((e) => logError('Routine ' + r.name, e));
  }
  if (changed) saveSettings('routines');
}

// ---------------------------------------------------------------- Geburtstage
async function checkBirthdays() {
  const now = new Date();
  const k = dayKey(now);
  const h = now.getHours();
  const idle = isApp ? await invoke('idle_seconds').catch(() => 0) : 0;
  if (idle > 300) return;
  // Am Tag selbst (das Morgen-Briefing sagt es schon an, dann nur noch als Hinweis)
  if (settings.birthdayLast !== k && h >= 7) {
    const list = birthdaysOn(now);
    settings.birthdayLast = k; saveSettings('birthdayLast');
    if (list.length) {
      const txt = list.map((b) => { const a = nextBirthday(b).age; return `${b.name}${a ? ` (${a})` : ''}`; }).join(' und ');
      toast(`🎂 Heute hat ${txt} Geburtstag!`);
      if (settings.jarvis.enabled && settings.briefing.lastDay !== k) JV.announce(`Heute hat ${txt.replace(/ \((\d+)\)/g, ', der $1 wird,').replace(/,$/, '')} Geburtstag. Vergessen Sie nicht zu gratulieren.`);
    }
  }
  // Am Vorabend ab 18 Uhr
  if (settings.birthdayEve !== k && h >= 18) {
    const tm = new Date(now); tm.setDate(tm.getDate() + 1);
    const list = birthdaysOn(tm);
    settings.birthdayEve = k; saveSettings('birthdayEve');
    if (list.length) {
      const names = list.map((b) => b.name).join(' und ');
      toast(`🎂 Morgen hat ${names} Geburtstag`);
      if (settings.jarvis.enabled) JV.announce(`Kleiner Hinweis: Morgen hat ${names} Geburtstag.`);
    }
  }
}

// ---------------------------------------------------------------- Morgen-Briefing
async function checkBriefing() {
  const b = settings.briefing;
  const now = new Date();
  const k = dayKey(now);
  if (!b.enabled || b.lastDay === k || now.getHours() < 5 || now.getHours() >= 13) return;
  if (!settings.jarvis.enabled) return;
  // Erst wenn jemand am PC sitzt (Maus/Tastatur in den letzten 2 Minuten)
  const idle = isApp ? await invoke('idle_seconds').catch(() => 0) : 0;
  if (idle > 120) return;
  if (!state.weather) return; // Wetter abwarten
  b.lastDay = k; saveSettings('briefing');
  JV.briefing();
}

// ---------------------------------------------------------------- Discord
export async function discordAction(action) {
  const combo = settings.discordKeys[action];
  if (!state.discord.running) return 'Discord läuft gerade nicht.';
  if (!combo) return 'Dafür ist noch kein Tastenkürzel eingerichtet.';
  try {
    // Die Tasten gehen ans Fenster vorne, oft Homescreen selbst: dessen Kuerzel solange nicht ausloesen (keysInjected)
    state.keysBusy = true;
    try { await invoke('send_keys', { combo }); } finally { state.keysBusy = false; state.keysAt = Date.now(); }
    return { mute: 'Mikrofon in Discord umgeschaltet.', deafen: 'Discord-Ton umgeschaltet.', leave: 'Sprachkanal verlassen.' }[action];
  } catch (e) {
    return 'Das kann ich leider nicht. ' + e;
  }
}

// ---------------------------------------------------------------- Sound-Pad
export function soundDevices() {
  const sp = settings.soundpad;
  const list = [sp.device || ''];
  if (sp.device && sp.monitor) list.push('');
  return list;
}
export async function playSound(s) {
  if (!s) return false;
  try { await invoke('sound_play', { file: s.file, devices: soundDevices(), volume: settings.soundpad.volume }); return true; }
  catch (e) { toast('Sound: ' + e, true); return false; }
}
export function findSound(q) {
  const N = (x) => String(x).toLowerCase().replace(/[^a-z0-9äöüß]/g, '');
  const n = N(q);
  const list = settings.soundpad.sounds;
  return list.find((s) => N(s.name) === n) || list.find((s) => N(s.name).includes(n) || (n && n.includes(N(s.name))));
}

// ---------------------------------------------------------------- Sicherung
export async function backupNow(auto = false) {
  const b = settings.backup;
  const path = await invoke('backup_save', { dir: b.dir || '', content: exportAll(), auto, keep: b.keep || 10 });
  b.last = new Date().toISOString(); saveSettings('backup');
  return path;
}
async function autoBackup() {
  const b = settings.backup;
  if (!isApp || !b.auto) return;
  if (b.last && b.last.slice(0, 10) === new Date().toISOString().slice(0, 10)) return;
  try { await backupNow(true); } catch (e) { console.warn('Sicherung', e); }
}

// ---------------------------------------------------------------- Start
export function initFeatures(c) {
  ctx = { ...ctx, ...c };
  on('running', checkGame);
  const safe = (name, fn) => () => { try { const r = fn(); r?.catch?.((e) => logError(name, e)); } catch (e) { logError(name, e); } };
  setInterval(safe('Erinnerungen', checkReminders), 30 * 1000);
  setInterval(safe('Briefing', checkBriefing), 30 * 1000);
  setInterval(safe('Geburtstage', checkBirthdays), 5 * 60 * 1000);
  setTimeout(safe('Briefing', checkBriefing), 6000);
  setTimeout(safe('Geburtstage', checkBirthdays), 15000);
  setTimeout(autoBackup, 60 * 1000);
  setInterval(autoBackup, 3 * 3600 * 1000);
}
