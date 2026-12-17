// Ersteinrichtung: kurzer Assistent beim ersten Start (Name, Stadt, Design, Spiele,
// Spotify & Discord, Jarvis). Kann unter Einstellungen → Allgemein erneut gestartet werden.
import { icon } from './icons.js';
import { isApp } from './api.js';
import { settings, saveSettings, THEMES } from './store.js';
import { searchCity, loadWeather, refreshDiscord, emit } from './data.js';
import { syncSteam } from './data2.js';
import { ACCENTS, shellPrev } from './settings.js';
import { SHELLS } from './layouts.js';
import { toast, syncInert } from './ui.js';
import { restartWake } from './jarvis.js';
import { esc } from './widgets.js';

const STEPS = ['Willkommen', 'Design', 'Spiele', 'Musik & Discord', 'Jarvis'];

export function runSetup({ onDone = () => {} } = {}) {
  if (document.querySelector('.setup-pop')) return;
  const el = document.createElement('div');
  el.className = 'alarm-pop setup-pop';
  let step = 0;
  const data = { name: settings.name, city: settings.name ? settings.weather.city : '' };

  const apply = (key) => { saveSettings(key); onDone(); };

  const body = () => {
    switch (step) {
      case 0: return `
        <h2>${settings.name ? 'Einrichtung' : 'Willkommen!'}</h2>
        <p>In fünf kurzen Schritten ist dein Homescreen eingerichtet. Alles lässt sich später in den Einstellungen ändern.</p>
        <label class="su-l">Wie heißt du?</label>
        <input class="input" maxlength="24" placeholder="Dein Name" value="${esc(data.name)}" data-nm>
        <label class="su-l">Wo wohnst du ungefähr? (für das Wetter)</label>
        <input class="input" maxlength="60" placeholder="Deine Stadt, z. B. Stuttgart" value="${esc(data.city)}" data-city>`;
      case 1: return `
        <h2>Wie soll es aussehen?</h2>
        <p>Wähle das Hauptdesign. Bei „Homescreen“ kannst du danach Aufbau, Stil und Farbe wählen. Du siehst die Änderung sofort im Hintergrund.</p>
        <div class="su-design"><button type="button" class="choice ${settings.design !== 'pro' ? 'on' : ''}" data-dsg="home"><b>Homescreen</b><small>Das bekannte Design</small></button><button type="button" class="choice ${settings.design === 'pro' ? 'on' : ''}" data-dsg="pro"><b>HomescreenPro</b><small>Grau, große Spielkarten, Jahreszeiten-Kopf</small></button></div>
        ${settings.design === 'pro' ? '' : `<div class="su-shells">${Object.entries(SHELLS).map(([k, t]) => `<button type="button" class="choice ${settings.shell === k ? 'on' : ''}" data-sh="${k}">${shellPrev(k)}<b>${t.name}</b></button>`).join('')}</div>
        <div class="su-themes">${Object.entries(THEMES).map(([k, t]) => `<button type="button" class="choice ${settings.theme === k ? 'on' : ''}" data-th="${k}"><div class="th-prev th-${k}"><i></i><i></i><i></i></div><b>${t.name}</b></button>`).join('')}</div>
        <div class="swatches su-sw">${ACCENTS.map(([n, c]) => `<button type="button" class="swatch ${settings.accent.toLowerCase() === c ? 'on' : ''}" title="${n}" data-ac="${c}" style="background:${c}"></button>`).join('')}</div>`}`;
      case 2: return `
        <h2>Deine Spiele</h2>
        <p>Spiele aus deiner Steam-Bibliothek kann der Homescreen automatisch als Kacheln anlegen. Andere Spiele ziehst du einfach als Verknüpfung oder .exe ins Fenster.</p>
        <div class="su-row"><div><b>Steam-Spiele automatisch übernehmen</b><small>Neue Spiele erscheinen von selbst, deinstallierte verschwinden.</small></div><label class="switch"><input type="checkbox" data-steam ${settings.steam.auto ? 'checked' : ''}><span></span></label></div>
        <button type="button" class="btn" data-sync>${icon('download')} Jetzt aus Steam laden</button> <small class="su-msg" data-sm></small>`;
      case 3: return `
        <h2>Musik & Discord</h2>
        <p><b>Spotify</b> funktioniert ohne Anmeldung: Sobald Musik läuft, zeigt der Homescreen den Titel und du kannst steuern. Einfach Spotify öffnen.</p>
        <label class="su-l">Discord-Server (optional)</label>
        <input class="input" maxlength="24" placeholder="Server-ID, z. B. 123456789012345678" value="${esc(settings.discordServer)}" data-dc>
        <p class="su-hint">So findest du sie: In Discord auf den Server rechtsklicken → „Server-ID kopieren“ (dafür in Discord unter Erweitert den Entwicklermodus anschalten). Außerdem in den Servereinstellungen → Widget → „Server-Widget aktivieren“.</p>`;
      case 4: return `
        <h2>Jarvis, dein Sprachassistent</h2>
        <p>Sag das Aktivierungswort und dann z. B. „Öffne Discord“, „Spiel Musik von …“ oder „Was steht heute an?“. Die Spracherkennung läuft auf deinem PC.</p>
        <div class="su-row"><div><b>Jarvis einschalten</b><small>Beim ersten Mal lädt er seine Stimme und Spracherkennung herunter (etwa 700 MB).</small></div><label class="switch"><input type="checkbox" data-jv ${settings.jarvis.enabled ? 'checked' : ''}><span></span></label></div>
        <label class="su-l">Aktivierungswort</label>
        <input class="input" maxlength="20" value="${esc(settings.jarvis.wake)}" data-wake>
        <p class="su-hint">Tipp: Mit einem kostenlosen Groq-Schlüssel versteht Jarvis auch freie Sätze. Das richtest du unter Einstellungen → Jarvis → KI-Gehirn ein.</p>`;
    }
    return '';
  };

  const render = () => {
    el.innerHTML = `<form class="alarm-box welcome setup">
      <div class="su-steps">${STEPS.map((s, i) => `<span class="${i === step ? 'on' : i < step ? 'done' : ''}" title="${s}"></span>`).join('')}</div>
      <div class="su-ico">${icon(['sparkles', 'palette', 'gamepad', 'music', 'mic'][step])}</div>
      ${body()}
      <div class="su-nav">
        ${step ? `<button class="btn" type="button" data-back>${icon('chevL')} Zurück</button>` : `<button class="btn" type="button" data-skip>Später</button>`}
        <button class="btn primary" type="submit">${step === STEPS.length - 1 ? `${icon('check')} Fertig` : `Weiter ${icon('chevR')}`}</button>
      </div></form>`;
    bind();
    setTimeout(() => el.querySelector('input:not([type=checkbox])')?.focus(), 30);
  };

  const finish = () => {
    el.remove(); syncInert();
    localStorage.setItem('homescreen.welcomed', '1');
    onDone();
    toast(settings.name ? `Fertig eingerichtet. Viel Spaß, ${settings.name}!` : 'Fertig eingerichtet.');
  };

  async function leaveStep() {
    if (step === 0) {
      data.name = el.querySelector('[data-nm]').value.trim();
      data.city = el.querySelector('[data-city]').value.trim();
      if (data.name !== settings.name) { settings.name = data.name; apply('name'); }
      if (data.city && data.city.toLowerCase() !== String(settings.weather.city).toLowerCase()) {
        try {
          const r = (await searchCity(data.city))[0];
          if (r) { settings.weather = { city: r.name, region: r.admin1 || r.country || '', lat: r.latitude, lon: r.longitude }; saveSettings('weather'); loadWeather(); }
          else toast('Stadt nicht gefunden. Du kannst sie später unter Einstellungen → Wetter suchen.', true);
        } catch { toast('Ort konnte nicht gesucht werden. Später unter Einstellungen → Wetter.', true); }
      }
    }
    if (step === 3) {
      const id = el.querySelector('[data-dc]').value.replace(/\D/g, '');
      if (id !== settings.discordServer) { settings.discordServer = id; saveSettings('discordServer'); refreshDiscord(); }
    }
    if (step === 4) {
      const w = el.querySelector('[data-wake]').value.trim();
      if (w) settings.jarvis.wake = w;
      saveSettings('jarvis');
      if (isApp) restartWake();
    }
  }

  function bind() {
    const f = el.querySelector('form');
    f.onsubmit = async (e) => {
      e.preventDefault();
      await leaveStep();
      if (step === STEPS.length - 1) return finish();
      step++; render();
    };
    el.querySelector('[data-back]')?.addEventListener('click', async () => { await leaveStep(); step--; render(); });
    el.querySelector('[data-skip]')?.addEventListener('click', finish);
    el.querySelectorAll('[data-dsg]').forEach((b) => (b.onclick = () => { settings.design = b.dataset.dsg; apply('design'); render(); }));
    el.querySelectorAll('[data-sh]').forEach((b) => (b.onclick = () => { settings.shell = b.dataset.sh; apply('shell'); render(); }));
    el.querySelectorAll('[data-th]').forEach((b) => (b.onclick = () => { settings.theme = b.dataset.th; apply('theme'); render(); }));
    el.querySelectorAll('[data-ac]').forEach((b) => (b.onclick = () => { settings.accent = b.dataset.ac; apply('accent'); render(); }));
    const st = el.querySelector('[data-steam]');
    if (st) st.onchange = () => { settings.steam.auto = st.checked; saveSettings('steam'); };
    const sy = el.querySelector('[data-sync]');
    if (sy) sy.onclick = async () => {
      const msg = el.querySelector('[data-sm]');
      if (!isApp) { msg.textContent = 'Geht nur im Programm.'; return; }
      sy.disabled = true; msg.textContent = 'Suche Steam-Spiele …';
      try {
        const r = await syncSteam();
        msg.textContent = r.count ? `${r.count} Spiele gefunden, ${r.added} neu.` : 'Keine Steam-Bibliothek gefunden.';
        window.dispatchEvent(new Event('games-changed')); emit('games');
      } catch { msg.textContent = 'Steam wurde nicht gefunden.'; }
      sy.disabled = false;
    };
    const jv = el.querySelector('[data-jv]');
    if (jv) jv.onchange = () => { settings.jarvis.enabled = jv.checked; saveSettings('jarvis'); };
  }

  render();
  document.body.appendChild(el);
  syncInert(); // App dahinter sperren: Tab bleibt im Assistenten
}
