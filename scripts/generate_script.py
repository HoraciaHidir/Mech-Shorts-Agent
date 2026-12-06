#!/usr/bin/env python3
"""
Script & Turkish Engineering Pronunciation Engine for Mechanical Shorts Pipeline.

Responsibilities:
1. Validates topic scope (mechanical/kinematics/thermodynamics/fluid/automotive only)
   and enforces no-duplicate rule against ./data/topics_history.json.
2. Converts technical display text into dual output:
   - display_text / display_tokens: exact engineering orthography (Torsen, Wankel, Bypass, 4:1, %80, Nm)
   - tts_text / tts_words: natural Turkish phonetic spellings (Torsın, Vankel, Baypas, dörde bir, Newton metre)
   - token_alignments: exact 1-to-many index mapping so word timestamps from TTS map cleanly back to display tokens.
3. Outputs ./data/current_project.json and metadata for ./output/<date>_<slug>_yayin.txt.
"""

from __future__ import annotations

import argparse
import html
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"
HISTORY_PATH = DATA_DIR / "topics_history.json"
PROJECT_PATH = DATA_DIR / "current_project.json"
EPISODES_DIR = DATA_DIR / "episodes"

ALLOWED_CATEGORIES = {
    "Otomotiv Mekanizmaları",
    "Motor Kinematikleri",
    "Termodinamik",
    "Termodinamik ve Kinematik",
    "Akışkanlar Mekaniği",
    "Robotik ve Dişli Mekanizmaları",
    "Güç Aktarma Organları",
    "Kinematik",
    "Makine Elemanları",
    "Sürücü Merakı ve Mekanik Gerçek",
    "Motor ve Yağlama Sistemleri",
    "Soğutma ve Egzoz Sistemleri",
    "Uzun Belgesel ve Mühendislik Analizi",
}

MAX_V4_TTS_WORDS = 75
LEGACY_LONG_DOC_SLUGS = {"motor-sanziman-sessiz-ariza-anatomisi-uzun"}
_GREETING_OR_INTRO_START_RE = re.compile(
    r"^\s*(?:merhaba|selam|selamlar|hoş\s*geldiniz|arkadaşlar\s+merhaba|herkese\s+merhaba|ben\s+ahmet|makine\s+mühendisi\s+adayı)",
    re.IGNORECASE,
)
_SELF_INTRO_PHRASE_RE = re.compile(
    r"(?:ben\s+ahmet|makine\s+mühendisi\s+adayıyım|hoş\s+geldiniz|kanalıma\s+hoş)",
    re.IGNORECASE,
)


def validate_landscape_hook_rule(episode: dict[str, Any], force: bool = False) -> None:
    """
    Enforces the permanent 16:9 opening hook rule on all future landscape videos:
    - 0:00-0:05 (segments[0]): must open with a hard technical question/contrarian/failure hook, NEVER a greeting or self-intro.
    - 0:05-0:08 (segments[1]): must place the brief Ahmet intro ("Ben Ahmet, makine mühendisi adayıyım...") right after the hook.
    """
    slug = str(episode.get("slug", "")).strip()
    if force or slug in LEGACY_LONG_DOC_SLUGS:
        return
    segments = episode.get("segments") or []
    if len(segments) < 2:
        raise ValueError(
            "16:9 long videos require at least 2 opening segments: "
            "segments[0] (0:00-0:05 engineering hook) followed by segments[1] (0:05-0:08 Ahmet intro)."
        )
    hook_text = str(segments[0].get("display_text", "")).strip()
    if _GREETING_OR_INTRO_START_RE.search(hook_text) or _SELF_INTRO_PHRASE_RE.search(hook_text):
        raise ValueError(
            "16:9 0:00-0:05 hook rule violation: segments[0] must NOT contain greetings or self-introductions! "
            "Open with a hard technical question, contrarian view, or failure/engineering hook first."
        )
    intro_text = str(segments[1].get("display_text", "")).strip().lower()
    if "ahmet" not in intro_text or "makine mühendisi" not in intro_text:
        raise ValueError(
            "16:9 0:05-0:08 intro rule violation: segments[1] must immediately follow the hook with the short "
            "introduction ('Ben Ahmet, makine mühendisi adayıyım...') and bridge to the main topic."
        )

