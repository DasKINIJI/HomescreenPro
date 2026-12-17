// Version 1.4: Laufwerke und Ordnergroessen, Grafiktreiber.
// Vanguard-sicher: liest nur Dateisystem und Registry, oeffnet keine Prozesse.
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

#[derive(Serialize)]
pub struct Drive {
    pub mount: String,
    pub name: String,
    pub total: u64,
    pub free: u64,
    pub removable: bool,
}

pub fn drives() -> Vec<Drive> {
    let Ok(disks) = sysinfo::Disks::new_with_refreshed_list() else { return Vec::new() };
    let mut out: Vec<Drive> = disks
        .iter()
        .filter(|d| d.total_space() > 0)
        .map(|d| Drive {
            mount: d.mount_point().to_string_lossy().to_string(),
            name: d.name().to_string_lossy().to_string(),
            total: d.total_space(),
            free: d.available_space(),
            removable: d.is_removable(),
        })
        .collect();
    out.sort_by(|a, b| a.mount.cmp(&b.mount));
    out.dedup_by(|a, b| a.mount == b.mount);
    out
}

#[derive(Serialize)]
pub struct FolderSize {
    pub name: String,
    pub path: String,
    pub size: u64,
    /// true = Zeitlimit erreicht, Groesse ist mindestens so gross
    pub partial: bool,
}

fn dir_size(p: &Path, deadline: Instant, partial: &mut bool) -> u64 {
    let mut total = 0u64;
    let mut stack = vec![p.to_path_buf()];
    while let Some(d) = stack.pop() {
        if Instant::now() > deadline {
            *partial = true;
            break;
        }
        let Ok(rd) = std::fs::read_dir(&d) else { continue };
        for e in rd.flatten() {
            let Ok(ft) = e.file_type() else { continue };
            if ft.is_symlink() {
                continue;
            }
            if ft.is_dir() {
                stack.push(e.path());
            } else if let Ok(m) = e.metadata() {
                total += m.len();
            }
        }
    }
    total
}

/// Groesse der wichtigsten Nutzer-Ordner (mit Zeitlimit, damit nichts haengt)
pub fn user_folders(seconds: u64) -> Vec<FolderSize> {
    let home = PathBuf::from(std::env::var("USERPROFILE").unwrap_or_default());
    let local = PathBuf::from(std::env::var("LOCALAPPDATA").unwrap_or_default());
    let list: Vec<(&str, PathBuf)> = vec![
        ("Downloads", home.join("Downloads")),
        ("Videos", home.join("Videos")),
        ("Bilder", home.join("Pictures")),
        ("Dokumente", home.join("Documents")),
        ("Desktop", home.join("Desktop")),
        ("Musik", home.join("Music")),
        ("Temp-Dateien", local.join("Temp")),
    ];
    let per = Duration::from_millis(seconds.clamp(2, 30) * 1000 / list.len() as u64);
    list.into_iter()
        .filter(|(_, p)| p.is_dir())
        .map(|(n, p)| {
            let mut partial = false;
            let size = dir_size(&p, Instant::now() + per, &mut partial);
            FolderSize { name: n.to_string(), path: p.to_string_lossy().to_string(), size, partial }
        })
        .collect()
}

#[derive(Serialize, Default)]
pub struct GpuDriver {
    pub name: String,
    pub vendor: String,
    pub version: String,
    /// Version, wie der Hersteller sie nennt (NVIDIA z. B. 566.36)
    pub display: String,
    /// Datum JJJJ-MM-TT
    pub date: String,
}

#[cfg(windows)]
fn reg_str(sub: &str, value: &str) -> Option<String> {
    use windows::core::HSTRING;
    use windows::Win32::Foundation::ERROR_SUCCESS;
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ};
    let mut buf = [0u16; 512];
    let mut size = (buf.len() * 2) as u32;
    let r = unsafe {
        RegGetValueW(HKEY_LOCAL_MACHINE, &HSTRING::from(sub), &HSTRING::from(value), RRF_RT_REG_SZ, None, Some(buf.as_mut_ptr() as _), Some(&mut size))
    };
    if r != ERROR_SUCCESS {
        return None;
    }
    let len = buf.iter().position(|&c| c == 0).unwrap_or(0);
    Some(String::from_utf16_lossy(&buf[..len]))
}
#[cfg(not(windows))]
fn reg_str(_sub: &str, _value: &str) -> Option<String> {
    None
}

