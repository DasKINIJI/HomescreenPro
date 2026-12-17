// Funktionen fuer Version 1.3: Sound-Pad, Discord-Tastenkuerzel, Sicherungen.
//
// Wichtig (Vanguard): Nichts hier oeffnet fremde Prozesse oder laedt Treiber.
// Tastenkuerzel werden ueber die normale Windows-Funktion SendInput gesendet,
// genau wie bei einer echten Tastatur.
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

static SOUND_DIR: OnceLock<PathBuf> = OnceLock::new();

pub fn init(sounds: PathBuf) {
    let _ = std::fs::create_dir_all(&sounds);
    let _ = SOUND_DIR.set(sounds);
}

fn sound_dir() -> Result<&'static PathBuf, String> {
    SOUND_DIR.get().ok_or_else(|| "Sound-Ordner fehlt".to_string())
}

/// Nur einfache Dateinamen zulassen (kein "..", keine Ordner)
fn safe_name(name: &str) -> Result<String, String> {
    let ok = !name.is_empty()
        && name.len() < 80
        && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
        && !name.starts_with('.');
    if ok { Ok(name.to_string()) } else { Err("Ungültiger Dateiname".into()) }
}

// ---------------------------------------------------------------- Sound-Pad

/// Speichert eine Sound-Datei im Programmordner und gibt den Dateinamen zurueck.
pub fn sound_save(id: &str, ext: &str, data: &[u8]) -> Result<String, String> {
    let ext = ext.to_lowercase();
    if !["mp3", "wav", "ogg", "flac"].contains(&ext.as_str()) {
        return Err("Bitte eine MP3-, WAV-, OGG- oder FLAC-Datei nehmen.".into());
    }
    if data.len() > 15 * 1024 * 1024 {
        return Err("Die Datei ist zu groß (maximal 15 MB).".into());
    }
    let name = safe_name(&format!("{id}.{ext}"))?;
    std::fs::write(sound_dir()?.join(&name), data).map_err(|e| e.to_string())?;
    Ok(name)
}

pub fn sound_delete(file: &str) -> Result<(), String> {
    let p = sound_dir()?.join(safe_name(file)?);
    let _ = std::fs::remove_file(p);
    Ok(())
}

#[cfg(windows)]
mod audio {
    use rodio::cpal::traits::{DeviceTrait, HostTrait};
    use rodio::{Decoder, OutputStream, Sink};
    use std::sync::{Arc, Mutex};

    static SINKS: Mutex<Vec<Arc<Sink>>> = Mutex::new(Vec::new());

    pub fn devices() -> Vec<String> {
        let host = rodio::cpal::default_host();
        host.output_devices()
            .map(|it| it.filter_map(|d| d.name().ok()).collect())
            .unwrap_or_default()
    }

    /// Name des Windows-Standardgeraets (damit "" und derselbe Name nicht doppelt abspielen)
    pub fn default_name() -> Option<String> {
        rodio::cpal::default_host().default_output_device()?.name().ok()
    }

    fn device(name: &str) -> Option<rodio::cpal::Device> {
        let host = rodio::cpal::default_host();
        if name.is_empty() {
            return host.default_output_device();
        }
        host.output_devices().ok()?.find(|d| d.name().map(|n| n == name).unwrap_or(false))
    }

    pub fn play(path: std::path::PathBuf, dev: String, volume: f32) -> Result<(), String> {
        let d = device(&dev).ok_or_else(|| format!("Ausgabegerät „{dev}“ nicht gefunden"))?;
        // Datei vorab pruefen, damit Fehler sofort gemeldet werden
        let bytes = std::fs::read(&path).map_err(|_| "Sound-Datei fehlt (nicht in Sicherungen enthalten). Bitte den Sound im Sound-Pad neu hinzufügen.".to_string())?;
        Decoder::new(std::io::Cursor::new(bytes.clone())).map_err(|_| "Sound-Datei kann nicht gelesen werden".to_string())?;
        std::thread::spawn(move || {
            let Ok((_stream, handle)) = OutputStream::try_from_device(&d) else { return };
            let Ok(sink) = Sink::try_new(&handle) else { return };
            let Ok(src) = Decoder::new(std::io::Cursor::new(bytes)) else { return };
            sink.set_volume(volume.clamp(0.0, 2.0));
            sink.append(src);
            let sink = Arc::new(sink);
            SINKS.lock().unwrap().push(sink.clone());
            sink.sleep_until_end();
            SINKS.lock().unwrap().retain(|s| !Arc::ptr_eq(s, &sink));
        });
        Ok(())
    }

