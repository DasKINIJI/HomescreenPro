// Jarvis: Sprachassistent mit Aktivierungswort, Sprachausgabe und optionalem KI-Gehirn
// (Groq, Gemini oder Claude, siehe brain.js). Das Aktivierungswort wird lokal erkannt.
// Ist ein KI-Gehirn eingerichtet, geht nur der erkannte Satz als Text an den Anbieter;
// ohne (oder bei Ausfall) gelten die eingebauten Befehle in local().
import { icon } from './icons.js';
import { invoke, isApp, listen } from './api.js';
import { settings, saveSettings, onSettings, notes, saveNotes, todos, saveTodos, alarms, saveAlarms, uid, WIDGETS } from './store.js';
import { state, mediaControl, pollAudio, emit, keysInjected } from './data.js';
import { weatherInfo } from './widgets.js';
import { voiceTimer, voicePomodoro, stopVoiceTimer } from './widgets2.js';
import { setFocus } from './focus.js';
import * as SP from './spotify.js';
import { toast } from './ui.js';
import { think, activeBrain, keyOf, testKey as testBrainKey } from './brain.js';
import * as FX from './features.js';
import { friendsSummary } from './friends.js';
import { eventsOn, dayKey } from './data.js';
import * as D14 from './data14.js';

const J = () => settings.jarvis;
let ctx = { open: async () => null, profile: () => false, page: () => false };
let busy = false, wakeOn = false, wakeErr = '';
const history = [];

// ---------------------------------------------------------------- Stimme
export function voices() {
  const all = window.speechSynthesis?.getVoices?.() || [];
  return all.filter((v) => v.lang?.toLowerCase().startsWith('de')).concat(all.filter((v) => !v.lang?.toLowerCase().startsWith('de')));
}
function pickVoice() {
  const list = voices();
  return list.find((v) => v.name === J().voice)
    || list.find((v) => /^de/i.test(v.lang) && /conrad|killian|stefan|florian|ralf|male/i.test(v.name))
    || list.find((v) => /^de/i.test(v.lang)) || list[0] || null;
}
// Lokale KI-Sprachengine (Spracherkennung + natuerliche Stimmen), falls installiert
export const eng = { engine: false, asr: false, voices: [], error: '' };
export async function refreshEngine() {
  try {
    const s = await invoke('speech_status');
    Object.assign(eng, { engine: s.engine, asr: s.asr, voices: s.voices, error: s.engine_error, asrMb: s.asr_mb });
  } catch { /* alte Version */ }
  return eng;
}
const useAI = () => isApp && eng.engine && eng.asr;
/** Welche Piper-Stimme gilt? '' = Windows-Stimme */
export function piperVoice() {
  const v = J().voice || '';
  const inst = eng.voices.filter((x) => x.installed);
  if (v.startsWith('piper:')) return inst.find((x) => 'piper:' + x.id === v)?.id || '';
  if (!v) return inst.find((x) => x.id === 'thorsten-high')?.id || inst[0]?.id || '';
  return '';
}

let playing = null, ttsErr = '';
function stopAudio() {
  window.speechSynthesis?.cancel();
  if (isApp) invoke('speech_say_stop').catch(() => {});
  try { playing?.stop(); } catch { /* schon aus */ }
  playing = null;
}
const micPause = (p) => { if (!isApp) return; invoke(useAI() ? 'speech_pause' : 'wake_pause', { paused: p }).catch(() => {}); };

export async function speak(text, forceVoice) {
  if (!text) return;
  const pv = forceVoice ?? piperVoice();
  if (pv && isApp && eng.engine) {
    try {
      // "Sir" spricht die deutsche Stimme sonst wie "Sier"
      const say = text.replace(/\bSir\b/g, 'Sör');
      // Abspielen direkt ueber Windows (unabhaengig von der Browser-Audio-Sperre)
      await invoke('speech_say', { text: say, voice: pv, speed: Math.max(0.6, Math.min(1.6, J().rate || 1)) });
      ttsErr = '';
      return;
    } catch (e) {
      console.warn('tts', e);
      if (String(e) !== ttsErr) { ttsErr = String(e); toast('Natürliche Stimme fehlgeschlagen, nutze Windows-Stimme: ' + ttsErr, true); }
    }
  }
  return speakWindows(text);
}
function speakWindows(text) {
  return new Promise((resolve) => {
    const s = window.speechSynthesis;
    if (!s || !text) return resolve();
    s.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const v = pickVoice();
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'de-DE';
    u.rate = J().rate || 1; u.pitch = J().pitch || 1;
    const done = () => { clearTimeout(t); resolve(); };
    const t = setTimeout(done, 3000 + text.length * 120);
    u.onend = done; u.onerror = done;
    s.speak(u);
  });
}

let actx;
function chime(up = true) {
  if (!J().chime) return;
  try {
    actx ||= new AudioContext();
    const t = actx.currentTime;
    [0, 0.09].forEach((d, i) => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = 'sine';
      o.frequency.value = up ? [880, 1320][i] : [1320, 880][i];
      g.gain.setValueAtTime(0, t + d);
      g.gain.linearRampToValueAtTime(0.12, t + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + d + 0.25);
      o.connect(g).connect(actx.destination);
      o.start(t + d); o.stop(t + d + 0.3);
    });
  } catch { /* kein Ton */ }
}

// ---------------------------------------------------------------- Anzeige
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const title = () => (J().title || '').trim();
const sir = (s) => (title() ? s.replace(/\{t\}/g, title()) : s.replace(/,? ?\{t\}/g, ''));

