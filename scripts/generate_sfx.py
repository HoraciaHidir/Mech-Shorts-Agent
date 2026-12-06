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

ROOT_DIR = Path(__file__).resolve().parent.parent
SFX_DIR = ROOT_DIR / "public" / "sfx"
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
    print(f"[generate_sfx] Generated {len(generated)} synthetic SFX files in {SFX_DIR}: {', '.join(sorted(generated))}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
