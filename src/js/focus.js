// Fokus-Modus: waehrend einer Pomodoro-Runde Windows "Nicht stoeren" einschalten
// (blendet auch Discord-Benachrichtigungen aus) und optional Discord-Toene stummschalten.
// Discord selbst wird dabei nicht angefasst, nur Windows-Einstellungen.
import { invoke, isApp } from './api.js';
import { settings } from './store.js';
import { state, emit } from './data.js';
import { toast } from './ui.js';

let muted = false, renew = null, queue = Promise.resolve();
// minutes: Dauer fuer „Nicht stören“ (Pomodoro). Ohne Angabe bleibt der Fokus an, bis er ausgeschaltet wird.
export async function setFocus(on, minutes) {
  if (!!state.focus === on) return;
  state.focus = on;
  document.body.classList.toggle('focus-mode', on);
  emit('focus');
  if (!isApp) { toast(on ? 'Fokus-Modus an' : 'Fokus-Modus aus'); return; }
  // Nacheinander abarbeiten: ein schnelles Aus, waehrend „an“ noch laeuft, kommt erst danach (sonst bleibt Discord stumm)
  const job = queue.then(() => apply(on, minutes));
  queue = job.catch(() => {});
  return job;
}

async function apply(on, minutes) {
  clearInterval(renew); renew = null;
  let note = '';
  if (settings.focus.dnd) {
    // Ohne feste Dauer: 4 Stunden anfordern und vor Ablauf verlaengern, solange der Fokus an ist
    try { await invoke('focus_mode', { on, minutes: minutes ?? 240 }); }
    catch (e) { if (on) note = String(e).includes('NOT_SUPPORTED') ? ' („Nicht stören“ braucht Windows 11)' : ' („Nicht stören“ konnte nicht eingeschaltet werden)'; }
    if (on && minutes == null) renew = setInterval(() => { if (state.focus && settings.focus.dnd) invoke('focus_mode', { on: true, minutes: 240 }).catch(() => {}); }, 230 * 60000);
  }
  if (on && settings.focus.muteDiscord) muted = (await invoke('mute_apps', { names: ['Discord.exe'], mute: true }).catch(() => 0)) > 0 || muted;
  else if (!on && muted) { await invoke('mute_apps', { names: ['Discord.exe'], mute: false }).catch(() => 0); muted = false; }
  if (!!state.focus === on) toast(on ? `Fokus-Modus an: Benachrichtigungen pausiert${note}` : 'Fokus-Modus aus', !!note);
}
