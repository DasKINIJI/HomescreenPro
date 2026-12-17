// Sicherheits-Pruefungen fuer Befehle, die die Oberflaeche aufrufen kann.
// Die Oberflaeche ist durch die CSP geschuetzt. Diese Pruefungen sind eine zweite Schutzschicht:
// Selbst wenn dort einmal fremder Code liefe, koennte er hierueber keinen Schaden anrichten.

use std::collections::HashSet;
use std::net::{IpAddr, ToSocketAddrs};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// Seiten, die `http_request` (Spotify, KI-Gehirn, Freunde-Feed) erreichen darf.
const REQUEST_HOSTS: [&str; 6] = [
    "api.spotify.com",
    "accounts.spotify.com",
    "api.groq.com",
    "generativelanguage.googleapis.com",
    "api.anthropic.com",
    "ntfy.sh",
];

fn host_of(url: &str) -> Result<(String, u16), String> {
    let uri: ureq::http::Uri = url.parse().map_err(|_| "Ungueltige Adresse".to_string())?;
    let https = match uri.scheme_str() {
        Some("https") => true,
        Some("http") => false,
        _ => return Err("Nur http(s)-Adressen sind erlaubt".into()),
    };
    let host = uri.host().ok_or("Adresse ohne Server")?;
    let host = host.trim_start_matches('[').trim_end_matches(']').to_ascii_lowercase();
    let port = uri.port_u16().unwrap_or(if https { 443 } else { 80 });
    Ok((host, port))
}

fn is_local(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            let o = v4.octets();
            v4.is_loopback()
                || v4.is_private()
                || v4.is_link_local()
                || v4.is_unspecified()
                || v4.is_broadcast()
                || o[0] == 0
                || (o[0] == 100 && (o[1] & 0xc0) == 64) // 100.64.0.0/10
        }
        IpAddr::V6(v6) => {
            if let Some(v4) = v6.to_ipv4_mapped() {
                return is_local(IpAddr::V4(v4));
            }
            let s = v6.segments();
            v6.is_loopback()
                || v6.is_unspecified()
                || (s[0] & 0xfe00) == 0xfc00 // fc00::/7
                || (s[0] & 0xffc0) == 0xfe80 // fe80::/10
        }
    }
}

/// Erlaubt nur Adressen im Internet, nicht den eigenen PC oder Geraete im Heimnetz (Router usw.).
pub fn public_url(url: &str) -> Result<(), String> {
    let (host, port) = host_of(url)?;
    if host == "localhost" || host.ends_with(".localhost") || host.ends_with(".local") {
        return Err("Adressen im eigenen Netzwerk sind nicht erlaubt".into());
    }
    let addrs: Vec<_> = (host.as_str(), port)
        .to_socket_addrs()
        .map_err(|_| "Server nicht gefunden".to_string())?
        .collect();
    if addrs.is_empty() || addrs.iter().any(|a| is_local(a.ip())) {
        return Err("Adressen im eigenen Netzwerk sind nicht erlaubt".into());
    }
    Ok(())
}

/// Nur https und nur die festen Dienste aus REQUEST_HOSTS.
pub fn request_url(url: &str) -> Result<(), String> {
    if !url.starts_with("https://") {
        return Err("Nur https-Adressen sind erlaubt".into());
    }
    let (host, _) = host_of(url)?;
    if REQUEST_HOSTS.contains(&host.as_str()) {
        Ok(())
    } else {
        Err(format!("Dieser Dienst ist nicht freigegeben: {host}"))
    }
}

/// Pfad fuer die lokale Schnittstelle des Riot-/League-Clients: muss mit "/" beginnen,
/// damit die Anfrage garantiert bei 127.0.0.1 bleibt.
pub fn client_path(path: &str) -> Result<(), String> {
    if path.starts_with('/') && !path.starts_with("//") && !path.chars().any(|c| c.is_control() || c.is_whitespace() || c == '\\') {
        Ok(())
    } else {
        Err("Ungueltiger Pfad".into())
    }
}