# Exact token-level Turkish phonetic replacements (case-insensitive key lookup supported)
PRONUNCIATION_MAP: dict[str, list[str]] = {
    "torsen": ["Torsın"],
    "wankel": ["Vankel"],
    "bypass": ["Baypas"],
    "desmodromik": ["Dezmodromik"],
    "desmodromic": ["Dezmodromik"],
    "desmo": ["Dezmo"],
    "ducati": ["Dukati"],
    "harmonic": ["Harmonik"],
    "drive": ["Drayv"],
    "cvt": ["sürekli", "değişken", "şanzıman"],
    "tbr": ["Tork", "Sapma", "Oranı"],
    "rpm": ["devir"],
    "rpm'de": ["devirde"],
    "rpm'e": ["devire"],
    "rpm'i": ["deviri"],
    "cad": ["teknik", "çizim"],
    "venturi": ["Ventüri"],
    "miller": ["Milır"],
    "otto": ["Otto"],
    "willis": ["Vilis"],
    "epitrokoid": ["Epitrokoid"],
    "apex": ["apeks"],
    "torque": ["Tork"],
    "bias": ["Bayıs"],
    "ratio": ["Reyşo"],
    "5w-30": ["beş", "ve", "otuz"],
    "5w-40": ["beş", "ve", "kırk"],
    "10w-40": ["on", "ve", "kırk"],
    "0w-20": ["sıfır", "ve", "yirmi"],
    "5w": ["beş", "ve"],
    "10w": ["on", "ve"],
    "0w": ["sıfır", "ve"],
    "15w": ["on", "beş", "ve"],
    "ecu": ["motor", "beyni"],
    "egr": ["egzoz", "geri", "dönüş"],
    "dpf": ["partikül", "filtresi"],
    "abs": ["kilitlenme", "önleyici", "fren"],
    "°c": ["derece"],
    "nm": ["Newton", "metre"],
    "nm'de": ["Newton", "metrede"],
    "nm'yi": ["Newton", "metreyi"],
    "nm'ye": ["Newton", "metreye"],
    "nm'lik": ["Newton", "metrelik"],
    "mm": ["milimetre"],
    "mm'lik": ["milimetrelik"],
    "cm": ["santimetre"],
    "ms": ["milisaniye"],
    "kw": ["kilovat"],
    "kwh": ["kilovat"],
    "hp": ["beygir"],
    "bar": ["bar"],
    "psi": ["basınç", "birimi"],
    "esp": ["çekiş", "kontrol"],
    "dpf": ["partikül", "filtresi"],
    "lpg": ["otogaz"],
    "senkromeç": ["senkromeç"],
    "senkromeç'in": ["senkromeçin"],
}

PDF_TECH_TERMS = (
    "Torsen", "Wankel", "Epitrokoid", "Desmodromik", "Harmonic", "CVT",
    "Turbo", "Rölanti", "Egzoz", "Viskozite", "Enjektör", "Yağ Filmi",
    "Senkromeç", "Pirinç", "Manşon", "Venturi", "Planet", "Güneş", "Taşıyıcı",
    "Karbonlaşma", "Atalet", "Debriyaj", "Krank", "Basınç", "Sürtünme",
)

ONES = ["sıfır", "bir", "iki", "üç", "dört", "beş", "altı", "yedi", "sekiz", "dokuz"]
TENS = ["", "on", "yirmi", "otuz", "kırk", "elli", "altmış", "yetmiş", "seksen", "doksan"]

# Turkish dative/genitive/accusative forms for common percentages and ratios
PERCENT_SUFFIX_MAP = {
    "'ini": {50: "ellisini", 80: "seksenini", 20: "yirmisini", 100: "yüzünü", 40: "kırkını", 60: "altmışını", 75: "yetmiş beşini"},
    "'i": {50: "ellisi", 80: "sekseni", 20: "yirmisi", 10: "onu", 30: "otuzu", 40: "kırkı", 70: "yetmişi"},
    "'si": {20: "yirmisi", 50: "ellisi", 70: "yetmişi"},
    "'yi": {50: "elliyi", 20: "yirmiyi", 70: "yetmişi"},
    "'de": {50: "ellide", 80: "seksende", 20: "yirmide", 100: "yüzde"},
    "'lik": {50: "ellilik", 80: "seksenlik", 20: "yirmilik", 100: "yüzlük"},
}

DATIVE_NUMBERS = {
    1: "bire",
    2: "ikiye",
    3: "üçe",
    4: "dörde",
    5: "beşe",
    6: "altıya",
    10: "ona",
    100: "yüze",
}


def int_to_turkish_words(n: int) -> list[str]:
    if n < 0:
        return ["eksi"] + int_to_turkish_words(-n)
    if n < 10:
        return [ONES[n]]
    if n < 100:
        ten, one = divmod(n, 10)
        words = [TENS[ten]]
        if one > 0:
            words.append(ONES[one])
        return words
    if n < 1000:
        hundred, rem = divmod(n, 100)
        words = ["yüz"] if hundred == 1 else [ONES[hundred], "yüz"]
        if rem > 0:
            words.extend(int_to_turkish_words(rem))
        return words
    if n < 1_000_000:
        thousand, rem = divmod(n, 1000)
        words = ["bin"] if thousand == 1 else int_to_turkish_words(thousand) + ["bin"]
        if rem > 0:
            words.extend(int_to_turkish_words(rem))
        return words
    return [str(n)]


def split_punctuation(token: str) -> tuple[str, str, str]:
    m = re.match(r'^([("\'\[\u2014–…]*)(.*?)([.,!?;:)"\'\]\u2014–…]*)$', token)
    if not m:
        return "", token, ""
    return m.group(1), m.group(2), m.group(3)


