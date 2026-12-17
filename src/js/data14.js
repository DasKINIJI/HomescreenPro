// Version 1.4: Match-Verlauf, Speicher & Treiber, Geburtstage, Lernplaner, Routinen,
// Fehlerprotokoll und Energiesparen.
import { invoke, isApp } from './api.js';
import { settings, saveSettings, uid } from './store.js';
import { state, on, emit, dayKey, pad } from './data.js';
import { toast } from './ui.js';

// ---------------------------------------------------------------- Fehlerprotokoll
export const errors = [];
export function logError(where, e) {
  const msg = String(e?.message || e || 'Fehler').slice(0, 300);
  errors.unshift({ t: Date.now(), where, msg });
  if (errors.length > 30) errors.pop();
  if (isApp) invoke('speech_log', { msg: `[${where}] ${msg}` }).catch(() => {});
  emit('errors');
}
window.addEventListener('error', (e) => logError('Programm', e.error || e.message));
window.addEventListener('unhandledrejection', (e) => logError('Programm', e.reason));

// ---------------------------------------------------------------- Match-Verlauf
const MKEY = 'homescreen.matches.v1';
export const matchStore = (() => {
  try { return Object.assign({ lol: [], val: [], lolRank: [], valRank: [] }, JSON.parse(localStorage.getItem(MKEY) || '{}')); }
  catch { return { lol: [], val: [], lolRank: [], valRank: [] }; }
})();
const saveMatches = () => { try { localStorage.setItem(MKEY, JSON.stringify(matchStore)); } catch (e) { logError('Match-Verlauf', e); } };

const TIERS = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER'];
const DIVS = { IV: 0, III: 1, II: 2, I: 3 };
/** LoL-Rang als Zahl fuer das Diagramm (100 Punkte pro Division) */
function lolScore(e) {
  const t = TIERS.indexOf(String(e.tier).toUpperCase());
  if (t < 0) return null;
  if (t >= 7) return 7 * 400 + (e.leaguePoints || 0);
  return t * 400 + (DIVS[e.rank] ?? 0) * 100 + (e.leaguePoints || 0);
}
// Solo/Duo-Rang, sonst der erste vorhandene
export const soloEntry = (L) => (L.entries || []).find((e) => e.queueType === 'RANKED_SOLO_5x5') || (L.entries || [])[0];
export const TIER_DE = { IRON: 'Eisen', BRONZE: 'Bronze', SILVER: 'Silber', GOLD: 'Gold', PLATINUM: 'Platin', EMERALD: 'Smaragd', DIAMOND: 'Diamant', MASTER: 'Meister', GRANDMASTER: 'Großmeister', CHALLENGER: 'Herausforderer' };

function mergeList(list, add, key, max = 60) {
  const seen = new Set(list.map(key));
  let n = 0;
  for (const m of add) if (m && !seen.has(key(m))) { list.push(m); seen.add(key(m)); n++; }
  list.sort((a, b) => b.t - a.t);
  list.splice(max);
  return n;
}

function recordLol() {
  const L = state.league;
  if (!L) return;
  const n = mergeList(matchStore.lol, (L.matches || []).map((m) => ({ t: m.end, champ: m.champ, k: m.k, d: m.d, a: m.a, win: m.win, queue: m.queue, dur: m.dur })), (m) => m.t);
  const solo = soloEntry(L);
  if (solo) {
    const score = lolScore(solo);
    const last = matchStore.lolRank[0];
    if (score != null && (!last || last.score !== score)) {
      matchStore.lolRank.unshift({ t: Date.now(), score, tier: solo.tier, rank: solo.rank, lp: solo.leaguePoints, q: solo.queueType });
      matchStore.lolRank.splice(60);
      saveMatches(); emit('matches'); return;
    }
  }
  if (n) { saveMatches(); emit('matches'); }
}

function recordVal() {
  const V = state.valorant;
  if (!V) return;
  let changed = mergeList(matchStore.val, (V.matches || []).map((m) => ({ t: m.start, agent: m.agent, k: m.k, d: m.d, a: m.a, win: m.won, map: m.map, mode: m.mode, score: m.score })), (m) => m.t);
  if (V.history?.length) changed += mergeList(matchStore.valRank, V.history.map((h) => ({ t: h.t, elo: h.elo, change: h.change, tier: h.tier })), (h) => h.t);
  if (changed) { saveMatches(); emit('matches'); }
}

export function matchSummary(kind) {
  const list = (kind === 'val' ? matchStore.val : matchStore.lol).slice(0, 20);
  const done = list.filter((m) => typeof m.win === 'boolean');
  const wins = done.filter((m) => m.win).length;
  const kda = list.length ? list.reduce((s, m) => s + (m.k + m.a) / Math.max(1, m.d), 0) / list.length : 0;
  let streak = 0;
  for (const m of done) { if (m.win === done[0].win) streak++; else break; }
  return { games: done.length, wins, losses: done.length - wins, rate: done.length ? Math.round((wins / done.length) * 100) : 0, kda, streak, streakWin: done[0]?.win };
}

