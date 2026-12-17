// Lokale Sprach-KI fuer Jarvis: Spracherkennung (NVIDIA Parakeet, deutsch), Satz-Erkennung
// (Silero VAD) und natuerliche Stimmen (Piper). Alles laeuft ueber sherpa-onnx direkt auf dem PC.
// Die Bibliothek wird erst beim Einschalten geladen, damit das Programm auch ohne sie startet.
// Mikrofon-Ton wird nur im Arbeitsspeicher verarbeitet, nichts wird gespeichert oder verschickt.
use crate::sherpa_ffi as ffi;
use serde::Serialize;
use std::ffi::{CStr, CString};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

pub const SR: i32 = 16000;

// ---------------------------------------------------------------- Pfade
struct Paths {
    lib_dir: PathBuf,
    espeak: PathBuf,
    vad: PathBuf,
    models: PathBuf,
}
static PATHS: OnceLock<Paths> = OnceLock::new();

/// `res` = Ordner mit DLLs, espeak-ng-data und silero_vad.onnx; `data` = Ordner fuer Downloads.
pub fn init(res: PathBuf, data: PathBuf) {
    let res = PathBuf::from(plain(&res));
    let data = PathBuf::from(plain(&data));
    let _ = PATHS.set(Paths {
        espeak: res.join("espeak-ng-data"),
        vad: res.join("silero_vad.onnx"),
        lib_dir: res,
        models: data,
    });
}
fn paths() -> Result<&'static Paths, String> {
    PATHS.get().ok_or_else(|| "Sprachpaket nicht initialisiert".to_string())
}
/// Windows liefert Programmpfade manchmal als "\\?\C:\...". Manche Bibliotheken (espeak-ng)
/// koennen damit nicht umgehen, daher wird das Praefix entfernt.
fn plain(p: &Path) -> String {
    let s = p.to_string_lossy().to_string();
    if let Some(rest) = s.strip_prefix(r"\\?\UNC\") {
        return format!(r"\\{rest}");
    }
    s.strip_prefix(r"\\?\").map(|x| x.to_string()).unwrap_or(s)
}
fn cs(p: &Path) -> CString {
    CString::new(plain(p).as_bytes()).unwrap_or_default()
}
fn c(s: &str) -> CString {
    CString::new(s).unwrap_or_default()
}

// ---------------------------------------------------------------- Protokoll (zum Einsenden bei Problemen)
fn log_path() -> Option<PathBuf> {
    PATHS.get().map(|p| p.models.join("jarvis-log.txt"))
}
pub fn log(msg: &str) {
    let Some(p) = log_path() else { return };
    let _ = std::fs::create_dir_all(p.parent().unwrap());
    // Datei klein halten
    if std::fs::metadata(&p).map(|m| m.len() > 200_000).unwrap_or(false) {
        let _ = std::fs::remove_file(&p);
    }
    let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(&p) {
        let _ = writeln!(f, "[{t}] {msg}");
    }
}

/// Diagnose-Bericht fuer die Einstellungen ("Bericht kopieren")
pub fn diagnose() -> String {
    let mut r = String::new();
    let Ok(p) = paths() else { return "nicht initialisiert".into() };
    let ex = |f: PathBuf| -> String {
        match std::fs::metadata(&f) {
            Ok(m) => format!("ok ({} Bytes)", m.len()),
            Err(_) => "FEHLT".into(),
        }
    };
    r += &format!("Programmordner: {}\n", plain(&p.lib_dir));
    r += &format!("onnxruntime.dll: {}\n", ex(p.lib_dir.join("onnxruntime.dll")));
    r += &format!("sherpa-onnx-c-api.dll: {}\n", ex(p.lib_dir.join("sherpa-onnx-c-api.dll")));
    r += &format!("silero_vad.onnx: {}\n", ex(p.vad.clone()));
    r += &format!("espeak-ng-data/phontab: {}\n", ex(p.espeak.join("phontab")));
    r += &format!("espeak-ng-data/de_dict: {}\n", ex(p.espeak.join("de_dict")));
    r += &format!("Engine: {}\n", match api() { Ok(_) => "geladen".to_string(), Err(e) => format!("FEHLER {e}") });
    r += &format!("Modellordner: {}\n", plain(&p.models));
    for f in ASR_FILES {
        r += &format!("  asr/{}: {} (erwartet {})\n", f.name, ex(p.models.join("asr-parakeet-v3").join(f.name)), f.size);
    }
    for v in VOICES {
        let d = p.models.join("voices").join(v.id);
        if d.exists() {
            r += &format!("  Stimme {}: {} / tokens {}\n", v.id, ex(d.join(v.onnx.name)), ex(d.join("tokens.txt")));
        }
    }
    if let Some(lp) = log_path() {
        if let Ok(t) = std::fs::read_to_string(lp) {
            let lines: Vec<&str> = t.lines().collect();
            r += "Letzte Meldungen:\n";
            for l in &lines[lines.len().saturating_sub(15)..] {
                r += &format!("  {l}\n");
            }
        }
    }
    r
}

// ---------------------------------------------------------------- Modelle (Download-Liste)
struct DlFile {
    name: &'static str,
    size: u64,
    sha256: &'static str,
}
const HF: &str = "https://huggingface.co";
const ASR_REPO: &str = "csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8";
const ASR_FILES: &[DlFile] = &[
    DlFile { name: "encoder.int8.onnx", size: 653312901, sha256: "269c3819b33395c9a85b68afa6378d76cb52ccb2f38cb9e657285c23e0a1ebe8" },
    DlFile { name: "decoder.int8.onnx", size: 11845274, sha256: "0222a86147299d4dee90edf95b6d13827edb42ad8b7c9cf0b2582f030937c0b5" },
    DlFile { name: "joiner.int8.onnx", size: 6355277, sha256: "cbd02f3696e9944970111fb439d9c3fd365a80374565f13f2b9c7007d253fc98" },
    DlFile { name: "tokens.txt", size: 93939, sha256: "d58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d" },
    DlFile { name: "bpe.vocab", size: 117408, sha256: "41d5e71b3591642eff088151efd7acd4e750124cc0054c8ba9fa3245187a4804" },
];

#[derive(Serialize, Clone)]
pub struct VoiceInfo {
    pub id: &'static str,
    pub name: &'static str,
    pub desc: &'static str,
    pub mb: u32,
    pub installed: bool,
}
struct VoiceDef {
    id: &'static str,
    name: &'static str,
    desc: &'static str,
    onnx: DlFile,
    tokens: u64,
    tokens_sha: &'static str,
}
const VOICES: &[VoiceDef] = &[
    VoiceDef { id: "thorsten-high", name: "Thorsten", desc: "männlich, sehr natürlich (empfohlen)", onnx: DlFile { name: "de_DE-thorsten-high.onnx", size: 113895328, sha256: "d3d0f8fc180fd28b64a286452572e4ea0716e45ac068ee6ee678f89777034e39" }, tokens: 921, tokens_sha: "87c8ef66eae5473ed0cc0366b3964c736ca6c5f676c979522ea31234e47430b9" },
    VoiceDef { id: "miro-high", name: "Miro", desc: "männlich, ruhig", onnx: DlFile { name: "de_DE-miro-high.onnx", size: 63153773, sha256: "498bd13123b6e909ed177b982cb99e5e04a9d510eb81ffaba5c643bce5f446aa" }, tokens: 954, tokens_sha: "620e1aecf1a68fea3ba5850d137b0138fa2037c9b372dad13b95a2a215d0849a" },
    VoiceDef { id: "karlsson-low", name: "Karlsson", desc: "männlich, tief", onnx: DlFile { name: "de_DE-karlsson-low.onnx", size: 63104653, sha256: "8839435e5e51db084a479a2b78440227589e0aa3a87027ebc3b37c49826bb831" }, tokens: 763, tokens_sha: "42d1a69ed2b91a51928a711aa228ed9f3dc021c6d359a3e9c4f37eb1d20f80bd" },
    VoiceDef { id: "dii-high", name: "Dii", desc: "weiblich, klar", onnx: DlFile { name: "de_DE-dii-high.onnx", size: 63153773, sha256: "5c7651b27528698f4d2c2dee443fbe1f8765eef166daba85c147480ef143652a" }, tokens: 954, tokens_sha: "620e1aecf1a68fea3ba5850d137b0138fa2037c9b372dad13b95a2a215d0849a" },
    VoiceDef { id: "kerstin-low", name: "Kerstin", desc: "weiblich", onnx: DlFile { name: "de_DE-kerstin-low.onnx", size: 63104653, sha256: "c68bd25ba1cf1a0e92844a72615a5739b94eb176220dd4b229e05a2187c65789" }, tokens: 763, tokens_sha: "42d1a69ed2b91a51928a711aa228ed9f3dc021c6d359a3e9c4f37eb1d20f80bd" },
    VoiceDef { id: "ramona-low", name: "Ramona", desc: "weiblich", onnx: DlFile { name: "de_DE-ramona-low.onnx", size: 63104653, sha256: "80c84ca1829bea263930133f7b495c6de2b79fd689df82532cb1fc1974860b54" }, tokens: 763, tokens_sha: "42d1a69ed2b91a51928a711aa228ed9f3dc021c6d359a3e9c4f37eb1d20f80bd" },
];

fn asr_dir() -> Result<PathBuf, String> {
    Ok(paths()?.models.join("asr-parakeet-v3"))
}
fn voice_dir(id: &str) -> Result<PathBuf, String> {
    // Nur Ordner bekannter Stimmen (kein "../" aus der Oberflaeche)
    if !VOICES.iter().any(|v| v.id == id) {
        return Err("Unbekannte Stimme".into());
    }
    Ok(paths()?.models.join("voices").join(id))
}
fn complete(dir: &Path, files: &[(&str, u64)]) -> bool {
    files.iter().all(|(n, s)| std::fs::metadata(dir.join(n)).map(|m| m.len() == *s).unwrap_or(false))
}
fn asr_installed() -> bool {
    asr_dir().map(|d| complete(&d, &ASR_FILES.iter().map(|f| (f.name, f.size)).collect::<Vec<_>>())).unwrap_or(false)
}
fn voice_installed(v: &VoiceDef) -> bool {
    voice_dir(v.id).map(|d| complete(&d, &[(v.onnx.name, v.onnx.size), ("tokens.txt", v.tokens)])).unwrap_or(false)
}

#[derive(Serialize)]
pub struct Status {
    pub engine: bool,
    pub engine_error: String,
    pub asr: bool,
    pub asr_mb: u32,
    pub voices: Vec<VoiceInfo>,
    pub listening: bool,
}
pub fn status() -> Status {
    let (engine, engine_error) = match api() {
        Ok(_) => (true, String::new()),
        Err(e) => (false, e),
    };
    Status {
        engine,
        engine_error,
        asr: asr_installed(),
        asr_mb: (ASR_FILES.iter().map(|f| f.size).sum::<u64>() / 1_000_000) as u32,
        voices: VOICES
            .iter()
            .map(|v| VoiceInfo { id: v.id, name: v.name, desc: v.desc, mb: (v.onnx.size / 1_000_000) as u32, installed: voice_installed(v) })
            .collect(),
        listening: MIC_RUNNING.load(Ordering::SeqCst),
    }
}

// ---------------------------------------------------------------- Download
static DL_CANCEL: AtomicBool = AtomicBool::new(false);
// Immer nur ein Download gleichzeitig: zwei Threads auf derselben .part-Datei zerstoeren sie sonst,
// und das gemeinsame DL_CANCEL wuerde beim zweiten Start zurueckgesetzt.
static DL_ACTIVE: AtomicBool = AtomicBool::new(false);
struct DlGuard;
impl Drop for DlGuard {
    fn drop(&mut self) {
        DL_ACTIVE.store(false, Ordering::SeqCst);
    }
}
pub fn download_cancel() {
    DL_CANCEL.store(true, Ordering::SeqCst);
}

/// Haengende Verbindung (Standby, WLAN weg): nach 30 s ohne Daten abbrechen. Sonst blockiert
/// read() ewig, "Abbrechen" wirkt nie und DL_ACTIVE sperrt jeden neuen Download.
fn dl_agent() -> ureq::Agent {
    ureq::Agent::config_builder()
        .timeout_connect(Some(Duration::from_secs(20)))
        .timeout_recv_response(Some(Duration::from_secs(30)))
        .timeout_per_read(Some(Duration::from_secs(30)))
        .build()
        .into()
}

/// what = "asr" oder "voice:<id>". `progress(done, total)` wird regelmaessig aufgerufen.
pub fn download(what: &str, progress: impl Fn(u64, u64)) -> Result<(), String> {
    if DL_ACTIVE.swap(true, Ordering::SeqCst) {
        return Err("Es läuft schon ein Download. Bitte warten, bis er fertig ist.".into());
    }
    let _active = DlGuard;
    DL_CANCEL.store(false, Ordering::SeqCst);
    let (repo, dir, files): (String, PathBuf, Vec<(&str, u64, &str)>) = if what == "asr" {
        (ASR_REPO.into(), asr_dir()?, ASR_FILES.iter().map(|f| (f.name, f.size, f.sha256)).collect())
    } else if let Some(id) = what.strip_prefix("voice:") {
        let v = VOICES.iter().find(|v| v.id == id).ok_or("Unbekannte Stimme")?;
        (format!("csukuangfj/vits-piper-de_DE-{}", v.id), voice_dir(v.id)?, vec![(v.onnx.name, v.onnx.size, v.onnx.sha256), ("tokens.txt", v.tokens, v.tokens_sha)])
    } else {
        return Err("Unbekannter Download".into());
    };
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let total: u64 = files.iter().map(|f| f.1).sum();
    let mut done = 0u64;
    for (name, size, sha) in files {
        let target = dir.join(name);
        if std::fs::metadata(&target).map(|m| m.len() == size).unwrap_or(false) {
            done += size;
            progress(done, total);
            continue;
        }
        let url = format!("{HF}/{repo}/resolve/main/{name}");
        let part = dir.join(format!("{name}.part"));
        let mut resp = dl_agent().get(&url).call().map_err(|e| format!("Download fehlgeschlagen: {e}"))?;
        let mut reader = resp.body_mut().with_config().limit(2_000_000_000).reader();
        let mut out = std::fs::File::create(&part).map_err(|e| e.to_string())?;
        let mut hasher = <sha2::Sha256 as sha2::Digest>::new();
        let mut buf = vec![0u8; 1 << 16];
        let mut got = 0u64;
        let mut last = Instant::now();
        loop {
            if DL_CANCEL.load(Ordering::SeqCst) {
                drop(out);
                let _ = std::fs::remove_file(&part);
                return Err("CANCELLED".into());
            }
            let n = reader.read(&mut buf).map_err(|e| format!("Download unterbrochen: {e}"))?;
            if n == 0 {
                break;
            }
            sha2::Digest::update(&mut hasher, &buf[..n]);
            out.write_all(&buf[..n]).map_err(|e| format!("Speichern fehlgeschlagen: {e}"))?;
            got += n as u64;
            if last.elapsed() > Duration::from_millis(250) {
                last = Instant::now();
                progress(done + got, total);
            }
        }
        out.flush().map_err(|e| e.to_string())?;
        drop(out);
        if got != size {
            let _ = std::fs::remove_file(&part);
            return Err(format!("{name}: unvollständig ({got} von {size} Bytes)"));
        }
        if !sha.is_empty() {
            let h = sha2::Digest::finalize(hasher);
            let hex: String = h.iter().map(|b| format!("{b:02x}")).collect();
            if hex != sha {
                let _ = std::fs::remove_file(&part);
                return Err(format!("{name}: Prüfsumme stimmt nicht"));
            }
        }
        std::fs::rename(&part, &target).map_err(|e| e.to_string())?;
        done += size;
        progress(done, total);
    }
    Ok(())
}

pub fn delete(what: &str) -> Result<(), String> {
    if what == "asr" {
        // Nur die Spracherkennung braucht das Mikrofon; eine Stimme zu loeschen laesst das Aktivierungswort an
        stop_listening();
        // Erkenner wirklich freigeben (mehrere hundert MB), nicht nur vergessen
        if let Some(r) = REC.lock().unwrap_or_else(|e| e.into_inner()).take() {
            if let Ok(a) = api() {
                unsafe { (a.SherpaOnnxDestroyOfflineRecognizer)(r.0) };
            }
        }
        let _ = std::fs::remove_dir_all(asr_dir()?);
    } else if let Some(id) = what.strip_prefix("voice:") {
        // Nur bekannte Stimmen: verhindert, dass ein Name wie "../.." fremde Ordner loescht
        let id = VOICES.iter().find(|v| v.id == id).ok_or("Unbekannte Stimme")?.id;
        let mut t = TTS.lock().unwrap_or_else(|e| e.into_inner());
        if t.as_ref().map(|x| x.id == id).unwrap_or(false) {
            if let (Some(old), Ok(a)) = (t.take(), api()) {
                unsafe { (a.SherpaOnnxDestroyOfflineTts)(old.p) };
            }
        }
        let _ = std::fs::remove_dir_all(voice_dir(id)?);
    }
    Ok(())
}

// ---------------------------------------------------------------- Bibliothek laden
static API: OnceLock<Result<ffi::Api, String>> = OnceLock::new();
fn api() -> Result<&'static ffi::Api, String> {
    API.get_or_init(|| unsafe { load_api() }).as_ref().map_err(|e| e.clone())
}
unsafe fn load_api() -> Result<ffi::Api, String> {
    let dir = &paths()?.lib_dir;
    #[cfg(windows)]
    let lib = {
        use libloading::os::windows::{Library, LOAD_WITH_ALTERED_SEARCH_PATH};
        // Zuerst die eigene onnxruntime.dll laden (Windows hat in System32 eine aeltere gleichen Namens).
        let ort = Library::load_with_flags(dir.join("onnxruntime.dll"), LOAD_WITH_ALTERED_SEARCH_PATH)
            .map_err(|e| format!("onnxruntime.dll: {e}"))?;
        std::mem::forget(ort);
        let l = Library::load_with_flags(dir.join("sherpa-onnx-c-api.dll"), LOAD_WITH_ALTERED_SEARCH_PATH)
            .map_err(|e| format!("sherpa-onnx-c-api.dll: {e}"))?;
        libloading::Library::from(l)
    };
    #[cfg(not(windows))]
    let lib = {
        let ort = libloading::Library::new(dir.join("libonnxruntime.so")).map_err(|e| e.to_string())?;
        std::mem::forget(ort);
        libloading::Library::new(dir.join("libsherpa-onnx-c-api.so")).map_err(|e| e.to_string())?
    };
    ffi::Api::load(lib).map_err(|e| format!("Sprachbibliothek passt nicht: {e}"))
}