/// Link-Arten, die Windows-Werkzeuge mit bekannten Sicherheitsproblemen starten
/// oder Dateien aus dem Netz oeffnen. Spiele-Links (steam:, spotify:, discord: ...) bleiben erlaubt.
const BLOCKED_SCHEMES: [&str; 22] = [
    "file", "javascript", "vbscript", "data", "jar", "hcp", "its", "mk", "ms-its", "res", "shell",
    "ms-msdt", "search-ms", "search", "ms-search", "ms-officecmd", "ms-word", "ms-excel",
    "ms-powerpoint", "ms-appinstaller", "ms-cxh", "ms-cxh-full",
];

pub fn launch_scheme(scheme: &str) -> Result<(), String> {
    if BLOCKED_SCHEMES.contains(&scheme.to_ascii_lowercase().as_str()) {
        Err(format!("Links vom Typ \"{scheme}:\" werden aus Sicherheitsgruenden nicht geoeffnet"))
    } else {
        Ok(())
    }
}

/// Lokaler, absoluter Pfad (kein Netzwerkpfad wie \\server\freigabe).
pub fn local_path(p: &str) -> Result<(), String> {
    let t = p.trim();
    if t.starts_with("\\\\") || t.starts_with("//") {
        return Err("Netzwerkpfade sind nicht erlaubt".into());
    }
    if !std::path::Path::new(t).is_absolute() {
        return Err("Bitte einen vollstaendigen Pfad angeben (z. B. C:\\...)".into());
    }
    Ok(())
}

/// Datei im Explorer markieren (reveal_file): nur Pfade wie C:\... ohne Anfuehrungszeichen.
/// explorer.exe trennt seine Befehlszeile an Kommas (",/root,<exe>" wuerde ein Programm starten),
/// darum kommt der Pfad dort in Anfuehrungszeichen.
pub fn reveal_path(p: &str) -> Result<(), String> {
    local_path(p)?;
    let b = p.as_bytes();
    let drive = b.len() > 3 && b[0].is_ascii_alphabetic() && b[1] == b':' && matches!(b[2], b'\\' | b'/');
    if !drive || p.contains('"') || p.chars().any(char::is_control) {
        return Err("Datei gibt es nicht".into());
    }
    Ok(())
}

/// Spotify-Anmeldung (oauth_wait): nur die Spotify-Anmeldeseite. Sonst koennte darueber
/// jede Link-Art (file:, ms-msdt: ...) am Startschutz vorbei geoeffnet werden.
pub fn spotify_auth_url(url: &str) -> Result<(), String> {
    if url.starts_with("https://accounts.spotify.com/authorize?") && !url.chars().any(|c| c.is_whitespace() || c.is_control() || c == '"') {
        Ok(())
    } else {
        Err("Ungültige Anmelde-Adresse".into())
    }
}

// ---------------------------------------------------------------- Startschutz fuer `launch`
// Die Oberflaeche darf nur wenige harmlose Links ohne Rueckfrage oeffnen. Alles andere
// (Programme, Verknuepfungen, fremde Link-Arten) startet erst, nachdem der Nutzer es einmal
// in einem echten Windows-Dialog erlaubt hat. Erlaubte Ziele stehen in einer Datei im
// App-Ordner; nur der Dialog schreibt hinein (es gibt keinen Befehl, der Freigaben anlegt).

#[derive(Debug, PartialEq, Eq)]
pub enum Decision {
    Allow,
    NeedsApproval,
    Reject(String),
}

pub const DENIED: &str = "Start nicht erlaubt";
const MAX_LEN: usize = 1024;
pub const ARGS_ON_LINK: &str = "Startoptionen gehen nur bei Programmen (.exe) und Verknüpfungen, nicht bei Links. Bei Steam-Spielen die Startoptionen in Steam unter Eigenschaften eintragen.";

