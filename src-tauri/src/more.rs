// Funktionen fuer Version 1.2: Steam-Bibliothek, Screenshot-Galerie, Startmenue- und
// Dateisuche, aktive PC-Zeit, Fokus ("Nicht stoeren"), Discord-Toene und Sprachsteuerung.
//
// Wichtig: Nichts hier oeffnet fremde Prozesse (Vanguard schliesst sonst League/Valorant).
// Es werden nur Dateien und Ordner gelesen bzw. offizielle Windows-Schnittstellen genutzt.
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Instant, UNIX_EPOCH};

// ---------------------------------------------------------------- Steam-Bibliothek

#[derive(Serialize, Clone)]
pub struct SteamGame {
    pub appid: String,
    pub name: String,
    /// Namen der .exe-Dateien im Spielordner (fuer die Spielzeit-Erkennung)
    pub exes: Vec<String>,
}

/// Liest alle Texte in Anfuehrungszeichen aus einer Steam-Datei (.vdf/.acf).
fn vdf_tokens(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut chars = text.chars();
    while let Some(c) = chars.next() {
        if c != '"' {
            continue;
        }
        let mut s = String::new();
        while let Some(c) = chars.next() {
            match c {
                '\\' => {
                    if let Some(n) = chars.next() {
                        s.push(n);
                    }
                }
                '"' => break,
                _ => s.push(c),
            }
        }
        out.push(s);
    }
    out
}

fn vdf_value(tokens: &[String], key: &str) -> Option<String> {
    tokens
        .windows(2)
        .find(|w| w[0].eq_ignore_ascii_case(key))
        .map(|w| w[1].clone())
}

#[cfg(windows)]
fn reg_steam_path() -> Option<String> {
    use windows::core::w;
    use windows::Win32::Foundation::ERROR_SUCCESS;
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_SZ};
    let mut buf = [0u16; 1024];
    let mut size = (buf.len() * 2) as u32;
    let r = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            w!("Software\\Valve\\Steam"),
            w!("SteamPath"),
            RRF_RT_REG_SZ,
            None,
            Some(buf.as_mut_ptr() as _),
            Some(&mut size),
        )
    };
    if r != ERROR_SUCCESS {
        return None;
    }
    let len = buf.iter().position(|&c| c == 0).unwrap_or(0);
    Some(String::from_utf16_lossy(&buf[..len]).replace('/', "\\"))
}

#[cfg(not(windows))]
fn reg_steam_path() -> Option<String> {
    None
}

pub fn steam_root(custom: Option<String>) -> Option<PathBuf> {
    let mut c: Vec<PathBuf> = Vec::new();
    if let Some(d) = custom.filter(|d| !d.trim().is_empty()) {
        c.push(PathBuf::from(d.trim()));
    }
    if let Some(p) = reg_steam_path() {
        c.push(PathBuf::from(p));
    }
    c.push(PathBuf::from("C:\\Program Files (x86)\\Steam"));
    c.push(PathBuf::from("C:\\Program Files\\Steam"));
    c.into_iter().find(|p| p.join("steamapps").is_dir())
}

const SKIP_EXE: [&str; 16] = [
    "crash", "unins", "setup", "redist", "vcredist", "dxsetup", "directx", "dotnet", "prereq",
    "easyanticheat", "battleye", "be_service", "report", "install", "updater", "cef",
];

fn find_exes(dir: &Path, depth: u32, out: &mut Vec<String>, budget: &mut u32) {
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    let mut subdirs = Vec::new();
    for e in rd.flatten() {
        if *budget == 0 || out.len() >= 8 {
            return;
        }
        *budget -= 1;
        let p = e.path();
        if p.is_dir() {
            subdirs.push(p);
        } else if let Some(name) = p.file_name().and_then(|n| n.to_str()) {
            let low = name.to_lowercase();
            if low.ends_with(".exe") && !SKIP_EXE.iter().any(|s| low.contains(s)) && !out.contains(&name.to_string()) {
                out.push(name.to_string());
            }
        }
    }
    if depth > 0 {
        for s in subdirs {
            let n = s.file_name().and_then(|n| n.to_str()).unwrap_or("").to_lowercase();
            if n.starts_with('_') || n.contains("redist") || n.contains("support") || n == "engine" {
                continue;
            }
            find_exes(&s, depth - 1, out, budget);
        }
    }
}

