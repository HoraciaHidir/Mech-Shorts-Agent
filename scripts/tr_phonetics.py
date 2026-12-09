#!/usr/bin/env python3
"""
Turkish Automotive Phonetics & Display-vs-Spoken Subtitle Alignment Module (V5.1).

Responsibilities:
1. Converts automotive engineering orthography (1.2 PureTech, TSI, DSG, 3.8 bar, 14:1,
   100.000 TL, 80.000 km'de) into natural spoken Turkish phonetic text for ElevenLabs.
2. Context-aware engine displacement vs. decimal unit distinction:
   - "1.2 PureTech" -> "bir iki Pürtek" (no "nokta")
   - "1.5 bar" / "3.8 bar" -> "bir virgül beş bar" / "üç virgül sekiz bar"
3. Preserves strict 1-to-many token alignment so ElevenLabs character/word timestamps
   map back onto original display tokens ("1.2", "PureTech", "TSI", "100.000", "TL")
   and phonetic spellings never leak onto screen subtitles.
"""

from __future__ import annotations

import re
from typing import Any

ONES = ["sıfır", "bir", "iki", "üç", "dört", "beş", "altı", "yedi", "sekiz", "dokuz"]
TENS = ["", "on", "yirmi", "otuz", "kırk", "elli", "altmış", "yetmiş", "seksen", "doksan"]

# Exact engine displacements (spoken without "nokta" or "virgül" unless followed by a physical unit)
ENGINE_DISPLACEMENT_MAP: dict[str, list[str]] = {
    "0.9": ["sıfır", "dokuz"],
    "1.0": ["bir", "sıfır"],
    "1.2": ["bir", "iki"],
    "1.3": ["bir", "üç"],
    "1.4": ["bir", "dört"],
    "1.5": ["bir", "beş"],
    "1.6": ["bir", "altı"],
    "1.8": ["bir", "sekiz"],
    "2.0": ["iki", "sıfır"],
}

MEASUREMENT_NEXT_UNITS = {
    "bar", "bar'a", "bara", "bar'da", "barda", "bar'dan", "bardan", "bar'lık", "barlık",
    "mm", "mm'lik", "cm", "nm", "nm'de", "nm'yi", "nm'ye", "nm'lik",
    "kg", "lt", "litre", "sn", "saniye", "ms", "volt", "kw", "kwh", "hp", "psi",
    "°c", "derece", "mikron", "dk", "dakika", "saat", "gr", "gram",
}

