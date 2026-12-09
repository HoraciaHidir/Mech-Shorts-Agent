#!/usr/bin/env python3
"""
End-to-End Mechanical Engineering Shorts Builder (V3).

Pipeline:
1. Checks ./data/topics_history.json for duplicates and validates mechanical engineering scope.
2. Runs scripts/generate_script.py to generate dual text + token alignments + YouTube title.
3. Runs scripts/tts.py (ElevenLabs if API key exists, otherwise edge-tts fallback) to synthesize audio & timestamps.
4. Renders Remotion MP4 (`<YouTube Başlığı>.mp4`) + 1080x1920 Thumbnail (`thumbnail.png`)
   and writes copy-paste ready `aciklama.txt` inside `./output/<YouTube Başlığı>/`.
5. Uploads the episode folder directly into Google Drive `anti/<YouTube Başlığı>/`.
6. Updates `./data/topics_history.json`.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
from datetime import datetime
from pathlib import Path

from dotenv import load_dotenv

from generate_script import (
    HISTORY_PATH,
    PROJECT_PATH,
    ROOT_DIR,
    sanitize_filename,
    write_copy_paste_description,
)
from generate_sfx import ensure_sfx_files, ensure_v51_audio_assets
from track_credits_sheet import sync_after_render
from tts import LOOP_TAIL_SEC, MAX_LONG_CREDITS, resolve_elevenlabs_account_profile, write_srt_subtitles
from upload_drive import upload_episode_package

OUTPUT_DIR = ROOT_DIR / "output"


def build_remotion_env() -> dict[str, str]:
    """Ensure local portable .tools/node or system Node.js is prepended to PATH for Windows/macOS/Linux."""
    env = os.environ.copy()
    candidates = [ROOT_DIR / ".tools" / "node", Path("C:/Program Files/nodejs")]
    prepend = [str(p) for p in candidates if p.exists()]
    if prepend:
        env["PATH"] = os.pathsep.join(prepend) + os.pathsep + env.get("PATH", "")
    return env


def resolve_npx(env: dict[str, str]) -> str:
    for name in ("npx.cmd", "npx"):
        found = shutil.which(name, path=env.get("PATH"))
        if found:
            return found
    raise RuntimeError("npx not found on PATH. Place portable Node under .tools/node or install Node.js LTS.")


def run_step(cmd: list[str], desc: str, env: dict[str, str] | None = None) -> None:
    print(f"\n[build_video] >>> {desc}: {' '.join(cmd)}")
    subprocess.run(cmd, cwd=str(ROOT_DIR), env=env, check=True)


def update_topic_history(
    project: dict,
    mp4_path: Path,
    thumb_path: Path,
    desc_path: Path,
    drive_info: dict | None = None,
) -> None:
    if HISTORY_PATH.exists():
        history = json.loads(HISTORY_PATH.read_text(encoding="utf-8"))
    else:
        history = {"schema_version": 1, "covered_topics": [], "backlog_topics": []}

    slug = project["slug"]
    prev_entry = next((item for item in history.get("covered_topics", []) if item.get("slug") == slug), None)
    covered = [item for item in history.get("covered_topics", []) if item.get("slug") != slug]
    entry: dict[str, object] = {
        "slug": slug,
        "title": project["title"],
        "youtube_title": project.get("youtube_title", project["title"]),
        "category": project["category"],
        "rendered_at": datetime.now().isoformat(timespec="seconds"),
        "duration_sec": project["audio"]["total_duration_sec"],
        "video_file": str(mp4_path.relative_to(ROOT_DIR)).replace("\\", "/"),
        "thumbnail_file": str(thumb_path.relative_to(ROOT_DIR)).replace("\\", "/"),
        "description_file": str(desc_path.relative_to(ROOT_DIR)).replace("\\", "/"),
    }
    if drive_info:
        entry["drive_folder_url"] = drive_info["folder_url"]
        entry["drive_video_url"] = drive_info["video"]["url"]
        entry["drive_thumbnail_url"] = drive_info["thumbnail"]["url"]
        entry["drive_description_url"] = drive_info["description"]["url"]
    elif prev_entry:
        for k, v in prev_entry.items():
            if str(k).startswith("drive_") and v:
                entry[k] = v

    covered.append(entry)
    history["covered_topics"] = covered

    for item in history.get("backlog_topics", []):
        if item.get("slug") == slug:
            item["status"] = "completed"

    HISTORY_PATH.write_text(json.dumps(history, ensure_ascii=False, indent=2), encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description="Build and render a mechanical engineering YouTube Short + Thumbnail + Drive package.")
    parser.add_argument("--topic", help="Topic slug to produce (default: next uncovered topic)")
    parser.add_argument("--spec", help="Path to custom episode JSON spec")
    parser.add_argument("--rate", default="+16%", help="edge-tts speaking rate")
    parser.add_argument("--force", action="store_true", help="Allow re-rendering a previously covered topic")
    parser.add_argument("--concurrency", default="8", help="Remotion render concurrency (default: 8)")
    parser.add_argument(
        "--hardware-acceleration",
        default="if-possible",
        choices=["disable", "if-possible", "required"],
        help="Remotion FFmpeg hardware acceleration mode (default: if-possible)",
    )
    parser.add_argument(
        "--log",
        default=None,
        choices=["verbose", "info", "warn", "error"],
        help="Optional Remotion CLI log level",
    )
    parser.add_argument("--upload-drive", action="store_true", help="Upload outputs to Google Drive anti/ (disabled by default)")
    parser.add_argument("--skip-drive", action="store_true", help="Deprecated no-op (Drive upload is already disabled by default)")
    parser.add_argument("--skip-tts", action="store_true", help="Reuse existing current_project.json and audio without re-calling script/TTS")
    parser.add_argument("--pdf", action="store_true", help="Generate optional okuma_rehberi.pdf inside ./output/<YouTube Title>/")
    parser.add_argument("--audio", default=None, help="Optional human voice recording path (.m4a/.wav) overriding TTS")
    parser.add_argument("--force-tts", action="store_true", help="Force ElevenLabs/edge-tts even if human ses.* is found")
    parser.add_argument("--model", default="small", choices=["tiny", "base", "small", "medium", "large-v3"], help="faster-whisper model for human recordings")
    parser.add_argument("--tts-model", default=None, help="Optional ElevenLabs model override (default from .env or eleven_multilingual_v2)")
    parser.add_argument("--allow-long", action="store_true", help="Allow scripts >75 words (auto-enabled for 16:9)")
    parser.add_argument("--dry-run", action="store_true", help="Zero-credit check: validate cost (<=5200), cache, subtitles.srt & single-frame preview without ElevenLabs API or MP4 render")
    parser.add_argument("--max-credits", type=int, default=MAX_LONG_CREDITS, help=f"Hard ElevenLabs credit cap (default: {MAX_LONG_CREDITS})")
    parser.add_argument("--srt", action="store_true", help="Generate standard subtitles.srt (auto-enabled for 16:9)")
    parser.add_argument("--preview-frame", type=int, default=None, help="Optional frame index for dry-run / preview still (default: midpoint of chapter 2)")
    parser.add_argument("--output-subdir", default=None, help="Optional subdirectory inside ./output/ (e.g. 'shorts' -> ./output/shorts/<Title>/)")
    parser.add_argument("--crf", type=int, default=None, help="Optional x264 CRF quality (e.g. 21; forces libx264 when set)")
    parser.add_argument("--audio-bitrate", default=None, help="Optional AAC audio bitrate (e.g. 128k)")
    parser.add_argument("--stability", type=float, default=None, help="Optional ElevenLabs stability override for tts.py")
    parser.add_argument("--style", type=float, default=None, help="Optional ElevenLabs style override for tts.py")
    parser.add_argument("--speed", type=float, default=None, help="Optional ElevenLabs speed override for tts.py")
    parser.add_argument("--no-hybrid", action="store_true", help="Bypass legacy Shorts account and route directly to primary Starter account")
    parser.add_argument("--no-sheet-sync", action="store_true", help="Disable automatic Google Sheets ElevenLabs credit sync after render")
    args = parser.parse_args()

    load_dotenv(ROOT_DIR / ".env")
    ensure_sfx_files(force=False)
    ensure_v51_audio_assets(force=False)

    if not args.skip_tts:
        gen_cmd = [sys.executable, "scripts/generate_script.py"]
        if args.spec:
            gen_cmd.extend(["--spec", args.spec])
        elif args.topic:
            gen_cmd.extend(["--topic", args.topic])
        else:
            gen_cmd.append("--next")
        if args.force:
            gen_cmd.append("--force")
        if args.allow_long:
            gen_cmd.append("--allow-long")
        if args.pdf:
            gen_cmd.append("--pdf")

        run_step(gen_cmd, "Step 1/5: Generating script & Turkish phonetic alignment")

        generated_proj = json.loads(PROJECT_PATH.read_text(encoding="utf-8"))
        gen_is_landscape = (
            generated_proj.get("format") == "16:9"
            or int(generated_proj.get("video", {}).get("width", 1080))
            > int(generated_proj.get("video", {}).get("height", 1920))
        )
        route_plan = resolve_elevenlabs_account_profile(
            is_landscape=gen_is_landscape,
            stability=args.stability,
            style=args.style,
            speed=args.speed,
            disable_hybrid=args.no_hybrid,
            check_live_balance=True,
        )
        print(
            f"[build_video] Hybrid TTS Route: {route_plan['reason']} "
            f"(voice={route_plan['selected']['voice_id']}, settings={route_plan['selected']['voice_settings']})"
        )

        tts_cmd = [
            sys.executable,
            "scripts/tts.py",
            "--rate",
            args.rate,
            "--whisper-model",
            args.model,
            "--max-credits",
            str(args.max_credits),
        ]
        if args.tts_model:
            tts_cmd.extend(["--model", args.tts_model])
        if args.stability is not None:
            tts_cmd.extend(["--stability", str(args.stability)])
        if args.style is not None:
            tts_cmd.extend(["--style", str(args.style)])
        if args.speed is not None:
            tts_cmd.extend(["--speed", str(args.speed)])
        if args.audio:
            tts_cmd.extend(["--audio", args.audio])
        if args.force_tts:
            tts_cmd.append("--force-tts")
        if args.no_hybrid:
            tts_cmd.append("--no-hybrid")
        if args.dry_run:
            tts_cmd.append("--dry-run")
        if args.srt:
            tts_cmd.append("--srt")
        tts_cmd.append("--no-drive-cache")
        run_step(tts_cmd, "Step 2/5: Synthesizing voiceover (or dry-run / cache check) & word timestamps")
    else:
        print("\n[build_video] >>> Skipping Steps 1-2 (--skip-tts): reusing existing current_project.json and audio")

    project = json.loads(PROJECT_PATH.read_text(encoding="utf-8"))
    yt_title = sanitize_filename(project.get("youtube_title") or project["title"])

    vid_w = int(project.get("video", {}).get("width", 1080))
    vid_h = int(project.get("video", {}).get("height", 1920))
    vid_fps = int(project.get("video", {}).get("fps", 60))
    is_landscape = project.get("format") == "16:9" or vid_w > vid_h
    comp_id = "MechLongDoc" if is_landscape else "MechShorts"

    if not is_landscape:
        max_tail_frames = int(round(LOOP_TAIL_SEC * vid_fps))
        tokens_tl = (project.get("timeline") or {}).get("tokens") or []
        if tokens_tl:
            last_word_end_ms = max(float(t.get("end_ms", 0.0)) for t in tokens_tl)
            last_word_frame = int(__import__("math").ceil((last_word_end_ms / 1000.0) * vid_fps))
            max_total_frames = last_word_frame + max_tail_frames
            cur_total = int((project.get("audio") or {}).get("duration_in_frames", max_total_frames))
            if cur_total > max_total_frames:
                project["audio"]["loop_tail_frames"] = max_tail_frames
                project["audio"]["duration_in_frames"] = max_total_frames
                project["audio"]["total_duration_sec"] = round(max_total_frames / vid_fps, 3)
                project["timeline"]["loop_tail_frames"] = max_tail_frames
                project["timeline"]["duration_in_frames"] = max_total_frames
                project["timeline"]["total_duration_sec"] = round(max_total_frames / vid_fps, 3)
                PROJECT_PATH.write_text(json.dumps(project, ensure_ascii=False, indent=2), encoding="utf-8")
                from tts import export_ts_module, SRC_GENERATED_DIR
                export_ts_module(project, SRC_GENERATED_DIR / "episodeData.ts")
        print(f"[build_video] V5.1 Tight Loop Cut: <= {LOOP_TAIL_SEC:.2f}s ({max_tail_frames} frames @ {vid_fps}fps)")

    eff_output_subdir = (
        args.output_subdir
        if args.output_subdir is not None
        else ("shorts" if not is_landscape else "")
    )
    base_out = (OUTPUT_DIR / eff_output_subdir) if eff_output_subdir else OUTPUT_DIR
    episode_dir = base_out / yt_title
    episode_dir.mkdir(parents=True, exist_ok=True)

    mp4_path = episode_dir / f"{yt_title}.mp4"
    thumb_path = episode_dir / "thumbnail.png"
    desc_path = episode_dir / "aciklama.txt"
    srt_path = episode_dir / "subtitles.srt"

    if args.srt or is_landscape:
        write_srt_subtitles(project, srt_path)
        print(f"[build_video] Verified YouTube SRT captions: {srt_path}")

    remotion_env = build_remotion_env()
    npx_bin = resolve_npx(remotion_env)

    if args.dry_run:
        scenes = (project.get("timeline") or {}).get("scenes") or []
        default_frame = (
            scenes[1]["start_frame"] + int(5 * vid_fps)
            if len(scenes) > 1
            else int(project["audio"]["duration_in_frames"] * 0.25)
        )
        preview_frame = args.preview_frame if args.preview_frame is not None else default_frame
        preview_path = episode_dir / "preview_16x9.png"
        preview_cmd = [
            npx_bin,
            "remotion",
            "still",
            "src/index.ts",
            comp_id,
            str(preview_path),
            f"--frame={preview_frame}",
            "--gl=angle",
        ]
        run_step(preview_cmd, f"Step 3/3 (DRY-RUN): Rendering {vid_w}x{vid_h} single-frame preview to {preview_path}", env=remotion_env)
        write_copy_paste_description(project, desc_path)
        print("\n============================================================")
        print("[build_video] DRY-RUN COMPLETE (0 ElevenLabs credits spent)")
        print(f"[build_video] Composition  : {comp_id} ({vid_w}x{vid_h} @ {vid_fps}fps)")
        print(f"[build_video] Est Duration : {project['audio']['total_duration_sec']}s ({project['audio']['duration_in_frames']} frames)")
        print(f"[build_video] Preview Frame: {preview_path} (frame={preview_frame})")
        print(f"[build_video] Subtitles    : {srt_path}")
        print(f"[build_video] Description  : {desc_path}")
        print("============================================================\n")
        return 0

    eff_crf = args.crf if args.crf is not None else (21 if (not is_landscape and args.hardware_acceleration != "required") else None)
    eff_audio_bitrate = args.audio_bitrate if args.audio_bitrate is not None else ("128k" if not is_landscape else None)
    eff_hw = "disable" if (eff_crf is not None and args.hardware_acceleration == "if-possible") else args.hardware_acceleration
    render_cmd = [
        npx_bin,
        "remotion",
        "render",
        "src/index.ts",
        comp_id,
        str(mp4_path),
        "--codec=h264",
        "--audio-codec=aac",
        f"--concurrency={args.concurrency}",
        f"--hardware-acceleration={eff_hw}",
        "--gl=angle",
    ]
    if eff_crf is not None:
        render_cmd.append(f"--crf={eff_crf}")
    if eff_audio_bitrate:
        render_cmd.append(f"--audio-bitrate={eff_audio_bitrate}")
    if args.log:
        render_cmd.append(f"--log={args.log}")
    run_step(render_cmd, f"Step 3/5: Rendering {vid_w}x{vid_h} {vid_fps}fps MP4 ({comp_id}) to {mp4_path}", env=remotion_env)

    thumb_cmd = [
        npx_bin,
        "remotion",
        "still",
        "src/index.ts",
        "MechThumbnail",
        str(thumb_path),
        "--gl=angle",
    ]
    run_step(thumb_cmd, f"Step 4/5: Rendering {vid_w}x{vid_h} Thumbnail to {thumb_path}", env=remotion_env)

    write_copy_paste_description(project, desc_path)

    drive_info = None
    if args.upload_drive and not args.skip_drive:
        print(f"\n[build_video] >>> Step 5/5: Uploading package to Google Drive (anti/{yt_title}/)")
        drive_info = upload_episode_package(yt_title, mp4_path, thumb_path, desc_path)

    update_topic_history(project, mp4_path, thumb_path, desc_path, drive_info=drive_info)

    sheet_sync_res = None
    if not args.no_sheet_sync and os.getenv("ELEVENLABS_TRACKER_SHEET_ID", "").strip():
        try:
            spent_override = 0 if (args.skip_tts or args.audio) else None
            sheet_sync_res = sync_after_render(project=project, spent_chars=spent_override)
        except Exception as sheet_exc:
            print(
                f"[build_video] WARNING: Google Sheets kredi takibi güncellenemedi ({sheet_exc}); "
                "yerel MP4/kapak çıktıları etkilenmedi.",
                file=sys.stderr,
            )

    print("\n============================================================")
    print("[build_video] SUCCESS!")
    print(f"[build_video] Title Folder : {episode_dir}")
    print(f"[build_video] Video        : {mp4_path}")
    print(f"[build_video] Thumbnail    : {thumb_path}")
    print(f"[build_video] Description  : {desc_path}")
    if drive_info:
        print(f"[build_video] Drive Folder : {drive_info['folder_url']}")
        print(f"[build_video] Drive Video  : {drive_info['video']['url']}")
        print(f"[build_video] Drive Thumb  : {drive_info['thumbnail']['url']}")
        print(f"[build_video] Drive Desc   : {drive_info['description']['url']}")
    if sheet_sync_res:
        sb = sheet_sync_res["balances"]
        print(
            f"[build_video] Sheet Sync   : {sheet_sync_res['url']} "
            f"(Legacy={sb['legacy']['remaining']}, Starter={sb['primary']['remaining']}, Toplam={sb['total_remaining']})"
        )
    print(f"[build_video] Duration     : {project['audio']['total_duration_sec']}s ({project['audio']['duration_in_frames']} frames @ 60fps)")
    print(f"[build_video] History      : updated {HISTORY_PATH}")
    print("============================================================\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
