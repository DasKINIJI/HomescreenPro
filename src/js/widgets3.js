// Widgets aus Version 1.2: Valorant, League-News, Gewohnheiten, Screenshots, Wochenrueckblick.
import { icon } from './icons.js';
import { invoke, isApp, fileSrc } from './api.js';
import { settings, saveSettings, habits, saveHabits, playtime, usage, todoLog, uid } from './store.js';
import { state, on, dayKey, pad, playEntries } from './data.js';
import { loadValorant, loadLolNews, activeValAccount, trackerUrl, valTier, valTierIcon } from './data2.js';
import { toast, openSettings, syncInert, launchFailed } from './ui.js';
import { esc, firstChar } from './widgets.js';
import * as SP from './spotify.js';

const open = (url, name = 'Der Link') => invoke('launch', { target: url, args: '' }).catch((e) => launchFailed(name, e));

function ago(ts) {
  if (!ts) return '';
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 60) return `vor ${Math.max(1, m)} Min.`;
  const h = Math.round(m / 60);
  if (h < 24) return `vor ${h} Std.`;
  const d = Math.round(h / 24);
  return d < 30 ? `vor ${d} T.` : new Date(ts).toLocaleDateString('de-DE');
}
const fmtH = (sec) => {
  sec = Math.round(sec || 0);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  return h ? `${h} h ${pad(m)}` : `${m} min`;
};
const MODES = { Competitive: 'Gewertet', Unrated: 'Ungewertet', Deathmatch: 'Deathmatch', 'Team Deathmatch': 'Team-DM', Swiftplay: 'Swiftplay', 'Spike Rush': 'Spike Rush', Premier: 'Premier', Escalation: 'Eskalation', Custom: 'Benutzerdefiniert' };

// Wochentage einer Woche (Montag zuerst); offset 0 = diese Woche, -1 = letzte Woche
function weekDays(offset = 0) {
  const now = new Date();
  const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) + offset * 7);
  return Array.from({ length: 7 }, (_, i) => new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i));
}
const sumObj = (o) => Object.values(o || {}).reduce((a, b) => a + b, 0);

// Serie (Tage in Folge, an denen das Ziel erreicht wurde)
// Kleine Vorschaubilder statt voller Bilder (ein 4K-Screenshot braucht entpackt ~33 MB).
const THUMBS = new Map();
async function loadThumbs(root) {
  for (const img of root.querySelectorAll('img[data-thumb]')) {
    const p = img.dataset.thumb;
    let src = THUMBS.get(p);
    if (src === undefined) {
      try { src = (await invoke('media_thumb', { path: p })) || ''; } catch { src = ''; }
      THUMBS.set(p, src);
      if (THUMBS.size > 300) THUMBS.delete(THUMBS.keys().next().value);
    }
    if (!img.isConnected) return;
    img.src = src || fileSrc(p);
    if (!src && /\.(mp4|webm|mov|mkv)$/i.test(p)) img.removeAttribute('src');
  }
}

