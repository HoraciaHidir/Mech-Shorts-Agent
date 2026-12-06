#!/usr/bin/env python3
"""Shorts Stage 2 audio pipeline: 2-pass Whisper retake cutting, auto-trim, 0.55s->0.20s silence trim & -14 LUFS."""

from __future__ import annotations

import argparse
import difflib
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

import numpy as np

SCRIPT_DIR = Path(__file__).resolve().parent
ROOT_DIR = SCRIPT_DIR.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from media_tools import (  # noqa: E402
    SUBDIR_RAW_AUDIO,
    SUBDIR_SYNC,
    collect_raw_audio_dirs,
    configure_utf8_io,
    decode_audio_for_whisper,
    find_episode_file,
    find_ffmpeg_pair,
    get_audio_duration,
    resolve_episode_write_path,
)

AUDIO_EXTENSIONS = (".wav", ".mp3", ".m4a", ".flac", ".ogg", ".aac")
EXCLUDED_AUDIO_NAMES = {
    "audio_clean.wav",
    "ambient_bed.wav",
    "audio_mix.wav",
    "audio_raw_merged.wav",
    "active_voiceover.wav",
    "voiceover.mp3",
}

DEFAULT_SILENCE_THRESHOLD_SEC = 0.55
DEFAULT_SILENCE_KEEP_SEC = 0.20

SCENE_TAG_RE = re.compile(
    r"<!--\s*SCENE:\s*(?P<id>[^|]+?)(?:\s*\|\s*(?P<rest>[^>]*?))?-->",
    re.IGNORECASE,
)

PART_NAME_RE = re.compile(
    r"(?:^|[_\-\s])(?:perde|sahne|part)[_\-\s]*(\d+)(?:[_\-\s]*v(\d+))?(?:[_\-\s]*(ek)(?:\d*)?)?$",
    re.IGNORECASE,
)
TR_FOLD_TABLE = str.maketrans("çğıöşü", "cgiosu")

WHISPER_HALLUCINATION_PHRASES = (
    ("altyazı",),
    ("altyazı", "m", "k"),
    ("altyazı", "mk"),
)