    pub fn stop() {
        for s in SINKS.lock().unwrap().iter() {
            s.stop();
        }
    }
}

#[cfg(not(windows))]
mod audio {
    pub fn devices() -> Vec<String> { Vec::new() }
    pub fn default_name() -> Option<String> { None }
    pub fn play(_p: std::path::PathBuf, _d: String, _v: f32) -> Result<(), String> { Err("Nur unter Windows".into()) }
    pub fn stop() {}
}

pub fn sound_devices() -> Vec<String> {
    audio::devices()
}

/// Spielt einen Sound auf einem oder mehreren Ausgabegeraeten ("" = Standardgeraet).
pub fn sound_play(file: &str, devices: &[String], volume: f32) -> Result<(), String> {
    let p = sound_dir()?.join(safe_name(file)?);
    let mut first_err = None;
    let mut ok = false;
    let mut seen = Vec::new();
    // "" (Standardgeraet) und der Name desselben Geraets sind dasselbe Ausgabegeraet: nur einmal abspielen
    let default = if devices.iter().any(|d| d.is_empty()) { audio::default_name() } else { None };
    for d in devices {
        let key = if d.is_empty() { default.clone().unwrap_or_default() } else { d.clone() };
        if seen.contains(&key) {
            continue;
        }
        seen.push(key);
        match audio::play(p.clone(), d.clone(), volume) {
            Ok(()) => ok = true,
            Err(e) => { first_err.get_or_insert(e); }
        }
    }
    if ok { Ok(()) } else { Err(first_err.unwrap_or_else(|| "Kein Ausgabegerät".into())) }
}

pub fn sound_stop() {
    audio::stop();
}

// ---------------------------------------------------------------- Tastenkuerzel (Discord)

/// Zerlegt "Strg+Umschalt+F9" in Teile. Ein "+" am Ende ist die Plus-Taste selbst.
fn combo_parts(combo: &str) -> Vec<String> {
    let c = combo.trim();
    let (body, plus) = if c.len() > 1 && c.ends_with("++") { (&c[..c.len() - 2], true) } else if c == "+" { ("", true) } else { (c, false) };
    let mut v: Vec<String> = body.split('+').map(|s| s.trim().to_lowercase()).filter(|s| !s.is_empty()).collect();
    if plus { v.push("+".into()); }
    v
}

