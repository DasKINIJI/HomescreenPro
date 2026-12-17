// HomescreenPro (Version 1.7): zweites Hauptdesign auf Basis des Lounge-Aufbaus.
// Hier stehen die Teile, die nur Pro hat: Jahreszeiten-Szenen im Kopf (Advent, Silvester,
// Geburtstag, Halloween), selbst gezeichnete Formen fuer die Spielkarten und das Spielejahr.
// Alle Grafiken sind eigene SVG-Zeichnungen, keine fremden Bilder.
import { settings, playtime } from './store.js';
import { state, pad } from './data.js';
import { isMyBirthday } from './friends.js';
import { esc } from './widgets.js';

export const isPro = () => settings.design === 'pro';

// ---------------------------------------------------------------- Jahreszeit
function fourthAdvent(y) { const d = new Date(y, 11, 24); d.setDate(24 - d.getDay()); return d; }
export function adventInfo(now = new Date()) {
  const y = now.getFullYear();
  const a4 = fourthAdvent(y);
  const a1 = new Date(a4); a1.setDate(a4.getDate() - 21);
  const today = new Date(y, now.getMonth(), now.getDate());
  if (today < a1 || today > new Date(y, 11, 26)) return null;
  let lit = 0, next = null;
  for (let i = 0; i < 4; i++) { const d = new Date(a1); d.setDate(a1.getDate() + i * 7); if (d <= today) lit = i + 1; else if (!next) next = { n: i + 1, d }; }
  return { lit, next, day: now.getMonth() === 11 ? now.getDate() : 0 };
}
export function season(now = new Date()) {
  const sc = settings.pro.scenes, m = now.getMonth(), d = now.getDate();
  if (sc.birthday && isMyBirthday(now)) return 'birthday';
  if (sc.newyear && ((m === 11 && d >= 27) || (m === 0 && d === 1))) return 'newyear';
  if (sc.halloween && m === 9 && d >= 24) return 'halloween';
  if (sc.advent && adventInfo(now)) return 'advent';
  return 'normal';
}

// ---------------------------------------------------------------- Kleine Helfer
function rnd(seed) { let x = seed; return () => { x = (x * 9301 + 49297) % 233280; return x / 233280; }; }
const fmtH = (s) => { const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return h ? `${h} h ${m} min` : `${m} min`; };
export function flame(x, y, on = true, k = 1) {
  if (!on) return `<path d="M${x} ${y - 3} q${4 * k} ${-9 * k} ${-2 * k} ${-17 * k} q${6 * k} ${-8 * k} 0 ${-15 * k}" stroke="#9a9aa2" stroke-width="1.4" fill="none" opacity=".45" class="pro-smoke"/>`;
  return `<g class="pro-flame" style="transform-origin:${x}px ${y}px"><ellipse cx="${x}" cy="${y - 13 * k}" rx="${13 * k}" ry="${20 * k}" fill="#ffb84a" opacity=".16"/>
    <path d="M${x} ${y - 28 * k} C${x + 7 * k} ${y - 17 * k} ${x + 6 * k} ${y - 6 * k} ${x} ${y - 3 * k} C${x - 6 * k} ${y - 6 * k} ${x - 7 * k} ${y - 17 * k} ${x} ${y - 28 * k}Z" fill="#ffd36b"/>
    <path d="M${x} ${y - 19 * k} C${x + 3 * k} ${y - 12 * k} ${x + 3 * k} ${y - 8 * k} ${x} ${y - 5 * k} C${x - 3 * k} ${y - 8 * k} ${x - 3 * k} ${y - 12 * k} ${x} ${y - 19 * k}Z" fill="#fff6d0"/></g>`;
}
function stars(n, seed, h = 150) { const r = rnd(seed); let s = ''; for (let i = 0; i < n; i++) s += `<circle cx="${(r() * 1920).toFixed(1)}" cy="${(r() * h).toFixed(1)}" r="${(r() * 1.1 + 0.2).toFixed(2)}" fill="#fff" opacity="${(r() * 0.6).toFixed(2)}"/>`; return s; }

