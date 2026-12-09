#!/usr/bin/env python3
"""
Synthetic Mechanical Sound Effects Generator (100% Code-Driven WAV synthesis).
Produces sub-bass impacts, precision metallic clicks, and collision clanks in public/sfx/.
"""

from __future__ import annotations

import math
import random
import struct
import wave
from pathlib import Path

import numpy as np

ROOT_DIR = Path(__file__).resolve().parent.parent
SFX_DIR = ROOT_DIR / "public" / "sfx"
AUDIO_DIR = ROOT_DIR / "public" / "audio"
SAMPLE_RATE = 44100


def write_wav(path: Path, samples: list[float]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        frames = bytearray()
        for s in samples:
            clamped = max(-0.98, min(0.98, s))
            frames.extend(struct.pack("<h", int(clamped * 32767)))
        wf.writeframes(bytes(frames))


def make_sub_impact(duration: float = 0.45) -> list[float]:
    n = int(SAMPLE_RATE * duration)
    out: list[float] = []
    phase = 0.0
    for i in range(n):
        t = i / SAMPLE_RATE
        freq = 115.0 * math.exp(-t * 8.5) + 36.0
        phase += 2.0 * math.pi * freq / SAMPLE_RATE
        env = min(1.0, t / 0.006) * math.exp(-t * 6.5)
        click = math.sin(2.0 * math.pi * 1200.0 * t) * math.exp(-t * 80.0) * 0.25
        out.append((math.sin(phase) * 0.85 + click) * env)
    return out


def make_mech_click(duration: float = 0.14) -> list[float]:
    n = int(SAMPLE_RATE * duration)
    out: list[float] = []
    rng = random.Random(42)
    for i in range(n):
        t = i / SAMPLE_RATE
        env = min(1.0, t / 0.002) * math.exp(-t * 38.0)
        tone1 = math.sin(2.0 * math.pi * 1950.0 * t)
        tone2 = math.sin(2.0 * math.pi * 3420.0 * t) * 0.55
        noise = (rng.random() * 2.0 - 1.0) * 0.35 * math.exp(-t * 75.0)
        out.append((tone1 * 0.45 + tone2 * 0.35 + noise) * env)
    return out


def make_metal_clash(duration: float = 0.36) -> list[float]:
    n = int(SAMPLE_RATE * duration)
    out: list[float] = []
    rng = random.Random(99)
    for i in range(n):
        t = i / SAMPLE_RATE
        env = min(1.0, t / 0.002) * math.exp(-t * 11.0)
        body = (
            math.sin(2.0 * math.pi * 410.0 * t) * 0.45
            + math.sin(2.0 * math.pi * 980.0 * t) * 0.35
            + math.sin(2.0 * math.pi * 2340.0 * t) * 0.25
        )
        burst = (rng.random() * 2.0 - 1.0) * 0.65 * math.exp(-t * 32.0)
        sub = math.sin(2.0 * math.pi * 85.0 * t) * math.exp(-t * 14.0) * 0.55
        out.append((body + burst + sub) * env * 0.85)
    return out


def make_lock_sfx(duration: float = 0.18) -> list[float]:
    """Tok, low-frequency mechanical detent/lock click (for clamping, braking, gear locking)."""
    n = int(SAMPLE_RATE * duration)
    out: list[float] = []
    rng = random.Random(108)
    body_phase = 0.0
    lp_noise = 0.0
    for i in range(n):
        t = i / SAMPLE_RATE
        # Fast pitch drop punch: 150 Hz -> 48 Hz
        body_freq = 48.0 + 102.0 * math.exp(-t * 34.0)
        body_phase += 2.0 * math.pi * body_freq / SAMPLE_RATE
        body_env = min(1.0, t / 0.0025) * math.exp(-t * 25.0)
        body = math.sin(body_phase) * 0.72 + math.sin(body_phase * 2.02) * 0.22

        # Crisp machined latch transient (centered low-mid so it never pierces speech)
        latch_env = min(1.0, t / 0.0012) * math.exp(-t * 68.0)
        latch = (
            math.sin(2.0 * math.pi * 640.0 * t) * 0.42
            + math.sin(2.0 * math.pi * 1280.0 * t) * 0.20
        )

        # Warm low-passed mechanical thump burst
        white = rng.random() * 2.0 - 1.0
        lp_noise = lp_noise * 0.84 + white * 0.16
        noise_term = lp_noise * math.exp(-t * 58.0) * 0.45

        sample = body * body_env + latch * latch_env + noise_term
        out.append(sample * 0.85)
    return out


def make_whoosh_mech_sfx(duration: float = 0.36) -> list[float]:
    """Soft mechanical servo/airflow transition sound for scene switches and loop resets."""
    n = int(SAMPLE_RATE * duration)
    out: list[float] = []
    rng = random.Random(204)
    servo_phase = 0.0
    bp_low = 0.0
    bp_band = 0.0

    for i in range(n):
        t = i / SAMPLE_RATE
        u = t / duration
        # Smooth bell envelope with zero boundary discontinuity
        env = math.pow(math.sin(math.pi * u), 1.65)

        # Sweeping bandpass filter (240 Hz -> 680 Hz -> 280 Hz) over soft noise
        center_hz = 240.0 + 440.0 * math.sin(math.pi * u)
        f_coeff = min(0.45, 2.0 * math.sin(math.pi * center_hz / SAMPLE_RATE))
        q_damp = 0.36
        white = rng.random() * 2.0 - 1.0
        bp_low += f_coeff * bp_band
        bp_high = white - bp_low - q_damp * bp_band
        bp_band += f_coeff * bp_high

        # Subtle warm mechanical servo hum undertone
        servo_hz = 88.0 + 52.0 * math.sin(math.pi * u)
        servo_phase += 2.0 * math.pi * servo_hz / SAMPLE_RATE
        servo = math.sin(servo_phase) * 0.24

        sample = (bp_band * 0.72 + servo) * env * 0.85
        out.append(sample)
    return out


def write_stereo_wav(path: Path, left: np.ndarray, right: np.ndarray, sample_rate: int = SAMPLE_RATE) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    stereo = np.stack([np.clip(left, -0.98, 0.98), np.clip(right, -0.98, 0.98)], axis=-1)
    pcm = (stereo * 32767.0).astype("<i2")
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm.tobytes())


