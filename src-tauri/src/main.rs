// Homescreen: Vollbild-Dashboard fuer Windows.
// Dieses Programm startet ein Fenster mit der Web-Oberflaeche aus dem Ordner "src"
// und stellt ihr ein paar Windows-Funktionen zur Verfuegung (Systemauslastung,
// Musiksteuerung, Spiele starten, Autostart, Tastenkuerzel).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod extras;
mod media;
mod more;
mod sys;
mod voice;
mod sherpa_ffi;
mod speech;
mod play;
mod sysx;
mod guard;

use std::sync::Mutex;

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

struct AppState {
    monitor: Mutex<sys::Monitor>,
    net: Mutex<extras::NetMonitor>,
    pending_update: Mutex<Option<tauri_plugin_updater::Update>>,
}

/// Weniger Arbeitsspeicher, solange das Fenster versteckt ist: WebView2 darf Speicher
/// abgeben (MemoryUsageTargetLevel), und das Programm gibt ungenutzte Seiten frei.
/// Betrifft nur das eigene Programm, keine anderen Prozesse.
#[cfg(windows)]
fn mem_low(w: &tauri::WebviewWindow, low: bool) {
    let _ = w.with_webview(move |wv| unsafe {
        use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL};
        use windows_core_062::Interface;
        if let Ok(core) = wv.controller().CoreWebView2() {
            if let Ok(c19) = core.cast::<ICoreWebView2_19>() {
                let _ = c19.SetMemoryUsageTargetLevel(if low { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL });
            }
        }
    });
    if low {
        std::thread::spawn(|| {
            std::thread::sleep(std::time::Duration::from_secs(3));
            unsafe {
                use windows::Win32::System::Threading::{GetCurrentProcess, SetProcessWorkingSetSize};
                let _ = SetProcessWorkingSetSize(GetCurrentProcess(), usize::MAX, usize::MAX);
            }
        });
    }
}
#[cfg(not(windows))]
fn mem_low(_w: &tauri::WebviewWindow, _low: bool) {}

fn hide_main_window(w: &tauri::WebviewWindow) {
    let _ = w.hide();
    mem_low(w, true);
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        mem_low(&w, false);
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn toggle_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let visible = w.is_visible().unwrap_or(false);
        let minimized = w.is_minimized().unwrap_or(false);
        let focused = w.is_focused().unwrap_or(false);
        if visible && !minimized && focused {
            hide_main_window(&w);
        } else {
            show_main(app);
        }
    }
}

// ---------- Befehle, die die Oberflaeche aufrufen kann ----------

#[tauri::command]
fn system_stats(state: State<AppState>) -> sys::Stats {
    state.monitor.lock().unwrap().stats()
}

#[tauri::command]
fn process_running(state: State<AppState>, names: Vec<String>) -> Vec<bool> {
    state.monitor.lock().unwrap().running(&names)
}

#[tauri::command]
async fn media_info() -> Option<media::MediaInfo> {
    tauri::async_runtime::spawn_blocking(media::info)
        .await
        .ok()
        .flatten()
}

#[tauri::command]
async fn media_control(action: String) -> bool {
    tauri::async_runtime::spawn_blocking(move || media::control(&action))
        .await
        .unwrap_or(false)
}