fn threads() -> i32 {
    let n = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4) as i32;
    (n / 4).clamp(1, 4)
}

// ---------------------------------------------------------------- Spracherkennung
struct Rec(*const ffi::OfflineRecognizer);
unsafe impl Send for Rec {}
static REC: Mutex<Option<Rec>> = Mutex::new(None);

// ---- Speicher sparen: Modelle nach Leerlauf wieder entladen (das Erkennungsmodell braucht
// mehrere hundert MB). Beim naechsten Satz wird es automatisch neu geladen (dauert 1–3 s).
static REC_USED: AtomicU64 = AtomicU64::new(0);
static TTS_USED: AtomicU64 = AtomicU64::new(0);
static JANITOR: std::sync::Once = std::sync::Once::new();
const REC_IDLE_LISTEN: u64 = 15 * 60; // mit Aktivierungswort: nach 15 Min. ohne gesprochenen Satz
const REC_IDLE: u64 = 3 * 60; // ohne Aktivierungswort: nach 3 Min.
const TTS_IDLE: u64 = 5 * 60;
fn now_s() -> u64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) }
fn start_janitor() {
    JANITOR.call_once(|| {
        std::thread::spawn(|| loop {
            std::thread::sleep(Duration::from_secs(60));
            let n = now_s();
            let rec_limit = if WAKE.lock().map(|w| w.is_some()).unwrap_or(false) { REC_IDLE_LISTEN } else { REC_IDLE };
            if n.saturating_sub(REC_USED.load(Ordering::SeqCst)) > rec_limit { unload_rec(); }
            if n.saturating_sub(TTS_USED.load(Ordering::SeqCst)) > TTS_IDLE { unload_tts(); }
        });
    });
}
fn unload_rec() {
    if let (Ok(a), Ok(mut g)) = (api(), REC.lock()) {
        if let Some(r) = g.take() {
            unsafe { (a.SherpaOnnxDestroyOfflineRecognizer)(r.0) };
            log("Spracherkennung entladen (Leerlauf)");
        }
    }
}
fn unload_tts() {
    if let (Ok(a), Ok(mut g)) = (api(), TTS.lock()) {
        if let Some(t) = g.take() {
            unsafe { (a.SherpaOnnxDestroyOfflineTts)(t.p) };
            log("Stimme entladen (Leerlauf)");
        }
    }
}