def _normalize_stereo(
    left: np.ndarray,
    right: np.ndarray,
    target_rms_db: float,
    max_peak_db: float = -1.8,
) -> tuple[np.ndarray, np.ndarray]:
    mono_sq = 0.5 * (left * left + right * right)
    cur_rms = float(np.sqrt(np.mean(mono_sq))) if len(mono_sq) else 1e-6
    gain = (10.0 ** (target_rms_db / 20.0)) / max(cur_rms, 1e-8)
    l_out = left * gain
    r_out = right * gain
    peak = max(float(np.max(np.abs(l_out))), float(np.max(np.abs(r_out))), 1e-8)
    max_amp = 10.0 ** (max_peak_db / 20.0)
    if peak > max_amp:
        scale = max_amp / peak
        l_out *= scale
        r_out *= scale
    return l_out, r_out


def make_bg_tension_loop(duration: float = 32.0, sample_rate: int = SAMPLE_RATE) -> tuple[np.ndarray, np.ndarray]:
    """Low-frequency rhythmic technical documentary tension pulse (112.5 BPM / exact 32s integer loop)."""
    n = int(round(duration * sample_rate))
    t = np.arange(n, dtype=np.float64) / sample_rate

    # Exact integer cycles over 32.0s for click-free loop boundaries
    sub_fundamental = np.sin(2.0 * np.pi * 55.0 * t) * 0.65
    fifth_harmonic = np.sin(2.0 * np.pi * 82.5 * t) * 0.24
    octave_warm = np.sin(2.0 * np.pi * 110.0 * t) * 0.14

    # 112.5 BPM = 1.875 Hz (60 beats in 32s): dark muted rhythmic pulse + half-bar accent
    beat_phase = (t * 1.875) % 1.0
    beat_pulse = 0.55 + 0.45 * np.exp(-beat_phase * 4.8)
    sub_kick = np.sin(2.0 * np.pi * (44.0 + 38.0 * np.exp(-beat_phase * 18.0)) * t) * np.exp(-beat_phase * 11.0) * 0.38

    # Gentle stereo movement at 0.125 Hz (4 cycles in 32s)
    lfo = 0.5 + 0.5 * np.sin(2.0 * np.pi * 0.125 * t)
    pad = (sub_fundamental + fifth_harmonic + octave_warm) * beat_pulse + sub_kick
    left = pad * (0.94 + 0.06 * lfo)
    right = pad * (0.94 + 0.06 * (1.0 - lfo))
    return _normalize_stereo(left, right, target_rms_db=-14.0, max_peak_db=-3.0)


def make_sfx_whoosh_v51(duration: float = 0.38, sample_rate: int = SAMPLE_RATE) -> tuple[np.ndarray, np.ndarray]:
    """Smooth bandpass air/servo transition swoosh for V5.1 DynamicCameraRig cuts."""
    n = int(round(duration * sample_rate))
    t = np.arange(n, dtype=np.float64) / sample_rate
    u = t / duration
    env = np.power(np.sin(np.pi * u), 1.55)

    rng = np.random.default_rng(5101)
    white = rng.uniform(-1.0, 1.0, size=n)
    # Time-varying warm low-pass / sweep filter
    lp = np.zeros(n, dtype=np.float64)
    bp = np.zeros(n, dtype=np.float64)
    bp_low = 0.0
    bp_band = 0.0
    for i in range(n):
        center_hz = 250.0 + 700.0 * math.sin(math.pi * float(u[i]))
        f_coeff = min(0.45, 2.0 * math.sin(math.pi * center_hz / sample_rate))
        bp_low += f_coeff * bp_band
        bp_high = white[i] - bp_low - 0.38 * bp_band
        bp_band += f_coeff * bp_high
        bp[i] = bp_band
        lp[i] = bp_low

    servo = np.sin(2.0 * np.pi * np.cumsum((92.0 + 68.0 * np.sin(np.pi * u)) / sample_rate)) * 0.32
    core = (bp * 0.78 + lp * 0.15 + servo) * env
    left = core
    right = np.roll(core, 28) * 0.96
    return _normalize_stereo(left, right, target_rms_db=-13.5, max_peak_db=-2.0)