def normalize_tr(text: str) -> str:
    text = text.replace("İ", "i").replace("I", "ı").lower()
    # Keep Turkish thousands separators intact (e.g. 1.000 -> 1000, 3.562 -> 3562) while splitting decimals (5.2 -> 5 2).
    text = re.sub(r"(?<=\d)\.(?=\d{3}(?!\d))", "", text)
    text = re.sub(r"[^a-z0-9çğıöşü\s]", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def fold_ascii(token: str) -> str:
    return token.translate(TR_FOLD_TABLE)


TR_ONES = {
    "sıfır": 0, "bir": 1, "iki": 2, "üç": 3, "dört": 4,
    "beş": 5, "altı": 6, "yedi": 7, "sekiz": 8, "dokuz": 9,
}
TR_TENS = {
    "on": 10, "yirmi": 20, "otuz": 30, "kırk": 40, "elli": 50,
    "altmış": 60, "yetmiş": 70, "seksen": 80, "doksan": 90,
}
TR_NUM_SUFFIXES = (
    "yüzde", "inci", "ıncı", "uncu", "üncü", "nci", "ncı", "ncu", "ncü",
    "daki", "deki", "taki", "teki", "dan", "den", "tan", "ten",
    "nun", "nün", "nın", "nin", "una", "üne", "ına", "ine",
    "yla", "yle", "la", "le", "da", "de", "ta", "te",
    "ya", "ye", "yı", "yi", "yu", "yü", "un", "ün", "ın", "in",
    "a", "e", "ı", "i", "u", "ü", "n",
)
APOSTROPHE_CASE_SUFFIXES = {
    "a", "e", "ı", "i", "u", "ü", "da", "de", "ta", "te",
    "dan", "den", "tan", "ten", "ya", "ye", "yı", "yi",
    "ın", "in", "un", "ün", "nın", "nin", "nun", "nün",
    "una", "üne", "ına", "ine", "la", "le", "yla", "yle",
    "lu", "lü", "lı", "li", "lık", "lik", "luk", "lük",
}


def _strip_tr_num_suffix(tok: str) -> str:
    if tok in TR_ONES or tok in TR_TENS or tok in ("yüz", "bin"):
        return tok
    for suf in TR_NUM_SUFFIXES:
        if len(tok) > len(suf) + 1 and tok.endswith(suf):
            stem = tok[: -len(suf)]
            if stem in TR_ONES or stem in TR_TENS or stem in ("yüz", "bin"):
                return stem
    return tok


SPOKEN_ALIAS_MAP = {
    "dastır": "duster",
    "korolla": "corolla",
    "kros": "cross",
    "cross": "cross",
    "ateka": "ateca",
    "tog": "togg",
    "kilowatt": "kilovat",
    "kilowat": "kilovat",
    "kwh": "kilovat",
    "elpg": "lpg",
    "lpgye": "lpg",
    "lpgyi": "lpg",
    "ds": "dc",
    "dcde": "dc",
    "dcye": "dc",
}

DIGITS_SUFFIX_RE = re.compile(r"^(\d+)([a-zçğıöşü]+)$")


def canonicalize_tokens_with_map(tokens: list[str]) -> tuple[list[str], list[int]]:
    """
    Convert Turkish spelled-out numbers (e.g. 'iki bin üç' -> '2003', 'on üçe' -> '13'),
    spoken initialisms ('el pi ci' -> 'lpg', 'di si' -> 'dc'), and phonetic brand/unit aliases,
    returning (canonical_tokens, original_start_index_per_token).
    """
    canon: list[str] = []
    idx_map: list[int] = []
    i = 0
    n = len(tokens)
    while i < n:
        tok = tokens[i]
        if tok in APOSTROPHE_CASE_SUFFIXES and canon and (canon[-1].isdigit() or canon[-1] in ("lpg", "dc")):
            i += 1
            continue

        # Collapse spoken 'el pi ci[ye]' -> 'lpg' and 'di si[de/ye]' -> 'dc'
        if tok == "el" and i + 2 < n and tokens[i + 1] == "pi" and (tokens[i + 2] == "ci" or tokens[i + 2].startswith("ci")):
            canon.append("lpg")
            idx_map.append(i)
            i += 3
            continue
        if tok == "di" and i + 1 < n and (tokens[i + 1] == "si" or tokens[i + 1].startswith("si")):
            canon.append("dc")
            idx_map.append(i)
            i += 2
            continue

        # Handle digits joined directly with a Turkish case suffix (e.g. '92ye' -> '92')
        m_num = DIGITS_SUFFIX_RE.match(tok)
        if m_num and m_num.group(2) in APOSTROPHE_CASE_SUFFIXES:
            canon.append(m_num.group(1))
            idx_map.append(i)
            i += 1
            continue

        if tok in SPOKEN_ALIAS_MAP:
            canon.append(SPOKEN_ALIAS_MAP[tok])
            idx_map.append(i)
            i += 1
            continue

        # Collapse spoken decimal connector 'nokta'/'virgül' when flanked by numeric tokens
        if tok in ("nokta", "virgül") and canon and canon[-1].isdigit() and (i + 1) < n:
            nxt_base = _strip_tr_num_suffix(tokens[i + 1])
            if tokens[i + 1].isdigit() or nxt_base in TR_ONES or nxt_base in TR_TENS or nxt_base in ("yüz", "bin"):
                i += 1
                continue

        base = _strip_tr_num_suffix(tok)
        if base in TR_ONES or base in TR_TENS or base in ("yüz", "bin"):
            j = i
            total = 0
            current = 0
            saw_number_word = False
            while j < n:
                raw_t = tokens[j]
                b = _strip_tr_num_suffix(raw_t)
                if b in TR_ONES:
                    current += TR_ONES[b]
                    saw_number_word = True
                elif b in TR_TENS:
                    current += TR_TENS[b]
                    saw_number_word = True
                elif b == "yüz":
                    current = (current if current > 0 else 1) * 100
                    saw_number_word = True
                elif b == "bin":
                    total += (current if current > 0 else 1) * 1000
                    current = 0
                    saw_number_word = True
                else:
                    break
                had_suffix = b != raw_t
                j += 1
                if had_suffix:
                    break
            if saw_number_word:
                canon.append(str(total + current))
                idx_map.append(i)
                i = j
                continue

        canon.append(tok)
        idx_map.append(i)
        i += 1
    return canon, idx_map


def tokenize_tr(text: str) -> list[str]:
    norm = normalize_tr(text)
    return [tok for tok in norm.split(" ") if tok]


def token_similarity(a: str, b: str) -> float:
    if a == b:
        return 1.0
    fa, fb = fold_ascii(a), fold_ascii(b)
    if fa == fb:
        return 0.95
    if len(fa) >= 3 and len(fb) >= 3 and (fa.startswith(fb[:4]) or fb.startswith(fa[:4])):
        return 0.80
    return difflib.SequenceMatcher(None, fa, fb).ratio()


def _strip_audio_suffixes(filename: str) -> str:
    stem = filename
    while True:
        lowered = stem.lower()
        stripped = False
        for ext in AUDIO_EXTENSIONS:
            if lowered.endswith(ext):
                stem = stem[: -len(ext)]
                stripped = True
                break
        if not stripped:
            return stem


def _parse_part_filename(path: Path) -> tuple[int, bool, int] | None:
    if path.suffix.lower() not in AUDIO_EXTENSIONS:
        return None
    base = _strip_audio_suffixes(path.name)
    m = PART_NAME_RE.search(base)
    if not m:
        return None
    part_num = int(m.group(1))
    version = int(m.group(2) or 1)
    is_patch = bool(m.group(3))
    return part_num, is_patch, version


def discover_shorts_audio(
    episode_dir: Path,
    explicit_audio: str | None = None,
) -> dict[str, Any]:
    """
    Discover human voice recording(s) inside a Shorts episode folder:
    1) Explicit --audio path if provided
    2) Preferred combined recording: ses.wav / ses.m4a / ses.mp3 / ses.flac / ses.ogg / ses.aac (+ optional ses_ek.*)
    3) Sequentially numbered perdeX.* / sahneX.* recordings if split by scene
    4) Any other non-generated audio file in episode_dir
    """
    if explicit_audio:
        p = Path(explicit_audio).resolve()
        if not p.is_file():
            raise FileNotFoundError(f"Ses dosyasi bulunamadi: {p}")
        parsed = _parse_part_filename(p)
        if parsed and not parsed[1]:
            return {"mode": "parts", "parts": [(parsed[0], p)], "patches": {}}
        return {"mode": "single", "parts": [(0, p)], "patches": {}}

    search_dirs = collect_raw_audio_dirs(episode_dir)
    preferred = ["ses.wav", "ses.m4a", "ses.mp3", "ses.flac", "ses.ogg", "ses.aac"]
    for folder in reversed(search_dirs):
        for name in preferred:
            cand = folder / name
            if cand.is_file():
                patches: dict[int, Path] = {}
                for pfolder in reversed(search_dirs):
                    for ext in AUDIO_EXTENSIONS:
                        patch_cand = pfolder / f"ses_ek{ext}"
                        if patch_cand.is_file():
                            patches[0] = patch_cand
                            break
                    if patches:
                        break
                return {"mode": "single", "parts": [(0, cand)], "patches": patches}

    part_items: dict[int, tuple[int, Path]] = {}
    part_patches: dict[int, tuple[int, Path]] = {}
    for folder in search_dirs:
        for cand in sorted(folder.iterdir()):
            if not cand.is_file() or cand.name.lower() in EXCLUDED_AUDIO_NAMES:
                continue
            parsed = _parse_part_filename(cand)
            if not parsed:
                continue
            part_num, is_patch, version = parsed
            target = part_patches if is_patch else part_items
            prev = target.get(part_num)
            if prev is None or version >= prev[0]:
                target[part_num] = (version, cand)

    if part_items:
        ordered = [(num, pair[1]) for num, pair in sorted(part_items.items(), key=lambda kv: kv[0])]
        patches = {num: pair[1] for num, pair in part_patches.items()}
        return {"mode": "parts", "parts": ordered, "patches": patches}

    for folder in reversed(search_dirs):
        for cand in sorted(folder.iterdir()):
            if (
                cand.is_file()
                and cand.suffix.lower() in AUDIO_EXTENSIONS
                and cand.name.lower() not in EXCLUDED_AUDIO_NAMES
                and not cand.name.lower().startswith("ses_ek")
            ):
                return {"mode": "single", "parts": [(0, cand)], "patches": {}}

    raise FileNotFoundError(
        f"'{episode_dir}' (veya '{SUBDIR_RAW_AUDIO}') icinde insan sesi kaydi (ses.m4a / ses.wav vb.) bulunamadi."
    )


def has_human_recording(episode_dir: Path, explicit_audio: str | None = None) -> bool:
    """Return True when a human audio source or audio_clean.wav exists in episode_dir."""
    if explicit_audio and Path(explicit_audio).is_file():
        return True
    if not episode_dir.is_dir():
        return False
    if find_episode_file(episode_dir, "audio_clean.wav") is not None:
        return True
    try:
        discover_shorts_audio(episode_dir)
        return True
    except FileNotFoundError:
        return False


def infer_slug_from_dir(episode_dir: Path) -> str:
    name = episode_dir.name
    return re.sub(r"^\d{4}-\d{2}-\d{2}_", "", name)


def resolve_episode_dir(slug: str | None = None, episode_dir: str | None = None, date_str: str | None = None) -> Path:
    """Resolve episode directory either from --episode-dir or by matching output/*_<slug>."""
    if episode_dir:
        return Path(episode_dir).resolve()
    if not slug:
        raise ValueError("--episode-dir veya --slug parametrelerinden biri zorunludur.")

    out_root = ROOT_DIR / "output"
    if date_str:
        return (out_root / f"{date_str}_{slug}").resolve()

    if out_root.is_dir():
        matches = sorted(
            [p for p in out_root.iterdir() if p.is_dir() and p.name.endswith(f"_{slug}")],
            key=lambda p: p.name,
            reverse=True,
        )
        if matches:
            return matches[0].resolve()

    import datetime

    today = datetime.date.today().isoformat()
    return (out_root / f"{today}_{slug}").resolve()


def standardize_to_wav(
    ffmpeg_bin: str,
    src_path: Path,
    dest_wav: Path,
    sample_rate: int = 48000,
    channels: int = 2,
) -> Path:
    dest_wav.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        ffmpeg_bin,
        "-y",
        "-i",
        str(src_path),
        "-ar",
        str(sample_rate),
        "-ac",
        str(channels),
        "-c:a",
        "pcm_s16le",
        str(dest_wav),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if proc.returncode != 0:
        raise RuntimeError(f"Ses donusturme hatasi ({src_path.name}):\n{proc.stderr}")
    return dest_wav


def _compute_rms_db_20ms(audio_16k: np.ndarray) -> np.ndarray:
    frame_len = 320  # 20 ms at 16 kHz
    n_frames = len(audio_16k) // frame_len
    if n_frames == 0:
        return np.array([-80.0], dtype=np.float64)
    frames = audio_16k[: n_frames * frame_len].reshape(n_frames, frame_len)
    return 20.0 * np.log10(np.sqrt(np.mean(frames**2, axis=1) + 1e-12))


class WhisperRunner:
    """Lazy-cached faster-whisper runner with condition_on_previous_text=False and CUDA->CPU fallback."""

    def __init__(self, model_size: str) -> None:
        self.model_size = model_size
        self._model: Any = None
        self._device: str | None = None

    def transcribe_array(self, audio_16k: np.ndarray) -> list[Any]:
        from faster_whisper import WhisperModel

        if self._model is not None:
            segs, _ = self._model.transcribe(
                audio_16k,
                language="tr",
                word_timestamps=True,
                vad_filter=False,
                condition_on_previous_text=False,
            )
            return list(segs)

        last_exc: Exception | None = None
        for device, compute_type in (("cuda", "float16"), ("cpu", "int8")):
            try:
                model = WhisperModel(self.model_size, device=device, compute_type=compute_type)
                segs, _ = model.transcribe(
                    audio_16k,
                    language="tr",
                    word_timestamps=True,
                    vad_filter=False,
                    condition_on_previous_text=False,
                )
                seg_list = list(segs)
                self._model = model
                self._device = device
                print(f"[WHISPER] Calisma ortami: device={device}, compute_type={compute_type}")
                return seg_list
            except Exception as exc:
                last_exc = exc
                if device == "cuda":
                    print(f"[WHISPER] CUDA kullanilamadi ({exc}); CPU int8 moduna geciliyor...")
        raise RuntimeError(f"faster-whisper baslatilamadi: {last_exc}") from last_exc


def _extract_words_from_segments(segments: Any, offset_sec: float = 0.0) -> list[dict[str, Any]]:
    words: list[dict[str, Any]] = []
    for seg in segments:
        if not seg.words:
            continue
        for w in seg.words:
            tok = normalize_tr(w.word)
            if not tok:
                continue
            sub_tokens = tok.split(" ")
            span = max(0.02, float(w.end) - float(w.start))
            step = span / len(sub_tokens)
            for idx, st in enumerate(sub_tokens):
                words.append(
                    {
                        "word": st,
                        "raw": w.word.strip(),
                        "start": round(offset_sec + float(w.start) + idx * step, 3),
                        "end": round(offset_sec + float(w.start) + (idx + 1) * step, 3),
                    }
                )
    return words


def _strip_whisper_hallucinations(
    words: list[dict[str, Any]],
    script_tokens: list[str],
) -> list[dict[str, Any]]:
    script_set = set(script_tokens)
    cleaned: list[dict[str, Any]] = []
    i = 0
    while i < len(words):
        matched_len = 0
        for phrase in WHISPER_HALLUCINATION_PHRASES:
            plen = len(phrase)
            if i + plen <= len(words):
                slice_toks = tuple(words[i + k]["word"] for k in range(plen))
                if slice_toks == phrase and not any(t in script_set for t in phrase):
                    matched_len = max(matched_len, plen)
        if matched_len > 0:
            i += matched_len
        else:
            cleaned.append(words[i])
            i += 1
    return cleaned


def _split_span_by_silence(
    rms_db: np.ndarray,
    span_s: float,
    span_e: float,
    min_sil_sec: float = 0.35,
    thresh_db: float = -38.0,
) -> list[tuple[float, float]]:
    f_start = max(0, int(span_s / 0.02))
    f_end = min(len(rms_db), int(span_e / 0.02))
    if f_end <= f_start:
        return [(span_s, span_e)]

    active = rms_db[f_start:f_end] > thresh_db
    min_sil_frames = max(1, int(min_sil_sec / 0.02))
    smoothed = active.copy()
    i = 0
    n = len(active)
    while i < n:
        if not active[i]:
            j = i
            while j < n and not active[j]:
                j += 1
            if i > 0 and j < n and (j - i) < min_sil_frames:
                smoothed[i:j] = True
            i = j
        else:
            i += 1

    islands: list[tuple[float, float]] = []
    i = 0
    while i < n:
        if smoothed[i]:
            j = i
            while j < n and smoothed[j]:
                j += 1
            t0 = max(span_s, (f_start + i) * 0.02 - 0.14)
            t1 = min(span_e, (f_start + j) * 0.02 + 0.14)
            if (t1 - t0) >= 0.25:
                islands.append((t0, t1))
            i = j
        else:
            i += 1
    return islands or [(span_s, span_e)]


def _snap_words_to_voice_onset(
    words: list[dict[str, Any]],
    rms_db: np.ndarray,
) -> list[dict[str, Any]]:
    cleaned: list[dict[str, Any]] = []
    for w in words:
        st = float(w["start"])
        en = float(w["end"])
        if (en - st) <= 0.03 and cleaned and abs(st - float(cleaned[-1]["start"])) < 0.05:
            continue
        if (en - st) > 0.65:
            f0 = max(0, int(st / 0.02))
            f1 = min(len(rms_db), int(en / 0.02))
            for f_idx in range(f0, f1):
                if rms_db[f_idx] > -37.0:
                    snapped = round(f_idx * 0.02, 3)
                    if snapped > st + 0.15 and snapped < en - 0.10:
                        w = {**w, "start": snapped}
                    break
        cleaned.append(w)
    return cleaned


def transcribe_two_pass(
    runner: WhisperRunner,
    audio_16k: np.ndarray,
    script_tokens: list[str],
) -> list[dict[str, Any]]:
    """
    2-stage Whisper decoding:
    1) Full audio pass with condition_on_previous_text=False.
    2) Targeted re-decode of any stretched word (>1.35s) or energy-active gap (>0.85s)
       split at internal silences to prevent retake suppression.
    """
    sr = 16000
    total_dur = len(audio_16k) / float(sr)
    rms_db = _compute_rms_db_20ms(audio_16k)

    segs = runner.transcribe_array(audio_16k)
    words = _extract_words_from_segments(segs, offset_sec=0.0)
    if not words:
        return []
    words = _snap_words_to_voice_onset(words, rms_db)

    suspicious_windows: list[tuple[float, float]] = []
    for idx, w in enumerate(words):
        dur = float(w["end"]) - float(w["start"])
        prev_end = float(words[idx - 1]["end"]) if idx > 0 else 0.0
        gap_prev = float(w["start"]) - prev_end

        if dur > 1.35 or gap_prev > 0.85:
            check_s = prev_end if gap_prev > 0.85 else float(w["start"])
            check_e = float(w["end"])
            if (check_e - check_s) < 1.1:
                continue
            f0 = max(0, int(check_s / 0.02))
            f1 = min(len(rms_db), int(check_e / 0.02))
            early_f1 = max(f0, f1 - int(0.70 / 0.02))
            early_active = int(np.sum(rms_db[f0:early_f1] > -34.0))
            islands_inside = _split_span_by_silence(rms_db, check_s, check_e, min_sil_sec=0.35)
            if early_active >= 8 or len(islands_inside) >= 2:
                win_s = max(0.0, check_s - 2.0)
                win_e = min(total_dur, check_e + 1.0)
                if not suspicious_windows or win_s > suspicious_windows[-1][1] + 0.5:
                    suspicious_windows.append((win_s, win_e))
                else:
                    suspicious_windows[-1] = (
                        suspicious_windows[-1][0],
                        max(suspicious_windows[-1][1], win_e),
                    )

    for win_s, win_e in suspicious_windows:
        if (win_e - win_s) > 26.0:
            continue
        sub_islands = _split_span_by_silence(rms_db, win_s, win_e, min_sil_sec=0.35)
        sub_words: list[dict[str, Any]] = []
        for isl_s, isl_e in sub_islands:
            sub_audio = audio_16k[int(isl_s * sr) : int(isl_e * sr)]
            if len(sub_audio) < int(0.30 * sr):
                continue
            sub_segs = runner.transcribe_array(sub_audio)
            sub_words.extend(_extract_words_from_segments(sub_segs, offset_sec=isl_s))

        if not sub_words:
            continue
        sub_words = _snap_words_to_voice_onset(sub_words, rms_db)

        inner_s = win_s + 0.25
        inner_e = win_e - 0.25
        new_inner = [w for w in sub_words if w["end"] > inner_s and w["start"] < inner_e]
        if new_inner:
            prefix = [w for w in words if w["end"] <= inner_s]
            suffix = [w for w in words if w["start"] >= inner_e]
            while prefix and new_inner and (
                new_inner[0]["start"] < prefix[-1]["end"] - 0.05
                or (
                    abs(new_inner[0]["start"] - prefix[-1]["start"]) < 0.35
                    and token_similarity(prefix[-1]["word"], new_inner[0]["word"]) >= 0.85
                )
            ):
                new_inner = new_inner[1:]
            while suffix and new_inner and (
                new_inner[-1]["end"] > suffix[0]["start"] + 0.05
                or (
                    abs(new_inner[-1]["start"] - suffix[0]["start"]) < 0.35
                    and token_similarity(new_inner[-1]["word"], suffix[0]["word"]) >= 0.85
                )
            ):
                new_inner = new_inner[:-1]
            words = prefix + new_inner + suffix

    return _strip_whisper_hallucinations(words, script_tokens)


def _clean_spoken_text(raw_block: str) -> str:
    cleaned = re.sub(r"<!--.*?-->", " ", raw_block, flags=re.DOTALL)
    lines: list[str] = []
    for line in cleaned.splitlines():
        st = line.strip()
        if not st or st.startswith("#") or st.startswith("---"):
            continue
        st = re.sub(r"\[[^\]]+\]", " ", st)
        st = st.replace("//", " ").replace("/", " ")
        st = st.replace("**", "").replace("__", "").replace("`", "")
        st = st.replace("...", " ")
        st = re.sub(r"\s+", " ", st).strip()
        if st:
            lines.append(st)
    return " ".join(lines)


def _load_script_tokens_from_json(slug: str) -> list[str]:
    v4_ep_path = ROOT_DIR / "data" / "episodes" / f"{slug}.json"
    if v4_ep_path.is_file():
        ep = json.loads(v4_ep_path.read_text(encoding="utf-8"))
        sys.path.insert(0, str(SCRIPT_DIR))
        from generate_script import tokenize_and_align

        words: list[str] = []
        for seg in ep.get("segments", []):
            _, tts_words, _ = tokenize_and_align(seg["display_text"], len(words))
            words.extend(tts_words)
        return tokenize_tr(" ".join(words))

    cur_proj = ROOT_DIR / "data" / "current_project.json"
    if cur_proj.is_file():
        proj = json.loads(cur_proj.read_text(encoding="utf-8"))
        if proj.get("slug") == slug and proj.get("tts_text"):
            return tokenize_tr(str(proj["tts_text"]))

    v3_path = ROOT_DIR / "data" / "scripts" / f"{slug}.json"
    if v3_path.is_file():
        raw = json.loads(v3_path.read_text(encoding="utf-8"))
        all_segs = list(raw.get("scenes", []))
        if raw.get("closing_hook"):
            all_segs.append(raw["closing_hook"])
        combined = " ".join(_clean_spoken_text(str(seg.get("tts_text") or seg.get("display_text", ""))) for seg in all_segs)
        return tokenize_tr(combined)

    raise FileNotFoundError(f"Senaryo JSON bulunamadi: {v4_ep_path}")


def _parse_senaryo_md(senaryo_path: Path) -> tuple[dict[int, list[str]], list[str]]:
    content = senaryo_path.read_text(encoding="utf-8")
    matches = list(SCENE_TAG_RE.finditer(content))
    if not matches:
        all_toks = tokenize_tr(_clean_spoken_text(content))
        return {}, all_toks

    part_tokens: dict[int, list[str]] = {}
    all_tokens: list[str] = []
    for idx, m in enumerate(matches):
        t_start = m.end()
        t_end = matches[idx + 1].start() if idx + 1 < len(matches) else len(content)
        toks = tokenize_tr(_clean_spoken_text(content[t_start:t_end]))
        part_tokens[idx + 1] = toks
        all_tokens.extend(toks)
    return part_tokens, all_tokens


def load_shorts_script_tokens(episode_dir: Path, slug: str | None = None) -> tuple[dict[int, list[str]], list[str]]:
    """Load spoken Turkish tokens for retake/trim matching from data/episodes/<slug>.json, data/scripts/<slug>.json, or senaryo.md."""
    resolved_slug = slug or infer_slug_from_dir(episode_dir)
    senaryo_path = find_episode_file(episode_dir, "senaryo.md") or (episode_dir / "senaryo.md")
    v4_ep = ROOT_DIR / "data" / "episodes" / f"{resolved_slug}.json"
    v3_ep = ROOT_DIR / "data" / "scripts" / f"{resolved_slug}.json"
    json_path = v4_ep if v4_ep.is_file() else v3_ep

    if json_path.is_file() and (
        not senaryo_path.is_file() or json_path.stat().st_mtime >= senaryo_path.stat().st_mtime
    ):
        all_toks = _load_script_tokens_from_json(resolved_slug)
        part_toks: dict[int, list[str]] = {}
        if senaryo_path.is_file():
            part_toks, _ = _parse_senaryo_md(senaryo_path)
        return part_toks, all_toks

    if senaryo_path.is_file():
        return _parse_senaryo_md(senaryo_path)

    if json_path.is_file():
        return {}, _load_script_tokens_from_json(resolved_slug)

    raise FileNotFoundError(
        f"Senaryo bulunamadi: ne '{senaryo_path}' ne de '{json_path}' mevcut."
    )


def _phrase_match_len(
    w_tokens: list[str],
    i: int,
    j: int,
    max_len: int = 8,
) -> int:
    limit = min(max_len, j - i, len(w_tokens) - j)
    matched = 0
    for k in range(limit):
        sim = token_similarity(w_tokens[i + k], w_tokens[j + k])
        if sim >= 0.78:
            matched += 1
        elif k == 0 and limit >= 2 and sim >= 0.68 and token_similarity(w_tokens[i + 1], w_tokens[j + 1]) >= 0.92:
            matched += 1
        else:
            break
    return matched


def _find_script_occurrences(
    phrase: list[str],
    script_tokens: list[str],
    search_start: int,
    search_end: int,
) -> list[int]:
    if not phrase or not script_tokens:
        return []
    m = len(phrase)
    low = max(0, search_start)
    high = min(len(script_tokens) - m, search_end)
    hits: list[int] = []
    pos = low
    while pos <= high:
        score_sum = sum(token_similarity(phrase[k], script_tokens[pos + k]) for k in range(m))
        if (score_sum / m) >= 0.78:
            hits.append(pos)
            pos += m
        else:
            pos += 1
    return hits


def _split_utterances(
    whisper_words: list[dict[str, Any]],
    pause_split_sec: float = 0.28,
) -> list[dict[str, Any]]:
    if not whisper_words:
        return []
    utterances: list[dict[str, Any]] = []
    cur_start_idx = 0
    for idx in range(1, len(whisper_words)):
        gap = float(whisper_words[idx]["start"]) - float(whisper_words[idx - 1]["end"])
        if gap >= pause_split_sec:
            utterances.append(
                {
                    "start_idx": cur_start_idx,
                    "end_idx": idx,
                    "start": float(whisper_words[cur_start_idx]["start"]),
                    "end": float(whisper_words[idx - 1]["end"]),
                    "tokens": [w["word"] for w in whisper_words[cur_start_idx:idx]],
                }
            )
            cur_start_idx = idx
    utterances.append(
        {
            "start_idx": cur_start_idx,
            "end_idx": len(whisper_words),
            "start": float(whisper_words[cur_start_idx]["start"]),
            "end": float(whisper_words[-1]["end"]),
            "tokens": [w["word"] for w in whisper_words[cur_start_idx:]],
        }
    )
    return utterances


def _align_utterance_to_script(
    u_tokens: list[str],
    script_tokens: list[str],
    center_idx: int,
    radius: int = 120,
) -> tuple[int, int, float]:
    if len(u_tokens) < 2 or not script_tokens:
        return -1, -1, 0.0

    probe = u_tokens[: min(8, len(u_tokens))]
    m = len(probe)
    low = max(0, center_idx - radius)
    high = min(len(script_tokens) - m, center_idx + radius)
    if low > high:
        return -1, -1, 0.0

    best_pos = -1
    best_score = 0.0
    for s in range(low, high + 1):
        hits = 0.0
        used: set[int] = set()
        window = script_tokens[s : min(len(script_tokens), s + m + 2)]
        for ptok in probe:
            best_sim = 0.0
            best_j = -1
            for j, wtok in enumerate(window):
                if j in used:
                    continue
                sim = token_similarity(ptok, wtok)
                if sim > best_sim:
                    best_sim = sim
                    best_j = j
            if best_sim >= 0.78 and best_j >= 0:
                hits += best_sim
                used.add(best_j)
        score = (hits / m) - 0.0015 * abs(s - center_idx)
        if score > best_score:
            best_score = score
            best_pos = s

    if best_pos < 0:
        return -1, -1, 0.0
    return best_pos, min(len(script_tokens) - 1, best_pos + len(u_tokens) - 1), best_score


def compute_script_trim_bounds(
    whisper_words: list[dict[str, Any]],
    script_tokens: list[str],
    audio_16k: np.ndarray,
    raw_duration: float,
    head_pad_sec: float = 0.12,
    tail_pad_sec: float = 0.16,
) -> tuple[float, float]:
    """Find first & last script-matched spoken words and trim leading coughs/noise and trailing noise."""
    if not whisper_words:
        return 0.0, raw_duration

    rms_db = _compute_rms_db_20ms(audio_16k)
    n_w = len(whisper_words)

    canon_w, w_idx_map = canonicalize_tokens_with_map([w["word"] for w in whisper_words])
    canon_s, _ = canonicalize_tokens_with_map(script_tokens)

    first_idx = 0
    matched_head_pos = -1
    if len(canon_s) >= 2 and len(canon_w) >= 2:
        head_script = canon_s[: min(40, len(canon_s))]
        for ck in range(min(25, len(canon_w) - 1)):
            probe = [canon_w[ck], canon_w[ck + 1]]
            hits = _find_script_occurrences(probe, head_script, 0, len(head_script))
            if hits:
                matched_head_pos = hits[0]
                best_ck = ck
                for back_ck in range(ck - 1, max(-1, ck - 4), -1):
                    gap_back = float(whisper_words[w_idx_map[back_ck + 1]]["start"]) - float(
                        whisper_words[w_idx_map[back_ck]]["end"]
                    )
                    if gap_back > 0.65:
                        break
                    s_back = matched_head_pos - (ck - back_ck)
                    if s_back >= 0 and any(
                        token_similarity(canon_w[back_ck], head_script[sc_i]) >= 0.72
                        for sc_i in range(max(0, s_back - 1), min(len(head_script), matched_head_pos))
                    ):
                        best_ck = back_ck
                first_idx = w_idx_map[best_ck]
                break

    w_first_s = float(whisper_words[first_idx]["start"])
    w_first_e = float(whisper_words[first_idx]["end"])
    onset_sec = w_first_s
    if (w_first_e - w_first_s) > 0.45:
        f0 = max(0, int(w_first_s / 0.02))
        f1 = min(len(rms_db), int(w_first_e / 0.02))
        for f_idx in range(f0, f1):
            if rms_db[f_idx] > -36.0:
                onset_sec = f_idx * 0.02
                break
    trim_start = max(0.0, round(onset_sec - head_pad_sec, 3))

    last_idx = n_w - 1
    if len(canon_s) >= 2 and len(canon_w) >= 2:
        tail_script = canon_s[max(0, len(canon_s) - 40) :]
        for ck in range(len(canon_w) - 1, max(0, len(canon_w) - 25), -1):
            if ck - 1 < 0:
                break
            probe = [canon_w[ck - 1], canon_w[ck]]
            if _find_script_occurrences(probe, tail_script, 0, len(tail_script)):
                next_orig = w_idx_map[ck + 1] if ck + 1 < len(w_idx_map) else n_w
                last_idx = max(w_idx_map[ck], next_orig - 1)
                break

    w_last_s = float(whisper_words[last_idx]["start"])
    w_last_e = float(whisper_words[last_idx]["end"])
    offset_sec = w_last_e
    f0 = max(0, int(w_last_s / 0.02))
    f1 = min(len(rms_db) - 1, int(min(raw_duration, w_last_e + 0.15) / 0.02))
    for f_idx in range(f1, f0 - 1, -1):
        if rms_db[f_idx] > -40.0:
            offset_sec = (f_idx + 1) * 0.02
            break
    trim_end = min(raw_duration, round(offset_sec + tail_pad_sec, 3))
    if trim_end <= trim_start + 0.2:
        return 0.0, raw_duration
    return trim_start, trim_end


def detect_retake_cuts(
    whisper_words: list[dict[str, Any]],
    script_tokens: list[str],
    trim_start: float,
    trim_end: float,
) -> tuple[list[dict[str, Any]], list[tuple[float, float]]]:
    """
    Detect stutters and full-sentence restarts inside [trim_start, trim_end]:
    1) prefix_restart: Prefix restarts & consecutive 2+ word n-gram repeats verified against script_tokens
       (plus 1-token stumble tolerance).
    2) script_backward_jump: Utterance-level restarts jumping backward in script tokens.
    """
    if not whisper_words:
        return [], [(trim_start, trim_end)]

    w_tokens = [w["word"] for w in whisper_words]
    n_w = len(w_tokens)
    canon_s, _ = canonicalize_tokens_with_map(script_tokens)
    canon_w, w_idx_map = canonicalize_tokens_with_map(w_tokens)
    n_cw = len(canon_w)
    n_s = max(1, len(canon_s))

    raw_cuts: list[dict[str, Any]] = []
    script_cursor = 0

    # Pass 1: Prefix restarts & consecutive 2+ word repeats
    ci = 0
    while ci < n_cw - 1:
        i = w_idx_map[ci]
        expected_script = round((ci / max(1, n_cw)) * n_s)
        script_cursor = max(script_cursor, expected_script - 30)

        matched_cut = None
        max_cj = min(n_cw - 1, ci + 26)
        for cj in range(ci + 1, max_cj + 1):
            j = w_idx_map[cj]
            time_span = float(whisper_words[j]["start"]) - float(whisper_words[i]["start"])
            if time_span > 26.0:
                break

            match_len = _phrase_match_len(canon_w, ci, cj, max_len=8)

            # 1-token stumble tolerance: W[ci] == W[cj] and W[ci+2:ci+4] == W[cj+1:cj+3]
            if match_len == 1 and (cj - ci) >= 3 and (cj + 2) < n_cw:
                if (
                    token_similarity(canon_w[ci + 2], canon_w[cj + 1]) >= 0.78
                    and token_similarity(canon_w[ci + 3] if ci + 3 < cj else "", canon_w[cj + 2]) >= 0.78
                ):
                    match_len = 3

            gap_before_j = float(whisper_words[j]["start"]) - float(whisper_words[j - 1]["end"])
            matched_chars = sum(len(t) for t in canon_w[cj : cj + match_len])

            two_word_tight = False
            if (
                match_len == 2
                and (cj - ci) <= 7
                and matched_chars >= 6
                and (cj - ci <= 3 or gap_before_j >= 0.20)
                and (cj + 1) < n_cw
            ):
                sim0 = token_similarity(canon_w[ci], canon_w[cj])
                sim1 = token_similarity(canon_w[ci + 1], canon_w[cj + 1])
                two_word_tight = (sim0 >= 0.88 and sim1 >= 0.88) or (
                    (cj - ci) <= 5 and max(sim0, sim1) >= 0.92 and min(sim0, sim1) >= 0.68
                )
            is_candidate = (match_len >= 3 and matched_chars >= 8) or two_word_tight
            if not is_candidate:
                continue

            phrase_canon = canon_w[cj : min(n_cw, cj + match_len)]
            occ = _find_script_occurrences(
                phrase_canon,
                canon_s,
                script_cursor - 40,
                script_cursor + 150,
            )
            if occ:
                nearest = min(occ, key=lambda idx: abs(idx - expected_script))
                nearby_dupes = [o for o in occ if abs(o - nearest) <= 28]
                if len(nearby_dupes) >= 2:
                    continue
                if (cj - ci) >= 4:
                    span_canon = canon_w[ci:cj]
                    script_before = canon_s[max(0, nearest - len(span_canon) - 6) : nearest]
                    if span_canon and script_before:
                        pre_hits = sum(
                            1 for st in span_canon if any(token_similarity(st, sb) >= 0.82 for sb in script_before)
                        )
                        if (pre_hits / len(span_canon)) >= 0.65:
                            continue
                script_cursor = max(script_cursor, nearest)

            phrase_end_w = w_idx_map[cj + match_len] if (cj + match_len) < n_cw else n_w
            matched_cut = {
                "start_idx": i,
                "end_idx": j,
                "next_ci": cj,
                "startSec": float(whisper_words[i]["start"]),
                "endSec": float(whisper_words[j]["start"]),
                "reason": "prefix_restart",
                "discardedText": " ".join(w["raw"] for w in whisper_words[i:j]),
                "keptRestart": " ".join(w["raw"] for w in whisper_words[j : min(n_w, phrase_end_w + 1)]),
            }
            break

        if matched_cut:
            raw_cuts.append(matched_cut)
            ci = matched_cut["next_ci"]
        else:
            ci += 1

    # Pass 2: Utterance-level backward jump in script alignment
    utterances = _split_utterances(whisper_words, pause_split_sec=0.28)
    u_cursor = 0
    u_spans: list[tuple[int, int, float, list[str]]] = []
    for utt in utterances:
        approx_s = round((utt["start_idx"] / max(1, n_w)) * n_s)
        u_cursor = max(u_cursor, approx_s - 30)
        utt_canon, _ = canonicalize_tokens_with_map(utt["tokens"])
        if len(utt_canon) < 3:
            u_spans.append((-1, -1, 0.0, utt_canon))
            continue
        s0, s1, sc = _align_utterance_to_script(utt_canon, canon_s, u_cursor, radius=130)
        u_spans.append((s0, s1, sc, utt_canon))
        if sc >= 0.65 and s1 >= 0:
            u_cursor = max(u_cursor, s0)

    for m in range(len(utterances) - 1):
        s0_a, s1_a, sc_a, canon_a = u_spans[m]
        if sc_a < 0.60 or s0_a < 0 or len(canon_a) < 3:
            continue
        for k in range(m + 1, min(len(utterances), m + 3)):
            if utterances[k]["start"] - utterances[m]["start"] > 28.0:
                break
            s0_b, s1_b, sc_b, canon_b = u_spans[k]
            if sc_b < 0.65 or s0_b < 0 or len(canon_b) < 3:
                continue
            shared_tokens = sum(
                1 for tb in canon_b[:6] if any(token_similarity(tb, ta) >= 0.85 for ta in canon_a)
            )
            if s0_b <= s1_a - 2 and s0_b <= s0_a + 3 and shared_tokens >= 2:
                probe_len = min(3, len(canon_b))
                occ = _find_script_occurrences(
                    canon_b[:probe_len],
                    canon_s,
                    max(0, s0_b - 5),
                    s1_a + 20,
                )
                if len(occ) >= 2:
                    continue
                raw_cuts.append(
                    {
                        "start_idx": utterances[m]["start_idx"],
                        "end_idx": utterances[k]["start_idx"],
                        "startSec": utterances[m]["start"],
                        "endSec": utterances[k]["start"],
                        "reason": "script_backward_jump",
                        "discardedText": " ".join(
                            w["raw"]
                            for w in whisper_words[utterances[m]["start_idx"] : utterances[k]["start_idx"]]
                        ),
                        "keptRestart": " ".join(
                            w["raw"]
                            for w in whisper_words[
                                utterances[k]["start_idx"] : min(n_w, utterances[k]["start_idx"] + 5)
                            ]
                        ),
                    }
                )
                break

    if not raw_cuts:
        return [], [(trim_start, trim_end)]

    padded: list[dict[str, Any]] = []
    for c in sorted(raw_cuts, key=lambda x: (x["startSec"], x["endSec"])):
        prev_idx = c["start_idx"] - 1
        prev_word_end = float(whisper_words[prev_idx]["end"]) if prev_idx >= 0 else trim_start
        safe_start = max(trim_start, prev_word_end + 0.05, c["startSec"] - 0.05)
        safe_end = min(trim_end, max(safe_start, c["endSec"] - 0.05))
        if safe_end - safe_start < 0.14:
            continue
        padded.append({**c, "cutStart": round(safe_start, 3), "cutEnd": round(safe_end, 3)})

    merged_cuts: list[dict[str, Any]] = []
    for c in padded:
        if not merged_cuts or c["cutStart"] > merged_cuts[-1]["cutEnd"] + 0.12:
            merged_cuts.append(dict(c))
        else:
            prev = merged_cuts[-1]
            prev["cutEnd"] = max(prev["cutEnd"], c["cutEnd"])
            prev["end_idx"] = max(prev["end_idx"], c["end_idx"])
            if c["discardedText"] and c["discardedText"] not in prev["discardedText"]:
                prev["discardedText"] = f"{prev['discardedText']} | {c['discardedText']}"
            prev["keptRestart"] = c["keptRestart"]

    keep_segments: list[tuple[float, float]] = []
    cursor = trim_start
    for c in merged_cuts:
        if c["cutStart"] > cursor + 0.05:
            keep_segments.append((round(cursor, 3), round(c["cutStart"], 3)))
        cursor = max(cursor, c["cutEnd"])
    if trim_end > cursor + 0.05:
        keep_segments.append((round(cursor, 3), round(trim_end, 3)))

    if not keep_segments:
        keep_segments = [(trim_start, trim_end)]

    return merged_cuts, keep_segments


def detect_long_silences(
    ffmpeg_bin: str,
    audio_path: Path,
    min_silence_sec: float = DEFAULT_SILENCE_THRESHOLD_SEC,
    noise_db: str | None = None,
) -> list[tuple[float, float]]:
    if noise_db is None:
        audio_16k = decode_audio_for_whisper(ffmpeg_bin, audio_path)
        rms_db = _compute_rms_db_20ms(audio_16k)
        p15 = float(np.percentile(rms_db, 15))
        p85 = float(np.percentile(rms_db, 85))
        if (p85 - p15) >= 15.0:
            thresh_val = max(-38.0, min(-27.0, max(p15 + 9.0, p85 - 19.0)))
            resolved_noise = f"{thresh_val:.1f}dB"
        else:
            resolved_noise = "-36.0dB"
    else:
        resolved_noise = noise_db

    cmd = [
        ffmpeg_bin,
        "-i",
        str(audio_path),
        "-af",
        f"silencedetect=noise={resolved_noise}:d={min_silence_sec:.2f}",
        "-f",
        "null",
        "-",
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if proc.returncode != 0:
        raise RuntimeError(f"FFmpeg silencedetect hatasi:\n{proc.stderr}")

    silences: list[tuple[float, float]] = []
    cur_start: float | None = None
    for line in proc.stderr.splitlines():
        m_start = re.search(r"silence_start:\s*([0-9.]+)", line)
        if m_start:
            cur_start = float(m_start.group(1))
            continue
        m_end = re.search(r"silence_end:\s*([0-9.]+)\s*\|\s*silence_duration:\s*([0-9.]+)", line)
        if m_end and cur_start is not None:
            end_val = float(m_end.group(1))
            dur_val = float(m_end.group(2))
            if dur_val > min_silence_sec:
                silences.append((cur_start, end_val))
            cur_start = None
    return silences


def _silence_to_keep_segments(
    silences: list[tuple[float, float]],
    total_duration: float,
    silence_keep_sec: float = DEFAULT_SILENCE_KEEP_SEC,
) -> list[tuple[float, float]]:
    if not silences:
        return [(0.0, total_duration)]

    half_keep = silence_keep_sec / 2.0
    cuts: list[tuple[float, float]] = []
    for s, e in silences:
        if s <= 0.05:
            cut_e = max(0.0, e - half_keep)
            if cut_e > 0.05:
                cuts.append((0.0, round(cut_e, 3)))
        elif e >= total_duration - 0.05:
            cut_s = min(total_duration, s + half_keep)
            if total_duration - cut_s > 0.05:
                cuts.append((round(cut_s, 3), round(total_duration, 3)))
        else:
            cut_s = s + half_keep
            cut_e = e - half_keep
            if cut_e > cut_s + 0.02:
                cuts.append((round(cut_s, 3), round(cut_e, 3)))

    if not cuts:
        return [(0.0, total_duration)]

    keeps: list[tuple[float, float]] = []
    cursor = 0.0
    for cs, ce in cuts:
        if cs > cursor + 0.02:
            keeps.append((round(cursor, 3), round(cs, 3)))
        cursor = max(cursor, ce)
    if total_duration > cursor + 0.02:
        keeps.append((round(cursor, 3), round(total_duration, 3)))
    return keeps or [(0.0, total_duration)]


def _render_spliced_segments(
    ffmpeg_bin: str,
    input_wav: Path,
    keep_segments: list[tuple[float, float]],
    output_wav: Path,
    post_filter: str | None = None,
) -> None:
    if len(keep_segments) == 1 and keep_segments[0][0] <= 0.01 and not post_filter:
        shutil.copy2(input_wav, output_wav)
        return

    if len(keep_segments) == 1:
        s, e = keep_segments[0]
        tail = f",{post_filter}" if post_filter else ""
        filter_complex = f"[0:a]atrim=start={s:.3f}:end={e:.3f},asetpts=PTS-STARTPTS{tail}[out]"
    else:
        filter_parts: list[str] = []
        labels: list[str] = []
        for idx, (s, e) in enumerate(keep_segments):
            dur = max(0.02, e - s)
            fade_dur = min(0.006, dur / 4.0)
            fade_out_st = max(0.0, dur - fade_dur)
            lbl = f"seg{idx}"
            filter_parts.append(
                f"[0:a]atrim=start={s:.3f}:end={e:.3f},asetpts=PTS-STARTPTS,"
                f"afade=t=in:st=0:d={fade_dur:.4f},"
                f"afade=t=out:st={fade_out_st:.4f}:d={fade_dur:.4f}[{lbl}]"
            )
            labels.append(f"[{lbl}]")
        joined = "".join(labels)
        tail = f",{post_filter}" if post_filter else ""
        filter_parts.append(f"{joined}concat=n={len(labels)}:v=0:a=1{tail}[out]")
        filter_complex = ";".join(filter_parts)

    cmd = [
        ffmpeg_bin,
        "-y",
        "-i",
        str(input_wav),
        "-filter_complex",
        filter_complex,
        "-map",
        "[out]",
        "-ar",
        "48000",
        "-ac",
        "2",
        "-c:a",
        "pcm_s16le",
        str(output_wav),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if proc.returncode != 0:
        raise RuntimeError(f"FFmpeg ses birlestirme/temizleme hatasi:\n{proc.stderr}")


def apply_patch_ek(
    ffmpeg_bin: str,
    ffprobe_bin: str,
    runner: WhisperRunner,
    unit_label: str,
    main_wav: Path,
    patch_file: Path,
    script_tokens: list[str],
    tmp_dir: Path,
) -> tuple[Path, dict[str, Any] | None]:
    """Patch main_wav from anchor words matched in an *_ek.* retake file."""
    ek_wav = tmp_dir / f"{unit_label}_ek_std.wav"
    standardize_to_wav(ffmpeg_bin, patch_file, ek_wav)
    ek_16k = decode_audio_for_whisper(ffmpeg_bin, ek_wav)
    ek_words = transcribe_two_pass(runner, ek_16k, script_tokens)
    if len(ek_words) < 2:
        print(f"[WARN] {patch_file.name} icinde yeterli kelime tespit edilemedi; yama atlandi.")
        return main_wav, None

    anchor_len = min(4, len(ek_words))
    anchor = [w["word"] for w in ek_words[:anchor_len]]
    ek_tokens = [w["word"] for w in ek_words]

    main_16k = decode_audio_for_whisper(ffmpeg_bin, main_wav)
    main_words = transcribe_two_pass(runner, main_16k, script_tokens)
    main_tokens = [w["word"] for w in main_words]

    best_idx = -1
    best_score = 0.0
    for probe_len in (anchor_len, min(3, anchor_len)):
        if probe_len < 2:
            continue
        probe = anchor[:probe_len]
        for idx in range(0, len(main_tokens) - probe_len + 1):
            score = sum(token_similarity(probe[k], main_tokens[idx + k]) for k in range(probe_len)) / probe_len
            if score >= 0.78 and score > best_score:
                best_score = score
                best_idx = idx
        if best_idx >= 0:
            break

    if best_idx < 0:
        print(
            f"[WARN] {patch_file.name} acilis kelimeleri ({' '.join(anchor)}) "
            f"kayitta bulunamadi; sonuna ekleniyor."
        )
        cut_sec = get_audio_duration(ffprobe_bin, main_wav)
    else:
        prev_end = float(main_words[best_idx - 1]["end"]) if best_idx > 0 else 0.0
        cur_start = float(main_words[best_idx]["start"])
        cut_sec = 0.0 if best_idx == 0 else (min(cur_start, prev_end + 0.08) if cur_start > prev_end else max(0.0, cur_start))

    ek_dur = get_audio_duration(ffprobe_bin, ek_wav)
    ek_onset = float(ek_words[0]["start"])
    ek_start = max(0.0, ek_onset - 0.10)
    ek_end = min(ek_dur, float(ek_words[-1]["end"]) + 0.16)

    patched_wav = tmp_dir / f"{unit_label}_patched.wav"
    if cut_sec <= 0.08:
        _render_spliced_segments(ffmpeg_bin, ek_wav, [(ek_start, ek_end)], patched_wav)
    else:
        cmd = [
            ffmpeg_bin,
            "-y",
            "-i",
            str(main_wav),
            "-i",
            str(ek_wav),
            "-filter_complex",
            (
                f"[0:a]atrim=start=0:end={cut_sec:.3f},asetpts=PTS-STARTPTS,"
                f"afade=t=out:st={max(0.0, cut_sec - 0.008):.4f}:d=0.008[p1];"
                f"[1:a]atrim=start={ek_start:.3f}:end={ek_end:.3f},asetpts=PTS-STARTPTS,"
                f"afade=t=in:st=0:d=0.008[p2];"
                "[p1][p2]concat=n=2:v=0:a=1[out]"
            ),
            "-map",
            "[out]",
            "-ar",
            "48000",
            "-ac",
            "2",
            "-c:a",
            "pcm_s16le",
            str(patched_wav),
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
        if proc.returncode != 0:
            raise RuntimeError(f"ek yama birlestirme hatasi:\n{proc.stderr}")

    patch_info = {
        "patchFile": patch_file.name,
        "anchorWords": anchor,
        "matchedScore": round(best_score, 3),
        "cutMainAtSec": round(cut_sec, 3),
        "ekUsedSpan": [round(ek_start, 3), round(ek_end, 3)],
    }
    return patched_wav, patch_info


def process_single_unit(
    ffmpeg_bin: str,
    ffprobe_bin: str,
    runner: WhisperRunner,
    unit_num: int,
    source_file: Path,
    patch_file: Path | None,
    script_tokens: list[str],
    tmp_dir: Path,
) -> tuple[Path, dict[str, Any], list[dict[str, Any]]]:
    tag = f"part{unit_num}" if unit_num > 0 else "full"
    std_wav = tmp_dir / f"{tag}_std.wav"
    standardize_to_wav(ffmpeg_bin, source_file, std_wav)

    patch_info = None
    active_wav = std_wav
    if patch_file is not None:
        active_wav, patch_info = apply_patch_ek(
            ffmpeg_bin=ffmpeg_bin,
            ffprobe_bin=ffprobe_bin,
            runner=runner,
            unit_label=tag,
            main_wav=std_wav,
            patch_file=patch_file,
            script_tokens=script_tokens,
            tmp_dir=tmp_dir,
        )

    raw_dur = get_audio_duration(ffprobe_bin, active_wav)
    audio_16k = decode_audio_for_whisper(ffmpeg_bin, active_wav)
    whisper_words = transcribe_two_pass(runner, audio_16k, script_tokens)

    trim_start, trim_end = compute_script_trim_bounds(
        whisper_words, script_tokens, audio_16k, raw_dur
    )
    cuts, keep_segments = detect_retake_cuts(
        whisper_words, script_tokens, trim_start, trim_end
    )

    cleaned_unit_wav = tmp_dir / f"{tag}_retakes_removed.wav"
    _render_spliced_segments(ffmpeg_bin, active_wav, keep_segments, cleaned_unit_wav)

    label = f"Parca {unit_num}" if unit_num > 0 else "Shorts Kaydi"
    print(
        f"[{label}] Trim: [{trim_start:.2f}s .. {trim_end:.2f}s] / {raw_dur:.2f}s | "
        f"Kesilen tekrar: {len(cuts)}"
    )
    for idx, c in enumerate(cuts, start=1):
        print(
            f"  {idx:02d}. [{c['cutStart']:.2f}s - {c['cutEnd']:.2f}s] ({c['reason']}): "
            f"KESILEN='{c['discardedText']}' -> KALAN='{c['keptRestart']}'"
        )

    unit_report = {
        "unit": unit_num,
        "file": source_file.name,
        "patch": patch_info,
        "rawDurationSec": round(raw_dur, 3),
        "autoTrim": [trim_start, trim_end],
        "cutsCount": len(cuts),
        "cuts": cuts,
        "keepSegments": [[s, e] for s, e in keep_segments],
    }
    return cleaned_unit_wav, unit_report, whisper_words


def build_clean_audio(
    ffmpeg_bin: str,
    ffprobe_bin: str,
    merged_wav: Path,
    keep_segments: list[tuple[float, float]],
    output_clean_wav: Path,
    tmp_dir: Path,
    silence_threshold_sec: float = DEFAULT_SILENCE_THRESHOLD_SEC,
    silence_keep_sec: float = DEFAULT_SILENCE_KEEP_SEC,
) -> None:
    """Splice keep_segments, compress silences >0.55s down to 0.20s, and normalize to -14 LUFS."""
    tmp_dir.mkdir(parents=True, exist_ok=True)
    if len(keep_segments) > 1 or keep_segments[0][0] > 0.02:
        post_retake_wav = tmp_dir / "post_retake.wav"
        _render_spliced_segments(ffmpeg_bin, merged_wav, keep_segments, post_retake_wav)
    else:
        post_retake_wav = merged_wav

    post_dur = get_audio_duration(ffprobe_bin, post_retake_wav)
    silences = detect_long_silences(
        ffmpeg_bin,
        post_retake_wav,
        min_silence_sec=silence_threshold_sec,
    )
    silence_keeps = _silence_to_keep_segments(
        silences,
        post_dur,
        silence_keep_sec=silence_keep_sec,
    )
    print(
        f"[FFMPEG] {len(silences)} adet >{silence_threshold_sec:.2f}s sessizlik "
        f"{silence_keep_sec:.2f}s'ye dusuruluyor ve -14 LUFS normalize ediliyor..."
    )
    _render_spliced_segments(
        ffmpeg_bin,
        post_retake_wav,
        silence_keeps,
        output_clean_wav,
        post_filter="loudnorm=I=-14:TP=-1.0:LRA=11",
    )


def run_clean_retakes(
    episode_dir: Path,
    slug: str | None = None,
    explicit_audio: str | None = None,
    model_size: str = "small",
    dry_run: bool = False,
    silence_threshold_sec: float = DEFAULT_SILENCE_THRESHOLD_SEC,
    silence_keep_sec: float = DEFAULT_SILENCE_KEEP_SEC,
) -> dict[str, Any]:
    """Run auto-trim, retake/stutter cutting, 0.55s->0.20s silence compression, and -14 LUFS normalization."""
    ffmpeg_bin, ffprobe_bin = find_ffmpeg_pair()
    discovered = discover_shorts_audio(episode_dir, explicit_audio)
    part_tokens_map, all_tokens = load_shorts_script_tokens(episode_dir, slug=slug)
    runner = WhisperRunner(model_size)

    tmp_dir = episode_dir / "_tmp_retake"
    tmp_dir.mkdir(parents=True, exist_ok=True)

    try:
        cleaned_unit_wavs: list[Path] = []
        unit_reports: list[dict[str, Any]] = []
        all_cuts_flat: list[dict[str, Any]] = []
        raw_words_dump: list[dict[str, Any]] = []
        raw_time_offset = 0.0

        for unit_num, src_file in discovered["parts"]:
            target_tokens = (
                part_tokens_map.get(unit_num)
                if (discovered["mode"] == "parts" and unit_num in part_tokens_map)
                else all_tokens
            )
            patch_file = discovered["patches"].get(unit_num)
            unit_wav, u_report, u_words = process_single_unit(
                ffmpeg_bin=ffmpeg_bin,
                ffprobe_bin=ffprobe_bin,
                runner=runner,
                unit_num=unit_num,
                source_file=src_file,
                patch_file=patch_file,
                script_tokens=target_tokens,
                tmp_dir=tmp_dir,
            )
            cleaned_unit_wavs.append(unit_wav)
            unit_reports.append(u_report)

            for c in u_report["cuts"]:
                all_cuts_flat.append({"unit": unit_num, "file": src_file.name, **c})

            for w in u_words:
                raw_words_dump.append(
                    {
                        **w,
                        "unit": unit_num,
                        "start": round(w["start"] + raw_time_offset, 3),
                        "end": round(w["end"] + raw_time_offset, 3),
                    }
                )
            raw_time_offset += u_report["rawDurationSec"]

        merged_clean_pre_sil = tmp_dir / "merged_pre_silence.wav"
        if len(cleaned_unit_wavs) == 1:
            shutil.copy2(cleaned_unit_wavs[0], merged_clean_pre_sil)
        else:
            concat_txt = tmp_dir / "concat_units.txt"
            concat_txt.write_text(
                "\n".join(f"file '{p.name}'" for p in cleaned_unit_wavs) + "\n",
                encoding="utf-8",
            )
            proc = subprocess.run(
                [
                    ffmpeg_bin,
                    "-y",
                    "-f",
                    "concat",
                    "-safe",
                    "0",
                    "-i",
                    str(concat_txt),
                    "-c:a",
                    "pcm_s16le",
                    str(merged_clean_pre_sil),
                ],
                cwd=str(tmp_dir),
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
            )
            if proc.returncode != 0:
                raise RuntimeError(f"Temizlenmis parca birlestirme hatasi:\n{proc.stderr}")

        pre_sil_dur = get_audio_duration(ffprobe_bin, merged_clean_pre_sil)
        output_clean_wav = resolve_episode_write_path(episode_dir, "audio_clean.wav", SUBDIR_SYNC)
        clean_duration = pre_sil_dur

        if not dry_run:
            build_clean_audio(
                ffmpeg_bin=ffmpeg_bin,
                ffprobe_bin=ffprobe_bin,
                merged_wav=merged_clean_pre_sil,
                keep_segments=[(0.0, pre_sil_dur)],
                output_clean_wav=output_clean_wav,
                tmp_dir=tmp_dir,
                silence_threshold_sec=silence_threshold_sec,
                silence_keep_sec=silence_keep_sec,
            )
            clean_duration = get_audio_duration(ffprobe_bin, output_clean_wav)
            print(
                f"[OK] Temiz Shorts sesi hazir: {output_clean_wav.name} "
                f"({raw_time_offset:.2f} sn ham -> {clean_duration:.2f} sn temiz)"
            )

        raw_cache_path = resolve_episode_write_path(episode_dir, "whisper_raw_words.json", SUBDIR_SYNC)
        raw_cache_path.write_text(
            json.dumps({"model": model_size, "words": raw_words_dump}, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

        report = {
            "episode_dir": str(episode_dir),
            "slug": slug or infer_slug_from_dir(episode_dir),
            "mode": discovered["mode"],
            "rawDurationSec": round(raw_time_offset, 3),
            "cleanDurationSec": round(clean_duration, 3) if not dry_run else None,
            "cutsCount": len(all_cuts_flat),
            "cuts": all_cuts_flat,
            "units": unit_reports,
            "silenceRule": f">{silence_threshold_sec:.2f}s -> {silence_keep_sec:.2f}s",
            "loudnessTarget": "-14 LUFS",
        }
        report_path = resolve_episode_write_path(episode_dir, "retake_report.json", SUBDIR_SYNC)
        report_path.write_text(
            json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        return report
    finally:
        if tmp_dir.exists():
            shutil.rmtree(tmp_dir, ignore_errors=True)


def main() -> int:
    configure_utf8_io()
    parser = argparse.ArgumentParser(
        description="Shorts ses temizleme, otomatik tekrar kesme (0.55s -> 0.20s) ve -14 LUFS normalizasyonu"
    )
    parser.add_argument("--episode-dir", help="Bolum klasoru (ornek: output/2026-11-25_harmonic-drive-disli-sistemi)")
    parser.add_argument("--slug", help="Konu slug (episode-dir verilmezse output/*_<slug> otomatik cozulur)")
    parser.add_argument("--audio", help="Opsiyonel kaynak ses dosyasi yolu")
    parser.add_argument(
        "--model",
        default="small",
        choices=["tiny", "base", "small", "medium", "large-v3"],
        help="faster-whisper model boyutu (varsayilan: small)",
    )
    parser.add_argument(
        "--silence-threshold",
        type=float,
        default=DEFAULT_SILENCE_THRESHOLD_SEC,
        help=f"Kirpilacak uzun sessizlik esigi sn (varsayilan: {DEFAULT_SILENCE_THRESHOLD_SEC})",
    )
    parser.add_argument(
        "--silence-keep",
        type=float,
        default=DEFAULT_SILENCE_KEEP_SEC,
        help=f"Hedeflenen ara sessizlik suresi sn (varsayilan: {DEFAULT_SILENCE_KEEP_SEC})",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Ses dosyasi yazmadan yalnizca retake_report.json uret",
    )
    args = parser.parse_args()

    ep_dir = resolve_episode_dir(slug=args.slug, episode_dir=args.episode_dir)
    run_clean_retakes(
        episode_dir=ep_dir,
        slug=args.slug,
        explicit_audio=args.audio,
        model_size=args.model,
        dry_run=args.dry_run,
        silence_threshold_sec=args.silence_threshold,
        silence_keep_sec=args.silence_keep,
    )
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"[clean_retakes ERROR] {exc}", file=sys.stderr)
        raise SystemExit(1)