fn with_rec<T>(f: impl FnOnce(&ffi::Api, *const ffi::OfflineRecognizer) -> T) -> Result<T, String> {
    let a = api()?;
    REC_USED.store(now_s(), Ordering::SeqCst);
    start_janitor();
    let mut g = REC.lock().map_err(|_| "lock")?;
    if g.is_none() {
        if !asr_installed() {
            return Err("NO_MODEL".into());
        }
        let d = asr_dir()?;
        let (enc, dec, join, tok, bpe) = (cs(&d.join("encoder.int8.onnx")), cs(&d.join("decoder.int8.onnx")), cs(&d.join("joiner.int8.onnx")), cs(&d.join("tokens.txt")), cs(&d.join("bpe.vocab")));
        let (cpu, mt, unit, method) = (c("cpu"), c("nemo_transducer"), c("bpe"), c("modified_beam_search"));
        let mut cfg: ffi::OfflineRecognizerConfig = unsafe { std::mem::zeroed() };
        cfg.feat_config.sample_rate = SR;
        cfg.feat_config.feature_dim = 80;
        cfg.model_config.transducer.encoder = enc.as_ptr();
        cfg.model_config.transducer.decoder = dec.as_ptr();
        cfg.model_config.transducer.joiner = join.as_ptr();
        cfg.model_config.tokens = tok.as_ptr();
        cfg.model_config.num_threads = threads();
        cfg.model_config.provider = cpu.as_ptr();
        cfg.model_config.model_type = mt.as_ptr();
        cfg.model_config.modeling_unit = unit.as_ptr();
        cfg.model_config.bpe_vocab = bpe.as_ptr();
        cfg.decoding_method = method.as_ptr();
        cfg.max_active_paths = 4;
        cfg.hotwords_score = 2.0;
        let r = unsafe { (a.SherpaOnnxCreateOfflineRecognizer)(&cfg) };
        if r.is_null() {
            let msg = format!("Spracherkennung konnte nicht geladen werden ({})", plain(&d));
            log(&msg);
            return Err(msg);
        }
        log("Spracherkennung geladen");
        *g = Some(Rec(r));
    }
    Ok(f(a, g.as_ref().unwrap().0))
}