#[cfg(windows)]
pub fn send_keys(combo: &str) -> Result<(), String> {
    use windows::Win32::UI::Input::KeyboardAndMouse::*;
    use windows::Win32::UI::WindowsAndMessaging::{GetClassNameW, GetForegroundWindow};
    // Die Tasten landen im Fenster, das gerade vorne ist. Damit die Oberflaeche damit nichts
    // fernsteuern kann: keine Win-Taste, Buchstaben/Ziffern nur mit Strg oder Alt (also kein
    // Tippen), und nichts, solange ein Dialog vorne ist (sonst koennte z. B. "J" im
    // Freigabe-Dialog auf "Ja" druecken).
    if crate::guard::dialog_open() {
        return Err("Gerade nicht möglich".into());
    }
    let mut mods: Vec<u16> = Vec::new();
    let mut key: Option<u16> = None;
    // Strg/Alt, die der Nutzer selbst angegeben hat (nicht die, die das Tastaturlayout fuer ein Sonderzeichen ergaenzt)
    let mut ctrl_alt = false;
    let mut typing = false;
    let add_mod = |m: u16, mods: &mut Vec<u16>| if !mods.contains(&m) { mods.push(m) };
    for part in combo_parts(combo) {
        let p = part.as_str();
        let num = p.strip_prefix("num").map(|r| r.trim().to_string());
        let vk: u16 = match p {
            "strg" | "ctrl" | "control" => { ctrl_alt = true; add_mod(VK_CONTROL.0, &mut mods); continue; }
            "umschalt" | "shift" => { add_mod(VK_SHIFT.0, &mut mods); continue; }
            "alt" => { ctrl_alt = true; add_mod(VK_MENU.0, &mut mods); continue; }
            "altgr" => { ctrl_alt = true; add_mod(VK_CONTROL.0, &mut mods); add_mod(VK_MENU.0, &mut mods); continue; }
            "win" => return Err("Die Win-Taste wird aus Sicherheitsgründen nicht gesendet".into()),
            s if s.len() == 1 && s.chars().next().unwrap().is_ascii_alphanumeric() => { typing = true; s.to_ascii_uppercase().as_bytes()[0] as u16 }
            s if s.starts_with('f') && s.len() > 1 && s[1..].parse::<u16>().map(|n| (1..=24).contains(&n)).unwrap_or(false) => VK_F1.0 + s[1..].parse::<u16>().unwrap() - 1,
            "pause" => VK_PAUSE.0,
            "einfg" | "insert" => VK_INSERT.0,
            "entf" | "delete" | "del" => VK_DELETE.0,
            "pos1" | "home" => VK_HOME.0,
            "ende" | "end" => VK_END.0,
            "bildauf" | "pageup" => VK_PRIOR.0,
            "bildab" | "pagedown" => VK_NEXT.0,
            // Leertaste und Enter bestaetigen sonst Standard-Schaltflaechen im Vordergrund (Browser-, UWP-Dialoge, Explorer)
            "leertaste" | "leer" | "space" => { typing = true; VK_SPACE.0 }
            "enter" | "eingabe" => { typing = true; VK_RETURN.0 }
            "tab" => VK_TAB.0,
            "esc" => VK_ESCAPE.0,
            "rollen" | "scrolllock" => VK_SCROLL.0,
            "druck" | "print" => VK_SNAPSHOT.0,
            "hoch" | "up" | "↑" => VK_UP.0,
            "runter" | "down" | "↓" => VK_DOWN.0,
            "links" | "left" | "←" => VK_LEFT.0,
            "rechts" | "right" | "→" => VK_RIGHT.0,
            // Ein einzelnes "/" oder "*" ist auf deutscher Tastatur fast immer der Ziffernblock.
            "/" => VK_DIVIDE.0,
            "*" => VK_MULTIPLY.0,
            _ if num.is_some() => {
                let n = num.unwrap();
                match n.as_str() {
                    "/" => VK_DIVIDE.0, "*" => VK_MULTIPLY.0, "-" => VK_SUBTRACT.0, "+" => VK_ADD.0,
                    "," | "." => VK_DECIMAL.0, "enter" => { typing = true; VK_RETURN.0 }
                    d if d.len() == 1 && d.as_bytes()[0].is_ascii_digit() => VK_NUMPAD0.0 + (d.as_bytes()[0] - b'0') as u16,
                    _ => return Err(format!("Unbekannte Taste: {part}")),
                }
            }
            s if s.chars().count() == 1 => {
                // Sonderzeichen (^, ß, ´, ü, ö, ä, +, #, <, -, . …) ueber das aktuelle Tastaturlayout.
                let ch = s.chars().next().unwrap();
                let mut buf = [0u16; 2];
                let r = if ch.len_utf16() == 1 { unsafe { VkKeyScanW(ch.encode_utf16(&mut buf)[0]) } } else { -1 };
                if r == -1 {
                    match ch { '^' => 0xDC, _ => return Err(format!("Unbekannte Taste: {part}")) }
                } else {
                    let st = ((r as u16) >> 8) & 0xFF;
                    if st & 1 != 0 { add_mod(VK_SHIFT.0, &mut mods); }
                    if st & 2 != 0 { add_mod(VK_CONTROL.0, &mut mods); }
                    if st & 4 != 0 { add_mod(VK_MENU.0, &mut mods); }
                    (r as u16) & 0xFF
                }
            }
            _ => return Err(format!("Unbekannte Taste: {part}")),
        };
        key = Some(vk);
    }
    let key = key.ok_or("Keine Taste angegeben")?;
    if typing && !ctrl_alt {
        return Err("Buchstaben, Ziffern, Leertaste und Enter nur zusammen mit Strg oder Alt".into());
    }
    let mut class = [0u16; 16];
    // SAFETY: GetForegroundWindow hat keine Vorbedingungen; der Puffer lebt bis zum Ende des Aufrufs.
    let n = unsafe { GetClassNameW(GetForegroundWindow(), &mut class) };
    if String::from_utf16_lossy(&class[..n.max(0) as usize]) == "#32770" {
        return Err("Gerade nicht möglich: ein Dialogfenster ist vorne".into());
    }
    let ev = |vk: u16, up: bool| INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: VIRTUAL_KEY(vk),
                wScan: 0,
                dwFlags: if up { KEYEVENTF_KEYUP } else { KEYBD_EVENT_FLAGS(0) },
                time: 0,
                dwExtraInfo: 0,
            },
        },
    };
    let mut seq: Vec<INPUT> = mods.iter().map(|m| ev(*m, false)).collect();
    seq.push(ev(key, false));
    seq.push(ev(key, true));
    seq.extend(mods.iter().rev().map(|m| ev(*m, true)));
    let n = unsafe { SendInput(&seq, std::mem::size_of::<INPUT>() as i32) };
    if n as usize == seq.len() { Ok(()) } else { Err("Tastendruck wurde von Windows blockiert".into()) }
}
#[cfg(not(windows))]
pub fn send_keys(_combo: &str) -> Result<(), String> {
    Err("Nur unter Windows".into())
}