export function habitStreak(h) {
  let n = 0;
  const d = new Date();
  if ((habits.log[dayKey(d)]?.[h.id] || 0) < h.goal) d.setDate(d.getDate() - 1); // heute zaehlt erst, wenn erledigt
  while ((habits.log[dayKey(d)]?.[h.id] || 0) >= h.goal) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

export const WIDGETS3 = {
  // ---------------------------------------------------------------- Valorant
  valorant: {
    mount(body, head) {
      head.querySelector('.title').textContent = 'Valorant';
      const drawHead = () => {
        const v = settings.valorant;
        head.querySelector('.actions').innerHTML = `
          ${v.accounts.length > 1 ? `<select class="btn small" data-acc title="Account wechseln">${v.accounts.map((a, i) => `<option value="${i}" ${i === v.active ? 'selected' : ''}>${esc(a.riotId)}</option>`).join('')}</select>` : ''}
          <button class="btn small" data-tr title="Profil auf tracker.gg öffnen">tracker.gg ${icon('external')}</button>
          <button class="icon-btn" data-r title="Aktualisieren">${icon('refresh')}</button>
          <button class="icon-btn" data-s title="Accounts verwalten">${icon('settings')}</button>`;
        const sel = head.querySelector('[data-acc]');
        if (sel) sel.onchange = () => { settings.valorant.active = +sel.value; saveSettings('valorant'); loadValorant(); };
        head.querySelector('[data-tr]').onclick = () => { const a = activeValAccount(); if (!a) return openSettings('valorant'); open(trackerUrl(a.riotId), 'tracker.gg'); };
        head.querySelector('[data-r]').onclick = () => loadValorant();
        head.querySelector('[data-s]').onclick = () => openSettings('valorant');
      };
      const draw = () => {
        drawHead();
        const V = state.valorant, err = state.valorantError;
        if (err === 'NO_ACCOUNT') {
          body.innerHTML = `<div class="empty"><b style="color:var(--text)">Valorant-Account verknüpfen</b>Trag deine Riot-ID ein (oder die von einem Freund). Du kannst mehrere Accounts hinzufügen und oben umschalten.<button class="btn small primary" data-set>Account hinzufügen</button></div>`;
          body.querySelector('[data-set]').onclick = () => openSettings('valorant'); return;
        }
        if (err === 'NO_KEY' && !V) {
          body.innerHTML = `<div class="empty"><b style="color:var(--text)">Noch ein Schritt: kostenloser Schlüssel</b>Rang und Spiele kommen von der HenrikDev-API. Den Schlüssel bekommst du kostenlos in 2 Minuten, die Anleitung steht in den Einstellungen. Der Knopf „tracker.gg“ oben funktioniert schon jetzt.<button class="btn small primary" data-set>Anleitung öffnen</button></div>`;
          body.querySelector('[data-set]').onclick = () => openSettings('valorant'); return;
        }
        if (!V) { body.innerHTML = `<div class="empty" ${err ? 'style="color:var(--warn)"' : ''}>${err ? esc(err) : 'Lade Valorant-Daten …'}</div>`; return; }
        const r = V.rank;
        const wins = V.matches.filter((m) => m.won === true).length, losses = V.matches.filter((m) => m.won === false).length;
        body.innerHTML = `
          <div class="lol-top">
            ${V.card ? `<img class="lol-icon" src="${esc(V.card)}" alt="" data-err="hide">` : ''}
            <div><b style="font-size:16px">${esc(V.name)}</b> <span style="color:var(--muted)">#${esc(V.tag)}</span>
              <div style="color:var(--muted);font-size:12px">${V.level ? `Level ${V.level}` : ''}${V.matches.length ? `${V.level ? ' · ' : ''}letzte ${V.matches.length}: <b style="color:var(--text)">${wins}S ${losses}N</b>` : ''}</div></div>
            <span style="margin-left:auto;font-size:11px;text-align:right;color:${err && err !== 'NO_KEY' ? 'var(--warn)' : 'var(--dim)'}">${err && err !== 'NO_KEY' ? esc(err) : err === 'NO_KEY' ? 'Schlüssel fehlt, letzter Stand' : state.valorantLoading ? 'lädt …' : esc(ago(V.at))}</span>
          </div>
          <div class="lol-ranks">
            <div class="lol-rank val" style="--tc:#ff4655"><img class="val-tier" src="${valTierIcon(r.id)}" alt="" data-err="hide">
              <div><small>Aktueller Rang</small><b>${esc(valTier(r.name))}</b><span>${r.rr != null ? `${r.rr} RR` : ''}${r.last != null ? ` · letztes Spiel <b style="color:${r.last >= 0 ? 'var(--good)' : 'var(--bad)'}">${r.last >= 0 ? '+' : ''}${r.last}</b>` : ''}</span></div></div>
            <div class="lol-rank val" style="--tc:#f4c874"><img class="val-tier" src="${valTierIcon(r.peakId)}" alt="" data-err="hide">
              <div><small>Höchster Rang</small><b>${r.peakName ? esc(valTier(r.peakName)) : '–'}</b><span>${esc(r.peakSeason || '')}</span></div></div>
          </div>
          <div class="lol-matches">${V.matches.map((m) => `
            <div class="lol-m ${m.won === true ? 'win' : m.won === false ? 'loss' : ''}" title="${esc(m.map)} · ${esc(MODES[m.mode] || m.mode)} · ${ago(m.start)}">
              ${m.agentImg ? `<img src="${esc(m.agentImg)}" alt="" data-err="hide">` : ''}
              <b>${m.k}/${m.d}/${m.a}</b><small>${esc(m.map)}${m.score ? ' ' + m.score : ''}</small><small>${esc(MODES[m.mode] || m.mode)}</small>
            </div>`).join('') || '<div class="empty">Keine Spiele gefunden</div>'}</div>`;
      };
      draw();
      return on('valorant', draw);
    },
  },

  // ---------------------------------------------------------------- League News & Patches
  lolnews: {
    mount(body, head) {
      head.querySelector('.title').textContent = 'League News & Patches';
      head.querySelector('.actions').innerHTML = `<button class="icon-btn" data-r title="Aktualisieren">${icon('refresh')}</button>`;
      head.querySelector('[data-r]').onclick = () => { loadLolNews(); toast('Wird aktualisiert …'); };
      const draw = () => {
        const N = state.lolnews;
        if (!N) { body.innerHTML = `<div class="empty">${state.lolnewsError ? esc(state.lolnewsError) : 'Lade News …'}</div>`; return; }
        const p = N.patch;
        const date = (d) => (Date.parse(d) ? new Date(d).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' }) : '');
        body.innerHTML = `
          ${p ? `<button class="news-patch" data-u="${esc(p.url)}" ${p.image ? `style="background-image:linear-gradient(90deg, rgba(8,8,10,.92) 35%, rgba(8,8,10,.35)), url('${esc(p.image)}')"` : ''}>
            <small>${icon('zap')} Neuester Patch · ${date(p.date)}</small><b>${esc(p.title)}</b><span>Patchnotes lesen ${icon('external')}</span></button>` : ''}
          <div class="news-list">${N.news.slice(0, 6).map((n) => `
            <button class="news-item" data-u="${esc(n.url)}">
              ${n.image ? `<img src="${esc(n.image)}" alt="" loading="lazy" data-err="remove">` : `<span class="ph">${icon('news')}</span>`}
              <span class="nt"><b>${esc(n.title)}</b><small>${[n.category, date(n.date)].filter(Boolean).map(esc).join(' · ')}</small></span>
            </button>`).join('')}</div>`;
        body.querySelectorAll('[data-u]').forEach((b) => (b.onclick = () => open(b.dataset.u, 'Der Artikel')));
      };
      draw();
      return on('lolnews', draw);
    },
  },

  // ---------------------------------------------------------------- Gewohnheiten
  habits: {
    mount(body, head) {
      head.querySelector('.title').textContent = 'Gewohnheiten';
      let edit = false;
      // Wochenrueckblick und Lounge sollen Aenderungen sofort zeigen
      const changed = () => window.dispatchEvent(new Event('habits-changed'));
      head.querySelector('.actions').innerHTML = `<button class="icon-btn" data-e title="Bearbeiten">${icon('edit')}</button>`;
      head.querySelector('[data-e]').onclick = () => { edit = !edit; draw(); };
      const draw = () => {
        const today = dayKey(new Date());
        const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return d; });
        if (edit) {
          body.innerHTML = `<div class="hb-edit">${habits.list.map((h, i) => `
              <div class="add-row"><input class="emoji" data-i="${i}" data-f="icon" value="${esc(h.icon)}" maxlength="16"><input class="grow" data-i="${i}" data-f="name" value="${esc(h.name)}">
              <input type="number" min="1" max="50" data-i="${i}" data-f="goal" value="${h.goal}" title="Ziel pro Tag" style="width:62px"><input data-i="${i}" data-f="unit" value="${esc(h.unit || '')}" placeholder="Einheit" style="width:80px">
              <button class="icon-btn" data-del="${i}">${icon('trash')}</button></div>`).join('')}
            <form class="add-row"><input class="emoji" value="⭐" maxlength="16"><input class="grow" placeholder="Neue Gewohnheit, z. B. Lesen" required><button class="btn small primary">${icon('plus')}</button></form>
            <button class="btn small" data-done style="margin-top:8px">${icon('check')} Fertig</button></div>`;
          body.querySelectorAll('[data-f]').forEach((el) => (el.onchange = () => {
            const h = habits.list[+el.dataset.i], f = el.dataset.f, old = h[f];
            // Symbol: genau ein Emoji (auch zusammengesetzte wie 🏋️‍♂️ bleiben ganz)
            h[f] = f === 'goal' ? Math.max(1, +el.value || 1) : f === 'icon' ? firstChar(el.value.trim()) : el.value.trim();
            // Name und Symbol nie leer speichern
            if ((f === 'name' || f === 'icon') && !h[f]) { h[f] = old || (f === 'name' ? 'Gewohnheit' : '⭐'); el.value = h[f]; }
            saveHabits(); changed();
          }));
          body.querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => { habits.list.splice(+b.dataset.del, 1); saveHabits(); draw(); changed(); }));
          body.querySelector('form').onsubmit = (e) => {
            e.preventDefault(); const [ic, nm] = e.target.querySelectorAll('input');
            const name = nm.value.trim();
            if (!name) { nm.value = ''; nm.focus(); return; }
            habits.list.push({ id: uid(), name, icon: firstChar(ic.value.trim()) || '⭐', goal: 1, unit: '' }); saveHabits(); draw(); changed();
          };
          body.querySelector('[data-done]').onclick = () => { edit = false; draw(); };
          return;
        }
        body.innerHTML = `<div class="habits">${habits.list.map((h) => {
          const c = habits.log[today]?.[h.id] || 0;
          const st = habitStreak(h);
          return `<div class="hb ${c >= h.goal ? 'done' : ''}">
            <span class="hb-ic">${esc(h.icon)}</span>
            <div class="hb-main"><b>${esc(h.name)}</b>
              <div class="hb-week">${days.map((d) => { const v = habits.log[dayKey(d)]?.[h.id] || 0; return `<i class="${v >= h.goal ? 'ok' : v ? 'part' : ''}" title="${d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' })}: ${v}/${h.goal}"></i>`; }).join('')}</div></div>
            <span class="hb-streak ${st ? 'on' : ''}" title="Tage in Folge">${icon('flame')}${st}</span>
            <div class="hb-count"><button data-m="${h.id}" title="Weniger">${icon('minus')}</button><span>${c}/${h.goal}${h.unit ? `<small>${esc(h.unit)}</small>` : ''}</span><button data-p="${h.id}" title="Mehr">${icon('plus')}</button></div>
          </div>`;
        }).join('') || '<div class="empty">Keine Gewohnheiten. Oben auf den Stift klicken.</div>'}</div>`;
        const change = (id, d) => {
          const h = habits.list.find((x) => x.id === id);
          const day = (habits.log[today] ||= {});
          const before = day[id] || 0;
          day[id] = Math.max(0, before + d);
          saveHabits(); draw();
          if (before < h.goal && day[id] >= h.goal) toast(`${h.icon} ${h.name} geschafft! Serie: ${habitStreak(h)} ${habitStreak(h) === 1 ? 'Tag' : 'Tage'}`);
          window.dispatchEvent(new Event('habits-changed'));
        };
        body.querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => change(b.dataset.p, 1)));
        body.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => change(b.dataset.m, -1)));
      };
      draw();
      const a = on('newday', draw);
      return () => a();
    },
  },

  // ---------------------------------------------------------------- Screenshot-Galerie
  gallery: {
    mount(body, head, opts) {
      head.querySelector('.title').textContent = 'Screenshots & Clips';
      head.querySelector('.actions').innerHTML = `<div class="seg"><button data-f="all" class="on">Alle</button><button data-f="img">Bilder</button><button data-f="vid">Clips</button></div>
        <button class="icon-btn" data-r title="Aktualisieren">${icon('refresh')}</button><button class="icon-btn" data-s title="Ordner einstellen">${icon('settings')}</button>`;
      let items = [], filter = 'all', loaded = false;
      head.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => { filter = b.dataset.f; head.querySelectorAll('[data-f]').forEach((x) => x.classList.toggle('on', x === b)); draw(); }));
      head.querySelector('[data-s]').onclick = () => openSettings('gallery');
      const load = async () => {
        try { items = (await invoke('list_media', { extra: settings.gallery.dirs, steamDir: settings.steam.dir || null, limit: 120 })) || []; }
        catch { items = []; }
        loaded = true; draw();
      };
      head.querySelector('[data-r]').onclick = load;
      const list = () => items.filter((m) => filter === 'all' || (filter === 'vid' ? m.video : !m.video));
      const draw = () => {
        const L = list().slice(0, opts?.full ? 120 : 9);
        if (!loaded) { body.innerHTML = '<div class="empty">Suche Screenshots …</div>'; return; }
        if (!L.length && items.length) { body.innerHTML = `<div class="empty">${filter === 'vid' ? 'Keine Clips gefunden. Es gibt nur Bilder.' : 'Keine Bilder gefunden. Es gibt nur Clips.'}</div>`; return; }
        if (!L.length) {
          body.innerHTML = `<div class="empty"><b style="color:var(--text)">Noch keine Screenshots gefunden</b>Gesucht wird in Bilder\\Screenshots (Win + Druck), Videos\\Captures (Win + Alt + Druck), Videos (NVIDIA) und in deinen Steam-Screenshots.<button class="btn small" data-set>Eigenen Ordner hinzufügen</button></div>`;
          body.querySelector('[data-set]').onclick = () => openSettings('gallery'); return;
        }
        body.innerHTML = `<div class="gal ${opts?.full ? 'full' : ''}">${L.map((m, i) => `
          <button class="gal-it" data-i="${i}" title="${esc(m.name)} · ${new Date(m.modified).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}">
            ${isApp ? `<img data-thumb="${esc(m.path)}" alt="">${m.video ? `<span class="vid">${icon('play')}</span>` : ''}` : m.video ? `<video src="${esc(fileSrc(m.path))}#t=1" preload="metadata" muted></video><span class="vid">${icon('play')}</span>` : `<img src="${esc(fileSrc(m.path))}" loading="lazy" alt="">`}
          </button>`).join('')}</div>
          ${!opts?.full && list().length > 9 ? `<div class="drop-hint">${list().length} Dateien · <a href="#" data-all>alle anzeigen</a></div>` : ''}`;
        body.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => lightbox(L, +b.dataset.i)));
        loadThumbs(body);
        const all = body.querySelector('[data-all]');
        if (all) all.onclick = (e) => { e.preventDefault(); window.dispatchEvent(new CustomEvent('show-page', { detail: 'gallery' })); };
      };
      draw(); load();
      const t = setInterval(load, 3 * 60 * 1000);
      return () => clearInterval(t);
    },
  },

  // ---------------------------------------------------------------- Wochenrueckblick
  stats: {
    mount(body, head) {
      head.querySelector('.title').textContent = 'Wochenrückblick';
      let off = 0;
      head.querySelector('.actions').innerHTML = `<button class="icon-btn" data-prev title="Woche davor">${icon('chevL')}</button><span class="wk-lbl"></span><button class="icon-btn" data-next title="Nächste Woche">${icon('chevR')}</button>`;
      head.querySelector('[data-prev]').onclick = () => { off--; draw(); };
      head.querySelector('[data-next]').onclick = () => { if (off < 0) { off++; draw(); } };
      const week = (o, upto = 7) => {
        const days = weekDays(o).slice(0, upto);
        const r = days.map((d) => {
          const k = dayKey(d);
          const done = habits.list.filter((h) => (habits.log[k]?.[h.id] || 0) >= h.goal).length;
          return { d, k, play: playEntries(playtime[k]).reduce((a, [, s]) => a + s, 0), pc: usage[k] || 0, todos: todoLog[k] || 0, habits: done };
        });
        const tot = (f) => r.reduce((a, x) => a + x[f], 0);
        const games = {};
        for (const x of r) for (const [id, s] of playEntries(playtime[x.k])) games[id] = (games[id] || 0) + s;
        return { r, play: tot('play'), pc: tot('pc'), todos: tot('todos'), habits: tot('habits'), games };
      };
      const diff = (a, b, fmt) => {
        if (!b) return '';
        const p = Math.round(((a - b) / b) * 100);
        return `<small class="${p > 0 ? 'up' : p < 0 ? 'down' : ''}">${p > 0 ? '+' : ''}${p} % ggü. Vorwoche${off === 0 ? ' bis heute' : ''}${fmt ? ` (${fmt(b)})` : ''}</small>`;
      };
      const draw = () => {
        const W = week(off);
        // Vergleich fair halten: diese Woche nur mit denselben Tagen der Vorwoche vergleichen
        const P = week(off - 1, off === 0 ? ((new Date().getDay() + 6) % 7) + 1 : 7);
        const days = W.r;
        head.querySelector('.wk-lbl').textContent = off === 0 ? 'Diese Woche' : off === -1 ? 'Letzte Woche' : `${days[0].d.toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' })}–${days[6].d.toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' })}`;
        head.querySelector('[data-next]').disabled = off >= 0;
        const max = Math.max(3600, ...days.map((x) => Math.max(x.pc, x.play)));
        const habitMax = habits.list.length * (off === 0 ? ((new Date().getDay() + 6) % 7) + 1 : 7);
        const top = Object.entries(W.games).filter(([, s]) => s >= 60).sort((a, b) => b[1] - a[1]).slice(0, 5);
        const todayK = dayKey(new Date());
        body.innerHTML = `
          <div class="st-tiles">
            <div class="st-tile"><span>${icon('gamepad')} Spielzeit</span><b>${fmtH(W.play)}</b>${diff(W.play, P.play, fmtH)}</div>
            <div class="st-tile"><span>${icon('monitor')} Aktiv am PC</span><b>${fmtH(W.pc)}</b>${diff(W.pc, P.pc, fmtH)}</div>
            <div class="st-tile"><span>${icon('todo')} To-dos erledigt</span><b>${W.todos}</b>${diff(W.todos, P.todos)}</div>
            <div class="st-tile"><span>${icon('flame')} Gewohnheiten</span><b>${habitMax ? Math.round((W.habits / habitMax) * 100) : 0} %</b><small>${W.habits} von ${habitMax} geschafft${off === 0 ? ' bis heute' : ''}</small></div>
          </div>
          <div class="st-chart" role="img" aria-label="Aktive PC-Zeit und Spielzeit pro Tag">
            ${days.map((x) => `<div class="st-day ${x.k === todayK ? 'today' : ''}" title="${x.d.toLocaleDateString('de-DE', { weekday: 'long' })}: aktiv ${fmtH(x.pc)}, gespielt ${fmtH(x.play)}, ${x.todos} To-dos">
              <div class="st-bars">${x.pc ? `<i class="pc" style="height:${(x.pc / max) * 100}%"></i>` : ''}${x.play ? `<i class="play" style="height:${(x.play / max) * 100}%"></i>` : ''}</div>
              <span>${x.d.toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '')}</span>
              <small>${x.todos ? `${x.todos} ✓` : '&nbsp;'}</small></div>`).join('')}
          </div>
          <div class="st-legend"><span><i class="pc"></i>Aktiv am PC</span><span><i class="play"></i>Spielzeit</span><span>✓ erledigte To-dos</span></div>
          <div class="section-label" style="margin-top:14px">Meistgespielt</div>
          ${top.length ? top.map(([id, s]) => { const g = settings.games.find((x) => x.id === id); return `<div class="pt-row"><span class="pt-name">${esc(g?.icon || '🎮')} ${esc(g?.name || 'Spiel')}</span><span class="pt-bar"><i style="width:${(s / top[0][1]) * 100}%;background:${esc(g?.color || 'var(--accent)')}"></i></span><span class="pt-val">${fmtH(s)}</span></div>`; }).join('')
            : '<div class="empty" style="padding:8px 0">In dieser Woche wurde nichts gespielt.</div>'}
          <div class="drop-hint">„Aktiv am PC“ zählt nur Zeit, in der Maus oder Tastatur benutzt wurden.</div>`;
      };
      draw();
      const a = on('usage', draw), b = on('playtime', draw), c = on('newday', draw);
      const h = () => draw();
      window.addEventListener('habits-changed', h); window.addEventListener('todos-changed', h);
      return () => { a(); b(); c(); window.removeEventListener('habits-changed', h); window.removeEventListener('todos-changed', h); };
    },
  },
  // ---------------------------------------------------------------- Spotify-Suche & Playlists
  spotify: {
    mount(body, head) {
      head.querySelector('.title').textContent = 'Spotify';
      head.querySelector('.actions').innerHTML = `<div class="seg"><button data-v="pl" class="on">Playlists</button><button data-v="res">Suche</button></div><button class="icon-btn" data-s title="Einstellungen">${icon('settings')}</button>`;
      head.querySelector('[data-s]').onclick = () => openSettings('discord');
      let view = 'pl', q = '', res = null, lists = null, err = '', t, opening = false, seq = 0;
      const setView = (v) => { view = v; head.querySelectorAll('[data-v]').forEach((x) => x.classList.toggle('on', x.dataset.v === v)); drawList(); };
      head.querySelectorAll('[data-v]').forEach((b) => (b.onclick = () => setView(b.dataset.v)));
      body.innerHTML = `<form class="sp-search"><span>${icon('search')}</span><input placeholder="Song, Künstler oder Playlist suchen …" autocomplete="off" spellcheck="false"><button class="btn small" type="submit">Suchen</button></form><div class="sp-list"></div>`;
      const inp = body.querySelector('input');
      const listEl = body.querySelector('.sp-list');
      const row = (it) => `<button class="sp-row" data-uri="${esc(it.uri)}" title="Abspielen">
          ${it.img ? `<img src="${esc(it.img)}" alt="" loading="lazy">` : `<span class="ph">${icon('music')}</span>`}
          <span class="sp-t"><b>${esc(it.name)}</b><small>${esc(it.sub || '')}</small></span><span class="sp-play">${icon('play')}</span></button>`;
      const drawList = () => {
        const con = SP.connected();
        if (view === 'res') {
          if (!q) { listEl.innerHTML = '<div class="empty">Tippe oben etwas ein und drücke Enter.</div>'; }
          else if (!con) {
            listEl.innerHTML = opening ? '<div class="empty">Spotify wird geöffnet …</div>'
              : err ? `<div class="empty" style="color:var(--warn)">${esc(err)}</div>`
              : `<div class="empty">Die Suche wurde in der Spotify-App geöffnet.<span>Tipp: Verbinde Spotify in den Einstellungen, dann erscheinen die Treffer direkt hier.</span></div>`;
          }
          else if (err) listEl.innerHTML = `<div class="empty" style="color:var(--warn)">${esc(err)}</div>`;
          else if (!res) listEl.innerHTML = '<div class="empty">Suche …</div>';
          else listEl.innerHTML = (res.tracks.length ? `<div class="section-label" style="margin:4px 0">Songs</div>${res.tracks.map(row).join('')}` : '')
            + (res.playlists.length ? `<div class="section-label" style="margin:10px 0 4px">Playlists</div>${res.playlists.map(row).join('')}` : '')
            || '<div class="empty">Nichts gefunden</div>';
        } else {
          const pinned = settings.spotify.pinned.map((p) => ({ uri: p.uri, name: p.name, sub: 'angeheftet', img: '' }));
          const all = [...(lists || []), ...pinned.filter((p) => !(lists || []).find((l) => l.uri === p.uri))];
          listEl.innerHTML = all.length ? all.map(row).join('')
            : con ? `<div class="empty">${lists ? 'Keine Playlists gefunden' : err ? esc(err) : 'Lade deine Playlists …'}</div>`
            : `<div class="empty"><b style="color:var(--text)">Deine Playlists anzeigen</b>Verbinde Spotify einmal in den Einstellungen. Oder hefte Playlists per Link an (Rechtsklick auf die Playlist in Spotify → Teilen → Link kopieren).<button class="btn small primary" data-set>Einrichten</button></div>`;
          const set = listEl.querySelector('[data-set]'); if (set) set.onclick = () => openSettings('discord');
        }
        listEl.querySelectorAll('[data-uri]').forEach((b) => (b.onclick = async () => {
          try { toast((await SP.play(b.dataset.uri)) ? 'Wird abgespielt' : 'In Spotify geöffnet'); }
          catch (e) { launchFailed('Spotify', e, 'Spotify ist nicht installiert'); }
        }));
      };
      const runSearch = async () => {
        q = inp.value.trim(); if (!q) return;
        // Nur die neueste Suche zaehlt: eine langsamere aeltere Antwort darf die Liste nicht ueberschreiben
        const my = ++seq;
        res = null; err = '';
        if (!SP.connected()) {
          opening = true; setView('res');
          try { await SP.openSearch(q); } catch (e) { if (my === seq) { err = /nicht erlaubt/i.test(String(e)) ? 'Spotify wurde nicht erlaubt. Die Suche konnte nicht geöffnet werden.' : 'Spotify ist nicht installiert. Die Suche konnte nicht geöffnet werden.'; launchFailed('Spotify', e, 'Spotify ist nicht installiert'); } }
          if (my === seq) { opening = false; drawList(); }
          return;
        }
        setView('res');
        let r = null, e2 = '';
        try { r = await SP.search(q); } catch (e) { e2 = 'Suche fehlgeschlagen: ' + e.message; }
        if (my !== seq) return;
        res = r; err = e2;
        drawList();
      };
      body.querySelector('form').onsubmit = (e) => { e.preventDefault(); runSearch(); };
      inp.oninput = () => { if (!SP.connected()) return; clearTimeout(t); t = setTimeout(() => { if (inp.value.trim().length >= 2) runSearch(); }, 450); };
      const loadLists = async () => {
        if (!SP.connected()) { drawList(); return; }
        try { lists = await SP.myPlaylists(); err = ''; } catch (e) { err = 'Playlists konnten nicht geladen werden: ' + e.message; }
        drawList();
      };
      drawList(); loadLists();
      const h = () => { lists = null; loadLists(); };
      window.addEventListener('spotify-changed', h);
      return () => window.removeEventListener('spotify-changed', h);
    },
  },
};