let ov;
function overlay(stage, said = '', answer = '') {
  if (!ov) {
    ov = document.createElement('div');
    ov.className = 'jv-ov';
    ov.onclick = (e) => { if (e.target.closest('[data-jx]')) cancel(); };
    document.body.appendChild(ov);
  }
  if (!stage) { ov.classList.remove('show'); return; }
  const label = { listen: 'Ich höre …', think: 'Einen Moment …', speak: J().wake || 'Jarvis' }[stage];
  ov.innerHTML = `<div class="jv-box ${stage}"><div class="jv-orb"><i></i><i></i><i></i></div>
    <div class="jv-txt"><b>${label}</b>${said ? `<small>„${esc(said)}“</small>` : ''}${answer ? `<p>${esc(answer)}</p>` : ''}</div>
    <button class="icon-btn" data-jx title="Abbrechen">${icon('x')}</button></div>`;
  ov.classList.add('show');
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function renderPill() {
  const b = document.getElementById('jarvisPill');
  if (!b) return;
  const on = J().enabled;
  b.className = 'jv-pill' + (on ? ' on' : '') + (on && wakeErr ? ' err' : '') + (busy ? ' busy' : '');
  b.innerHTML = `<span class="dot"></span><span class="jv-nm">${esc(J().wake || 'Jarvis')}</span>`;
  b.title = !on ? 'Sprachassistent ist aus. Klicken zum Einschalten.'
    : wakeErr ? 'Problem mit dem Mikrofon. Klicken für die Einstellungen.'
      : `Mikrofon aktiv: Sag „${J().wake}“. Klicken zum Ausschalten, Rechtsklick für einen Befehl ohne Aktivierungswort.`;
}

// ---------------------------------------------------------------- Aktivierungswort
function wakeWords() {
  const w = (J().wake || 'Jarvis').trim();
  return [w, 'Hey ' + w, 'Hallo ' + w, 'Okay ' + w, 'Hi ' + w];
}
export async function restartWake() {
  if (!isApp) { renderPill(); return; }
  await refreshEngine();
  if (J().enabled) {
    wakeErr = '';
    if (useAI()) {
      invoke('wake_stop').catch(() => {});
      invoke('speech_wake_start', { words: [(J().wake || 'Jarvis').trim()] }).catch((e) => { wakeErr = String(e); renderPill(); });
    } else {
      invoke('speech_stop').catch(() => {});
      // Empfindlichkeit 0..1 → noetige Sicherheit der Erkennung (hoch empfindlich = weniger streng)
      const minConf = 0.75 - (J().sens ?? 0.5) * 0.5;
      invoke('wake_start', { words: wakeWords(), minConf }).catch((e) => { wakeErr = String(e); });
    }
    wakeOn = true;
  } else if (wakeOn) {
    invoke('wake_stop').catch(() => {}); invoke('speech_stop').catch(() => {}); wakeOn = false;
  }
  renderPill();
}
const resumeWake = () => { if (isApp && J().enabled) micPause(false); };
/** Einmal zuhoeren (Mikrofon-Knopf): die installierte lokale Erkennung wie bei Jarvis; das Aktivierungswort pausiert so lange */
export async function listenOnce() {
  micPause(true);
  try { return String((useAI() ? await invoke('speech_listen', { timeoutMs: 8000, hotwords: hotwords() }) : await invoke('voice_listen')) || ''); }
  finally { if (!busy) resumeWake(); }
}

/** Woerter, die die Erkennung bevorzugt erkennen soll (Aktivierungswort, Spiele, Programme) */
function hotwords() {
  const names = [J().wake || 'Jarvis', ...settings.games.map((g) => g.name), ...(settings.shortcuts || []).map((x) => x.name)];
  return [...new Set(names.map((n) => String(n).replace(/[/\n]/g, ' ').trim()).filter((n) => n && n.length < 40))].slice(0, 80).join('/');
}

let cancelled = false;
function cancel() {
  cancelled = true;
  stopAudio();
  // Wartendes Zuhoeren sofort beenden, sonst bleibt das Mikrofon bis zum Zeitlimit belegt
  if (isApp) invoke('speech_listen_cancel').catch(() => {});
  overlay(null);
}

/** Ein Gespraech: zuhoeren, ausfuehren, antworten. */
export async function converse({ greet = true, command = '' } = {}) {
  if (busy) return;
  if (!isApp) { toast('Der Sprachassistent geht nur im Programm'); return; }
  busy = true; cancelled = false; renderPill();
  micPause(true);
  let text = (command || '').trim();
  try {
    chime(true);
    if (!text) {
      overlay('speak', '', '');
      if (greet) await speak(sir(pick(['Ja, {t}?', 'Zu Diensten, {t}.', 'Ich höre, {t}.', 'Was darf es sein, {t}?'])));
      if (cancelled) return;
      overlay('listen');
      try {
        text = useAI()
          ? await invoke('speech_listen', { timeoutMs: 8000, hotwords: hotwords() })
          : await invoke('voice_listen');
      } catch (e) { return listenError(e); }
    }
    text = String(text || '').trim().replace(/[.!?…]+$/, '');
    micPause(true); // Ab hier spricht nur Jarvis: nicht mithoeren (resumeWake schaltet am Ende wieder ein)
    if (cancelled) return;
    if (!text) { const m = sir('Ich habe leider nichts verstanden, {t}.'); overlay('speak', '', m); await speak(m); return; }
    overlay('think', text);
    // Mit KI-Gehirn versteht die KI den Satz; ohne (oder wenn sie ausfaellt) die eingebauten Befehle.
    const routine = D14.findRoutine(text);
    let answer = routine ? await runSteps(routine) : await ai(text);
    if (answer && typeof answer === 'object' && answer.error) answer = (await local(text)) ?? answer.error;
    if (answer == null) answer = (await local(text)) ?? 'Das kann ich leider nicht.';
    if (cancelled) return;
    if (answer && typeof answer === 'object' && answer.confirm) {
      // Mikrofon waehrend der Rueckfrage pausieren: sonst haelt die Erkennung Jarvis' eigene Frage fuer die Antwort
      micPause(true);
      overlay('speak', text, answer.confirm);
      await speak(answer.confirm);
      if (cancelled) return;
      overlay('listen');
      let yes = '';
      try { yes = String(useAI() ? await invoke('speech_listen', { timeoutMs: 6000 }) : await invoke('voice_listen')).toLowerCase(); } catch { /* nein */ }
      micPause(true); // die Antwort gleich nicht mithoeren
      // „Bitte nicht“, „Ok, lieber nicht“, „Sicher nicht“: ein Nein-Wort irgendwo im Satz bricht ab (nicht umkehrbar)
      const no = yes.split(/[^\p{L}]+/u).some((w) => /^(nicht|nein|nee|nö|no|nope|not|kein|keine|nie|niemals|stopp|stop|abbrechen|abbruch|warte)$/.test(w));
      answer = !no && /^\s*(ja|jawohl|jep|yes|mach|mach das|mach es|bestätigt|bestätige|ok|okay|sicher|klar|genau|bitte)\b/.test(yes) ? await answer.run() : 'Abgebrochen.';
      if (cancelled) return;
    }
    overlay('speak', text, answer);
    await speak(answer);
  } catch (e) {
    // Unerwarteter Fehler (z. B. abgelehnter Start): sagen statt haengen bleiben
    console.warn('jarvis', e);
    if (!cancelled) {
      const m = sir('Das hat leider nicht geklappt, {t}.');
      overlay('speak', text, m);
      await speak(m).catch(() => {});
    }
  } finally {
    busy = false; renderPill();
    chime(false);
    resumeWake();
    // Jede Antwort (auch "nichts verstanden" und Mikrofon-Fehler) blendet sich wieder aus
    if (!cancelled) setTimeout(() => { if (!busy) overlay(null); }, 1800);
  }
}

function listenError(e) {
  const err = String(e);
  const msg = err.includes('PRIVACY') ? 'Bitte in Windows die Online-Spracherkennung einschalten. Ich öffne die Einstellung.'
    : err.includes('MIC') ? 'Ich habe keinen Zugriff auf das Mikrofon. Bitte in den Windows-Datenschutz-Einstellungen erlauben.'
      : err.includes('LANG') ? 'Für deine Windows-Sprache ist keine Spracherkennung installiert.' : 'Die Spracherkennung ist fehlgeschlagen.';
  overlay('speak', '', msg);
  toast(msg, true);
  if (err.includes('PRIVACY')) invoke('launch', { target: 'ms-settings:privacy-speech', args: '' }).catch(() => {});
  if (err.includes('MIC')) invoke('launch', { target: 'ms-settings:privacy-microphone', args: '' }).catch(() => {});
  return speak(msg);
}

// ---------------------------------------------------------------- Eingebaute Befehle (ohne Internet/KI)
const NUM = { ein: 1, eine: 1, einen: 1, einer: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwölf: 12, fünfzehn: 15, zwanzig: 20, dreißig: 30, vierzig: 40, fünfzig: 50, sechzig: 60, hundert: 100, halbe: 0.5 };
const num = (s) => (s == null ? NaN : /^\d+([.,]\d+)?$/.test(s) ? parseFloat(s.replace(',', '.')) : NUM[s.toLowerCase()] ?? NaN);
const hm = (d) => `${d.getHours()} Uhr${d.getMinutes() ? ' ' + d.getMinutes() : ''}`;

function weatherText(tomorrow) {
  const w = state.weather;
  if (!w?.current) return sir('Die Wetterdaten sind gerade nicht verfügbar, {t}.');
  const city = settings.weather.city || 'draußen';
  const d = w.daily, i = tomorrow ? 1 : 0;
  const rain = d?.precipitation_probability_max?.[i];
  const deg = (v) => { const r = Math.round(v); return r < 0 ? 'minus ' + -r : String(r); };
  const max = deg(d?.temperature_2m_max?.[i]), min = deg(d?.temperature_2m_min?.[i]);
  if (tomorrow) {
    return `Morgen in ${city}: ${weatherInfo(d.weather_code[1]).t}, ${min} bis ${max} Grad${rain != null ? `, Regenrisiko ${rain} Prozent` : ''}.`;
  }
  const c = w.current;
  const t = Math.round(c.temperature_2m);
  let s = `In ${city} sind es ${t < 0 ? 'minus ' + -t : t} Grad, ${weatherInfo(c.weather_code, c.is_day).t}. Heute bis ${max} Grad`;
  s += rain != null ? `, Regenrisiko ${rain} Prozent.` : '.';
  if (t <= 3) s += sir(' Eine Jacke wäre klug, {t}.');
  else if (rain >= 60) s += ' Ein Schirm wäre keine schlechte Idee.';
  return s;
}

async function setVol(fn) {
  const a = await invoke('audio_state').catch(() => null);
  if (!a) return null;
  const v = Math.max(0, Math.min(1, fn(a.volume)));
  // set_volume meldet false, wenn Windows die Lautstaerke nicht uebernommen hat
  if ((await invoke('set_volume', { level: v }).catch(() => false)) === false) return null;
  if (a.muted) await invoke('set_mute', { mute: false }).catch(() => {});
  pollAudio();
  return Math.round(v * 100);
}

// ---------------------------------------------------------------- Gedaechtnis, Erinnerungen, Briefing
/** "ich spiele dienstags mit Max" -> "Sie spielen dienstags mit Max" (zum Vorlesen) */
function aboutYou(text) {
  const P = { ich: 'Sie', mein: 'Ihr', meine: 'Ihre', meinen: 'Ihren', meinem: 'Ihrem', meiner: 'Ihrer', meines: 'Ihres', mir: 'Ihnen', mich: 'sich', bin: 'sind', habe: 'haben', hab: 'haben' };
  const w = text.split(/\s+/);
  const hadIch = w.some((x) => x.toLowerCase() === 'ich');
  let out = w.map((x) => P[x.toLowerCase()] || x);
  // Nebensatz ("ich dienstags mit Max spiele"): Verb am Ende anpassen
  const last = out.length - 1;
  if (hadIch && w[0].toLowerCase() === 'ich' && out.length > 2 && /^[a-zäöüß]+e$/.test(out[last]) && !/^[a-zäöüß]+e$/.test(out[1])) out = [out[0], out[last] + 'n', ...out.slice(1, last)];
  // Hauptsatz ("ich spiele dienstags"): Verb an zweiter Stelle anpassen
  else if (hadIch && w[0].toLowerCase() === 'ich' && out[1] && /^[a-zäöüß]+e$/.test(out[1])) out[1] += 'n';
  return out.join(' ').replace(/^./, (c) => c.toUpperCase());
}

function forget(q) {
  const N = (x) => x.toLowerCase().replace(/[^a-z0-9äöüß ]/g, '');
  const words = N(q).split(' ').filter((w) => w.length > 2);
  let best = -1, bs = 0;
  settings.memory.forEach((x, i) => { const n = N(x.text); const sc = words.filter((w) => n.includes(w)).length; if (sc > bs) { bs = sc; best = i; } });
  if (best < 0) return 'Dazu habe ich mir nichts gemerkt.';
  const [gone] = settings.memory.splice(best, 1); saveSettings('memory');
  return `Vergessen: ${aboutYou(gone.text)}.`;
}

/** "jeden dienstag um 19 uhr an X", "morgen um 8 an X", "um 18 uhr daran, dass X", "am freitag X" */
function parseReminder(s) {
  let t = ' ' + s.replace(/[,.!?]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  const days = [];
  let date = '';
  let time = '';
  let m;
  if ((m = t.match(/ um (\d{1,2})(?:[:.](\d{2})| uhr(?: (\d{1,2}))?)? /i))) {
    time = `${String(Math.min(23, +m[1])).padStart(2, '0')}:${String(Math.min(59, +(m[2] || m[3] || 0))).padStart(2, '0')}`;
    t = t.replace(m[0], ' ');
  }
  if (/ (jeden tag|täglich) /i.test(t)) { days.push(0, 1, 2, 3, 4, 5, 6); t = t.replace(/ (jeden tag|täglich) /i, ' '); }
  FX.WEEKDAYS.forEach((d, i) => {
    const re = new RegExp(` (?:jeden |immer |am )?${d}s? `, 'i');
    if (re.test(t)) { const rep = new RegExp(` (?:jeden|immer) ${d}s? | ${d}s `, 'i').test(t); t = t.replace(re, ' '); if (rep) days.push(i); else { const n = new Date(); const add = (i - n.getDay() + 7) % 7 || 7; n.setDate(n.getDate() + add); date = dayKey(n); } }
  });
  if (/ übermorgen /i.test(t)) { const n = new Date(); n.setDate(n.getDate() + 2); date = dayKey(n); t = t.replace(/ übermorgen /i, ' '); }
  else if (/ morgen /i.test(t)) { const n = new Date(); n.setDate(n.getDate() + 1); date = dayKey(n); t = t.replace(/ morgen /i, ' '); }
  else if (/ heute /i.test(t)) t = t.replace(/ heute /i, ' ');
  const text = t.trim().replace(/^(daran|an|dass|zu)\s+/i, '').replace(/^(dass|zu)\s+/i, '').trim();
  if (!text || (!time && !days.length && !date)) return null;
  if (!time) time = '18:00';
  if (!days.length && !date) {
    const n = new Date();
    const [h, mi] = time.split(':').map(Number);
    if (h * 60 + mi <= n.getHours() * 60 + n.getMinutes()) n.setDate(n.getDate() + 1);
    date = dayKey(n);
  }
  return { text: text.replace(/^./, (c) => c.toUpperCase()), time, days: [...new Set(days)].sort(), date };
}

function todayText(withEmpty) {
  const now = new Date();
  const hh = now.getHours() * 60 + now.getMinutes();
  const ev = eventsOn(now).filter((e) => !e.birthday).filter((e) => !e.time || +e.time.slice(0, 2) * 60 + +e.time.slice(3) >= hh - 30);
  const rem = FX.remindersOn(now).filter((r) => r.last !== dayKey(now));
  const parts = [];
  if (ev.length) parts.push(`${ev.length === 1 ? 'Ein Termin' : ev.length + ' Termine'}: ` + ev.slice(0, 4).map((e) => (e.time ? `um ${+e.time.slice(0, 2)} Uhr${+e.time.slice(3) ? ' ' + +e.time.slice(3) : ''} ` : '') + e.title).join(', ') + '.');
  if (rem.length) parts.push('Erinnerungen: ' + rem.slice(0, 4).map((r) => `um ${+r.time.slice(0, 2)} Uhr ${r.text}`).join(', ') + '.');
  if (!parts.length && withEmpty) return sir('Heute steht nichts Besonderes an, {t}.');
  return parts.join(' ');
}

function briefingText() {
  const h = new Date().getHours();
  const name = settings.name ? ' ' + settings.name : '';
  const hello = h < 11 ? `Guten Morgen${name}.` : h < 18 ? `Hallo${name}.` : `Guten Abend${name}.`;
  const date = 'Heute ist ' + new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }) + '.';
  const open = todos.filter((x) => !x.done);
  const td = open.length ? `Auf Ihrer Liste ${open.length === 1 ? 'steht eine Aufgabe' : `stehen ${open.length} Aufgaben`}${open.length <= 3 ? ': ' + open.map((x) => x.text).join(', ') : ''}.` : '';
  const extra = [];
  const bd = D14.upcomingBirthdays().filter((b) => b.days <= 1);
  if (bd.length) extra.push(bd.map((b) => D14.birthdayText(b)).join('. ') + '.');
  if (settings.study.brief !== false) extra.push(D14.studyText(1));
  const full = D14.fullDrives();
  if (full.length) extra.push(`Übrigens: Auf Laufwerk ${full.map((d) => d.mount.replace(/[:\\]+$/, '')).join(' und ')} wird der Platz knapp.`);
  const g = D14.pc.gpu.find((x) => D14.vendorOf(x) === 'nvidia' || D14.vendorOf(x) === 'amd');
  if (g && D14.driverAgeDays(g) > 120) extra.push('Ihr Grafiktreiber ist schon etwas älter, ein Update könnte sich lohnen.');
  if (bd.some((b) => b.days === 0)) { settings.birthdayLast = dayKey(new Date()); saveSettings('birthdayLast'); }
  return [hello, date, weatherText(false), todayText(false), td, ...extra, sir(h < 11 ? 'Einen guten Start in den Tag, {t}.' : h < 18 ? 'Weiterhin einen schönen Tag, {t}.' : 'Einen schönen Abend, {t}.')].filter(Boolean).join(' ');
}

