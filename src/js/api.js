// Verbindung zum Windows-Teil des Programms. Im normalen Browser (Vorschau)
// werden Beispieldaten verwendet, damit man das Design auch ohne Windows sieht.
// Die Tauri-Schnittstelle wird gezielt importiert (kein globales window.__TAURI__).
import * as core from '../vendor/tauri-api/core.js';
import * as events from '../vendor/tauri-api/event.js';
import { getCurrentWebviewWindow } from '../vendor/tauri-api/webviewWindow.js';

export const isApp = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export async function invoke(cmd, args = {}, options) {
  if (isApp) return core.invoke(cmd, args, options);
  return mock(cmd, args, options);
}

export function listen(event, cb) {
  if (isApp) events.listen(event, cb);
}

/** Lokale Datei fuer <img>/<video> (Screenshots-Galerie) */
export function fileSrc(path) {
  return isApp ? core.convertFileSrc(path) : path;
}

export function onFileDrop(cb) {
  if (!isApp) return;
  getCurrentWebviewWindow().onDragDropEvent((e) => {
    const p = e.payload;
    if (p.type === 'enter' || p.type === 'over') document.body.classList.add('file-drag');
    else document.body.classList.remove('file-drag');
    if (p.type === 'drop') cb(p.paths || []);
  });
}

export async function fetchText(url) {
  return invoke('fetch_text', { url });
}

export async function fetchJson(url) {
  return JSON.parse(await fetchText(url));
}

