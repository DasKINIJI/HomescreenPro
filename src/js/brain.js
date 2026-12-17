// Jarvis-Gehirn: versteht freie Saetze mit einem KI-Sprachmodell und ruft dafuer
// Funktionen ("Tools") auf, die in jarvis.js auf die eingebauten Befehle abgebildet werden.
// Anbieter: Groq (kostenlos), Google Gemini (kostenlos) oder Claude (kostenpflichtig).
// Alle Anfragen laufen ueber Rust (http_request), der Schluessel bleibt auf dem PC.
import { invoke } from './api.js';

export const PROVIDERS = {
  groq: {
    name: 'Groq',
    // Mehrere Modelle: Ist das Tageslimit eines Modells erreicht, nimmt Jarvis das naechste.
    models: ['openai/gpt-oss-20b', 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b'],
  },
  gemini: {
    name: 'Google Gemini',
    models: ['gemini-flash-lite-latest', 'gemini-flash-latest', 'gemini-2.5-flash-lite'],
  },
  claude: {
    name: 'Claude',
    models: ['claude-haiku-5-5'],
  },
};

const S = (type, description, extra = {}) => ({ type, description, ...extra });
const E = (description, values) => ({ type: 'string', description, enum: values });

/** Funktionen, die das Modell aufrufen darf. Ausgefuehrt werden sie in jarvis.js. */
export const TOOLS = [
  { name: 'open_app', description: 'Startet ein Spiel, Programm, eine Webseite oder eine Seite des Homescreens.', params: { name: S('string', 'Name, z. B. "Elden Ring", "Discord", "Steam"') }, required: ['name'] },
  { name: 'play_music', description: 'Spielt Musik auf Spotify: einen Künstler, ein Lied, ein Album oder eine Playlist des Nutzers.', params: { query: S('string', 'Suchbegriff, z. B. "Linkin Park" oder "Numb"'), kind: E('Was gesucht wird', ['artist', 'track', 'album', 'playlist']) }, required: ['query', 'kind'] },
  { name: 'media', description: 'Steuert die laufende Musik.', params: { action: E('Aktion', ['next', 'previous', 'pause', 'resume', 'shuffle_on', 'shuffle_off', 'now_playing']) }, required: ['action'] },
  { name: 'volume', description: 'Ändert die Windows-Lautstärke.', params: { action: E('Aktion', ['set', 'up', 'down', 'mute', 'unmute']), percent: S('integer', 'Nur bei set: 0 bis 100') }, required: ['action'] },
  { name: 'timer', description: 'Startet einen Countdown-Timer oder stoppt ihn.', params: { seconds: S('integer', 'Dauer in Sekunden, 0 = laufenden Timer stoppen') }, required: ['seconds'] },
  { name: 'alarm', description: 'Stellt einen Wecker auf eine Uhrzeit.', params: { hour: S('integer', 'Stunde 0-23'), minute: S('integer', 'Minute 0-59') }, required: ['hour', 'minute'] },
  { name: 'note', description: 'Speichert eine Notiz.', params: { text: S('string', 'Inhalt der Notiz') }, required: ['text'] },
  { name: 'todo', description: 'Aufgabenliste: Aufgabe hinzufügen, offene vorlesen oder erledigte löschen.', params: { action: E('Aktion', ['add', 'list', 'clear_done']), text: S('string', 'Nur bei add: die Aufgabe') }, required: ['action'] },
  { name: 'design', description: 'Ändert die Akzentfarbe oder die Jahreszeiten-Effekte des Homescreens.', params: { color: E('Neue Farbe (optional)', ['lila', 'violett', 'blau', 'eisblau', 'türkis', 'grün', 'gelb', 'orange', 'rot', 'pink']), effect: E('Effekt (optional)', ['schnee', 'blüten', 'blätter', 'effekte']), effect_on: S('boolean', 'Effekt an oder aus') }, required: [] },
  { name: 'widget', description: 'Blendet ein Widget des Homescreens ein oder aus (z. B. Wetter, Kalender, Notizen, Spotify).', params: { name: S('string', 'Name des Widgets'), visible: S('boolean', 'true = einblenden') }, required: ['name', 'visible'] },
  { name: 'focus', description: 'Profil wechseln (z. B. Gaming, Arbeit, Chill), Fokus-Modus an/aus oder eine Pomodoro-Runde starten.', params: { action: E('Aktion', ['profile', 'focus_on', 'focus_off', 'pomodoro']), profile: S('string', 'Nur bei profile: Name des Profils') }, required: ['action'] },
  { name: 'window', description: 'Steuert das Homescreen-Fenster.', params: { action: E('Aktion', ['minimize', 'fullscreen_on', 'fullscreen_off', 'quit']) }, required: ['action'] },
  { name: 'pc_power', description: 'PC sperren, herunterfahren, neu starten oder in den Energiesparmodus schicken. Der Nutzer muss das danach noch bestätigen.', params: { action: E('Aktion', ['lock', 'shutdown', 'restart', 'sleep']) }, required: ['action'] },
  { name: 'weather', description: 'Sagt das Wetter am Wohnort des Nutzers.', params: { day: E('Tag', ['today', 'tomorrow']) }, required: ['day'] },
  { name: 'remember', description: 'Merkt sich dauerhaft eine Information über den Nutzer (z. B. "spielt dienstags mit Max", "Lieblingsspiel ist Valorant").', params: { fact: S('string', 'Die Information als kurzer Satz') }, required: ['fact'] },
  { name: 'forget', description: 'Vergisst eine gemerkte Information.', params: { what: S('string', 'Stichwort der Information') }, required: ['what'] },
  { name: 'reminder', description: 'Legt eine Erinnerung an, die Jarvis zur Uhrzeit laut ansagt. Wiederholt an Wochentagen oder einmalig an einem Datum.', params: { text: S('string', 'Woran erinnert werden soll'), time: S('string', 'Uhrzeit HH:MM'), weekdays: { type: 'array', items: { type: 'string' }, description: 'Wochentage für wiederholte Erinnerungen, z. B. ["dienstag"]. Leer für einmalig.' }, date: S('string', 'Datum JJJJ-MM-TT für einmalige Erinnerungen') }, required: ['text', 'time'] },
  { name: 'discord', description: 'Discord-Sprachchat: Mikrofon stumm/an (umschalten), Ton aus/an (umschalten) oder Sprachkanal verlassen.', params: { action: E('Aktion', ['mute', 'deafen', 'leave']) }, required: ['action'] },
  { name: 'sound', description: 'Spielt einen Sound aus dem Sound-Pad.', params: { name: S('string', 'Name des Sounds') }, required: ['name'] },
  { name: 'mode', description: 'Mini-Modus (schmale Leiste am Bildschirmrand) oder Game-Modus an/aus.', params: { action: E('Aktion', ['mini_on', 'mini_off', 'game_on', 'game_off']) }, required: ['action'] },
  { name: 'friends', description: 'Sagt, welche Freunde gerade online sind und was sie spielen.', params: {}, required: [] },
  { name: 'today', description: 'Liest Termine und Erinnerungen für heute vor (full=true: komplettes Tages-Briefing mit Wetter und Aufgaben).', params: { full: S('boolean', 'Komplettes Briefing') }, required: [] },
  { name: 'backup', description: 'Erstellt sofort eine Sicherung aller Einstellungen und Notizen.', params: {}, required: [] },
  { name: 'birthday', description: 'Geburtstage von Freunden: eintragen, nachfragen wann jemand Geburtstag hat, oder die nächsten Geburtstage vorlesen.', params: { action: E('Aktion', ['add', 'when', 'next']), name: S('string', 'Name der Person'), date: S('string', 'Nur bei add: Datum TT.MM. oder TT.MM.JJJJ') }, required: ['action'] },
  { name: 'study', description: 'Lernplaner für die Schule: Hausaufgabe, Test oder Abgabe eintragen, oder vorlesen, was ansteht.', params: { action: E('Aktion', ['add', 'list']), subject: S('string', 'Fach, z. B. Mathe'), kind: E('Art', ['hausaufgabe', 'test', 'abgabe', 'lernen']), due: S('string', 'Fällig am JJJJ-MM-TT'), text: S('string', 'Was genau, z. B. "S. 42 Nr. 3"') }, required: ['action'] },
  { name: 'routine', description: 'Startet eine gespeicherte Routine des Nutzers (mehrere Aktionen auf einmal).', params: { name: S('string', 'Name der Routine') }, required: ['name'] },
  { name: 'web_search', description: 'Öffnet eine Google-Suche im Browser.', params: { query: S('string', 'Suchbegriff') }, required: ['query'] },
];

const schema = (t) => ({ type: 'object', properties: t.params, required: t.required });

/** Welches Gehirn ist aktiv? '' = automatisch nach vorhandenem Schluessel */
export function activeBrain(j) {
  const b = j.brain || '';
  if (b === 'local') return null;
  if (b && keyOf(j, b)) return b;
  if (b) return null;
  return ['groq', 'gemini', 'claude'].find((p) => keyOf(j, p)) || null;
}
export const keyOf = (j, p) => String((p === 'claude' ? j.apiKey : j[p + 'Key']) || '').trim();

class BrainError extends Error {
  constructor(kind, msg) { super(msg); this.kind = kind; }
}

async function post(url, headers, body) {
  const [status, text] = await invoke('http_request', { method: 'POST', url, headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  let d = {};
  try { d = JSON.parse(text || '{}'); } catch { /* leer */ }
  return { status, d, text: String(text || '') };
}

// ---------------------------------------------------------------- Anbieter
async function callGroq(model, key, system, history) {
  const body = {
    model,
    messages: [{ role: 'system', content: system }, ...history.map((m) => ({ role: m.role, content: m.content }))],
    tools: TOOLS.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: schema(t) } })),
    tool_choice: 'auto',
    temperature: 0.3,
    max_completion_tokens: 1024,
  };
  if (model.includes('gpt-oss')) body.reasoning_effort = 'low';
  if (model.includes('qwen')) body.reasoning_effort = 'none';
  const r = await post('https://api.groq.com/openai/v1/chat/completions', { authorization: 'Bearer ' + key }, body);
  if (r.status === 401 || r.status === 403) throw new BrainError('key', 'Der Groq-Schlüssel wurde abgelehnt.');
  if (r.status >= 400) throw new BrainError(r.status === 429 ? 'limit' : 'model', r.d.error?.message || 'HTTP ' + r.status);
  const msg = r.d.choices?.[0]?.message || {};
  const calls = (msg.tool_calls || []).map((c) => {
    let args = {};
    try { args = JSON.parse(c.function?.arguments || '{}'); } catch { /* leer */ }
    return { name: c.function?.name, args };
  });
  return { text: msg.content || '', calls };
}

