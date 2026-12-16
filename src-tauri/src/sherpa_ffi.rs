// Automatisch aus dem Crate sherpa-onnx-sys 1.13.8 (Apache-2.0, k2-fsa) uebernommen:

// gleiche Struktur-Layouts, aber die Funktionen werden zur Laufzeit aus der DLL geladen,

// damit das Programm auch ohne Sprachpaket startet.

#![allow(non_camel_case_types, non_snake_case, dead_code)]

use std::os::raw::{c_char, c_float, c_void};



#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct FeatureConfig {
    pub sample_rate: i32,
    pub feature_dim: i32,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct HomophoneReplacerConfig {
    pub dict_dir: *const c_char,
    pub lexicon: *const c_char,
    pub rule_fsts: *const c_char,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineTransducerModelConfig {
    pub encoder: *const c_char,
    pub decoder: *const c_char,
    pub joiner: *const c_char,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineParaformerModelConfig {
    pub model: *const c_char,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineNemoEncDecCtcModelConfig {
    pub model: *const c_char,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineWhisperModelConfig {
    pub encoder: *const c_char,
    pub decoder: *const c_char,
    pub language: *const c_char,
    pub task: *const c_char,
    pub tail_paddings: i32,
    pub enable_token_timestamps: i32,
    pub enable_segment_timestamps: i32,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineCanaryModelConfig {
    pub encoder: *const c_char,
    pub decoder: *const c_char,
    pub src_lang: *const c_char,
    pub tgt_lang: *const c_char,
    pub use_pnc: i32,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineFireRedAsrModelConfig {
    pub encoder: *const c_char,
    pub decoder: *const c_char,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineMoonshineModelConfig {
    pub preprocessor: *const c_char,
    pub encoder: *const c_char,
    pub uncached_decoder: *const c_char,
    pub cached_decoder: *const c_char,
    pub merged_decoder: *const c_char,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineTdnnModelConfig {
    pub model: *const c_char,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineLMConfig {
    pub model: *const c_char,
    pub scale: c_float,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineSenseVoiceModelConfig {
    pub model: *const c_char,
    pub language: *const c_char,
    pub use_itn: i32,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineDolphinModelConfig {
    pub model: *const c_char,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineZipformerCtcModelConfig {
    pub model: *const c_char,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineWenetCtcModelConfig {
    pub model: *const c_char,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineOmnilingualAsrCtcModelConfig {
    pub model: *const c_char,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineFunASRNanoModelConfig {
    pub encoder_adaptor: *const c_char,
    pub llm: *const c_char,
    pub embedding: *const c_char,
    pub tokenizer: *const c_char,
    pub system_prompt: *const c_char,
    pub user_prompt: *const c_char,
    pub max_new_tokens: i32,
    pub temperature: c_float,
    pub top_p: c_float,
    pub seed: i32,
    pub language: *const c_char,
    pub itn: i32,
    pub hotwords: *const c_char,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineMedAsrCtcModelConfig {
    pub model: *const c_char,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineFireRedAsrCtcModelConfig {
    pub model: *const c_char,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineQwen3ASRModelConfig {
    pub conv_frontend: *const c_char,
    pub encoder: *const c_char,
    pub decoder: *const c_char,
    pub tokenizer: *const c_char,
    pub max_total_len: i32,
    pub max_new_tokens: i32,
    pub temperature: c_float,
    pub top_p: c_float,
    pub seed: i32,
    pub hotwords: *const c_char,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineCohereTranscribeModelConfig {
    pub encoder: *const c_char,
    pub decoder: *const c_char,
    pub language: *const c_char,
    pub use_punct: i32,
    pub use_itn: i32,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineModelConfig {
    pub transducer: OfflineTransducerModelConfig,
    pub paraformer: OfflineParaformerModelConfig,
    pub nemo_ctc: OfflineNemoEncDecCtcModelConfig,
    pub whisper: OfflineWhisperModelConfig,
    pub tdnn: OfflineTdnnModelConfig,

    pub tokens: *const c_char,
    pub num_threads: i32,
    pub debug: i32,
    pub provider: *const c_char,
    pub model_type: *const c_char,
    pub modeling_unit: *const c_char,
    pub bpe_vocab: *const c_char,
    pub telespeech_ctc: *const c_char,

    pub sense_voice: OfflineSenseVoiceModelConfig,
    pub moonshine: OfflineMoonshineModelConfig,
    pub fire_red_asr: OfflineFireRedAsrModelConfig,
    pub dolphin: OfflineDolphinModelConfig,
    pub zipformer_ctc: OfflineZipformerCtcModelConfig,
    pub canary: OfflineCanaryModelConfig,
    pub wenet_ctc: OfflineWenetCtcModelConfig,
    pub omnilingual: OfflineOmnilingualAsrCtcModelConfig,
    pub medasr: OfflineMedAsrCtcModelConfig,
    pub funasr_nano: OfflineFunASRNanoModelConfig,
    pub fire_red_asr_ctc: OfflineFireRedAsrCtcModelConfig,
    pub qwen3_asr: OfflineQwen3ASRModelConfig,
    pub cohere_transcribe: OfflineCohereTranscribeModelConfig,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineRecognizerConfig {
    pub feat_config: FeatureConfig,
    pub model_config: OfflineModelConfig,
    pub lm_config: OfflineLMConfig,

    pub decoding_method: *const c_char,
    pub max_active_paths: i32,
    pub hotwords_file: *const c_char,
    pub hotwords_score: c_float,
    pub rule_fsts: *const c_char,
    pub rule_fars: *const c_char,
    pub blank_penalty: c_float,
    pub hr: HomophoneReplacerConfig,
}

#[repr(C)]
pub struct OfflineRecognizer {
    _private: [u8; 0],
}

#[repr(C)]
pub struct OfflineStream {
    _private: [u8; 0],
}

#[repr(C)]
pub struct SileroVadModelConfig {
    pub model: *const c_char,
    pub threshold: c_float,
    pub min_silence_duration: c_float,
    pub min_speech_duration: c_float,
    pub window_size: i32,
    pub max_speech_duration: c_float,
}

#[repr(C)]
pub struct TenVadModelConfig {
    pub model: *const c_char,
    pub threshold: c_float,
    pub min_silence_duration: c_float,
    pub min_speech_duration: c_float,
    pub window_size: i32,
    pub max_speech_duration: c_float,
}

#[repr(C)]
pub struct VadModelConfig {
    pub silero_vad: SileroVadModelConfig,
    pub sample_rate: i32,
    pub num_threads: i32,
    pub provider: *const c_char,
    pub debug: i32,
    pub ten_vad: TenVadModelConfig,
}

#[repr(C)]
pub struct CircularBuffer {
    _private: [u8; 0],
}

#[repr(C)]
pub struct SpeechSegment {
    pub start: i32,
    pub samples: *mut f32,
    pub n: i32,
}

#[repr(C)]
pub struct VoiceActivityDetector {
    _private: [u8; 0],
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineTtsVitsModelConfig {
    pub model: *const c_char,
    pub lexicon: *const c_char,
    pub tokens: *const c_char,
    pub data_dir: *const c_char,
    pub noise_scale: c_float,
    pub noise_scale_w: c_float,
    pub length_scale: c_float,
    pub dict_dir: *const c_char,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineTtsMatchaModelConfig {
    pub acoustic_model: *const c_char,
    pub vocoder: *const c_char,
    pub lexicon: *const c_char,
    pub tokens: *const c_char,
    pub data_dir: *const c_char,
    pub noise_scale: c_float,
    pub length_scale: c_float,
    pub dict_dir: *const c_char,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineTtsKokoroModelConfig {
    pub model: *const c_char,
    pub voices: *const c_char,
    pub tokens: *const c_char,
    pub data_dir: *const c_char,
    pub length_scale: c_float,
    pub dict_dir: *const c_char,
    pub lexicon: *const c_char,
    pub lang: *const c_char,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineTtsKittenModelConfig {
    pub model: *const c_char,
    pub voices: *const c_char,
    pub tokens: *const c_char,
    pub data_dir: *const c_char,
    pub length_scale: c_float,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineTtsZipvoiceModelConfig {
    pub tokens: *const c_char,
    pub encoder: *const c_char,
    pub decoder: *const c_char,
    pub vocoder: *const c_char,
    pub data_dir: *const c_char,
    pub lexicon: *const c_char,
    pub feat_scale: c_float,
    pub t_shift: c_float,
    pub target_rms: c_float,
    pub guidance_scale: c_float,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineTtsPocketModelConfig {
    pub lm_flow: *const c_char,
    pub lm_main: *const c_char,
    pub encoder: *const c_char,
    pub decoder: *const c_char,
    pub text_conditioner: *const c_char,
    pub vocab_json: *const c_char,
    pub token_scores_json: *const c_char,
    pub voice_embedding_cache_capacity: i32,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineTtsSupertonicModelConfig {
    pub duration_predictor: *const c_char,
    pub text_encoder: *const c_char,
    pub vector_estimator: *const c_char,
    pub vocoder: *const c_char,
    pub tts_json: *const c_char,
    pub unicode_indexer: *const c_char,
    pub voice_style: *const c_char,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineTtsModelConfig {
    pub vits: OfflineTtsVitsModelConfig,
    pub num_threads: i32,
    pub debug: i32,
    pub provider: *const c_char,
    pub matcha: OfflineTtsMatchaModelConfig,
    pub kokoro: OfflineTtsKokoroModelConfig,
    pub kitten: OfflineTtsKittenModelConfig,
    pub zipvoice: OfflineTtsZipvoiceModelConfig,
    pub pocket: OfflineTtsPocketModelConfig,
    pub supertonic: OfflineTtsSupertonicModelConfig,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct OfflineTtsConfig {
    pub model: OfflineTtsModelConfig,
    pub rule_fsts: *const c_char,
    pub max_num_sentences: i32,
    pub rule_fars: *const c_char,
    pub silence_scale: c_float,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct SherpaOnnxGeneratedAudio {
    pub samples: *const f32,
    pub n: i32,
    pub sample_rate: i32,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct SherpaOnnxGenerationConfig {
    pub silence_scale: c_float,
    pub speed: c_float,
    pub sid: i32,
    pub reference_audio: *const f32,
    pub reference_audio_len: i32,
    pub reference_sample_rate: i32,
    pub reference_text: *const c_char,
    pub num_steps: i32,
    pub extra: *const c_char,
}

pub type SherpaOnnxGeneratedAudioProgressCallbackWithArg =
    Option<unsafe extern "C" fn(samples: *const f32, n: i32, progress: c_float, arg: *mut c_void) -> i32>;

#[repr(C)]
pub struct SherpaOnnxOfflineTts {
    _private: [u8; 0],
}

pub struct Api {
    _lib: libloading::Library,
    pub SherpaOnnxCreateOfflineRecognizer: unsafe extern "C" fn(config: *const OfflineRecognizerConfig,) -> *const OfflineRecognizer,
    pub SherpaOnnxDestroyOfflineRecognizer: unsafe extern "C" fn(recognizer: *const OfflineRecognizer),
    pub SherpaOnnxCreateOfflineStream: unsafe extern "C" fn(recognizer: *const OfflineRecognizer,) -> *const OfflineStream,
    pub SherpaOnnxCreateOfflineStreamWithHotwords: unsafe extern "C" fn(recognizer: *const OfflineRecognizer, hotwords: *const c_char) -> *const OfflineStream,
    pub SherpaOnnxDestroyOfflineStream: unsafe extern "C" fn(stream: *const OfflineStream),
    pub SherpaOnnxAcceptWaveformOffline: unsafe extern "C" fn(stream: *const OfflineStream, sample_rate: i32, samples: *const f32, n: i32,),
    pub SherpaOnnxDecodeOfflineStream: unsafe extern "C" fn(recognizer: *const OfflineRecognizer, stream: *const OfflineStream,),
    pub SherpaOnnxGetOfflineStreamResultAsJson: unsafe extern "C" fn(stream: *const OfflineStream) -> *const c_char,
    pub SherpaOnnxDestroyOfflineStreamResultJson: unsafe extern "C" fn(s: *const c_char),
    pub SherpaOnnxCreateVoiceActivityDetector: unsafe extern "C" fn(config: *const VadModelConfig, buffer_size_in_seconds: c_float,) -> *const VoiceActivityDetector,
    pub SherpaOnnxDestroyVoiceActivityDetector: unsafe extern "C" fn(p: *const VoiceActivityDetector),
    pub SherpaOnnxVoiceActivityDetectorAcceptWaveform: unsafe extern "C" fn(p: *const VoiceActivityDetector, samples: *const f32, n: i32,),
    pub SherpaOnnxVoiceActivityDetectorEmpty: unsafe extern "C" fn(p: *const VoiceActivityDetector) -> i32,
    pub SherpaOnnxVoiceActivityDetectorDetected: unsafe extern "C" fn(p: *const VoiceActivityDetector) -> i32,
    pub SherpaOnnxVoiceActivityDetectorPop: unsafe extern "C" fn(p: *const VoiceActivityDetector),
    pub SherpaOnnxVoiceActivityDetectorFront: unsafe extern "C" fn(p: *const VoiceActivityDetector,) -> *const SpeechSegment,
    pub SherpaOnnxDestroySpeechSegment: unsafe extern "C" fn(p: *const SpeechSegment),
    pub SherpaOnnxVoiceActivityDetectorReset: unsafe extern "C" fn(p: *const VoiceActivityDetector),
    pub SherpaOnnxCreateOfflineTts: unsafe extern "C" fn(config: *const OfflineTtsConfig,) -> *const SherpaOnnxOfflineTts,
    pub SherpaOnnxDestroyOfflineTts: unsafe extern "C" fn(tts: *const SherpaOnnxOfflineTts),
    pub SherpaOnnxOfflineTtsGenerateWithConfig: unsafe extern "C" fn(tts: *const SherpaOnnxOfflineTts, text: *const c_char, config: *const SherpaOnnxGenerationConfig, callback: SherpaOnnxGeneratedAudioProgressCallbackWithArg, arg: *mut c_void) -> *const SherpaOnnxGeneratedAudio,
    pub SherpaOnnxDestroyOfflineTtsGeneratedAudio: unsafe extern "C" fn(p: *const SherpaOnnxGeneratedAudio),
}

impl Api {
    /// # Safety
    /// Die DLL muss eine sherpa-onnx-C-API in Version 1.13.x sein.
    pub unsafe fn load(lib: libloading::Library) -> Result<Self, libloading::Error> {
        let SherpaOnnxCreateOfflineRecognizer = *lib.get(b"SherpaOnnxCreateOfflineRecognizer\0")?;
        let SherpaOnnxDestroyOfflineRecognizer = *lib.get(b"SherpaOnnxDestroyOfflineRecognizer\0")?;
        let SherpaOnnxCreateOfflineStream = *lib.get(b"SherpaOnnxCreateOfflineStream\0")?;
        let SherpaOnnxCreateOfflineStreamWithHotwords = *lib.get(b"SherpaOnnxCreateOfflineStreamWithHotwords\0")?;
        let SherpaOnnxDestroyOfflineStream = *lib.get(b"SherpaOnnxDestroyOfflineStream\0")?;
        let SherpaOnnxAcceptWaveformOffline = *lib.get(b"SherpaOnnxAcceptWaveformOffline\0")?;
        let SherpaOnnxDecodeOfflineStream = *lib.get(b"SherpaOnnxDecodeOfflineStream\0")?;
        let SherpaOnnxGetOfflineStreamResultAsJson = *lib.get(b"SherpaOnnxGetOfflineStreamResultAsJson\0")?;
        let SherpaOnnxDestroyOfflineStreamResultJson = *lib.get(b"SherpaOnnxDestroyOfflineStreamResultJson\0")?;
        let SherpaOnnxCreateVoiceActivityDetector = *lib.get(b"SherpaOnnxCreateVoiceActivityDetector\0")?;
        let SherpaOnnxDestroyVoiceActivityDetector = *lib.get(b"SherpaOnnxDestroyVoiceActivityDetector\0")?;
        let SherpaOnnxVoiceActivityDetectorAcceptWaveform = *lib.get(b"SherpaOnnxVoiceActivityDetectorAcceptWaveform\0")?;
        let SherpaOnnxVoiceActivityDetectorEmpty = *lib.get(b"SherpaOnnxVoiceActivityDetectorEmpty\0")?;
        let SherpaOnnxVoiceActivityDetectorDetected = *lib.get(b"SherpaOnnxVoiceActivityDetectorDetected\0")?;
        let SherpaOnnxVoiceActivityDetectorPop = *lib.get(b"SherpaOnnxVoiceActivityDetectorPop\0")?;
        let SherpaOnnxVoiceActivityDetectorFront = *lib.get(b"SherpaOnnxVoiceActivityDetectorFront\0")?;
        let SherpaOnnxDestroySpeechSegment = *lib.get(b"SherpaOnnxDestroySpeechSegment\0")?;
        let SherpaOnnxVoiceActivityDetectorReset = *lib.get(b"SherpaOnnxVoiceActivityDetectorReset\0")?;
        let SherpaOnnxCreateOfflineTts = *lib.get(b"SherpaOnnxCreateOfflineTts\0")?;
        let SherpaOnnxDestroyOfflineTts = *lib.get(b"SherpaOnnxDestroyOfflineTts\0")?;
        let SherpaOnnxOfflineTtsGenerateWithConfig = *lib.get(b"SherpaOnnxOfflineTtsGenerateWithConfig\0")?;
        let SherpaOnnxDestroyOfflineTtsGeneratedAudio = *lib.get(b"SherpaOnnxDestroyOfflineTtsGeneratedAudio\0")?;
        Ok(Self { SherpaOnnxCreateOfflineRecognizer, SherpaOnnxDestroyOfflineRecognizer, SherpaOnnxCreateOfflineStream, SherpaOnnxCreateOfflineStreamWithHotwords, SherpaOnnxDestroyOfflineStream, SherpaOnnxAcceptWaveformOffline, SherpaOnnxDecodeOfflineStream, SherpaOnnxGetOfflineStreamResultAsJson, SherpaOnnxDestroyOfflineStreamResultJson, SherpaOnnxCreateVoiceActivityDetector, SherpaOnnxDestroyVoiceActivityDetector, SherpaOnnxVoiceActivityDetectorAcceptWaveform, SherpaOnnxVoiceActivityDetectorEmpty, SherpaOnnxVoiceActivityDetectorDetected, SherpaOnnxVoiceActivityDetectorPop, SherpaOnnxVoiceActivityDetectorFront, SherpaOnnxDestroySpeechSegment, SherpaOnnxVoiceActivityDetectorReset, SherpaOnnxCreateOfflineTts, SherpaOnnxDestroyOfflineTts, SherpaOnnxOfflineTtsGenerateWithConfig, SherpaOnnxDestroyOfflineTtsGeneratedAudio, _lib: lib })
    }
}