pub fn steam_library(custom: Option<String>) -> Result<Vec<SteamGame>, String> {
    let root = steam_root(custom).ok_or("STEAM_NOT_FOUND")?;
    let mut libs = vec![root.clone()];
    if let Ok(t) = std::fs::read_to_string(root.join("steamapps").join("libraryfolders.vdf")) {
        let tok = vdf_tokens(&t);
        for w in tok.windows(2) {
            if w[0].eq_ignore_ascii_case("path") {
                let p = PathBuf::from(&w[1]);
                if !libs.iter().any(|l| l.to_string_lossy().eq_ignore_ascii_case(&p.to_string_lossy())) {
                    libs.push(p);
                }
            }
        }
    }
    let mut games = Vec::new();
    for lib in libs {
        let apps = lib.join("steamapps");
        let Ok(rd) = std::fs::read_dir(&apps) else { continue };
        for e in rd.flatten() {
            let fname = e.file_name().to_string_lossy().to_lowercase();
            if !(fname.starts_with("appmanifest_") && fname.ends_with(".acf")) {
                continue;
            }
            let Ok(t) = std::fs::read_to_string(e.path()) else { continue };
            let tok = vdf_tokens(&t);
            let (Some(appid), Some(name)) = (vdf_value(&tok, "appid"), vdf_value(&tok, "name")) else { continue };
            let low = name.to_lowercase();
            if appid == "228980"
                || low.contains("proton")
                || low.contains("steam linux runtime")
                || low.contains("steamworks common")
                || low.contains("redistributable")
                || low.contains("dedicated server")
            {
                continue;
            }
            let mut exes = Vec::new();
            if let Some(dir) = vdf_value(&tok, "installdir") {
                let mut budget = 4000;
                find_exes(&apps.join("common").join(dir), 4, &mut exes, &mut budget);
            }
            if !games.iter().any(|g: &SteamGame| g.appid == appid) {
                games.push(SteamGame { appid, name, exes });
            }
        }
    }
    games.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(games)
}

// ---------------------------------------------------------------- Screenshots & Clips

#[derive(Serialize, Clone)]
pub struct MediaFile {
    pub path: String,
    pub name: String,
    pub modified: u64,
    pub video: bool,
    pub size: u64,
}

const IMG_EXT: [&str; 6] = ["png", "jpg", "jpeg", "webp", "gif", "bmp"];
const VID_EXT: [&str; 3] = ["mp4", "webm", "mov"];

fn collect_media(dir: &Path, depth: u32, out: &mut Vec<MediaFile>, budget: &mut u32) {
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        if *budget == 0 {
            return;
        }
        *budget -= 1;
        let p = e.path();
        let Ok(md) = e.metadata() else { continue };
        if md.is_dir() {
            let n = e.file_name().to_string_lossy().to_lowercase();
            if depth > 0 && n != "thumbnails" && !n.starts_with('.') {
                collect_media(&p, depth - 1, out, budget);
            }
            continue;
        }
        let ext = p.extension().and_then(|x| x.to_str()).unwrap_or("").to_lowercase();
        let video = VID_EXT.contains(&ext.as_str());
        if !video && !IMG_EXT.contains(&ext.as_str()) {
            continue;
        }
        let modified = md
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        out.push(MediaFile {
            path: p.to_string_lossy().to_string(),
            name: e.file_name().to_string_lossy().to_string(),
            modified,
            video,
            size: md.len(),
        });
    }
}

/// Typische Screenshot-Ordner: Bilder\Screenshots, Videos\Captures (Xbox Game Bar),
/// Videos (NVIDIA-Aufnahmen) und Steam-Screenshots.
pub fn media_dirs(pictures: Option<PathBuf>, videos: Option<PathBuf>, steam_custom: Option<String>, extra: &[String]) -> Vec<(PathBuf, u32)> {
    let mut dirs: Vec<(PathBuf, u32)> = Vec::new();
    if let Some(p) = pictures {
        dirs.push((p.join("Screenshots"), 1));
    }
    if let Some(v) = videos {
        dirs.push((v.join("Captures"), 1));
        dirs.push((v, 2));
    }
    if let Some(root) = steam_root(steam_custom) {
        if let Ok(users) = std::fs::read_dir(root.join("userdata")) {
            for u in users.flatten() {
                if let Ok(apps) = std::fs::read_dir(u.path().join("760").join("remote")) {
                    for a in apps.flatten() {
                        dirs.push((a.path().join("screenshots"), 0));
                    }
                }
            }
        }
    }
    for e in extra {
        if !e.trim().is_empty() {
            dirs.push((PathBuf::from(e.trim()), 2));
        }
    }
    dirs.retain(|(d, _)| d.is_dir());
    dirs
}