// ---------------------------------------------------------------- Speicher & Treiber
export const pc = { drives: [], folders: null, folderLoading: false, gpu: [], at: 0 };
export async function loadDrives() {
  try { pc.drives = await invoke('drives'); pc.at = Date.now(); } catch (e) { logError('Speicherplatz', e); }
  emit('pc');
}
export async function scanFolders() {
  pc.folderLoading = true; emit('pc');
  try { pc.folders = (await invoke('user_folders')).sort((a, b) => b.size - a.size); } catch (e) { logError('Speicherplatz', e); }
  pc.folderLoading = false; emit('pc');
}
export const fullDrives = () => pc.drives.filter((d) => !d.removable && d.total > 0 && d.free / d.total < 0.1);

export const DRIVER_PAGES = {
  nvidia: 'https://www.nvidia.com/de-de/geforce/drivers/',
  amd: 'https://www.amd.com/de/support/download/drivers.html',
  intel: 'https://www.intel.de/content/www/de/de/support/detect.html',
};
export const vendorOf = (g) => (/nvidia/i.test(g.name + g.vendor) ? 'nvidia' : /amd|radeon|advanced micro/i.test(g.name + g.vendor) ? 'amd' : /intel/i.test(g.name + g.vendor) ? 'intel' : '');
export const driverAgeDays = (g) => (g.date ? Math.floor((Date.now() - new Date(g.date + 'T12:00').getTime()) / 86400000) : null);

export async function checkDrivers(silent = false) {
  try { pc.gpu = await invoke('gpu_drivers'); } catch (e) { logError('Treiber-Check', e); return; }
  emit('pc');
  const d = settings.driver;
  const main = pc.gpu.find((g) => vendorOf(g) === 'nvidia' || vendorOf(g) === 'amd') || pc.gpu[0];
  if (!main) return;
  if (d.lastVersion && d.lastVersion !== main.version && !silent) toast(`Neuer Grafiktreiber installiert: ${main.display}`);
  if (d.lastVersion !== main.version) { d.lastVersion = main.version; saveSettings('driver'); }
  const age = driverAgeDays(main);
  const week = dayKey(new Date()).slice(0, 8) + Math.floor(new Date().getDate() / 7);
  if (!silent && age != null && age > 90 && d.warned !== week) {
    d.warned = week; saveSettings('driver');
    toast(`Dein Grafiktreiber ist ${Math.round(age / 30)} Monate alt. Unter „Speicher & Treiber“ kannst du nach einem Update schauen.`);
  }
}

// ---------------------------------------------------------------- Geburtstage
const MONTHS = ['januar', 'februar', 'märz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember'];
export function nextBirthday(b, from = new Date()) {
  const [m, d] = b.date.split('-').map(Number);
  const today = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  let next = new Date(today.getFullYear(), m - 1, d);
  if (next < today) next = new Date(today.getFullYear() + 1, m - 1, d);
  const days = Math.round((next - today) / 86400000);
  const age = b.year ? next.getFullYear() - b.year : null;
  return { next, days, age };
}
export const upcomingBirthdays = () => settings.birthdays.map((b) => ({ ...b, ...nextBirthday(b) })).sort((a, b) => a.days - b.days);
export function addBirthday(name, date, year) {
  const b = { id: uid(), name: String(name).trim(), date, year: year || null };
  settings.birthdays.push(b); saveSettings('birthdays'); emit('birthdays');
  return b;
}
/** "3. mai", "03.05.", "3.5.2008", "am 3 mai 2008" -> { date: 'MM-DD', year } */
export function parseDay(s) {
  const t = String(s).toLowerCase().replace(/^am\s+/, '').trim();
  let m = t.match(/(\d{1,2})\.?\s*(januar|februar|märz|maerz|april|mai|juni|juli|august|september|oktober|november|dezember)(?:\s+(\d{4}))?/);
  if (m) { const mo = MONTHS.indexOf(m[2].replace('maerz', 'märz')) + 1; return valid(+m[1], mo, m[3]); }
  m = t.match(/(\d{1,2})\.(\d{1,2})\.?(\d{4})?/);
  if (m) return valid(+m[1], +m[2], m[3]);
  return null;
  function valid(d, mo, y) { if (mo < 1 || mo > 12 || d < 1 || d > 31) return null; return { date: `${pad(mo)}-${pad(d)}`, year: y ? +y : null }; }
}
export const birthdayText = (b) => {
  const { days, age } = nextBirthday(b);
  const when = days === 0 ? 'heute' : days === 1 ? 'morgen' : `in ${days} Tagen`;
  return `${b.name} hat ${when} Geburtstag${age ? ` und wird ${age}` : ''}`;
};
export function birthdaysOn(day) {
  const k = dayKey(day).slice(5);
  // 29.02.-Geburtstag: in Jahren ohne Schalttag am 28.02.
  const leap = new Date(day.getFullYear(), 1, 29).getDate() === 29;
  return settings.birthdays.filter((b) => b.date === k || (!leap && k === '02-28' && b.date === '02-29'));
}

