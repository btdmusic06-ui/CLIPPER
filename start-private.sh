#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
: "${CHASERCLIP_PASSWORD:?Set a private password first}"
export CHASERCLIP_DATA="${CHASERCLIP_DATA:-/mnt/f/CHASERCLIP/data}"
command -v ffmpeg >/dev/null
command -v ffprobe >/dev/null
mkdir -p "$CHASERCLIP_DATA"
exec .venv/bin/python -m uvicorn serve:app --host 127.0.0.1 --port 8000 --workers 1