#[tauri::command]
async fn fetch_text(
    url: String,
    headers: Option<std::collections::HashMap<String, String>>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        guard::public_url(&url)?;
        // Ohne Zeitlimit haengt eine Anfrage nach Standby/WLAN-Abbruch ewig (und mit ihr ein Hintergrund-Thread)
        let agent: ureq::Agent = ureq::Agent::config_builder()
            .timeout_connect(Some(std::time::Duration::from_secs(15)))
            .timeout_per_read(Some(std::time::Duration::from_secs(30)))
            .timeout_global(Some(std::time::Duration::from_secs(60)))
            .build()
            .into();
        let mut req = agent.get(&url).header(
            "User-Agent",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Homescreen/1.2",
        );
        for (k, v) in headers.unwrap_or_default() {
            req = req.header(k.as_str(), v.as_str());
        }
        let mut resp = req.call().map_err(|e| match e {
            ureq::Error::StatusCode(code) => format!("HTTP {code}"),
            other => other.to_string(),
        })?;
        resp.body_mut()
            .with_config()
            .limit(20 * 1024 * 1024)
            .read_to_string()
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Startet ein Spiel oder Programm. `target` darf ein Pfad zu einer .exe,
/// eine Verknuepfung (.lnk/.url) oder ein Link wie steam://rungameid/730 sein.
/// Nur http(s), steam://rungameid/<Nummer>, discord://, spotify: und eigene Bilder/Videos starten
/// sofort; alles andere erst nach einmaliger Freigabe im Windows-Dialog (siehe guard.rs).
#[tauri::command]
async fn launch(app: AppHandle, target: String, args: Option<String>) -> Result<(), String> {
    let (target, args) = guard::normalize(&target, &args.unwrap_or_default());
    match guard::classify(&target, &args) {
        guard::Decision::Reject(why) => return Err(why),
        guard::Decision::Allow => {}
        guard::Decision::NeedsApproval => {
            let file = app.path().app_data_dir().map_err(|e| e.to_string())?.join("launch-approvals.json");
            let owner = app.get_webview_window("main").and_then(|w| w.hwnd().ok()).map_or(0, |h| h.0 as isize);
            let (t, a) = (target.clone(), args.clone());
            // async-Befehl + spawn_blocking: MessageBoxW blockiert bis zur Antwort. Im Hintergrund-Thread
            // bleibt die Oberflaeche lebendig, das Besitzer-HWND haelt den Dialog trotzdem modal.
            tauri::async_runtime::spawn_blocking(move || {
                guard::GUARD.ensure_approved(&file, &t, &a, || {
                    // Fenster vorher zeigen (es kann z. B. waehrend eines Spiels versteckt sein),
                    // sonst landet der Dialog unsichtbar hinter dem Spiel.
                    show_main(&app);
                    guard::ask(owner, &t, &a)
                })
            })
            .await
            .map_err(|e| e.to_string())??;
        }
    }
    // Links wie steam://..., spotify: oder https://... (aber nicht C:\...)
    let is_url = guard::is_url(&target);
    let is_exe = !is_url && target.to_lowercase().ends_with(".exe");
    if is_exe {
        let path = std::path::Path::new(&target);
        let mut cmd = std::process::Command::new(path);
        cmd.args(split_args(&args));
        // Bei "rundll32.exe" ist parent() leer: dann kein Arbeitsordner (sonst os error 123)
        if let Some(dir) = path.parent().filter(|d| !d.as_os_str().is_empty()) {
            cmd.current_dir(dir);
        }
        match cmd.spawn() {
            Ok(_) => Ok(()),
            // Spiele mit Administrator-Manifest: CreateProcess kann nicht erhoehen (Fehler 740).
            // ShellExecute zeigt wie ein Doppelklick im Explorer die UAC-Abfrage.
            #[cfg(windows)]
            Err(e) if e.raw_os_error() == Some(740) => {
                let dir = path.parent().filter(|d| !d.as_os_str().is_empty()).map(|d| d.to_path_buf());
                let (t, a) = (target.clone(), args.clone());
                tauri::async_runtime::spawn_blocking(move || shell_run(&t, &a, dir.as_deref()))
                    .await
                    .map_err(|e| e.to_string())?
            }
            Err(e) => Err(format!("Start fehlgeschlagen: {e}")),
        }
    } else if is_url {
        tauri_plugin_opener::open_url(&target, None::<&str>).map_err(|e| e.to_string())
    } else {
        // Verknuepfung oder .bat mit Startoptionen: ueber die Windows-Shell, die gibt die Parameter weiter
        // (open_path kennt keine Parameter)
        #[cfg(windows)]
        if !args.is_empty() {
            let dir = std::path::Path::new(&target).parent().filter(|d| !d.as_os_str().is_empty()).map(|d| d.to_path_buf());
            let (t, a) = (target.clone(), args.clone());
            return tauri::async_runtime::spawn_blocking(move || shell_run(&t, &a, dir.as_deref()))
                .await
                .map_err(|e| e.to_string())?;
        }
        tauri_plugin_opener::open_path(&target, None::<&str>).map_err(|e| e.to_string())
    }
}

/// Startet ein Ziel ueber die Windows-Shell (mit UAC-Abfrage, wenn das Programm Adminrechte verlangt).
#[cfg(windows)]
fn shell_run(file: &str, args: &str, dir: Option<&std::path::Path>) -> Result<(), String> {
    use windows::core::{HSTRING, PCWSTR};
    use windows::Win32::UI::Shell::ShellExecuteW;
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
    let dir = dir.map(|d| HSTRING::from(d.as_os_str()));
    let dir_ptr = dir.as_ref().map_or(PCWSTR::null(), |d| PCWSTR(d.as_ptr()));
    // SAFETY: alle Zeichenketten leben bis zum Ende des Aufrufs
    let r = unsafe { ShellExecuteW(None, &HSTRING::from("open"), &HSTRING::from(file), &HSTRING::from(args), dir_ptr, SW_SHOWNORMAL) };
    // Rueckgabe > 32 heisst Erfolg; 5 = Zugriff verweigert (UAC mit "Nein" beantwortet)
    match r.0 as isize {
        n if n > 32 => Ok(()),
        5 => Err("Start abgebrochen: Administratorrechte wurden nicht erteilt".into()),
        n => Err(format!("Start fehlgeschlagen (Fehler {n})")),
    }
}

fn split_args(s: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut quoted = false;
    for c in s.chars() {
        match c {
            '"' => quoted = !quoted,
            ' ' if !quoted => {
                if !cur.is_empty() {
                    out.push(std::mem::take(&mut cur));
                }
            }
            _ => cur.push(c),
        }
    }
    if !cur.is_empty() {
        out.push(cur);
    }
    out
}

/// Liest Daten aus dem laufenden League-Client (offizielle lokale Schnittstelle, die auch
/// Porofessor, Blitz usw. nutzen). Kein API-Schluessel noetig, kein Zugriff auf das Spiel selbst.
#[tauri::command]
async fn lcu_get(path: String, install_dir: Option<String>) -> Result<String, String> {
    guard::client_path(&path)?;
    tauri::async_runtime::spawn_blocking(move || {
        use base64::Engine;
        let mut dirs: Vec<String> = Vec::new();
        if let Some(d) = install_dir.filter(|d| !d.trim().is_empty()) {
            dirs.push(d);
        }
        for drive in ["C", "D", "E", "F"] {
            dirs.push(format!("{drive}:\\Riot Games\\League of Legends"));
        }
        let lock = dirs
            .iter()
            .find_map(|d| std::fs::read_to_string(std::path::Path::new(d).join("lockfile")).ok())
            .ok_or_else(|| "CLIENT_CLOSED".to_string())?;
        let parts: Vec<&str> = lock.trim().split(':').collect();
        if parts.len() < 5 {
            return Err("CLIENT_CLOSED".into());
        }
        let (port, pw) = (parts[2], parts[3]);
        let auth = base64::engine::general_purpose::STANDARD.encode(format!("riot:{pw}"));
        // Der Client nutzt ein eigenes Zertifikat nur fuer 127.0.0.1
        let agent: ureq::Agent = ureq::Agent::config_builder()
            .tls_config(ureq::tls::TlsConfig::builder().disable_verification(true).build())
            .timeout_global(Some(std::time::Duration::from_secs(8)))
            .build()
            .into();
        let url = format!("https://127.0.0.1:{port}{path}");
        let mut resp = agent
            .get(&url)
            .header("Authorization", format!("Basic {auth}"))
            .header("Accept", "application/json")
            .call()
            .map_err(|e| match e {
                ureq::Error::StatusCode(code) => format!("HTTP {code}"),
                ureq::Error::Io(_) | ureq::Error::ConnectionFailed => "CLIENT_CLOSED".into(),
                other => other.to_string(),
            })?;
        resp.body_mut()
            .with_config()
            .limit(20 * 1024 * 1024)
            .read_to_string()
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Wie lcu_get, aber fuer den Riot-Client (z. B. um die eigene Riot-ID fuer Valorant zu lesen).
#[tauri::command]
async fn riot_client_get(path: String) -> Result<String, String> {
    guard::client_path(&path)?;
    tauri::async_runtime::spawn_blocking(move || {
        use base64::Engine;
        let base = std::env::var("LOCALAPPDATA").map_err(|_| "CLIENT_CLOSED".to_string())?;
        let lock = std::fs::read_to_string(
            std::path::Path::new(&base).join("Riot Games\\Riot Client\\Config\\lockfile"),
        )
        .map_err(|_| "CLIENT_CLOSED".to_string())?;
        let parts: Vec<&str> = lock.trim().split(':').collect();
        if parts.len() < 5 {
            return Err("CLIENT_CLOSED".into());
        }
        let auth = base64::engine::general_purpose::STANDARD.encode(format!("riot:{}", parts[3]));
        let agent: ureq::Agent = ureq::Agent::config_builder()
            .tls_config(ureq::tls::TlsConfig::builder().disable_verification(true).build())
            .timeout_global(Some(std::time::Duration::from_secs(6)))
            .build()
            .into();
        let mut resp = agent
            .get(&format!("https://127.0.0.1:{}{path}", parts[2]))
            .header("Authorization", format!("Basic {auth}"))
            .call()
            .map_err(|e| match e {
                ureq::Error::StatusCode(code) => format!("HTTP {code}"),
                _ => "CLIENT_CLOSED".into(),
            })?;
        resp.body_mut().read_to_string().map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn steam_library(dir: Option<String>) -> Result<Vec<more::SteamGame>, String> {
    tauri::async_runtime::spawn_blocking(move || more::steam_library(dir))
        .await
        .map_err(|e| e.to_string())?
}

/// Neueste Screenshots und Clips. Die Ordner werden fuer die Anzeige im Fenster freigegeben.
#[tauri::command]
async fn list_media(
    app: AppHandle,
    extra: Vec<String>,
    steam_dir: Option<String>,
    limit: Option<usize>,
) -> Result<Vec<more::MediaFile>, String> {
    let pictures = app.path().picture_dir().ok();
    let videos = app.path().video_dir().ok();
    tauri::async_runtime::spawn_blocking(move || {
        let dirs = more::media_dirs(pictures, videos, steam_dir, &extra);
        let scope = app.asset_protocol_scope();
        for (d, _) in &dirs {
            let _ = scope.allow_directory(d, true);
        }
        more::list_media(&dirs, limit.unwrap_or(80))
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
async fn start_apps() -> Vec<more::Entry> {
    tauri::async_runtime::spawn_blocking(more::start_apps).await.unwrap_or_default()
}

#[tauri::command]
async fn search_files(app: AppHandle, query: String) -> Vec<more::Entry> {
    let p = app.path();
    let roots: Vec<std::path::PathBuf> = [p.desktop_dir(), p.document_dir(), p.download_dir(), p.picture_dir(), p.audio_dir(), p.video_dir()]
        .into_iter()
        .filter_map(|r| r.ok())
        .collect();
    tauri::async_runtime::spawn_blocking(move || more::search_files(&query, roots))
        .await
        .unwrap_or_default()
}

#[tauri::command]
fn idle_seconds() -> u64 {
    more::idle_seconds()
}

#[tauri::command]
async fn focus_mode(on: bool, minutes: Option<u32>) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || more::focus(on, minutes.unwrap_or(25)))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn mute_apps(names: Vec<String>, mute: bool) -> u32 {
    tauri::async_runtime::spawn_blocking(move || more::mute_apps(&names, mute))
        .await
        .unwrap_or(0)
}

#[tauri::command]
async fn voice_listen() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(more::listen)
        .await
        .map_err(|e| e.to_string())?
}

// ---------------------------------------------------------------- Sprachassistent / Mikrofon
#[tauri::command]
async fn mic_state() -> Option<voice::MicState> {
    tauri::async_runtime::spawn_blocking(voice::mic_state).await.ok().flatten()
}
#[tauri::command]
async fn set_mic_volume(level: f32) -> bool {
    tauri::async_runtime::spawn_blocking(move || voice::set_mic_volume(level)).await.unwrap_or(false)
}
#[tauri::command]
async fn set_mic_device(id: String) -> bool {
    tauri::async_runtime::spawn_blocking(move || voice::set_mic_device(&id)).await.unwrap_or(false)
}
#[tauri::command]
fn mic_level() -> f32 {
    voice::mic_level()
}
#[tauri::command]
fn wake_start(app: tauri::AppHandle, words: Vec<String>, min_conf: f64) {
    use tauri::Emitter;
    let a1 = app.clone();
    voice::wake_start(
        words,
        min_conf,
        move |w| {
            let _ = a1.emit("wake-word", w);
        },
        move |e| {
            let _ = app.emit("wake-error", e);
        },
    );
}
#[tauri::command]
fn wake_stop() {
    voice::wake_stop();
}
#[tauri::command]
fn wake_pause(paused: bool) {
    voice::wake_pause(paused);
}

// ---------------------------------------------------------------- Lokale Sprach-KI (Jarvis)
#[tauri::command]
async fn speech_status() -> speech::Status {
    tauri::async_runtime::spawn_blocking(speech::status).await.unwrap()
}
#[tauri::command]
async fn speech_download(app: AppHandle, what: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let w = what.clone();
        speech::download(&what, |done, total| {
            let _ = app.emit("speech-dl", serde_json::json!({ "what": w, "done": done, "total": total }));
        })
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
fn speech_download_cancel() {
    speech::download_cancel();
}
#[tauri::command]
async fn speech_delete(what: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || speech::delete(&what)).await.map_err(|e| e.to_string())?
}
#[tauri::command]
async fn speech_wake_start(app: AppHandle, words: Vec<String>) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        speech::wake_start(words, move |text, command| {
            let _ = app.emit("wake-word", serde_json::json!({ "text": text, "command": command }));
        })
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
fn speech_stop() {
    speech::stop_listening();
}
#[tauri::command]
fn speech_pause(paused: bool) {
    speech::pause(paused);
}
#[tauri::command]
async fn speech_listen(timeout_ms: u64, hotwords: Option<String>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || speech::listen_command(std::time::Duration::from_millis(timeout_ms.clamp(1000, 30000)), &hotwords.unwrap_or_default()))
        .await
        .map_err(|e| e.to_string())?
}
/// Jarvis-Fenster geschlossen: wartendes Zuhoeren (lokal oder Windows-Erkennung) sofort beenden
#[tauri::command]
fn speech_listen_cancel() {
    speech::cancel_command();
    more::listen_cancel();
}
#[tauri::command]
async fn speech_say(text: String, voice: String, speed: f32) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || speech::say(&text, &voice, speed)).await.map_err(|e| e.to_string())?
}
#[tauri::command]
async fn speech_diagnose() -> String {
    tauri::async_runtime::spawn_blocking(speech::diagnose).await.unwrap_or_default()
}
#[tauri::command]
fn speech_log(msg: String) {
    speech::log(&msg.chars().take(500).collect::<String>());
}
#[tauri::command]
fn speech_say_stop() {
    speech::stop_say();
}
#[tauri::command]
async fn speech_tts(text: String, voice: String, speed: f32) -> Result<tauri::ipc::Response, String> {
    let wav = tauri::async_runtime::spawn_blocking(move || speech::speak(&text, &voice, speed)).await.map_err(|e| e.to_string())??;
    Ok(tauri::ipc::Response::new(wav))
}

/// Zeigt eine Datei im Explorer an (markiert).
#[tauri::command]
async fn reveal_file(path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || reveal_file_sync(path)).await.map_err(|e| e.to_string())?
}
fn reveal_file_sync(path: String) -> Result<(), String> {
    guard::reveal_path(&path)?;
    if !std::path::Path::new(&path).is_file() {
        return Err("Datei gibt es nicht".into());
    }
    let mut cmd = std::process::Command::new("explorer.exe");
    // Pfad in Anfuehrungszeichen: explorer.exe trennt sonst an Kommas im Dateinamen
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.raw_arg(format!("/select,\"{path}\""));
    }
    #[cfg(not(windows))]
    cmd.arg(format!("/select,{path}"));
    cmd.spawn().map(|_| ()).map_err(|e| e.to_string())
}

/// Allgemeine Web-Anfrage (GET/POST/PUT) fuer Spotify. Gibt Statuscode und Text zurueck.
#[tauri::command]
async fn http_request(
    method: String,
    url: String,
    headers: Option<std::collections::HashMap<String, String>>,
    body: Option<String>,
) -> Result<(u16, String), String> {
    tauri::async_runtime::spawn_blocking(move || {
        guard::request_url(&url)?;
        let agent: ureq::Agent = ureq::Agent::config_builder()
            .http_status_as_error(false)
            .timeout_global(Some(std::time::Duration::from_secs(15)))
            .build()
            .into();
        let h = headers.unwrap_or_default();
        let resp = match method.to_uppercase().as_str() {
            "GET" | "DELETE" => {
                let mut r = if method.eq_ignore_ascii_case("GET") { agent.get(&url) } else { agent.delete(&url) };
                for (k, v) in &h {
                    r = r.header(k.as_str(), v.as_str());
                }
                r.call()
            }
            m => {
                let mut r = match m {
                    "PUT" => agent.put(&url),
                    _ => agent.post(&url),
                };
                for (k, v) in &h {
                    r = r.header(k.as_str(), v.as_str());
                }
                r.send(body.unwrap_or_default())
            }
        };
        let mut resp = resp.map_err(|e| e.to_string())?;
        let status = resp.status().as_u16();
        let text = resp.body_mut().with_config().limit(10 * 1024 * 1024).read_to_string().unwrap_or_default();
        Ok((status, text))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// PKCE-Werte fuer die Spotify-Anmeldung (Zufallswert + SHA-256).
#[tauri::command]
fn pkce_pair() -> Result<(String, String), String> {
    use base64::Engine;
    use sha2::{Digest, Sha256};
    let mut buf = [0u8; 48];
    getrandom::fill(&mut buf).map_err(|e| e.to_string())?;
    let enc = base64::engine::general_purpose::URL_SAFE_NO_PAD;
    let verifier = enc.encode(buf);
    let challenge = enc.encode(Sha256::digest(verifier.as_bytes()));
    Ok((verifier, challenge))
}

/// Zaehler fuer Anmeldeversuche: ein neuer Versuch beendet einen alten, der noch wartet.
static OAUTH_GEN: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
const OAUTH_PORTS: [u16; 3] = [8898, 8899, 8900];

/// Oeffnet die Spotify-Anmeldung im Browser und wartet (max. 3 Minuten) auf die Rueckleitung
/// an http://127.0.0.1:PORT/callback. In `auth_url` steht __PORT__ fuer den Anschluss.
/// Gibt (Adresszeile mit ?code=..., Anschluss) zurueck.
#[tauri::command]
async fn oauth_wait(auth_url: String) -> Result<(String, u16), String> {
    use std::sync::atomic::Ordering;
    guard::spotify_auth_url(&auth_url)?;
    let my = OAUTH_GEN.fetch_add(1, Ordering::SeqCst) + 1;
    tauri::async_runtime::spawn_blocking(move || {
        use std::io::{Read, Write};
        // Einen eventuell noch wartenden alten Versuch kurz Zeit geben, den Anschluss freizugeben
        let mut bound = None;
        for _ in 0..15 {
            for p in OAUTH_PORTS {
                if let Ok(l) = std::net::TcpListener::bind(("127.0.0.1", p)) {
                    bound = Some((l, p));
                    break;
                }
            }
            if bound.is_some() {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(200));
        }
        let (listener, port) = bound.ok_or_else(|| "PORT_BUSY".to_string())?;
        listener.set_nonblocking(true).map_err(|e| e.to_string())?;
        let url = auth_url.replace("__PORT__", &port.to_string());
        tauri_plugin_opener::open_url(&url, None::<&str>).map_err(|e| e.to_string())?;
        let start = std::time::Instant::now();
        loop {
            if OAUTH_GEN.load(Ordering::SeqCst) != my {
                return Err("CANCELLED".into());
            }
            if start.elapsed().as_secs() > 180 {
                return Err("TIMEOUT".into());
            }
            match listener.accept() {
                Ok((mut stream, _)) => {
                    let _ = stream.set_nonblocking(false);
                    let _ = stream.set_read_timeout(Some(std::time::Duration::from_secs(5)));
                    let mut buf = [0u8; 8192];
                    let n = stream.read(&mut buf).unwrap_or(0);
                    let req = String::from_utf8_lossy(&buf[..n]).to_string();
                    let line = req.lines().next().unwrap_or("").to_string();
                    let path = line.split_whitespace().nth(1).unwrap_or("").to_string();
                    if !path.starts_with("/callback") {
                        let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                        continue;
                    }
                    let ok = path.contains("code=");
                    let html = format!(
                        "<!doctype html><meta charset=utf-8><body style=\"background:#0b0b0e;color:#eee;font-family:Segoe UI,sans-serif;display:grid;place-items:center;height:100vh;margin:0\"><div style=\"text-align:center\"><h1 style=\"color:#1db954\">{}</h1><p>Du kannst dieses Fenster jetzt schlie&szlig;en und zum Homescreen zur&uuml;ckkehren.</p></div>",
                        if ok { "Spotify ist verbunden!" } else { "Anmeldung abgebrochen" }
                    );
                    let _ = stream.write_all(
                        format!("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}", html.len(), html).as_bytes(),
                    );
                    return Ok((path, port));
                }
                Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                    std::thread::sleep(std::time::Duration::from_millis(200));
                }
                Err(e) => return Err(e.to_string()),
            }
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn net_stats(state: State<AppState>) -> extras::NetStats {
    state.net.lock().unwrap().stats()
}

#[tauri::command]
async fn ping(host: String) -> Option<f64> {
    tauri::async_runtime::spawn_blocking(move || extras::ping(&host)).await.ok().flatten()
}

#[tauri::command]
async fn temps() -> extras::Temps {
    tauri::async_runtime::spawn_blocking(extras::temps).await.unwrap_or_default()
}

#[tauri::command]
fn power(action: String) -> Result<(), String> {
    extras::power(&action)
}

#[tauri::command]
async fn audio_state() -> Option<extras::AudioState> {
    tauri::async_runtime::spawn_blocking(extras::audio_state).await.ok().flatten()
}

#[tauri::command]
async fn set_volume(level: f32) -> bool {
    tauri::async_runtime::spawn_blocking(move || extras::set_volume(level)).await.unwrap_or(false)
}

#[tauri::command]
async fn set_mute(mute: bool) -> bool {
    tauri::async_runtime::spawn_blocking(move || extras::set_mute(mute)).await.unwrap_or(false)
}

#[tauri::command]
async fn set_audio_device(id: String) -> bool {
    tauri::async_runtime::spawn_blocking(move || extras::set_audio_device(&id)).await.unwrap_or(false)
}

#[tauri::command]
fn show_window(app: AppHandle) {
    show_main(&app);
}

#[tauri::command]
fn app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

/// Sucht auf GitHub nach einer neuen Version. Gibt die Versionsnummer zurueck oder nichts.
#[tauri::command]
async fn check_update(app: AppHandle, state: State<'_, AppState>) -> Result<Option<String>, String> {
    use tauri_plugin_updater::UpdaterExt;
    let update = app
        .updater()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())?;
    let version = update.as_ref().map(|u| u.version.clone());
    *state.pending_update.lock().unwrap() = update;
    Ok(version)
}

/// Laedt das gefundene Update herunter, installiert es und startet neu.
#[tauri::command]
async fn install_update(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let update = state.pending_update.lock().unwrap().take();
    let Some(update) = update else { return Err("Kein Update gefunden".into()) };
    update
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(|e| e.to_string())?;
    app.restart();
}

#[tauri::command]
fn get_autostart(app: AppHandle) -> bool {
    app.autolaunch().is_enabled().unwrap_or(false)
}

#[tauri::command]
fn set_autostart(app: AppHandle, enabled: bool) -> Result<bool, String> {
    let al = app.autolaunch();
    if enabled {
        al.enable().map_err(|e| e.to_string())?;
    } else {
        al.disable().map_err(|e| e.to_string())?;
    }
    Ok(al.is_enabled().unwrap_or(false))
}

#[tauri::command]
fn set_shortcut(app: AppHandle, accelerator: String) -> Result<(), String> {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    if accelerator.trim().is_empty() {
        return Ok(());
    }
    let sc: Shortcut = accelerator
        .parse()
        .map_err(|e| format!("Ungueltiges Tastenkuerzel: {e}"))?;
    gs.register(sc).map_err(|e| format!("Tastenkuerzel belegt oder ungueltig: {e}"))
}

#[tauri::command]
fn set_fullscreen(app: AppHandle, fullscreen: bool) {
    if let Some(w) = app.get_webview_window("main") {
        if fullscreen {
            let _ = w.set_decorations(false);
            let _ = w.set_fullscreen(true);
        } else {
            // Kleines, verschiebbares Fenster auf dem aktuellen Bildschirm
            let _ = w.set_fullscreen(false);
            let _ = w.unmaximize();
            let _ = w.set_decorations(true);
            if let Ok(Some(m)) = w.current_monitor() {
                // Arbeitsbereich (ohne Taskleiste) nutzen; die Titelleiste (ca. 32 px) kommt zur Innengroesse dazu
                const TITLE: f64 = 32.0;
                let sf = m.scale_factor();
                let area = m.work_area();
                let apos = area.position.to_logical::<f64>(sf);
                let asize = area.size.to_logical::<f64>(sf);
                let width = (asize.width * 0.75).max(1000.0).min(asize.width);
                let height = (asize.height * 0.8).max(640.0).min((asize.height - TITLE).max(200.0));
                // Kleine Bildschirme (z. B. 1366 x 768 bei 125 %): Mindestgroesse darf das Fenster nicht ueber den Rand druecken
                let _ = w.set_min_size(Some(tauri::LogicalSize::new(width.min(1000.0), height.min(640.0))));
                let _ = w.set_size(tauri::LogicalSize::new(width, height));
                let _ = w.set_position(tauri::LogicalPosition::new(
                    apos.x + ((asize.width - width) / 2.0).max(0.0),
                    apos.y + ((asize.height - height - TITLE) / 2.0).max(0.0),
                ));
            }
        }
    }
}


// ---------------------------------------------------------------- 1.3: Sound-Pad, Discord, Sicherung, Mini-Modus
#[tauri::command]
fn sound_save(request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else { return Err("Keine Daten".into()) };
    let h = request.headers();
    let get = |k: &str| h.get(k).and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
    play::sound_save(&get("x-id"), &get("x-ext"), data)
}
#[tauri::command]
fn sound_delete(file: String) -> Result<(), String> {
    play::sound_delete(&file)
}
#[tauri::command]
async fn sound_devices() -> Vec<String> {
    tauri::async_runtime::spawn_blocking(play::sound_devices).await.unwrap_or_default()
}
#[tauri::command]
async fn sound_play(file: String, devices: Vec<String>, volume: f32) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || play::sound_play(&file, &devices, volume)).await.map_err(|e| e.to_string())?
}
#[tauri::command]
fn sound_stop() {
    play::sound_stop()
}
#[tauri::command]
fn send_keys(combo: String) -> Result<(), String> {
    play::send_keys(&combo)
}
#[tauri::command]
fn backup_default_dir() -> String {
    play::backup_default_dir()
}
#[tauri::command]
async fn backup_save(dir: String, content: String, auto: bool, keep: usize) -> Result<String, String> {
    if !dir.trim().is_empty() {
        guard::local_path(&dir)?;
    }
    tauri::async_runtime::spawn_blocking(move || play::backup_save(&dir, &content, auto, keep)).await.map_err(|e| e.to_string())?
}
// Datei-Zugriffe im Hintergrund-Thread: ein schlafendes NAS oder eine reine Online-Datei in OneDrive
// blockiert sonst die Ereignisschleife (Fenster "Keine Rückmeldung")
#[tauri::command]
async fn backup_list(dir: String) -> Vec<play::BackupFile> {
    tauri::async_runtime::spawn_blocking(move || play::backup_list(&dir)).await.unwrap_or_default()
}
#[tauri::command]
async fn backup_read(path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || play::backup_read(&path)).await.map_err(|e| e.to_string())?
}
#[tauri::command]
async fn open_folder(path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        guard::local_path(&path)?;
        let p = path.trim();
        // Kein \ direkt vor dem schliessenden Anfuehrungszeichen (ausser beim Laufwerk C:\)
        let p = if p.len() > 3 { p.trim_end_matches(['\\', '/']) } else { p };
        if p.contains('"') || p.chars().any(char::is_control) || !std::path::Path::new(p).is_dir() {
            return Err("Ordner gibt es nicht".into());
        }
        let mut cmd = std::process::Command::new("explorer.exe");
        // Immer in Anfuehrungszeichen: explorer.exe trennt seine Befehlszeile auch an Kommas (D:\Backup,alt)
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.raw_arg(format!("\"{p}\""));
        }
        #[cfg(not(windows))]
        cmd.arg(p);
        cmd.spawn().map(|_| ()).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Mini-Modus: schmale Leiste am oberen oder unteren Bildschirmrand, immer im Vordergrund.
#[tauri::command]
fn mini_mode(app: AppHandle, on: bool, bottom: bool, height: f64) {
    let Some(w) = app.get_webview_window("main") else { return };
    if on {
        let _ = w.set_fullscreen(false);
        let _ = w.unmaximize();
        let _ = w.set_decorations(false);
        let _ = w.set_min_size(None::<tauri::Size>);
        let _ = w.set_resizable(false);
        if let Ok(Some(m)) = w.current_monitor() {
            let sf = m.scale_factor();
            let area = m.work_area();
            let pos = area.position.to_logical::<f64>(sf);
            let size = area.size.to_logical::<f64>(sf);
            let h = height.clamp(32.0, 120.0);
            let _ = w.set_size(tauri::LogicalSize::new(size.width, h));
            let y = if bottom { pos.y + size.height - h } else { pos.y };
            let _ = w.set_position(tauri::LogicalPosition::new(pos.x, y));
        }
        let _ = w.set_always_on_top(true);
        mem_low(&w, false);
        let _ = w.show();
    } else {
        let _ = w.set_always_on_top(false);
        let _ = w.set_resizable(true);
        // Wie set_fullscreen: auf kleinen Arbeitsbereichen nicht groesser als der Bildschirm erzwingen
        let (mw, mh) = match w.current_monitor() {
            Ok(Some(m)) => {
                let s = m.work_area().size.to_logical::<f64>(m.scale_factor());
                (s.width.min(1000.0), (s.height - 32.0).clamp(200.0, 640.0))
            }
            _ => (1000.0, 640.0),
        };
        let _ = w.set_min_size(Some(tauri::LogicalSize::new(mw, mh)));
    }
}

// ---------------------------------------------------------------- 1.4: Speicherplatz, Treiber
#[tauri::command]
async fn drives() -> Vec<sysx::Drive> {
    tauri::async_runtime::spawn_blocking(sysx::drives).await.unwrap_or_default()
}
#[tauri::command]
async fn user_folders() -> Vec<sysx::FolderSize> {
    tauri::async_runtime::spawn_blocking(|| sysx::user_folders(12)).await.unwrap_or_default()
}
#[tauri::command]
async fn game_icon(target: String, args: Option<String>) -> Option<String> {
    tauri::async_runtime::spawn_blocking(move || sysx::game_icon(&target, &args.unwrap_or_default())).await.ok().flatten()
}
#[tauri::command]
fn game_icon_reset() { sysx::clear_icon_cache(); }
/// Kleines Vorschaubild fuer ein Bild/Video der Galerie (nur aus freigegebenen Ordnern)
#[tauri::command]
async fn media_thumb(app: AppHandle, path: String) -> Option<String> {
    let p = std::path::PathBuf::from(&path);
    if !app.asset_protocol_scope().is_allowed(&p) { return None; }
    tauri::async_runtime::spawn_blocking(move || sysx::media_thumb(&p)).await.ok().flatten()
}
#[tauri::command]
async fn gpu_drivers() -> Vec<sysx::GpuDriver> {
    tauri::async_runtime::spawn_blocking(sysx::gpu_drivers).await.unwrap_or_default()
}

/// Schiebt das Fenster auf einen anderen Bildschirm. Ohne Nummer: auf den naechsten.
/// Gibt die Nummer des Bildschirms und die Anzahl zurueck.
#[tauri::command]
fn move_to_monitor(app: AppHandle, index: Option<usize>) -> (usize, usize) {
    let Some(w) = app.get_webview_window("main") else { return (0, 0) };
    let monitors = w.available_monitors().unwrap_or_default();
    if monitors.is_empty() {
        return (0, 0);
    }
    let current = w.current_monitor().ok().flatten();
    let cur_idx = current
        .as_ref()
        .and_then(|c| monitors.iter().position(|m| m.position() == c.position()))
        .unwrap_or(0);
    let target = match index {
        Some(i) => i.min(monitors.len() - 1),
        None => (cur_idx + 1) % monitors.len(),
    };
    if target == cur_idx && index.is_some() {
        return (target, monitors.len());
    }
    let m = &monitors[target];
    let was_full = w.is_fullscreen().unwrap_or(false);
    if was_full {
        let _ = w.set_fullscreen(false);
    }
    let size = w.outer_size().unwrap_or(*m.size());
    let mpos = m.position();
    let msize = m.size();
    let x = mpos.x + ((msize.width as i32 - size.width.min(msize.width) as i32) / 2);
    let y = mpos.y + ((msize.height as i32 - size.height.min(msize.height) as i32) / 2);
    let _ = w.set_position(tauri::PhysicalPosition::new(x, y));
    if was_full {
        let _ = w.set_fullscreen(true);
    }
    (target, monitors.len())
}

#[tauri::command]
fn minimize_window(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.minimize();
    }
}

#[tauri::command]
fn hide_window(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        hide_main_window(&w);
    }
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main(app);
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        toggle_main(app);
                    }
                })
                .build(),
        )
        .manage(AppState {
            monitor: Mutex::new(sys::Monitor::new()),
            net: Mutex::new(extras::NetMonitor::new()),
            pending_update: Mutex::new(None),
        })
        .setup(|app| {
            // Lokale Sprach-KI (Jarvis): Bibliothek aus dem Programmordner, Modelle im Benutzerordner
            if let (Ok(res), Ok(data)) = (app.path().resource_dir(), app.path().app_local_data_dir()) {
                speech::init(res.join("speech"), data.join("models"));
                play::init(data.join("sounds"));
                sysx::init_icons(data.join("icons"));
                sysx::init_thumbs(data.join("thumbs"));
                std::thread::spawn(sysx::prune_thumbs);
            }
            let eh = app.handle().clone();
            speech::set_error_handler(move |e| {
                let _ = eh.emit("speech-error", e);
            });
            // Symbol unten rechts in der Taskleiste (neben der Uhr)
            let show = MenuItem::with_id(app, "toggle", "Anzeigen / Verstecken", true, None::<&str>)?;
            let settings = MenuItem::with_id(app, "settings", "Einstellungen", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Beenden", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &settings, &quit])?;
            TrayIconBuilder::with_id("tray")
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("Homescreen")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "toggle" => toggle_main(app),
                    "settings" => {
                        show_main(app);
                        let _ = app.emit("open-settings", ());
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        toggle_main(tray.app_handle());
                    }
                })
                .build(app)?;

            // Standard-Tastenkuerzel, bis die Oberflaeche das gespeicherte setzt
            let _ = app.global_shortcut().register("Ctrl+Alt+H");
            Ok(())
        })
        .on_window_event(|window, event| {
            // Schliessen versteckt das Fenster nur (Beenden geht ueber das Tray-Menue)
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                match window.app_handle().get_webview_window("main") {
                    Some(w) => hide_main_window(&w),
                    None => { let _ = window.hide(); }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            game_icon,
            game_icon_reset,
            media_thumb,
            system_stats,
            process_running,
            media_info,
            media_control,
            fetch_text,
            launch,
            get_autostart,
            set_autostart,
            set_shortcut,
            set_fullscreen,
            move_to_monitor,
            minimize_window,
            net_stats,
            lcu_get,
            ping,
            temps,
            power,
            audio_state,
            set_volume,
            set_mute,
            set_audio_device,
            show_window,
            app_version,
            check_update,
            install_update,
            hide_window,
            quit_app,
            riot_client_get,
            steam_library,
            list_media,
            start_apps,
            search_files,
            idle_seconds,
            focus_mode,
            mute_apps,
            voice_listen,
            mic_state,
            set_mic_volume,
            set_mic_device,
            mic_level,
            wake_start,
            wake_stop,
            wake_pause,
            speech_status,
            speech_download,
            speech_download_cancel,
            speech_delete,
            speech_wake_start,
            speech_stop,
            speech_pause,
            speech_listen,
            speech_listen_cancel,
            speech_tts,
            speech_say,
            speech_say_stop,
            speech_diagnose,
            speech_log,
            sound_save,
            sound_delete,
            sound_devices,
            sound_play,
            sound_stop,
            send_keys,
            backup_default_dir,
            backup_save,
            backup_list,
            backup_read,
            open_folder,
            mini_mode,
            drives,
            user_folders,
            gpu_drivers,
            reveal_file,
            http_request,
            pkce_pair,
            oauth_wait
        ])
        .run(tauri::generate_context!())
        .expect("Homescreen konnte nicht gestartet werden");
}