// ---------------------------------------------------------------- Szenen
// bg: ganze Breite (darf gestreckt werden), art: feste Groesse in der Mitte
function sceneNewYear() {
  const r = rnd(7);
  let sky = '', p = 'M0 176 ', x = 0;
  while (x < 1920) { const w = 18 + r() * 44, h = 6 + r() * 26; p += `L${x} ${176 - h} L${x + w} ${176 - h} `; x += w; }
  sky += `<path d="${p} L1920 176 Z" fill="#07070a"/>`;
  for (let i = 0; i < 90; i++) sky += `<circle cx="${(r() * 1920).toFixed(1)}" cy="${(162 + r() * 12).toFixed(1)}" r="1" fill="#f6d17a" opacity="${r().toFixed(2)}"/>`;
  const bursts = [[110, 66, 42, '#f3d27a'], [330, 72, 58, '#f6c35a'], [560, 60, 44, '#e9b04c'], [690, 108, 20, '#ffd98a']];
  let art = '';
  bursts.forEach(([cx, cy, R, c], b) => {
    let rays = '';
    for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2, l = R * (0.55 + r() * 0.45), l0 = R * 0.18; rays += `<line x1="${(cx + Math.cos(a) * l0).toFixed(1)}" y1="${(cy + Math.sin(a) * l0).toFixed(1)}" x2="${(cx + Math.cos(a) * l).toFixed(1)}" y2="${(cy + Math.sin(a) * l).toFixed(1)}" stroke="${c}" stroke-width="${(1 + r() * 1.5).toFixed(1)}" stroke-linecap="round" opacity="${(0.5 + r() * 0.5).toFixed(2)}"/>`; }
    art += `<g class="pro-burst" style="transform-origin:${cx}px ${cy}px;animation-delay:${b * 0.9}s">${rays}<circle cx="${cx}" cy="${cy}" r="3" fill="#fff"/></g>`;
  });
  art += `<path d="M190 176 L190 122 Q205 94 220 122 L220 176 Z" fill="#07070a"/><rect x="203" y="74" width="4" height="30" fill="#07070a"/>`;
  return { bg: `<svg class="pro-bg" viewBox="0 0 1920 176" preserveAspectRatio="none">${stars(70, 3)}${sky}</svg>`, art: `<svg class="pro-art" viewBox="0 0 740 176" width="740" height="176">${art}</svg>` };
}
function cake(out) {
  let s = '<defs><linearGradient id="proCk" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff4e6"/><stop offset="1" stop-color="#e9d2b8"/></linearGradient></defs>';
  s += '<ellipse cx="100" cy="164" rx="92" ry="10" fill="#d9d9dd"/><ellipse cx="100" cy="160" rx="92" ry="10" fill="#f2f2f4"/>';
  s += '<rect x="30" y="100" width="140" height="58" rx="6" fill="url(#proCk)"/><rect x="30" y="124" width="140" height="7" fill="#d86a86"/><rect x="30" y="142" width="140" height="5" fill="#b9854f"/>';
  s += '<ellipse cx="100" cy="100" rx="70" ry="12" fill="#fff8ee"/>';
  for (let i = 0; i < 14; i++) s += `<path d="M${32 + i * 10} 100 q5 8 10 0" fill="#fff8ee"/>`;
  for (let i = 0; i < 11; i++) s += `<circle cx="${36 + i * 12.8}" cy="${102 + (i % 2) * 3}" r="4.2" fill="${['#c8324d', '#6b2c7a', '#e9a2b4'][i % 3]}"/>`;
  [62, 79, 96, 113, 130].forEach((x, i) => {
    const top = 58 + (i % 2) * 6;
    s += `<rect x="${x - 3}" y="${top}" width="6" height="${42 - (i % 2) * 6}" rx="2" fill="${['#f5c6d0', '#ffe08a', '#bde0fe', '#f5c6d0', '#c8f7c5'][i]}"/>` + flame(x, top, !out);
  });
  return `<svg class="pro-art pro-cake" viewBox="0 0 200 176" width="200" height="176">${s}</svg>`;
}
function pumpkin(cx, cy, R) {
  return `<g><ellipse cx="${cx}" cy="${cy + R * 0.9}" rx="${R * 1.5}" ry="${R * 0.18}" fill="#f08a2a" opacity=".12"/>
    <ellipse cx="${cx - R * 0.45}" cy="${cy}" rx="${R * 0.62}" ry="${R * 0.85}" fill="#c9561a"/><ellipse cx="${cx + R * 0.45}" cy="${cy}" rx="${R * 0.62}" ry="${R * 0.85}" fill="#c9561a"/>
    <ellipse cx="${cx}" cy="${cy}" rx="${R * 0.6}" ry="${R * 0.9}" fill="#e06d1f"/><rect x="${cx - 3}" y="${cy - R * 1.08}" width="7" height="${R * 0.3}" rx="2" fill="#4b5d2a"/>
    <g class="pro-glow"><polygon points="${cx - R * 0.45},${cy - R * 0.15} ${cx - R * 0.2},${cy - R * 0.15} ${cx - R * 0.32},${cy - R * 0.42}" fill="#ffd36b"/>
    <polygon points="${cx + R * 0.2},${cy - R * 0.15} ${cx + R * 0.45},${cy - R * 0.15} ${cx + R * 0.32},${cy - R * 0.42}" fill="#ffd36b"/>
    <path d="M${cx - R * 0.5} ${cy + R * 0.15} L${cx - R * 0.3} ${cy + R * 0.3} L${cx - R * 0.1} ${cy + R * 0.18} L${cx + R * 0.1} ${cy + R * 0.32} L${cx + R * 0.3} ${cy + R * 0.18} L${cx + R * 0.5} ${cy + R * 0.15} Q${cx} ${cy + R * 0.7} ${cx - R * 0.5} ${cy + R * 0.15}Z" fill="#ffd36b"/></g></g>`;
}
function sceneHalloween() {
  let a = '';
  [[44, 160, 40], [70, 150, 52], [96, 155, 46]].forEach(([x, y, h]) => { a += `<rect x="${x - 9}" y="${y - h}" width="18" height="${h}" rx="3" fill="#d8c79c"/>`; });
  a += `<rect x="6" y="150" width="12" height="16" rx="3" fill="#efe4c4"/>` + flame(12, 150);
  a += pumpkin(300, 130, 32) + pumpkin(380, 120, 42) + pumpkin(452, 142, 20);
  a += '<circle cx="760" cy="58" r="34" fill="#fff" opacity=".07"/><circle cx="760" cy="58" r="22" fill="#f4f1e6"/><circle cx="772" cy="50" r="20" fill="#141623"/>';
  const bat = (x, y, k) => `<path class="pro-bat" transform="translate(${x} ${y}) scale(${k})" d="M0 0 q8 -10 16 -2 q4 -6 8 0 q4 -6 8 0 q8 -8 16 2 q-10 0 -14 8 q-4 -4 -10 -2 q-6 -2 -10 2 q-4 -8 -14 -8z" fill="#08080c"/>`;
  a += bat(830, 66, 1) + bat(890, 92, 1.3) + bat(950, 56, 0.8) + bat(680, 96, 0.7);
  return { bg: `<svg class="pro-bg" viewBox="0 0 1920 176" preserveAspectRatio="none">${stars(80, 5)}</svg>`, art: `<svg class="pro-art" viewBox="0 0 1000 176" width="1000" height="176">${a}</svg>` };
}
function wreath(lit) {
  const r = rnd(11); let s = ''; const cx = 160, cy = 126;
  for (let i = 0; i < 480; i++) {
    const a = r() * Math.PI * 2, rr = 118 + (r() - 0.5) * 44, x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr * 0.32, b = a + (r() - 0.5) * 1.4;
    s += `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${(x + Math.cos(b) * 13).toFixed(1)}" y2="${(y + Math.sin(b) * 5).toFixed(1)}" stroke="${['#1f4d34', '#2b6343', '#183d2a', '#3a7a52'][i % 4]}" stroke-width="2.2" stroke-linecap="round"/>`;
  }
  for (let i = 0; i < 14; i++) { const a = r() * Math.PI * 2; s += `<circle cx="${(cx + Math.cos(a) * 118).toFixed(1)}" cy="${(cy + Math.sin(a) * 37).toFixed(1)}" r="4" fill="#a8292f"/>`; }
  s += `<path d="M${cx} ${cy + 38} l-18 -10 v20z M${cx} ${cy + 38} l18 -10 v20z" fill="#b3262d"/>`;
  [[cx - 122, cy - 8, 40], [cx - 40, cy - 26, 50], [cx + 44, cy - 30, 46], [cx + 118, cy - 12, 42]].forEach(([x, y, h], i) => {
    s += `<rect x="${x - 12}" y="${y - h}" width="24" height="${h}" rx="4" fill="#efe6d2"/>` + flame(x, y - h, i < lit);
  });
  return `<svg class="pro-art" viewBox="0 0 320 176" width="320" height="176">${s}</svg>`;
}