/** Morgen-Briefing (einmal am Tag, von features.js ausgeloest) */
export function briefing() { return announce(briefingText()); }

/** Jarvis spricht von sich aus (Erinnerung, Briefing), ohne zuzuhoeren */
export async function announce(text) {
  if (!text) return;
  if (busy) { toast(text); return; }
  busy = true; renderPill(); micPause(true);
  try {
    chime(true);
    overlay('speak', '', text);
    await speak(text);
    setTimeout(() => { if (!busy) overlay(null); }, 2500);
  } finally {
    busy = false; renderPill(); resumeWake();
  }
}

/** Gefaehrliche Aktionen erst nach einem gesprochenen "Ja" ausfuehren */
function confirmAction(question, run) { return { confirm: question, run }; }

/** Fuehrt die Schritte einer Routine nacheinander aus. Schritte mit Rueckfrage werden nicht ausgefuehrt. */
async function runSteps(r) {
  const steps = D14.routineSteps(r);
  if (!steps.length) return `Die Routine ${r.name} hat noch keine Schritte.`;
  const skipped = [];
  let failed = 0;
  for (const st of steps) {
    try {
      const res = await local(st);
      if (res && typeof res === 'object' && res.confirm) skipped.push(st);
      else if (res == null || /kann ich leider nicht/i.test(String(res))) failed++;
    } catch (e) { failed++; D14.logError('Routine ' + r.name, e); }
    await new Promise((ok) => setTimeout(ok, 400));
  }
  return sir(`Routine ${r.name} ausgeführt, {t}.`) + (failed ? ` ${failed === 1 ? 'Ein Schritt hat' : failed + ' Schritte haben'} nicht geklappt.` : '') + (skipped.length ? ` Aus Sicherheitsgründen nicht ausgeführt: ${skipped.join(', ')}.` : '');
}
/** Routine von außen starten (Einstellungen, Uhrzeit) und das Ergebnis ansagen */
export async function runRoutine(r) {
  const msg = await runSteps(r);
  toast(msg);
  if (J().enabled) await announce(msg);
  return msg;
}

