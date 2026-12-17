// Widgets aus Version 1.4: Match-Verlauf, Speicher & Treiber, Geburtstage, Lernplaner.
import { icon } from './icons.js';
import { invoke } from './api.js';
import { settings, saveSettings } from './store.js';
import { on, dayKey } from './data.js';
import { toast, openSettings, launchFailed } from './ui.js';
import { esc } from './widgets.js';
import {
  matchStore, matchSummary, TIER_DE, pc, loadDrives, scanFolders, checkDrivers, DRIVER_PAGES, vendorOf, driverAgeDays,
  upcomingBirthdays, addBirthday, parseDay, openStudy, subjectOf, addStudyTask, KINDS, parseDue,
} from './data14.js';

const open = (url, name = 'Die Seite') => invoke('launch', { target: url, args: '' }).catch((e) => launchFailed(name, e));
const ago = (t) => {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 60) return `vor ${Math.max(1, m)} Min`;
  if (m < 1440) return `vor ${Math.round(m / 60)} Std`;
  return `vor ${Math.round(m / 1440)} T`;
};
const gb = (b) => (b >= 1e12 ? (b / 1e12).toFixed(1) + ' TB' : b >= 1e9 ? Math.round(b / 1e9) + ' GB' : Math.round(b / 1e6) + ' MB');