// ---------- Beispieldaten fuer die Browser-Vorschau ----------
let t0 = Date.now();
function mock(cmd, args, options) {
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
    case 'net_stats': return { down: 2.4e6 * Math.random(), up: 3e5 * Math.random(), total_down: 8e9, total_up: 1e9 };
    case 'ping': return 14 + Math.random() * 8;
    case 'temps': return { cpu: 52 + Math.random() * 4, gpu: 61 + Math.random() * 3, gpu_name: 'NVIDIA GeForce RTX 4070' };
    case 'speech_status': return { engine: true, engine_error: '', asr: !!window.__mockAsr, asr_mb: 671, listening: false, voices: [
      { id: 'thorsten-high', name: 'Thorsten', desc: 'männlich, sehr natürlich (empfohlen)', mb: 113, installed: true },
      { id: 'miro-high', name: 'Miro', desc: 'männlich, ruhig', mb: 63, installed: false },
      { id: 'karlsson-low', name: 'Karlsson', desc: 'männlich, tief', mb: 63, installed: false },
      { id: 'dii-high', name: 'Dii', desc: 'weiblich, klar', mb: 63, installed: false },
      { id: 'kerstin-low', name: 'Kerstin', desc: 'weiblich', mb: 63, installed: false },
      { id: 'ramona-low', name: 'Ramona', desc: 'weiblich', mb: 63, installed: false }] };
    case 'speech_log': return null;
    case 'sound_devices': return ['Lautsprecher (Realtek Audio)', 'CABLE Input (VB-Audio Virtual Cable)'];
    case 'sound_save': return (options?.headers?.['x-id'] || 'x') + '.' + (options?.headers?.['x-ext'] || 'mp3');
    case 'sound_play': case 'sound_stop': case 'sound_delete': case 'mini_mode': case 'open_folder': return null;
    case 'send_keys': return null;
    case 'backup_default_dir': return 'C:\\Users\\Name\\Documents\\Homescreen-Sicherung';
    case 'backup_list': return [{ name: 'auto-sicherung-2026-12-16_09-00-00.json', path: 'x', size: 48211, modified: Date.now() - 3600e3 }];
    case 'backup_save': return 'C:\\Users\\Name\\OneDrive\\Homescreen-Sicherung\\sicherung-jetzt.json';
    case 'http_request': return window.__mockHttp ? window.__mockHttp(args) : [0, ''];
    case 'speech_diagnose': return 'Programmordner: C:\\Users\\Name\\AppData\\Local\\Homescreen\\speech\nonnxruntime.dll: ok';
    case 'speech_wake_start': case 'speech_stop': case 'speech_pause': case 'speech_download_cancel': case 'speech_delete': case 'speech_download': return null;
    case 'mic_state': return { volume: 0.7, muted: false, devices: [{ id: 'm1', name: 'Mikrofon (HyperX Cloud II)', default: true }, { id: 'm2', name: 'Mikrofonarray (Realtek)', default: false }] };
    case 'mic_level': return Math.abs(Math.sin(Date.now() / 300)) * 0.4 * Math.random();
    case 'set_mic_volume': case 'set_mic_device': return true;
    case 'wake_start': case 'wake_stop': case 'wake_pause': return null;
    case 'audio_state': return { volume: 0.42, muted: false, devices: [{ id: 'a', name: 'Lautsprecher (Realtek)', default: true }, { id: 'b', name: 'Headset (HyperX Cloud II)', default: false }] };
    case 'set_volume': case 'set_mute': case 'set_audio_device': return true;
    case 'lcu_get': return Promise.reject('CLIENT_CLOSED');
    case 'app_version': return '1.1.0';
    case 'check_update': return null;
    case 'process_running': return args.names.map((n) => /discord|steam/i.test(n));
    case 'steam_library': return [{ appid: '730', name: 'Counter-Strike 2', exes: ['cs2.exe'] }, { appid: '1172470', name: 'Apex Legends', exes: ['r5apex.exe'] }, { appid: '252490', name: 'Rust', exes: ['RustClient.exe'] }, { appid: '1245620', name: 'ELDEN RING', exes: ['eldenring.exe'] }];
    case 'list_media': return Array.from({ length: 7 }, (_, i) => ({ path: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='320' height='180'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='hsl(${i * 47},70%,45%)'/><stop offset='1' stop-color='hsl(${i * 47 + 60},70%,25%)'/></linearGradient></defs><rect width='320' height='180' fill='url(#g)'/></svg>`)}`, name: `Screenshot ${i + 1}.png`, modified: Date.now() - i * 3.6e6, video: false, size: 2.1e6 }));
    case 'start_apps': return [{ name: 'Spotify', path: 'spotify.lnk' }, { name: 'OBS Studio', path: 'obs.lnk' }];
    case 'search_files': return [{ name: 'Hausaufgaben.docx', path: 'C:/x', dir: false }];
    case 'idle_seconds': return 0;
    case 'riot_client_get': return Promise.reject('CLIENT_CLOSED');
    case 'fetch_text': if (/leagueoflegends\.com/.test(args.url)) return mockNews();
      if (/henrikdev/.test(args.url)) return mockVal(args.url);
      if (/riotgames|decapi|youtube/.test(args.url)) return Promise.reject(new Error('Vorschau')); return fetch(args.url).then((r) => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    });
    case 'game_icon': { const c = /league/.test(args.args) ? ['#c8aa6e', 'L'] : /valorant/.test(args.args) ? ['#ff4655', 'V'] : /discord/.test(args.target) ? ['#5865f2', 'D'] : /spotify/.test(args.target) ? ['#1db954', 'S'] : null;
      return c ? `data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64'><rect x='4' y='4' width='56' height='56' rx='14' fill='${c[0]}'/><text x='32' y='44' font-size='32' font-family='Arial' font-weight='bold' fill='white' text-anchor='middle'>${c[1]}</text></svg>`)}` : null; }
    case 'game_icon_reset': return null;
    case 'drives': return [
      { mount: 'C:\\', name: 'Windows', total: 1000e9, free: 62e9, removable: false, kind: 'SSD' },
      { mount: 'D:\\', name: 'Spiele', total: 2000e9, free: 840e9, removable: false, kind: 'SSD' },
      { mount: 'E:\\', name: 'USB-Stick', total: 64e9, free: 20e9, removable: true, kind: 'Unknown' }];
    case 'user_folders': return [['Downloads', 48e9], ['Videos', 112e9], ['Bilder', 9e9], ['Dokumente', 3.1e9], ['Desktop', 1.2e9], ['Musik', 0.4e9], ['Temp', 6.5e9]].map(([name, size]) => ({ name, path: 'C:\\Users\\Name\\' + name, size, partial: name === 'Videos' }));
    case 'gpu_drivers': return [{ name: 'NVIDIA GeForce RTX 4070', vendor: 'NVIDIA', version: '32.0.15.6636', display: '566.36', date: '2026-07-02' }];
    case 'get_autostart': return true;
    case 'set_autostart': return args.enabled;
    case 'launch': console.log('launch', args); return null;
    default: return null;
  }
}

function mockNews() {
  const items = [
    { title: 'League of Legends – Patchnotizen 26.24', publishedAt: '2026-12-08T19:00:00.000Z', action: { type: 'weblink', payload: { url: '/de-de/news/game-updates/league-of-legends-patch-26-24-notes/' } }, media: { url: '' }, category: { title: 'Spiel-Updates' } },
    { title: 'League-Jahresrückblick 2026', publishedAt: '2026-12-01T17:00:00.000Z', action: { payload: { url: '/de-de/news/community/jahresrueckblick/' } }, category: { title: 'Community' } },
    { title: 'Teaser zu „League of Legends: New Dawn“', publishedAt: '2026-11-14T21:30:00.000Z', action: { payload: { url: 'https://www.youtube.com/watch?v=x' } }, category: { title: 'Media' } },
  ];
  return `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { page: { blades: [{ items }] } } } })}</script></html>`;
}
function mockVal(url) {
  if (/mmr-history/.test(url)) return JSON.stringify({ data: Array.from({ length: 12 }, (_, i) => ({ date_raw: Date.now() / 1000 - i * 86400, elo: 1150 + Math.round(Math.sin(i / 2) * 60) - i * 8, mmr_change_to_last_game: i % 3 ? 18 : -14, currenttierpatched: 'Gold 2' })) });
  if (/mmr/.test(url)) return JSON.stringify({ data: { account: { name: 'Beispiel', tag: 'EUW', puuid: 'p1' }, current: { tier: { id: 14, name: 'Gold 2' }, rr: 47, last_change: 18 }, peak: { tier: { id: 17, name: 'Platinum 2' }, season: { short: 'e9a3' } } } });
  if (/matches/.test(url)) return JSON.stringify({ data: ['Ascent', 'Bind', 'Haven', 'Lotus', 'Split'].map((map, i) => ({ metadata: { map, mode: i === 3 ? 'Unrated' : 'Competitive', game_start: Date.now() / 1000 - i * 7200 }, players: { all_players: [{ puuid: 'p1', team: 'Red', character: 'Jett', stats: { kills: 18 - i, deaths: 12 + i % 3, assists: 4 + i }, assets: { agent: { small: '' } } }] }, teams: { red: { has_won: i % 2 === 0, rounds_won: i % 2 ? 9 : 13 }, blue: { has_won: i % 2 === 1, rounds_won: i % 2 ? 13 : 9 } } })) });
  return JSON.stringify({ data: { account_level: 142, card: '' } });
}
