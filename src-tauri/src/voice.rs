// Sprachassistent: Mikrofon-Einstellungen, Pegelanzeige und Aktivierungswort ("Jarvis").
// Das Aktivierungswort wird lokal mit der Windows-Spracherkennung erkannt (nur eine kurze
// Wortliste, keine Aufnahme wird gespeichert oder verschickt).
use serde::Serialize;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Serialize, Clone)]
pub struct MicDevice {
    pub id: String,
    pub name: String,
    pub default: bool,
}

#[derive(Serialize, Clone)]
pub struct MicState {
    pub volume: f32,
    pub muted: bool,
    pub devices: Vec<MicDevice>,
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

// ---------------------------------------------------------------- Pegel (Mikrofontest)
static LEVEL: AtomicU32 = AtomicU32::new(0);
static LEVEL_LAST_ASK: AtomicU64 = AtomicU64::new(0);
static LEVEL_RUNNING: AtomicBool = AtomicBool::new(false);

/// Aktueller Mikrofonpegel 0..1. Startet beim ersten Aufruf eine kurze Messung, die von
/// selbst endet, sobald 2 Sekunden lang niemand mehr fragt.
pub fn mic_level() -> f32 {
    LEVEL_LAST_ASK.store(now_ms(), Ordering::SeqCst);
    if !LEVEL_RUNNING.swap(true, Ordering::SeqCst) {
        std::thread::spawn(|| {
            #[cfg(windows)]
            win::meter_loop();
            LEVEL_RUNNING.store(false, Ordering::SeqCst);
            LEVEL.store(0, Ordering::SeqCst);
        });
    }
    f32::from_bits(LEVEL.load(Ordering::SeqCst))
}

/// Kennung des aktuellen Standard-Mikrofons (um einen Geraetewechsel zu bemerken).
#[cfg(windows)]
pub(crate) fn default_mic_id(en: &windows::Win32::Media::Audio::IMMDeviceEnumerator) -> Option<String> {
    use windows::Win32::Media::Audio::{eCapture, eConsole};
    use windows::Win32::System::Com::CoTaskMemFree;
    unsafe {
        let dev = en.GetDefaultAudioEndpoint(eCapture, eConsole).ok()?;
        let p = dev.GetId().ok()?;
        let s = p.to_string().ok();
        CoTaskMemFree(Some(p.0 as _));
        s
    }
}

// ---------------------------------------------------------------- Aktivierungswort
static WAKE_GEN: AtomicU64 = AtomicU64::new(0);
static WAKE_PAUSED: AtomicBool = AtomicBool::new(false);

pub fn wake_stop() {
    WAKE_GEN.fetch_add(1, Ordering::SeqCst);
}
pub fn wake_pause(p: bool) {
    WAKE_PAUSED.store(p, Ordering::SeqCst);
}

/// Startet das Lauschen auf das Aktivierungswort. `on_hit` wird bei Erkennung aufgerufen
/// (danach pausiert das Lauschen, bis wake_pause(false) kommt), `on_err` bei Fehlern.
pub fn wake_start<F, E>(words: Vec<String>, min_conf: f64, on_hit: F, on_err: E)
where
    F: Fn(String) + Send + 'static,
    E: Fn(String) + Send + 'static,
{
    let my = WAKE_GEN.fetch_add(1, Ordering::SeqCst) + 1;
    WAKE_PAUSED.store(false, Ordering::SeqCst);
    std::thread::spawn(move || {
        #[cfg(windows)]
        win::wake_loop(my, words, min_conf, on_hit, on_err);
        #[cfg(not(windows))]
        {
            let _ = (my, words, min_conf, on_hit);
            on_err("NOT_SUPPORTED".into());
        }
    });
}

#[cfg(windows)]
mod win {
    use super::*;
    use windows::core::{Interface, HSTRING};
    use windows::Foundation::TimeSpan;
    use windows::Media::SpeechRecognition::*;
    use windows::Win32::Media::Audio::Endpoints::IAudioMeterInformation;
    use windows::Win32::Media::Audio::*;
    use windows::Win32::System::Com::*;

    pub fn meter_loop() {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let Ok(en) = CoCreateInstance::<_, IMMDeviceEnumerator>(&MMDeviceEnumerator, None, CLSCTX_ALL) else { return };
            let asked = || now_ms().saturating_sub(LEVEL_LAST_ASK.load(Ordering::SeqCst)) < 2000;
            // Wird ein anderes Mikrofon zum Standard, misst die Anzeige ab dann das neue Geraet
            while asked() {
                let Ok(dev) = en.GetDefaultAudioEndpoint(eCapture, eConsole) else { return };
                let dev_id = super::default_mic_id(&en);
                meter_device(&en, &dev, dev_id.as_deref(), &asked);
            }
        }
    }

