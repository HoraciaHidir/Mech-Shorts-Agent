# Contributing to Mech-Shorts-Agent

Contributions—especially new procedural mechanical/automotive SVG scenes and verified episode JSON specs—are very welcome!

## Adding a New Procedural Scene (`src/scenes/`)

1. Create `src/scenes/YourMechanismScene.tsx` using pure React + SVG primitives (no external stock images or unbundled assets).
2. Register your component in `SCENE_REGISTRY` inside `src/scenes/EpisodeComposition.tsx`.
3. Respect the **YouTube Shorts UI safe-zones** for `9:16` layouts (keep critical labels/callouts away from the right `>= 16%` and bottom `>= 18%` edges).
4. Support **State Lock** so the failure/cutaway geometry remains clear during the closing frame tail.

## Adding a New Episode Spec (`data/episodes/`)

1. Add a clean, valid JSON file under `data/episodes/<slug>.json`.
2. Ensure technical abbreviations and decimal numbers follow `scripts/tr_phonetics.py` rules so display subtitles and spoken TTS stay synchronized.

## Local Verification Before Opening a PR

```powershell
# 1. Seed starter episodeData.ts (gitignored) if not already present
Copy-Item src\generated\episodeData.example.ts src\generated\episodeData.ts

# 2. Run TypeScript check
npm run typecheck

# 3. Validate Python syntax
python -m py_compile scripts\*.py

# 4. Run zero-credit dry run against your episode spec
.\.venv\Scripts\python.exe scripts\build_video.py --spec data\episodes\puretech-1-2-islak-triger.json --dry-run
```

> **Note:** Never commit `.env`, `src/generated/episodeData.ts`, `data/topics_history.json`, `public/audio/`, `cache/`, `output/`, or rendered `.mp4`/`.wav`/`.mp3` binaries.
