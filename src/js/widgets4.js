// Widgets aus Version 1.3: Freunde und Sound-Pad.
import { icon } from './icons.js';
import { settings } from './store.js';
import { on } from './data.js';
import { openSettings, toast } from './ui.js';
import { esc } from './widgets.js';
import { feed, loadFeed, isFresh, validCode, sendWish } from './friends.js';
import { playSound } from './features.js';
import { invoke } from './api.js';

const ago = (t) => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? 'gerade eben' : m < 60 ? `vor ${m} Min` : `vor ${Math.round(m / 60)} Std`;
};
const dur = (t) => { const m = Math.max(1, Math.round((Date.now() - t) / 60000)); return m < 60 ? `seit ${m} Min` : `seit ${Math.floor(m / 60)} Std ${m % 60} Min`; };

export const WIDGETS4 = {
  friends: {
    mount(body, head) {
      head.querySelector('.title').textContent = 'Freunde';
      head.querySelector('.actions').innerHTML = `<button class="icon-btn" data-r title="Aktualisieren">${icon('refresh')}</button><button class="icon-btn" data-s title="Einstellungen">${icon('settings')}</button>`;
      head.querySelector('[data-r]').onclick = () => loadFeed();
      head.querySelector('[data-s]').onclick = () => openSettings('friends');
      const draw = () => {
        const f = settings.friends;
        if (!f.enabled || !validCode(f.code)) {
          body.innerHTML = `<div class="empty">Sieh, was deine Freunde gerade spielen. Dafür tragen alle denselben Gruppen-Code ein.<button class="btn small primary" data-setup>${icon('users')} Einrichten</button></div>`;
          body.querySelector('[data-setup]').onclick = () => openSettings('friends');
          return;
        }
        const list = feed.list;
        if (!list.length) { body.innerHTML = `<div class="empty">${esc(feed.error || 'Noch keiner aus der Gruppe online. Gib den Code an deine Freunde weiter.')}</div>`; return; }
        body.innerHTML = `<div class="fr-list">${list.map((x) => {
          const fresh = isFresh(x);
          const status = fresh ? (x.g ? `spielt <b>${esc(x.g)}</b> <small>${dur(x.s)}</small>` : 'online') : `zuletzt ${ago(x.t)}${x.g ? ' · ' + esc(x.g) : ''}`;
          const bday = x.b && !x.self && Date.now() - x.t < 24 * 3600 * 1000;
          return `<div class="fr-row ${fresh ? (x.g ? 'playing' : 'online') : 'off'}"><span class="fr-av">${esc(x.n.slice(0, 1).toUpperCase())}</span><div><b>${esc(x.n)}${x.self ? ' <small>(du)</small>' : ''}</b><span>${status}</span>${bday ? `<span class="fr-bd">🎂 hat heute Geburtstag <button class="btn small" data-wish="${esc(x.i)}">Gratulieren</button></span>` : ''}</div></div>`;
        }).join('')}</div>${feed.error ? `<div class="help warn">${esc(feed.error)}</div>` : ''}`;
      };
      body.addEventListener('click', (e) => {
        const b = e.target.closest('[data-wish]'); if (!b) return;
        const row = b.closest('.fr-bd');
        row.innerHTML = `<form class="add-row fr-wish"><input class="grow" maxlength="200" placeholder="Dein Glückwunsch …"><button class="btn small primary">Senden</button></form>`;
        const f = row.querySelector('form'); f.querySelector('input').focus();
        f.onsubmit = async (ev) => { ev.preventDefault(); try { await sendWish(b.dataset.wish, f.querySelector('input').value); toast('Glückwunsch gesendet'); draw(); } catch (err) { toast(String(err.message || err), true); } };
      });
      draw();
      const a = on('friends', () => { if (!body.querySelector('.fr-wish')) draw(); }), b = on('tick', () => { if (new Date().getSeconds() === 0 && !body.querySelector('.fr-wish')) draw(); });
      return () => { a(); b(); };
    },
  },

  soundpad: {
    mount(body, head) {
      head.querySelector('.title').textContent = 'Sound-Pad';
      head.querySelector('.actions').innerHTML = `<button class="icon-btn" data-stop title="Alle Sounds stoppen">${icon('x')}</button><button class="icon-btn" data-s title="Sounds verwalten">${icon('settings')}</button>`;
      head.querySelector('[data-stop]').onclick = () => invoke('sound_stop');
      head.querySelector('[data-s]').onclick = () => openSettings('soundpad');
      const draw = () => {
        const list = settings.soundpad.sounds;
        if (!list.length) {
          body.innerHTML = `<div class="empty">Lege Sounds und Memes als Kacheln an. Mit einem Klick spielen sie ab, auf Wunsch auch im Discord-Sprachchat.<button class="btn small primary" data-add>${icon('plus')} Sounds hinzufügen</button></div>`;
          body.querySelector('[data-add]').onclick = () => openSettings('soundpad');
          return;
        }
        body.innerHTML = `<div class="spad">${list.map((s, i) => `<button class="spad-tile" data-i="${i}" style="--c:${esc(s.color || 'var(--accent)')}"><span class="e">${esc(s.emoji || '🔊')}</span><span class="n">${esc(s.name)}</span></button>`).join('')}</div>`;
        body.querySelectorAll('[data-i]').forEach((b) => (b.onclick = async () => {
          b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 300);
          if (!(await playSound(list[+b.dataset.i]))) toast('Sound konnte nicht abgespielt werden', true);
        }));
      };
      draw();
      const a = on('soundpad', draw);
      return () => a();
    },
  },
};
