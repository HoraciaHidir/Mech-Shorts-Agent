"""Dynamic speech-envelope music ducking (-28 dB / -17 dB on >0.4s pauses) & event-driven SFX mixer for Shorts."""

from __future__ import annotations

import subprocess
import wave
from pathlib import Path
from typing import Any

import numpy as np

SAMPLE_RATE = 48000
CHANNELS = 2
ACTIVE_DUCK_DB = -28.0
PAUSE_SWELL_DB = -17.0
MIN_PAUSE_SEC = 0.40


def _decode_pcm_f32_stereo(
    ffmpeg_bin: str,
    audio_path: Path,
    duration_sec: float | None = None,
    filter_chain: str | None = None,
) -> np.ndarray:
    cmd = [ffmpeg_bin, "-nostdin", "-threads", "0", "-i", str(audio_path)]
    if filter_chain:
        cmd.extend(["-af", filter_chain])
    if duration_sec is not None:
        cmd.extend(["-t", f"{duration_sec:.3f}"])
    cmd.extend([
        "-f",
        "f32le",
        "-ac",
        str(CHANNELS),
        "-acodec",
        "pcm_f32le",
        "-ar",
        str(SAMPLE_RATE),
        "pipe:1",
    ])
    proc = subprocess.run(cmd, capture_output=True)
    if proc.returncode != 0:
        err = proc.stderr.decode("utf-8", errors="replace")
        raise RuntimeError(f"FFmpeg decode error ({audio_path.name}):\n{err}")
    data = np.frombuffer(proc.stdout, dtype="<f4")
    if len(data) == 0:
        return np.zeros((0, CHANNELS), dtype=np.float64)
    return data.reshape(-1, CHANNELS).astype(np.float64)


def _decode_looped_bed_lufs(ffmpeg_bin: str, bg_path: Path, duration_sec: float) -> np.ndarray:
    dur = max(1.0, float(duration_sec))
    fade_out_start = max(0.3, dur - 1.5)
    af = (
        f"aloop=loop=-1:size=2e+09,atrim=0:{dur:.3f},asetpts=N/SR/TB,"
        f"afade=t=in:st=0:d=0.6,afade=t=out:st={fade_out_start:.3f}:d=1.5,"
        f"loudnorm=I=-14:TP=-2.0:LRA=8"
    )
    arr = _decode_pcm_f32_stereo(ffmpeg_bin, bg_path, duration_sec=dur, filter_chain=af)
    target_n = int(round(dur * SAMPLE_RATE))
    if len(arr) < target_n:
        arr = np.vstack([arr, np.zeros((target_n - len(arr), CHANNELS), dtype=np.float64)])
    elif len(arr) > target_n:
        arr = arr[:target_n]
    return arr


def _load_wav_stereo_f64(wav_path: Path) -> np.ndarray:
    with wave.open(str(wav_path), "rb") as wf:
        ch = wf.getnchannels()
        sr = wf.getframerate()
        n_frames = wf.getnframes()
        raw = wf.readframes(n_frames)
    arr = np.frombuffer(raw, dtype="<i2").astype(np.float64) / 32768.0
    arr = np.column_stack([arr, arr]) if ch == 1 else arr.reshape(-1, ch)[:, :2]
    if sr != SAMPLE_RATE and len(arr) > 0:
        n_out = max(1, int(round(len(arr) * SAMPLE_RATE / sr)))
        x_old = np.linspace(0.0, 1.0, len(arr), endpoint=False)
        x_new = np.linspace(0.0, 1.0, n_out, endpoint=False)
        arr = np.column_stack([np.interp(x_new, x_old, arr[:, 0]), np.interp(x_new, x_old, arr[:, 1])])
    return arr


def _write_wav_stereo_16(wav_path: Path, stereo: np.ndarray) -> None:
    wav_path.parent.mkdir(parents=True, exist_ok=True)
    pcm = (np.clip(stereo, -1.0, 1.0) * 32767.0).astype("<i2")
    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(CHANNELS)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(pcm.tobytes())


