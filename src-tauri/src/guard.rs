// Sicherheits-Pruefungen fuer Befehle, die die Oberflaeche aufrufen kann.
// Die Oberflaeche ist durch die CSP geschuetzt. Diese Pruefungen sind eine zweite Schutzschicht:
// Selbst wenn dort einmal fremder Code liefe, koennte er hierueber keinen Schaden anrichten.

use std::net::{IpAddr, ToSocketAddrs};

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
}
