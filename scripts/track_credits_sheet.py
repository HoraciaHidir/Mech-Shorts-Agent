#!/usr/bin/env python3
"""
Google Sheets Live ElevenLabs Credit & Production Tracker for Mech-Shorts Pipeline.

Uses:
1. Zero-credit ElevenLabs subscription API (`GET /v1/user/subscription`) for BOTH:
   - Primary Starter account (`ELEVENLABS_API_KEY`, canli `H050uCDB0RF0GQqWJGVr`)
   - Legacy Shorts account (`ELEVENLABS_LEGACY_API_KEY`, `jzK0wDIuG03kfMfWlvoa`)
2. `gsheets` CLI (resolved via `shutil.which("gsheets") or "gsheets"` for Windows CreateProcess)
   to maintain two tabs in `ELEVENLABS_TRACKER_SHEET_ID`:
   - `Özet_Bakiye`: Live account balances, reset date (UTC+03:00), threshold, and `=SUM(F2:F3)` total.
   - `Üretim_Logu`: Append-only production history per rendered video.

Never prints or writes raw API keys into the spreadsheet or logs.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import requests
from dotenv import load_dotenv

SCRIPT_DIR = Path(__file__).resolve().parent
ROOT_DIR = SCRIPT_DIR.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from tr_phonetics import normalize_automotive_tts_text  # noqa: E402

TZ_UTC3 = timezone(timedelta(hours=3))
SUMMARY_TAB = "Özet_Bakiye"
LOG_TAB = "Üretim_Logu"
SPREADSHEET_TITLE = "Mech-Shorts ElevenLabs Kredi Takibi"

SUMMARY_HEADERS = [
    "Hesap Rolü",
    "Voice ID",
    "Plan",
    "Kullanılan",
    "Toplam Limit",
    "Kalan Kredi",
    "Alt Eşik",
    "Sıfırlanma (UTC+03:00)",
    "Son Güncelleme",
]

LOG_HEADERS = [
    "Tarih/Saat",
    "Format",
    "Slug",
    "YouTube Başlığı",
    "Kullanılan Hesap",
    "Voice ID",
    "Harcanan Karakter",
    "Eski Hesap Kalan",
    "Ana Starter Kalan",
    "Toplam Kalan",
    "Süre (sn)",
]

# Initial verified V5.1 episode credit snapshots for --backfill-v51 (0 API spend)
INITIAL_V51_SNAPSHOTS: dict[str, dict[str, Any]] = {
    "puretech-1-2-islak-triger": {
        "account_label": "Ana Starter (canli)",
        "voice_id": "H050uCDB0RF0GQqWJGVr",
        "legacy_remaining": 4439,
        "primary_remaining": 39670,
    },
    "dsg-dq200-mekatronik-ariza": {
        "account_label": "Ana Starter (canli)",
        "voice_id": "H050uCDB0RF0GQqWJGVr",
        "legacy_remaining": 4439,
        "primary_remaining": 39482,
    },
    "bmw-n47-arka-zincir": {
        "account_label": "Eski Shorts (legacy)",
        "voice_id": "jzK0wDIuG03kfMfWlvoa",
        "legacy_remaining": 4340,
        "primary_remaining": 39482,
    },
}


def _gsheets_exe() -> str:
    """Resolve gsheets CLI shim for Windows CreateProcess compatibility."""
    return shutil.which("gsheets") or "gsheets"


def _run_gsheets(args: list[str], capture_json: bool = False) -> Any:
    cmd = [_gsheets_exe(), *args]
    res = subprocess.run(
        cmd,
        cwd=str(ROOT_DIR),
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )
    if res.returncode != 0:
        detail = (res.stderr or res.stdout or "").strip()
        raise RuntimeError(f"gsheets command failed ({' '.join(args)}): {detail}")
    out = res.stdout.strip()
    if capture_json:
        return json.loads(out) if out else []
    return out


def _format_utc3_unix(unix_ts: int | float | None) -> str:
    if not unix_ts:
        return "-"
    dt = datetime.fromtimestamp(float(unix_ts), tz=TZ_UTC3)
    return dt.strftime("%Y-%m-%d %H:%M")


def _now_utc3_str() -> str:
    return datetime.now(TZ_UTC3).strftime("%Y-%m-%d %H:%M:%S")


def fetch_subscription_info(api_key: str, timeout: int = 15) -> dict[str, Any]:
    """Read-only zero-credit query against ElevenLabs /v1/user/subscription."""
    resp = requests.get(
        "https://api.elevenlabs.io/v1/user/subscription",
        headers={"xi-api-key": api_key, "Accept": "application/json"},
        timeout=timeout,
    )
    if not resp.ok:
        detail = resp.text.strip()[:240]
        raise RuntimeError(f"ElevenLabs subscription HTTP {resp.status_code}: {detail}")
    data = resp.json()
    used = int(data.get("character_count", 0))
    limit = int(data.get("character_limit", 0))
    return {
        "tier": str(data.get("tier", "")),
        "status": str(data.get("status", "")),
        "character_count": used,
        "character_limit": limit,
        "remaining": max(0, limit - used),
        "reset_utc3": _format_utc3_unix(data.get("next_character_count_reset_unix")),
    }


def fetch_all_account_balances() -> dict[str, Any]:
    load_dotenv(ROOT_DIR / ".env")
    primary_key = os.getenv("ELEVENLABS_API_KEY", "").strip()
    primary_voice = os.getenv("ELEVENLABS_VOICE_ID", "H050uCDB0RF0GQqWJGVr").strip() or "H050uCDB0RF0GQqWJGVr"
    legacy_key = os.getenv("ELEVENLABS_LEGACY_API_KEY", "").strip()
    legacy_voice = os.getenv("ELEVENLABS_LEGACY_VOICE_ID", "jzK0wDIuG03kfMfWlvoa").strip() or "jzK0wDIuG03kfMfWlvoa"
    legacy_min = int(float(os.getenv("ELEVENLABS_LEGACY_MIN_CREDITS", "550").strip() or "550"))

    if not primary_key:
        raise RuntimeError("ELEVENLABS_API_KEY missing in environment/.env.")

    primary_sub = fetch_subscription_info(primary_key)
    legacy_sub = (
        fetch_subscription_info(legacy_key)
        if legacy_key
        else {
            "tier": "-",
            "status": "unset",
            "character_count": 0,
            "character_limit": 0,
            "remaining": 0,
            "reset_utc3": "-",
        }
    )

    return {
        "primary": {"voice_id": primary_voice, **primary_sub},
        "legacy": {"voice_id": legacy_voice, "min_credits": legacy_min, **legacy_sub},
        "total_remaining": int(primary_sub["remaining"]) + int(legacy_sub["remaining"]),
        "checked_at": _now_utc3_str(),
    }


def _list_tabs_map(sheet_id: str) -> dict[str, int]:
    tabs = _run_gsheets(["readonly", "list-sheets", sheet_id, "--json"], capture_json=True)
    return {str(t["title"]): int(t["id"]) for t in tabs}


def _run_batch_ops(sheet_id: str, ops: list[dict[str, Any]]) -> None:
    tmp_dir = Path(tempfile.mkdtemp(prefix="mech_gsheets_"))
    try:
        batch_path = tmp_dir / "batch_ops.json"
        batch_path.write_text(json.dumps(ops, ensure_ascii=False, indent=2), encoding="utf-8")
        _run_gsheets(["mutate", "batch", sheet_id, "-f", str(batch_path)], capture_json=False)
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


def setup_tracker_structure(sheet_id: str) -> dict[str, int]:
    """Ensure Özet_Bakiye and Üretim_Logu tabs exist with frozen colored headers and autosized columns."""
    tabs = _list_tabs_map(sheet_id)

    if SUMMARY_TAB not in tabs:
        first_tab_id = next(iter(tabs.values()), 0)
        _run_gsheets(["mutate", "rename-sheet", sheet_id, "--sheet-id", str(first_tab_id), "--title", SUMMARY_TAB])
        tabs = _list_tabs_map(sheet_id)

    if LOG_TAB not in tabs:
        _run_gsheets(["mutate", "add-sheet", sheet_id, "--title", LOG_TAB, "--index", "1"])
        tabs = _list_tabs_map(sheet_id)

    sum_id = tabs[SUMMARY_TAB]
    log_id = tabs[LOG_TAB]

    # Set spreadsheet timezone to Europe/Istanbul (UTC+03:00) cleanly
    _run_gsheets(["mutate", "change-settings", sheet_id, "--timezone", "Europe/Istanbul"])

    # Ensure headers exist via batch write (narrow A1:I1 and A1:K1 header range only)
    _run_batch_ops(
        sheet_id,
        [
            {"op": "write", "range": f"{SUMMARY_TAB}!A1:I1", "data": [SUMMARY_HEADERS]},
            {"op": "write", "range": f"{LOG_TAB}!A1:K1", "data": [LOG_HEADERS]},
        ],
    )

    # Format Tab 1 header (dark navy + white bold), Row 4 highlight (amber tint), freeze Row 1, autosize
    _run_gsheets(
        [
            "mutate", "format", sheet_id,
            "--sheet-id", str(sum_id),
            "--start-row", "0", "--end-row", "1", "--start-col", "0", "--end-col", str(len(SUMMARY_HEADERS)),
            "--bold", "--align", "CENTER", "--bg-color", "#0F172A", "--fg-color", "#FFFFFF", "--wrap",
        ]
    )
    _run_gsheets(
        [
            "mutate", "format", sheet_id,
            "--sheet-id", str(sum_id),
            "--start-row", "3", "--end-row", "4", "--start-col", "0", "--end-col", str(len(SUMMARY_HEADERS)),
            "--bold", "--bg-color", "#FEF3C7", "--fg-color", "#0F172A",
        ]
    )
    _run_gsheets(["mutate", "freeze", sheet_id, "--sheet-id", str(sum_id), "--rows", "1"])
    _run_gsheets(
        ["mutate", "autosize", sheet_id, "--sheet-id", str(sum_id), "--start-col", "0", "--end-col", str(len(SUMMARY_HEADERS))]
    )

    # Format Tab 2 header (slate + amber bold), freeze Row 1, autosize
    _run_gsheets(
        [
            "mutate", "format", sheet_id,
            "--sheet-id", str(log_id),
            "--start-row", "0", "--end-row", "1", "--start-col", "0", "--end-col", str(len(LOG_HEADERS)),
            "--bold", "--align", "CENTER", "--bg-color", "#1E293B", "--fg-color", "#FFB800", "--wrap",
        ]
    )
    _run_gsheets(["mutate", "freeze", sheet_id, "--sheet-id", str(log_id), "--rows", "1"])
    _run_gsheets(
        ["mutate", "autosize", sheet_id, "--sheet-id", str(log_id), "--start-col", "0", "--end-col", str(len(LOG_HEADERS))]
    )

    return {SUMMARY_TAB: sum_id, LOG_TAB: log_id}


def sync_summary_tab(sheet_id: str, balances: dict[str, Any], tabs: dict[str, int] | None = None) -> None:
    p = balances["primary"]
    l = balances["legacy"]
    checked_at = balances["checked_at"]

    rows = [
        SUMMARY_HEADERS,
        [
            "Ana Starter (canli)",
            p["voice_id"],
            p["tier"],
            p["character_count"],
            p["character_limit"],
            p["remaining"],
            "-",
            p["reset_utc3"],
            checked_at,
        ],
        [
            "Eski Shorts (legacy)",
            l["voice_id"],
            l["tier"],
            l["character_count"],
            l["character_limit"],
            l["remaining"],
            l["min_credits"],
            l["reset_utc3"],
            checked_at,
        ],
        [
            "TOPLAM KALAN",
            "",
            "",
            "",
            "",
            "=SUM(F2:F3)",
            "",
            "",
            checked_at,
        ],
    ]
    _run_batch_ops(
        sheet_id,
        [{"op": "write", "range": f"{SUMMARY_TAB}!A1:I4", "data": rows}],
    )
    sum_id = (tabs or _list_tabs_map(sheet_id)).get(SUMMARY_TAB, 0)
    _run_gsheets(
        ["mutate", "autosize", sheet_id, "--sheet-id", str(sum_id), "--start-col", "0", "--end-col", str(len(SUMMARY_HEADERS))]
    )


def _account_label_for_voice(voice_id: str, primary_voice: str, legacy_voice: str, engine: str) -> str:
    if not engine.startswith("elevenlabs"):
        return engine or "human/local"
    if voice_id == legacy_voice:
        return "Eski Shorts (legacy)"
    if voice_id == primary_voice:
        return "Ana Starter (canli)"
    return "ElevenLabs"


def append_log_rows(
    sheet_id: str,
    rows: list[list[Any]],
    dedup_slugs: bool = False,
    tabs: dict[str, int] | None = None,
) -> int:
    if not rows:
        return 0

    rows_to_add = rows
    if dedup_slugs:
        existing_raw = _run_gsheets(["readonly", "read", sheet_id, f"{LOG_TAB}!A1:K500", "--json"], capture_json=True)
        existing_slugs = {
            str(r[2]).strip()
            for r in (existing_raw[1:] if isinstance(existing_raw, list) and len(existing_raw) > 1 else [])
            if len(r) > 2 and r[2]
        }
        rows_to_add = [r for r in rows if str(r[2]).strip() not in existing_slugs]
        if not rows_to_add:
            return 0

    _run_batch_ops(
        sheet_id,
        [{"op": "append", "range": f"{LOG_TAB}!A1", "data": rows_to_add}],
    )
    log_id = (tabs or _list_tabs_map(sheet_id)).get(LOG_TAB)
    if log_id is not None:
        _run_gsheets(
            ["mutate", "autosize", sheet_id, "--sheet-id", str(log_id), "--start-col", "0", "--end-col", str(len(LOG_HEADERS))]
        )
    return len(rows_to_add)


def build_row_from_project(
    project: dict[str, Any],
    balances: dict[str, Any],
    spent_chars: int | None = None,
    timestamp_str: str | None = None,
) -> list[Any]:
    audio = project.get("audio") or {}
    engine = str(audio.get("engine", ""))
    voice_id = str(audio.get("voice", balances["primary"]["voice_id"]))
    acc_label = _account_label_for_voice(
        voice_id,
        primary_voice=balances["primary"]["voice_id"],
        legacy_voice=balances["legacy"]["voice_id"],
        engine=engine,
    )
    if spent_chars is None:
        if engine.startswith("elevenlabs"):
            spent_chars = len(normalize_automotive_tts_text(str(project.get("tts_text", ""))))
        else:
            spent_chars = 0

    vid_w = int((project.get("video") or {}).get("width", 1080))
    vid_h = int((project.get("video") or {}).get("height", 1920))
    fmt = "'16:9" if (project.get("format") == "16:9" or vid_w > vid_h) else "'9:16"
    dur_sec = round(float(audio.get("total_duration_sec", 0.0)), 2)

    l_rem = int(balances["legacy"]["remaining"])
    p_rem = int(balances["primary"]["remaining"])
    return [
        timestamp_str or _now_utc3_str(),
        fmt,
        str(project.get("slug", "")),
        str(project.get("youtube_title") or project.get("title", "")),
        acc_label,
        voice_id,
        int(spent_chars),
        l_rem,
        p_rem,
        l_rem + p_rem,
        dur_sec,
    ]


def build_v51_backfill_rows() -> list[list[Any]]:
    history = json.loads((ROOT_DIR / "data" / "topics_history.json").read_text(encoding="utf-8"))
    by_slug = {str(item.get("slug")): item for item in history.get("covered_topics", [])}
    out: list[list[Any]] = []
    for slug, snap in INITIAL_V51_SNAPSHOTS.items():
        h = by_slug.get(slug)
        ep_path = ROOT_DIR / "data" / "episodes" / f"{slug}.json"
        if not h or not ep_path.is_file():
            continue
        ep = json.loads(ep_path.read_text(encoding="utf-8"))
        spoken_text = " ".join(normalize_automotive_tts_text(s["display_text"]) for s in ep.get("segments", []))
        ts_raw = str(h.get("rendered_at", "")).replace("T", " ")
        l_rem = int(snap["legacy_remaining"])
        p_rem = int(snap["primary_remaining"])
        dur_sec = round(float(h.get("duration_sec", 0.0)), 2)
        out.append(
            [
                ts_raw,
                "'9:16",
                slug,
                str(h.get("youtube_title") or h.get("title", "")),
                snap["account_label"],
                snap["voice_id"],
                len(spoken_text),
                l_rem,
                p_rem,
                l_rem + p_rem,
                dur_sec,
            ]
        )
    return out


def sync_after_render(
    project: dict[str, Any] | None = None,
    spent_chars: int | None = None,
    sheet_id: str | None = None,
    setup: bool = False,
    backfill_v51: bool = False,
) -> dict[str, Any]:
    load_dotenv(ROOT_DIR / ".env")
    resolved_sheet_id = (sheet_id or os.getenv("ELEVENLABS_TRACKER_SHEET_ID", "")).strip()
    if not resolved_sheet_id:
        raise RuntimeError(
            "ELEVENLABS_TRACKER_SHEET_ID bulunamadi (.env veya --sheet-id ile belirtin)."
        )

    tabs = setup_tracker_structure(resolved_sheet_id) if setup else None
    balances = fetch_all_account_balances()
    sync_summary_tab(resolved_sheet_id, balances, tabs=tabs)

    added_rows = 0
    if backfill_v51:
        added_rows += append_log_rows(
            resolved_sheet_id,
            build_v51_backfill_rows(),
            dedup_slugs=True,
            tabs=tabs,
        )
    if project is not None:
        log_row = build_row_from_project(project, balances=balances, spent_chars=spent_chars)
        added_rows += append_log_rows(resolved_sheet_id, [log_row], dedup_slugs=False, tabs=tabs)

    return {
        "sheet_id": resolved_sheet_id,
        "url": f"https://docs.google.com/spreadsheets/d/{resolved_sheet_id}/edit",
        "balances": balances,
        "appended_log_rows": added_rows,
    }


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Sync live ElevenLabs credit balances and production log to Google Sheets."
    )
    parser.add_argument("--sheet-id", default=None, help="Google Spreadsheet ID (default: ELEVENLABS_TRACKER_SHEET_ID)")
    parser.add_argument("--project", default=None, help="Optional completed current_project.json to append to Üretim_Logu")
    parser.add_argument("--spent-chars", type=int, default=None, help="Optional override for spent characters in Üretim_Logu")
    parser.add_argument("--setup", action="store_true", help="Ensure Özet_Bakiye & Üretim_Logu tabs, formatting, freeze & autosize")
    parser.add_argument("--backfill-v51", action="store_true", help="Backfill puretech, dsg-dq200 & bmw-n47 from topics_history.json (idempotent)")
    args = parser.parse_args()

    proj = json.loads(Path(args.project).read_text(encoding="utf-8")) if args.project else None
    res = sync_after_render(
        project=proj,
        spent_chars=args.spent_chars,
        sheet_id=args.sheet_id,
        setup=args.setup,
        backfill_v51=args.backfill_v51,
    )
    b = res["balances"]
    print(f"[track_credits_sheet] Updated: {res['url']}")
    print(
        f"[track_credits_sheet] Legacy remaining={b['legacy']['remaining']} ({b['legacy']['character_count']}/{b['legacy']['character_limit']}) | "
        f"Starter remaining={b['primary']['remaining']} ({b['primary']['character_count']}/{b['primary']['character_limit']}) | "
        f"Total={b['total_remaining']} | AppendedRows={res['appended_log_rows']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