/** Wochen-Spielzeit pro Spiel (fuer Adventskalender-Tuerchen) */
function weekTop() {
  const sum = {};
  for (let i = 0; i < 7; i++) { const d = new Date(); d.setDate(d.getDate() - i); const k = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; for (const [g, s] of Object.entries(playtime[k] || {})) sum[g] = (sum[g] || 0) + s; }
  const best = Object.entries(sum).filter(([, v]) => v >= 60).sort((a, b) => b[1] - a[1])[0];
  if (!best) return null;
  const g = settings.games.find((x) => x.id === best[0]);
  return g ? `${g.name} · ${fmtH(best[1])} diese Woche` : null;
}

/** Kopfbereich je Jahreszeit: { cls, bg, art, extra, dateBig, sub } */
export function sceneFor(s, now, opts = {}) {
  const y = now.getFullYear();
  if (s === 'newyear') {
    const m = now.getMonth(), target = new Date(m === 0 ? y : y + 1, 0, 1);
    const diff = target - now;
    let big;
    if (m === 0) big = `Frohes neues Jahr ${y}!`;
    else if (diff < 86400000) { const h = Math.floor(diff / 3600000), mi = Math.floor((diff % 3600000) / 60000); big = `noch ${h ? `${h} h ` : ''}${mi} min bis ${y + 1}`; }
    else big = `noch ${Math.ceil(diff / 86400000)} Tage bis ${y + 1}`;
    return { ...sceneNewYear(), big };
  }
  if (s === 'birthday') {
    const out = opts.candlesOut;
    const sunsetB = state.weather?.daily?.sunset?.[0]?.slice(11);
    return { bg: '', art: cake(out), sub: sunsetB ? `Sonnenuntergang ${sunsetB}` : '', extra: `<div class="pro-bday"><b>${out ? 'Wünsch dir was' : 'Alles Gute zum Geburtstag'}${settings.name ? `, ${esc(settings.name)}` : ''}!</b><small>${out ? 'Die Kerzen sind aus.' : settings.jarvis.enabled ? 'Sag „Jarvis, Kerzen auspusten“ oder klick auf die Torte' : 'Klick auf die Torte, um die Kerzen auszupusten'}</small></div>` };
  }
  if (s === 'halloween') {
    const mid = new Date(y, 9, 31, 24, 0), diff = mid - now;
    const sub = now.getDate() === 31 ? `noch ${Math.floor(diff / 3600000)} h ${Math.floor((diff % 3600000) / 60000)} min bis Mitternacht` : `noch ${31 - now.getDate()} Tage bis Halloween`;
    return { ...sceneHalloween(), sub };
  }
  if (s === 'advent') {
    const A = adventInfo(now);
    const day = A.day;
    const doors = Array.from({ length: 24 }, (_, i) => i + 1).map((n) => `<i class="${n < day ? 'past' : n === day ? 'today' : ''}${n === 24 ? ' wide' : ''}">${n === day ? '' : n}</i>`).join('');
    const nextTxt = A.next ? `${A.next.n}. Advent am Sonntag, ${A.next.d.getDate()}.12.` : day >= 24 ? 'Frohe Weihnachten!' : `${A.lit}. Advent`;
    const top = weekTop();
    return {
      bg: '', art: wreath(A.lit),
      extra: `<div class="pro-adv"><div class="pro-adv-t"><div><small>Adventskalender</small><b>${nextTxt}</b></div>${day && day <= 24 ? `<div><small>Türchen ${day} · heute</small><b>${esc(top || 'Heute noch nichts gespielt')}</b></div>` : ''}</div><div class="pro-doors">${doors}</div></div>`,
    };
  }
  const sunset = state.weather?.daily?.sunset?.[0]?.slice(11);
  return { bg: '', art: '', sub: sunset ? `Sonnenuntergang ${sunset}` : '' };
}