def make_sfx_alert_hit_v51(duration: float = 0.65, sample_rate: int = SAMPLE_RATE) -> tuple[np.ndarray, np.ndarray]:
    """Punchy bass impact + metallic warning resonance for faults / 0 BAR / cost cards."""
    n = int(round(duration * sample_rate))
    t = np.arange(n, dtype=np.float64) / sample_rate
    attack = np.minimum(1.0, t / 0.004)

    sub_freq = 42.0 + 88.0 * np.exp(-t * 16.0)
    sub_body = np.sin(2.0 * np.pi * np.cumsum(sub_freq / sample_rate)) * np.exp(-t * 5.2) * 0.90

    latch = (
        np.sin(2.0 * np.pi * 480.0 * t) * 0.38
        + np.sin(2.0 * np.pi * 960.0 * t) * 0.22
    ) * np.exp(-t * 28.0)

    warn_tone = np.sin(2.0 * np.pi * 185.0 * t) * np.exp(-t * 6.8) * 0.34
    rng = np.random.default_rng(5102)
    burst = rng.uniform(-1.0, 1.0, size=n) * np.exp(-t * 42.0) * 0.25

    core = (sub_body + latch + warn_tone + burst) * attack
    left = core
    right = np.roll(core, 16) * 0.98
    return _normalize_stereo(left, right, target_rms_db=-12.5, max_peak_db=-1.8)


def make_sfx_tick_mech_v51(duration: float = 0.09, sample_rate: int = SAMPLE_RATE) -> tuple[np.ndarray, np.ndarray]:
    """Crisp subtle mechanical detent tick for initial 2s hook & counter drops."""
    n = int(round(duration * sample_rate))
    t = np.arange(n, dtype=np.float64) / sample_rate
    attack = np.minimum(1.0, t / 0.0015)

    click = (
        np.sin(2.0 * np.pi * 820.0 * t) * 0.55
        + np.sin(2.0 * np.pi * 1640.0 * t) * 0.35
        + np.sin(2.0 * np.pi * 180.0 * t) * 0.45
    ) * np.exp(-t * 48.0)
    rng = np.random.default_rng(5103)
    transient = rng.uniform(-1.0, 1.0, size=n) * np.exp(-t * 95.0) * 0.28

    core = (click + transient) * attack
    left = core
    right = np.roll(core, 8)
    return _normalize_stereo(left, right, target_rms_db=-14.5, max_peak_db=-3.0)


def ensure_v51_audio_assets(force: bool = False) -> dict[str, Path]:
    """Generates V5.1 background tension loop and mechanical SFX assets in public/audio/."""
    targets = {
        "bg_tension_loop": (AUDIO_DIR / "bg_tension_loop.wav", make_bg_tension_loop),
        "sfx_whoosh": (AUDIO_DIR / "sfx_whoosh.wav", make_sfx_whoosh_v51),
        "sfx_alert_hit": (AUDIO_DIR / "sfx_alert_hit.wav", make_sfx_alert_hit_v51),
        "sfx_tick_mech": (AUDIO_DIR / "sfx_tick_mech.wav", make_sfx_tick_mech_v51),
    }
    paths: dict[str, Path] = {}
    for key, (path, synth_fn) in targets.items():
        if force or not path.exists() or path.stat().st_size == 0:
            left, right = synth_fn()
            write_stereo_wav(path, left, right)
        paths[key] = path
    return paths


def ensure_sfx_files(force: bool = False) -> dict[str, Path]:
    """Generates all built-in mechanical SFX WAV files in public/sfx/ if missing (or when forced)."""
    targets: dict[str, tuple[Path, callable]] = {
        "sub_impact": (SFX_DIR / "sub_impact.wav", make_sub_impact),
        "mech_click": (SFX_DIR / "mech_click.wav", make_mech_click),
        "metal_clash": (SFX_DIR / "metal_clash.wav", make_metal_clash),
        "lock": (SFX_DIR / "lock.wav", make_lock_sfx),
        "whoosh_mech": (SFX_DIR / "whoosh_mech.wav", make_whoosh_mech_sfx),
    }
    paths: dict[str, Path] = {}
    for key, (path, synth_fn) in targets.items():
        if force or not path.exists() or path.stat().st_size == 0:
            write_wav(path, synth_fn())
        paths[key] = path
    return paths


def main() -> int:
    generated = ensure_sfx_files(force=True)
    v51_assets = ensure_v51_audio_assets(force=True)
    print(f"[generate_sfx] Generated {len(generated)} synthetic SFX files in {SFX_DIR}: {', '.join(sorted(generated))}")
    print(f"[generate_sfx] Generated {len(v51_assets)} V5.1 audio assets in {AUDIO_DIR}: {', '.join(sorted(v51_assets))}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
