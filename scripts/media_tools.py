"""Shared utilities for FFmpeg/FFprobe discovery, UTF-8 I/O setup, and Whisper audio decoding on Windows."""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any


SUBDIR_SENARYO = "01_senaryo"
SUBDIR_RAW_AUDIO = "02_ham_ses"
SUBDIR_SYNC = "03_ses_ve_senkron"
RAW_AUDIO_EXTENSIONS = (".wav", ".mp3", ".m4a", ".flac", ".ogg", ".aac")
EXCLUDED_RAW_AUDIO_NAMES = {
    "audio_clean.wav",
    "ambient_bed.wav",
    "audio_mix.wav",
    "audio_raw_merged.wav",
    "active_voiceover.wav",
    "voiceover.mp3",
}
_SENARYO_STAGE_FILES = {
    "senaryo.md",
    "okuma_rehberi.pdf",
    "okuma_rehberi.md",
    "okuma_rehberi_taslak.md",
    "episode_data.json",
    "active_episode.json",
}
_SYNC_STAGE_FILES = {
    "audio_clean.wav",
    "retake_report.json",
    "whisper_words.json",
    "whisper_raw_words.json",
}


def find_episode_file(
    episode_dir: Path,
    filename: str,
    search_subdirs: tuple[str, ...] = (SUBDIR_SENARYO, SUBDIR_SYNC, SUBDIR_RAW_AUDIO),
) -> Path | None:
    """Locate a file in episode_dir root first, falling back to organized subfolders."""
    root_cand = episode_dir / filename
    if root_cand.is_file():
        return root_cand
    for sub in search_subdirs:
        sub_cand = episode_dir / sub / filename
        if sub_cand.is_file():
            return sub_cand
    return None


def resolve_episode_write_path(
    episode_dir: Path,
    filename: str,
    prefer_subdir: str | None = None,
) -> Path:
    """Write into prefer_subdir if already organized, otherwise episode_dir root."""
    if prefer_subdir:
        sub_dir = episode_dir / prefer_subdir
        if sub_dir.is_dir() and not (episode_dir / filename).is_file():
            sub_dir.mkdir(parents=True, exist_ok=True)
            return sub_dir / filename
    return episode_dir / filename


def collect_raw_audio_dirs(episode_dir: Path) -> list[Path]:
    """Return existing raw audio search dirs (02_ham_ses first, root last so root overrides ties)."""
    dirs: list[Path] = []
    raw_sub = episode_dir / SUBDIR_RAW_AUDIO
    if raw_sub.is_dir():
        dirs.append(raw_sub)
    if episode_dir.is_dir():
        dirs.append(episode_dir)
    return dirs


def organize_episode_dir(episode_dir: Path) -> dict[str, list[str]]:
    """
    Move Shorts intermediate files into 01_senaryo/, 02_ham_ses/, and 03_ses_ve_senkron/,
    leaving only final .mp4, _yayin.txt, and _thumb.png in episode_dir root.
    """
    sub_senaryo = episode_dir / SUBDIR_SENARYO
    sub_raw = episode_dir / SUBDIR_RAW_AUDIO
    sub_sync = episode_dir / SUBDIR_SYNC

    moved: dict[str, list[str]] = {
        SUBDIR_SENARYO: [],
        SUBDIR_RAW_AUDIO: [],
        SUBDIR_SYNC: [],
    }

    for item in sorted(episode_dir.iterdir()):
        if not item.is_file():
            continue
        low = item.name.lower()
        target_dir: Path | None = None
        target_key: str | None = None

        if low in _SENARYO_STAGE_FILES or low.startswith("okuma_rehberi."):
            target_dir, target_key = sub_senaryo, SUBDIR_SENARYO
        elif low in _SYNC_STAGE_FILES or (low.startswith("whisper_") and low.endswith(".json")):
            target_dir, target_key = sub_sync, SUBDIR_SYNC
        elif low.endswith(RAW_AUDIO_EXTENSIONS) and low not in EXCLUDED_RAW_AUDIO_NAMES:
            target_dir, target_key = sub_raw, SUBDIR_RAW_AUDIO

        if target_dir is None or target_key is None:
            continue

        target_dir.mkdir(parents=True, exist_ok=True)
        dest = target_dir / item.name
        if dest.exists():
            dest.unlink()
        shutil.move(str(item), str(dest))
        moved[target_key].append(item.name)

    return moved