/// Ein Ziel ist ein Link, wenn vor dem ersten ':' ein Schema mit mindestens 2 Zeichen
/// steht (also nicht C:\...).
pub fn is_url(target: &str) -> bool {
    target
        .split_once(':')
        .map(|(scheme, _)| {
            scheme.len() > 1
                && scheme.chars().next().is_some_and(|c| c.is_ascii_alphabetic())
                && scheme.chars().all(|c| c.is_ascii_alphanumeric() || "+-.".contains(c))
        })
        .unwrap_or(false)
}

/// Leerraum und umschliessende Anfuehrungszeichen weg.
pub fn normalize(target: &str, args: &str) -> (String, String) {
    (target.trim().trim_matches('"').to_string(), args.trim().to_string())
}

pub fn classify(target: &str, args: &str) -> Decision {
    let reject = |why: &str| Decision::Reject(why.into());
    if target.is_empty() {
        return reject("Kein Ziel angegeben");
    }
    if target.len() + args.len() > MAX_LEN {
        return reject("Ziel zu lang");
    }
    if target.contains('"') || target.chars().chain(args.chars()).any(char::is_control) {
        return reject("Ungueltiges Ziel");
    }
    // Zwei fuehrende Trenner in beliebiger Mischung (\\, //, \/, /\) sind fuer Windows ein Netzwerkpfad.
    let b = target.as_bytes();
    if b.len() > 1 && matches!(b[0], b'\\' | b'/') && matches!(b[1], b'\\' | b'/') {
        return reject("Programme aus Netzwerkordnern werden nicht gestartet");
    }
    if is_url(target) {
        if let Err(e) = launch_scheme(target.split_once(':').map_or("", |(s, _)| s)) {
            return Decision::Reject(e);
        }
        // Ein Link (steam://, https:// …) kann keine Startoptionen mitnehmen: lieber klar ablehnen,
        // als Parameter im Freigabe-Dialog zu zeigen, die dann nie ankommen.
        if !args.is_empty() {
            return reject(ARGS_ON_LINK);
        }
    }
    let t = target.to_ascii_lowercase();
    // Leerzeichen in Links sind nie noetig (die Oberflaeche kodiert sie) und koennten
    // bei manchen Browsern als zusaetzliche Parameter landen.
    if args.is_empty() && !t.chars().any(char::is_whitespace) {
        let steam_game = t
            .strip_prefix("steam://rungameid/")
            .is_some_and(|id| !id.is_empty() && id.bytes().all(|b| b.is_ascii_digit()));
        if t.starts_with("https://") || t.starts_with("http://") || steam_game || t.starts_with("discord://") || t.starts_with("spotify:") {
            return Decision::Allow;
        }
    }
    if args.is_empty() && is_local_media(&t) {
        return Decision::Allow;
    }
    Decision::NeedsApproval
}

/// Eigene Bilder und Videos (Screenshots, Clips) auf einem lokalen Laufwerk oeffnen sich im
/// Standard-Betrachter ohne Rueckfrage; sonst kaeme fuer jede neue Datei ein Dialog.
/// Keine Netzwerkpfade und keine Programme, Verknuepfungen oder Dokumente.
const MEDIA_EXT: &[&str] = &[".png", ".jpg", ".jpeg", ".gif", ".bmp", ".webp", ".mp4", ".mkv", ".webm", ".mov", ".avi"];
fn is_local_media(t: &str) -> bool {
    let b = t.as_bytes();
    b.len() > 3
        && b[0].is_ascii_alphabetic()
        && b[1] == b':'
        && (b[2] == b'\\' || b[2] == b'/')
        && !t[2..].contains(':')
        && !t[2..].starts_with("\\\\")
        && !t[2..].starts_with("//")
        && MEDIA_EXT.iter().any(|e| t.ends_with(e))
}

/// Schluessel fuer die Freigabe-Liste. Windows-Pfade ohne Gross/Kleinschreibung.
pub fn approval_key(target: &str, args: &str) -> (String, String) {
    let t = if is_url(target) { target.to_string() } else { target.to_lowercase() };
    (t, args.to_string())
}

pub type Approvals = HashSet<(String, String)>;