/// "32.0.15.6636" -> "566.36" (NVIDIA-Schreibweise)
fn nvidia_version(v: &str) -> String {
    let parts: Vec<&str> = v.split('.').collect();
    if parts.len() < 4 {
        return v.to_string();
    }
    let digits: String = format!("{}{}", parts[2], format!("{:0>4}", parts[3]));
    let d = &digits[digits.len().saturating_sub(5)..];
    if d.len() == 5 { format!("{}.{}", &d[..3], &d[3..]) } else { v.to_string() }
}

pub fn gpu_drivers() -> Vec<GpuDriver> {
    let mut out = Vec::new();
    for i in 0..16 {
        let sub = format!("SYSTEM\\CurrentControlSet\\Control\\Class\\{{4d36e968-e325-11ce-bfc1-08002be10318}}\\{i:04}");
        let Some(name) = reg_str(&sub, "DriverDesc") else { continue };
        if name.to_lowercase().contains("microsoft") || name.to_lowercase().contains("remote") || name.to_lowercase().contains("virtual") {
            continue;
        }
        let version = reg_str(&sub, "DriverVersion").unwrap_or_default();
        let vendor = reg_str(&sub, "ProviderName").unwrap_or_default();
        let raw_date = reg_str(&sub, "DriverDate").unwrap_or_default(); // M-D-YYYY
        let date = {
            let p: Vec<&str> = raw_date.split('-').collect();
            if p.len() == 3 { format!("{}-{:0>2}-{:0>2}", p[2], p[0], p[1]) } else { String::new() }
        };
        let lname = name.to_lowercase();
        let display = if lname.contains("nvidia") { nvidia_version(&version) } else { version.clone() };
        out.push(GpuDriver { name, vendor, version, display, date });
    }
    out
}

#[cfg(test)]
mod tests {
    #[test]
    fn nv() {
        assert_eq!(super::nvidia_version("32.0.15.6636"), "566.36");
        assert_eq!(super::nvidia_version("31.0.15.5222"), "552.22");
    }
}

// ---------------------------------------------------------------- Spiel-Logos
// Holt das Symbol einer installierten .exe/.lnk ueber die Windows-Shell (nur Datei lesen,
// kein Prozess wird geoeffnet) und gibt es als PNG-Daten-URL zurueck. Ergebnis wird
// im Benutzerordner zwischengespeichert.
use std::sync::OnceLock;

static ICON_DIR: OnceLock<PathBuf> = OnceLock::new();
pub fn init_icons(dir: PathBuf) { let _ = std::fs::create_dir_all(&dir); let _ = ICON_DIR.set(dir); }

fn env_path(var: &str, rest: &str) -> Option<PathBuf> { std::env::var_os(var).map(|v| PathBuf::from(v).join(rest)) }

