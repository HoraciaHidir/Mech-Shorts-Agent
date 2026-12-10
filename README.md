🇬🇧 **English** | 🇹🇷 [Türkçe](README.tr.md)

# Mech-Shorts Agent (V5.1) — Autonomous Mechanical Engineering Video Pipeline

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Remotion](https://img.shields.io/badge/Remotion-V4-0B84F3?logo=react&logoColor=white)](package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](tsconfig.json)
[![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white)](requirements.txt)
[![Procedural Scenes](https://img.shields.io/badge/Procedural%20SVG%20Scenes-52-success)](#4-project-structure)
[![Episode Specs](https://img.shields.io/badge/Episode%20Specs-50-informational)](data/episodes)

A code-driven autonomous mechanical and automotive engineering video pipeline built with **React + SVG + Remotion V4** and **Python**. It renders 60fps dark-studio technical cutaway animations with word-level audio synchronization, phase-driven `DynamicCameraRig` + `ImpactCalloutCard` + **State Lock**, procedural mechanical SFX mixing, and full support for both **9:16 V5.1 Shorts (`1080×1920 @ 60fps`)** and **16:9 Long Documentaries (`1920×1080 @ 60fps`)**.

---

## 1. Pipeline Architecture

```mermaid
flowchart LR
    Spec["Episode JSON Spec (data/episodes/)"] --> Script["Script & Phonetics Engine (generate_script.py / tr_phonetics.py)"]
    Script --> Audio["TTS & Timestamps (tts.py / clean_retakes.py)"]
    Audio --> Mixer["Procedural SFX & Mix (generate_sfx.py / audio_mixer.py)"]
    Mixer --> Render["Remotion V4 Renderer (52 SVG Scenes)"]
    Render --> Output["MP4 (9:16 or 16:9) + thumbnail.png + subtitles.srt + aciklama.txt"]
```

---

## 2. Key Features

- **52 Procedural Mechanical & Automotive SVG Scenes (`src/scenes/`):** Zero stock footage — mathematical and kinematic SVG cutaways (Torsen differential, Desmodromic valves, Wankel epitrochoid, Dual-Mass Flywheel, 1.5 dCi Common-Rail injector, 1.2 PureTech wet timing belt, DSG DQ200 mechatronics, BMW N47 rear timing chain, oil foaming, multi-chapter 16:9 documentary views, and more) paired with **50 ready-to-render episode specs** (`data/episodes/`).
- **V5.1 Shorts Format (`1080×1920 @ 60fps`, 25–32s / 65–80 words):**
  - Concrete engine/transmission/failure hook rules + mandatory engagement closing prompt.
  - `DynamicCameraRig`: 0–3s hook zoom (`1.0→1.08`), failure focus zoom (`1.25–1.38`) + `0.25s` micro-shake + `ImpactCalloutCard` + **State Lock** holding the failure geometry at the end of the clip.
  - Procedural audio beds (`bg_tension_loop.wav` at `-22..-24 dB` + `sfx_whoosh.wav` / `sfx_alert_hit.wav` / `sfx_tick_mech.wav` at `-12..-15 dB`).
  - YouTube Shorts UI safe-zone enforcement (right margin `>= 16%`, bottom margin `>= 18%`).
  - Display-vs-Spoken phonetic mapping (`scripts/tr_phonetics.py`) keeping on-screen engineering numbers accurate (`1.2 PureTech`, `3.8 bar`, `14:1`) while guiding natural TTS pronunciation.
  - Dedicated close-up thumbnail renderer (`ThumbnailView`).
- **16:9 Long Documentary Format (`MechLongDoc`, `1920×1080 @ 60fps`):**
  - Enforced `0:00–0:08` cold-open engineering hook sequence validated by `scripts/generate_script.py`.
  - Chunked (`700–850` chars) SHA-256 WAV/JSON disk caching (`cache/`), sequential `1.5s` ElevenLabs requests, credit ceiling guards, and zero-credit `--dry-run` cost estimation.
  - Clean `subtitles.srt` export with burned subtitles disabled (`disable_burned_subtitles: true`).
- **BYO Voice (`--audio`) & Hardware Acceleration:** Align your own voice recording (`ses.m4a`) via `clean_retakes.py` + `faster-whisper` without spending TTS credits, and render via GPU (`h264_nvenc`) or CPU (`--crf 21`).
- **Antigravity Skill Ready:** Includes [.agents/skills/mech-shorts/SKILL.md](.agents/skills/mech-shorts/SKILL.md) for persistent agent rules.

---

## 3. Quick Start (Windows PowerShell)

```powershell
git clone https://github.com/HoraciaHidir/Mech-Shorts-Agent.git
cd Mech-Shorts-Agent
.\install.ps1
```

`install.ps1` automatically:
1. Seeds starter configs without overwriting existing files (`.env.example` → `.env`, `data/topics_history.example.json` → `data/topics_history.json`, `src/generated/episodeData.example.ts` → `src/generated/episodeData.ts`).
2. Installs the `mech-shorts` skill globally under `~/.gemini/config/skills/mech-shorts`.
3. Installs Node (`npm install`) and Python (`.venv` via `uv` or `venv`) dependencies, synthesizes local SFX assets, and runs `tsc --noEmit`.

### Environment Configuration (`.env`)

```env
ELEVENLABS_API_KEY=your_elevenlabs_api_key
ELEVENLABS_VOICE_ID=your_voice_id
ELEVENLABS_MODEL_ID=eleven_multilingual_v2
ELEVENLABS_STABILITY=0.35
ELEVENLABS_SIMILARITY_BOOST=0.80
ELEVENLABS_STYLE=0.38
ELEVENLABS_SPEAKER_BOOST=true
ELEVENLABS_SPEED=1.05
```

> **Note:** When using `--audio your_voice.m4a`, the ElevenLabs TTS step is skipped and `clean_retakes.py` + `faster-whisper` align your voice automatically. Optional Google Drive upload requires `GOOGLE_DRIVE_ROOT_FOLDER_ID` and `--upload-drive` (disabled by default).

### Usage Commands

```powershell
# 1. Zero-credit dry run (credit estimate + timeline validation + preview check)
.\.venv\Scripts\python.exe scripts\build_video.py --spec data\episodes\puretech-1-2-islak-triger.json --dry-run

# 2. Full local Short render (outputs MP4 + thumbnail.png + aciklama.txt under ./output/shorts/<Title>/)
.\.venv\Scripts\python.exe scripts\build_video.py --spec data\episodes\puretech-1-2-islak-triger.json --output-subdir shorts --crf 21 --audio-bitrate 128k

# 3. GPU-accelerated (NVENC) render
.\.venv\Scripts\python.exe scripts\build_video.py --spec data\episodes\dsg-dq200-mekatronik-ariza.json --output-subdir shorts

# 4. Bring-your-own-audio (--audio) + printable A4 teleprompter (--pdf)
.\.venv\Scripts\python.exe scripts\build_video.py --spec data\episodes\desmodromik-supap-sistemi.json --audio path\to\voice.m4a --pdf
```

---

## 4. Project Structure

```text
Mech-Shorts-Agent/
├── .agents/skills/mech-shorts/  # Persistent Antigravity skill rules
├── .github/                     # Issue & PR templates
├── data/
│   ├── episodes/                # 50 ready-to-render Shorts & 16:9 episode JSON specs
│   └── scripts/                 # 14 standalone engineering script templates
├── scripts/
│   ├── build_video.py           # End-to-end orchestrator (MP4 + thumbnail.png + aciklama.txt)
│   ├── generate_script.py       # Phonetics, V5 word/hook validator, and A4 teleprompter PDF
│   ├── tts.py                   # ElevenLabs /with-timestamps + SHA-256 chunk cache + .srt
│   ├── audio_mixer.py           # Audio bed & mechanical SFX mixer
│   ├── generate_sfx.py          # Procedural mechanical WAV synthesizer
│   ├── clean_retakes.py         # Human voice cleanup & Whisper alignment
│   └── tr_phonetics.py          # Turkish automotive/engineering pronunciation dictionary
└── src/
    ├── Root.tsx                 # Remotion compositions (MechShorts, MechLongDoc, MechThumbnail)
    ├── components/              # DynamicCameraRig, ImpactCalloutCard, DynamicSubtitles, BlueprintGrid
    ├── scenes/                  # 52 procedural SVG mechanical scenes + EpisodeComposition + ThumbnailView
    ├── types/episode.ts         # Shared EpisodeData TypeScript interfaces
    └── utils/loopTail.ts        # 42-frame seamless loop tail helper
```

---

## 5. Contributing & Security

- Want to add a new procedural SVG scene or episode spec? Check [CONTRIBUTING.md](CONTRIBUTING.md).
- For secret handling and security reporting, see [SECURITY.md](SECURITY.md).

## 6. License

Licensed under the [MIT License](LICENSE).

## 7. Author

**Ahmet Hıdır** — Mechanical Engineering Student · Automotive, HPDC & Engineering AI Tooling  
[Portfolio (`mrhidir.com.tr`)](https://mrhidir.com.tr) · [LinkedIn](https://www.linkedin.com/in/ahmet-hidir-1266a7262) · [GitHub (`@HoraciaHidir`)](https://github.com/HoraciaHidir)