/// Text aus 16-kHz-Mono-Samples. `hotwords` (mit "/" getrennt) werden bevorzugt erkannt.
pub fn transcribe(samples: &[f32], hotwords: &str) -> Result<String, String> {
    with_rec(|a, r| unsafe {
        let hw = c(hotwords);
        let s = if hotwords.is_empty() { (a.SherpaOnnxCreateOfflineStream)(r) } else { (a.SherpaOnnxCreateOfflineStreamWithHotwords)(r, hw.as_ptr()) };
        if s.is_null() {
            return String::new();
        }
        (a.SherpaOnnxAcceptWaveformOffline)(s, SR, samples.as_ptr(), samples.len() as i32);
        (a.SherpaOnnxDecodeOfflineStream)(r, s);
        let j = (a.SherpaOnnxGetOfflineStreamResultAsJson)(s);
        let text = if j.is_null() {
            String::new()
        } else {
            let v: serde_json::Value = serde_json::from_slice(CStr::from_ptr(j).to_bytes()).unwrap_or_default();
            (a.SherpaOnnxDestroyOfflineStreamResultJson)(j);
            v["text"].as_str().unwrap_or("").trim().to_string()
        };
        (a.SherpaOnnxDestroyOfflineStream)(s);
        text
    })
}

// ---------------------------------------------------------------- Stimme (Text zu Sprache)
struct Tts {
    id: String,
    p: *const ffi::SherpaOnnxOfflineTts,
}
unsafe impl Send for Tts {}
static TTS: Mutex<Option<Tts>> = Mutex::new(None);