/// Moegliche Dateien, deren Symbol das Spiel zeigt (Riot-Launcher -> echtes Spiel usw.)
fn icon_candidates(target: &str, args: &str) -> Vec<PathBuf> {
    let mut out = Vec::new();
    let t = target.trim().trim_matches('"');
    let lower = format!("{} {}", t, args).to_lowercase();
    let p = PathBuf::from(t);
    // Riot Client startet LoL/Valorant: das Symbol des Spiels selbst nehmen
    if lower.contains("riotclientservices") {
        if let Some(root) = p.parent().and_then(|x| x.parent()) {
            if lower.contains("league_of_legends") {
                out.push(root.join("League of Legends").join("LeagueClient.exe"));
                out.push(root.join("League of Legends").join("Game").join("League of Legends.exe"));
            }
            if lower.contains("valorant") {
                out.push(root.join("VALORANT").join("live").join("VALORANT.exe"));
                out.push(root.join("VALORANT").join("live").join("ShooterGame").join("Binaries").join("Win64").join("VALORANT-Win64-Shipping.exe"));
            }
        }
    }
    if lower.starts_with("discord:") || lower.contains("discord.exe") {
        if let Some(x) = env_path("LOCALAPPDATA", "Discord\\Update.exe") { out.push(x); }
    }
    if lower.starts_with("spotify:") || lower.contains("spotify.exe") {
        if let Some(x) = env_path("APPDATA", "Spotify\\Spotify.exe") { out.push(x); }
    }
    if lower.starts_with("steam:") || lower.contains("steam.exe") {
        out.push(PathBuf::from("C:\\Program Files (x86)\\Steam\\steam.exe"));
    }
    if lower.starts_with("com.epicgames.launcher:") {
        out.push(PathBuf::from("C:\\Program Files (x86)\\Epic Games\\Launcher\\Portal\\Binaries\\Win64\\EpicGamesLauncher.exe"));
    }
    if p.is_absolute() { out.push(p); }
    out
}

pub fn game_icon(target: &str, args: &str) -> Option<String> {
    use base64::Engine;
    use sha2::Digest;
    let key = hex(&sha2::Sha256::digest(format!("v1|{}|{}", target, args).as_bytes())[..10]);
    let cache = ICON_DIR.get().map(|d| d.join(format!("{}.png", key)));
    if let Some(c) = &cache {
        if let Ok(b) = std::fs::read(c) {
            return if b.is_empty() { None } else { Some(format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(b))) };
        }
    }
    let mut png = None;
    for c in icon_candidates(target, args) {
        if c.exists() {
            if let Some(b) = extract_png(&c) { png = Some(b); break; }
        }
    }
    // Auch "nicht gefunden" merken (leere Datei), damit nicht staendig gesucht wird
    if let Some(c) = &cache { let _ = std::fs::write(c, png.as_deref().unwrap_or(&[])); }
    png.map(|b| format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(b)))
}

pub fn clear_icon_cache() {
    if let Some(d) = ICON_DIR.get() { let _ = std::fs::remove_dir_all(d); let _ = std::fs::create_dir_all(d); }
}

fn hex(b: &[u8]) -> String { b.iter().map(|x| format!("{:02x}", x)).collect() }

#[cfg(windows)]
fn extract_png(path: &std::path::Path) -> Option<Vec<u8>> { shell_png(path, 256, true) }

