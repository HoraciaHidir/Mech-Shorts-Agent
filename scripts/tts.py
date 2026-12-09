#!/usr/bin/env python3
"""
Voiceover & Word-Level Timestamp Engine for Mechanical Shorts Pipeline.

Priority:
1. If ELEVENLABS_API_KEY is present and non-empty in .env / environment:
   Use ElevenLabs TTS (`eleven_multilingual_v2`) `/with-timestamps` endpoint
   to generate audio + character-level alignment converted into word timestamps.
2. Otherwise (fallback):
   Use free `edge-tts` (`tr-TR-AhmetNeural`) with `boundary="WordBoundary"`
   so the pipeline never deadlocks without paid API credentials.

Aligns synthesized word timestamps back onto `display` tokens in ./data/current_project.json
and computes exact frame-accurate scene and cue start/end timings at 60 FPS.
"""

from __future__ import annotations

import argparse
import asyncio
import base64
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
import time
import wave
from pathlib import Path
from typing import Any

import edge_tts
import requests
from dotenv import load_dotenv
from mutagen.mp3 import MP3

SCRIPT_DIR = Path(__file__).resolve().parent
ROOT_DIR = SCRIPT_DIR.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from generate_script import sanitize_filename  # noqa: E402
from generate_sfx import ensure_sfx_files, ensure_v51_audio_assets  # noqa: E402
from tr_phonetics import (  # noqa: E402
    align_spoken_events_to_display_tokens,
    normalize_automotive_tts_text,
    tokenize_automotive_display_and_spoken,
)
DEFAULT_PROJECT_PATH = ROOT_DIR / "data" / "current_project.json"
AUDIO_OUT_DIR = ROOT_DIR / "public" / "audio"
SRC_GENERATED_DIR = ROOT_DIR / "src" / "generated"

DEFAULT_ELEVENLABS_VOICE = "pNInz6obpgDQGcFmaJgB"
DEFAULT_LEGACY_VOICE = "jzK0wDIuG03kfMfWlvoa"
DEFAULT_LEGACY_MIN_CREDITS = 550
DEFAULT_ELEVENLABS_MODEL = "eleven_multilingual_v2"
DEFAULT_VOICE_SETTINGS: dict[str, Any] = {
    "stability": 0.35,
    "similarity_boost": 0.80,
    "style": 0.38,
    "use_speaker_boost": True,
    "speed": 1.05,
}
LEGACY_SHORTS_VOICE_SETTINGS: dict[str, Any] = {
    "stability": 0.30,
    "similarity_boost": 0.80,
    "style": 0.45,
    "use_speaker_boost": True,
    "speed": 1.04,
}
DEFAULT_EDGE_VOICE = "tr-TR-AhmetNeural"
CACHE_ROOT_DIR = ROOT_DIR / "cache"
MAX_LONG_CREDITS = 5200
TARGET_PART_MIN_CHARS = 700
TARGET_PART_MAX_CHARS = 850
HARD_PART_MAX_CHARS = 950
INTER_PART_GAP_SEC = 0.18
ELEVENLABS_REQUEST_DELAY_SEC = 1.5
LOOP_TAIL_SEC = 0.35  # 21 frames @ 60 FPS tight loop cut after final spoken word
SFX_VOLUME_DB_22 = 0.08  # ~ -22 dB (strictly non-intrusive under narration)
LOCK_CUE_RE = re.compile(r"(lock|clamp|brake|clash|impact|snap|latch|danger|service|warn)", re.IGNORECASE)


def _parse_bool_env(raw: str | None, fallback: bool) -> bool:
    if raw is None or not raw.strip():
        return fallback
    val = raw.strip().lower()
    if val in ("1", "true", "yes", "on"):
        return True
    if val in ("0", "false", "no", "off"):
        return False
    return fallback


def _parse_float_env(name: str, fallback: float) -> float:
    raw = os.getenv(name, "").strip()
    if not raw:
        return fallback
    return float(raw)


def resolve_elevenlabs_voice_settings(
    stability: float | None = None,
    similarity_boost: float | None = None,
    style: float | None = None,
    use_speaker_boost: bool | None = None,
    speed: float | None = None,
) -> dict[str, Any]:
    """Resolves ElevenLabs voice_settings with precedence: CLI flag > env var > V5.1 primary defaults."""
    return {
        "stability": round(
            stability if stability is not None else _parse_float_env("ELEVENLABS_STABILITY", DEFAULT_VOICE_SETTINGS["stability"]),
            3,
        ),
        "similarity_boost": round(
            similarity_boost
            if similarity_boost is not None
            else _parse_float_env("ELEVENLABS_SIMILARITY_BOOST", DEFAULT_VOICE_SETTINGS["similarity_boost"]),
            3,
        ),
        "style": round(
            style if style is not None else _parse_float_env("ELEVENLABS_STYLE", DEFAULT_VOICE_SETTINGS["style"]),
            3,
        ),
        "use_speaker_boost": (
            use_speaker_boost
            if use_speaker_boost is not None
            else _parse_bool_env(os.getenv("ELEVENLABS_SPEAKER_BOOST"), DEFAULT_VOICE_SETTINGS["use_speaker_boost"])
        ),
        "speed": round(
            speed if speed is not None else _parse_float_env("ELEVENLABS_SPEED", DEFAULT_VOICE_SETTINGS["speed"]),
            3,
        ),
    }


def fetch_elevenlabs_subscription_balance(api_key: str, timeout: int = 12) -> dict[str, Any]:
    """Queries GET /v1/user/subscription (0 credits) and returns remaining character balance."""
    url = "https://api.elevenlabs.io/v1/user/subscription"
    resp = requests.get(
        url,
        headers={"xi-api-key": api_key, "Accept": "application/json"},
        timeout=timeout,
    )
    if not resp.ok:
        detail = resp.text.strip()[:300]
        raise RuntimeError(f"HTTP {resp.status_code} ({resp.reason}): {detail}")
    data = resp.json()
    used = int(data.get("character_count", 0))
    limit = int(data.get("character_limit", 0))
    return {
        "status": str(data.get("status", "")),
        "tier": str(data.get("tier", "")),
        "character_count": used,
        "character_limit": limit,
        "remaining": max(0, limit - used),
    }


def resolve_elevenlabs_account_profile(
    is_landscape: bool,
    stability: float | None = None,
    similarity_boost: float | None = None,
    style: float | None = None,
    use_speaker_boost: bool | None = None,
    speed: float | None = None,
    disable_hybrid: bool = False,
    check_live_balance: bool = True,
) -> dict[str, Any]:
    """
    Hybrid Dual-Account routing rule:
    - 16:9 Long Videos: always route directly to primary 40,000-credit Starter account
      (ELEVENLABS_API_KEY + canli H050uCDB0RF0GQqWJGVr, stability=0.35, style=0.38, speed=1.05).
    - 9:16 Shorts Videos: if ELEVENLABS_HYBRID_SHORTS_ENABLED=true and ELEVENLABS_LEGACY_API_KEY is set,
      query live GET /v1/user/subscription balance. If remaining >= ELEVENLABS_LEGACY_MIN_CREDITS (550),
      use legacy account + jzK0wDIuG03kfMfWlvoa (stability=0.30, style=0.45, speed=1.04); otherwise (or on error)
      automatically switch to the primary 40,000-credit Starter account.
    """
    load_dotenv(ROOT_DIR / ".env")
    primary_settings = resolve_elevenlabs_voice_settings(
        stability=stability,
        similarity_boost=similarity_boost,
        style=style,
        use_speaker_boost=use_speaker_boost,
        speed=speed,
    )
    primary_profile = {
        "role": "primary",
        "label": "Primary Starter (canli)",
        "api_key": os.getenv("ELEVENLABS_API_KEY", "").strip(),
        "voice_id": os.getenv("ELEVENLABS_VOICE_ID", DEFAULT_ELEVENLABS_VOICE).strip() or DEFAULT_ELEVENLABS_VOICE,
        "voice_settings": primary_settings,
    }

    hybrid_enabled = _parse_bool_env(os.getenv("ELEVENLABS_HYBRID_SHORTS_ENABLED"), False) and (not disable_hybrid)
    legacy_key = os.getenv("ELEVENLABS_LEGACY_API_KEY", "").strip()
    legacy_voice = os.getenv("ELEVENLABS_LEGACY_VOICE_ID", "").strip() or DEFAULT_LEGACY_VOICE
    legacy_min_credits = int(round(_parse_float_env("ELEVENLABS_LEGACY_MIN_CREDITS", DEFAULT_LEGACY_MIN_CREDITS)))

    legacy_settings = {
        "stability": round(
            stability if stability is not None else _parse_float_env("ELEVENLABS_LEGACY_STABILITY", LEGACY_SHORTS_VOICE_SETTINGS["stability"]),
            3,
        ),
        "similarity_boost": round(
            similarity_boost
            if similarity_boost is not None
            else _parse_float_env("ELEVENLABS_LEGACY_SIMILARITY_BOOST", LEGACY_SHORTS_VOICE_SETTINGS["similarity_boost"]),
            3,
        ),
        "style": round(
            style if style is not None else _parse_float_env("ELEVENLABS_LEGACY_STYLE", LEGACY_SHORTS_VOICE_SETTINGS["style"]),
            3,
        ),
        "use_speaker_boost": (
            use_speaker_boost
            if use_speaker_boost is not None
            else LEGACY_SHORTS_VOICE_SETTINGS["use_speaker_boost"]
        ),
        "speed": round(
            speed if speed is not None else _parse_float_env("ELEVENLABS_LEGACY_SPEED", LEGACY_SHORTS_VOICE_SETTINGS["speed"]),
            3,
        ),
    }
    legacy_profile = {
        "role": "legacy",
        "label": "Legacy Shorts",
        "api_key": legacy_key,
        "voice_id": legacy_voice,
        "voice_settings": legacy_settings,
    }

    if is_landscape:
        return {
            "selected": primary_profile,
            "fallback": None,
            "legacy_min_credits": legacy_min_credits,
            "legacy_balance": None,
            "reason": "16:9 long video -> direct primary Starter account",
        }
    if not hybrid_enabled:
        return {
            "selected": primary_profile,
            "fallback": None,
            "legacy_min_credits": legacy_min_credits,
            "legacy_balance": None,
            "reason": "Hybrid Shorts routing disabled -> primary Starter account",
        }
    if not legacy_key:
        return {
            "selected": primary_profile,
            "fallback": None,
            "legacy_min_credits": legacy_min_credits,
            "legacy_balance": None,
            "reason": "ELEVENLABS_LEGACY_API_KEY missing -> primary Starter account",
        }
    if not check_live_balance:
        return {
            "selected": legacy_profile,
            "fallback": primary_profile if primary_profile["api_key"] else None,
            "legacy_min_credits": legacy_min_credits,
            "legacy_balance": None,
            "reason": "9:16 Shorts hybrid (live balance check deferred)",
        }

    try:
        bal = fetch_elevenlabs_subscription_balance(legacy_key)
    except Exception as exc:
        return {
            "selected": primary_profile,
            "fallback": None,
            "legacy_min_credits": legacy_min_credits,
            "legacy_balance": None,
            "reason": f"Legacy subscription query failed ({exc}) -> auto-switch to primary Starter account",
        }

    if bal["remaining"] >= legacy_min_credits:
        return {
            "selected": legacy_profile,
            "fallback": primary_profile if primary_profile["api_key"] else None,
            "legacy_min_credits": legacy_min_credits,
            "legacy_balance": bal,
            "reason": (
                f"9:16 Shorts hybrid -> Legacy account active "
                f"(remaining={bal['remaining']} >= min={legacy_min_credits}, voice={legacy_voice})"
            ),
        }

    return {
        "selected": primary_profile,
        "fallback": None,
        "legacy_min_credits": legacy_min_credits,
        "legacy_balance": bal,
        "reason": (
            f"Legacy credits below threshold (remaining={bal['remaining']} < min={legacy_min_credits}) "
            "-> auto-switch to primary Starter account"
        ),
    }