/** Einfaches Liniendiagramm als SVG */
function lineChart(points, { h = 70, color = 'var(--accent)', label = (v) => v } = {}) {
  if (points.length < 2) return `<div class="mh-chart empty-chart">Für den Verlauf braucht es mindestens zwei Werte. Spiel ein paar Runden, dann füllt sich das Diagramm.</div>`;
  const W = 300;
  const xs = points.map((p) => p.t), ys = points.map((p) => p.v);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const X = (t) => (x1 === x0 ? W / 2 : ((t - x0) / (x1 - x0)) * (W - 8) + 4);
  const Y = (v) => (y1 === y0 ? h / 2 : h - 6 - ((v - y0) / (y1 - y0)) * (h - 12));
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${Y(p.v).toFixed(1)}`).join(' ');
  const last = points[points.length - 1];
  return `<div class="mh-chart"><svg viewBox="0 0 ${W} ${h}" preserveAspectRatio="none"><path d="${d} L${X(last.t)},${h} L${X(points[0].t)},${h} Z" fill="${color}" opacity=".12"/><path d="${d}" fill="none" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>
    <span class="mh-lo">${esc(label(y0))}</span><span class="mh-hi">${esc(label(y1))}</span></div>`;
}

export const WIDGETS5 = {
  // ---------------------------------------------------------------- Match-Verlauf
  matches: {
    mount(body, head) {
      head.querySelector('.title').textContent = 'Match-Verlauf';
      let kind = settings.matchTab || 'lol';
      head.querySelector('.actions').innerHTML = `<div class="seg"><button data-k="lol">LoL</button><button data-k="val">Valorant</button></div>`;
      const seg = () => head.querySelectorAll('[data-k]').forEach((b) => b.classList.toggle('on', b.dataset.k === kind));
      head.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => { kind = b.dataset.k; settings.matchTab = kind; saveSettings('matchTab'); seg(); draw(); }));
      seg();
      const draw = () => {
        const list = kind === 'val' ? matchStore.val : matchStore.lol;
        if (!list.length) {
          body.innerHTML = `<div class="empty">${kind === 'val' ? 'Noch keine Valorant-Runden gespeichert. Dafür im Valorant-Widget einen Account mit HenrikDev-Schlüssel verbinden.' : 'Noch keine LoL-Runden gespeichert. Öffne einmal den League-Client, dann werden deine Runden hier gesammelt.'}</div>`;
          return;
        }
        const s = matchSummary(kind);
        const chart = kind === 'val'
          ? lineChart(matchStore.valRank.slice(0, 30).reverse().map((h) => ({ t: h.t, v: h.elo })), { label: (v) => `${Math.round(v)} Elo` })
          : lineChart(matchStore.lolRank.slice(0, 30).reverse().map((h) => ({ t: h.t, v: h.score })), { label: (v) => { const t = Math.min(9, Math.floor(v / 400)); return `${TIER_DE[['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER'][t]] || ''}`; } });
        const rank = kind === 'val' ? matchStore.valRank[0] : matchStore.lolRank[0];
        const rankTxt = !rank ? '' : kind === 'val' ? `${esc(rank.tier || '')} · ${rank.elo} Elo` : `${TIER_DE[rank.tier] || rank.tier} ${rank.rank || ''} · ${rank.lp} LP`;
        body.innerHTML = `
          <div class="mh-sum"><div><b>${s.rate} %</b><small>Siege (${s.wins} S / ${s.losses} N)</small></div><div><b>${s.kda.toFixed(1)}</b><small>Ø KDA</small></div><div><b class="${s.streakWin ? 'good' : 'bad'}">${s.streak}×</b><small>${s.streakWin ? 'Siegesserie' : 'Niederlagen in Folge'}</small></div></div>
          ${rankTxt ? `<div class="mh-rank">${icon('trophy')} ${rankTxt}</div>` : ''}
          ${chart}
          <div class="mh-list">${list.slice(0, 8).map((m) => `<div class="mh-row ${m.win === true ? 'w' : m.win === false ? 'l' : ''}"><b>${esc(kind === 'val' ? m.agent : m.champ)}</b><span>${m.k}/${m.d}/${m.a}</span><span class="muted">${esc(kind === 'val' ? [m.map, m.score].filter(Boolean).join(' · ') : '')}</span><small>${ago(m.t)}</small></div>`).join('')}</div>`;
      };
      draw();
      const a = on('matches', draw);
      return () => a();
    },
  },

  // ---------------------------------------------------------------- Speicher & Treiber
  pccheck: {
    mount(body, head) {
      head.querySelector('.title').textContent = 'Speicher & Treiber';
      head.querySelector('.actions').innerHTML = `<button class="icon-btn" data-r title="Aktualisieren">${icon('refresh')}</button>`;
      head.querySelector('[data-r]').onclick = () => { loadDrives(); checkDrivers(true); };
      const draw = () => {
        const drives = pc.drives.filter((d) => d.total > 0);
        const g = pc.gpu.find((x) => vendorOf(x) === 'nvidia' || vendorOf(x) === 'amd') || pc.gpu[0];
        const age = g ? driverAgeDays(g) : null;
        body.innerHTML = `
          <div class="dr-list">${drives.map((d) => { const used = 1 - d.free / d.total; return `<div class="dr-row ${used > 0.9 ? 'dr-full' : ''}"><div class="dr-top"><b>${esc(d.mount.replace(/\\$/, ''))}</b><span>${esc(d.name || '')}</span><small>${gb(d.free)} frei von ${gb(d.total)}</small></div><div class="dr-bar"><i style="width:${Math.round(used * 100)}%"></i></div></div>`; }).join('') || '<div class="empty">Laufwerke werden geladen …</div>'}</div>
          <div class="dr-actions"><button class="btn small" data-scan ${pc.folderLoading ? 'disabled' : ''}>${icon('folder')} ${pc.folderLoading ? 'Wird gemessen …' : 'Größte Ordner'}</button><button class="btn small" data-sense>${icon('settings')} Speicher aufräumen</button></div>
          ${pc.folders ? `<div class="dr-folders">${pc.folders.map((f) => `<button class="dr-f" data-p="${esc(f.path)}"><span>${esc(f.name)}</span><b>${f.partial ? '> ' : ''}${gb(f.size)}</b></button>`).join('')}</div>` : ''}
          ${g ? `<div class="drv ${age > 90 ? 'old' : ''}"><div><b>${esc(g.name)}</b><small>Treiber ${esc(g.display)}${g.date ? ' vom ' + new Date(g.date + 'T12:00').toLocaleDateString('de-DE') : ''}${age != null ? ` · ${age > 90 ? `${Math.round(age / 30)} Monate alt, Update empfohlen` : 'aktuell genug'}` : ''}</small></div>${vendorOf(g) ? `<button class="btn small" data-drv>${icon('download')} Nach Update schauen</button>` : ''}</div>` : ''}`;
        body.querySelector('[data-scan]').onclick = () => scanFolders();
        body.querySelector('[data-sense]').onclick = () => open('ms-settings:storagesense');
        body.querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => invoke('open_folder', { path: b.dataset.p }).catch(() => {})));
        const dv = body.querySelector('[data-drv]');
        if (dv) dv.onclick = () => open(DRIVER_PAGES[vendorOf(g)]);
      };
      draw();
      if (!pc.drives.length) loadDrives();
      if (!pc.gpu.length) checkDrivers(true);
      const a = on('pc', draw);
      return () => a();
    },
  },

  // ---------------------------------------------------------------- Geburtstage
  birthdays: {
    mount(body, head) {
      head.querySelector('.title').textContent = 'Geburtstage';
      head.querySelector('.actions').innerHTML = `<button class="icon-btn" data-add title="Geburtstag eintragen">${icon('plus')}</button>`;
      let adding = false;
      head.querySelector('[data-add]').onclick = () => { adding = !adding; draw(); };
      const draw = () => {
        const list = upcomingBirthdays();
        body.innerHTML = `${adding || !list.length ? `<form class="bd-add"><input class="input" placeholder="Name" maxlength="30" data-n><input class="input" placeholder="TT.MM. oder TT.MM.JJJJ" maxlength="10" data-d><button class="btn small primary" type="submit">${icon('check')}</button></form>` : ''}
          ${list.length ? `<div class="bd-list">${list.slice(0, 6).map((b) => `<div class="bd-row ${b.days === 0 ? 'today' : ''}"><span class="bd-day"><b>${b.next.getDate()}.</b><small>${b.next.toLocaleDateString('de-DE', { month: 'short' })}</small></span><div><b>${b.days === 0 ? '🎂 ' : ''}${esc(b.name)}</b><small>${b.days === 0 ? 'Heute!' : b.days === 1 ? 'Morgen' : `in ${b.days} Tagen`}${b.age ? ` · wird ${b.age}` : ''}</small></div><button class="icon-btn" data-del="${b.id}" title="Löschen">${icon('trash')}</button></div>`).join('')}</div>` : '<div class="empty" style="margin-top:8px">Trag Geburtstage deiner Freunde ein. Jarvis erinnert dich am Vortag und sagt sie am Tag an.</div>'}`;
        const f = body.querySelector('form');
        if (f) f.onsubmit = (e) => {
          e.preventDefault();
          const n = f.querySelector('[data-n]').value.trim(), p = parseDay(f.querySelector('[data-d]').value);
          if (!n || !p) return toast('Bitte Name und Datum (z. B. 03.05.) eingeben', true);
          addBirthday(n, p.date, p.year); adding = false; draw();
        };
        body.querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => { settings.birthdays = settings.birthdays.filter((x) => x.id !== b.dataset.del); saveSettings('birthdays'); draw(); }));
      };
      draw();
      const a = on('birthdays', draw), b = on('newday', draw);
      return () => { a(); b(); };
    },
  },

  // ---------------------------------------------------------------- Lernplaner
  study: {
    mount(body, head) {
      head.querySelector('.title').textContent = 'Lernplaner';
      head.querySelector('.actions').innerHTML = `<button class="icon-btn" data-s title="Fächer verwalten">${icon('settings')}</button>`;
      head.querySelector('[data-s]').onclick = () => openSettings('study');
      const draw = () => {
        const st = settings.study;
        const list = openStudy();
        const today = dayKey(new Date());
        const tm = new Date(); tm.setDate(tm.getDate() + 1);
        const tomorrow = dayKey(tm);
        const grp = (t) => (t.overdue ? 'Überfällig' : t.due === today ? 'Heute' : t.due === tomorrow ? 'Morgen' : 'Später');
        let lastG = '';
        body.innerHTML = `<form class="st-add">
            <input class="input" list="stSubs" placeholder="Fach" maxlength="24" data-sub style="width:110px"><datalist id="stSubs">${st.subjects.map((s) => `<option value="${esc(s.name)}">`).join('')}</datalist>
            <input class="input grow" placeholder="Was? (z. B. S. 42 Nr. 3)" maxlength="80" data-t>
            <select class="input" data-k style="width:132px">${Object.entries(KINDS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
            <input type="date" class="input" data-due value="${tomorrow}" style="width:140px">
            <button class="btn small primary" type="submit">${icon('plus')}</button></form>
          ${list.length ? `<div class="st-list">${list.slice(0, 12).map((t) => { const g = grp(t); const h = g !== lastG ? `<div class="st-g ${g === 'Überfällig' ? 'bad' : ''}">${g}</div>` : ''; lastG = g; const s = subjectOf(t);
            return `${h}<label class="st-row"><input type="checkbox" data-done="${t.id}"><span class="st-sub" style="--c:${esc(s?.color || 'var(--accent)')}">${esc(s?.name || '–')}</span><span class="st-t">${esc(KINDS[t.kind] || '')}${t.title ? ': ' + esc(t.title) : ''}</span><small>${g === 'Später' ? new Date(t.due + 'T12:00').toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' }) : ''}</small></label>`; }).join('')}</div>`
            : '<div class="empty" style="margin-top:8px">Nichts offen. Trag Hausaufgaben, Tests und Abgaben ein, dann erinnert dich Jarvis im Briefing.</div>'}`;
        const f = body.querySelector('form');
        f.onsubmit = (e) => {
          e.preventDefault();
          const sub = f.querySelector('[data-sub]').value.trim(), t = f.querySelector('[data-t]').value.trim();
          if (!sub && !t) return toast('Bitte Fach oder Aufgabe eingeben', true);
          addStudyTask({ subject: sub, title: t, due: f.querySelector('[data-due]').value || parseDue('morgen'), kind: f.querySelector('[data-k]').value });
        };
        body.querySelectorAll('[data-done]').forEach((c) => (c.onchange = () => {
          const t = settings.study.tasks.find((x) => x.id === c.dataset.done);
          if (t) { t.done = true; saveSettings('study'); toast('Erledigt. Gut gemacht!'); setTimeout(draw, 300); }
        }));
      };
      draw();
      const a = on('study', draw), b = on('newday', draw);
      return () => { a(); b(); };
    },
  },
};