/// Erzeugt eine WAV-Datei (16 bit) im Speicher.
pub fn speak(text: &str, voice: &str, speed: f32) -> Result<Vec<u8>, String> {
    let a = api()?;
    let v = VOICES.iter().find(|v| v.id == voice).ok_or("Unbekannte Stimme")?;
    if !voice_installed(v) {
        return Err("NO_VOICE".into());
    }
    TTS_USED.store(now_s(), Ordering::SeqCst);
    start_janitor();
    let mut g = TTS.lock().map_err(|_| "lock")?;
    if g.as_ref().map(|t| t.id != voice).unwrap_or(true) {
        if let Some(old) = g.take() {
            unsafe { (a.SherpaOnnxDestroyOfflineTts)(old.p) };
        }
        let d = voice_dir(voice)?;
        let esp = &paths()?.espeak;
        for (what, f) in [("Stimmenmodell", d.join(v.onnx.name)), ("tokens.txt", d.join("tokens.txt")), ("espeak-ng-data/phontab", esp.join("phontab")), ("espeak-ng-data/de_dict", esp.join("de_dict"))] {
            if !f.is_file() {
                let msg = format!("{what} fehlt: {}", plain(&f));
                log(&msg);
                return Err(msg);
            }
        }
        let (model, tok, data, cpu) = (cs(&d.join(v.onnx.name)), cs(&d.join("tokens.txt")), cs(&paths()?.espeak), c("cpu"));
        let mut cfg: ffi::OfflineTtsConfig = unsafe { std::mem::zeroed() };
        cfg.model.vits.model = model.as_ptr();
        cfg.model.vits.tokens = tok.as_ptr();
        cfg.model.vits.data_dir = data.as_ptr();
        cfg.model.vits.noise_scale = 0.667;
        cfg.model.vits.noise_scale_w = 0.8;
        cfg.model.vits.length_scale = 1.0;
        cfg.model.num_threads = threads().max(2);
        cfg.model.provider = cpu.as_ptr();
        cfg.max_num_sentences = 1;
        let p = unsafe { (a.SherpaOnnxCreateOfflineTts)(&cfg) };
        if p.is_null() {
            let msg = format!("Stimme konnte nicht geladen werden (Modell: {}, Sprachdaten: {})", plain(&d.join(v.onnx.name)), plain(esp));
            log(&msg);
            return Err(msg);
        }
        log(&format!("Stimme {voice} geladen"));
        *g = Some(Tts { id: voice.to_string(), p });
    }
    let t = g.as_ref().unwrap();
    let txt = c(text);
    let mut gc: ffi::SherpaOnnxGenerationConfig = unsafe { std::mem::zeroed() };
    gc.speed = speed.clamp(0.5, 2.0);
    gc.silence_scale = 0.2;
    gc.sid = 0;
    unsafe {
        let au = (a.SherpaOnnxOfflineTtsGenerateWithConfig)(t.p, txt.as_ptr(), &gc, None, std::ptr::null_mut());
        if au.is_null() || (*au).n <= 0 {
            if !au.is_null() {
                (a.SherpaOnnxDestroyOfflineTtsGeneratedAudio)(au);
            }
            return Err("Sprachausgabe fehlgeschlagen".into());
        }
        let s = std::slice::from_raw_parts((*au).samples, (*au).n as usize);
        let wav = wav16(s, (*au).sample_rate as u32);
        (a.SherpaOnnxDestroyOfflineTtsGeneratedAudio)(au);
        Ok(wav)
    }
}

fn wav16(s: &[f32], sr: u32) -> Vec<u8> {
    let data_len = (s.len() * 2) as u32;
    let mut w = Vec::with_capacity(44 + data_len as usize);
    w.extend_from_slice(b"RIFF");
    w.extend_from_slice(&(36 + data_len).to_le_bytes());
    w.extend_from_slice(b"WAVEfmt ");
    w.extend_from_slice(&16u32.to_le_bytes());
    w.extend_from_slice(&1u16.to_le_bytes());
    w.extend_from_slice(&1u16.to_le_bytes());
    w.extend_from_slice(&sr.to_le_bytes());
    w.extend_from_slice(&(sr * 2).to_le_bytes());
    w.extend_from_slice(&2u16.to_le_bytes());
    w.extend_from_slice(&16u16.to_le_bytes());
    w.extend_from_slice(b"data");
    w.extend_from_slice(&data_len.to_le_bytes());
    for x in s {
        w.extend_from_slice(&((x.clamp(-1.0, 1.0) * 32767.0) as i16).to_le_bytes());
    }
    w
}

// ---------------------------------------------------------------- Aktivierungswort
fn norm(s: &str) -> String {
    s.to_lowercase()
        .chars()
        .map(|c| match c {
            'ä' => 'a',
            'ö' => 'o',
            'ü' => 'u',
            'ß' => 's',
            c if c.is_alphanumeric() => c,
            _ => ' ',
        })
        .collect()
}
fn lev(a: &str, b: &str) -> usize {
    let a: Vec<char> = a.chars().collect();
    let b: Vec<char> = b.chars().collect();
    let mut prev: Vec<usize> = (0..=b.len()).collect();
    for i in 1..=a.len() {
        let mut cur = vec![i; b.len() + 1];
        for j in 1..=b.len() {
            cur[j] = (prev[j] + 1).min(cur[j - 1] + 1).min(prev[j - 1] + usize::from(a[i - 1] != b[j - 1]));
        }
        prev = cur;
    }
    prev[b.len()]
}
const FILLER: &[&str] = &["hey", "hei", "hallo", "hi", "ok", "okay", "oke", "oh", "ey", "he", "ja", "na", "also", "ah", "ahm", "ach", "du", "yo"];

