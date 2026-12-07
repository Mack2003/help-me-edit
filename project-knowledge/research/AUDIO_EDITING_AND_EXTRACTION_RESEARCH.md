# Client-Side Audio Editing & Video Audio Extraction — Technical Research

> **Status:** Verified against installed workspace binaries (`@ffmpeg/core-mt@0.12.10`, `@ffmpeg/ffmpeg@0.12.15`, `mediabunny@1.66.5`, and browser Web Audio / WebCodecs APIs) on **2026-12-07**.
> **Core Constraint:** Zero server-side uploads. Every probe, DSP effect, transcode, merge, and video-to-audio extraction runs 100% on the user's device.

---

## 1. Taxonomy of Browser-Native Audio Editing Capabilities

Inspecting the actual compiled symbol table of `node_modules/@ffmpeg/core-mt/dist/umd/ffmpeg-core.wasm` plus browser Web Audio API (`AudioContext`, `OfflineAudioContext`, `BiquadFilterNode`, `DynamicsCompressorNode`, `GainNode`, `StereoPannerNode`) and `mediabunny@1.66.5` confirms six major families of non-destructive audio editing and production workflows feasible purely in the browser:

### A. Clip, Cut & Time-Domain Arrangement
1. **Start/End Range Trim (`-ss` / `-to` or `atrim`):** Frame/sample-accurate slicing of tracks with waveform range preview.
2. **Cut Out Middle Section / Silence Split (`atrim` + `concat=n=2:v=0:a=1`):** Remove an unwanted middle segment `[cutStartSec, cutEndSec]` (e.g., ads, mistakes, long pauses) and seamlessly rejoin the remaining outer segments.
3. **Concatenate / Join Multiple Clips (`concat=n=N:v=0:a=1`):** Merge multiple uploaded tracks or extracted video soundtracks sequentially into one continuous output file, normalizing sample rates/channels (`aresample`, `aformat`) cleanly so mismatched tracks join without pitch glitches.
4. **Multi-Track Mix / Layer (`amix=inputs=N:duration=longest:dropout_transition=2`):** Blend voice + background music or multiple tracks simultaneously with balanced gain.
5. **Time-Stretch Speed Control (`atempo`):** Adjust playback speed from `0.50×` to `2.00×` **preserving natural vocal/musical pitch** (chaining `atempo` filters handles extreme `0.25×–4.0×` ranges). *(Verified compiled in `ffmpeg-core.wasm`!)*
6. **Pitch Shift (`asetrate` + `aresample` + compensating `atempo`):** Shift musical key / vocal tone `-12` to `+12` semitones independently of tempo without external native libraries (`rubberband` is **not** compiled in upstream `ffmpeg-core-mt`, so `asetrate * 2^(semitones/12)` + `aresample` + `atempo / 2^(semitones/12)` is the clean zero-bloat deterministic WASM solution).
7. **Reverse Audio (`areverse`):** Reverse speech, cymbals, or sound effects cleanly. *(Note: `areverse` buffers the decoded stream in WASM memory, so keep enabled only for clip-length editing rather than multi-hour streams.)*

### B. Volume, Fades & Broadcast Loudness Normalization
1. **Gain / Volume Boost & Attenuate (`volume=<dB>dB`):** Clean digital trim `-24 dB` to `+24 dB`.
2. **Fade In & Fade Out (`afade=t=in:st=0:d=<n>:curve=<shape>`, `afade=t=out:...`):** Smooth exponential, quarter-sine (`qsin`), logarithmic, or linear ramps on entry/exit to eliminate abrupt clicks.
3. **EBU R128 True-Peak Loudness Normalization (`loudnorm=I=<LUFS>:TP=-1.5:LRA=11`):** Normalize tracks automatically to streaming (`-14 LUFS`), podcast/voice (`-16 LUFS`), or broadcast (`-23 LUFS`) targets. *(Verified compiled in `ffmpeg-core.wasm`!)*
4. **Dynamic Range Compression & True Limiter (`acompressor`, `alimiter`, `dynaudnorm`):** Even out quiet/loud speakers, tame transient peaks (`0 dBTP` ceiling), and boost perceived clarity without clipping.

### C. Tone Shaping, Equalization & Voice Restoration
1. **3-Band Musical EQ (`bass`, `equalizer=f=1000:t=q:w=1.0:g=<dB>`, `treble`):** Intuitive Low / Mid / High tone shaping (`-12` to `+12 dB`).
2. **Rumble & Hiss Shelving Filters (`highpass=f=80|120`, `lowpass=f=8000|12000`):** Remove wind rumble, desk thumps, AC hum below `80–120 Hz`, or harsh high-frequency hiss.
3. **Spectral Noise Reduction (`afftdn` / `anlmdn`):** Suppress steady fan, mic hiss, and room background noise (`afftdn=nf=-25` light / `-18` moderate). *(Both `afftdn` and `anlmdn` are compiled in `ffmpeg-core.wasm`!)*
4. **Automatic Silence Trimmer (`silenceremove`):** Strip dead-air silence from track start/end or collapse excessive long pauses (`stop_periods=-1:stop_duration=0.6:stop_threshold=-42dB`).
5. **Voice Presence / Speech Enhancer (`speechnorm` + `highpass` + `acompressor` + `equalizer`):** One-click Podcast / Clean Speech chain combining verified WASM filters.