async function local(raw) {
  const t = raw.toLowerCase().replace(/[,.!?;:„“"]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(bitte|hey|jarvis|kannst du|könntest du|würdest du)\s+/g, '').trim();
  const ok = () => sir(pick(['Sehr wohl, {t}.', 'Erledigt, {t}.', 'Wird gemacht.', 'Selbstverständlich.']));
  let m;

  // „Stopp“ allein ist ein Abbrechen, „Stopp die Musik“ / „Stopp den Timer“ ein Befehl (weiter unten)
  if (/^(danke|nichts|vergiss es|schon gut|passt)\b|^(abbrechen|stopp?)(?:\s+(?:bitte|danke|jetzt|sofort|jarvis))?$/.test(t)) return sir(pick(['Gern geschehen, {t}.', 'Jederzeit.', 'Ich bin da, wenn Sie mich brauchen.']));
  if (/kerze(n)? (aus ?pusten|auspusten|ausblasen)|puste? die kerze/.test(t)) {
    window.dispatchEvent(new Event('pro-candles'));
    return sir(pick(['Puh! Alle Kerzen aus. Wünsch dir was, {t}.', 'Erledigt. Alles Gute zum Geburtstag, {t}!']));
  }
  // „Discord Mikrofon aus“ meint Discord stummschalten (weiter unten), nicht Jarvis abschalten
  if (/(hör auf zuzuhören|geh schlafen|sprachassistent aus|mikrofon aus|ruhemodus)/.test(t) && !/discord/.test(t)) {
    J().enabled = false; saveSettings('jarvis'); restartWake();
    return sir('Ich ziehe mich zurück, {t}. Zum Aufwecken bitte oben auf meinen Namen klicken.');
  }

  // Gedaechtnis: "Merk dir, dass ich dienstags mit Max spiele"
  if ((m = raw.match(/^(?:bitte\s+)?(?:merk dir|merke dir|vergiss nicht|behalte im kopf)\s*[:,]?\s*(?:dass\s+)?(.+)$/i))) {
    const fact = m[1].trim().replace(/[.!]+$/, '');
    settings.memory.push({ id: uid(), text: fact, at: Date.now() }); saveSettings('memory');
    return sir(pick(['Ist notiert, {t}. Ich vergesse so etwas nicht.', 'Gemerkt.', 'Abgespeichert, {t}.']));
  }
  if (/(was weißt du über mich|was hast du dir gemerkt|was merkst du dir)/.test(t)) {
    const mem = settings.memory;
    return mem.length ? `Ich habe mir gemerkt: ${mem.slice(-6).map((x) => aboutYou(x.text)).join('. ')}.` : 'Bisher habe ich mir nichts gemerkt.';
  }
  if (/^vergiss alles$/.test(t)) return confirmAction('Soll ich wirklich alles vergessen, was ich mir gemerkt habe?', () => { settings.memory = []; saveSettings('memory'); return 'Alles vergessen.'; });
  if ((m = t.match(/^vergiss(?: bitte)?(?:,? dass)?\s+(.+)$/))) return forget(m[1]);

  // Erinnerungen: "Erinnere mich jeden Dienstag um 19 Uhr an das Zocken mit Max"
  if ((m = raw.match(/^(?:bitte\s+)?erinner(?:e|n)? mich\s+(.+)$/i)) && !/^(in\s+)?(\d+|[a-zäöüß]+)\s+(sekunden?|minuten?|stunden?)\b/i.test(m[1].trim().replace(/^in\s+/i, 'in '))) {
    const r = parseReminder(m[1]);
    if (r) { const x = FX.addReminder(r); return `Mache ich. ${FX.reminderText(x).replace(/^./, (c) => c.toUpperCase())}.`; }
  }
  if (/(welche erinnerungen|meine erinnerungen|was steht heute an|was steht als nächstes an|was hab ich heute vor|was habe ich heute vor)/.test(t)) return todayText(true);
  if (/(lösch|entfern)\w*\s+(alle\s+)?erinnerungen/.test(t)) return confirmAction('Soll ich alle Erinnerungen löschen?', () => { settings.reminders = []; saveSettings('reminders'); return 'Alle Erinnerungen gelöscht.'; });
  if (/(briefing|tagesüberblick|guten morgen|was gibt's neues|was gibt es neues)/.test(t)) return briefingText();

  // Geburtstage: "Max hat am 3. Mai Geburtstag", "Wann hat Max Geburtstag?", "Wer hat als nächstes Geburtstag?"
  if ((m = raw.replace(/[?!.]+$/, '').match(/^(?:bitte\s+)?(?:merk dir,?\s*(?:dass\s+)?)?(.{2,30}?)\s+hat\s+(?:am\s+)?(.+?)\s+geburtstag$/i)) && !/^(wer|wann)\b/i.test(m[1])) {
    const p = D14.parseDay(m[2]);
    if (!p) return 'Das Datum habe ich nicht verstanden. Sagen Sie zum Beispiel: Max hat am dritten Mai Geburtstag.';
    const name = m[1].trim().replace(/^./, (c) => c.toUpperCase());
    const old = settings.birthdays.find((b) => b.name.toLowerCase() === name.toLowerCase());
    if (old) { old.date = p.date; if (p.year) old.year = p.year; saveSettings('birthdays'); emit('birthdays'); }
    else D14.addBirthday(name, p.date, p.year);
    const [mo, d] = p.date.split('-').map(Number);
    return `Eingetragen: ${name} hat am ${d}. ${new Date(2000, mo - 1, d).toLocaleDateString('de-DE', { month: 'long' })} Geburtstag. Ich erinnere Sie rechtzeitig.`;
  }
  if ((m = t.match(/^wann hat (.+?) geburtstag$/))) {
    const b = settings.birthdays.find((x) => x.name.toLowerCase() === m[1].trim() || x.name.toLowerCase().startsWith(m[1].trim()));
    if (!b) return `Den Geburtstag von ${m[1]} kenne ich noch nicht.`;
    const n = D14.nextBirthday(b);
    return `${b.name} hat am ${n.next.toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })} Geburtstag, ${n.days === 0 ? 'also heute' : n.days === 1 ? 'also morgen' : `in ${n.days} Tagen`}${n.age ? `, und wird ${n.age}` : ''}.`;
  }
  if (/(wer hat|welche|nächsten?|kommende).*(geburtstag)/.test(t)) {
    const list = D14.upcomingBirthdays().slice(0, 3);
    return list.length ? list.map((b) => D14.birthdayText(b)).join('. ') + '.' : 'Ich kenne noch keine Geburtstage. Sagen Sie zum Beispiel: Max hat am dritten Mai Geburtstag.';
  }

  // Lernplaner: "Hausaufgabe Mathe bis Freitag Seite 42", "Mathe Test am Montag", "Was muss ich für die Schule machen?"
  const KIND = (w) => (/^(test|klassenarbeit|klausur|arbeit|ex|lzk)$/.test(w) ? 'test' : /^abgabe|^referat|^präsentation/.test(w) ? 'abgabe' : /^lern/.test(w) ? 'lernen' : 'hausaufgabe');
  if ((m = raw.replace(/[?!.]+$/, '').match(/^(?:bitte\s+)?(?:trag\s+ein:?\s*)?(hausaufgaben?|hausi|test|klassenarbeit|klausur|abgabe|referat|präsentation|lernen)\s+(?:in\s+|für\s+)?(\S+)\s+(?:bis|am|für|zum)\s+(?:nächsten?\s+)?(heute|morgen|übermorgen|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|\d{1,2}\.\s*\S+)\s*(.*)$/i))
    || (m = raw.replace(/[?!.]+$/, '').match(/^(?:bitte\s+)?()(\S+)\s+(test|klassenarbeit|klausur|abgabe|referat)\s+(?:am|bis)\s+(?:nächsten?\s+)?(heute|morgen|übermorgen|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|\d{1,2}\.\s*\S+)\s*(.*)$/i))) {
    const kindWord = (m[1] || m[3] || '').toLowerCase();
    const subj = m[2];
    const dueWord = m[1] ? m[3] : m[4];
    const rest = (m[1] ? m[4] : m[5] || '').trim();
    const due = D14.parseDue(dueWord);
    if (!due) return 'Bis wann? Sagen Sie zum Beispiel: Hausaufgabe Mathe bis Freitag.';
    const task = D14.addStudyTask({ subject: subj, title: rest, due, kind: KIND(kindWord) });
    const s = D14.subjectOf(task);
    const dw = dueWord.toLowerCase() === 'heute' ? 'für heute' : (/^\d/.test(dueWord) || task.kind === 'test' ? 'am ' : 'bis ') + dueWord.replace(/^./, (c) => c.toUpperCase());
    return `Eingetragen: ${s?.name || subj} ${D14.KINDS[task.kind]} ${dw}.`;
  }
  if (/(was muss ich für die schule|hausaufgaben|was steht für die schule|schule.*(an|machen|auf))/.test(t) && !/(eintragen|trag)/.test(t)) {
    const txt = D14.studyText(7);
    return txt || sir('Für die Schule ist gerade nichts offen, {t}.');
  }

  // Routinen auch als "Starte Routine Gaming-Zeit"
  if (/^(starte|start|mach|aktiviere)\s+(die\s+)?routine\s+/.test(t)) {
    const r = D14.findRoutine(t);
    return r ? runSteps(r) : 'Diese Routine kenne ich nicht. Unter Einstellungen, Routinen kannst du welche anlegen.';
  }

  // Discord (Tastenkuerzel muessen einmal in Discord eingetragen werden)
  // „Mach Discord an“ heisst Discord oeffnen (weiter unten), nicht das Mikrofon umschalten
  if (/(discord|mikro|mikrofon).*(stumm|mute|aus\b|an\b|ein\b)|(stumm|mute).*(discord|mikro)/.test(t) && !/lautstärke/.test(t)
    && !/^(?:mach|schalt\w*)\s+(?:das\s+)?discord\s+(?:an|ein|auf)$/.test(t)) {
    return FX.discordAction(/(taub|deafen|ton|kopfhörer)/.test(t) ? 'deafen' : 'mute');
  }
  if (/(taub|deafen)/.test(t)) return FX.discordAction('deafen');
  if (/(verlass\w*|raus aus|trenn\w*|leave|auflegen)\b.*(kanal|channel|call|voice|sprach|discord)|^(auflegen|leg auf)$/.test(t)) return FX.discordAction('leave');

  // Sound-Pad
  if (/^(sounds?|soundpad)\s+(stopp|stop|aus)$/.test(t)) { invoke('sound_stop').catch(() => {}); return 'Ruhe.'; }
  if ((m = t.match(/^(?:spiel\w*\s+)?(?:den\s+|das\s+)?(?:sound|geräusch|meme)\s+(.+)$/))) {
    const sn = FX.findSound(m[1]);
    if (!sn) return `Das kann ich leider nicht. Einen Sound „${m[1]}“ habe ich nicht im Sound-Pad.`;
    await FX.playSound(sn); return '';
  }

  // Mini-Modus, Game-Modus
  if (/(mini[- ]?modus|mini[- ]?leiste|kleine leiste)\s*(an|ein|starten)?$/.test(t) && !/(aus|beenden)/.test(t)) { setTimeout(() => FX.setMini(true), 1200); return 'Ich mache mich klein.'; }
  if (/(mini[- ]?modus|mini[- ]?leiste)\s*(aus|beenden)|(groß|vollbild|normal)\s*(machen|anzeigen)$|^mach dich groß/.test(t)) { FX.setMini(false); return ok(); }
  if (/(game|gaming|spiele)[- ]?modus\s*(an|ein|starten)/.test(t)) { await FX.enterGame(null, true); return sir('Game-Modus aktiv. Viel Erfolg, {t}.'); }
  if (/(game|gaming|spiele)[- ]?modus\s*(aus|beenden)/.test(t)) { await FX.leaveGame(); return ok(); }

  // Freunde
  if (/(was|wer).*(spiel|zock|online).*(freund|kumpel|jungs)|(freund|kumpel|jungs).*(online|spielen|zocken)/.test(t)) return friendsSummary();

  // Sicherung
  if (/(sicherung|backup).*(machen|erstellen|anlegen|jetzt)|^(sicher|sichere) (alles|meine daten)/.test(t)) {
    try { await FX.backupNow(false); return 'Sicherung erstellt.'; } catch (e) { return 'Die Sicherung hat nicht geklappt. ' + e; }
  }

  // Notizen und To-dos
  if ((m = raw.match(/^(?:bitte\s+)?(?:notiz|notiere|notier|schreib auf|schreibe auf)\s*[:,]?\s+(.+)$/i))) {
    const text = m[1].trim();
    notes.unshift({ id: uid(), title: text.split(/\s+/).slice(0, 4).join(' '), text, updated: Date.now() });
    saveNotes(); window.dispatchEvent(new Event('notes-changed')); ctx.rerender?.(); // auch die offene Notizen-Seite zeigt sie
    return 'Notiert.';
  }
  if ((m = raw.match(/^(?:bitte\s+)?(?:füge|setz|setze|schreib|schreibe|pack)\s+(.+?)\s+(?:auf|zu|zur|in)\s+(?:die\s+|meine\s+|meiner\s+)?(?:to-?do|aufgaben|einkaufs)?-?\s*liste(?:\s+hinzu)?$/i))
    || (m = raw.match(/^(?:neue aufgabe|neues to-?do|to-?do|aufgabe)\s*[:,]?\s+(.+)$/i))) {
    todos.unshift({ id: uid(), text: m[1].trim(), done: false, created: Date.now() });
    saveTodos(); window.dispatchEvent(new Event('todos-changed')); ctx.rerender?.();
    return `Steht auf der Liste: ${m[1].trim()}.`;
  }
  if (/(was steht|was ist|was hab ich|zeig|lies).*(to-?do|aufgaben|liste)/.test(t)) {
    const open = todos.filter((x) => !x.done);
    if (!open.length) return sir('Ihre Liste ist leer, {t}. Beneidenswert.');
    return `${open.length === 1 ? 'Eine offene Aufgabe' : open.length + ' offene Aufgaben'}: ${open.slice(0, 5).map((x) => x.text).join(', ')}.`;
  }
  if (/(lösch|entfern).*(erledigt)/.test(t)) {
    return confirmAction('Soll ich alle erledigten Aufgaben löschen?', () => { for (let i = todos.length - 1; i >= 0; i--) if (todos[i].done) todos.splice(i, 1); saveTodos(); ctx.rerender?.(); return 'Erledigte Aufgaben gelöscht.'; });
  }

  // Wecker
  if ((m = t.match(/wecker\s+(?:auf|um|für)\s+(\d{1,2})(?:\s*(?:uhr|:|\.)\s*(\d{1,2})?)?/))) {
    const hh = String(Math.min(23, +m[1])).padStart(2, '0'), mm = String(Math.min(59, +(m[2] || 0))).padStart(2, '0');
    alarms.push({ id: uid(), time: `${hh}:${mm}`, label: 'Jarvis', on: true }); saveAlarms(); ctx.rerender?.();
    return `Wecker gestellt auf ${+hh} Uhr${+mm ? ' ' + +mm : ''}.`;
  }
  if (/pomodoro/.test(t) && !/(aus|stopp|beend|abbrech|brich)/.test(t)) { await voicePomodoro(); return 'Fokus-Runde läuft: 25 Minuten.'; }

  // Design
  const COLORS = { lila: '#7c6cff', violett: '#a855f7', blau: '#3b82f6', eisblau: '#38bdf8', hellblau: '#38bdf8', türkis: '#14b8a6', grün: '#22c55e', gelb: '#eab308', orange: '#f97316', rot: '#ef4444', pink: '#ec4899', rosa: '#ec4899' };
  if ((m = t.match(/(?:farbe|akzent|design|thema|mach (?:alles|es|den homescreen))\b.*?\b(lila|violett|eisblau|hellblau|blau|türkis|grün|gelb|orange|rot|pink|rosa)\b/))) {
    settings.accent = COLORS[m[1]]; ctx.set?.('accent');
    return sir(pick(['Neuer Anstrich, {t}. Steht Ihnen.', `Alles auf ${m[1]}. Sehr geschmackvoll.`]));
  }
  if ((m = t.match(/\b(schnee|blüten|blätter|effekte?|jahreszeiten-?effekte?)\s+(an|ein|aus)\b/))) {
    const off = m[2] === 'aus';
    settings.effect = off ? 'none' : ({ schnee: 'snow', blüten: 'blossoms', blätter: 'leaves' }[m[1]] || 'auto'); ctx.set?.('effect');
    return ok();
  }
  // „Widget Wetter aus“ und „Wetter-Widget ausblenden“
  if ((m = t.match(/widget\s+(.+?)\s+(an|ein|einblenden|anzeigen|aus|ausblenden|weg)$/) || t.match(/^(?:das\s+|den\s+)?(.+?)[- ]?widget\s+(an|ein|einblenden|anzeigen|aus|ausblenden|weg)$/))) {
    const N = (x) => x.toLowerCase().replace(/[^a-z0-9äöüß]/g, '');
    const id = Object.keys(WIDGETS).find((k) => N(WIDGETS[k].name).includes(N(m[1])) || N(m[1]).includes(N(WIDGETS[k].name)));
    const w = id && settings.layout.find((x) => x.id === id);
    if (!w) return `Das kann ich leider nicht. Ein Widget „${m[1]}“ kenne ich nicht.`;
    w.on = !/(aus|ausblenden|weg)/.test(m[2]); ctx.set?.('layout');
    return `${WIDGETS[id].name} ${w.on ? 'eingeblendet' : 'ausgeblendet'}.`;
  }

  // Fenster und PC
  // „ausblenden“ nur fuer das Fenster selbst (nicht „Wetter ausblenden“)
  if (/(minimier|versteck dich|^(?:(?:das\s+)?(?:fenster|homescreen|dich)\s+)?ausblenden$|blend\w*\s+dich\s+aus|geh weg|verschwinde)/.test(t)) { setTimeout(() => invoke('hide_window'), 1500); return sir('Ich bin unsichtbar, {t}.'); }
  if (/vollbild\s+(an|ein)/.test(t)) { settings.fullscreen = true; ctx.set?.('fullscreen'); return ok(); }
  if (/vollbild\s+aus/.test(t)) { settings.fullscreen = false; ctx.set?.('fullscreen'); return ok(); }
  if (/(sperr\w*\s+(den\s+)?(pc|computer|rechner|bildschirm)|(pc|computer|bildschirm)\s+sperren)/.test(t)) { setTimeout(() => invoke('power', { action: 'lock' }), 1200); return 'Gesperrt.'; }
  if (/((pc|computer|rechner)\s+(herunterfahren|runterfahren|ausschalten|aus)|fahr\w*\s+(den\s+)?(pc|computer|rechner)\s+runter|^herunterfahren)/.test(t)) {
    return confirmAction('Soll ich den PC wirklich herunterfahren?', () => { setTimeout(() => invoke('power', { action: 'shutdown' }), 2500); return sir('Gute Nacht, {t}.'); });
  }
  if (/((pc|computer|rechner)\s+neu\s*starten|neustart)/.test(t)) {
    return confirmAction('Soll ich den PC wirklich neu starten?', () => { setTimeout(() => invoke('power', { action: 'restart' }), 2500); return 'Bis gleich.'; });
  }
  if (/(standby|energiesparmodus|schlafmodus|ruhezustand)/.test(t)) {
    return confirmAction('Soll ich den PC in den Energiesparmodus schicken?', () => { setTimeout(() => invoke('power', { action: 'sleep' }), 2500); return 'Schlafen Sie gut.'; });
  }
  if (/(beende dich|programm beenden|homescreen beenden|schließ dich)/.test(t)) {
    return confirmAction('Soll ich den Homescreen wirklich beenden?', () => { setTimeout(() => invoke('quit_app'), 2000); return sir('Bis bald, {t}.'); });
  }
  if (/(was kannst du|hilfe|welche befehle)/.test(t)) {
    return 'Ich kann Musik steuern und Künstler auf Spotify spielen, Programme und Spiele öffnen, Timer und Wecker stellen, Notizen und Aufgaben anlegen, Farben und Profile wechseln, die Lautstärke regeln, Ihnen das Wetter sagen, mir Dinge merken, Sie erinnern, Discord stummschalten, Sounds abspielen und Ihnen sagen, was Ihre Freunde spielen.';
  }

  // Uhrzeit, Datum
  if (/(wie spät|uhrzeit|wie viel uhr)/.test(t)) return `Es ist ${hm(new Date())}.`;
  if (/(welcher tag|welches datum|den wievielten|datum)/.test(t)) return 'Heute ist ' + new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }) + '.';

  // Wetter
  if (/(wetter|temperatur|regnet|regen|wie warm|wie kalt|grad draußen|schirm|jacke)/.test(t) && !/(cpu|gpu|prozessor|grafikkarte|\bpc\b|computer|rechner)/.test(t)) return weatherText(/morgen/.test(t));

  // Timer
  if (/(timer|wecker|erinnere mich)/.test(t) && (m = t.match(/(\d+|[a-zäöüß]+)\s+(sekunden?|minuten?|stunden?)/))) {
    const n = num(m[1]);
    if (n > 0) {
      const sec = Math.round(n * (m[2].startsWith('se') ? 1 : m[2].startsWith('st') ? 3600 : 60));
      voiceTimer(sec);
      const unit = m[2].startsWith('se') ? 'Sekunde' : m[2].startsWith('st') ? 'Stunde' : 'Minute';
      return `Timer läuft: ${n === 0.5 ? 'eine halbe ' + unit : n === 1 ? 'eine ' + unit : n + ' ' + unit + 'n'}.`;
    }
  }
  if (/(timer|pomodoro) (aus|stopp|stoppen|abbrechen|beenden)|(stopp?|stoppe|beende|brich)\s+(?:den\s+|die\s+)?(timer|pomodoro)/.test(t)) return stopVoiceTimer() ? ok() : 'Es läuft gerade kein Timer.';

  // Lautstaerke
  if (/(lauter|lautstärke hoch|mehr lautstärke)/.test(t)) { const v = await setVol((x) => x + 0.1); return v == null ? 'Die Lautstärke kann ich gerade nicht ändern.' : `Lautstärke ${v} Prozent.`; }
  if (/(leiser|lautstärke runter|weniger lautstärke)/.test(t)) { const v = await setVol((x) => x - 0.1); return v == null ? 'Die Lautstärke kann ich gerade nicht ändern.' : `Lautstärke ${v} Prozent.`; }
  if ((m = t.match(/lautstärke (?:auf )?(\d+|[a-zäöüß]+)/))) { const n = num(m[1]); if (n >= 0) { const v = await setVol(() => n / 100); return v == null ? 'Die Lautstärke kann ich gerade nicht ändern.' : `Lautstärke ${v} Prozent.`; } }
  /* Ton-an zuerst: "stummschaltung aus" enthaelt "stumm" */
  if (/(ton an|ton wieder an|stummschaltung aus)/.test(t)) { await invoke('set_mute', { mute: false }).catch(() => {}); pollAudio(); return ok(); }
  if (/(stumm|ton aus|mute)/.test(t)) { await invoke('set_mute', { mute: true }).catch(() => {}); pollAudio(); return ok(); }

  // Musik
  // Nur eindeutige Musikbefehle: „was steht als nächstes an“ oder „geh zurück“ ueberspringen keinen Song
  if (/(nächste[rsn]? (lied|song|titel|track)|überspring|\bskip\b|^nächstes$)/.test(t)) { await mediaControl('next'); return ok(); }
  if (/(vorherige[rsn]? (lied|song|titel|track)|letzte[rsn]? (lied|song|titel)|(lied|song|titel|track|eins) zurück|^(vorherige[rsn]?|zurück)$)/.test(t)) { await mediaControl('prev'); return ok(); }
  if (/(pause|musik (aus|stopp?|anhalten)|halt die musik|stopp? die musik)/.test(t)) { if (state.media?.playing !== false) await mediaControl('toggle'); return ok(); }
  if (/^(musik (an|weiter|fortsetzen)|weiter ?spielen|play|fortsetzen|mach musik an)$/.test(t)) { if (!state.media?.playing) await mediaControl('toggle'); return ok(); }
  if (/(was läuft|welches lied|welcher song|was ist das für ein lied|was hör ich)/.test(t)) {
    const md = state.media;
    return md?.title ? `Das ist ${md.title}${md.artist ? ' von ' + md.artist : ''}.` : 'Gerade läuft keine Musik.';
  }
  if (/(zufallswiedergabe|shuffle|mischen)/.test(t) && SP.connected()) {
    const on = !/(aus|stopp|beenden)/.test(t);
    try { await SP.api('PUT', `/me/player/shuffle?state=${on}`); return ok(); } catch { return 'Das kann ich leider nicht. Spotify muss dafür laufen.'; }
  }
  // "Spiel Apex Legends", "Spiel mal League": Spiele aus dem Regal (und bekannte Spiele) starten, nicht in Spotify suchen
  if ((m = t.match(/^(?:spiel mal|spiele|spiel|play)\s+(?:das spiel\s+)?(.+?)(?:\s+(?:an|starten))?$/)) && !/spotify/.test(t)) {
    const N = (x) => String(x).toLowerCase().replace(/[^a-z0-9äöüß]/g, '');
    const n = N(m[1]);
    const shelf = n.length >= 3 && settings.games.some((g) => { const gn = N(g.name); return gn === n || gn.startsWith(n); });
    if (shelf || /^(league|valorant|lol|minecraft|fortnite)\b/.test(m[1])) return openNamed(/^lol\b/.test(m[1]) ? 'league of legends' : m[1]);
  }
  // "Spiel Musik von Linkin Park", "Spiel was von Apache 207", "Spiel meine Playlist Gym", "Spiel Numb"
  if ((m = t.match(/^(spiel mal|spiele|spiel|play|leg|mach)\s+(.+?)(?:\s+(?:auf|bei|in|mit) spotify)?(?:\s+(?:an|auf|ab))?$/)) && !(m[1] === 'mach' && !/^(musik|lieder|songs|was|etwas)\s/.test(m[2])) && (m = [m[0], m[2]])) {
    const what = m[1];
    const artist = (what.match(/^(?:musik|lieder|songs|was|etwas|sachen|die hits|hits|das beste|alles)\s+(?:von|vom)\s+(.+)$/) || what.match(/^(?:von|vom)\s+(.+)$/))?.[1];
    const pl = what.match(/^(?:meine\s+|die\s+)?playlist\s+(.+)$/)?.[1];
    const q = (artist || pl || what).replace(/^(das lied|den song|das album|die playlist|meine playlist)\s+/, '').trim();
    if (SP.connected()) {
      try {
        if (pl) {
          const N = (x) => x.toLowerCase().replace(/[^a-z0-9äöüß]/g, '');
          const mine = await SP.myPlaylists();
          const hit = mine.find((p) => N(p.name) === N(q)) || mine.find((p) => N(p.name).includes(N(q)) || N(q).includes(N(p.name)));
          if (hit) { await SP.play(hit.uri); return `Playlist ${hit.name}.`; }
        }
        if (artist) {
          const a = (await SP.searchArtist(q))[0];
          if (a) { await SP.play(a.uri); return sir(`Musik von ${a.name}. Viel Vergnügen, {t}.`); }
        }
        const r = await SP.search(q);
        const hit = pl ? r.playlists[0] || r.tracks[0] : r.tracks[0] || r.playlists[0];
        if (hit) { await SP.play(hit.uri); return `${hit.name}${hit.sub ? ' von ' + hit.sub : ''}.`; }
      } catch { /* weiter mit Spotify-Suche */ }
    }
    await SP.openSearch(q);
    return SP.connected() ? `Ich habe „${q}“ in Spotify gesucht.` : `Ich habe „${q}“ in Spotify gesucht. Zum direkten Abspielen bitte Spotify in den Einstellungen verbinden.`;
  }

  // Fokus, Profile, Seiten
  // Ganze Woerter und „aus“ zuerst: in „Fokus aus, danke“ steckt sonst „an“ (d-an-ke), in „keine“ ein „ein“
  if (/fokus.*\b(aus|ausschalten|abschalten|beenden|beende|stopp?|stoppen|deaktivieren)\b/.test(t)) { await setFocus(false); return 'Fokus-Modus beendet.'; }
  if (/fokus.*\b(an|ein|einschalten|anschalten|start|starten|aktivieren)\b/.test(t)) { await setFocus(true); return sir('Fokus-Modus aktiv. Ich halte Ihnen den Rücken frei, {t}.'); }
  if ((m = t.match(/(?:profil|modus)\s+(\S+)/)) && ctx.profile(m[1])) return ok();

  // Websuche
  if ((m = t.match(/^(?:such|suche|google|googel)(?: im internet)?(?: nach)?\s+(.+)$/))) {
    invoke('launch', { target: 'https://www.google.com/search?q=' + encodeURIComponent(m[1]), args: '' });
    return 'Hier sind die Ergebnisse.';
  }

  // Programme, Spiele, Seiten oeffnen
  if ((m = t.match(/^(?:öffne|öffnen|starte|start|zeig mir|zeige|zeig)\s+(.+?)(?:\s+(?:auf|an))?$/) || t.match(/^mach\s+(.+?)\s+(?:auf|an)$/))) {
    const name = m[1].replace(/^(das|die|den|mein|meine|meinen)\s+/, '');
    if (ctx.page(name)) return ok();
    return openNamed(name);
  }
  return null;
}
// Spiel oder Programm per Name starten und passend antworten (abgelehnter Start wird angesagt statt zu haengen)
async function openNamed(name) {
  let label;
  try { label = await ctx.open(name); } catch (e) {
    return /nicht erlaubt/i.test(String(e)) ? sir('Der Start wurde nicht erlaubt, {t}.') : `${name.replace(/^./, (c) => c.toUpperCase())} konnte nicht gestartet werden.`;
  }
  if (label) return sir(pick([`${label} startet, {t}.`, `Ich öffne ${label}.`]));
  return `Das kann ich leider nicht. ${name.replace(/^./, (c) => c.toUpperCase())} habe ich auf diesem PC nicht gefunden.`;
}

// ---------------------------------------------------------------- KI-Gehirn (optional)
// Das Modell bekommt den Satz und darf Funktionen aufrufen. Jede Funktion wird in einen
// eingebauten Befehl uebersetzt und mit local() ausgefuehrt: so gilt dieselbe Logik
// (inkl. Sicherheitsabfrage vor dem Herunterfahren) wie ohne KI.
const TOOL_CMD = {
  open_app: (a) => `öffne ${a.name}`,
  play_music: (a) => (a.kind === 'artist' ? `spiel musik von ${a.query}` : a.kind === 'playlist' ? `spiel playlist ${a.query}` : `spiel ${a.query}`),
  media: (a) => ({ next: 'nächstes lied', previous: 'vorheriges lied', pause: 'pause', resume: 'musik an', shuffle_on: 'shuffle an', shuffle_off: 'shuffle aus', now_playing: 'was läuft' }[a.action]),
  volume: (a) => ({ set: `lautstärke auf ${Math.max(0, Math.min(100, Math.round(+a.percent || 0)))}`, up: 'lauter', down: 'leiser', mute: 'stumm', unmute: 'ton an' }[a.action]),
  timer: (a) => { const s = Math.round(+a.seconds || 0); return s <= 0 ? 'timer stopp' : s % 3600 === 0 ? `timer ${s / 3600} stunden` : s % 60 === 0 ? `timer ${s / 60} minuten` : `timer ${s} sekunden`; },
  alarm: (a) => `wecker um ${+a.hour || 0} uhr ${+a.minute || 0}`,
  note: (a) => a.text && `notiz: ${a.text}`,
  todo: (a) => ({ add: a.text && `aufgabe: ${a.text}`, list: 'zeig aufgaben', clear_done: 'lösche erledigte aufgaben' }[a.action]),
  design: (a) => (a.color ? `farbe ${a.color}` : a.effect ? `${a.effect} ${a.effect_on === false ? 'aus' : 'an'}` : ''),
  widget: (a) => `widget ${a.name} ${a.visible === false ? 'aus' : 'an'}`,
  focus: (a) => ({ profile: `profil ${a.profile}`, focus_on: 'fokus an', focus_off: 'fokus aus', pomodoro: 'pomodoro' }[a.action]),
  window: (a) => ({ minimize: 'minimiere dich', fullscreen_on: 'vollbild an', fullscreen_off: 'vollbild aus', quit: 'homescreen beenden' }[a.action]),
  pc_power: (a) => ({ lock: 'pc sperren', shutdown: 'pc herunterfahren', restart: 'pc neu starten', sleep: 'standby' }[a.action]),
  weather: (a) => (a.day === 'tomorrow' ? 'wetter morgen' : 'wetter'),
  web_search: (a) => a.query && `suche ${a.query}`,
  remember: (a) => a.fact && `merk dir: ${a.fact}`,
  forget: (a) => a.what && `vergiss ${a.what}`,
  reminder: (a) => {
    if (!a.text) return '';
    const days = (a.weekdays || []).map((d) => FX.WEEKDAYS.indexOf(String(d).toLowerCase())).filter((i) => i >= 0);
    const x = FX.addReminder({ text: a.text, time: /^\d{1,2}:\d{2}$/.test(a.time || '') ? a.time.padStart(5, '0') : '18:00', days, date: days.length ? '' : (/^\d{4}-\d{2}-\d{2}$/.test(a.date || '') ? a.date : dayKey(new Date())) });
    return { done: `Mache ich. ${FX.reminderText(x).replace(/^./, (c) => c.toUpperCase())}.` };
  },
  discord: (a) => ({ mute: 'discord mikro stumm', deafen: 'discord taub', leave: 'verlasse den sprachkanal' }[a.action]),
  sound: (a) => a.name && `sound ${a.name}`,
  mode: (a) => ({ mini_on: 'mini modus an', mini_off: 'mini modus aus', game_on: 'game modus an', game_off: 'game modus aus' }[a.action]),
  friends: () => 'was spielen meine freunde',
  today: (a) => (a.full ? 'briefing' : 'was steht heute an'),
  backup: () => 'sicherung jetzt machen',
  birthday: (a) => {
    if (a.action === 'add' && a.name && /^\d{1,2}\.\d{1,2}\.?(\d{4})?$/.test(a.date || '')) return `${a.name} hat am ${a.date} geburtstag`;
    if (a.action === 'when' && a.name) return `wann hat ${a.name} geburtstag`;
    return 'wer hat als nächstes geburtstag';
  },
  study: (a) => {
    if (a.action !== 'add') return 'was muss ich für die schule machen';
    if (!a.subject || !/^\d{4}-\d{2}-\d{2}$/.test(a.due || '')) return '';
    const t = D14.addStudyTask({ subject: a.subject, title: a.text || '', due: a.due, kind: D14.KINDS[a.kind] ? a.kind : 'hausaufgabe' });
    return { done: `Eingetragen: ${D14.subjectOf(t)?.name || a.subject} ${D14.KINDS[t.kind]} bis ${new Date(a.due + 'T12:00').toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}.` };
  },
  routine: (a) => a.name && `starte routine ${a.name}`,
};

function systemPrompt() {
  // Privat-Modus: nur das Noetigste an den KI-Anbieter (Satz + Spiele-Liste fuer open_app)
  const priv = !!J().aiPrivate;
  const who = (!priv && settings.name) || 'der Nutzer';
  const now = new Date();
  const w = state.weather?.current;
  const md = state.media;
  const names = [...settings.games.map((g) => g.name), ...(settings.shortcuts || []).map((x) => x.name)].filter(Boolean).slice(0, 60);
  return `Du bist ${J().wake || 'Jarvis'}, ein KI-Butler, der im Windows-Homescreen von ${who} wohnt. `
    + (title() ? `Sprich ${who} mit „${title()}“ an und sieze. ` : 'Sieze den Nutzer. ')
    + 'Stil: höflich, gelassen, loyal, mit trockenem, leicht britischem Humor. Formuliere eigene Sätze, zitiere keine Filme oder Serien. '
    + 'Deine Antworten werden laut vorgelesen: Deutsch, höchstens zwei kurze Sätze, ohne Markdown, Listen, Emojis oder Links. '
    + 'Der Satz des Nutzers kommt aus einer Spracherkennung und kann Hörfehler enthalten: deute ihn sinnvoll. '
    + 'Will der Nutzer, dass am PC oder im Homescreen etwas passiert, rufe die passende Funktion auf (bei mehreren Wünschen mehrere Funktionen). '
    + 'Gibt es für eine gewünschte Aktion keine passende Funktion, antworte genau: „Das kann ich leider nicht.“ Behaupte nie, etwas getan zu haben, ohne eine Funktion aufzurufen. '
    + 'Fragen und Plaudereien beantwortest du selbst, kurz. Für aktuelle Nachrichten oder Live-Daten hast du keinen Internetzugang. '
    + (names.length ? `Spiele und Programme auf dem PC: ${names.join(', ')}. ` : '')
    + (priv ? '' : (settings.memory.length ? `Das hast du dir über ${who} gemerkt: ${settings.memory.slice(-25).map((x) => x.text).join('; ')}. ` : '')
    + (settings.reminders.length ? `Gespeicherte Erinnerungen: ${settings.reminders.slice(0, 15).map((r) => FX.reminderText(r)).join('; ')}. ` : '')
    + (settings.routines.length ? `Routinen (mit routine starten): ${settings.routines.map((r) => r.name).filter(Boolean).join(', ')}. ` : '')
    + (settings.study.subjects.length ? `Schulfächer: ${settings.study.subjects.map((x) => x.name).join(', ')}. ` : ''))
    + 'Wenn der Nutzer dir etwas Persönliches erzählt, das du dir merken sollst, nutze remember. Für Erinnerungen an Termine nutze reminder (Wochentage auf Deutsch klein, z. B. dienstag). '
    + `Heute ist ${now.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, ${hm(now)}.`
    + (w ? ` Wetter${priv ? '' : ' in ' + settings.weather.city}: ${Math.round(w.temperature_2m)} °C, ${weatherInfo(w.weather_code, w.is_day).t}.` : '')
    + (!priv && md?.title ? ` Es läuft: ${md.title}${md.artist ? ' von ' + md.artist : ''}.` : '');
}

/** Freien Satz mit der KI verstehen. null = keine KI eingerichtet oder nicht erreichbar. */
async function ai(text) {
  const provider = activeBrain(J());
  if (!provider) return null;
  history.push({ role: 'user', content: text });
  while (history.length > 10) history.shift();
  if (history[0]?.role !== 'user') history.shift();
  let out;
  try {
    out = await think(provider, keyOf(J(), provider), systemPrompt(), history);
  } catch (e) {
    history.pop();
    log(`KI (${provider}) Fehler: ${e.kind || ''} ${e.message}`);
    if (e.kind === 'key') return { error: e.message + ' Bitte in den Einstellungen unter Jarvis prüfen.' };
    if (e.kind === 'credit') return { error: 'Das Claude-Guthaben ist aufgebraucht.' };
    if (e.kind === 'limit') return { error: 'Mein kostenloses Tageslimit ist erreicht. Bis morgen kann ich nur die eingebauten Befehle.' };
    return { error: 'Ich erreiche mein KI-Gehirn gerade nicht. Ist das Internet da?' };
  }
  const said = [];
  for (const c of out.calls) {
    const cmd = TOOL_CMD[c.name]?.(c.args || {});
    const res = cmd && typeof cmd === 'object' ? cmd.done : cmd ? await local(cmd) : null;
    if (res && typeof res === 'object' && res.confirm) { history.push({ role: 'assistant', content: res.confirm }); return res; }
    if (res !== '') said.push(res || 'Das kann ich leider nicht.');
  }
  const answer = said.length ? said.join(' ') : out.calls.length ? '' : out.text || 'Das kann ich leider nicht.';
  history.push({ role: 'assistant', content: answer });
  return answer;
}
const log = (m) => { if (isApp) invoke('speech_log', { msg: m }).catch(() => {}); };

/** Einstellungen: Schluessel pruefen */
export const testKey = (provider, key) => testBrainKey(provider, key);

// ---------------------------------------------------------------- Start
export function initJarvis(c) {
  ctx = { ...ctx, ...c };
  const pill = document.getElementById('jarvisPill');
  if (pill) {
    pill.onclick = () => {
      if (wakeErr && J().enabled) { c.settings?.('jarvis'); return; }
      J().enabled = !J().enabled; saveSettings('jarvis'); restartWake();
      toast(J().enabled ? `Sag „${J().wake}“, um mich zu rufen.` : 'Sprachassistent aus. Das Mikrofon hört nicht mehr zu.');
    };
    pill.oncontextmenu = (e) => { e.preventDefault(); converse({ greet: false }); };
  }
  listen('wake-word', (e) => converse({ command: typeof e.payload === 'object' ? e.payload?.command || '' : '' }));
  listen('speech-error', (e) => { wakeErr = String(e.payload || 'Fehler'); renderPill(); toast('Jarvis: ' + (wakeErr.startsWith('MIC') ? 'Mikrofon nicht verfügbar. Bitte in den Windows-Datenschutz-Einstellungen erlauben.' : wakeErr), true); });
  listen('wake-error', (e) => {
    wakeErr = String(e.payload || 'Fehler');
    renderPill();
    const m = wakeErr.includes('0x80045509') || wakeErr.includes('PRIVACY') ? 'Jarvis: Bitte in Windows „Online-Spracherkennung“ einschalten.'
      : 'Jarvis kann das Mikrofon nicht nutzen. Details in den Einstellungen unter „Jarvis & Mikrofon“.';
    toast(m, true);
  });
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'j' && !keysInjected()) { e.preventDefault(); converse({ greet: false }); }
  });
  onSettings((k) => { if (k === 'jarvis') renderPill(); });
  window.speechSynthesis?.addEventListener?.('voiceschanged', () => {});
  restartWake();
}
export const wakeError = () => wakeErr;
export { local as runCommand, overlay as _overlay, ai as _ai };