/// Prueft, ob der Satz mit dem Aktivierungswort beginnt. Gibt den restlichen Befehl zurueck.
pub fn match_wake(text: &str, wake: &str) -> Option<String> {
    let w = norm(wake).split_whitespace().collect::<String>();
    if w.is_empty() {
        return None;
    }
    // Woerter im Aktivierungswort ("Hey Mister Jarvis" = 3): so viele (plus eins fuer "Jar vis") zusammen pruefen
    let wn = norm(wake).split_whitespace().count().max(1);
    let words: Vec<&str> = text.split_whitespace().collect();
    let nw: Vec<String> = words.iter().map(|x| norm(x).split_whitespace().collect()).collect();
    let tol = if w.chars().count() <= 4 { 1 } else { 2 };
    let mut i = 0;
    while i < words.len() && i < 4 {
        let n = &nw[i];
        if lev(n, &w) <= tol {
            return Some(rest(&words[i + 1..]));
        }
        // mehrere Woerter zusammen pruefen ("Jar vis", "Hey Mister Jarvis")
        let mut joined = n.clone();
        for k in 2..=(wn + 1).min(words.len() - i) {
            joined.push_str(&nw[i + k - 1]);
            if lev(&joined, &w) <= tol.min(1) {
                return Some(rest(&words[i + k..]));
            }
        }
        if !FILLER.contains(&n.as_str()) && !n.is_empty() {
            // erstes "echtes" Wort ist nicht das Aktivierungswort
            return None;
        }
        i += 1;
    }
    None
}
fn rest(words: &[&str]) -> String {
    words
        .join(" ")
        .trim_start_matches(|c: char| c == ',' || c == '.' || c == '!' || c == '?' || c.is_whitespace())
        .trim()
        .to_string()
}

// ---------------------------------------------------------------- Mikrofon + Satz-Erkennung (Hintergrund)
static MIC_RUNNING: AtomicBool = AtomicBool::new(false);
static MIC_GEN: AtomicU64 = AtomicU64::new(0);
/// Generation des laufenden Mikrofon-Threads; zusammen mit MIC_RUNNING nur unter MIC_LOCK aendern.
static MIC_OWNER: AtomicU64 = AtomicU64::new(0);
static MIC_LOCK: Mutex<()> = Mutex::new(());
static PAUSED: AtomicBool = AtomicBool::new(false);
/// Wird bei jedem Zuruecksetzen der Satz-Erkennung hochgezaehlt: noch wartende alte Saetze verfallen
static SEG_EPOCH: AtomicU64 = AtomicU64::new(0);
static WAKE: Mutex<Option<WakeCfg>> = Mutex::new(None);
static COMMAND: Mutex<Option<mpsc::Sender<String>>> = Mutex::new(None);
static ON_ERROR: OnceLock<Box<dyn Fn(String) + Send + Sync>> = OnceLock::new();

#[derive(Clone)]
struct WakeCfg {
    words: Vec<String>,
    on_hit: Arc<dyn Fn(String, String) + Send + Sync>,
}

pub fn set_error_handler(f: impl Fn(String) + Send + Sync + 'static) {
    let _ = ON_ERROR.set(Box::new(f));
}
fn report(e: String) {
    log(&e);
    if let Some(f) = ON_ERROR.get() {
        f(e);
    }
}

pub fn pause(p: bool) {
    PAUSED.store(p, Ordering::SeqCst);
}

/// Hoert dauerhaft auf das Aktivierungswort. on_hit(satz, befehl) – befehl kann leer sein.
pub fn wake_start(words: Vec<String>, on_hit: impl Fn(String, String) + Send + Sync + 'static) -> Result<(), String> {
    api()?;
    if !asr_installed() {
        return Err("NO_MODEL".into());
    }
    *WAKE.lock().unwrap() = Some(WakeCfg { words, on_hit: Arc::new(on_hit) });
    PAUSED.store(false, Ordering::SeqCst);
    ensure_mic();
    Ok(())
}
pub fn stop_listening() {
    *WAKE.lock().unwrap() = None;
    *COMMAND.lock().unwrap() = None;
    MIC_GEN.fetch_add(1, Ordering::SeqCst);
    REC_USED.store(0, Ordering::SeqCst); // beim naechsten Pruefen entladen
}

/// Bricht ein wartendes listen_command ab (Jarvis-Fenster geschlossen). Das Aktivierungswort bleibt an.
pub fn cancel_command() {
    *COMMAND.lock().unwrap() = None;
}
static CMD_GEN: AtomicU64 = AtomicU64::new(0);

/// Wartet auf den naechsten gesprochenen Satz (fuer Befehle ohne Aktivierungswort).
pub fn listen_command(timeout: Duration, hotwords: &str) -> Result<String, String> {
    api()?;
    if !asr_installed() {
        return Err("NO_MODEL".into());
    }
    let (tx, rx) = mpsc::channel();
    let my = CMD_GEN.fetch_add(1, Ordering::SeqCst) + 1;
    *COMMAND.lock().unwrap() = Some(tx);
    HOTWORDS.lock().unwrap().clone_from(&hotwords.to_string());
    PAUSED.store(false, Ordering::SeqCst);
    ensure_mic();
    // Nach cancel_command() ist der Sender weg: recv endet sofort mit leerem Text
    let r = rx.recv_timeout(timeout).unwrap_or_default();
    // Nur den eigenen Auftrag entfernen, nicht den eines inzwischen neu gestarteten Befehls
    if CMD_GEN.load(Ordering::SeqCst) == my {
        *COMMAND.lock().unwrap() = None;
    }
    Ok(r)
}
static HOTWORDS: Mutex<String> = Mutex::new(String::new());

fn wanted() -> bool {
    WAKE.lock().map(|w| w.is_some()).unwrap_or(false) || COMMAND.lock().map(|c| c.is_some()).unwrap_or(false)
}