### D. Stereo Imaging & Spatial Effects
1. **Channel Downmix / Expansion (`-ac 1` / `-ac 2`):** Convert stereo tracks to mono (halving voice file sizes) or ensure stereo compatibility.
2. **Stereo Width & Mid/Side Balance (`stereotools=mlev=...:slev=...` / narrow -> `0`, wide -> `2.0`):** Widen music mixes or focus stereo imagery.
3. **Echo & Reverb Ambience (`aecho=0.8:0.88:<delay>:<decay>`):** Add subtle room warmth, hall space, or slapback delay cleanly.

---

## 2. Browser Engine Comparison & Feasibility Matrix

| Capability / Stage | Best Engine in Client Browser | Why | Verified Limitation & Guard |
|---|---|---|---|
| **Live Non-Destructive Audio FX Preview** | **Native Web Audio API** (`AudioContext` + `MediaElementAudioSourceNode` + `BiquadFilterNode` + `DynamicsCompressorNode` + `GainNode` + `playbackRate`) | 0 KB overhead, real-time 0ms latency listening while dragging EQ, Gain, Speed, Rumble Cut, or Compressor sliders | Browser `MediaElementAudioSourceNode` only captures live playback; complex filters (`loudnorm`, `afftdn`, `silenceremove`, `cut-out`, `areverse`) are rendered accurately during export via FFmpeg.wasm |
| **Video Audio Track Inspection** | **`mediabunny` (`Input.getAudioTracks()`)** + WebCodecs | Reads MP4/WebM/MKV/MOV container track headers in milliseconds (<1 MB RAM) without downloading/booting 32 MB FFmpeg core | Returns codec (`aac`, `opus`, `mp3`, `flac`, `pcm`, `vorbis`, `ac3`), sample rate, channels, language so multi-track videos let user choose Track 1 / Track 2 |
| **Zero-Loss Direct Audio Demux (No Re-Encode)** | **`ffmpeg-core-mt` (`-vn -map 0:a:<idx> -c:a copy`)** when codec matches container | Preserves 100% original bitstream quality (e.g., AAC in MP4 -> `.m4a`, Opus in WebM -> `.opus`, MP3 -> `.mp3`) near disk speed | Only valid when **zero edits** are enabled AND track codec is container-compatible (fallback to transcode when edits enabled or codec mismatches target container) |
| **Full DSP Edit Graph + Transcoding + Join/Mix** | **Self-hosted `@ffmpeg/ffmpeg` (`/ffmpeg/{mt,st}`)** | Multi-threaded WASM (`crossOriginIsolated === true`) supports `-af`, `-filter_complex`, and MP3/Opus/WAV/FLAC/AAC/OGG encoders identically across Chrome, Edge, Firefox, Safari | Single bounded concurrency (`queue = 1`) + MEMFS cleanup (`deleteFile`) after every job + `ffmpeg.terminate()` on cancel |
| **Waveform Visualization & Duration Probe** | **Web Audio `decodeAudioData` (≤45 MB)** + `<audio>`/`<video>` metadata fallback | Instant peak array for trim/cut scrubbing | Files >45 MB skip eager PCM decode to prevent multi-hundred-MB RAM spikes, using synthetic timeline + element metadata safely |

---

## 3. Composable Modular Design (`PipelineStep` Fragments)

Rather than duplicating engine code across routes, audio & video extraction features are decomposed into reusable fragments under `src/lib/` + `src/features/audio/`:

1. **`src/lib/audio/audioEffects.ts`:** Declares `AudioEditPipelineConfig`, curated studio presets (`AUDIO_EDIT_PRESETS`), deterministic FFmpeg filter-chain builders (`buildAudioFilterChain`, `buildCutOutFilterComplex`, `buildJoinMixFilterComplex`), and `PipelineStep` factories.
2. **`src/lib/audio/audioExtractor.ts`:** Inspects video containers (`probeVideoAudioTracks` via `mediabunny`), determines zero-reencode stream-copy eligibility (`canStreamCopyAudioTrack`), and exposes a reusable `extractAudio` fragment consumed by both **Audio Extractor (`/audio-extractor`)** and mixed **Batch / Audio** pipelines.
3. **`src/lib/audio/webAudioPreview.ts`:** Isolated real-time Web Audio live filter preview chain shared by any component rendering `<AudioPreviewPlayer />`.
4. **UI Fragment Composition:** `/audio-extractor` directly reuses `AudioPreviewPlayer` (enhanced with interactive waveform Trim + Cut selection and Live FX toggle), `AudioSettingsPanel` / `AudioEditSections`, and `AudioProcessingEngine` — pairing Video Audio Track Selector + Audio Editor + Audio Exporter together cleanly.