/// Fehlende oder kaputte Datei = nichts freigegeben.
pub fn load_approvals(file: &Path) -> Approvals {
    std::fs::read_to_string(file)
        .ok()
        .and_then(|s| serde_json::from_str::<Vec<(String, String)>>(&s).ok())
        .map(|v| v.into_iter().collect())
        .unwrap_or_default()
}

/// Atomar schreiben: erst in eine Temp-Datei, dann umbenennen.
pub fn save_approvals(file: &Path, approvals: &Approvals) -> std::io::Result<()> {
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let mut list: Vec<_> = approvals.iter().cloned().collect();
    list.sort();
    let json = serde_json::to_string_pretty(&list).map_err(std::io::Error::other)?;
    let tmp = file.with_extension("json.tmp");
    std::fs::write(&tmp, json)?;
    std::fs::rename(&tmp, file)
}

/// Steuer- und Richtungszeichen sichtbar machen, damit der Dialogtext nichts verstecken kann.
#[cfg_attr(not(windows), allow(dead_code))]
fn visible(s: &str) -> String {
    s.chars()
        .map(|c| {
            if c.is_control() || matches!(c, '\u{200E}' | '\u{200F}' | '\u{202A}'..='\u{202E}' | '\u{2066}'..='\u{2069}') {
                '\u{FFFD}'
            } else {
                c
            }
        })
        .collect()
}

/// Zustand rund um den Freigabe-Dialog. Eigener Typ, damit die Tests eine frische
/// Instanz ohne echten Dialog benutzen koennen.
pub struct Guard {
    open: AtomicBool,
    last_no: Mutex<Option<Instant>>,
    /// Ein "Ja" schneller als das zaehlt als "Nein" (versehentlicher Tastendruck,
    /// weil der Dialog den Fokus mitten im Tippen uebernimmt).
    min_answer: Duration,
    /// Nach einem "Nein" wird so lange jede neue Anfrage ohne Dialog abgelehnt.
    cooldown: Duration,
}

impl Guard {
    pub const fn new(min_answer: Duration, cooldown: Duration) -> Self {
        Guard { open: AtomicBool::new(false), last_no: Mutex::new(None), min_answer, cooldown }
    }

    /// Prueft die Freigabe-Liste und ruft sonst `ask` auf (hoechstens ein Dialog gleichzeitig).
    pub fn ensure_approved(&self, file: &Path, target: &str, args: &str, ask: impl FnOnce() -> bool) -> Result<(), String> {
        let key = approval_key(target, args);
        if load_approvals(file).contains(&key) {
            return Ok(());
        }
        let last_no = |g: &Self| g.last_no.lock().unwrap_or_else(|e| e.into_inner()).is_some_and(|t| t.elapsed() < g.cooldown);
        // Kein Dialog-Sturm: kurz nach einem "Nein" und solange ein Dialog offen ist,
        // wird alles Weitere sofort abgelehnt.
        if last_no(self) || self.open.compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst).is_err() {
            return Err(DENIED.into());
        }
        struct Reset<'a>(&'a AtomicBool);
        impl Drop for Reset<'_> {
            fn drop(&mut self) {
                self.0.store(false, Ordering::SeqCst);
            }
        }
        let _reset = Reset(&self.open);
        let start = Instant::now();
        let yes = ask() && start.elapsed() >= self.min_answer;
        if !yes {
            *self.last_no.lock().unwrap_or_else(|e| e.into_inner()) = Some(Instant::now());
            return Err(DENIED.into());
        }
        // Speichern ist Komfort: klappt es nicht, startet es jetzt trotzdem und fragt beim
        // naechsten Mal eben noch einmal.
        let mut all = load_approvals(file);
        all.insert(key);
        if let Err(e) = save_approvals(file, &all) {
            eprintln!("Freigabe konnte nicht gespeichert werden: {e}");
        }
        Ok(())
    }

    pub fn dialog_open(&self) -> bool {
        self.open.load(Ordering::SeqCst)
    }
}

pub static GUARD: Guard = Guard::new(Duration::from_millis(800), Duration::from_secs(30));