fn ensure_mic() {
    let _g = MIC_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    // Laeuft schon ein Thread der aktuellen Generation, reicht der. Nach stop_listening() ist der alte
    // Thread veraltet (er beendet sich gleich), dann sofort einen neuen starten statt nichts zu tun.
    if MIC_RUNNING.load(Ordering::SeqCst) && MIC_OWNER.load(Ordering::SeqCst) == MIC_GEN.load(Ordering::SeqCst) {
        return;
    }
    let my = MIC_GEN.fetch_add(1, Ordering::SeqCst) + 1;
    MIC_OWNER.store(my, Ordering::SeqCst);
    MIC_RUNNING.store(true, Ordering::SeqCst);
    std::thread::spawn(move || {
        let r = mic_loop(my);
        let current = {
            let _g = MIC_LOCK.lock().unwrap_or_else(|e| e.into_inner());
            let current = MIC_OWNER.load(Ordering::SeqCst) == my;
            if current {
                MIC_RUNNING.store(false, Ordering::SeqCst);
            }
            current
        };
        match r {
            Err(e) => report(e),
            // Beendet, weil kurz niemand zuhoeren wollte, aber inzwischen wieder jemand wartet
            Ok(()) if current && wanted() => ensure_mic(),
            Ok(()) => {}
        }
    });
}

struct Vad(*const ffi::VoiceActivityDetector);
impl Drop for Vad {
    fn drop(&mut self) {
        if let Ok(a) = api() {
            unsafe { (a.SherpaOnnxDestroyVoiceActivityDetector)(self.0) };
        }
    }
}
fn new_vad() -> Result<Vad, String> {
    let a = api()?;
    let m = cs(&paths()?.vad);
    let cpu = c("cpu");
    let mut cfg: ffi::VadModelConfig = unsafe { std::mem::zeroed() };
    cfg.silero_vad.model = m.as_ptr();
    cfg.silero_vad.threshold = 0.5;
    cfg.silero_vad.min_silence_duration = 0.6;
    cfg.silero_vad.min_speech_duration = 0.25;
    cfg.silero_vad.window_size = 512;
    cfg.silero_vad.max_speech_duration = 12.0;
    cfg.sample_rate = SR;
    cfg.num_threads = 1;
    cfg.provider = cpu.as_ptr();
    let v = unsafe { (a.SherpaOnnxCreateVoiceActivityDetector)(&cfg, 30.0) };
    if v.is_null() {
        return Err("Satz-Erkennung (VAD) konnte nicht geladen werden".into());
    }
    Ok(Vad(v))
}

/// Fuettert Mikrofon-Samples in die Satz-Erkennung und verarbeitet fertige Saetze.
pub struct Segmenter {
    vad: Vad,
    buf: Vec<f32>,
}
impl Segmenter {
    pub fn new() -> Result<Self, String> {
        Ok(Self { vad: new_vad()?, buf: Vec::with_capacity(1024) })
    }
    /// Gibt fertige Saetze (16 kHz) zurueck.
    pub fn push(&mut self, samples: &[f32]) -> Vec<Vec<f32>> {
        let a = match api() {
            Ok(a) => a,
            Err(_) => return vec![],
        };
        let mut out = vec![];
        self.buf.extend_from_slice(samples);
        let mut off = 0;
        while self.buf.len() - off >= 512 {
            unsafe { (a.SherpaOnnxVoiceActivityDetectorAcceptWaveform)(self.vad.0, self.buf[off..].as_ptr(), 512) };
            off += 512;
            unsafe {
                while (a.SherpaOnnxVoiceActivityDetectorEmpty)(self.vad.0) == 0 {
                    let seg = (a.SherpaOnnxVoiceActivityDetectorFront)(self.vad.0);
                    if !seg.is_null() {
                        out.push(std::slice::from_raw_parts((*seg).samples, (*seg).n as usize).to_vec());
                        (a.SherpaOnnxDestroySpeechSegment)(seg);
                    }
                    (a.SherpaOnnxVoiceActivityDetectorPop)(self.vad.0);
                }
            }
        }
        self.buf.drain(..off);
        out
    }
    pub fn reset(&mut self) {
        if let Ok(a) = api() {
            unsafe { (a.SherpaOnnxVoiceActivityDetectorReset)(self.vad.0) };
        }
        self.buf.clear();
    }
}

/// Ein fertig erkannter Satz: an wartenden Befehl geben oder auf Aktivierungswort pruefen.
pub fn handle_segment(seg: &[f32]) {
    if seg.len() < (SR as usize) / 4 {
        return;
    }
    let cmd = COMMAND.lock().unwrap().clone();
    if let Some(tx) = cmd {
        let hw = HOTWORDS.lock().unwrap().clone();
        let text = transcribe(seg, &hw).unwrap_or_default();
        if !text.is_empty() {
            *COMMAND.lock().unwrap() = None;
            let _ = tx.send(text);
        }
        return;
    }
    let Some(w) = WAKE.lock().unwrap().clone() else { return };
    // Fuer das Aktivierungswort reichen die ersten 8 Sekunden (spart Rechenzeit bei langen Saetzen)
    let part = &seg[..seg.len().min(SR as usize * 8)];
    let text = match transcribe(part, &w.words.join("/")) {
        Ok(t) => t,
        Err(e) => {
            report(e);
            return;
        }
    };
    for word in &w.words {
        if let Some(command) = match_wake(&text, word) {
            // Rest des Satzes ggf. vollstaendig erkennen
            let command = if seg.len() > part.len() {
                let full = transcribe(seg, &w.words.join("/")).unwrap_or(text.clone());
                match_wake(&full, word).unwrap_or(command)
            } else {
                command
            };
            PAUSED.store(true, Ordering::SeqCst);
            (w.on_hit)(text.clone(), command);
            return;
        }
    }
}

#[cfg(not(windows))]
fn mic_loop(_my: u64) -> Result<(), String> {
    Err("Mikrofon wird nur unter Windows unterstützt".into())
}