// ---------------------------------------------------------------- Lernplaner
export const KINDS = { hausaufgabe: 'Hausaufgabe', test: 'Test', abgabe: 'Abgabe', lernen: 'Lernen' };
export function addStudyTask({ subject, title, due, kind = 'hausaufgabe' }) {
  const st = settings.study;
  let sub = st.subjects.find((s) => s.name.toLowerCase() === String(subject || '').trim().toLowerCase());
  if (!sub && subject) { sub = { id: uid(), name: String(subject).trim().replace(/^./, (c) => c.toUpperCase()), color: SUB_COLORS[st.subjects.length % SUB_COLORS.length] }; st.subjects.push(sub); }
  const t = { id: uid(), subj: sub?.id || '', title: String(title || '').trim(), due: due || dayKey(new Date()), kind, done: false };
  st.tasks.push(t); saveSettings('study'); emit('study');
  return t;
}
export const SUB_COLORS = ['#7c6cff', '#38bdf8', '#22c55e', '#f97316', '#ec4899', '#eab308', '#14b8a6', '#ef4444'];
export const subjectOf = (t) => settings.study.subjects.find((s) => s.id === t.subj);
export function openStudy() {
  const today = dayKey(new Date());
  return settings.study.tasks.filter((t) => !t.done).sort((a, b) => a.due.localeCompare(b.due)).map((t) => ({ ...t, overdue: t.due < today }));
}
/** "freitag", "morgen", "montag", "3.5." -> JJJJ-MM-TT */
export function parseDue(s) {
  const t = String(s || '').toLowerCase().trim();
  const n = new Date();
  if (!t || t === 'heute') return dayKey(n);
  if (t === 'morgen') { n.setDate(n.getDate() + 1); return dayKey(n); }
  if (t === 'übermorgen') { n.setDate(n.getDate() + 2); return dayKey(n); }
  const wd = ['sonntag', 'montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag'].findIndex((d) => t.includes(d));
  if (wd >= 0) { n.setDate(n.getDate() + ((wd - n.getDay() + 7) % 7 || 7)); return dayKey(n); }
  const p = parseDay(t);
  if (p) {
    const [mo, d] = p.date.split('-').map(Number);
    let y = p.year || n.getFullYear();
    if (!p.year && new Date(y, mo - 1, d) < new Date(n.getFullYear(), n.getMonth(), n.getDate())) y++;
    return `${y}-${pad(mo)}-${pad(d)}`;
  }
  return null;
}
export function studyText(maxDays = 1) {
  const limit = new Date(); limit.setDate(limit.getDate() + maxDays);
  const L = dayKey(limit);
  const list = openStudy().filter((t) => t.due <= L);
  if (!list.length) return '';
  const td = dayKey(new Date());
  const tm = new Date(); tm.setDate(tm.getDate() + 1);
  const when = (t) => (t.overdue ? 'überfällig' : t.due === td ? 'heute' : t.due === dayKey(tm) ? 'morgen' : new Date(t.due + 'T12:00').toLocaleDateString('de-DE', { weekday: 'long' }));
  return 'Für die Schule: ' + list.slice(0, 5).map((t) => `${subjectOf(t)?.name ? subjectOf(t).name + ' ' : ''}${KINDS[t.kind] || ''}${t.title ? ': ' + t.title : ''} (${when(t)})`).join(', ') + (list.length > 5 ? ` und ${list.length - 5} weitere` : '') + '.';
}

// ---------------------------------------------------------------- Routinen
export function findRoutine(text) {
  const N = (x) => String(x).toLowerCase().replace(/[^a-z0-9äöüß ]/g, '').replace(/\s+/g, ' ').trim();
  const t = N(text).replace(/^(starte|start|routine|mach|aktiviere)\s+/, '').replace(/^(die\s+)?routine\s+/, '').replace(/\s+(starten|an|los)$/, '');
  return settings.routines.find((r) => [r.name, ...String(r.phrases || '').split(',')].map(N).filter(Boolean).some((p) => p === t || (p.length > 4 && t.includes(p))));
}
export const routineSteps = (r) => String(r.steps || '').split('\n').map((s) => s.trim()).filter(Boolean);

// ---------------------------------------------------------------- Energiesparen
let io;
export function watchCards(grid) {
  io ||= new IntersectionObserver((list) => list.forEach((e) => e.target.classList.toggle('offscreen', !e.isIntersecting)), { threshold: 0 });
  grid.querySelectorAll('.card').forEach((c) => io.observe(c));
}
/** Soll eine Abfrage gerade laufen? (Fenster versteckt/minimiert -> nein) */
const visibleNow = () => !(settings.perf.pauseHidden && document.hidden);

// ---------------------------------------------------------------- Start
export function initData14() {
  on('league', recordLol);
  on('valorant', recordVal);
  recordLol(); recordVal();
  if (isApp) {
    setTimeout(loadDrives, 4000);
    setTimeout(() => checkDrivers(false), 20000);
    setInterval(() => { if (visibleNow()) loadDrives(); }, 10 * 60 * 1000);
    setInterval(() => checkDrivers(false), 6 * 3600 * 1000);
  }
}