AUTOMOTIVE_PRONUNCIATION_MAP: dict[str, list[str]] = {
    # Legacy & mechanical engineering core terms
    "torsen": ["Torsın"],
    "wankel": ["Vankel"],
    "bypass": ["Baypas"],
    "desmodromik": ["Dezmodromik"],
    "desmodromic": ["Dezmodromik"],
    "desmo": ["Dezmo"],
    "ducati": ["Dukati"],
    "harmonic": ["Harmonik"],
    "drive": ["Drayv"],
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
    "psi": ["basınç", "birimi"],
    "esp": ["çekiş", "kontrol"],
    "lpg": ["otogaz"],
    "senkromeç": ["senkromeç"],
    "senkromeç'in": ["senkromeçin"],
    # V5 / V5.1 Turkish automotive brands, engines, transmissions & technical acronyms
    "puretech": ["Pürtek"],
    "puretech'te": ["Pürtekte"],
    "puretech'i": ["Pürteki"],
    "puretech'le": ["Pürtekle"],
    "puretech'in": ["Pürtekin"],
    "tsi": ["Te", "Se", "İ"],
    "tsi'da": ["Te", "Se", "İde"],
    "tce": ["Te", "Ce", "E"],
    "tce'de": ["Te", "Ce", "Ede"],
    "dsg": ["De", "Se", "Ge"],
    "dsg'de": ["De", "Se", "Gede"],
    "dsg'nin": ["De", "Se", "Genin"],
    "dsg'yi": ["De", "Se", "Geyi"],
    "dsg'yle": ["De", "Se", "Geyle"],
    "dsg'li": ["De", "Se", "Geli"],
    "edc": ["E", "De", "Ce"],
    "edc'de": ["E", "De", "Cede"],
    "edc'nin": ["E", "De", "Cenin"],
    "eat8": ["E", "A", "Te", "sekiz"],
    "eat8'de": ["E", "A", "Te", "sekizde"],
    "eat8'in": ["E", "A", "Te", "sekizin"],
    "cvt": ["Ce", "Ve", "Te"],
    "cvt'de": ["Ce", "Ve", "Tede"],
    "dct": ["De", "Ce", "Te"],
    "dct'de": ["De", "Ce", "Tede"],
    "dpf": ["De", "Pe", "Fe"],
    "dpf'i": ["De", "Pe", "Feyi"],
    "egr": ["E", "Ge", "Re"],
    "egr'yi": ["E", "Ge", "Reyi"],
    "abs": ["A", "Be", "Se"],
    "abs'yi": ["A", "Be", "Seyi"],
    "atf": ["A", "Te", "Fe"],
    "dci": ["De", "Ce", "İ"],
    "dci'da": ["De", "Ce", "İde"],
    "dci'yı": ["De", "Ce", "İyi"],
    "dci'nın": ["De", "Ce", "İnin"],
    "tdi": ["Te", "De", "İ"],
    "multijet": ["Maltijet"],
    "multijet'te": ["Maltijette"],
    "skyactiv": ["Skayaktiv"],
    "skyactiv-g": ["Skayaktiv", "Ge"],
    "dq200": ["De", "Ku", "iki", "yüz"],
    "dq200'ü": ["De", "Ku", "iki", "yüzü"],
    "dq200'ün": ["De", "Ku", "iki", "yüzün"],
    "dq200'de": ["De", "Ku", "iki", "yüzde"],
    "dq250": ["De", "Ku", "iki", "yüz", "elli"],
    "dq381": ["De", "Ku", "üç", "yüz", "seksen", "bir"],
    "bmw": ["Be", "Em", "Ve"],
    "bmw'de": ["Be", "Em", "Vede"],
    "bmw'nin": ["Be", "Em", "Venin"],
    "bmw'lerde": ["Be", "Em", "Velerde"],
    "n47": ["En", "kırk", "yedi"],
    "n47'de": ["En", "kırk", "yedide"],
    "n47'yi": ["En", "kırk", "yediyi"],
    "n47'nin": ["En", "kırk", "yedinin"],
    "b47": ["Be", "kırk", "yedi"],
    # Units, currency & Turkish suffixes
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
    "kwh": ["kilovat", "saat"],
    "hp": ["beygir"],
    "bar": ["bar"],
    "bar'a": ["bara"],
    "bar'da": ["barda"],
    "bar'dan": ["bardan"],
    "bar'lık": ["barlık"],
    "tl": ["lira"],
    "tl'lik": ["liralık"],
    "tl'ye": ["liraya"],
    "tl'si": ["lirası"],
    "km": ["kilometre"],
    "km'de": ["kilometrede"],
    "km'ye": ["kilometreye"],
    "km'den": ["kilometreden"],
    "km'lik": ["kilometrelik"],
}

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
    7: "yediye",
    8: "sekize",
    9: "dokuza",
    10: "ona",
    14: "on dörde",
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


def _turkish_dative_word(word: str) -> str:
    dative_tail = {
        "sıfır": "sıfıra",
        "bir": "bire",
        "iki": "ikiye",
        "üç": "üçe",
        "dört": "dörde",
        "beş": "beşe",
        "altı": "altıya",
        "yedi": "yediye",
        "sekiz": "sekize",
        "dokuz": "dokuza",
        "on": "ona",
        "yirmi": "yirmiye",
        "otuz": "otuza",
        "kırk": "kırka",
        "elli": "elliye",
        "altmış": "altmışa",
        "yetmiş": "yetmişe",
        "seksen": "seksene",
        "doksan": "doksana",
        "yüz": "yüze",
        "bin": "bine",
    }
    if word in dative_tail:
        return dative_tail[word]
    if word.endswith(("a", "ı", "o", "u")):
        return word + "ya"
    if word.endswith(("e", "i", "ö", "ü")):
        return word + "ye"
    last_vowel = next((ch for ch in reversed(word) if ch in "aeıioöuü"), "e")
    return word + ("a" if last_vowel in "aıou" else "e")