#[cfg(windows)]
fn mic_loop(my: u64) -> Result<(), String> {
    use windows::Win32::Media::Audio::*;
    use windows::Win32::System::Com::*;
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
    let mut seg = Segmenter::new()?;
    let alive = || MIC_GEN.load(Ordering::SeqCst) == my && wanted();
    // Erkennen dauert viel laenger als der Puffer von Windows: in einem eigenen Thread, damit die Aufnahme
    // weiterlaeuft und der Anfang des naechsten Satzes (oft das Aktivierungswort) nicht verloren geht.
    // Saetze von vor einer Pause (Jarvis spricht, Aktivierungswort erkannt) werden verworfen (Epoche).
    let (seg_tx, seg_rx) = mpsc::channel::<(u64, Vec<f32>)>();
    let worker = std::thread::spawn(move || {
        for (epoch, s) in seg_rx {
            if SEG_EPOCH.load(Ordering::SeqCst) == epoch {
                handle_segment(&s);
            }
        }
    });
    let mut fails = 0;
    while alive() {
        let r: windows::core::Result<()> = (|| unsafe {
            let en: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            let dev = en.GetDefaultAudioEndpoint(eCapture, eConsole)?;
            // Wechselt das Standard-Mikrofon (Einstellungen oder Windows), neu oeffnen
            let dev_id = crate::voice::default_mic_id(&en);
            let client: IAudioClient = dev.Activate(CLSCTX_ALL, None)?;
            let fmt = WAVEFORMATEX {
                wFormatTag: 3, // IEEE float
                nChannels: 1,
                nSamplesPerSec: SR as u32,
                nAvgBytesPerSec: SR as u32 * 4,
                nBlockAlign: 4,
                wBitsPerSample: 32,
                cbSize: 0,
            };
            // Windows wandelt das Mikrofon-Format automatisch in 16 kHz Mono um
            client.Initialize(AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY, 2_000_000, 0, &fmt, None)?;
            let cap: IAudioCaptureClient = client.GetService()?;
            client.Start()?;
            fails = 0;
            let mut was_paused = false;
            let mut ticks = 0u32;
            while alive() {
                std::thread::sleep(Duration::from_millis(30));
                ticks = ticks.wrapping_add(1);
                if ticks % 40 == 0 && crate::voice::default_mic_id(&en) != dev_id {
                    seg.reset();
                    SEG_EPOCH.fetch_add(1, Ordering::SeqCst);
                    break;
                }
                loop {
                    let mut data = std::ptr::null_mut();
                    let mut frames = 0u32;
                    let mut flags = 0u32;
                    cap.GetBuffer(&mut data, &mut frames, &mut flags, None, None)?;
                    if frames == 0 {
                        break;
                    }
                    let paused = PAUSED.load(Ordering::SeqCst);
                    if !paused {
                        let s: &[f32] = if flags & (AUDCLNT_BUFFERFLAGS_SILENT.0 as u32) != 0 || data.is_null() {
                            &[]
                        } else {
                            std::slice::from_raw_parts(data as *const f32, frames as usize)
                        };
                        let owned: Vec<f32> = if s.is_empty() { vec![0.0; frames as usize] } else { s.to_vec() };
                        cap.ReleaseBuffer(frames)?;
                        for sentence in seg.push(&owned) {
                            let _ = seg_tx.send((SEG_EPOCH.load(Ordering::SeqCst), sentence));
                        }
                    } else {
                        cap.ReleaseBuffer(frames)?;
                    }
                    if paused != was_paused {
                        was_paused = paused;
                        seg.reset();
                        SEG_EPOCH.fetch_add(1, Ordering::SeqCst);
                    }
                }
            }
            let _ = client.Stop();
            Ok(())
        })();
        if let Err(e) = r {
            fails += 1;
            if fails == 3 {
                report(format!("MIC 0x{:08X} {}", e.code().0 as u32, e.message()));
            }
            std::thread::sleep(Duration::from_secs(if fails > 3 { 10 } else { 1 }));
        }
    }
    drop(seg_tx);
    let _ = worker.join();
    Ok(())
}

// ---------------------------------------------------------------- Abspielen (direkt ueber Windows, unabhaengig vom Browser-Teil)
/// Erzeugt die Sprache und spielt sie ab. Kehrt zurueck, wenn fertig gesprochen.
pub fn say(text: &str, voice: &str, speed: f32) -> Result<(), String> {
    let gen = SAY_GEN.load(Ordering::SeqCst);
    let wav = speak(text, voice, speed)?;
    // Waehrend die Sprache erzeugt wurde, hat jemand abgebrochen (X, Esc): nicht mehr abspielen
    if SAY_GEN.load(Ordering::SeqCst) != gen {
        return Ok(());
    }
    play_wav(&wav);
    Ok(())
}
/// Wird bei jedem stop_say() hochgezaehlt, damit eine noch laufende Erzeugung nicht danach losspricht
static SAY_GEN: AtomicU64 = AtomicU64::new(0);
#[cfg(windows)]
fn play_wav(w: &[u8]) {
    use windows::Win32::Media::Audio::{PlaySoundW, SND_MEMORY, SND_NODEFAULT, SND_SYNC};
    unsafe {
        let _ = PlaySoundW(windows::core::PCWSTR(w.as_ptr() as *const u16), None, SND_MEMORY | SND_SYNC | SND_NODEFAULT);
    }
}
#[cfg(not(windows))]
fn play_wav(_w: &[u8]) {}
pub fn stop_say() {
    SAY_GEN.fetch_add(1, Ordering::SeqCst);
    #[cfg(windows)]
    unsafe {
        use windows::Win32::Media::Audio::{PlaySoundW, SND_PURGE};
        let _ = PlaySoundW(windows::core::PCWSTR::null(), None, SND_PURGE);
    }
}

#[cfg(test)]
mod tests {
    use super::match_wake;

    #[test]
    fn wake_word_with_several_words() {
        assert_eq!(match_wake("Hey Jarvis öffne Steam", "Hey Jarvis").as_deref(), Some("öffne Steam"));
        assert_eq!(match_wake("Jar vis öffne Steam", "Jarvis").as_deref(), Some("öffne Steam"));
        assert_eq!(match_wake("Hey Mister Jarvis öffne Steam", "Hey Mister Jarvis").as_deref(), Some("öffne Steam"));
        assert_eq!(match_wake("Okay Mister Jarvis öffne Steam", "Okay Mister Jarvis").as_deref(), Some("öffne Steam"));
        assert_eq!(match_wake("Mister Jarvis", "Hey Mister Jarvis"), None);
        assert_eq!(match_wake("öffne Steam", "Jarvis"), None);
    }
}