/// Fuer andere Befehle (z. B. Tastendruecke senden): ist gerade ein Freigabe-Dialog offen?
#[cfg_attr(not(windows), allow(dead_code))]
pub fn dialog_open() -> bool {
    GUARD.dialog_open()
}

/// Zeigt den Freigabe-Dialog. Blockiert bis zur Antwort, also nur aus einem
/// Hintergrund-Thread aufrufen. `owner` ist das HWND des Hauptfensters.
#[cfg(windows)]
pub fn ask(owner: isize, target: &str, args: &str) -> bool {
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        MessageBoxW, IDYES, MB_DEFBUTTON2, MB_ICONWARNING, MB_SETFOREGROUND, MB_TOPMOST, MB_YESNO,
    };
    let what = if args.is_empty() {
        visible(target)
    } else {
        format!("{}\nParameter: {}", visible(target), visible(args))
    };
    let text = format!(
        "Homescreen möchte zum ersten Mal Folgendes starten:\n\n{what}\n\nErlauben? Danach startet es ohne Rückfrage."
    );
    let wide = |s: &str| s.encode_utf16().chain(std::iter::once(0)).collect::<Vec<u16>>();
    let (text, title) = (wide(&text), wide("Homescreen – Start erlauben?"));
    // SAFETY: beide Puffer sind nullterminiert und leben bis zum Ende des Aufrufs;
    // owner ist das HWND des Hauptfensters oder 0 (kein Besitzer).
    let r = unsafe {
        MessageBoxW(
            Some(HWND(owner as _)),
            PCWSTR(text.as_ptr()),
            PCWSTR(title.as_ptr()),
            MB_YESNO | MB_ICONWARNING | MB_TOPMOST | MB_SETFOREGROUND | MB_DEFBUTTON2,
        )
    };
    r == IDYES
}

