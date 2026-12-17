// Kleine Hilfen fuer Meldungen und das Oeffnen der Einstellungen.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let toastTimer, errHold = false;
export function toast(msg, isError = false) {
  // Eine Fehlermeldung (z. B. „Speicher voll“) nicht im selben Schritt von „Gespeichert“ überschreiben lassen
  if (!isError && errHold) return;
  if (isError) { errHold = true; setTimeout(() => (errHold = false), 0); }
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.toggle('err', isError);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), isError ? 4500 : 2200);
}

// Fehler beim Starten/Oeffnen melden: „Start nicht erlaubt“ ist kein falscher Pfad
export function launchFailed(name, err, fallback) {
  const m = String(err?.message || err || '');
  if (/nicht erlaubt/i.test(m)) toast(`${name}: ${m}`, true); // z. B. „Start nicht erlaubt“, „Netzwerkpfade sind nicht erlaubt“
  else if (/^(Startoptionen|Start abgebrochen)/.test(m)) toast(m, true); // sagt selbst, warum
  else toast(fallback || `${name} konnte nicht geöffnet werden`, true);
}

// Solange ein Dialog offen ist (Einstellungen, Bildansicht, Name, Wecker …), ist die App dahinter
// fuer Maus und Tastatur gesperrt: Tab bleibt im Dialog, Enter startet nichts im Hintergrund.
export function syncInert() {
  // Oberster Dialog nach z-index (Wecker 130 > Bildansicht 90 > Einstellungen 80), bei Gleichstand der zuletzt geoeffnete
  const layers = [...document.querySelectorAll('.modal:not([hidden]), .lightbox, .alarm-pop')]
    .sort((a, b) => (+getComputedStyle(a).zIndex || 0) - (+getComputedStyle(b).zIndex || 0));
  const top = layers[layers.length - 1];
  document.querySelectorAll('#app, #dock, #lgStatus').forEach((el) => el.toggleAttribute('inert', !!top)); // Dock (Befehl) und Statusleiste (Lounge) liegen ausserhalb von #app
  // Auch Dialoge unter dem obersten sperren (z. B. Einstellungen unter einem klingelnden Wecker)
  document.querySelectorAll('.modal, .lightbox, .alarm-pop').forEach((el) => el.toggleAttribute('inert', !!top && el !== top));
}

export function prettyKey(acc) {
  return (acc || '').split('+').map((k) => ({ Ctrl: 'Strg', Shift: 'Umschalt', Super: 'Win', Alt: 'Alt', Equal: 'Plus', Minus: '-', Comma: ',', Period: '.' }[k] || k)).join(' + ');
}

let opener = () => {};
export function setSettingsOpener(fn) { opener = fn; }
export function openSettings(tab) { opener(tab); }