    fn meter_device(en: &IMMDeviceEnumerator, dev: &IMMDevice, dev_id: Option<&str>, asked: &dyn Fn() -> bool) {
        unsafe {
            let Ok(meter) = dev.Activate::<IAudioMeterInformation>(CLSCTX_ALL, None) else {
                std::thread::sleep(std::time::Duration::from_millis(500));
                return;
            };
            // Ein Aufnahme-Stream muss laufen, damit Windows den Pegel misst.
            let client = dev.Activate::<IAudioClient>(CLSCTX_ALL, None).ok();
            let mut cap: Option<IAudioCaptureClient> = None;
            if let Some(c) = &client {
                if let Ok(fmt) = c.GetMixFormat() {
                    if c.Initialize(AUDCLNT_SHAREMODE_SHARED, 0, 2_000_000, 0, fmt, None).is_ok() {
                        cap = c.GetService::<IAudioCaptureClient>().ok();
                        let _ = c.Start();
                    }
                    CoTaskMemFree(Some(fmt as _));
                }
            }
            let mut ticks = 0u32;
            while asked() {
                ticks = ticks.wrapping_add(1);
                if ticks % 20 == 0 && super::default_mic_id(en).as_deref() != dev_id {
                    break;
                }
                if let Some(cc) = &cap {
                    // Puffer leeren (Daten werden verworfen, nichts wird gespeichert)
                    loop {
                        let mut data = std::ptr::null_mut();
                        let mut frames = 0u32;
                        let mut flags = 0u32;
                        if cc.GetBuffer(&mut data, &mut frames, &mut flags, None, None).is_err() || frames == 0 {
                            break;
                        }
                        let _ = cc.ReleaseBuffer(frames);
                    }
                }
                let peak = meter.GetPeakValue().unwrap_or(0.0);
                LEVEL.store(peak.to_bits(), Ordering::SeqCst);
                std::thread::sleep(std::time::Duration::from_millis(50));
            }
            if let Some(c) = &client {
                let _ = c.Stop();
            }
        }
    }

    pub fn wake_loop<F: Fn(String), E: Fn(String)>(my: u64, words: Vec<String>, min_conf: f64, on_hit: F, on_err: E) {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }
        let alive = || WAKE_GEN.load(Ordering::SeqCst) == my;
        let setup = || -> windows::core::Result<SpeechRecognizer> {
            let rec = SpeechRecognizer::new()?;
            let list: Vec<HSTRING> = words.iter().map(HSTRING::from).collect();
            let c = SpeechRecognitionListConstraint::Create(&windows_collections::IIterable::<HSTRING>::from(list))?;
            rec.Constraints()?.Append(&c.cast::<ISpeechRecognitionConstraint>()?)?;
            if let Ok(t) = rec.Timeouts() {
                let _ = t.SetInitialSilenceTimeout(TimeSpan { Duration: 8 * 10_000_000 });
                let _ = t.SetBabbleTimeout(TimeSpan { Duration: 4 * 10_000_000 });
                let _ = t.SetEndSilenceTimeout(TimeSpan { Duration: 4_000_000 });
            }
            let comp = rec.CompileConstraintsAsync()?.get()?;
            if comp.Status()? != SpeechRecognitionResultStatus::Success {
                return Err(windows::core::Error::from_hresult(windows::core::HRESULT(0x8004_5510u32 as i32)));
            }
            Ok(rec)
        };
        let mut rec = match setup() {
            Ok(r) => r,
            Err(e) => {
                on_err(format!("SETUP 0x{:08X} {}", e.code().0 as u32, e.message()));
                return;
            }
        };
        let mut fails = 0;
        while alive() {
            if WAKE_PAUSED.load(Ordering::SeqCst) {
                std::thread::sleep(std::time::Duration::from_millis(150));
                continue;
            }
            let res = rec.RecognizeAsync().and_then(|op| op.get());
            if !alive() {
                break;
            }
            match res {
                Ok(r) => {
                    fails = 0;
                    if r.Status().ok() != Some(SpeechRecognitionResultStatus::Success) {
                        continue;
                    }
                    let text = r.Text().map(|t| t.to_string()).unwrap_or_default();
                    let conf = r.RawConfidence().unwrap_or(0.0);
                    let level = r.Confidence().unwrap_or(SpeechRecognitionConfidence::Rejected);
                    if !text.is_empty() && level != SpeechRecognitionConfidence::Rejected && conf >= min_conf {
                        WAKE_PAUSED.store(true, Ordering::SeqCst);
                        on_hit(text);
                    }
                }
                Err(e) => {
                    fails += 1;
                    if fails == 3 {
                        on_err(format!("LISTEN 0x{:08X} {}", e.code().0 as u32, e.message()));
                    }
                    std::thread::sleep(std::time::Duration::from_secs(if fails > 3 { 10 } else { 1 }));
                    if let Ok(r) = setup() {
                        rec = r;
                    }
                }
            }
        }
    }
}

// ---------------------------------------------------------------- Mikrofone auflisten / einstellen
#[cfg(windows)]
pub use crate::extras::{mic_state, set_mic_device, set_mic_volume};

#[cfg(not(windows))]
pub fn mic_state() -> Option<MicState> {
    None
}
#[cfg(not(windows))]
pub fn set_mic_volume(_v: f32) -> bool {
    false
}
#[cfg(not(windows))]
pub fn set_mic_device(_id: &str) -> bool {
    false
}