def build_elevenlabs_request_body(
    text: str,
    voice_settings: dict[str, Any] | None = None,
    model_id: str = DEFAULT_ELEVENLABS_MODEL,
) -> dict[str, Any]:
    return {
        "text": text,
        "model_id": model_id,
        "voice_settings": dict(voice_settings or resolve_elevenlabs_voice_settings()),
    }


def _clean_aligned_word(word_str: str) -> str:
    cleaned = re.sub(r"^[(\"\'\[\u2014–…-]+|[.,!?;:)\"\'\]\u2014–…-]+$", "", word_str)
    if not re.search(r"[a-zA-Z0-9çğıöşüÇĞİÖŞÜ]", cleaned):
        return ""
    return cleaned


def tr_upper(text: str) -> str:
    return text.replace("i", "İ").replace("ı", "I").upper()


def default_callout_tone(phase: str) -> str:
    p = (phase or "").lower()
    if p == "hook":
        return "cyan"
    if p in ("decision", "tradeoff"):
        return "amber"
    if p in ("danger", "warning"):
        return "danger"
    return "green"


def probe_mp3_duration_sec(mp3_path: Path) -> float:
    try:
        audio = MP3(str(mp3_path))
        if audio.info and audio.info.length > 0:
            return float(audio.info.length)
    except Exception:
        pass
    # Fallback via ffprobe (system PATH or local media_tools bundled ffprobe)
    ffprobe_bin = shutil.which("ffprobe")
    if not ffprobe_bin:
        from media_tools import find_ffmpeg_pair

        _, ffprobe_bin = find_ffmpeg_pair()
    res = subprocess.run(
        [
            ffprobe_bin,
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(mp3_path),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    return float(res.stdout.strip())


def _resolve_human_audio_source(project: dict[str, Any], explicit_audio: str | None = None) -> tuple[Path, Path] | None:
    """Locate human recording (explicit --audio, ./output/<YouTube Title>/ses.*, or ./output/*_<slug>/ses.*)."""
    from clean_retakes import AUDIO_EXTENSIONS, discover_shorts_audio

    yt_title = sanitize_filename(project.get("youtube_title") or project["title"])
    yt_dir = (ROOT_DIR / "output" / yt_title).resolve()

    if explicit_audio:
        p = Path(explicit_audio).resolve()
        if not p.is_file():
            raise FileNotFoundError(f"Insan sesi dosyasi bulunamadi: {p}")
        return p, (p.parent if p.parent.is_dir() else yt_dir)

    candidates: list[Path] = []
    if yt_dir.is_dir():
        candidates.append(yt_dir)
    out_root = ROOT_DIR / "output"
    slug = project.get("slug", "")
    if out_root.is_dir() and slug:
        for d in sorted(out_root.iterdir(), key=lambda x: x.name, reverse=True):
            if d.is_dir() and d.name.endswith(f"_{slug}"):
                candidates.append(d.resolve())

    for ep_dir in candidates:
        try:
            disc = discover_shorts_audio(ep_dir)
            parts = disc.get("parts") or []
            if parts:
                src = parts[0][1]
                if src.suffix.lower() in AUDIO_EXTENSIONS:
                    return src, ep_dir
        except FileNotFoundError:
            continue
    return None


def _align_human_words_dp(
    expected_words: list[str],
    whisper_words: list[dict[str, Any]],
    total_sec: float,
) -> list[dict[str, Any]]:
    """Align cleaner human Whisper word timings monotonically onto V4 expected_words."""
    from clean_retakes import canonicalize_tokens_with_map, normalize_tr, token_similarity

    n_exp = len(expected_words)
    if n_exp == 0:
        return []
    exp_norms = [normalize_tr(w) or w.lower() for w in expected_words]
    weights = [max(1, len(x)) for x in exp_norms]

    if not whisper_words:
        cursor = 0.0
        w_sum = max(1, sum(weights))
        out: list[dict[str, Any]] = []
        for raw_w, wt in zip(expected_words, weights):
            span = total_sec * (wt / w_sum)
            out.append({"word": raw_w, "start_ms": round(cursor * 1000, 1), "end_ms": round((cursor + span) * 1000, 1)})
            cursor += span
        return out

    canon_e, e_idx_map = canonicalize_tokens_with_map(exp_norms)
    canon_w, w_idx_map = canonicalize_tokens_with_map([str(w["word"]) for w in whisper_words])
    n, m = len(canon_e), len(canon_w)
    gap = -0.35
    dp = [[0.0] * (m + 1) for _ in range(n + 1)]
    bt = [[0] * (m + 1) for _ in range(n + 1)]
    for i in range(1, n + 1):
        dp[i][0] = dp[i - 1][0] + gap
        bt[i][0] = 1
    for j in range(1, m + 1):
        dp[0][j] = dp[0][j - 1] + gap
        bt[0][j] = 2
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            sim = token_similarity(canon_e[i - 1], canon_w[j - 1])
            diag = dp[i - 1][j - 1] + (sim if sim >= 0.48 else -0.55)
            up = dp[i - 1][j] + gap
            left = dp[i][j - 1] + gap
            if diag >= up and diag >= left:
                dp[i][j], bt[i][j] = diag, 0
            elif up >= left:
                dp[i][j], bt[i][j] = up, 1
            else:
                dp[i][j], bt[i][j] = left, 2

    pairs: list[tuple[int, int]] = []
    i, j = n, m
    while i > 0 or j > 0:
        move = bt[i][j]
        if i > 0 and j > 0 and move == 0:
            if token_similarity(canon_e[i - 1], canon_w[j - 1]) >= 0.48:
                pairs.append((i - 1, j - 1))
            i -= 1
            j -= 1
        elif i > 0 and (j == 0 or move == 1):
            i -= 1
        else:
            j -= 1
    pairs.reverse()

    slots: list[tuple[float, float] | None] = [None] * n_exp
    for ce_i, cw_j in pairs:
        e0 = e_idx_map[ce_i]
        e1 = e_idx_map[ce_i + 1] if ce_i + 1 < len(e_idx_map) else n_exp
        w0 = w_idx_map[cw_j]
        w1 = w_idx_map[cw_j + 1] if cw_j + 1 < len(w_idx_map) else len(whisper_words)
        st = float(whisper_words[w0]["start"])
        en = max(st + 0.04, float(whisper_words[w1 - 1]["end"]))
        sub_w = [max(1, weights[k]) for k in range(e0, e1)]
        tot_w = max(1, sum(sub_w))
        cur = st
        for off, wt in enumerate(sub_w):
            seg_d = (en - st) * (wt / tot_w)
            slots[e0 + off] = (cur, cur + seg_d)
            cur += seg_d

    # Fill any unmatched expected_words proportionally inside bounds
    t_min = max(0.0, min(0.25, float(whisper_words[0]["start"])))
    idx = 0
    while idx < n_exp:
        if slots[idx] is not None:
            idx += 1
            continue
        run_end = idx
        while run_end < n_exp and slots[run_end] is None:
            run_end += 1
        t0 = t_min if idx == 0 else slots[idx - 1][1]  # type: ignore[index]
        t1 = total_sec if run_end == n_exp else max(t0 + 0.04, slots[run_end][0])  # type: ignore[index]
        tot_w = max(1, sum(weights[idx:run_end]))
        cur = t0
        for k in range(idx, run_end):
            seg_d = max(0.02, t1 - t0) * (weights[k] / tot_w)
            slots[k] = (cur, cur + seg_d)
            cur += seg_d
        idx = run_end

    return [
        {
            "word": raw_w,
            "start_ms": round(st * 1000, 1),
            "end_ms": round(max(st + 0.04, en) * 1000, 1),
        }
        for raw_w, (st, en) in zip(expected_words, slots)  # type: ignore[misc]
    ]


def synthesize_human_recording(
    project: dict[str, Any],
    src_audio: Path,
    episode_dir: Path,
    out_mp3: Path,
    model_size: str = "small",
) -> tuple[list[dict[str, Any]], float, str, str]:
    """Run clean_retakes (auto-trim, retake cut, 0.55s->0.20s, -14 LUFS) & faster-whisper onto V4 timeline."""
    from clean_retakes import WhisperRunner, run_clean_retakes, tokenize_tr, transcribe_two_pass
    from media_tools import decode_audio_for_whisper, find_ffmpeg_pair

    episode_dir.mkdir(parents=True, exist_ok=True)
    clean_wav = episode_dir / "audio_clean.wav"
    if not clean_wav.is_file() or src_audio.stat().st_mtime > clean_wav.stat().st_mtime + 0.5:
        run_clean_retakes(
            episode_dir=episode_dir,
            slug=project["slug"],
            explicit_audio=str(src_audio),
            model_size=model_size,
        )

    ffmpeg_bin, _ = find_ffmpeg_pair()
    out_mp3.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [ffmpeg_bin, "-y", "-i", str(clean_wav), "-vn", "-c:a", "libmp3lame", "-q:a", "2", str(out_mp3)],
        capture_output=True,
        text=True,
        check=True,
    )
    dur_sec = probe_mp3_duration_sec(out_mp3)

    expected_words = [
        w
        for seg in project["segments"]
        for tok in seg["tokens"]
        for w in tok["tts_words"]
    ]
    script_toks = tokenize_tr(" ".join(expected_words))
    audio_16k = decode_audio_for_whisper(ffmpeg_bin, clean_wav)
    runner = WhisperRunner(model_size)
    whisper_words = transcribe_two_pass(
        runner=runner,
        audio_16k=audio_16k,
        total_sec=dur_sec,
        script_tokens=script_toks,
        skip_retake_words=True,
    )
    word_events = _align_human_words_dp(expected_words, whisper_words, dur_sec)
    return word_events, dur_sec, f"human:{src_audio.name} (clean_retakes+{model_size})", "insan-sesi"


def estimate_credit_multiplier(model_id: str) -> float:
    m = (model_id or "").lower()
    if "flash" in m or "turbo" in m:
        return 0.5
    return 1.0


def compute_part_cache_hash(
    tts_text: str,
    voice_id: str,
    model_id: str,
    voice_settings: dict[str, Any],
) -> str:
    canonical = json.dumps(
        {
            "tts_text": tts_text,
            "voice_id": voice_id,
            "model_id": model_id,
            "voice_settings": voice_settings,
        },
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def probe_wav_duration_sec(wav_path: Path) -> float:
    with wave.open(str(wav_path), "rb") as wf:
        frames = wf.getnframes()
        rate = wf.getframerate()
        return frames / float(rate or 44100)


def build_tts_parts(project: dict[str, Any]) -> list[dict[str, Any]]:
    """
    Partition project segments into TTS synthesis parts averaging ~45-60s / 700-850 chars.
    Respects explicit `part` keys if provided on segments; otherwise greedily groups consecutive
    segments cleanly at segment boundaries.
    """
    segments = project.get("segments", [])
    if not segments:
        return []

    has_explicit_part = any(seg.get("part") is not None for seg in segments)
    grouped: list[list[dict[str, Any]]] = []

    if has_explicit_part:
        cur_key: Any = object()
        for seg in segments:
            pkey = seg.get("part")
            if pkey is None or pkey != cur_key:
                grouped.append([seg])
                cur_key = pkey
            else:
                grouped[-1].append(seg)
    else:
        cur_group: list[dict[str, Any]] = []
        cur_chars = 0
        for seg in segments:
            seg_text = str(seg.get("tts_text") or "").strip()
            seg_len = len(seg_text)
            if not cur_group:
                cur_group = [seg]
                cur_chars = seg_len
            elif cur_chars + 1 + seg_len <= TARGET_PART_MAX_CHARS or cur_chars < 420 and cur_chars + 1 + seg_len <= HARD_PART_MAX_CHARS:
                cur_group.append(seg)
                cur_chars += 1 + seg_len
            else:
                grouped.append(cur_group)
                cur_group = [seg]
                cur_chars = seg_len
            if cur_chars >= TARGET_PART_MIN_CHARS:
                grouped.append(cur_group)
                cur_group = []
                cur_chars = 0
        if cur_group:
            grouped.append(cur_group)

    parts: list[dict[str, Any]] = []
    for idx, grp in enumerate(grouped, start=1):
        raw_part_tts = " ".join(str(s.get("tts_text") or s.get("display_text") or "").strip() for s in grp if str(s.get("tts_text") or s.get("display_text") or "").strip())
        part_tts = normalize_automotive_tts_text(raw_part_tts)
        part_words: list[str] = []
        for s in grp:
            for tok in s.get("tokens", []):
                if tok.get("tts_words"):
                    part_words.extend(tok["tts_words"])
                elif tok.get("display"):
                    _, spk, _ = tokenize_automotive_display_and_spoken(str(tok["display"]), 0)
                    part_words.extend(spk)
        parts.append(
            {
                "part_index": idx,
                "segment_ids": [s["id"] for s in grp],
                "tts_text": part_tts,
                "char_count": len(part_tts),
                "word_count": len(part_words),
                "expected_words": part_words,
            }
        )
    return parts


def _estimate_dry_run_part_events(expected_words: list[str], char_count: int, speed: float) -> tuple[list[dict[str, Any]], float]:
    cps = 14.8 * max(0.75, min(1.35, float(speed or 1.05) / 1.05))
    est_sec = max(1.5, char_count / cps)
    weights = [max(2, len(w)) for w in expected_words]
    w_sum = max(1, sum(weights))
    cursor = 0.08
    speak_span = max(0.8, est_sec - 0.16)
    events: list[dict[str, Any]] = []
    for w, wt in zip(expected_words, weights):
        dur = speak_span * (wt / w_sum)
        events.append(
            {
                "word": w,
                "start_ms": round(cursor * 1000.0, 1),
                "end_ms": round((cursor + dur) * 1000.0, 1),
            }
        )
        cursor += dur
    return events, round(est_sec, 3)


def _format_srt_ms(ms: float) -> str:
    clamped = max(0, int(round(ms)))
    hrs, rem = divmod(clamped, 3_600_000)
    mins, rem = divmod(rem, 60_000)
    secs, millis = divmod(rem, 1000)
    return f"{hrs:02d}:{mins:02d}:{secs:02d},{millis:03d}"


def _wrap_srt_two_lines(words: list[str], max_line_chars: int = 42) -> str:
    text = " ".join(words)
    if len(text) <= max_line_chars:
        return text
    best_split = max(1, len(words) // 2)
    best_diff = 10_000
    for i in range(1, len(words)):
        l1 = " ".join(words[:i])
        l2 = " ".join(words[i:])
        if len(l1) <= max_line_chars and len(l2) <= max_line_chars:
            diff = abs(len(l1) - len(l2))
            if diff < best_diff:
                best_diff = diff
                best_split = i
    return " ".join(words[:best_split]) + "\n" + " ".join(words[best_split:])


def write_srt_subtitles(project: dict[str, Any], out_srt: Path) -> Path:
    """Writes standard YouTube Studio-ready UTF-8 .srt captions from aligned word/token timings."""
    out_srt.parent.mkdir(parents=True, exist_ok=True)
    tokens = project.get("timeline", {}).get("tokens") or []
    cues: list[dict[str, Any]] = []
    cur: list[dict[str, Any]] = []
    cur_chars = 0

    def flush_cur() -> None:
        nonlocal cur, cur_chars
        if not cur:
            return
        words = [re.sub(r"\s*[—…]+\s*", " ", str(t["display"])).strip() for t in cur]
        words = [w for w in words if w]
        if words:
            cues.append(
                {
                    "start_ms": float(cur[0]["start_ms"]),
                    "end_ms": float(cur[-1]["end_ms"]),
                    "words": words,
                }
            )
        cur = []
        cur_chars = 0

    for tok in tokens:
        disp = str(tok.get("display") or "").strip()
        if not disp:
            continue
        seg_changed = bool(cur and cur[-1]["segment_id"] != tok["segment_id"])
        next_chars = cur_chars + (1 if cur else 0) + len(disp)
        if seg_changed or (cur and (len(cur) >= 11 or next_chars > 78)):
            flush_cur()
        cur.append(tok)
        cur_chars += (1 if len(cur) > 1 else 0) + len(disp)
        if len(cur) >= 5 and disp.endswith((".", "!", "?")):
            flush_cur()
        elif len(cur) >= 7 and disp.endswith((",", ";", ":")):
            flush_cur()
    flush_cur()

    # Merge orphan 1-word cue if needed & enforce strict non-overlapping timings
    for i in range(len(cues) - 1, 0, -1):
        if len(cues[i]["words"]) == 1 and len(cues[i - 1]["words"]) < 12:
            cues[i - 1]["words"].extend(cues[i]["words"])
            cues[i - 1]["end_ms"] = max(cues[i - 1]["end_ms"], cues[i]["end_ms"])
            cues.pop(i)

    lines: list[str] = []
    for idx, cue in enumerate(cues, start=1):
        st = max(0.0, cue["start_ms"])
        en = max(st + 650.0, cue["end_ms"])
        if idx < len(cues):
            next_st = float(cues[idx]["start_ms"])
            if next_st > st + 250.0:
                en = min(en, next_st - 10.0)
        lines.append(str(idx))
        lines.append(f"{_format_srt_ms(st)} --> {_format_srt_ms(en)}")
        lines.append(_wrap_srt_two_lines(cue["words"]))
        lines.append("")

    out_srt.write_text("\n".join(lines), encoding="utf-8")
    return out_srt


def _sync_part_from_drive(folder_title: str, short_hash: str, dst_wav: Path, dst_json: Path) -> bool:
    """Best-effort lookup in Google Drive anti/<YouTube Title>/cache/ for matching hash .wav/.json."""
    try:
        from upload_drive import DEFAULT_DRIVE_ROOT_ID, ensure_drive_subfolder, _gdrive_exe, _run_json

        ep_fid = ensure_drive_subfolder(DEFAULT_DRIVE_ROOT_ID, folder_title)
        cache_fid = ensure_drive_subfolder(ep_fid, "cache")
        items = _run_json([_gdrive_exe(), "readonly", "ls", cache_fid, "--json"])
        wav_item = next((x for x in items if x.get("name", "").endswith(f"_{short_hash}.wav")), None)
        json_item = next((x for x in items if x.get("name", "").endswith(f"_{short_hash}.json")), None)
        if not wav_item or not json_item:
            return False
        dst_wav.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run([_gdrive_exe(), "readonly", "download", str(wav_item["id"]), "--out", str(dst_wav)], check=True)
        subprocess.run([_gdrive_exe(), "readonly", "download", str(json_item["id"]), "--out", str(dst_json)], check=True)
        return dst_wav.is_file() and dst_json.is_file()
    except Exception as exc:
        print(f"[tts] Note: Drive cache lookup skipped ({exc})", file=sys.stderr)
        return False


def _upload_part_to_drive(folder_title: str, wav_path: Path, json_path: Path) -> None:
    try:
        from upload_drive import DEFAULT_DRIVE_ROOT_ID, ensure_drive_subfolder, upload_or_update_file

        ep_fid = ensure_drive_subfolder(DEFAULT_DRIVE_ROOT_ID, folder_title)
        cache_fid = ensure_drive_subfolder(ep_fid, "cache")
        upload_or_update_file(wav_path, cache_fid)
        upload_or_update_file(json_path, cache_fid)
    except Exception as exc:
        print(f"[tts] Warning: Drive cache upload failed for {wav_path.name} ({exc})", file=sys.stderr)


def _concat_wav_parts_to_mp3(part_wavs: list[Path], out_mp3: Path, combined_wav: Path, gap_sec: float = INTER_PART_GAP_SEC) -> float:
    from media_tools import find_ffmpeg_pair

    ffmpeg_bin, _ = find_ffmpeg_pair()
    combined_wav.parent.mkdir(parents=True, exist_ok=True)
    out_mp3.parent.mkdir(parents=True, exist_ok=True)

    if len(part_wavs) == 1:
        shutil.copy2(part_wavs[0], combined_wav)
    else:
        gap_wav = combined_wav.parent / "_silence_gap.wav"
        subprocess.run(
            [
                ffmpeg_bin,
                "-y",
                "-f",
                "lavfi",
                "-i",
                "anullsrc=r=44100:cl=mono",
                "-t",
                f"{gap_sec:.3f}",
                "-c:a",
                "pcm_s16le",
                str(gap_wav),
            ],
            capture_output=True,
            text=True,
            check=True,
        )
        list_txt = combined_wav.parent / "_concat_parts.txt"
        entries: list[str] = []
        for idx, pw in enumerate(part_wavs):
            safe_pw = pw.resolve().as_posix().replace("'", "'\\''")
            entries.append(f"file '{safe_pw}'")
            if idx + 1 < len(part_wavs):
                safe_gap = gap_wav.resolve().as_posix().replace("'", "'\\''")
                entries.append(f"file '{safe_gap}'")
        list_txt.write_text("\n".join(entries) + "\n", encoding="utf-8")
        subprocess.run(
            [
                ffmpeg_bin,
                "-y",
                "-f",
                "concat",
                "-safe",
                "0",
                "-i",
                str(list_txt),
                "-c:a",
                "pcm_s16le",
                "-ar",
                "44100",
                "-ac",
                "1",
                str(combined_wav),
            ],
            capture_output=True,
            text=True,
            check=True,
        )

    subprocess.run(
        [ffmpeg_bin, "-y", "-i", str(combined_wav), "-vn", "-c:a", "libmp3lame", "-q:a", "2", str(out_mp3)],
        capture_output=True,
        text=True,
        check=True,
    )
    return probe_wav_duration_sec(combined_wav)


def synthesize_chunked_cached(
    project: dict[str, Any],
    out_mp3: Path,
    api_key: str,
    voice_id: str,
    voice_settings: dict[str, Any],
    model_id: str,
    max_credits: int = MAX_LONG_CREDITS,
    dry_run: bool = False,
    drive_cache: bool = False,
    edge_rate: str = "+14%",
    allow_edge_fallback: bool = False,
    request_delay_sec: float = ELEVENLABS_REQUEST_DELAY_SEC,
) -> tuple[list[dict[str, Any]], float, str, str, dict[str, Any]]:
    """
    Splits script into 45-60s / 700-850 char parts, checks SHA-256 WAV/JSON cache (local + optional Drive),
    enforces pre-flight credit ceiling BEFORE any ElevenLabs API request, and stitches cached parts.
    """
    from media_tools import find_ffmpeg_pair

    slug = project["slug"]
    yt_title = sanitize_filename(project.get("youtube_title") or project["title"])
    cache_dir = CACHE_ROOT_DIR / slug
    cache_dir.mkdir(parents=True, exist_ok=True)

    parts = build_tts_parts(project)
    credit_mult = estimate_credit_multiplier(model_id)
    total_chars = sum(p["char_count"] for p in parts)
    total_credits = int(math.ceil(total_chars * credit_mult))

    plan_rows: list[dict[str, Any]] = []
    uncached_chars = 0

    for p in parts:
        p_idx = p["part_index"]
        full_sha = compute_part_cache_hash(p["tts_text"], voice_id, model_id, voice_settings)
        short_hash = full_sha[:16]
        wav_path = cache_dir / f"part_{p_idx:02d}_{short_hash}.wav"
        json_path = cache_dir / f"part_{p_idx:02d}_{short_hash}.json"

        hit = wav_path.is_file() and json_path.is_file()
        if not hit:
            # Check moved-part hash reuse inside same project cache
            alt_wavs = sorted(cache_dir.glob(f"part_*_{short_hash}.wav"))
            alt_jsons = sorted(cache_dir.glob(f"part_*_{short_hash}.json"))
            if alt_wavs and alt_jsons:
                shutil.copy2(alt_wavs[0], wav_path)
                shutil.copy2(alt_jsons[0], json_path)
                hit = True
        if not hit and drive_cache and not dry_run:
            hit = _sync_part_from_drive(yt_title, short_hash, wav_path, json_path)

        est_sec = round(p["char_count"] / (14.8 * max(0.75, float(voice_settings.get("speed", 1.05)) / 1.05)), 2)
        part_credits = int(math.ceil(p["char_count"] * credit_mult))
        if not hit:
            uncached_chars += p["char_count"]

        plan_rows.append(
            {
                **p,
                "sha256": full_sha,
                "short_hash": short_hash,
                "wav_path": wav_path,
                "json_path": json_path,
                "cache_hit": hit,
                "estimated_credits": part_credits,
                "estimated_sec": est_sec,
            }
        )

    uncached_credits = int(math.ceil(uncached_chars * credit_mult))
    print("\n================ [TTS COST & CACHE PLAN] ================")
    print(f"Proje       : {yt_title} ({slug})")
    print(f"Model/Ses   : {model_id} (x{credit_mult:.1f} kredi/karakter) | Voice={voice_id}")
    print(f"Bolum Sayisi: {len(plan_rows)} | Toplam Karakter: {total_chars} | Toplam Kredi: {total_credits} / {max_credits}")
    print(f"Onbellek    : {'HIT' if uncached_credits == 0 else f'Eksik {uncached_credits} kredi sentezlenecek'}")
    for row in plan_rows:
        status = "CACHE_HIT" if row["cache_hit"] else "API_MISS "
        print(
            f"  Part {row['part_index']:02d} [{status}] | segs={','.join(row['segment_ids'])} | "
            f"words={row['word_count']:3d} | chars={row['char_count']:3d} | "
            f"credits={row['estimated_credits']:4d} | ~{row['estimated_sec']:4.1f}s | sha={row['short_hash']}"
        )
    print("=========================================================\n")

    if total_credits > max_credits:
        raise ValueError(
            f"Kredi limiti asildi: toplam maliyet {total_credits} kredi ({total_chars} karakter) > ust limit {max_credits} kredi! "
            f"ElevenLabs API istegi ATILMADI. Lutfen metni en az {total_credits - max_credits} kredi kisaltin."
        )

    if dry_run:
        combined_events: list[dict[str, Any]] = []
        cursor_sec = 0.0
        for i, row in enumerate(plan_rows):
            if row["cache_hit"]:
                cached_meta = json.loads(row["json_path"].read_text(encoding="utf-8"))
                part_dur = float(cached_meta["duration_sec"])
                part_evs = cached_meta["word_events"]
            else:
                part_evs, part_dur = _estimate_dry_run_part_events(
                    row["expected_words"],
                    row["char_count"],
                    float(voice_settings.get("speed", 1.05)),
                )
            offset_ms = cursor_sec * 1000.0
            for ev in part_evs:
                combined_events.append(
                    {
                        "word": ev["word"],
                        "start_ms": round(ev["start_ms"] + offset_ms, 1),
                        "end_ms": round(ev["end_ms"] + offset_ms, 1),
                    }
                )
            cursor_sec += part_dur + (INTER_PART_GAP_SEC if i + 1 < len(plan_rows) else 0.0)
        summary = {
            "dry_run": True,
            "parts": len(plan_rows),
            "total_chars": total_chars,
            "total_credits": total_credits,
            "uncached_credits": uncached_credits,
            "estimated_duration_sec": round(cursor_sec, 3),
        }
        return combined_events, round(cursor_sec, 3), f"dry-run:{model_id}", voice_id, summary

    # Sequential-only synthesis (no parallel API calls; respects Free-tier concurrency limit)
    ffmpeg_bin, _ = find_ffmpeg_pair()
    part_wavs: list[Path] = []
    combined_events = []
    cursor_sec = 0.0
    if not api_key and not allow_edge_fallback:
        raise RuntimeError(
            "ELEVENLABS_API_KEY bulunamadi ve edge-tts sessiz yedeği devre disi birakildi (--allow-edge-fallback verilmedikce sentez durdurulur)."
        )
    used_engine = f"elevenlabs:{model_id}" if api_key else "edge-tts"
    used_voice = voice_id if api_key else DEFAULT_EDGE_VOICE
    api_calls_made = 0

    for i, row in enumerate(plan_rows):
        wav_path: Path = row["wav_path"]
        json_path: Path = row["json_path"]

        if row["cache_hit"]:
            cached_meta = json.loads(json_path.read_text(encoding="utf-8"))
            part_events = cached_meta["word_events"]
            part_dur = probe_wav_duration_sec(wav_path)
            print(f"[tts] Part {row['part_index']:02d} loaded from SHA-256 cache ({wav_path.name}, {part_dur:.2f}s)")
        else:
            tmp_mp3 = cache_dir / f"_tmp_part_{row['part_index']:02d}.mp3"
            if api_key:
                if api_calls_made > 0 and request_delay_sec > 0:
                    print(f"[tts] Sequential throttle: sleeping {request_delay_sec:.1f}s before ElevenLabs Part {row['part_index']:02d}...")
                    time.sleep(request_delay_sec)
                part_events, _ = synthesize_elevenlabs(
                    row["tts_text"],
                    tmp_mp3,
                    api_key,
                    voice_id,
                    voice_settings=voice_settings,
                    model_id=model_id,
                )
                api_calls_made += 1
            else:
                part_events, _ = synthesize_edge_tts(row["tts_text"], tmp_mp3, DEFAULT_EDGE_VOICE, edge_rate)
                used_engine = "edge-tts"
                used_voice = DEFAULT_EDGE_VOICE

            subprocess.run(
                [
                    ffmpeg_bin,
                    "-y",
                    "-i",
                    str(tmp_mp3),
                    "-vn",
                    "-c:a",
                    "pcm_s16le",
                    "-ar",
                    "44100",
                    "-ac",
                    "1",
                    str(wav_path),
                ],
                capture_output=True,
                text=True,
                check=True,
            )
            tmp_mp3.unlink(missing_ok=True)
            part_dur = probe_wav_duration_sec(wav_path)
            part_meta = {
                "part_index": row["part_index"],
                "segment_ids": row["segment_ids"],
                "engine": used_engine,
                "sha256": row["sha256"],
                "short_hash": row["short_hash"],
                "char_count": row["char_count"],
                "word_count": row["word_count"],
                "estimated_credits": row["estimated_credits"],
                "duration_sec": round(part_dur, 4),
                "voice_id": used_voice,
                "model_id": model_id,
                "voice_settings": voice_settings,
                "tts_text": row["tts_text"],
                "word_events": part_events,
            }
            json_path.write_text(json.dumps(part_meta, ensure_ascii=False, indent=2), encoding="utf-8")
            print(f"[tts] Part {row['part_index']:02d} synthesized & cached -> {wav_path.name} ({part_dur:.2f}s)")
            if drive_cache:
                _upload_part_to_drive(yt_title, wav_path, json_path)

        offset_ms = cursor_sec * 1000.0
        for ev in part_events:
            combined_events.append(
                {
                    "word": ev["word"],
                    "start_ms": round(ev["start_ms"] + offset_ms, 1),
                    "end_ms": round(ev["end_ms"] + offset_ms, 1),
                }
            )
        part_wavs.append(wav_path)
        cursor_sec += part_dur + (INTER_PART_GAP_SEC if i + 1 < len(plan_rows) else 0.0)

    combined_wav = cache_dir / f"{slug}_full.wav"
    total_dur = _concat_wav_parts_to_mp3(part_wavs, out_mp3, combined_wav, gap_sec=INTER_PART_GAP_SEC)
    manifest = {
        "slug": slug,
        "youtube_title": yt_title,
        "total_chars": total_chars,
        "total_credits": total_credits,
        "duration_sec": round(total_dur, 3),
        "parts": [
            {
                "part_index": r["part_index"],
                "wav": r["wav_path"].name,
                "json": r["json_path"].name,
                "sha256": r["sha256"],
                "chars": r["char_count"],
                "credits": r["estimated_credits"],
            }
            for r in plan_rows
        ],
    }
    (cache_dir / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    summary = {
        "dry_run": False,
        "parts": len(plan_rows),
        "total_chars": total_chars,
        "total_credits": total_credits,
        "uncached_credits": uncached_credits,
        "duration_sec": round(total_dur, 3),
    }
    return combined_events, total_dur, used_engine, used_voice, summary


def normalize_word(w: str) -> str:
    return re.sub(r"[^a-zA-Z0-9çğıöşüÇĞİÖŞÜ]", "", w).lower()


def synthesize_elevenlabs(
    text: str,
    out_mp3: Path,
    api_key: str,
    voice_id: str,
    voice_settings: dict[str, Any] | None = None,
    model_id: str = DEFAULT_ELEVENLABS_MODEL,
) -> tuple[list[dict[str, Any]], float]:
    spoken_text = normalize_automotive_tts_text(text)
    url = f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}/with-timestamps"
    headers = {
        "xi-api-key": api_key,
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    body = build_elevenlabs_request_body(text=spoken_text, voice_settings=voice_settings, model_id=model_id)
    resp = requests.post(url, headers=headers, json=body, timeout=90)
    if not resp.ok:
        detail = resp.text.strip()[:500]
        raise RuntimeError(f"ElevenLabs HTTP {resp.status_code} ({resp.reason}): {detail}")
    data = resp.json()

    audio_bytes = base64.b64decode(data["audio_base64"])
    out_mp3.parent.mkdir(parents=True, exist_ok=True)
    out_mp3.write_bytes(audio_bytes)

    alignment = data.get("alignment") or data.get("normalized_alignment") or {}
    chars = alignment.get("characters", [])
    starts = alignment.get("character_start_times_seconds", [])
    ends = alignment.get("character_end_times_seconds", [])

    word_events: list[dict[str, Any]] = []
    cur_chars: list[str] = []
    cur_start: float | None = None
    cur_end: float | None = None

    for ch, st, en in zip(chars, starts, ends):
        if ch.isspace() or ch in ("\u2014", "\u2013"):
            if cur_chars and cur_start is not None and cur_end is not None:
                cleaned = _clean_aligned_word("".join(cur_chars))
                if cleaned:
                    word_events.append(
                        {
                            "word": cleaned,
                            "start_ms": round(cur_start * 1000, 1),
                            "end_ms": round(cur_end * 1000, 1),
                        }
                    )
            cur_chars = []
            cur_start = None
            cur_end = None
        else:
            if cur_start is None:
                cur_start = st
            cur_chars.append(ch)
            cur_end = en

    if cur_chars and cur_start is not None and cur_end is not None:
        cleaned = _clean_aligned_word("".join(cur_chars))
        if cleaned:
            word_events.append(
                {
                    "word": cleaned,
                    "start_ms": round(cur_start * 1000, 1),
                    "end_ms": round(cur_end * 1000, 1),
                }
            )

    duration_sec = probe_mp3_duration_sec(out_mp3)
    return word_events, duration_sec


async def _edge_tts_async(text: str, out_mp3: Path, voice: str, rate: str) -> list[dict[str, Any]]:
    communicate = edge_tts.Communicate(text, voice, rate=rate, boundary="WordBoundary")
    word_events: list[dict[str, Any]] = []
    out_mp3.parent.mkdir(parents=True, exist_ok=True)
    with out_mp3.open("wb") as audio_file:
        async for chunk in communicate.stream():
            ctype = chunk.get("type")
            if ctype == "audio":
                audio_file.write(chunk["data"])
            elif ctype == "WordBoundary":
                start_ms = chunk["offset"] / 10_000.0
                dur_ms = chunk["duration"] / 10_000.0
                word_events.append(
                    {
                        "word": chunk["text"],
                        "start_ms": round(start_ms, 1),
                        "end_ms": round(start_ms + dur_ms, 1),
                    }
                )
    return word_events


def synthesize_edge_tts(text: str, out_mp3: Path, voice: str, rate: str) -> tuple[list[dict[str, Any]], float]:
    word_events = asyncio.run(_edge_tts_async(text, out_mp3, voice, rate))
    duration_sec = probe_mp3_duration_sec(out_mp3)
    return word_events, duration_sec


def align_events_to_project(
    project: dict[str, Any],
    word_events: list[dict[str, Any]],
    duration_sec: float,
    engine_name: str,
    voice_name: str,
    audio_public_rel: str,
    voice_settings: dict[str, Any] | None = None,
) -> dict[str, Any]:
    fps = int(project.get("video", {}).get("fps", 60))
    expected_words: list[str] = []
    word_cursor = 0
    for seg in project["segments"]:
        if not seg.get("tokens") or any(not tok.get("tts_words") for tok in seg.get("tokens", [])):
            rebuilt_tokens, _, rebuilt_tts = tokenize_automotive_display_and_spoken(str(seg.get("display_text", "")), word_cursor)
            seg["tokens"] = rebuilt_tokens
            if not seg.get("tts_text"):
                seg["tts_text"] = rebuilt_tts
        for tok in seg["tokens"]:
            t_words = tok["tts_words"]
            tok["tts_word_range"] = [word_cursor, word_cursor + len(t_words) - 1]
            word_cursor += len(t_words)
            expected_words.extend(t_words)

    # If WordBoundary count matches expected spoken word count directly, use 1-to-1 mapping.
    # Otherwise align via normalized greedy pointer with monotonic fallback.
    aligned_events: list[dict[str, Any]] = []
    if len(word_events) == len(expected_words):
        aligned_events = word_events
    else:
        print(
            f"[tts] Warning: word count mismatch (expected {len(expected_words)}, got {len(word_events)}). "
            "Running resilient monotonic alignment.",
            file=sys.stderr,
        )
        ev_idx = 0
        total_ms = duration_sec * 1000.0
        for w_idx, exp_w in enumerate(expected_words):
            norm_exp = normalize_word(exp_w)
            matched = None
            for lookahead in range(ev_idx, min(ev_idx + 4, len(word_events))):
                if normalize_word(word_events[lookahead]["word"]) == norm_exp:
                    matched = word_events[lookahead]
                    ev_idx = lookahead + 1
                    break
            if matched is None:
                if ev_idx < len(word_events):
                    matched = word_events[ev_idx]
                    ev_idx += 1
                else:
                    est_start = (w_idx / max(len(expected_words), 1)) * total_ms
                    est_end = ((w_idx + 1) / max(len(expected_words), 1)) * total_ms
                    matched = {"word": exp_w, "start_ms": round(est_start, 1), "end_ms": round(est_end, 1)}
            aligned_events.append(matched)

    # Map spoken word timestamps back to every display token
    timeline_tokens: list[dict[str, Any]] = []
    cue_map: dict[str, dict[str, Any]] = {}
    scenes_timeline: list[dict[str, Any]] = []
    callouts_timeline: list[dict[str, Any]] = []
    sfx_events: list[dict[str, Any]] = []

    def append_sfx(sfx_key: str, start_frame: int, volume: float = SFX_VOLUME_DB_22) -> None:
        file_rel = f"sfx/{sfx_key}.wav"
        for existing in sfx_events:
            if abs(existing["start_frame"] - start_frame) <= 3:
                return
        sfx_events.append(
            {
                "sfx": sfx_key,
                "file": file_rel,
                "start_frame": max(0, int(start_frame)),
                "volume": round(min(volume, SFX_VOLUME_DB_22), 3),
            }
        )

    last_word_end_ms = 0.0

    for s_idx, seg in enumerate(project["segments"]):
        seg_start_ms: float | None = None
        seg_end_ms: float | None = None

        for tok in seg["tokens"]:
            w_start, w_end = tok["tts_word_range"]
            start_ms = aligned_events[w_start]["start_ms"]
            end_ms = aligned_events[w_end]["end_ms"]
            tok["start_ms"] = start_ms
            tok["end_ms"] = end_ms
            tok["start_frame"] = int(round((start_ms / 1000.0) * fps))
            tok["end_frame"] = int(round((end_ms / 1000.0) * fps))

            if seg_start_ms is None:
                seg_start_ms = start_ms
            seg_end_ms = end_ms
            if end_ms > last_word_end_ms:
                last_word_end_ms = end_ms

            timeline_tokens.append(
                {
                    "segment_id": seg["id"],
                    "display": tok["display"],
                    "start_ms": start_ms,
                    "end_ms": end_ms,
                }
            )

        assert seg_start_ms is not None and seg_end_ms is not None
        # First segment starts at frame 0 visually; others start smoothly at their first spoken word (or slightly early)
        visual_start_ms = 0.0 if s_idx == 0 else max(0.0, seg_start_ms - 120.0)
        visual_start_frame = int(round((visual_start_ms / 1000.0) * fps))

        seg_callout_raw = seg.get("callout") or re.sub(r"^\d+\s*//\s*", "", seg.get("hud_label", ""))
        seg_callout_text = tr_upper(str(seg_callout_raw).strip())
        seg_callout_tone = seg.get("callout_tone") or default_callout_tone(seg.get("phase", ""))

        # Automatic soft mechanical whoosh at every new scene transition (<= -22 dB)
        if s_idx > 0 and visual_start_frame > 0:
            append_sfx("whoosh_mech", visual_start_frame, SFX_VOLUME_DB_22)
        elif seg.get("sfx"):
            append_sfx(
                "whoosh_mech" if seg["sfx"] == "mech_click" else seg["sfx"],
                visual_start_frame,
                SFX_VOLUME_DB_22,
            )

        if seg_callout_text:
            cb_entry: dict[str, Any] = {
                "text": seg_callout_text,
                "tone": seg_callout_tone,
                "start_ms": round(visual_start_ms, 1),
                "start_frame": visual_start_frame,
                "end_ms": 0.0,
                "end_frame": 0,
            }
            if seg.get("stat_badge"):
                cb_entry["stat"] = str(seg["stat_badge"]).strip()
            callouts_timeline.append(cb_entry)
            if visual_start_frame > 0:
                append_sfx("lock", visual_start_frame, SFX_VOLUME_DB_22)

        for cue_item in seg.get("cues", []):
            w_idx = cue_item["word_index"]
            c_start_ms = aligned_events[w_idx]["start_ms"]
            cue_item["start_ms"] = c_start_ms
            cue_item["start_frame"] = int(round((c_start_ms / 1000.0) * fps))
            cue_map[cue_item["cue"]] = {
                "segment_id": seg["id"],
                "start_ms": c_start_ms,
                "start_frame": cue_item["start_frame"],
            }
            if cue_item.get("sfx") or LOCK_CUE_RE.search(cue_item["cue"]):
                target_sfx = "whoosh_mech" if cue_item.get("sfx") == "whoosh_mech" else "lock"
                append_sfx(target_sfx, cue_item["start_frame"], SFX_VOLUME_DB_22)
            if cue_item.get("callout"):
                cue_cb: dict[str, Any] = {
                    "text": tr_upper(str(cue_item["callout"]).strip()),
                    "tone": cue_item.get("callout_tone") or seg_callout_tone,
                    "start_ms": c_start_ms,
                    "start_frame": cue_item["start_frame"],
                    "end_ms": 0.0,
                    "end_frame": 0,
                }
                if cue_item.get("stat_badge"):
                    cue_cb["stat"] = str(cue_item["stat_badge"]).strip()
                callouts_timeline.append(cue_cb)
                if cue_item["start_frame"] > 0:
                    append_sfx("lock", cue_item["start_frame"], SFX_VOLUME_DB_22)

        seg["start_ms"] = round(visual_start_ms, 1)
        seg["speech_start_ms"] = round(seg_start_ms, 1)
        seg["speech_end_ms"] = round(seg_end_ms, 1)

        scene_entry: dict[str, Any] = {
            "id": seg["id"],
            "phase": seg["phase"],
            "hud_label": seg["hud_label"],
            "callout": seg_callout_text,
            "callout_tone": seg_callout_tone,
            "start_ms": round(visual_start_ms, 1),
            "speech_start_ms": round(seg_start_ms, 1),
            "speech_end_ms": round(seg_end_ms, 1),
            "end_ms": 0.0,  # filled in next pass
            "start_frame": visual_start_frame,
            "end_frame": 0,
        }
        if seg.get("stat_badge"):
            scene_entry["stat_badge"] = str(seg["stat_badge"]).strip()
        scenes_timeline.append(scene_entry)

    # Tight Loop Cut: at most 0.35s (21 frames @ 60 FPS) after final spoken word
    last_word_frame = (
        int(math.ceil((last_word_end_ms / 1000.0) * fps))
        if last_word_end_ms > 0
        else int(round(duration_sec * fps))
    )
    raw_speech_end = max(int(round(duration_sec * fps)), last_word_frame)
    loop_tail_frames = int(round(LOOP_TAIL_SEC * fps))
    is_landscape_proj = (
        project.get("format") == "16:9"
        or int(project.get("video", {}).get("width", 1080))
        > int(project.get("video", {}).get("height", 1920))
    )
    if not is_landscape_proj and last_word_end_ms > 0:
        duration_in_frames = min(raw_speech_end + loop_tail_frames, last_word_frame + loop_tail_frames)
        speech_end_frame = max(last_word_frame, duration_in_frames - loop_tail_frames)
    else:
        speech_end_frame = raw_speech_end
        duration_in_frames = speech_end_frame + loop_tail_frames
    total_duration_sec = round(duration_in_frames / fps, 3)

    sfx_events.sort(key=lambda item: item["start_frame"])
    callouts_timeline.sort(key=lambda item: item["start_frame"])
    for i, cb in enumerate(callouts_timeline):
        if i + 1 < len(callouts_timeline):
            next_cb = callouts_timeline[i + 1]
            cb["end_ms"] = next_cb["start_ms"]
            cb["end_frame"] = next_cb["start_frame"]
        else:
            cb["end_ms"] = round((speech_end_frame / fps) * 1000.0, 1)
            cb["end_frame"] = max(cb["start_frame"] + 1, speech_end_frame)

    # Close each scene seamlessly when the next scene begins; final scene extends to end of video
    for i, sc in enumerate(scenes_timeline):
        if i + 1 < len(scenes_timeline):
            next_start_ms = scenes_timeline[i + 1]["start_ms"]
            sc["end_ms"] = next_start_ms
            sc["end_frame"] = scenes_timeline[i + 1]["start_frame"]
            project["segments"][i]["end_ms"] = next_start_ms
        else:
            end_ms = round(total_duration_sec * 1000.0, 1)
            sc["end_ms"] = end_ms
            sc["end_frame"] = duration_in_frames
            project["segments"][i]["end_ms"] = end_ms

    audio_obj: dict[str, Any] = {
        "engine": engine_name,
        "voice": voice_name,
        "file": audio_public_rel,
        "speech_duration_sec": round(duration_sec, 3),
        "speech_end_frame": speech_end_frame,
        "loop_tail_frames": loop_tail_frames,
        "loop_tail_start_frame": speech_end_frame,
        "total_duration_sec": total_duration_sec,
        "duration_in_frames": duration_in_frames,
    }
    if voice_settings is not None:
        audio_obj["voice_settings"] = dict(voice_settings)

    project["audio"] = audio_obj
    project["timeline"] = {
        "fps": fps,
        "duration_in_frames": duration_in_frames,
        "total_duration_sec": total_duration_sec,
        "speech_end_frame": speech_end_frame,
        "loop_tail_frames": loop_tail_frames,
        "loop_tail_start_frame": speech_end_frame,
        "scenes": scenes_timeline,
        "callouts": callouts_timeline,
        "cues": cue_map,
        "tokens": timeline_tokens,
        "sfx_events": sfx_events,
    }
    return project


def extract_word_events_from_existing_project(project: dict[str, Any]) -> list[dict[str, Any]]:
    """Reconstructs word-level timestamps from already-aligned tokens in current_project.json."""
    events: list[dict[str, Any]] = []
    for seg in project.get("segments", []):
        for tok in seg.get("tokens", []):
            tts_words = tok.get("tts_words") or [tok.get("core", "")]
            st = float(tok.get("start_ms", 0.0))
            en = float(tok.get("end_ms", st + 120.0))
            n = max(1, len(tts_words))
            span = max(1.0, en - st)
            for idx, w in enumerate(tts_words):
                w_st = st + (idx / n) * span
                w_en = st + ((idx + 1) / n) * span
                events.append(
                    {
                        "word": w,
                        "start_ms": round(w_st, 1),
                        "end_ms": round(w_en, 1),
                    }
                )
    return events


def export_ts_module(project: dict[str, Any], out_ts: Path) -> None:
    out_ts.parent.mkdir(parents=True, exist_ok=True)
    content = (
        "// Auto-generated by scripts/tts.py — do not edit manually.\n"
        "import type { EpisodeData } from '../types/episode';\n\n"
        f"export const EPISODE_DATA: EpisodeData = {json.dumps(project, ensure_ascii=False, indent=2)};\n"
    )
    out_ts.write_text(content, encoding="utf-8")


def main() -> int:
    load_dotenv(ROOT_DIR / ".env")
    ensure_sfx_files(force=False)
    ensure_v51_audio_assets(force=False)

    parser = argparse.ArgumentParser(description="Synthesize TTS audio and word-level timestamps.")
    parser.add_argument("--project", default=str(DEFAULT_PROJECT_PATH), help="Path to current_project.json")
    parser.add_argument("--rate", default="+14%", help="edge-tts speaking rate (e.g., +0%%, +14%%)")
    parser.add_argument(
        "--model",
        default=os.getenv("ELEVENLABS_MODEL_ID", DEFAULT_ELEVENLABS_MODEL).strip() or DEFAULT_ELEVENLABS_MODEL,
        help="ElevenLabs model_id (default: eleven_multilingual_v2)",
    )
    parser.add_argument("--stability", type=float, default=None, help="ElevenLabs stability (default: 0.35 or ELEVENLABS_STABILITY)")
    parser.add_argument("--similarity-boost", type=float, default=None, help="ElevenLabs similarity_boost (default: 0.80 or ELEVENLABS_SIMILARITY_BOOST)")
    parser.add_argument("--style", type=float, default=None, help="ElevenLabs style (default: 0.38 or ELEVENLABS_STYLE)")
    parser.add_argument(
        "--speaker-boost",
        action=argparse.BooleanOptionalAction,
        default=None,
        help="ElevenLabs use_speaker_boost (default: True or ELEVENLABS_SPEAKER_BOOST)",
    )
    parser.add_argument("--speed", type=float, default=None, help="ElevenLabs speed (default: 1.05 or ELEVENLABS_SPEED)")
    parser.add_argument(
        "--retime-only",
        action="store_true",
        help="Recompute timeline, 42-frame loop tail, SFX events, and episodeData.ts from existing audio without calling TTS API",
    )
    parser.add_argument(
        "--audio",
        default=None,
        help="Optional human recording file (.m4a/.wav/.mp3); triggers clean_retakes + faster-whisper instead of TTS",
    )
    parser.add_argument(
        "--force-tts",
        action="store_true",
        help="Ignore human ses.* recording if present and synthesize via ElevenLabs / edge-tts",
    )
    parser.add_argument(
        "--whisper-model",
        default="small",
        choices=["tiny", "base", "small", "medium", "large-v3"],
        help="faster-whisper model size when processing human voice recordings (default: small)",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Zero-credit check: calculate parts, SHA-256 cache hits, credit cost (max 5200), preview timeline & subtitles.srt WITHOUT calling TTS API",
    )
    parser.add_argument(
        "--chunked",
        action="store_true",
        help="Force part-based SHA-256 WAV/JSON chunked synthesis & cache (auto-enabled for 16:9 or >600 chars)",
    )
    parser.add_argument(
        "--max-credits",
        type=int,
        default=MAX_LONG_CREDITS,
        help=f"Hard credit limit before refusing ElevenLabs API calls (default: {MAX_LONG_CREDITS})",
    )
    parser.add_argument(
        "--drive-cache",
        action=argparse.BooleanOptionalAction,
        default=False,
        help="Sync part SHA-256 .wav/.json cache to Google Drive anti/<Title>/cache/ (disabled by default)",
    )
    parser.add_argument(
        "--srt",
        action="store_true",
        help="Write standard YouTube Studio subtitles.srt to output/<YouTube Title>/subtitles.srt (auto-enabled for 16:9)",
    )
    parser.add_argument(
        "--allow-edge-fallback",
        action="store_true",
        help="Explicit opt-in ONLY: allow edge-tts fallback if ElevenLabs API fails or key is missing (disabled by default)",
    )
    parser.add_argument(
        "--request-delay",
        type=float,
        default=ELEVENLABS_REQUEST_DELAY_SEC,
        help=f"Sequential wait seconds between ElevenLabs API calls (default: {ELEVENLABS_REQUEST_DELAY_SEC})",
    )
    parser.add_argument(
        "--no-hybrid",
        action="store_true",
        help="Disable legacy Shorts hybrid routing and force primary Starter account",
    )
    args = parser.parse_args()

    project_path = Path(args.project)
    project = json.loads(project_path.read_text(encoding="utf-8"))

    tts_text = normalize_automotive_tts_text(project["tts_text"])
    slug = project["slug"]
    is_landscape = project.get("format") == "16:9" or int(project.get("video", {}).get("width", 1080)) > int(project.get("video", {}).get("height", 1920))
    use_chunked = args.chunked or args.dry_run or is_landscape or len(tts_text) > 600 or len(project.get("segments", [])) > 5
    out_mp3 = AUDIO_OUT_DIR / f"{slug}.mp3"
    audio_public_rel = "" if args.dry_run else f"audio/{slug}.mp3"
    applied_voice_settings: dict[str, Any] | None = None

    def _run_with_account_profile(profile: dict[str, Any]) -> tuple[list[dict[str, Any]], float, str, str, dict[str, Any] | None]:
        p_key = str(profile.get("api_key", "")).strip()
        p_voice = str(profile.get("voice_id", DEFAULT_ELEVENLABS_VOICE)).strip() or DEFAULT_ELEVENLABS_VOICE
        p_settings = dict(profile["voice_settings"])
        if use_chunked:
            w_ev, dur, eng, v_name, _sum = synthesize_chunked_cached(
                project=project,
                out_mp3=out_mp3,
                api_key=p_key,
                voice_id=p_voice,
                voice_settings=p_settings,
                model_id=args.model,
                max_credits=args.max_credits,
                dry_run=args.dry_run,
                drive_cache=bool(args.drive_cache and is_landscape),
                edge_rate=args.rate,
                allow_edge_fallback=args.allow_edge_fallback,
                request_delay_sec=args.request_delay,
            )
            return w_ev, dur, eng, v_name, p_settings

        if not p_key:
            if not args.allow_edge_fallback:
                raise RuntimeError(
                    "ELEVENLABS_API_KEY tanimli degil ve sessiz edge-tts yedeklemesi devre disi (--allow-edge-fallback olmadan durduruldu)."
                )
            print(f"[tts] ELEVENLABS_API_KEY not set — using fallback edge-tts ({DEFAULT_EDGE_VOICE}, rate={args.rate})")
            w_ev, dur = synthesize_edge_tts(tts_text, out_mp3, DEFAULT_EDGE_VOICE, args.rate)
            return w_ev, dur, "edge-tts", DEFAULT_EDGE_VOICE, None

        total_credits = int(math.ceil(len(tts_text) * estimate_credit_multiplier(args.model)))
        if total_credits > args.max_credits:
            raise ValueError(
                f"Kredi limiti asildi: {total_credits} > {args.max_credits} kredi. API istegi ATILMADI."
            )
        print(
            f"[tts] Using {profile['label']} (model={args.model}, voice={p_voice}, settings={p_settings})"
        )
        try:
            w_ev, dur = synthesize_elevenlabs(
                tts_text,
                out_mp3,
                p_key,
                p_voice,
                voice_settings=p_settings,
                model_id=args.model,
            )
            return w_ev, dur, f"elevenlabs:{args.model}", p_voice, p_settings
        except Exception as exc:
            if not args.allow_edge_fallback or (profile.get("role") == "legacy"):
                raise RuntimeError(f"ElevenLabs API hatasi ({exc})") from exc
            print(f"[tts] ElevenLabs request failed ({exc}); falling back to edge-tts ({DEFAULT_EDGE_VOICE})")
            w_ev, dur = synthesize_edge_tts(tts_text, out_mp3, DEFAULT_EDGE_VOICE, args.rate)
            return w_ev, dur, "edge-tts", DEFAULT_EDGE_VOICE, None

    if args.retime_only:
        if not out_mp3.exists():
            raise FileNotFoundError(f"--retime-only requires existing MP3 at {out_mp3}")
        spec_path = ROOT_DIR / "data" / "episodes" / f"{slug}.json"
        if spec_path.exists():
            spec_data = json.loads(spec_path.read_text(encoding="utf-8"))
            if not project.get("youtube_title") and spec_data.get("youtube_title"):
                project["youtube_title"] = spec_data["youtube_title"]
            if not project.get("thumbnail") and spec_data.get("thumbnail"):
                project["thumbnail"] = spec_data["thumbnail"]
        word_events = extract_word_events_from_existing_project(project)
        dur_sec = probe_mp3_duration_sec(out_mp3)
        existing_audio = project.get("audio") or {}
        engine_name = existing_audio.get("engine", f"elevenlabs:{args.model}")
        voice_name = existing_audio.get("voice", DEFAULT_ELEVENLABS_VOICE)
        applied_voice_settings = existing_audio.get("voice_settings")
        print(f"[tts] Retiming existing project from {out_mp3} ({dur_sec:.3f}s) without calling TTS API.")
    else:
        human_found = None if (args.force_tts or use_chunked) else _resolve_human_audio_source(project, explicit_audio=args.audio)
        if human_found is not None:
            src_audio, ep_dir = human_found
            print(f"[tts] Human recording found ({src_audio}) — running clean_retakes + faster-whisper (TTS skipped)")
            word_events, dur_sec, engine_name, voice_name = synthesize_human_recording(
                project=project,
                src_audio=src_audio,
                episode_dir=ep_dir,
                out_mp3=out_mp3,
                model_size=args.whisper_model,
            )
        else:
            routing = resolve_elevenlabs_account_profile(
                is_landscape=is_landscape,
                stability=args.stability,
                similarity_boost=args.similarity_boost,
                style=args.style,
                use_speaker_boost=args.speaker_boost,
                speed=args.speed,
                disable_hybrid=args.no_hybrid,
                check_live_balance=True,
            )
            selected_profile = routing["selected"]
            fallback_profile = routing.get("fallback")
            print(f"[tts] Account routing: {routing['reason']}")
            try:
                word_events, dur_sec, engine_name, voice_name, applied_voice_settings = _run_with_account_profile(selected_profile)
            except Exception as err:
                if (
                    selected_profile.get("role") == "legacy"
                    and fallback_profile is not None
                    and not args.dry_run
                    and "Kredi limiti asildi" not in str(err)
                ):
                    print(
                        f"[tts] WARNING: Legacy account error ({err}); automatically switching to Primary Starter account ({fallback_profile['voice_id']})...",
                        file=sys.stderr,
                    )
                    try:
                        word_events, dur_sec, engine_name, voice_name, applied_voice_settings = _run_with_account_profile(fallback_profile)
                    except Exception as fb_err:
                        print(f"[tts] HATA: Primary Starter account hatasi ({fb_err}); sessiz edge-tts yedeklemesi devre disi.", file=sys.stderr)
                        return 3
                else:
                    print(f"[tts] HATA: {err}", file=sys.stderr)
                    return 2 if use_chunked else 3

    updated = align_events_to_project(
        project=project,
        word_events=word_events,
        duration_sec=dur_sec,
        engine_name=engine_name,
        voice_name=voice_name,
        audio_public_rel=audio_public_rel,
        voice_settings=applied_voice_settings,
    )

    project_path.write_text(json.dumps(updated, ensure_ascii=False, indent=2), encoding="utf-8")
    export_ts_module(updated, SRC_GENERATED_DIR / "episodeData.ts")

    if args.srt or is_landscape:
        yt_title = sanitize_filename(updated.get("youtube_title") or updated["title"])
        srt_path = ROOT_DIR / "output" / yt_title / "subtitles.srt"
        write_srt_subtitles(updated, srt_path)
        print(f"[tts] Wrote YouTube SRT subtitles -> {srt_path}")

    print(
        f"[tts] {'DRY-RUN PREVIEW' if args.dry_run else f'Synthesized {out_mp3}'} | "
        f"speech={updated['audio']['speech_duration_sec']}s | "
        f"loop_tail={updated['audio']['loop_tail_frames']} frames | "
        f"total={updated['audio']['total_duration_sec']}s ({updated['audio']['duration_in_frames']} frames @ 60fps)"
    )
    print(
        f"[tts] Aligned {len(updated['timeline']['tokens'])} display tokens, "
        f"{len(updated['timeline']['callouts'])} callouts, "
        f"{len(updated['timeline']['cues'])} cues, {len(updated['timeline']['sfx_events'])} SFX events (-22 dB)."
    )
    if not is_landscape and updated["audio"]["total_duration_sec"] > 32.5:
        print(
            f"[tts] WARNING: total_duration_sec={updated['audio']['total_duration_sec']}s exceeds the V5 25-32s target lock.",
            file=sys.stderr,
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