pub fn list_media(dirs: &[(PathBuf, u32)], limit: usize) -> Vec<MediaFile> {
    let mut out = Vec::new();
    let mut budget = 20000;
    for (d, depth) in dirs {
        collect_media(d, *depth, &mut out, &mut budget);
    }
    out.sort_by(|a, b| b.modified.cmp(&a.modified));
    out.dedup_by(|a, b| a.path.eq_ignore_ascii_case(&b.path));
    out.truncate(limit);
    out
}

// ---------------------------------------------------------------- Startmenue & Dateien

#[derive(Serialize, Clone)]
pub struct Entry {
    pub name: String,
    pub path: String,
    pub dir: bool,
}

fn walk_links(dir: &Path, depth: u32, out: &mut Vec<Entry>) {
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let p = e.path();
        if p.is_dir() {
            if depth > 0 {
                walk_links(&p, depth - 1, out);
            }
            continue;
        }
        let ext = p.extension().and_then(|x| x.to_str()).unwrap_or("").to_lowercase();
        if !["lnk", "url", "appref-ms"].contains(&ext.as_str()) {
            continue;
        }
        let name = p.file_stem().and_then(|s| s.to_str()).unwrap_or("").to_string();
        let low = name.to_lowercase();
        if low.contains("uninstall") || low.contains("deinstall") || low.contains("readme") || low.contains("help") {
            continue;
        }
        if !out.iter().any(|x| x.name.eq_ignore_ascii_case(&name)) {
            out.push(Entry { name, path: p.to_string_lossy().to_string(), dir: false });
        }
    }
}

pub fn start_apps() -> Vec<Entry> {
    let mut out = Vec::new();
    for var in ["APPDATA", "ProgramData"] {
        if let Ok(base) = std::env::var(var) {
            let d = PathBuf::from(base).join("Microsoft\\Windows\\Start Menu\\Programs");
            walk_links(&d, 4, &mut out);
        }
    }
    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    out
}

struct FileIndex {
    built: Instant,
    items: Vec<(String, Entry)>,
}
static INDEX: Mutex<Option<FileIndex>> = Mutex::new(None);

/// Sammelt Dateien und Ordner bis `depth` Ebenen tief, hoechstens bis `out` `cap` Eintraege hat.
fn index_dir(dir: &Path, depth: u32, out: &mut Vec<(String, Entry)>, cap: usize) {
    if out.len() >= cap {
        return;
    }
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        if out.len() >= cap {
            return;
        }
        let name = e.file_name().to_string_lossy().to_string();
        if name.starts_with('.') || name.starts_with('$') || name == "node_modules" || name.eq_ignore_ascii_case("desktop.ini") {
            continue;
        }
        let Ok(ft) = e.file_type() else { continue };
        let is_dir = ft.is_dir();
        let p = e.path();
        out.push((name.to_lowercase(), Entry { name, path: p.to_string_lossy().to_string(), dir: is_dir }));
        if is_dir && depth > 0 {
            index_dir(&p, depth - 1, out, cap);
        }
    }
}

/// Eintraege pro Ordner (Desktop, Dokumente, Downloads …): ein voller Ordner verdraengt die anderen nicht
const ROOT_CAP: usize = 15000;

