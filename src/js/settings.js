// Einstellungsfenster
import { icon } from './icons.js';
import { invoke, isApp } from './api.js';
import { settings, saveSettings, WIDGETS, SIZES, uid, exportAll, importAll, resetSettings } from './store.js';
import { EFFECTS } from './effects.js';
import { searchCity, loadWeather, loadIcs, refreshDiscord } from './data.js';
import { toast, setSettingsOpener } from './ui.js';
import { esc } from './widgets.js';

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

const TABS = {
  general: { name: 'Allgemein', icon: 'settings' },
  widgets: { name: 'Widgets', icon: 'grid' },
  design: { name: 'Farben & Design', icon: 'palette' },
  effects: { name: 'Jahreszeiten-Effekte', icon: 'snow' },
  weather: { name: 'Wetter', icon: 'cloud' },
  games: { name: 'Spiele', icon: 'gamepad' },
  calendar: { name: 'Kalender', icon: 'calendar' },
  discord: { name: 'Discord & Spotify', icon: 'chat' },
  backup: { name: 'Sicherung', icon: 'download' },
};

let modal, content, current = 'general';
let applyAll = () => {};

export function initSettings(apply) {
  applyAll = apply;
  modal = document.getElementById('settings');
  modal.innerHTML = `<div class="modal-box">
    <nav class="modal-nav"><h2>Einstellungen</h2>
      ${Object.entries(TABS).map(([k, t]) => `<button data-tab="${k}">${icon(t.icon)} ${t.name}</button>`).join('')}
      <div class="ver">Homescreen 1.0.1</div></nav>
    <div class="modal-content"></div></div>`;
  content = modal.querySelector('.modal-content');
  modal.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => show(b.dataset.tab)));
  modal.addEventListener('mousedown', (e) => { if (e.target === modal) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.hidden && !recording) close(); });
  setSettingsOpener(open);
}

export function open(tab = current) { modal.hidden = false; show(tab); }
export function close() { modal.hidden = true; }

function changed(key) { saveSettings(key); applyAll(key); }

const sw = (key, checked) => `<label class="switch"><input type="checkbox" data-key="${key}" ${checked ? 'checked' : ''}><span></span></label>`;
const row = (title, sub, control) => `<div class="row"><div class="txt"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</div>${control}</div>`;

let recording = false;