def split_punctuation(token: str) -> tuple[str, str, str]:
    m = re.match(r'^([("\'\[\u2014–…]*)(.*?)([.,!?;:)"\'\]\u2014–…]*)$', token)
    if not m:
        return "", token, ""
    return m.group(1), m.group(2), m.group(3)


def convert_single_core_token(core: str, next_core: str | None = None) -> list[str]:
    lower = core.lower()
    if lower in AUTOMOTIVE_PRONUNCIATION_MAP:
        return list(AUTOMOTIVE_PRONUNCIATION_MAP[lower])

    # Engine displacements (e.g., 1.2 PureTech -> bir iki) vs decimal measurement (1.5 bar -> bir virgül beş)
    next_lower = (next_core or "").lower()
    if core in ENGINE_DISPLACEMENT_MAP and next_lower not in MEASUREMENT_NEXT_UNITS:
        return list(ENGINE_DISPLACEMENT_MAP[core])

    # Handle ±0.02 or 3.8 tolerances/decimals
    m_tol = re.fullmatch(r"(±?)(\d+)\.(\d{1,2})", core)
    if m_tol:
        prefix_words = ["artı", "eksi"] if m_tol.group(1) == "±" else []
        whole = int_to_turkish_words(int(m_tol.group(2)))
        frac_str = m_tol.group(3)
        frac_words = (
            ["sıfır"] + int_to_turkish_words(int(frac_str))
            if (len(frac_str) == 2 and frac_str.startswith("0"))
            else int_to_turkish_words(int(frac_str))
        )
        return prefix_words + whole + ["virgül"] + frac_words

    # Handle thousands like 16.000, 80.000, 100.000 or 100.000'lik
    m_thousands = re.fullmatch(r"(\d{1,3})\.(\d{3})('[a-zA-ZçğıöşüÇĞİÖŞÜ]+)?", core)
    if m_thousands:
        val = int(m_thousands.group(1) + m_thousands.group(2))
        words = int_to_turkish_words(val)
        suffix = (m_thousands.group(3) or "").lstrip("'")
        if suffix:
            words[-1] = words[-1] + suffix
        return words

    # Handle hyphenated range or pair like %50-%50
    if "-" in core and all(part.strip() for part in core.split("-")):
        parts = core.split("-")
        if any(p.startswith("%") or p.isdigit() for p in parts):
            out: list[str] = []
            for part in parts:
                out.extend(convert_single_core_token(part))
            return out

    # Handle integer or decimal ratios like 4:1, 14:1, 3.33:1, -2.33:1
    m_ratio = re.fullmatch(r"(-?)(\d+)(?:\.(\d{1,2}))?:(\d+)", core)
    if m_ratio:
        sign_words = ["eksi"] if m_ratio.group(1) == "-" else []
        whole = int(m_ratio.group(2))
        frac = m_ratio.group(3)
        right = int(m_ratio.group(4))
        if frac:
            frac_words = (
                ["sıfır"] + int_to_turkish_words(int(frac))
                if (len(frac) == 2 and frac.startswith("0"))
                else int_to_turkish_words(int(frac))
            )
            left_words = int_to_turkish_words(whole) + ["virgül"] + frac_words
            left_words[-1] = _turkish_dative_word(left_words[-1])
        else:
            if whole in DATIVE_NUMBERS:
                left_words = DATIVE_NUMBERS[whole].split()
            else:
                left_words = int_to_turkish_words(whole)
                left_words[-1] = _turkish_dative_word(left_words[-1])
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

    # Handle Celsius temperatures like -30°C, 90°C, 110°C, 90°C'de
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


