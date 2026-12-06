#!/usr/bin/env python3
"""
Google Drive Uploader for Mech-Shorts Pipeline.

Creates a dedicated subfolder named after the episode's YouTube title directly
inside the configured Google Drive root folder (`GOOGLE_DRIVE_ROOT_FOLDER_ID` in `.env`
or `--parent-id`), and uploads or updates in-place:
  - <YouTube Title>.mp4
  - thumbnail.png
  - aciklama.txt (copy-paste ready description + tags)
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")
DEFAULT_DRIVE_ROOT_ID = os.getenv("GOOGLE_DRIVE_ROOT_FOLDER_ID", "").strip()


def _gdrive_exe() -> str:
    """Resolves the gdrive CLI (on Windows it is a gdrive.cmd shim that CreateProcess cannot find by bare name)."""
    return shutil.which("gdrive") or "gdrive"


def _run_json(cmd: list[str]) -> list[dict]:
    res = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", check=True)
    text = res.stdout.strip()
    return json.loads(text) if text else []


def ensure_drive_subfolder(parent_id: str, subfolder_name: str) -> str:
    if not parent_id:
        raise RuntimeError(
            "Google Drive root folder ID not configured. Set GOOGLE_DRIVE_ROOT_FOLDER_ID in .env or pass --parent-id <FOLDER_ID>."
        )
    items = _run_json([_gdrive_exe(), "readonly", "ls", parent_id, "--json"])
    for item in items:
        if item.get("name") == subfolder_name and item.get("mimeType") == "application/vnd.google-apps.folder":
            return str(item["id"])

    subprocess.run(
        [_gdrive_exe(), "mutate", "mkdir", subfolder_name, "--parent", parent_id],
        check=True,
    )
    items_after = _run_json([_gdrive_exe(), "readonly", "ls", parent_id, "--json"])
    for item in items_after:
        if item.get("name") == subfolder_name and item.get("mimeType") == "application/vnd.google-apps.folder":
            return str(item["id"])
    raise RuntimeError(f"Failed to locate or create Drive folder '{subfolder_name}' under '{parent_id}'")


def upload_or_update_file(local_path: Path, folder_id: str, target_name: str | None = None) -> dict[str, str]:
    if not local_path.exists():
        raise FileNotFoundError(f"Local output file not found: {local_path}")

    remote_name = target_name or local_path.name
    existing = _run_json([_gdrive_exe(), "readonly", "ls", folder_id, "--json"])
    match = next((item for item in existing if item.get("name") == remote_name), None)

    if match:
        file_id = str(match["id"])
        subprocess.run([_gdrive_exe(), "mutate", "update", file_id, str(local_path)], check=True)
        action = "updated"
    else:
        subprocess.run([_gdrive_exe(), "mutate", "upload", str(local_path), "--parent", folder_id], check=True)
        refreshed = _run_json([_gdrive_exe(), "readonly", "ls", folder_id, "--json"])
        created = next((item for item in refreshed if item.get("name") == local_path.name), None)
        if not created:
            raise RuntimeError(f"Uploaded '{local_path.name}' but could not verify in folder '{folder_id}'")
        file_id = str(created["id"])
        if remote_name != local_path.name:
            subprocess.run([_gdrive_exe(), "mutate", "rename", file_id, remote_name], check=True)
        action = "uploaded"

    return {
        "name": remote_name,
        "id": file_id,
        "action": action,
        "url": f"https://drive.google.com/file/d/{file_id}/view",
    }


def upload_episode_package(
    folder_title: str,
    mp4_path: Path,
    thumb_path: Path,
    desc_path: Path,
    drive_root_id: str = DEFAULT_DRIVE_ROOT_ID,
) -> dict[str, object]:
    folder_id = ensure_drive_subfolder(parent_id=drive_root_id, subfolder_name=folder_title)
    mp4_info = upload_or_update_file(mp4_path, folder_id)
    thumb_info = upload_or_update_file(thumb_path, folder_id)
    desc_info = upload_or_update_file(desc_path, folder_id)
    return {
        "folder_id": folder_id,
        "folder_name": folder_title,
        "folder_url": f"https://drive.google.com/drive/folders/{folder_id}",
        "video": mp4_info,
        "thumbnail": thumb_info,
        "description": desc_info,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Upload episode folder (<YouTube Title>.mp4, thumbnail.png, aciklama.txt) to Drive anti/.")
    parser.add_argument("files", nargs="+", help="Local files to upload")
    parser.add_argument("--folder-name", required=True, help="Episode folder name inside Drive anti/ (usually the YouTube title)")
    parser.add_argument("--parent-id", default=DEFAULT_DRIVE_ROOT_ID, help="Root Drive folder ID (defaults to GOOGLE_DRIVE_ROOT_FOLDER_ID from .env)")
    args = parser.parse_args()

    if not args.parent_id:
        raise SystemExit("ERROR: Set GOOGLE_DRIVE_ROOT_FOLDER_ID in .env or pass --parent-id <FOLDER_ID>.")

    folder_id = ensure_drive_subfolder(parent_id=args.parent_id, subfolder_name=args.folder_name)
    print(f"[upload_drive] Target folder ({args.folder_name}): https://drive.google.com/drive/folders/{folder_id}")
    for raw_path in args.files:
        info = upload_or_update_file(Path(raw_path), folder_id)
        print(f"[upload_drive] {info['action'].upper()}: {info['name']} -> {info['url']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