pub fn search_files(query: &str, roots: Vec<PathBuf>) -> Vec<Entry> {
    let words: Vec<String> = query.to_lowercase().split_whitespace().map(String::from).collect();
    if words.is_empty() {
        return Vec::new();
    }
    let mut guard = INDEX.lock().unwrap();
    let stale = guard.as_ref().map(|i| i.built.elapsed().as_secs() > 60).unwrap_or(true);
    if stale {
        let mut items = Vec::new();
        for r in &roots {
            let cap = items.len() + ROOT_CAP;
            index_dir(r, 5, &mut items, cap);
        }
        *guard = Some(FileIndex { built: Instant::now(), items });
    }
    // Die oberste Ebene jedes Mal frisch lesen: eben gespeicherte Downloads oder Desktop-Dateien gleich finden
    let mut fresh = Vec::new();
    if !stale {
        for r in &roots {
            let cap = fresh.len() + ROOT_CAP;
            index_dir(r, 0, &mut fresh, cap);
        }
    }
    let idx = guard.as_ref().unwrap();
    let mut seen = std::collections::HashSet::new();
    let mut hits: Vec<&(String, Entry)> = fresh
        .iter()
        .chain(idx.items.iter())
        .filter(|(low, _)| words.iter().all(|w| low.contains(w.as_str())))
        .filter(|(_, e)| seen.insert(e.path.clone()))
        .collect();
    hits.sort_by_key(|(low, _)| (!low.starts_with(words[0].as_str()), low.len()));
    // Inzwischen geloeschte oder umbenannte Dateien nicht mehr anbieten
    hits.into_iter().filter(|(_, e)| Path::new(&e.path).exists()).take(8).map(|(_, e)| e.clone()).collect()
}

// ---------------------------------------------------------------- Aktive Zeit am PC

/// Sekunden seit der letzten Maus- oder Tastatureingabe.
#[cfg(windows)]
pub fn idle_seconds() -> u64 {
    use windows::Win32::System::SystemInformation::GetTickCount;
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    unsafe {
        let mut li = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
        if !GetLastInputInfo(&mut li).as_bool() {
            return 0;
        }
        (GetTickCount().wrapping_sub(li.dwTime) / 1000) as u64
    }
}
#[cfg(not(windows))]
pub fn idle_seconds() -> u64 {
    0
}

// ---------------------------------------------------------------- Fokus / Nicht stoeren

/// Schaltet den Windows-Fokus (Nicht stoeren) ein oder aus. Dann zeigt Windows keine
/// Benachrichtigungen an, auch nicht von Discord. Ab Windows 11 (22H2).
#[cfg(windows)]
pub fn focus(on: bool, minutes: u32) -> Result<bool, String> {
    use windows::Foundation::DateTime;
    use windows::UI::Shell::FocusSessionManager;
    if !FocusSessionManager::IsSupported().unwrap_or(false) {
        return Err("NOT_SUPPORTED".into());
    }
    let m = FocusSessionManager::GetDefault().map_err(|e| e.message())?;
    if on {
        let now = std::time::SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default();
        let end = (now.as_secs() as i64 + minutes.max(1) as i64 * 60) * 10_000_000 + 116_444_736_000_000_000;
        m.TryStartFocusSession2(DateTime { UniversalTime: end }).map_err(|e| e.message())?;
    } else {
        m.DeactivateFocus().map_err(|e| e.message())?;
    }
    Ok(m.IsFocusActive().unwrap_or(on))
}
#[cfg(not(windows))]
pub fn focus(_on: bool, _minutes: u32) -> Result<bool, String> {
    Err("NOT_SUPPORTED".into())
}

/// Schaltet die Toene bestimmter Programme (z. B. Discord) im Windows-Lautstaerkemixer
/// stumm. Es wird nur der Mixer geaendert, das Programm selbst wird nicht angefasst.
#[cfg(windows)]
pub fn mute_apps(names: &[String], mute: bool) -> u32 {
    use windows::core::Interface;
    use windows::Win32::Media::Audio::{
        eRender, IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator, ISimpleAudioVolume,
        MMDeviceEnumerator, DEVICE_STATE_ACTIVE,
    };
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED};
    let wanted: Vec<String> = names.iter().map(|n| n.to_lowercase()).collect();
    let pids: Vec<u32> = crate::sys::process_list()
        .into_iter()
        .filter(|(_, n)| wanted.contains(n))
        .map(|(p, _)| p)
        .collect();
    if pids.is_empty() {
        return 0;
    }
    let mut count = 0;
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let Ok(en) = CoCreateInstance::<_, IMMDeviceEnumerator>(&MMDeviceEnumerator, None, CLSCTX_ALL) else { return 0 };
        let Ok(col) = en.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE) else { return 0 };
        for i in 0..col.GetCount().unwrap_or(0) {
            let Ok(dev) = col.Item(i) else { continue };
            let Ok(mgr) = dev.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None) else { continue };
            let Ok(list) = mgr.GetSessionEnumerator() else { continue };
            for j in 0..list.GetCount().unwrap_or(0) {
                let Ok(ctl) = list.GetSession(j) else { continue };
                let Ok(ctl2) = ctl.cast::<IAudioSessionControl2>() else { continue };
                let Ok(pid) = ctl2.GetProcessId() else { continue };
                if !pids.contains(&pid) {
                    continue;
                }
                if let Ok(vol) = ctl.cast::<ISimpleAudioVolume>() {
                    if vol.SetMute(mute, std::ptr::null()).is_ok() {
                        count += 1;
                    }
                }
            }
        }
    }
    count
}
#[cfg(not(windows))]
pub fn mute_apps(_names: &[String], _mute: bool) -> u32 {
    0
}