def convert_single_core_token(core: str) -> list[str]:
    lower = core.lower()
    if lower in PRONUNCIATION_MAP:
        return list(PRONUNCIATION_MAP[lower])

    # Handle ±0.02 or 0.02 tolerances/decimals
    m_tol = re.fullmatch(r"(±?)(\d+)\.(\d{1,2})", core)
    if m_tol:
        prefix_words = ["artı", "eksi"] if m_tol.group(1) == "±" else []
        whole = int_to_turkish_words(int(m_tol.group(2)))
        frac_str = m_tol.group(3)
        frac_words = ["sıfır"] + int_to_turkish_words(int(frac_str)) if (len(frac_str) == 2 and frac_str.startswith("0")) else int_to_turkish_words(int(frac_str))
        return prefix_words + whole + ["virgül"] + frac_words

    # Handle thousands like 16.000 or 12.000
    m_thousands = re.fullmatch(r"(\d{1,3})\.(\d{3})", core)
    if m_thousands:
        val = int(m_thousands.group(1) + m_thousands.group(2))
        return int_to_turkish_words(val)

    # Handle hyphenated range or pair like %50-%50
    if "-" in core and all(part.strip() for part in core.split("-")):
        parts = core.split("-")
        if any(p.startswith("%") or p.isdigit() for p in parts):
            out: list[str] = []
            for part in parts:
                out.extend(convert_single_core_token(part))
            return out

    # Handle integer or decimal ratios like 4:1, 3.33:1, -2.33:1
    m_ratio = re.fullmatch(r"(-?)(\d+)(?:\.(\d{1,2}))?:(\d+)", core)
    if m_ratio:
        sign_words = ["eksi"] if m_ratio.group(1) == "-" else []
        whole = int(m_ratio.group(2))
        frac = m_ratio.group(3)
        right = int(m_ratio.group(4))
        if frac:
            frac_words = ["sıfır"] + int_to_turkish_words(int(frac)) if (len(frac) == 2 and frac.startswith("0")) else int_to_turkish_words(int(frac))
            left_words = int_to_turkish_words(whole) + ["virgül"] + frac_words
            # Turkish e/a dative on final word (üçe, beşe, dörde, etc.)
            last = left_words[-1]
            if last == "üç":
                left_words[-1] = "üçe"
            elif last == "bir":
                left_words[-1] = "bire"
            elif last == "dört":
                left_words[-1] = "dörde"
            else:
                left_words[-1] = last + "e"
        else:
            left_words = [DATIVE_NUMBERS[whole]] if whole in DATIVE_NUMBERS else int_to_turkish_words(whole)
        right_words = int_to_turkish_words(right)
        return sign_words + left_words + right_words

    # Handle percentages like %50, %80'ini
    m_pct = re.fullmatch(r"%(\d+)('[a-zA-ZçğıöşüÇĞİÖŞÜ]+)?", core)
    if m_pct:
        val = int(m_pct.group(1))
        suffix = (m_pct.group(2) or "").lower()
        if suffix and suffix in PERCENT_SUFFIX_MAP and val in PERCENT_SUFFIX_MAP[suffix]:
            return ["yüzde", PERCENT_SUFFIX_MAP[suffix][val]]
        base = ["yüzde"] + int_to_turkish_words(val)
        if suffix:
            base[-1] = base[-1] + suffix.lstrip("'")
        return base

    # Handle Celsius temperatures like -30°C, 90°C, 90°C'de -> eksi otuz derece, doksan derecede
    m_deg = re.fullmatch(r"(-?)(\d+)°[cC]('[a-zA-ZçğıöşüÇĞİÖŞÜ]+)?", core)
    if m_deg:
        val = int(m_deg.group(1) + m_deg.group(2))
        words = int_to_turkish_words(val) + ["derece"]
        suffix = (m_deg.group(3) or "").lstrip("'")
        if suffix:
            words[-1] = words[-1] + suffix
        return words

    # Handle signed integers and optional Turkish case suffixes (e.g., 800'de -> sekiz yüzde, -30 -> eksi otuz)
    m_int = re.fullmatch(r"(-?)(\d+)('[a-zA-ZçğıöşüÇĞİÖŞÜ]+)?", core)
    if m_int:
        val = int(m_int.group(1) + m_int.group(2))
        words = int_to_turkish_words(val)
        suffix = (m_int.group(3) or "").lstrip("'")
        if suffix:
            words[-1] = words[-1] + suffix
        return words

    return [core]


def tokenize_and_align(display_text: str, word_offset: int) -> tuple[list[dict[str, Any]], list[str], str]:
    # Preserve standalone em-dash pause markers without gluing adjacent words together
    normalized_input = re.sub(r"(\S)([\u2014])(\S)", r"\1 \2 \3", display_text.strip())
    raw_tokens = normalized_input.split()
    tokens_out: list[dict[str, Any]] = []
    tts_words_plain: list[str] = []
    tts_chunks_with_punct: list[str] = []
    cursor = word_offset

    for raw_tok in raw_tokens:
        # Pure pause/emotion markers (?, !, ..., —) stay in TTS prosody text without creating bogus word tokens
        if not re.search(r"[a-zA-Z0-9çğıöşüÇĞİÖŞÜ]", raw_tok):
            tts_chunks_with_punct.append(raw_tok)
            continue

        prefix, core, suffix = split_punctuation(raw_tok)
        spoken_words = convert_single_core_token(core) if core else [raw_tok]

        # Build TTS surface chunk preserving natural emotion & pause punctuation (?, !, ..., —)
        chunk_words = list(spoken_words)
        if prefix:
            chunk_words[0] = prefix + chunk_words[0]
        if suffix:
            chunk_words[-1] = chunk_words[-1] + suffix
        tts_chunks_with_punct.append(" ".join(chunk_words))

        # WordBoundary events do not emit punctuation, only spoken words
        clean_spoken = [re.sub(r"^[(\"\'\[\u2014–…]+|[.,!?;:)\"\'\]\u2014–…]+$", "", w) for w in spoken_words]
        clean_spoken = [w for w in clean_spoken if w]

        start_idx = cursor
        end_idx = cursor + len(clean_spoken) - 1
        cursor += len(clean_spoken)
        tts_words_plain.extend(clean_spoken)

        tokens_out.append(
            {
                "index": len(tokens_out),
                "display": raw_tok,
                "core": core,
                "tts_words": clean_spoken,
                "tts_word_range": [start_idx, end_idx],
            }
        )

    return tokens_out, tts_words_plain, " ".join(tts_chunks_with_punct)


