"""Extract timestamped engineering telemetry HUD callouts from Turkish narration and Whisper timings."""

from __future__ import annotations

import re
from typing import Any

# Mirror compact extractor tailored for high-tempo Shorts (60 FPS, concise 1.9-2.5s callouts)
_NUMERIC_METRIC_RE = re.compile(
    r"(%\s*\d+(?:[.,]\d+)?(?:\s*[-–]\s*%?\d+(?:[.,]\d+)?)?"
    r"|\b\d+(?:[.,]\d+)?\s*(?:[-–]\s*\d+(?:[.,]\d+)?)?\s*(?:kWh|RPM|MPa|HP|PS|Nm|TL|km|mm|bar|PSI|ms|°C|L|K)\b"
    r"|\b\d+(?:[.,]\d+)?:\s*1\b)",
    re.IGNORECASE,
)


def _clean_tr_word(token: str) -> str:
    return re.sub(r"[^0-9a-zA-ZçğıöşüÇĞİÖŞÜ\-]", "", token).lower()


def _infer_label_from_context(kind: str, context: str) -> tuple[str, str]:
    ctx = context.lower()
    if kind == "ratio":
        return "ORAN / ÇEVRİM", "spec"
    if kind == "kwh":
        return "ENERJİ TÜKETİMİ", "metric"
    if kind == "tl":
        return "1.000 KM MALİYET", "metric"
    if kind == "rpm":
        return "DEVİR EŞİĞİ", "metric"
    if kind == "hp":
        return "MOTOR GÜCÜ", "metric"
    if kind == "nm":
        return "TORK AKTARIMI", "metric"
    if kind == "mm":
        return "STROKE / BOŞLUK", "spec"
    if kind == "ms":
        return "TEPKİ SÜRESİ", "metric"
    if kind == "km":
        return "MENZİL BAZI", "spec"
    if kind == "pct":
        return "DAĞILIM ORANI", "metric"
    if kind == "liter":
        return "YAKIT TÜKETİMİ", "metric"
    if kind == "temp":
        return "TERMAL EŞİK", "warning"
    if "dc" in ctx or "kritik" in ctx or "kilit" in ctx:
        return "KRİTİK VERİ", "warning"
    return "MÜHENDİSLİK VERİSİ", "metric"


def extract_shorts_callouts(
    scenes: list[dict[str, Any]],
    words: list[dict[str, Any]],
    fps: int = 60,
    closing_start_sec: float | None = None,
    max_per_scene: int = 2,
) -> list[dict[str, Any]]:
    """Anchor crisp numeric telemetry callouts directly to displayed word timings."""
    raw_candidates: list[dict[str, Any]] = []

    for scene in scenes:
        scene_id = str(scene.get("id", ""))
        scene_start = float(scene.get("startSec", 0.0))
        scene_end = float(scene.get("endSec", scene_start + 3.0))
        if scene_end - scene_start < 2.2:
            continue

        text = str(scene.get("display_text") or "").strip()
        if not text:
            continue

        scene_words = [
            w for w in words
            if str(w.get("sceneId", "")) == scene_id
            or (scene_start - 0.1 <= float(w.get("startSec", w.get("start", 0.0))) <= scene_end + 0.1)
        ]

        hits_in_scene = 0
        for m in _NUMERIC_METRIC_RE.finditer(text):
            if hits_in_scene >= max_per_scene:
                break

            val_raw = m.group(0).strip()
            low = val_raw.lower()
            if low.endswith("kwh"):
                kind = "kwh"
            elif low.endswith("tl"):
                kind = "tl"
            elif low.endswith("rpm"):
                kind = "rpm"
            elif low.endswith("hp") or low.endswith("ps"):
                kind = "hp"
            elif low.endswith("nm"):
                kind = "nm"
            elif low.endswith("mm"):
                kind = "mm"
            elif low.endswith("ms"):
                kind = "ms"
            elif low.endswith("km"):
                kind = "km"
            elif low.endswith("°c"):
                kind = "temp"
            elif low.endswith("l"):
                kind = "liter"
            elif "%" in low:
                kind = "pct"
            elif ":1" in low or ": 1" in low:
                val_raw = val_raw.replace(" ", "")
                kind = "ratio"
            else:
                kind = "metric"

            # Anchor using aligned word timings in this Short scene
            frac = max(0.05, min(0.88, m.start() / max(1, len(text))))
            t_hit = scene_start + frac * (scene_end - scene_start)
            digits = "".join(re.findall(r"\d+", val_raw)[:1])

            if scene_words and digits:
                exp_idx = int(round(frac * max(0, len(scene_words) - 1)))
                best_dist = 999
                for idx, sw in enumerate(scene_words):
                    sw_text = str(sw.get("text") or sw.get("raw") or sw.get("word") or "")
                    if digits in "".join(ch for ch in sw_text if ch.isdigit()):
                        d = abs(idx - exp_idx)
                        if d < best_dist:
                            best_dist = d
                            t_hit = float(sw.get("startSec", sw.get("start", t_hit)))

            if closing_start_sec is not None and t_hit >= closing_start_sec - 0.35:
                continue

            dur_badge = min(2.3, max(1.4, scene_end - t_hit - 0.2))
            if dur_badge < 1.2:
                continue

            ctx = text[max(0, m.start() - 40) : min(len(text), m.end() + 40)]
            label, cat = _infer_label_from_context(kind, ctx)

            raw_candidates.append(
                {
                    "sceneId": scene_id,
                    "value": re.sub(r"\s+", " ", val_raw),
                    "label": label,
                    "category": "warning" if scene.get("act") == "tradeoff" else cat,
                    "startSec": round(t_hit, 3),
                    "endSec": round(t_hit + dur_badge, 3),
                }
            )
            hits_in_scene += 1

    raw_candidates.sort(key=lambda c: c["startSec"])
    callouts: list[dict[str, Any]] = []
    last_end = -10.0
    for cand in raw_candidates:
        if cand["startSec"] < last_end + 0.35:
            continue
        sf = int(round(cand["startSec"] * fps))
        ef = max(sf + int(round(1.2 * fps)), int(round(cand["endSec"] * fps)))
        callouts.append(
            {
                "id": f"HUD_{len(callouts) + 1:02d}",
                "sceneId": cand["sceneId"],
                "value": cand["value"],
                "label": cand["label"],
                "category": cand["category"],
                "startSec": round(sf / fps, 3),
                "endSec": round(ef / fps, 3),
                "startFrame": sf,
                "endFrame": ef,
            }
        )
        last_end = ef / fps

    return callouts
