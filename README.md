# CHASERCLIP — Phase 5 experimental modules
Phase 4 CLI remains in engine.py. advanced.py adds lexical query reranking, crop smoothing from externally supplied subject centers, word-highlight ASS captions and optional NVENC rendering. These modules are not wired into the original CLI. No semantic model, speaker detector or dynamic crop renderer is implemented yet. Run python -m unittest -v. FFmpeg with libass is required for rendering; GPU mode requires a working NVIDIA driver and NVENC. No automatic fallback. Test with owned footage.

## Phase 6 local API
Install FFmpeg with libass, Python 3.10+, then `pip install -r requirements.txt`. Optional automatic transcription: `pip install faster-whisper` (downloads model on first use). Start `uvicorn api:app --host 127.0.0.1 --port 8000`; open http://127.0.0.1:8000/docs. Set CHASERCLIP_DATA to a local data directory (F drive on target PC). POST multipart video, optional transcript JSON and query. Poll project status then list/download clips. Run `python test_api.py` for synthetic integration test. Local development only: no authentication, durable worker recovery, quota enforcement, GPU or real transcription validation. Do not expose publicly.

## Phase 7 dashboard
Start the same local API and open http://127.0.0.1:8000/ (not /docs). Dashboard uploads real files, polls the project list, displays generated clips and provides downloads. No demo clips. Optional transcript JSON avoids model download for tests. Local only; no authentication or production hosting. 

## Phase 8 editor
Edit clip opens trim sliders, caption text and aspect ratio controls. Render creates a separate immutable output revision. Original remains unchanged. Local only; no auth, split/reorder or persistent undo history. Preview shows original until rendering; trim sliders seek original only. Run python test_api.py for synthetic integration checks.

## Phase 9 private server setup (Ubuntu/WSL)
Install ffmpeg and python3-venv if missing. Extract on drive F, create `.venv` with `python3 -m venv .venv`, install requirements using `.venv/bin/pip install -r requirements.txt`. Optional transcription: install faster-whisper separately (model download required). Set a strong password interactively using `read -rs CHASERCLIP_PASSWORD; export CHASERCLIP_PASSWORD` and run `./start-private.sh`. Login as chaserclip. Loopback only; use an authorized SSH tunnel for remote access, not public HTTP. Set CHASERCLIP_DATA to a writable private directory if /mnt/f is unavailable. Use filesystem permissions appropriate to your account. Set CHASERCLIP_NVENC=1 only after a real NVENC smoke test. Interrupted jobs are marked failed, not resumed. Single worker only. Basic authentication is suitable only over loopback or encrypted transport; not production multi-user authentication. No automatic startup or firewall changes included.

## Phase 10 hardening
Persisted job input permits restart reprocessing (not checkpoint resume). Transcript validation rejects nonfinite timestamps, reversed ordering, oversized text and empty transcripts. Query relevance is applied before overlap suppression. Rendering has a five-minute timeout. Local regression: 3 advanced unit tests and 11 synthetic API checks passed. Do not expose publicly: authentication is single-user, upload limits apply after multipart parsing, and queue/storage quotas and real footage/GPU tests remain outstanding.

## Phase 11 optional intelligence
Set CHASERCLIP_SEMANTIC=1 to enable local Ollama embeddings (requires an installed embedding model, default nomic-embed-text). Set CHASERCLIP_FACE_CROP=1 after installing opencv-python-headless to enable largest/continuity-weighted face tracking and interpolated crop. This is not active-speaker recognition. Both flags default off. Semantic ranking tests use mock embeddings; real Ollama and face detection/rendering require verification. Existing CPU API regression passes.

## Phase 12
Timeline endpoint accepts ordered source segments, renders each with remapped captions, concatenates exports, and stores revision metadata. Dashboard supports midpoint split, remove, move up, session undo/redo and rendered preview. Revision listing API is available. Unit tests cover reorder and invalid bounds; actual timeline render and browser interaction still need verification. No live preview, persistent undo or multitrack editing.

## Phase 13
Editor supports three caption styles, accent color and text watermark. Brand settings persist in rendered revision specs. branding.py offers lexical B-roll suggestions for tagged assets; no asset upload or insertion yet. Ten unit tests passed; browser and render regression not verified.

## Phase 14
Local publishing planner for TikTok, Instagram, YouTube and Facebook. Plans are stored in SQLite, dates normalized to UTC, and due plans displayed as ready_manual. Caption suggestions extract transcript text and keywords. No external accounts, OAuth, automatic publishing or notifications are implemented. Use the existing private server; never expose this prototype publicly. Run `python -m unittest test_publishing`.

## Phase 15 — Account foundation
`accounts.py` provides a local registry, salted scrypt password verification, proposed plan allowances and atomic credit debits, and a password-free administrative listing. This is a standalone foundation, not wired to HTTP or project ownership. Existing private single-user mode is unchanged. No Stripe, checkout, session management, subscription renewals, or real billing. Proposed allowances are not approved prices. Run `python -m unittest test_accounts`.