def normalize_for_tts(display_text: str) -> str:
    """Converts symbols/abbreviations to Turkish phonetics while strictly preserving ?, !, ..., and — for ElevenLabs prosody."""
    _, _, tts_text = tokenize_and_align(display_text, 0)
    return tts_text


# Built-in mechanical engineering topic scripts
BUILTIN_EPISODES: dict[str, dict[str, Any]] = {
    "torsen-diferansiyel": {
        "slug": "torsen-diferansiyel",
        "title": "Torsen Diferansiyel Gücü Kaymayan Tekere Nasıl Aktarır?",
        "youtube_title": "Tek Teker Buzdayken Aracı Kurtaran Mekanizma - Torsen Diferansiyel",
        "category": "Otomotiv Mekanizmaları",
        "scene_component": "TorsenScene",
        "thumbnail": {
            "frame": 1980,
            "headline": "BUZDA BİLE %80 GÜÇ AKTARIMI!",
            "badge": "4:1 TBR • SAF MEKANİK",
        },
        "specs": {
            "mechanism": "Torsen Type-A (Gleason)",
            "tbr_ratio": "4:1",
            "torque_split_ice_nm": 100,
            "torque_split_asphalt_nm": 400,
            "asphalt_share_pct": 80,
            "ice_share_pct": 20,
        },
        "segments": [
            {
                "id": "hook",
                "phase": "hook",
                "hud_label": "01 // MEKANİK PARADOKS",
                "display_text": "Tek teker buzdayken araç neden ilerlemez?",
                "cues": [
                    {"phrase": "buzdayken", "cue": "ice_patch_intro"},
                ],
            },
            {
                "id": "open_diff_paradox",
                "phase": "mechanism",
                "hud_label": "02 // AÇIK DİFERANSİYEL LİMİTİ",
                "display_text": "Açık diferansiyel torku hep %50-%50 böler; buzdaki teker 100 Nm tutarsa asfalttaki de 100 Nm alır, itiş 200 Nm'de tıkanır.",
                "cues": [
                    {"phrase": "%50-%50", "cue": "split_50_50"},
                    {"phrase": "100 Nm tutarsa", "cue": "ice_limit_100"},
                    {"phrase": "200 Nm'de", "cue": "total_stuck_200"},
                ],
            },
            {
                "id": "worm_gear_physics",
                "phase": "mechanism",
                "hud_label": "03 // SONSUZ VİDA FİZİĞİ",
                "display_text": "Torsen ise akslarda sonsuz vida, ortada dik karşılık dişlileri kullanır; vida dişliyi çevirir ama sürtünme açısı yüzünden dişli vidayı döndüremez.",
                "cues": [
                    {"phrase": "sonsuz vida,", "cue": "show_worm_gears"},
                    {"phrase": "sürtünme açısı", "cue": "worm_self_lock"},
                ],
            },
            {
                "id": "tbr_torque_transfer",
                "phase": "mechanism",
                "hud_label": "04 // TORK SAPMA ORANI (TBR 4:1)",
                "display_text": "Virajda dişliler serbest yuvarlanır, fakat patinaj anında eksenel itki kilitlenir. 4:1 TBR oranıyla Torsen, 100 Nm'yi katlayıp asfalta 400 Nm, yani %80 güç aktarır.",
                "cues": [
                    {"phrase": "Virajda", "cue": "cornering_free"},
                    {"phrase": "kilitlenir.", "cue": "axial_thrust_lock"},
                    {"phrase": "4:1 TBR", "cue": "tbr_4_to_1"},
                    {"phrase": "400 Nm,", "cue": "grip_400_nm"},
                    {"phrase": "%80", "cue": "percent_80_split"},
                ],
            },
            {
                "id": "tradeoff_limits",
                "phase": "tradeoff",
                "hud_label": "05 // MÜHENDİSLİK BEDELİ",
                "display_text": "Peki neden her araçta yok? Teker havaya kalkarsa 0 çarpı 4 yine 0 Nm eder; ayrıca hassas dişliler ağır, pahalıdır ve yüksek ısıl gerilme üretir.",
                "cues": [
                    {"phrase": "havaya", "cue": "wheel_airborne"},
                    {"phrase": "0 Nm", "cue": "zero_times_four"},
                    {"phrase": "pahalıdır", "cue": "cost_weight"},
                    {"phrase": "ısıl", "cue": "thermal_stress"},
                ],
            },
        ],
        "publish": {
            "titles": [
                "Tek Teker Buzdayken Aracı Kurtaran Mekanizma: Torsen Diferansiyel (4:1 TBR) ⚙️",
                "Açık Diferansiyel Neden Çamura Saplanır? Sonsuz Vida Kilit Fiziği!",
                "Sensör Yok, Bilgisayar Yok: Gücü %80 Tutunan Tekere Aktaran Saf Mekanik Mühendislik!",
            ],
            "description": (
                "Torsen (Torque Sensing) diferansiyel, hiçbir elektronik sensör veya debriyaj paketi kullanmadan "
                "sonsuz vida ve karşılık dişlisi arasındaki helis sürtünme asimetrisiyle torku kaymayan tekere aktarır.\n\n"
                "Bu animasyonda açık diferansiyelin %50-%50 sınırını (100+100=200 Nm), Torsen Type-A içindeki "
                "eksenel itki kilidini, 4:1 TBR oranıyla asfalttaki tekere %80 (400 Nm) aktarımını ve havadaki "
                "tekerde yaşanan 0×4=0 Nm mühendislik sınırını inceliyoruz."
            ),
            "tags": [
                "#makinemühendisliği",
                "#otomotivmühendisliği",
                "#torsen",
                "#diferansiyel",
                "#kinematik",
                "#mekanik",
                "#mühendislik",
                "#dişlimekanizmaları",
                "#shorts",
            ],
        },
    }
}