def tokenize_automotive_display_and_spoken(
    display_text: str,
    word_offset: int = 0,
) -> tuple[list[dict[str, Any]], list[str], str]:
    """
    Splits display_text into display tokens while producing Turkish phonetic tts_words,
    strictly preserving ?, !, ..., and — inside the TTS string and exact [start, end] word indices.
    """
    normalized_input = re.sub(r"(\S)([\u2014])(\S)", r"\1 \2 \3", display_text.strip())
    raw_tokens = normalized_input.split()
    parsed: list[tuple[str, str, str, str, bool]] = []
    for raw_tok in raw_tokens:
        has_alnum = bool(re.search(r"[a-zA-Z0-9çğıöşüÇĞİÖŞÜ]", raw_tok))
        prefix, core, suffix = split_punctuation(raw_tok)
        parsed.append((raw_tok, prefix, core, suffix, has_alnum))

    tokens_out: list[dict[str, Any]] = []
    tts_words_plain: list[str] = []
    tts_chunks_with_punct: list[str] = []
    cursor = word_offset

    for idx, (raw_tok, prefix, core, suffix, has_alnum) in enumerate(parsed):
        if not has_alnum:
            tts_chunks_with_punct.append(raw_tok)
            continue

        next_core: str | None = None
        for j in range(idx + 1, len(parsed)):
            if parsed[j][4]:
                next_core = parsed[j][2]
                break

        spoken_words = convert_single_core_token(core, next_core=next_core) if core else [raw_tok]

        chunk_words = list(spoken_words)
        if prefix:
            chunk_words[0] = prefix + chunk_words[0]
        if suffix:
            chunk_words[-1] = chunk_words[-1] + suffix
        tts_chunks_with_punct.append(" ".join(chunk_words))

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


def normalize_automotive_tts_text(text: str) -> str:
    """
    Pre-processing layer invoked immediately before ElevenLabs synthesis.
    Idempotent: preserves already-normalized Turkish phonetics and prosody markers (?, !, ..., —).
    """
    _, _, spoken_text = tokenize_automotive_display_and_spoken(text, 0)
    return spoken_text


def _norm_spoken_key(word: str) -> str:
    return re.sub(r"[^a-zA-Z0-9çğıöşüÇĞİÖŞÜ]", "", word).lower()


def align_spoken_events_to_display_tokens(
    display_text: str,
    word_events: list[dict[str, Any]],
    segment_id: str = "test",
    duration_sec: float | None = None,
) -> list[dict[str, Any]]:
    """
    Maps ElevenLabs phonetic word timings back onto the original un-mangled display tokens
    so screen subtitles show "1.2", "PureTech", "TSI", "100.000", "TL" (never "bir iki Pürtek").
    """
    tokens, expected_words, _ = tokenize_automotive_display_and_spoken(display_text, 0)
    if not tokens:
        return []

    aligned_events: list[dict[str, Any]] = []
    if len(word_events) == len(expected_words):
        aligned_events = word_events
    else:
        ev_idx = 0
        total_ms = (duration_sec * 1000.0) if duration_sec else (
            float(word_events[-1]["end_ms"]) if word_events else max(1000.0, len(expected_words) * 320.0)
        )
        for w_idx, exp_w in enumerate(expected_words):
            norm_exp = _norm_spoken_key(exp_w)
            matched = None
            for lookahead in range(ev_idx, min(ev_idx + 4, len(word_events))):
                if _norm_spoken_key(word_events[lookahead]["word"]) == norm_exp:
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

    out_tokens: list[dict[str, Any]] = []
    for tok in tokens:
        w_start, w_end = tok["tts_word_range"]
        out_tokens.append(
            {
                "segment_id": segment_id,
                "display": tok["display"],
                "tts_words": tok["tts_words"],
                "start_ms": aligned_events[w_start]["start_ms"],
                "end_ms": aligned_events[w_end]["end_ms"],
            }
        )
    return out_tokens