#[cfg(not(windows))]
pub fn ask(_owner: isize, _target: &str, _args: &str) -> bool {
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn urls() {
        assert!(request_url("https://api.groq.com/openai/v1/chat").is_ok());
        assert!(request_url("https://ntfy.sh/hsf_abc/json?poll=1").is_ok());
        assert!(request_url("http://api.groq.com/x").is_err());
        assert!(request_url("https://evil.com/x").is_err());
        assert!(request_url("https://api.groq.com@evil.com/x").is_err());
        assert!(public_url("http://127.0.0.1/").is_err());
        assert!(public_url("http://192.168.1.1/").is_err());
        assert!(public_url("http://[::1]:8080/").is_err());
        assert!(public_url("http://localhost:3000/").is_err());
        assert!(public_url("ftp://example.com/").is_err());
    }

    #[test]
    fn paths() {
        assert!(client_path("/lol-summoner/v1/current-summoner").is_ok());
        assert!(client_path("@evil.com/x").is_err());
        assert!(client_path("//evil.com/x").is_err());
        assert!(client_path("/x y").is_err());
        assert!(launch_scheme("steam").is_ok());
        assert!(launch_scheme("ms-settings").is_ok());
        assert!(launch_scheme("ms-msdt").is_err());
        assert!(launch_scheme("FILE").is_err());
        assert!(local_path("\\\\server\\share").is_err());
        assert!(local_path("relativ").is_err());
    }

    fn c(t: &str, a: &str) -> Decision {
        let (t, a) = normalize(t, a);
        classify(&t, &a)
    }

    #[test]
    fn launch_https_allowed() {
        assert_eq!(c("https://www.google.com/search?q=x", ""), Decision::Allow);
        assert_eq!(c("HTTP://example.com", ""), Decision::Allow);
    }

    #[test]
    fn launch_steam_rungameid() {
        assert_eq!(c("steam://rungameid/730", ""), Decision::Allow);
        assert_eq!(c("steam://rungameid/730", "-novid"), Decision::Reject(ARGS_ON_LINK.into()));
        assert_eq!(c("https://example.com", "-x"), Decision::Reject(ARGS_ON_LINK.into()));
        assert_eq!(c("C:\\Spiele\\x.lnk", "-x"), Decision::NeedsApproval);
        assert_eq!(c("steam://run/730//-console", ""), Decision::NeedsApproval);
        assert_eq!(c("steam://rungameid/730x", ""), Decision::NeedsApproval);
    }

    #[test]
    fn launch_discord_spotify() {
        assert_eq!(c("discord://", ""), Decision::Allow);
        assert_eq!(c("spotify:", ""), Decision::Allow);
        assert_eq!(c("spotify:search:a%20b", ""), Decision::Allow);
        assert_eq!(c("spotify:", "x"), Decision::Reject(ARGS_ON_LINK.into())); // Links nehmen keine Startoptionen mit
    }

    #[test]
    fn launch_programs_need_approval() {
        assert_eq!(c("cmd.exe", "/c calc"), Decision::NeedsApproval);
        assert_eq!(c(r"C:\Games\x.exe", ""), Decision::NeedsApproval);
        assert_eq!(c("rundll32.exe", "user32.dll,LockWorkStation"), Decision::NeedsApproval);
        assert_eq!(c("ms-settings:privacy-speech", ""), Decision::NeedsApproval);
        assert_eq!(c("https://x.com/a b", ""), Decision::NeedsApproval);
    }

    #[test]
    fn launch_blocked_schemes_and_network() {
        // Pruefungen aus guard.rs bleiben: gefaehrliche Link-Arten und Netzwerkpfade nie, auch nicht nach Rueckfrage
        assert!(matches!(c("file:///C:/x", ""), Decision::Reject(_)));
        assert!(matches!(c("ms-msdt:/id x", ""), Decision::Reject(_)));
        assert!(matches!(c("Search-MS:query=x", ""), Decision::Reject(_)));
        assert!(matches!(c(r"\\server\share\x.exe", ""), Decision::Reject(_)));
        assert!(matches!(c("//server/share/x.exe", ""), Decision::Reject(_)));
        assert!(matches!(c(r"\/server/share/x.exe", ""), Decision::Reject(_)));
        assert!(matches!(c(r"/\server\share\x.exe", ""), Decision::Reject(_)));
    }

    #[test]
    fn launch_local_media_allowed() {
        assert_eq!(c(r"C:\Users\x\Pictures\Screenshots\Bild 1.PNG", ""), Decision::Allow);
        assert_eq!(c(r"D:/Videos/Captures/clip.mp4", ""), Decision::Allow);
        assert_eq!(c(r"C:\x.png", "-a"), Decision::NeedsApproval);
        assert!(matches!(c(r"\\server\share\x.png", ""), Decision::Reject(_)));
        assert_eq!(c(r"C:\x.png:evil.exe", ""), Decision::NeedsApproval);
        assert_eq!(c(r"C:\x.png.exe", ""), Decision::NeedsApproval);
        assert_eq!(c(r"C:\Docs\Bericht.pdf", ""), Decision::NeedsApproval);
        assert_eq!(c("x.png", ""), Decision::NeedsApproval);
    }

    #[test]
    fn launch_rejected() {
        assert!(matches!(c("", ""), Decision::Reject(_)));
        assert!(matches!(c("  \"\" ", ""), Decision::Reject(_)));
        assert!(matches!(c("https://x\"y", ""), Decision::Reject(_)));
        assert!(matches!(c("https://x\ny", ""), Decision::Reject(_)));
        assert!(matches!(c(r"C:\x.exe", "a\u{7}b"), Decision::Reject(_)));
        assert!(matches!(c(&"a".repeat(2000), ""), Decision::Reject(_)));
    }

    #[test]
    fn approval_pairs() {
        let mut a = Approvals::new();
        a.insert(approval_key(r"C:\Games\x.exe", "-fullscreen"));
        // gleicher Pfad, andere Schreibweise: gleiche Freigabe
        assert!(a.contains(&approval_key(r"c:\GAMES\X.EXE", "-fullscreen")));
        // gleicher Pfad, andere Parameter: neue Freigabe noetig
        assert!(!a.contains(&approval_key(r"C:\Games\x.exe", "")));
        assert!(!a.contains(&approval_key(r"C:\Games\x.exe", "-windowed")));
    }

    #[test]
    fn approval_file_roundtrip() {
        let dir = std::env::temp_dir().join(format!("hs-launch-test-{}", std::process::id()));
        let file = dir.join("launch-approvals.json");
        let _ = std::fs::remove_dir_all(&dir);
        assert!(load_approvals(&file).is_empty());
        let mut a = Approvals::new();
        a.insert(approval_key(r"C:\Games\x.exe", ""));
        save_approvals(&file, &a).unwrap();
        assert_eq!(load_approvals(&file), a);
        std::fs::write(&file, "{kaputt").unwrap();
        assert!(load_approvals(&file).is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn guard_behaviour() {
        let dir = std::env::temp_dir().join(format!("hs-guard-test-{}", std::process::id()));
        let file = dir.join("launch-approvals.json");
        let _ = std::fs::remove_dir_all(&dir);
        let (t, a) = (r"C:\Games\x.exe", "-x");

        // Nein: Fehler, nichts gespeichert, danach Abkuehlzeit ohne Dialog
        let g = Guard::new(Duration::ZERO, Duration::from_secs(60));
        assert_eq!(g.ensure_approved(&file, t, a, || false), Err(DENIED.into()));
        assert!(!file.exists());
        assert!(!g.dialog_open());
        assert_eq!(g.ensure_approved(&file, "cmd.exe", "/c y", || panic!("kein Dialog erwartet")), Err(DENIED.into()));

        // Dialog schon offen: sofort abgelehnt, kein zweiter Dialog
        let g = Guard::new(Duration::ZERO, Duration::from_secs(60));
        g.open.store(true, Ordering::SeqCst);
        assert_eq!(g.ensure_approved(&file, t, a, || panic!("kein Dialog erwartet")), Err(DENIED.into()));
        g.open.store(false, Ordering::SeqCst);

        // Zu schnelles Ja zaehlt als Nein
        let g = Guard::new(Duration::from_secs(60), Duration::ZERO);
        assert_eq!(g.ensure_approved(&file, t, a, || true), Err(DENIED.into()));
        assert!(!file.exists());

        // Ja: erlaubt und gespeichert; danach ohne Dialog erlaubt
        let g = Guard::new(Duration::ZERO, Duration::ZERO);
        assert_eq!(g.ensure_approved(&file, t, a, || true), Ok(()));
        assert!(!g.dialog_open());
        assert!(load_approvals(&file).contains(&approval_key(t, a)));
        assert_eq!(g.ensure_approved(&file, r"c:\games\X.EXE", a, || panic!("kein Dialog erwartet")), Ok(()));

        // Speichern schlaegt fehl (Ordner statt Datei): Start trotzdem erlaubt
        let bad = dir.join("ordner");
        std::fs::create_dir_all(bad.join("x")).unwrap();
        assert_eq!(g.ensure_approved(&bad, t, a, || true), Ok(()));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn oauth_only_spotify() {
        assert!(spotify_auth_url("https://accounts.spotify.com/authorize?client_id=x&redirect_uri=http%3A%2F%2F127.0.0.1%3A__PORT__%2Fcallback").is_ok());
        assert!(spotify_auth_url("file:///C:/Windows/System32/calc.exe").is_err());
        assert!(spotify_auth_url("https://accounts.spotify.com.evil.com/authorize?x").is_err());
        assert!(spotify_auth_url("https://accounts.spotify.com/authorize? x").is_err());
    }

    #[test]
    fn reveal_paths() {
        assert!(reveal_path(r"C:\Users\x\a.png").is_ok());
        assert!(reveal_path("D:/x.txt").is_ok());
        assert!(reveal_path(r"\\server\share\x").is_err());
        assert!(reveal_path(r#"C:\a.txt",/root,C:\x.exe"#).is_err());
        assert!(reveal_path("C:x.txt").is_err());
        assert!(reveal_path("x.txt").is_err());
    }
}