def load_history() -> dict[str, Any]:
    if not HISTORY_PATH.exists():
        return {"schema_version": 1, "covered_topics": [], "backlog_topics": []}
    with HISTORY_PATH.open("r", encoding="utf-8") as f:
        return json.load(f)


def assert_topic_allowed(slug: str, category: str, force: bool) -> None:
    if category not in ALLOWED_CATEGORIES:
        raise ValueError(
            f"Topic category '{category}' is not in allowed mechanical engineering categories: {sorted(ALLOWED_CATEGORIES)}"
        )
    history = load_history()
    covered_slugs = {item["slug"] for item in history.get("covered_topics", [])}
    if slug in covered_slugs and not force:
        raise RuntimeError(
            f"Topic '{slug}' already exists in {HISTORY_PATH}! Refusing duplicate generation. Pass --force to override."
        )


def sanitize_filename(name: str) -> str:
    # Remove/replace characters unsafe across Windows/macOS/Linux/YouTube filenames while preserving readable Turkish title
    cleaned = name.replace(":", " -").replace("/", "-").replace("\\", "-")
    cleaned = re.sub(r'[*?"<>|]', "", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip().rstrip(".")
    return cleaned or "mech-short"


def build_project_payload(
    episode: dict[str, Any],
    force: bool = False,
    allow_long: bool = False,
) -> dict[str, Any]:
    slug = episode["slug"]
    category = episode["category"]
    assert_topic_allowed(slug, category, force=force)

    segments_out: list[dict[str, Any]] = []
    all_tts_words: list[str] = []
    full_display_parts: list[str] = []
    full_tts_parts: list[str] = []
    word_cursor = 0

    for seg in episode["segments"]:
        tokens, tts_words, seg_tts_text = tokenize_and_align(seg["display_text"], word_cursor)
        seg_word_start = word_cursor
        word_cursor += len(tts_words)
        seg_word_end = word_cursor - 1

        # Resolve multi-word phrase cues to exact token/word indices
        resolved_cues: list[dict[str, Any]] = []
        for cue in seg.get("cues", []):
            phrase_words = [w.lower() for w in cue["phrase"].strip().split()]
            matched_token = None
            n_pw = len(phrase_words)
            for idx in range(0, len(tokens) - n_pw + 1):
                ok = True
                for j, pw in enumerate(phrase_words):
                    tok_disp = tokens[idx + j]["display"].lower()
                    tok_core = tokens[idx + j]["core"].lower()
                    pw_clean = pw.rstrip(".,!?;:")
                    if not (tok_disp == pw or tok_core == pw_clean or pw_clean in tok_disp):
                        ok = False
                        break
                if ok:
                    matched_token = tokens[idx]
                    break
            if matched_token is not None:
                cue_obj: dict[str, Any] = {
                    "cue": cue["cue"],
                    "phrase": cue["phrase"],
                    "token_index": matched_token["index"],
                    "word_index": matched_token["tts_word_range"][0],
                }
                if cue.get("sfx"):
                    cue_obj["sfx"] = cue["sfx"]
                if cue.get("callout"):
                    cue_obj["callout"] = str(cue["callout"]).strip().upper()
                if cue.get("callout_tone"):
                    cue_obj["callout_tone"] = cue["callout_tone"]
                resolved_cues.append(cue_obj)

        all_tts_words.extend(tts_words)
        full_display_parts.append(seg["display_text"].strip())
        full_tts_parts.append(seg_tts_text)

        seg_obj: dict[str, Any] = {
            "id": seg["id"],
            "phase": seg["phase"],
            "hud_label": seg["hud_label"],
            "display_text": seg["display_text"].strip(),
            "tts_text": seg_tts_text,
            "word_range": [seg_word_start, seg_word_end],
            "tokens": tokens,
            "cues": resolved_cues,
        }
        if seg.get("callout"):
            seg_obj["callout"] = str(seg["callout"]).strip().upper()
        if seg.get("callout_tone"):
            seg_obj["callout_tone"] = seg["callout_tone"]
        if seg.get("stat_badge"):
            seg_obj["stat_badge"] = str(seg["stat_badge"]).strip()
        if seg.get("sfx"):
            seg_obj["sfx"] = seg["sfx"]
        if seg.get("part") is not None:
            seg_obj["part"] = seg["part"]
        if seg.get("chapter") is not None:
            seg_obj["chapter"] = seg["chapter"]
        if seg.get("subscene") is not None:
            seg_obj["subscene"] = seg["subscene"]
        segments_out.append(seg_obj)

    fmt_raw = str(episode.get("format") or "").strip()
    raw_video = episode.get("video") or {}
    if fmt_raw == "16:9" or int(raw_video.get("width", 1080)) > int(raw_video.get("height", 1920)):
        vid_width = int(raw_video.get("width", 1920))
        vid_height = int(raw_video.get("height", 1080))
        resolved_format = "16:9"
    else:
        vid_width = int(raw_video.get("width", 1080))
        vid_height = int(raw_video.get("height", 1920))
        resolved_format = fmt_raw or "9:16"
    vid_fps = int(raw_video.get("fps", 60))

    effective_allow_long = allow_long or bool(episode.get("allow_long")) or (resolved_format == "16:9")
    if resolved_format == "16:9":
        validate_landscape_hook_rule(episode, force=force)
    if len(all_tts_words) > MAX_V4_TTS_WORDS and not effective_allow_long:
        raise ValueError(
            f"Script too long for 25-28s Shorts lock: {len(all_tts_words)} TTS words > max {MAX_V4_TTS_WORDS}! "
            "Tighten the script to 65-75 spoken words (or pass --allow-long explicitly to override)."
        )

    disable_burned_subtitles = bool(
        episode.get("disable_burned_subtitles", resolved_format == "16:9" or vid_width > vid_height)
    )

    today = datetime.now().strftime("%Y-%m-%d")
    pub_titles = episode.get("publish", {}).get("titles", [])
    raw_yt_title = episode.get("youtube_title") or (pub_titles[0] if pub_titles else episode["title"])
    safe_yt_title = sanitize_filename(raw_yt_title)

    return {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "date_prefix": today,
        "slug": slug,
        "output_basename": f"{today}_{slug}",
        "youtube_title": safe_yt_title,
        "title": episode["title"],
        "category": category,
        "format": resolved_format,
        "disable_burned_subtitles": disable_burned_subtitles,
        "scene_component": episode.get("scene_component", "GenericMechScene"),
        "specs": episode.get("specs", {}),
        "thumbnail": episode.get("thumbnail"),
        "video": {
            "width": vid_width,
            "height": vid_height,
            "fps": vid_fps,
        },
        "display_text": " ".join(full_display_parts),
        "tts_text": " ".join(full_tts_parts),
        "total_tts_words": len(all_tts_words),
        "segments": segments_out,
        "publish": episode.get("publish", {}),
        "audio": None,
        "timeline": None,
    }


def write_copy_paste_description(payload: dict[str, Any], out_path: Path) -> None:
    """Writes ONLY pure ready-to-copy-paste description + hashtags (no metadata headers)."""
    pub = payload.get("publish", {})
    desc = (pub.get("description") or payload["title"]).strip()
    tags = pub.get("tags", [])

    parts = [desc]
    if tags:
        parts.extend(["", " ".join(tags)])
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text("\n".join(parts) + "\n", encoding="utf-8")


def _find_pdf_browser() -> str | None:
    """Locate an installed Chromium/Edge executable for headless HTML-to-PDF rendering."""
    env_browser = os.environ.get("MECH_PDF_BROWSER", "").strip()
    if env_browser and Path(env_browser).is_file():
        return env_browser
    candidates = [
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    ]
    for c in candidates:
        if Path(c).is_file():
            return c
    for binary in ("msedge", "google-chrome", "chromium", "chromium-browser", "chrome"):
        found = shutil.which(binary)
        if found:
            return found
    return None


def _tone_cue_for_v4_phase(phase: str) -> str:
    p = (phase or "").strip().lower()
    if p == "hook":
        return "[TON: Meraklı ve keskin — ilk 3 saniyede yakala]"
    if p in ("decision", "tradeoff"):
        return "[TON: Net uyarı/karar — net aksiyon vurgusu]"
    return "[TON: Akıcı teknik anlatım — sayıları ve terimleri tane tane oku]"


def _format_v4_reading_line(raw_tts: str) -> str:
    text = re.sub(r"\s*[\u2014…]+\s*|\s*\.\.\.\s*", " // ", raw_tts.strip())
    text = re.sub(r"\s*([,;:])\s+", r"\1 / ", text)
    text = re.sub(r"([.?!])\s+(?![/.])", r"\1 / ", text)
    text = re.sub(r"(\d+(?:[.,:]\d+)?)", r"**\1**", text)
    for term in PDF_TECH_TERMS:
        pat = re.compile(rf"(?<!\*)\b({re.escape(term)}\w*)\b(?!\*)", re.IGNORECASE)
        text = pat.sub(r"**\1**", text)
    text = re.sub(r"\*\*\s+\*\*", " ", text)
    text = re.sub(r"\*{3,}", "**", text)
    text = re.sub(r"\s+", " ", text).strip()

    escaped = html.escape(text)
    escaped = re.sub(r"\*\*(.+?)\*\*", r'<strong class="emph">\1</strong>', escaped)
    escaped = re.sub(r"\s*//\s*", ' <span class="pause-long">//</span> ', escaped)
    escaped = re.sub(r"(?<!\S)/(?!\S)", '<span class="pause-short">/</span>', escaped)
    return re.sub(r"\s+", " ", escaped).strip()


def render_v4_reading_guide_html(payload: dict[str, Any]) -> str:
    title = html.escape(str(payload["title"]))
    yt_title = html.escape(str(payload.get("youtube_title") or title))
    words_cnt = int(payload.get("total_tts_words", 0))
    blocks: list[str] = []

    for idx, seg in enumerate(payload.get("segments", []), start=1):
        sc_code = f"S{idx:02d}"
        phase = str(seg.get("phase", "mechanism")).strip().lower()
        callout = html.escape(str(seg.get("callout") or seg.get("hud_label", sc_code)))
        tone = html.escape(_tone_cue_for_v4_phase(phase))
        spoken = str(seg.get("tts_text") or seg.get("display_text") or "")
        body_html = _format_v4_reading_line(spoken)
        act_class = f"act-{phase}" if phase in {"hook", "mechanism", "decision", "tradeoff"} else "act-mechanism"
        blocks.append(
            f"""
            <section class="scene-card {act_class}">
              <div class="scene-head">
                <div class="scene-title-row">
                  <span class="scene-code">{sc_code}</span>
                  <span class="scene-label">{callout}</span>
                </div>
                <span class="tone-pill">{tone}</span>
              </div>
              <p class="scene-text">{body_html}</p>
            </section>
            """.strip()
        )

    cards_html = "\n".join(blocks)
    return f"""<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <title>OKUMA REHBERİ — {title}</title>
  <style>
    @page {{ size: A4; margin: 13mm 14mm; }}
    * {{ box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }}
    body {{ margin: 0; font-family: "Segoe UI", "Inter", Arial, sans-serif; color: #0F172A; background: #FFFFFF; line-height: 1.5; }}
    .header {{ border: 1.5px solid #CBD5E1; border-top: 5px solid #F97316; border-radius: 10px; padding: 14px 18px; background: #F8FAFC; margin-bottom: 14px; }}
    .kicker-row {{ display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 6px 10px; margin-bottom: 6px; }}
    .kicker {{ font-size: 11px; font-weight: 800; letter-spacing: 0.10em; text-transform: uppercase; color: #EA580C; white-space: nowrap; }}
    .meta-badges {{ display: flex; flex-wrap: wrap; gap: 6px; font-size: 10.5px; font-weight: 700; color: #334155; }}
    .meta-pill {{ background: #E2E8F0; padding: 2px 8px; border-radius: 999px; font-family: "Consolas", monospace; white-space: nowrap; }}
    h1 {{ margin: 0 0 8px 0; font-size: 21px; line-height: 1.2; color: #0F172A; }}
    .legend {{ display: flex; flex-wrap: wrap; gap: 14px; font-size: 11.5px; color: #334155; padding-top: 8px; border-top: 1px solid #E2E8F0; }}
    .legend-note {{ margin-top: 6px; font-size: 11px; color: #64748B; font-style: italic; }}
    .scene-card {{ border: 1px solid #CBD5E1; border-left: 5px solid #0284C7; border-radius: 9px; padding: 12px 16px; margin-bottom: 11px; background: #FFFFFF; break-inside: avoid; }}
    .scene-card.act-hook {{ border-left-color: #F97316; background: #FFFBF7; }}
    .scene-card.act-decision, .scene-card.act-tradeoff {{ border-left-color: #DC2626; background: #FEF9F9; }}
    .scene-head {{ display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 8px; }}
    .scene-title-row {{ display: flex; align-items: center; gap: 8px; }}
    .scene-code {{ font-family: "Consolas", monospace; font-size: 12px; font-weight: 800; color: #FFFFFF; background: #0F172A; padding: 2px 7px; border-radius: 5px; }}
    .scene-label {{ font-size: 12px; font-weight: 800; color: #1E293B; text-transform: uppercase; }}
    .tone-pill {{ font-size: 10.5px; font-weight: 600; color: #475569; background: #F1F5F9; border: 1px solid #CBD5E1; padding: 2px 8px; border-radius: 999px; }}
    .scene-text {{ margin: 0; font-size: 15.5pt; line-height: 1.62; color: #0F172A; font-weight: 500; }}
    strong.emph {{ font-weight: 800; color: #9A3412; background: #FFEDD5; padding: 0 4px; border-radius: 4px; }}
    .pause-short {{ display: inline-block; font-family: "Consolas", monospace; font-weight: 800; font-size: 12pt; color: #0369A1; background: #E0F2FE; padding: 0 5px; border-radius: 4px; margin: 0 2px; }}
    .pause-long {{ display: inline-block; font-family: "Consolas", monospace; font-weight: 800; font-size: 12pt; color: #9A3412; background: #FED7AA; border: 1px solid #FB923C; padding: 0 6px; border-radius: 4px; margin: 0 3px; }}
    .footer {{ margin-top: 10px; padding: 9px 14px; border-radius: 8px; background: #F1F5F9; border: 1px dashed #94A3B8; font-size: 11.5px; color: #334155; break-inside: avoid; }}
  </style>
</head>
<body>
  <header class="header">
    <div class="kicker-row">
      <span class="kicker">V4 Okuma Rehberi &middot; Teleprompter</span>
      <div class="meta-badges">
        <span class="meta-pill">HEDEF: 25–28 sn</span>
        <span class="meta-pill">{words_cnt} KELİME</span>
      </div>
    </div>
    <h1>{yt_title}</h1>
    <div class="legend">
      <span><span class="pause-short">/</span> Kısa nefes</span>
      <span><span class="pause-long">//</span> Kritik es</span>
      <span><strong class="emph">Kalın Vurgu</strong> Tane tane ve baskılı oku</span>
    </div>
    <div class="legend-note">Köşeli [TON: ...] ve S01–S05 başlıkları seslendirilmez.</div>
  </header>
  <main>{cards_html}</main>
  <footer class="footer">
    <strong>İsteğe Bağlı Kendi Sesinle Kayıt:</strong> Takıldığınız veya yanlış okuduğunuz yerde kaydı durdurmanız gerekmez;
    aynı cümleyi baştan okuyun. Dosyayı <strong>ses.m4a</strong> veya <strong>ses.wav</strong> adıyla
    bölüm klasörüne bırakın — otomatik retake kesimi ve Whisper V4 senkronu çalışır.
  </footer>
</body>
</html>
"""


def render_reading_guide_pdf(payload: dict[str, Any], pdf_path: Path) -> Path:
    """Render styled V4 teleprompter PDF (okuma_rehberi.pdf) using headless Edge/Chrome."""
    browser = _find_pdf_browser()
    if not browser:
        raise RuntimeError("PDF üretimi için Edge veya Chrome bulunamadı (MECH_PDF_BROWSER ile belirtilebilir).")
    pdf_path = pdf_path.resolve()
    pdf_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_dir = Path(tempfile.mkdtemp(prefix="mech_v4_pdf_"))
    try:
        html_path = tmp_dir / "okuma_rehberi.html"
        profile_dir = tmp_dir / "browser_profile"
        html_path.write_text(render_v4_reading_guide_html(payload), encoding="utf-8")
        cmd = [
            browser, "--headless", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
            "--no-pdf-header-footer", f"--user-data-dir={profile_dir}", f"--print-to-pdf={pdf_path}",
            html_path.as_uri(),
        ]
        res = subprocess.run(cmd, capture_output=True, text=True, check=False)
        if res.returncode != 0 or not pdf_path.is_file() or pdf_path.stat().st_size < 1024 or pdf_path.read_bytes()[:5] != b"%PDF-":
            raise RuntimeError(f"okuma_rehberi.pdf üretilemedi (kod={res.returncode}): {(res.stderr or res.stdout).strip()}")
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)
    return pdf_path