// ---------------------------------------------------------------- Sprachsteuerung

#[cfg(windows)]
#[allow(clippy::type_complexity)]
static LISTEN_OP: Mutex<Option<Box<dyn Fn() + Send>>> = Mutex::new(None);
#[cfg(windows)]
static LISTEN_CANCEL: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Bricht ein laufendes listen() ab (Jarvis-Fenster geschlossen); listen() gibt dann leeren Text zurueck.
#[cfg(windows)]
pub fn listen_cancel() {
    LISTEN_CANCEL.store(true, std::sync::atomic::Ordering::SeqCst);
    if let Some(cancel) = LISTEN_OP.lock().unwrap_or_else(|e| e.into_inner()).take() {
        cancel();
    }
}
#[cfg(not(windows))]
pub fn listen_cancel() {}

/// Hoert einen Satz ueber das Mikrofon und gibt ihn als Text zurueck
/// (Windows-Spracherkennung, Sprache wie in Windows eingestellt).
#[cfg(windows)]
pub fn listen() -> Result<String, String> {
    use windows::Foundation::TimeSpan;
    use windows::Media::SpeechRecognition::{SpeechRecognitionResultStatus, SpeechRecognizer};
    use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
    let map = |e: windows::core::Error| {
        let code = e.code().0 as u32;
        if code == 0x8004_5509 {
            "PRIVACY".to_string()
        } else if code == 0x8007_0005 || code == 0x8004_5508 {
            "MIC".to_string()
        } else {
            format!("{} (0x{code:08X})", e.message())
        }
    };
    LISTEN_CANCEL.store(false, std::sync::atomic::Ordering::SeqCst);
    let rec = SpeechRecognizer::new().map_err(map)?;
    if let Ok(t) = rec.Timeouts() {
        let _ = t.SetInitialSilenceTimeout(TimeSpan { Duration: 6 * 10_000_000 });
        let _ = t.SetEndSilenceTimeout(TimeSpan { Duration: 8_000_000 });
    }
    let comp = rec.CompileConstraintsAsync().map_err(map)?.get().map_err(map)?;
    if comp.Status().map_err(map)? != SpeechRecognitionResultStatus::Success {
        return Err("LANG".into());
    }
    if LISTEN_CANCEL.swap(false, std::sync::atomic::Ordering::SeqCst) {
        return Ok(String::new());
    }
    let op = rec.RecognizeAsync().map_err(map)?;
    let c = op.clone();
    *LISTEN_OP.lock().unwrap_or_else(|e| e.into_inner()) = Some(Box::new(move || {
        let _ = c.Cancel();
    }));
    let res = op.get();
    LISTEN_OP.lock().unwrap_or_else(|e| e.into_inner()).take();
    if LISTEN_CANCEL.swap(false, std::sync::atomic::Ordering::SeqCst) {
        return Ok(String::new());
    }
    let res = res.map_err(map)?;
    let status = res.Status().map_err(map)?;
    if status == SpeechRecognitionResultStatus::UserCanceled || status == SpeechRecognitionResultStatus::TimeoutExceeded {
        return Ok(String::new());
    }
    if status == SpeechRecognitionResultStatus::MicrophoneUnavailable {
        return Err("MIC".into());
    }
    Ok(res.Text().map_err(map)?.to_string())
}
#[cfg(not(windows))]
pub fn listen() -> Result<String, String> {
    Err("NOT_SUPPORTED".into())
}
