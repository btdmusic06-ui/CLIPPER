#!/usr/bin/env bash
# Start CLIPPER locally (FastAPI :8000 + Next.js :3000). Ctrl+C stops both.
# Usage: ./start-clipper.sh [--no-browser]
set -euo pipefail
cd "$(dirname "$0")"
ROOT="$(pwd)"

OPEN_BROWSER=1
for arg in "$@"; do
  case "$arg" in
    --no-browser) OPEN_BROWSER=0 ;;
    -h|--help) echo "Usage: ./start-clipper.sh [--no-browser]"; exit 0 ;;
  esac
done

if [ ! -x .venv/bin/python ] || [ ! -d web/.next ]; then
  echo "==> First run detected - running setup.sh"
  ./setup.sh
fi

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi
export CLIPPER_API_URL="http://127.0.0.1:8000"

BACKEND_PID=""
WEB_PID=""
cleanup() {
  trap - INT TERM EXIT
  echo
  echo "==> Stopping CLIPPER"
  for pid in "$WEB_PID" "$BACKEND_PID"; do
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null || true
    fi
  done
  wait 2>/dev/null || true
}
trap cleanup INT TERM EXIT

wait_http() { # $1 url, $2 timeout seconds
  local i=0
  while [ "$i" -lt "$2" ]; do
    if .venv/bin/python - "$1" <<'PY' 2>/dev/null
import sys, urllib.request
sys.exit(0 if urllib.request.urlopen(sys.argv[1], timeout=3).status == 200 else 1)
PY
    then return 0; fi
    sleep 1; i=$((i + 1))
  done
  return 1
}

echo "==> Starting CLIPPER backend on http://127.0.0.1:8000"
.venv/bin/python -m clipper.serve &
BACKEND_PID=$!

echo "==> Starting CLIPPER web on http://127.0.0.1:3000"
(cd "$ROOT/web" && exec node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3000) &
WEB_PID=$!

wait_http http://127.0.0.1:8000/api/capabilities 120 || { echo "Backend did not respond on :8000. Run: .venv/bin/python -m clipper.doctor"; exit 1; }
wait_http http://127.0.0.1:3000/studio 120 || { echo "Web app did not respond on :3000. Try ./setup.sh"; exit 1; }

URL="http://127.0.0.1:3000/studio"
printf '\n\033[32mCLIPPER is running: %s   (Ctrl+C to stop)\033[0m\n' "$URL"
if [ "$OPEN_BROWSER" = 1 ]; then
  if [ "$(uname -s)" = "Darwin" ]; then
    open "$URL" >/dev/null 2>&1 || true
  elif [ -n "$(printenv DISPLAY WAYLAND_DISPLAY 2>/dev/null)" ] && command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$URL" >/dev/null 2>&1 || true
  fi
fi

# Exit (and clean up) as soon as either process stops.
while kill -0 "$BACKEND_PID" 2>/dev/null && kill -0 "$WEB_PID" 2>/dev/null; do sleep 1; done
echo "A CLIPPER process exited; shutting down."
