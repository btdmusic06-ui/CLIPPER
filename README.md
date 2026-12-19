# CLIPPER

Local AI video repurposing studio. This repository upgrades Meshack Osei’s CLIPPER platform with a packaged Python engine, a Windows Electron Studio, and a Next.js marketing site.

Public deployment is intentionally disabled. Do not publish installers or host the apps without explicit approval.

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
pip install -e ".[dev]"
# optional:
# pip install -e ".[analysis]"
# pip install -e ".[clipsai]"
# export HF_TOKEN=...   # required before pyannote.audio can load models
uvicorn clipper.api:app --host 127.0.0.1 --port 8000
```

Open `http://127.0.0.1:8000/studio` for the original HTML studio, or run the React desktop renderer.

`GET /api/capabilities` reports the real install state of FFmpeg, Faster-Whisper, pyannote, InsightFace, ONNX Runtime, ClipsAI, OpenCV, and yt-dlp.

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
- `pip install -e ".[analysis]"` installs Faster-Whisper, PyAV, pyannote.audio, InsightFace, and ONNX Runtime.
- Set `HF_TOKEN` before expecting pyannote speaker diarization to become active.
- Cookie sessions use `SameSite=Strict`. The Vite renderer and Electron `app://clipper` protocol proxy API calls so the session cookie stays first-party.
