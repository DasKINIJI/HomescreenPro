// Fokus-Modus: waehrend einer Pomodoro-Runde Windows "Nicht stoeren" einschalten
// (blendet auch Discord-Benachrichtigungen aus) und optional Discord-Toene stummschalten.
// Discord selbst wird dabei nicht angefasst, nur Windows-Einstellungen.
import { invoke, isApp } from './api.js';
import { settings } from './store.js';
import { state, emit } from './data.js';
import { toast } from './ui.js';

let muted = false;
export async function setFocus(on, minutes = 25) {
  if (!!state.focus === on) return;
  state.focus = on;
  document.body.classList.toggle('focus-mode', on);
  emit('focus');
  if (!isApp) { toast(on ? 'Fokus-Modus an' : 'Fokus-Modus aus'); return; }
  let note = '';
  if (settings.focus.dnd) {
    try { await invoke('focus_mode', { on, minutes }); }
    catch (e) { if (on) note = String(e).includes('NOT_SUPPORTED') ? ' („Nicht stören“ braucht Windows 11)' : ' („Nicht stören“ konnte nicht eingeschaltet werden)'; }
  }
  if (on && settings.focus.muteDiscord) muted = (await invoke('mute_apps', { names: ['Discord.exe'], mute: true }).catch(() => 0)) > 0;
  else if (!on && muted) { await invoke('mute_apps', { names: ['Discord.exe'], mute: false }).catch(() => 0); muted = false; }
  toast(on ? `Fokus-Modus an: Benachrichtigungen pausiert${note}` : 'Fokus-Modus aus', !!note);
}
