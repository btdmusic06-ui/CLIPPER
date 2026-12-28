# CLIPPER

Local AI video repurposing studio. CLIPPER ships a packaged Python engine, a Windows Electron Studio, and a Next.js web app.

The engine runs locally by default. A hosted web/GPU bridge may be deployed separately (see `docs/hosted-gpu.md`); never expose the local engine port directly — go through the authenticated GPU worker or a tunnel with gateway HMAC enabled.

## Run CLIPPER on Your PC

You need **Python 3.11+**, **Node.js 20+**, and **FFmpeg**. `espeak-ng` is optional (enables offline AI dubbing); an NVIDIA GPU is optional (faster NVENC encoding). The setup scripts check all of this for you. When CLIPPER is running, open **http://127.0.0.1:3000/studio**.

### 1. Windows

- **Easiest:** double-click `start-clipper.bat` in the CLIPPER folder.
- **Or in PowerShell:** `.\start-clipper.ps1` (add `-NoBrowser` to skip opening the browser).

The first run calls `setup.ps1`, which offers to install anything missing with `winget` (Python, Node.js LTS, FFmpeg, eSpeak NG), creates `.venv`, installs dependencies, and builds the web app. Run `.\setup.ps1 -AutoInstall` to install without prompts, or `-NoInstall` to only report. Press **Ctrl+C** to stop CLIPPER.

### 2. macOS / Linux

```bash
./start-clipper.sh              # first run calls ./setup.sh automatically
./start-clipper.sh --no-browser # headless / server use
```

If something is missing, `setup.sh` prints the exact command (`brew install ...` on macOS, `sudo apt install ...` on Debian/Ubuntu). Press **Ctrl+C** to stop both servers.

### 3. Docker

```bash
docker compose up --build
```

This starts the engine on `:8000` (FFmpeg, eSpeak NG and libass included; projects and the SQLite database persist in the `clipper_data` volume) and the web app on `:3000`. Open http://localhost:3000/studio.

### 4. Diagnostics

```bash
python -m clipper.doctor          # PASS / WARN / FAIL table with install hints
python -m clipper.doctor --json   # machine-readable
```

Use the project's virtualenv Python (`.venv/bin/python` or `.venv\Scripts\python.exe`). It exits `0` when Python, FFmpeg and Node.js are ready, `1` otherwise.

### 5. Optional: Stripe billing

Billing is off by default. To enable it, fill the `STRIPE_*` values in `.env` (created from `.env.example` during setup) and restart CLIPPER. Every variable is documented in `.env.example`. Never commit `.env`.

## Layout

- `clipper/` — FastAPI engine, analysis adapters, and the original vanilla Studio assets
- `apps/api/` — ASGI entry point (`clipper.api:app`)
- `desktop/` — Electron + Vite + React 19 + TypeScript + Tailwind CSS v4 Studio
- `web/` — Next.js App Router marketing site
- `tests/` — pytest suite for API, accounts, engine, timeline, branding, publishing, and analysis fallbacks

## Backend

```bash
python3 -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -e ".[dev]"   # includes Faster-Whisper speech-to-text
# optional speaker diarization and face tracking:
# pip install -e ".[analysis]"
# export HF_TOKEN=...   # required before pyannote.audio can load models
uvicorn clipper.api:app --host 127.0.0.1 --port 8000
```

Open `http://127.0.0.1:8000/studio` for the original HTML studio, or run the React desktop renderer.

`GET /api/capabilities` reports the real install state of FFmpeg, Faster-Whisper, pyannote, InsightFace, ONNX Runtime, OpenCV, and yt-dlp.

## Desktop Studio

```bash
cd desktop
npm install
npm run typecheck
npm test
npm run build
npm run dev          # Electron
npm run dev:web      # Vite renderer on http://127.0.0.1:5273 with API proxy
npm run package      # Windows x64 NSIS + portable, --publish never
```

## Marketing site

```bash
cd web
npm install
npm run build
npm run dev
```

The `/download` page documents the local Windows build. It does not host a public installer.

`/studio` serves the same React Studio used by the desktop app. Next.js rewrites `/auth`, `/projects`, `/api`, `/health`, and `/publishing` to `CLIPPER_API_URL` (default `http://127.0.0.1:8000`) so browser sessions stay first-party.

## Tests

```bash
pytest -q
```

## Windows notes

- FFmpeg with libass must be on PATH.
- Faster-Whisper (speech-to-text) is part of the base install. `pip install -e ".[analysis]"` adds pyannote.audio, InsightFace, ONNX Runtime and CUDA cuBLAS.
- Set `HF_TOKEN` before expecting pyannote speaker diarization to become active.
- Cookie sessions use `SameSite=Lax` (and `Secure` when `CLIPPER_COOKIE_SECURE=1` or `CLIPPER_PUBLIC_URL` is https). The Vite renderer and Electron `app://clipper` protocol proxy API calls so the session cookie stays first-party.