def configure_utf8_io() -> None:
    """Ensure stdout/stderr never crash on Turkish characters in Windows consoles."""
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            try:
                stream.reconfigure(encoding="utf-8", errors="replace")
            except Exception:
                pass


def _is_usable_ffmpeg(path_str: str | None) -> bool:
    if not path_str:
        return False
    p = Path(path_str)
    if not p.is_file():
        return False
    # Exclude minimal embedded builds (e.g., SolidWorks FloXpress) lacking ffprobe/loudnorm
    lowered = str(p).lower()
    if "floxpress" in lowered or "solidworks" in lowered:
        return False
    return True


def find_ffmpeg_pair() -> tuple[str, str]:
    """Locate full-featured ffmpeg and ffprobe executables on PATH or common Windows install paths."""
    ffmpeg_path = shutil.which("ffmpeg")
    ffprobe_path = shutil.which("ffprobe")

    if _is_usable_ffmpeg(ffmpeg_path) and ffprobe_path and Path(ffprobe_path).is_file():
        return str(ffmpeg_path), str(ffprobe_path)

    local_app = os.environ.get("LOCALAPPDATA", "")
    user_profile = os.environ.get("USERPROFILE", "")
    candidates: list[Path] = []

    if local_app:
        candidates.append(Path(local_app) / "Microsoft" / "WinGet" / "Links")
        winget_pkgs = Path(local_app) / "Microsoft" / "WinGet" / "Packages"
        if winget_pkgs.is_dir():
            for pkg_dir in winget_pkgs.glob("Gyan.FFmpeg*"):
                for bin_dir in pkg_dir.rglob("bin"):
                    candidates.append(bin_dir)

    if user_profile:
        candidates.append(Path(user_profile) / "scoop" / "shims")

    candidates.extend([
        Path(r"C:\ffmpeg\bin"),
        Path(r"C:\ProgramData\chocolatey\bin"),
        Path(r"C:\Program Files\ffmpeg\bin"),
    ])

    resolved_ffmpeg: str | None = ffmpeg_path if _is_usable_ffmpeg(ffmpeg_path) else None
    resolved_ffprobe: str | None = ffprobe_path if (ffprobe_path and Path(ffprobe_path).is_file()) else None

    for folder in candidates:
        if not folder.is_dir():
            continue
        f_exe = folder / "ffmpeg.exe"
        p_exe = folder / "ffprobe.exe"
        if not resolved_ffmpeg and f_exe.is_file():
            resolved_ffmpeg = str(f_exe)
        if not resolved_ffprobe and p_exe.is_file():
            resolved_ffprobe = str(p_exe)
        if resolved_ffmpeg and resolved_ffprobe:
            return resolved_ffmpeg, resolved_ffprobe

    raise FileNotFoundError(
        "Tam ozellikli ffmpeg.exe ve ffprobe.exe bulunamadi. "
        "Lutfen FFmpeg kurulumunu tamamlayin veya PATH'e ekleyin."
    )


def get_audio_duration(ffprobe_bin: str, audio_path: Path) -> float:
    """Return media duration in seconds using ffprobe."""
    cmd = [
        ffprobe_bin,
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        str(audio_path),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, check=True)
    return float(res.stdout.strip())


def decode_audio_for_whisper(
    ffmpeg_bin: str,
    audio_path: Path,
    sample_rate: int = 16000,
) -> Any:
    """Decode any audio stream into a 16 kHz mono float32 numpy array via FFmpeg."""
    import numpy as np

    cmd = [
        ffmpeg_bin,
        "-nostdin",
        "-threads",
        "0",
        "-i",
        str(audio_path),
        "-f",
        "f32le",
        "-ac",
        "1",
        "-acodec",
        "pcm_f32le",
        "-ar",
        str(sample_rate),
        "pipe:1",
    ]
    proc = subprocess.run(cmd, capture_output=True)
    if proc.returncode != 0:
        err = proc.stderr.decode("utf-8", errors="replace")
        raise RuntimeError(f"FFmpeg ses decode hatasi ({audio_path.name}):\n{err}")
    return np.frombuffer(proc.stdout, dtype="<f4").copy()
