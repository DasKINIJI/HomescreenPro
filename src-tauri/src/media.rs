// Musik: liest den aktuell laufenden Song ueber die Windows-Mediensteuerung
// (dieselbe, die beim Druecken der Lautstaerketasten erscheint). Funktioniert mit
// der Spotify-App ohne Anmeldung oder Entwickler-Konto, aber auch mit anderen Playern.
use serde::Serialize;

#[derive(Serialize, Clone, Default)]
pub struct MediaInfo {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub app: String,
    pub playing: bool,
    pub position: f64,
    pub duration: f64,
    pub thumbnail: Option<String>,
}

/// Sekunden seit einem Windows-Zeitstempel (100-ns-Schritte seit 1601, UTC). 0 bei fehlendem oder
/// unplausiblem Wert (in der Zukunft oder aelter als 6 Stunden).
#[cfg_attr(not(windows), allow(dead_code))]
fn elapsed_since(universal: i64) -> f64 {
    if universal <= 0 {
        return 0.0;
    }
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs_f64())
        .unwrap_or(0.0)
        + 11_644_473_600.0;
    let d = now - universal as f64 / 1e7;
    if (0.0..6.0 * 3600.0).contains(&d) {
        d
    } else {
        0.0
    }
}

#[cfg(test)]
mod tests {
    use super::elapsed_since;
    #[test]
    fn elapsed_from_windows_time() {
        let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs_f64() + 11_644_473_600.0;
        let ten_ago = ((now - 10.0) * 1e7) as i64;
        let e = elapsed_since(ten_ago);
        assert!((9.5..11.0).contains(&e), "{e}");
        assert_eq!(elapsed_since(0), 0.0); // Player ohne Zeitstempel
        assert_eq!(elapsed_since(((now + 60.0) * 1e7) as i64), 0.0); // Zukunft
        assert_eq!(elapsed_since(((now - 86_400.0) * 1e7) as i64), 0.0); // uralt
    }
}

#[cfg(not(windows))]
pub fn info() -> Option<MediaInfo> {
    None
}

#[cfg(not(windows))]
pub fn control(_action: &str) -> bool {
    false
}

#[cfg(windows)]
pub use win::{control, info};

#[cfg(windows)]
mod win {
    use super::{elapsed_since, MediaInfo};
    use base64::Engine;
    use std::sync::Mutex;
    use windows::Media::Control::*;
    use windows::Storage::Streams::DataReader;

    static THUMB_CACHE: Mutex<Option<(String, Option<String>)>> = Mutex::new(None);

    fn session() -> Option<GlobalSystemMediaTransportControlsSession> {
        let mgr = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
            .ok()?
            .get()
            .ok()?;
        // Was gerade wirklich spielt, hat Vorrang (Spotify zuerst). Spielt nichts, die aktuelle Sitzung
        // von Windows (die zuletzt benutzte, z. B. das eben pausierte Video), erst danach ein Spotify im
        // Hintergrund. So verdeckt ein pausiertes Spotify weder ein laufendes noch ein gerade pausiertes Video.
        let playing = |s: &GlobalSystemMediaTransportControlsSession| {
            s.GetPlaybackInfo()
                .and_then(|p| p.PlaybackStatus())
                .map(|st| st == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
                .unwrap_or(false)
        };
        let current = mgr.GetCurrentSession().ok();
        let mut spotify = None;
        let mut other_playing = None;
        if let Ok(sessions) = mgr.GetSessions() {
            for s in sessions {
                let is_spotify = s.SourceAppUserModelId().map(|id| id.to_string().to_lowercase().contains("spotify")).unwrap_or(false);
                let is_playing = playing(&s);
                if is_spotify && is_playing {
                    return Some(s);
                }
                if is_playing && other_playing.is_none() {
                    other_playing = Some(s.clone());
                }
                if is_spotify && spotify.is_none() {
                    spotify = Some(s);
                }
            }
        }
        if current.as_ref().is_some_and(|c| playing(c)) {
            return current;
        }
        other_playing.or(current).or(spotify)
    }

    fn thumbnail(props: &GlobalSystemMediaTransportControlsSessionMediaProperties) -> Option<String> {
        let stream = props.Thumbnail().ok()?.OpenReadAsync().ok()?.get().ok()?;
        let size = stream.Size().ok()? as u32;
        if size == 0 || size > 8 * 1024 * 1024 {
            return None;
        }
        let ctype = stream.ContentType().map(|c| c.to_string()).unwrap_or_default();
        let reader = DataReader::CreateDataReader(&stream).ok()?;
        reader.LoadAsync(size).ok()?.get().ok()?;
        let mut buf = vec![0u8; size as usize];
        reader.ReadBytes(&mut buf).ok()?;
        let ctype = if ctype.is_empty() { "image/png".to_string() } else { ctype };
        Some(format!(
            "data:{};base64,{}",
            ctype,
            base64::engine::general_purpose::STANDARD.encode(&buf)
        ))
    }

    pub fn info() -> Option<MediaInfo> {
        let s = session()?;
        let props = s.TryGetMediaPropertiesAsync().ok()?.get().ok()?;
        let title = props.Title().map(|t| t.to_string()).unwrap_or_default();
        let artist = props.Artist().map(|t| t.to_string()).unwrap_or_default();
        let album = props.AlbumTitle().map(|t| t.to_string()).unwrap_or_default();
        let playing = s
            .GetPlaybackInfo()
            .and_then(|p| p.PlaybackStatus())
            .map(|st| st == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
            .unwrap_or(false);
        let (position, duration) = match s.GetTimelineProperties() {
            Ok(t) => {
                let mut pos = t.Position().map(|d| d.Duration as f64 / 1e7).unwrap_or(0.0);
                let end = t.EndTime().map(|d| d.Duration as f64 / 1e7).unwrap_or(0.0);
                // Position gilt nur "Stand LastUpdatedTime": Player melden sie selten (Spotify nur bei
                // Play/Pause/Springen). Beim Abspielen die seitdem vergangene Zeit dazurechnen.
                if playing {
                    if let Ok(last) = t.LastUpdatedTime() {
                        pos += elapsed_since(last.UniversalTime);
                    }
                    if end > 0.0 {
                        pos = pos.min(end);
                    }
                }
                (pos, end)
            }
            Err(_) => (0.0, 0.0),
        };
        let app = s.SourceAppUserModelId().map(|a| a.to_string()).unwrap_or_default();

        let key = format!("{title}|{artist}|{album}");
        let thumbnail = {
            let mut cache = THUMB_CACHE.lock().unwrap();
            match cache.as_ref() {
                Some((k, t)) if *k == key && t.is_some() => t.clone(),
                _ => {
                    let t = thumbnail(&props);
                    *cache = Some((key, t.clone()));
                    t
                }
            }
        };

        Some(MediaInfo {
            title,
            artist,
            album,
            app,
            playing,
            position,
            duration,
            thumbnail,
        })
    }

    pub fn control(action: &str) -> bool {
        let Some(s) = session() else { return false };
        let op = match action {
            "toggle" => s.TryTogglePlayPauseAsync(),
            "next" => s.TrySkipNextAsync(),
            "prev" => s.TrySkipPreviousAsync(),
            _ => return false,
        };
        op.ok().and_then(|o| o.get().ok()).unwrap_or(false)
    }
}