def compute_speech_ducking_gain(
    voice_stereo: np.ndarray,
    speech_words: list[dict[str, Any]],
    duration_sec: float,
    active_db: float = ACTIVE_DUCK_DB,
    pause_db: float = PAUSE_SWELL_DB,
    min_pause_sec: float = MIN_PAUSE_SEC,
) -> tuple[np.ndarray, dict[str, Any]]:
    n_samples = int(round(duration_sec * SAMPLE_RATE))
    hop = int(0.02 * SAMPLE_RATE)
    n_frames = max(1, (n_samples + hop - 1) // hop)
    active_frames = np.zeros(n_frames, dtype=bool)

    for w in speech_words:
        t0 = max(0.0, float(w.get("start", w.get("startSec", 0.0))) - 0.03)
        t1 = min(duration_sec, float(w.get("end", w.get("endSec", t0 + 0.1))) + 0.05)
        f0 = max(0, int(t0 / 0.02))
        f1 = min(n_frames, int(np.ceil(t1 / 0.02)))
        if f1 > f0:
            active_frames[f0:f1] = True

    rms_thresh = 10.0 ** (-38.0 / 20.0)
    if len(voice_stereo) > 0:
        mono = 0.5 * (voice_stereo[:, 0] + voice_stereo[:, 1])
        for f_idx in range(min(n_frames, len(mono) // hop)):
            seg = mono[f_idx * hop : (f_idx + 1) * hop]
            if len(seg) > 0 and float(np.sqrt(np.mean(seg ** 2))) >= rms_thresh:
                active_frames[f_idx] = True

    min_pause_frames = int(np.floor(min_pause_sec / 0.02)) + 1
    pauses: list[tuple[float, float]] = []
    i = 0
    while i < n_frames:
        if not active_frames[i]:
            j = i
            while j < n_frames and not active_frames[j]:
                j += 1
            if (j - i) >= min_pause_frames:
                pauses.append((i * 0.02, min(duration_sec, j * 0.02)))
            else:
                active_frames[i:j] = True
            i = j
        else:
            i += 1

    gain_db = np.full(n_samples, float(active_db), dtype=np.float64)
    for gap_start, gap_end in pauses:
        lead_pad = 0.0 if gap_start <= 0.05 else 0.06
        tail_pad = 0.0 if gap_end >= duration_sec - 0.05 else 0.03
        t_rise0 = gap_start + lead_pad
        t_fall1 = gap_end - tail_pad
        usable = t_fall1 - t_rise0
        if usable <= 0.16:
            continue

        ramp_up = min(0.22, usable * 0.42)
        ramp_down = min(0.20, usable * 0.42)
        t_rise1 = t_rise0 + ramp_up
        t_fall0 = t_fall1 - ramp_down

        s0 = max(0, int(round(t_rise0 * SAMPLE_RATE)))
        s1 = max(s0, int(round(t_rise1 * SAMPLE_RATE)))
        s2 = max(s1, int(round(t_fall0 * SAMPLE_RATE)))
        s3 = min(n_samples, max(s2, int(round(t_fall1 * SAMPLE_RATE))))

        delta = pause_db - active_db
        if s1 > s0:
            u = np.linspace(0.0, 1.0, s1 - s0, endpoint=False)
            gain_db[s0:s1] = active_db + delta * (0.5 * (1.0 - np.cos(np.pi * u)))
        if s2 > s1:
            gain_db[s1:s2] = pause_db
        if s3 > s2:
            u = np.linspace(0.0, 1.0, s3 - s2, endpoint=False)
            gain_db[s2:s3] = pause_db - delta * (0.5 * (1.0 - np.cos(np.pi * u)))

    stats = {
        "pauseCount": len(pauses),
        "totalSwellSec": round(sum(b - a for a, b in pauses), 2),
        "activeDb": active_db,
        "pauseDb": pause_db,
    }
    return (10.0 ** (gain_db / 20.0))[:, None], stats


def mix_sfx_events(
    events: list[dict[str, Any]],
    sfx_dir: Path,
    duration_sec: float,
) -> tuple[np.ndarray, dict[str, int]]:
    n_samples = int(round(duration_sec * SAMPLE_RATE))
    bus = np.zeros((n_samples, CHANNELS), dtype=np.float64)
    cache: dict[str, np.ndarray] = {}
    last_placed: dict[str, float] = {}
    counts: dict[str, int] = {}

    cooldowns = {
        "sub_drop.wav": 0.85,
        "soft_whoosh.wav": 0.45,
        "ui_tick.wav": 0.25,
        "warning_pulse.wav": 2.50,
        "camera_shutter.wav": 0.45,
    }

    for ev in sorted(events, key=lambda x: float(x["timeSec"])):
        name = str(ev["sfx"])
        t_sec = max(0.0, float(ev["timeSec"]))
        gain_db = float(ev.get("gainDb", -9.0))
        if t_sec >= duration_sec - 0.05:
            continue

        if t_sec - last_placed.get(name, -99.0) < cooldowns.get(name, 0.30):
            continue

        wav_path = sfx_dir / name
        if not wav_path.is_file():
            continue
        if name not in cache:
            cache[name] = _load_wav_stereo_f64(wav_path)
        clip = cache[name]
        if len(clip) == 0:
            continue

        start_idx = int(round(t_sec * SAMPLE_RATE))
        end_idx = min(n_samples, start_idx + len(clip))
        take = end_idx - start_idx
        if take <= 0:
            continue

        bus[start_idx:end_idx] += clip[:take] * (10.0 ** (gain_db / 20.0))
        last_placed[name] = t_sec
        counts[name] = counts.get(name, 0) + 1

    peak = float(np.max(np.abs(bus)))
    if peak > 0.88:
        bus = 0.88 * np.tanh(bus / 0.88)
    return bus, counts


def build_shorts_sfx_events(episode: dict[str, Any]) -> list[dict[str, Any]]:
    """Derive Shorts transitions: hook/tradeoff/closing sub_drops, 6s camera steps, warnings, and HUD ticks."""
    events: list[dict[str, Any]] = []
    scenes = episode.get("scenes") or []
    callouts = episode.get("callouts") or []
    closing = episode.get("closingHook")

    warning_kw = ("kritik", "zarar", "kilit", "aşınır", "sıfır", "sürtünme", "ısıl", "limit", "maliyet")

    for idx, scene in enumerate(scenes):
        s_start = float(scene.get("startSec", 0.0))
        s_end = float(scene.get("endSec", s_start))
        s_dur = s_end - s_start
        act = str(scene.get("act", "mechanism"))
        disp = str(scene.get("display_text", "")).lower()

        if idx == 0 or act == "hook":
            events.append({"sfx": "sub_drop.wav", "timeSec": max(0.02, s_start), "gainDb": -6.5})
        elif act == "tradeoff":
            events.append({"sfx": "sub_drop.wav", "timeSec": s_start, "gainDb": -6.0})
            events.append({"sfx": "warning_pulse.wav", "timeSec": s_start + 0.25, "gainDb": -8.0})
        else:
            events.append({"sfx": "soft_whoosh.wav", "timeSec": s_start, "gainDb": -10.0})
            if any(kw in disp for kw in warning_kw):
                events.append({"sfx": "warning_pulse.wav", "timeSec": s_start + 0.35, "gainDb": -9.0})

        # Subtle camera shutter on mechanism close-up mid-scene when no warning fired near it
        if act == "mechanism" and s_dur >= 7.0:
            events.append({"sfx": "camera_shutter.wav", "timeSec": s_start + 3.2, "gainDb": -12.0})

        # 6-second visual framing step cut
        if s_dur > 6.5:
            cut_t = s_start + 6.0
            while cut_t <= s_end - 1.8:
                events.append({"sfx": "soft_whoosh.wav", "timeSec": cut_t - 0.04, "gainDb": -13.0})
                cut_t += 6.0

    if closing and isinstance(closing, dict):
        c_start = float(closing.get("startSec", 0.0))
        events.append({"sfx": "sub_drop.wav", "timeSec": c_start, "gainDb": -5.8})

    for hud in callouts:
        events.append({"sfx": "ui_tick.wav", "timeSec": float(hud.get("startSec", 0.0)), "gainDb": -10.0})

    return events


def render_shorts_ducked_sfx_master(
    ffmpeg_bin: str,
    voice_wav: Path,
    bg_audio_path: Path,
    sfx_dir: Path,
    episode: dict[str, Any],
    whisper_words: list[dict[str, Any]],
    output_wav: Path,
) -> dict[str, Any]:
    """Mix `-14 LUFS` voice + dynamically ducked ambient/music (`-28 / -17 dB`) + event SFX."""
    duration_sec = float(episode.get("durationSec", 40.0))
    voice_f64 = _decode_pcm_f32_stereo(ffmpeg_bin, voice_wav, duration_sec=duration_sec)
    bed_f64 = _decode_looped_bed_lufs(ffmpeg_bin, bg_audio_path, duration_sec=duration_sec)

    speech_tokens = whisper_words if whisper_words else (episode.get("words") or [])
    if not speech_tokens and episode.get("closingHook", {}).get("words"):
        speech_tokens = episode["closingHook"]["words"]

    duck_gain, duck_stats = compute_speech_ducking_gain(voice_f64, speech_tokens, duration_sec)
    ducked_bed = bed_f64 * duck_gain
    sfx_events = build_shorts_sfx_events(episode)
    sfx_bus, sfx_counts = mix_sfx_events(sfx_events, sfx_dir, duration_sec)

    tmp_bed_sfx = output_wav.parent / "_tmp_shorts_bed_sfx.wav"
    _write_wav_stereo_16(tmp_bed_sfx, ducked_bed + sfx_bus)

    output_wav.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        ffmpeg_bin,
        "-y",
        "-i",
        str(voice_wav),
        "-i",
        str(tmp_bed_sfx),
        "-filter_complex",
        "[0:a][1:a]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.97:level=disabled[out]",
        "-map",
        "[out]",
        "-t",
        f"{duration_sec:.3f}",
        "-ar",
        str(SAMPLE_RATE),
        "-ac",
        str(CHANNELS),
        "-c:a",
        "pcm_s16le",
        str(output_wav),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if tmp_bed_sfx.is_file():
        tmp_bed_sfx.unlink()
    if proc.returncode != 0:
        raise RuntimeError(f"FFmpeg Shorts master miks hatasi:\n{proc.stderr}")

    return {"ducking": duck_stats, "sfxCounts": sfx_counts}