#[cfg(windows)]
fn shell_png(path: &std::path::Path, size: i32, icon: bool) -> Option<Vec<u8>> {
    use windows::core::HSTRING;
    use windows::Win32::Foundation::SIZE;
    use windows::Win32::Graphics::Gdi::{DeleteObject, GetDC, GetDIBits, GetObjectW, ReleaseDC, BITMAP, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HGDIOBJ};
    use windows::Win32::System::Com::{CoInitializeEx, COINIT_APARTMENTTHREADED};
    use windows::Win32::UI::Shell::{IShellItemImageFactory, SHCreateItemFromParsingName, SIIGBF_BIGGERSIZEOK, SIIGBF_ICONONLY, SIIGBF_THUMBNAILONLY};
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let f: IShellItemImageFactory = SHCreateItemFromParsingName(&HSTRING::from(path.as_os_str()), None).ok()?;
        let hbmp = f.GetImage(SIZE { cx: size, cy: size }, if icon { SIIGBF_ICONONLY } else { SIIGBF_THUMBNAILONLY } | SIIGBF_BIGGERSIZEOK).ok()?;
        let mut bm = BITMAP::default();
        GetObjectW(HGDIOBJ(hbmp.0), std::mem::size_of::<BITMAP>() as i32, Some(&mut bm as *mut _ as *mut _));
        let (w, h) = (bm.bmWidth, bm.bmHeight);
        if w <= 0 || h <= 0 || w > 2048 || h > 2048 { let _ = DeleteObject(HGDIOBJ(hbmp.0)); return None; }
        let mut info = BITMAPINFO::default();
        info.bmiHeader = BITMAPINFOHEADER { biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32, biWidth: w, biHeight: -h, biPlanes: 1, biBitCount: 32, biCompression: BI_RGB.0, ..Default::default() };
        let mut buf = vec![0u8; (w * h * 4) as usize];
        let dc = GetDC(None);
        let rows = GetDIBits(dc, hbmp, 0, h as u32, Some(buf.as_mut_ptr() as *mut _), &mut info, DIB_RGB_COLORS);
        ReleaseDC(None, dc);
        let _ = DeleteObject(HGDIOBJ(hbmp.0));
        if rows == 0 { return None; }
        // BGRA -> RGBA; ganz ohne Alpha (altes Symbol) -> deckend
        let has_alpha = buf.chunks(4).any(|p| p[3] != 0);
        for p in buf.chunks_mut(4) { p.swap(0, 2); if !has_alpha { p[3] = 255; } }
        if buf.chunks(4).all(|p| p[3] == 0) { return None; }
        let mut out = Vec::new();
        {
            let mut enc = png::Encoder::new(&mut out, w as u32, h as u32);
            enc.set_color(png::ColorType::Rgba);
            enc.set_depth(png::BitDepth::Eight);
            let mut wr = enc.write_header().ok()?;
            wr.write_image_data(&buf).ok()?;
        }
        Some(out)
    }
}
#[cfg(not(windows))]
fn extract_png(_path: &std::path::Path) -> Option<Vec<u8>> { None }
#[cfg(not(windows))]
fn shell_png(_path: &std::path::Path, _size: i32, _icon: bool) -> Option<Vec<u8>> { None }

// ---------------------------------------------------------------- Kleine Vorschaubilder fuer Screenshots
// Statt 4K-Bilder voll zu laden (ein 4K-Bild braucht entpackt ~33 MB Arbeitsspeicher), holt die
// Galerie ein kleines Vorschaubild ueber Windows (dasselbe wie im Explorer) und speichert es zwischen.
static THUMB_DIR: OnceLock<PathBuf> = OnceLock::new();
pub fn init_thumbs(dir: PathBuf) { let _ = std::fs::create_dir_all(&dir); let _ = THUMB_DIR.set(dir); }
pub fn media_thumb(path: &std::path::Path) -> Option<String> {
    use base64::Engine;
    use sha2::Digest;
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    if !["png", "jpg", "jpeg", "webp", "bmp", "gif", "mp4", "webm", "mov", "mkv"].contains(&ext.as_str()) { return None; }
    let meta = std::fs::metadata(path).ok()?;
    let mt = meta.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_secs()).unwrap_or(0);
    let key = hex(&sha2::Sha256::digest(format!("t1|{}|{}|{}", path.display(), mt, meta.len()).as_bytes())[..12]);
    let cache = THUMB_DIR.get().map(|d| d.join(format!("{}.png", key)));
    let b = match cache.as_ref().and_then(|c| std::fs::read(c).ok()) {
        Some(b) => b,
        None => {
            let b = shell_png(path, 360, false).unwrap_or_default();
            if let Some(c) = &cache { let _ = std::fs::write(c, &b); }
            b
        }
    };
    if b.is_empty() { None } else { Some(format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(b))) }
}
/// Alte Vorschaubilder loeschen, damit der Ordner nicht waechst (aelter als 60 Tage)
pub fn prune_thumbs() {
    if let Some(d) = THUMB_DIR.get() {
        if let Ok(rd) = std::fs::read_dir(d) {
            for e in rd.flatten() {
                let old = e.metadata().ok().and_then(|m| m.modified().ok()).and_then(|t| t.elapsed().ok()).map(|x| x.as_secs() > 60 * 86400).unwrap_or(false);
                if old { let _ = std::fs::remove_file(e.path()); }
            }
        }
    }
}