async function callGemini(model, key, system, history) {
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: history.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
    tools: [{ functionDeclarations: TOOLS.map((t) => ({ name: t.name, description: t.description, ...(Object.keys(t.params).length ? { parameters: schema(t) } : {}) })) }],
    generationConfig: { temperature: 0.3, maxOutputTokens: 1024 },
  };
  const r = await post(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { 'x-goog-api-key': key }, body);
  const m = r.d.error?.message || '';
  if (r.status === 401 || r.status === 403 || /API key/i.test(m)) throw new BrainError('key', 'Der Gemini-Schlüssel wurde abgelehnt.');
  if (r.status >= 400) throw new BrainError(r.status === 429 ? 'limit' : 'model', m || 'HTTP ' + r.status);
  const parts = r.d.candidates?.[0]?.content?.parts || [];
  return {
    text: parts.filter((p) => p.text && !p.thought).map((p) => p.text).join(' '),
    calls: parts.filter((p) => p.functionCall).map((p) => ({ name: p.functionCall.name, args: p.functionCall.args || {} })),
  };
}

async function callClaude(model, key, system, history) {
  const r = await post('https://api.anthropic.com/v1/messages', {
    'x-api-key': key, 'anthropic-version': '2023-06-01',
  }, {
    // Haiku 5.5 hat keine serverseitigen Fallbacks, daher kein fallbacks-Feld
    model, max_tokens: 1500, output_config: { effort: 'low' }, system,
    tools: TOOLS.map((t) => ({ name: t.name, description: t.description, input_schema: schema(t) })),
    messages: history,
  });
  if (r.status === 401) throw new BrainError('key', 'Der Claude-Schlüssel wurde abgelehnt.');
  if (r.status === 429) throw new BrainError('limit', 'Claude: zu viele Anfragen');
  if (r.status >= 400) throw new BrainError(/credit/i.test(r.d.error?.message || '') ? 'credit' : 'model', r.d.error?.message || 'HTTP ' + r.status);
  if (r.d.stop_reason === 'refusal') return { text: 'Dazu möchte ich lieber nichts sagen.', calls: [] };
  const c = r.d.content || [];
  return {
    text: c.filter((b) => b.type === 'text').map((b) => b.text).join(' '),
    calls: c.filter((b) => b.type === 'tool_use').map((b) => ({ name: b.name, args: b.input || {} })),
  };
}