// ---------------------------------------------------------------- Sicherungen

/// Standard-Ordner: OneDrive (falls vorhanden, dann landet die Sicherung automatisch
/// kostenlos in der Cloud), sonst Dokumente.
/// Standard-Ordner: Dokumente\Homescreen-Sicherung (bis 1.5.0 war es OneDrive, also die Cloud).
pub fn backup_default_dir() -> String {
    let home = std::env::var("USERPROFILE").unwrap_or_default();
    PathBuf::from(&home).join("Documents").join("Homescreen-Sicherung").to_string_lossy().to_string()
}

#[derive(Serialize)]
pub struct BackupFile {
    pub name: String,
    pub path: String,
    pub size: u64,
    pub modified: u64,
}

static BK_LOCK: Mutex<()> = Mutex::new(());

/// Schreibt eine Sicherung. auto=true: haelt nur die letzten `keep` automatischen Sicherungen.
pub fn backup_save(dir: &str, content: &str, auto: bool, keep: usize) -> Result<String, String> {
    let _g = BK_LOCK.lock().unwrap();
    let dir = if dir.trim().is_empty() { backup_default_dir() } else { dir.trim().to_string() };
    let d = PathBuf::from(&dir);
    std::fs::create_dir_all(&d).map_err(|e| format!("Ordner kann nicht angelegt werden: {e}"))?;
    let now = chrono_like_stamp();
    let prefix = if auto { "auto-sicherung-" } else { "sicherung-" };
    let p = d.join(format!("{prefix}{now}.json"));
    std::fs::write(&p, content).map_err(|e| e.to_string())?;
    if auto {
        let mut list: Vec<PathBuf> = std::fs::read_dir(&d)
            .map(|r| r.flatten().map(|e| e.path()).filter(|p| p.file_name().and_then(|n| n.to_str()).map(|n| n.starts_with("auto-sicherung-") && n.ends_with(".json")).unwrap_or(false)).collect())
            .unwrap_or_default();
        list.sort();
        while list.len() > keep.max(1) {
            let _ = std::fs::remove_file(list.remove(0));
        }
    }
    Ok(p.to_string_lossy().to_string())
}

pub fn backup_list(dir: &str) -> Vec<BackupFile> {
    let dir = if dir.trim().is_empty() { backup_default_dir() } else { dir.trim().to_string() };
    let mut out: Vec<BackupFile> = std::fs::read_dir(&dir)
        .map(|r| {
            r.flatten()
                .filter_map(|e| {
                    let name = e.file_name().to_string_lossy().to_string();
                    if !name.ends_with(".json") || !name.contains("sicherung-") {
                        return None;
                    }
                    let m = e.metadata().ok()?;
                    Some(BackupFile {
                        name,
                        path: e.path().to_string_lossy().to_string(),
                        size: m.len(),
                        modified: m.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_millis() as u64,
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    out.sort_by(|a, b| b.modified.cmp(&a.modified));
    out
}

pub fn backup_read(path: &str) -> Result<String, String> {
    let p = Path::new(path);
    let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("");
    if !name.ends_with(".json") || !name.contains("sicherung-") {
        return Err("Das ist keine Homescreen-Sicherung".into());
    }
    let m = std::fs::metadata(p).map_err(|e| e.to_string())?;
    if m.len() > 30 * 1024 * 1024 {
        return Err("Datei zu groß".into());
    }
    std::fs::read_to_string(p).map_err(|e| e.to_string())
}

/// Zeitstempel JJJJ-MM-TT_HH-MM-SS (lokale Zeit) ohne zusaetzliche Bibliothek
fn chrono_like_stamp() -> String {
    #[cfg(windows)]
    unsafe {
        let t = windows::Win32::System::SystemInformation::GetLocalTime();
        return format!("{:04}-{:02}-{:02}_{:02}-{:02}-{:02}", t.wYear, t.wMonth, t.wDay, t.wHour, t.wMinute, t.wSecond);
    }
    #[allow(unreachable_code)]
    {
        let s = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
        format!("{s}")
    }
}
