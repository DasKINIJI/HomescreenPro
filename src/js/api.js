// Verbindung zum Windows-Teil des Programms. Im normalen Browser (Vorschau)
// werden Beispieldaten verwendet, damit man das Design auch ohne Windows sieht.
const T = window.__TAURI__;
export const isApp = !!T;

export async function invoke(cmd, args = {}) {
  if (T) return T.core.invoke(cmd, args);
  return mock(cmd, args);
}

export function listen(event, cb) {
  if (T) T.event.listen(event, cb);
}

export function onFileDrop(cb) {
  if (!T) return;
  const win = T.webviewWindow?.getCurrentWebviewWindow?.() || T.window?.getCurrentWindow?.();
  if (win?.onDragDropEvent) {
    win.onDragDropEvent((e) => {
      const p = e.payload;
      if (p.type === 'enter' || p.type === 'over') document.body.classList.add('file-drag');
      else document.body.classList.remove('file-drag');
      if (p.type === 'drop') cb(p.paths || []);
    });
  }
}

export async function fetchText(url) {
  return invoke('fetch_text', { url });
}

export async function fetchJson(url) {
  return JSON.parse(await fetchText(url));
}

// ---------- Beispieldaten fuer die Browser-Vorschau ----------
let t0 = Date.now();
function mock(cmd, args) {
  switch (cmd) {
    case 'system_stats': {
      const t = (Date.now() - t0) / 1000;
      return {
        cpu: 18 + 12 * Math.sin(t / 3) + Math.random() * 6,
        cpu_name: 'AMD Ryzen 7 7800X3D 8-Core Processor',
        cores: 16,
        ram_used: 11.4e9 + Math.random() * 2e8,
        ram_total: 32e9,
        gpu: 34 + 20 * Math.sin(t / 5) + Math.random() * 5,
        uptime: 15320 + Math.floor(t),
      };
    }
    case 'media_info':
      return {
        title: 'Nightcall', artist: 'Kavinsky', album: 'OutRun', app: 'Spotify.exe',
        playing: true, position: 83 + ((Date.now() - t0) / 1000), duration: 258, thumbnail: null,
      };
    case 'media_control': return true;
    case 'process_running': return args.names.map((n) => /discord|steam/i.test(n));
    case 'fetch_text': return fetch(args.url).then((r) => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    });
    case 'get_autostart': return true;
    case 'set_autostart': return args.enabled;
    case 'launch': console.log('launch', args); return null;
    default: return null;
  }
}
