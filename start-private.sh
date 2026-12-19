#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export CLIPPER_DATA="${CLIPPER_DATA:-/mnt/f/CLIPPER/data}"
command -v ffmpeg >/dev/null
command -v ffprobe >/dev/null
mkdir -p "$CLIPPER_DATA"
exec .venv/bin/python -m uvicorn serve:app --host 127.0.0.1 --port 8000 --workers 1