// ---------------------------------------------------------------- Spielkarten-Formen
const SHAPES = [
  [/league/i, (W, H) => `<circle cx="${W * 0.78}" cy="${H * 0.18}" r="${Math.min(W, H) * 0.62}" fill="none" stroke="#c9a03c" stroke-width="${Math.min(W, H) * 0.17}"/>`],
  [/valorant/i, (W, H) => `<polygon points="${W * 0.36},0 ${W},0 ${W},${H * 0.62}" fill="#f2464f"/>`],
  [/counter|cs2|csgo/i, (W, H) => `<polygon points="0,0 ${W},0 ${W},${H * 0.38} 0,${H * 0.56}" fill="#e08a2b"/>`],
  [/elden/i, (W, H) => `<circle cx="${W / 2}" cy="${H * 0.38}" r="${Math.min(W, H) * 0.32}" fill="none" stroke="#c8ac72" stroke-width="7"/>`],
  [/apex/i, (W, H) => `<polygon points="${W / 2},${H * 0.1} ${W * 0.86},${H * 0.56} ${W * 0.14},${H * 0.56}" fill="#d2443a"/>`],
  [/^rust\b|rust$/i, (W, H) => `<rect x="0" y="0" width="${W}" height="${H * 0.45}" fill="#a1502a"/>`],
  [/phasmo/i, (W, H) => `<rect x="${W * 0.62}" y="${H * 0.12}" width="${W * 0.2}" height="${H * 0.6}" fill="#1d1d24"/><polygon points="${W * 0.65},${H * 0.15} ${W * 0.78},${H * 0.2} ${W * 0.95},${H} ${W * 0.62},${H}" fill="#fff" opacity=".06"/>`],
  [/dead by daylight|dbd/i, (W, H) => `<path d="M${W * 0.55} 0 V${H * 0.3} a${W * 0.16} ${W * 0.16} 0 0 1 ${-W * 0.32} 0 l${W * 0.06} ${-H * 0.05}" fill="none" stroke="#c0392b" stroke-width="12" stroke-linecap="round"/>`],
  [/minecraft/i, (W, H) => [0, 1, 2, 3].map((i) => `<rect x="${W * 0.2 + (i % 2) * W * 0.3}" y="${H * 0.1 + Math.floor(i / 2) * W * 0.3}" width="${W * 0.28}" height="${W * 0.28}" fill="${['#5a9e3a', '#6fb544', '#4d8a31', '#7c5a3a'][i]}"/>`).join('')],
  [/fortnite/i, (W, H) => `<polygon points="${W * 0.2},0 ${W * 0.5},0 ${W * 0.1},${H * 0.7} ${-W * 0.2},${H * 0.7}" fill="#8b5cf6"/><polygon points="${W * 0.62},0 ${W * 0.8},0 ${W * 0.4},${H * 0.7} ${W * 0.22},${H * 0.7}" fill="#38bdf8"/>`],
  [/overwatch/i, (W, H) => `<circle cx="${W / 2}" cy="${H * 0.36}" r="${Math.min(W, H) * 0.3}" fill="none" stroke="#f99e1a" stroke-width="${Math.min(W, H) * 0.09}"/>`],
  [/rocket/i, (W, H) => `<circle cx="${W * 0.35}" cy="${H * 0.3}" r="${W * 0.2}" fill="#2f80ed"/><circle cx="${W * 0.68}" cy="${H * 0.42}" r="${W * 0.16}" fill="#f2994a"/>`],
  [/gta|grand theft/i, (W, H) => [0, 1, 2].map((i) => `<rect x="0" y="${H * (0.08 + i * 0.14)}" width="${W}" height="${H * 0.08}" fill="#57a64a" opacity="${1 - i * 0.25}"/>`).join('')],
];
const GENERIC = [
  (W, H, c) => `<circle cx="${W * 0.7}" cy="${H * 0.2}" r="${Math.min(W, H) * 0.45}" fill="${c}"/>`,
  (W, H, c) => `<rect x="0" y="0" width="${W}" height="${H * 0.4}" fill="${c}"/>`,
  (W, H, c) => `<polygon points="${W * 0.15},${H * 0.55} ${W * 0.5},${H * 0.08} ${W * 0.85},${H * 0.55}" fill="${c}"/>`,
  (W, H, c) => `<path d="M${W} 0 A${W * 0.7} ${W * 0.7} 0 0 0 ${W * 0.3} ${W * 0.7} L${W} ${W * 0.7} Z" fill="${c}"/>`,
  (W, H, c) => `<circle cx="${W / 2}" cy="${H * 0.36}" r="${Math.min(W, H) * 0.28}" fill="none" stroke="${c}" stroke-width="8"/>`,
];
function hash(s) { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h); }
/** Gezeichnete Form fuer eine Spielkarte (sel = breite Karte) */
export function gameArt(g, sel) {
  const W = sel ? 600 : 240, H = 300;
  const txt = `${g.name} ${g.args || ''}`;
  const hit = SHAPES.find(([re]) => re.test(txt));
  const shape = hit ? hit[1](W, H) : GENERIC[hash(g.name) % GENERIC.length](W, H, /^#[0-9a-f]{6}$/i.test(g.color || '') ? g.color : `hsl(${hash(g.name) % 360} 55% 50%)`);
  return `<svg class="pro-shape" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMin slice">${shape}</svg>`;
}

// ---------------------------------------------------------------- Spielejahr
export function yearStats(y = new Date().getFullYear()) {
  const per = {}; let total = 0, best = null;
  for (const [day, games] of Object.entries(playtime)) {
    if (!day.startsWith(`${y}-`)) continue;
    let ds = 0;
    for (const [g, s] of Object.entries(games || {})) { per[g] = (per[g] || 0) + s; total += s; ds += s; }
    if (!best || ds > best.s) best = { day, s: ds };
  }
  const name = (id) => settings.games.find((x) => x.id === id)?.name || null;
  const top = Object.entries(per).map(([id, s]) => ({ n: name(id), s })).filter((x) => x.n && x.s >= 60).sort((a, b) => b.s - a.s).slice(0, 4);
  const mk = `${y}-${pad(new Date().getMonth() + 1)}`;
  const month = {};
  for (const [day, games] of Object.entries(playtime)) if (day.startsWith(mk)) for (const [g, s] of Object.entries(games || {})) month[g] = (month[g] || 0) + s;
  const mTop = Object.entries(month).filter(([, v]) => v >= 60).sort((a, b) => b[1] - a[1])[0];
  return { total, best, top, monthTop: mTop ? name(mTop[0]) : null };
}
export { fmtH };