// Grosse Ansicht fuer Screenshots und Clips
function lightbox(list, i) {
  const el = document.createElement('div');
  el.className = 'lightbox';
  const back = document.activeElement;
  const show = () => {
    const m = list[i];
    // Tastaturfokus bleibt in der Bildansicht: auf dem gleichen Knopf (Vor/Zurueck) oder auf Schliessen
    const was = ['prev', 'next'].find((k) => el.contains(document.activeElement) && k in document.activeElement.dataset);
    el.innerHTML = `<div class="lb-top"><b>${esc(m.name)}</b><small>${new Date(m.modified).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })} · ${(m.size / 1e6).toFixed(1)} MB</small>
        <button class="btn small" data-open>${icon('external')} Öffnen</button><button class="btn small" data-dir>${icon('folder')} Im Ordner zeigen</button><button class="icon-btn" data-x>${icon('x')}</button></div>
      <button class="lb-nav l" data-prev ${i ? '' : 'disabled'}>${icon('chevL')}</button>
      ${m.video ? `<video src="${esc(fileSrc(m.path))}" controls autoplay></video>` : `<img src="${esc(fileSrc(m.path))}" alt="">`}
      <button class="lb-nav r" data-next ${i < list.length - 1 ? '' : 'disabled'}>${icon('chevR')}</button>`;
    el.querySelector('[data-x]').onclick = close;
    el.querySelector('[data-prev]').onclick = () => { if (i > 0) { i--; show(); } };
    el.querySelector('[data-next]').onclick = () => { if (i < list.length - 1) { i++; show(); } };
    el.querySelector('[data-open]').onclick = () => invoke('launch', { target: m.path, args: '' }).catch((e) => launchFailed(m.name, e));
    el.querySelector('[data-dir]').onclick = () => (isApp ? invoke('reveal_file', { path: m.path }).catch((e) => toast(String(e?.message || e), true)) : toast('Nur im Programm verfügbar'));
    const nb = was && el.querySelector(`[data-${was}]`);
    (nb && !nb.disabled ? nb : el.querySelector('[data-x]')).focus({ preventScroll: true });
  };
  const key = (e) => {
    // Liegt etwas darueber (Wecker, Timer-Ende …), gehoeren die Tasten diesem: nicht hier blaettern oder schliessen
    if ([...document.querySelectorAll('.lightbox, .alarm-pop')].pop() !== el) return;
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowLeft' && i > 0) { i--; show(); }
    if (e.key === 'ArrowRight' && i < list.length - 1) { i++; show(); }
  };
  function close() {
    el.remove(); window.removeEventListener('keydown', key, true); syncInert();
    if (back?.isConnected && back !== document.body) back.focus({ preventScroll: true });
  }
  el.addEventListener('mousedown', (e) => { if (e.target === el) close(); });
  window.addEventListener('keydown', key, true);
  document.body.appendChild(el);
  syncInert(); // App dahinter sperren: Enter und Tab wirken nur in der Bildansicht
  show();
}