def write_publish_txt(payload: dict[str, Any], out_path: Path) -> None:
    pub = payload.get("publish", {})
    titles = pub.get("titles", [payload["title"]])
    desc = pub.get("description", "")
    tags = pub.get("tags", [])

    lines = [
        f"KONU: {payload['title']}",
        f"KATEGORİ: {payload['category']}",
        f"DOSYA: {payload.get('youtube_title', payload['output_basename'])}.mp4",
        "",
        "=== 3 YOUTUBE SHORTS BAŞLIK ÖNERİSİ ===",
    ]
    for i, t in enumerate(titles[:3], start=1):
        lines.append(f"{i}. {t}")
    lines.extend(
        [
            "",
            "=== KISA TEKNİK AÇIKLAMA ===",
            desc,
            "",
            "=== ETİKETLER ===",
            " ".join(tags),
            "",
        ]
    )
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text("\n".join(lines), encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate mechanical engineering Shorts script and dual TTS payload.")
    parser.add_argument("--topic", help="Topic slug from built-in or data/episodes/<slug>.json")
    parser.add_argument("--spec", help="Path to custom episode spec JSON file")
    parser.add_argument("--next", action="store_true", help="Automatically select next uncovered topic from backlog")
    parser.add_argument("--force", action="store_true", help="Allow regenerating an already covered topic")
    parser.add_argument("--allow-long", action="store_true", help="Bypass 65-75 TTS word cap for 25-28s Shorts lock")
    parser.add_argument("--pdf", action="store_true", help="Generate optional okuma_rehberi.pdf inside ./output/<YouTube Title>/")
    parser.add_argument("--pdf-out", default=None, help="Explicit output path for okuma_rehberi.pdf")
    parser.add_argument("--out", default=str(PROJECT_PATH), help="Output project JSON path")
    args = parser.parse_args()

    episode: dict[str, Any] | None = None

    if args.spec:
        episode = json.loads(Path(args.spec).read_text(encoding="utf-8"))
    else:
        slug = args.topic
        if args.next and not slug:
            history = load_history()
            covered = {c["slug"] for c in history.get("covered_topics", [])}
            for item in history.get("backlog_topics", []):
                if item["slug"] not in covered:
                    slug = item["slug"]
                    break
            if not slug:
                print(
                    f"ERROR: No uncovered topics left in backlog_topics inside {HISTORY_PATH}. "
                    "Add new evergreen mechanical topics to backlog_topics or pass --topic <slug> / --spec <file.json>.",
                    file=sys.stderr,
                )
                return 1
        if not slug:
            slug = "torsen-diferansiyel"

        spec_file = EPISODES_DIR / f"{slug}.json"
        if spec_file.exists():
            episode = json.loads(spec_file.read_text(encoding="utf-8"))
        elif slug in BUILTIN_EPISODES:
            episode = BUILTIN_EPISODES[slug]
        else:
            print(
                f"ERROR: No episode spec found for '{slug}'. Create {spec_file} or pass --spec <file.json>.",
                file=sys.stderr,
            )
            return 1

    payload = build_project_payload(episode, force=args.force, allow_long=args.allow_long)
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"[generate_script] Topic: {payload['title']} ({payload['slug']})")
    print(f"[generate_script] Segments: {len(payload['segments'])}, TTS words: {payload['total_tts_words']} (budget <= {MAX_V4_TTS_WORDS})")
    print(f"[generate_script] Display preview: {payload['display_text'][:110]}...")
    print(f"[generate_script] TTS phonetic preview: {payload['tts_text'][:110]}...")
    print(f"[generate_script] Wrote {out_path}")
    if args.pdf or args.pdf_out:
        yt_dir = ROOT_DIR / "output" / sanitize_filename(payload.get("youtube_title") or payload["title"])
        pdf_target = Path(args.pdf_out) if args.pdf_out else (yt_dir / "okuma_rehberi.pdf")
        render_reading_guide_pdf(payload, pdf_target)
        print(f"[generate_script] Wrote PDF reading guide: {pdf_target}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
