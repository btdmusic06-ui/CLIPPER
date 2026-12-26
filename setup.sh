#!/usr/bin/env bash
# One-time CLIPPER setup for macOS and Linux.
set -euo pipefail
cd "$(dirname "$0")"

step() { printf '\033[36m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[33m[WARN] %s\033[0m\n' "$*"; }
die()  { printf '\033[31m[FAIL] %s\033[0m\n' "$*"; exit 1; }

if [ "$(uname -s)" = "Darwin" ]; then OS=macos; else OS=linux; fi
hint() { # $1 = brew formula, $2 = apt package
  if [ "$OS" = macos ]; then echo "brew install $1"; else echo "sudo apt install $2"; fi
}

step "Checking prerequisites"
PY=""
if [ "$OS" = macos ]; then
  [ "$(uname -m)" = "arm64" ] || die "This Intel Mac does not have a supported secure local engine yet. Open CLIPEX online instead."
  command -v python3.12 >/dev/null 2>&1 || die "Native macOS local setup needs Python 3.12. Install: brew install python@3.12"
  python3.12 -c 'import sys,platform; sys.exit(0 if sys.version_info[:2] == (3,12) and platform.machine() == "arm64" and int(platform.mac_ver()[0].split(".")[0]) >= 14 else 1)' || die "Native local editing requires Apple Silicon and macOS 14 or newer."
  PY=python3.12
else
  for c in python3.13 python3.12 python3.11 python3; do
    if command -v "$c" >/dev/null 2>&1 && "$c" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)' 2>/dev/null; then
      PY="$c"; break
    fi
  done
  [ -n "$PY" ] || die "Python 3.11+ is required. Install: $(hint python@3.12 'python3.12 python3.12-venv')"
fi

if ! command -v node >/dev/null 2>&1; then
  die "Node.js 20+ is required. Install: $(hint node@20 'nodejs npm') (or https://nodejs.org)"
fi
NODE_MAJOR="$(node --version | sed 's/^v//' | cut -d. -f1)"
[ "$NODE_MAJOR" -ge 20 ] || die "Node.js 20+ is required (found $(node --version)). Install: $(hint node@20 nodejs)"
command -v npm >/dev/null 2>&1 || die "npm is required. Install: $(hint node@20 npm)"
command -v ffmpeg >/dev/null 2>&1 && command -v ffprobe >/dev/null 2>&1 || die "FFmpeg and ffprobe are required. Install: $(hint ffmpeg ffmpeg)"
command -v espeak-ng >/dev/null 2>&1 || command -v espeak >/dev/null 2>&1 || command -v piper >/dev/null 2>&1 || { [ "$OS" = macos ] && command -v say >/dev/null 2>&1; } \
  || warn "No offline TTS found (AI dubbing disabled). Install: $(hint espeak-ng espeak-ng)"

if [ ! -x .venv/bin/python ]; then
  step "Creating .venv with $PY"
  "$PY" -m venv .venv
fi

step "Installing Python dependencies"
.venv/bin/python -m pip install --upgrade pip
if [ "$OS" = macos ]; then
  .venv/bin/python -c 'import sys,platform; sys.exit(0 if sys.version_info[:2] == (3,12) and platform.machine() == "arm64" else 1)' || die "Existing .venv is not native Apple Silicon Python 3.12; preserve it and create a fresh local engine environment."
  .venv/bin/python -m pip install --only-binary :all: --require-hashes -r desktop/engine/requirements-macos.txt
  .venv/bin/python -m clipper.macos_preflight || die "Native engine readiness failed. Open CLIPEX online or repair the listed prerequisites."
else
  .venv/bin/python -m pip install -e '.[dev]'
fi

if [ ! -f .env ] && [ -f .env.example ]; then
  step "Creating .env from .env.example"
  cp .env.example .env
fi

step "Installing and building the web app (this can take a few minutes)"
export CLIPPER_API_URL="http://127.0.0.1:8000"
(cd web && npm install && npm run build)

step "Running CLIPPER doctor"
if .venv/bin/python -m clipper.doctor; then
  printf '\n\033[32mSetup complete. Start CLIPPER with: ./start-clipper.sh\033[0m\n'
else
  warn "Doctor reported FAIL rows above. Fix them, then re-run ./setup.sh"
  exit 1
fi