const CALL = { groq: callGroq, gemini: callGemini, claude: callClaude };

/**
 * Fragt das Modell. Gibt { text, calls, model } zurueck.
 * Wirft BrainError: kind 'key' | 'limit' | 'credit' | 'net' | 'model'.
 */
export async function think(provider, key, system, history) {
  let last;
  for (const model of PROVIDERS[provider].models) {
    try {
      const out = await CALL[provider](model, key, system, history);
      return { ...out, text: clean(out.text), model };
    } catch (e) {
      if (!(e instanceof BrainError)) { last = new BrainError('net', String(e)); break; }
      last = e;
      if (e.kind === 'key' || e.kind === 'credit') break;
    }
  }
  throw last;
}

/** Text fuers Vorlesen saeubern (kein Markdown, keine Denk-Bloecke) */
const clean = (s) => String(s || '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/[*#_`]/g, '').replace(/\s+/g, ' ').trim();

/** Schluessel pruefen, ohne das Tageslimit zu belasten */
export async function testKey(provider, key) {
  if (provider === 'claude') {
    const r = await post('https://api.anthropic.com/v1/messages', { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      { model: PROVIDERS.claude.models[0], max_tokens: 64, output_config: { effort: 'low' }, messages: [{ role: 'user', content: 'Antworte nur mit: OK' }] });
    if (r.status < 400) return true;
    throw new Error(r.d.error?.message || 'HTTP ' + r.status);
  }
  const [url, headers] = provider === 'groq'
    ? ['https://api.groq.com/openai/v1/models', { authorization: 'Bearer ' + key }]
    : ['https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { 'x-goog-api-key': key }];
  const [status, text] = await invoke('http_request', { method: 'GET', url, headers });
  if (status < 400) return true;
  let msg = 'HTTP ' + status;
  try { const d = JSON.parse(text); msg = d.error?.message || msg; } catch { /* leer */ }
  throw new Error(msg);
}