function show(tab) {
  current = tab;
  modal.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  const head = (t, lead) => `<button class="icon-btn modal-close" data-close>${icon('x')}</button><h3>${t}</h3><p class="lead">${lead}</p>`;
  let html = '';
  switch (tab) {
    case 'general':
      html = head('Allgemein', 'Name, Start mit Windows und Tastenkürzel.')
        + row('Dein Name', 'Für die Begrüßung oben.', `<input class="input" data-text="name" value="${esc(settings.name)}">`)
        + row('Titel in der Seitenleiste', '', `<input class="input" data-text="brand" value="${esc(settings.brand)}">`)
        + row('Mit Windows starten', 'Öffnet den Homescreen automatisch nach dem Hochfahren.', `<label class="switch"><input type="checkbox" id="autostart"><span></span></label>`)
        + row('Tastenkürzel zum Ein-/Ausblenden', 'Klicke auf das Feld und drücke die gewünschte Tastenkombination (z. B. Strg + Alt + H).',
          `<button class="btn kbd-rec" id="kbd">${esc(prettyKey(settings.shortcut))}</button>`)
        + row('Vollbild', 'Deckt auch die Taskleiste ab. Aus = normales, maximiertes Fenster.', sw('fullscreen', settings.fullscreen))
        + row('Sekunden in der großen Uhr', '', sw('showSeconds', settings.showSeconds))
        + row('Rechte Leiste „Heute“', 'Zeigt Termine, Wetter und Discord am rechten Rand.', sw('rightbar', settings.rightbar))
        + row('Programm beenden', 'Schließt den Homescreen komplett (das Fenster-X versteckt ihn nur).', `<button class="btn danger" id="quit">${icon('power')} Beenden</button>`);
      break;
    case 'widgets':
      html = head('Widgets', 'An- und ausschalten, Größe wählen und Reihenfolge ändern. Tipp: Auf der Übersicht oben auf „Layout“ klicken und Karten mit der Maus verschieben.')
        + `<div class="w-list">${settings.layout.map((w, i) => `
          <div class="w-item ${w.on ? '' : 'off'}">
            <span class="nm">${icon(WIDGETS[w.id]?.icon || 'grid')} ${WIDGETS[w.id]?.name || w.id}</span>
            <select data-size="${i}">${Object.entries(SIZES).map(([k, v]) => `<option value="${k}" ${w.size === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
            <button class="icon-btn" data-up="${i}" title="Nach oben">${icon('chevU')}</button>
            <button class="icon-btn" data-down="${i}" title="Nach unten">${icon('chevD')}</button>
            <label class="switch"><input type="checkbox" data-on="${i}" ${w.on ? 'checked' : ''}><span></span></label>
          </div>`).join('')}</div>`;
      break;
    case 'design':
      html = head('Farben & Design', 'Akzentfarbe, Hintergrund und Größe.')
        + `<div class="section-label">Akzentfarbe</div>
          <div class="swatches">${ACCENTS.map(([n, c]) => `<button class="swatch ${settings.accent.toLowerCase() === c ? 'on' : ''}" title="${n}" data-accent="${c}" style="background:${c}"></button>`).join('')}
            <label style="display:flex;align-items:center;gap:8px;margin-left:10px;color:var(--muted);font-size:12.5px">Eigene: <input type="color" id="accentPick" value="${settings.accent}"></label></div>
          <div class="section-label">Hintergrund</div>
          <div class="choice-grid">${Object.entries(BACKGROUNDS).map(([k, b]) => `
            <button class="choice ${settings.background === k ? 'on' : ''}" data-bg="${k}">
              <div class="bg-prev" style="background:${b.gradient ? `radial-gradient(circle at 80% 0%, ${settings.accent}55, transparent 70%), ${b.v[0]}` : `linear-gradient(90deg, ${b.v[1]} 25%, ${b.v[0]} 25%, ${b.v[0]} 40%, ${b.v[2]} 40%)`}"></div>
              <b>${b.name}</b></button>`).join('')}</div>
          <div class="section-label">Darstellung</div>`
        + row('Glas-Effekt', 'Karten leicht durchsichtig mit Unschärfe.', sw('glass', settings.glass))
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
        + `<div class="game-edit" style="color:var(--dim);font-size:11.5px"><span>Symbol</span><span>Name</span><span>Pfad oder Link</span><span>Startoptionen</span><span>Farbe</span><span></span></div>
          ${settings.games.map((g, i) => `<div class="game-edit">
            <input class="input emoji" data-g="${i}" data-f="icon" value="${esc(g.icon || '')}" maxlength="4">
            <input class="input" data-g="${i}" data-f="name" value="${esc(g.name)}">
            <input class="input" data-g="${i}" data-f="target" value="${esc(g.target)}">
            <input class="input" data-g="${i}" data-f="args" value="${esc(g.args || '')}" placeholder="optional">
            <input type="color" data-g="${i}" data-f="color" value="${esc(g.color || '#555555')}">
            <button class="icon-btn" data-gdel="${i}" title="Entfernen">${icon('trash')}</button></div>`).join('')}
          <div class="add-row" style="margin-top:12px">
            <select id="preset"><option value="">Vorlage wählen …</option>${PRESETS.map((p, i) => `<option value="${i}">${p.name}</option>`).join('')}</select>
            <button class="btn small" id="addPreset">${icon('plus')} Vorlage hinzufügen</button>
            <button class="btn small" id="addEmpty">${icon('plus')} Leeres Spiel</button>
          </div>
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
          <div class="section-label">Spotify</div>
          <div class="help">Hier musst du <b>nichts einrichten</b>. Der Homescreen liest den aktuellen Song über die Windows-Mediensteuerung aus (dieselbe, die beim Drücken der Lautstärketasten erscheint). Starte einfach Musik in der Spotify-App. Play/Pause/Weiter funktionieren auch, und andere Player (z. B. YouTube im Browser) werden ebenfalls erkannt.</div>`;
      break;
    case 'backup':
      html = head('Sicherung', 'Alle Einstellungen, Notizen und Termine als Datei sichern oder wiederherstellen.')
        + row('Sichern', 'Lädt eine .json-Datei herunter.', `<button class="btn" id="exp">${icon('download')} Exportieren</button>`)
        + row('Wiederherstellen', 'Eine gesicherte .json-Datei laden.', `<label class="btn">${icon('upload')} Importieren<input type="file" id="imp" accept=".json" hidden></label>`)
        + row('Zurücksetzen', 'Alle Einstellungen auf Anfang (Notizen und Termine bleiben).', `<button class="btn danger" id="reset">Zurücksetzen</button>`);
      break;
  }
  content.innerHTML = html;
  bind(tab);
}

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
    const kbd = $('#kbd');
    kbd.onclick = () => {
      recording = true; kbd.classList.add('rec'); kbd.textContent = 'Tasten drücken …';
      const handler = async (e) => {
        e.preventDefault(); e.stopPropagation();
        if (e.key === 'Escape') return finish(settings.shortcut);
        if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return;
        const mods = [];
        if (e.ctrlKey) mods.push('Ctrl');
        if (e.altKey) mods.push('Alt');
        if (e.shiftKey) mods.push('Shift');
        if (e.metaKey) mods.push('Super');
        if (!mods.length) { toast('Bitte mit Strg, Alt oder Umschalt kombinieren', true); return; }
        let key = e.code;
        if (key.startsWith('Key')) key = key.slice(3);
        else if (key.startsWith('Digit')) key = key.slice(5);
        const acc = [...mods, key].join('+');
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
        recording = false; kbd.classList.remove('rec'); kbd.textContent = prettyKey(acc);
        window.removeEventListener('keydown', handler, true);
      };
      window.addEventListener('keydown', handler, true);
    };
  }

  if (tab === 'widgets') {
    $$('[data-on]').forEach((el) => (el.onchange = () => { settings.layout[+el.dataset.on].on = el.checked; changed('layout'); show('widgets'); }));
    $$('[data-size]').forEach((el) => (el.onchange = () => { settings.layout[+el.dataset.size].size = el.value; changed('layout'); }));
    const move = (i, d) => {
      const j = i + d; if (j < 0 || j >= settings.layout.length) return;
      [settings.layout[i], settings.layout[j]] = [settings.layout[j], settings.layout[i]];
      changed('layout'); show('widgets');
    };
    $$('[data-up]').forEach((el) => (el.onclick = () => move(+el.dataset.up, -1)));
    $$('[data-down]').forEach((el) => (el.onclick = () => move(+el.dataset.down, 1)));
  }

  if (tab === 'design') {
    $$('[data-accent]').forEach((el) => (el.onclick = () => { settings.accent = el.dataset.accent; changed('accent'); show('design'); }));
    $('#accentPick').oninput = (e) => { settings.accent = e.target.value; changed('accent'); };
    $('#accentPick').onchange = () => show('design');
    $$('[data-bg]').forEach((el) => (el.onclick = () => { settings.background = el.dataset.bg; changed('background'); show('design'); }));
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
    $$('[data-g]').forEach((el) => (el.oninput = () => {
      settings.games[+el.dataset.g][el.dataset.f] = el.value;
      saveSettings('games'); window.dispatchEvent(new Event('games-changed'));
    }));
    $$('[data-gdel]').forEach((el) => (el.onclick = () => {
      settings.games.splice(+el.dataset.gdel, 1); saveSettings('games'); window.dispatchEvent(new Event('games-changed')); show('games');
    }));
    $('#addPreset').onclick = () => {
      const v = $('#preset').value; if (v === '') return toast('Bitte zuerst eine Vorlage auswählen', true);
      settings.games.push({ id: uid(), ...PRESETS[+v] }); saveSettings('games'); window.dispatchEvent(new Event('games-changed')); show('games');
    };
    $('#addEmpty').onclick = () => {
      settings.games.push({ id: uid(), name: 'Neues Spiel', icon: '🎮', color: '#6366f1', target: '', args: '' });
      saveSettings('games'); window.dispatchEvent(new Event('games-changed')); show('games');
    };
  }

  if (tab === 'calendar') {
    $$('[data-ics]').forEach((el) => (el.onchange = () => { settings.icsUrls[+el.dataset.ics] = el.value.trim(); saveSettings('ics'); loadIcs(); }));
    $$('[data-icsdel]').forEach((el) => (el.onclick = () => { settings.icsUrls.splice(+el.dataset.icsdel, 1); saveSettings('ics'); loadIcs(); show('calendar'); }));
    $('#icsAdd').onclick = () => {
      const v = $('#icsNew').value.trim(); if (!v) return;
      settings.icsUrls.push(v); saveSettings('ics'); loadIcs().then(() => toast('Kalender geladen')); show('calendar');
    };
  }

  if (tab === 'discord') {
    const inp = content.querySelector('[data-text="discordServer"]');
    inp.onchange = () => refreshDiscord();
  }

  if (tab === 'backup') {
    $('#exp').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([exportAll()], { type: 'application/json' }));
      a.download = `homescreen-sicherung-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      toast('Sicherung im Downloads-Ordner gespeichert');
    };
    $('#imp').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { importAll(await f.text()); } catch { toast('Datei konnte nicht gelesen werden', true); }
    };
    const rs = $('#reset');
    rs.onclick = () => {
      if (rs.dataset.armed) return resetSettings();
      rs.dataset.armed = '1'; rs.textContent = 'Wirklich? Nochmal klicken';
    };
  }
}

export function prettyKey(acc) {
  return (acc || '').split('+').map((k) => ({ Ctrl: 'Strg', Shift: 'Umschalt', Super: 'Win', Alt: 'Alt' }[k] || k)).join(' + ');
}
