# OpenMotion Integration Guide — CLIPPER (Clippa)

CLIPPER integrates **OpenMotion** (`nexu-io/openmotion`, Apache-2.0) directly
into Auto-Edit so creators can turn uploaded videos or existing CLIPPER clips
into branded, vertical-ready short-form videos with real rendered motion
graphics.

## Architecture: What Is Integrated Natively

OpenMotion is a local/self-hosted HTML-to-video studio built around
**Hyperframes 0.9.7** (Node/Chromium/GSAP) and the portable **Motion Package
v0.2** document model (`MOTION.md`, `DESIGN.md`, `motion-package.json`). It is
not a hosted REST API.

To preserve CLIPPER's existing architecture and avoid running a second
Node/Postgres/BullMQ/Chromium server stack alongside FastAPI (upstream docs also
report Windows Chromium socket-buffer exhaustion under parallel capture),
CLIPPER implements a **native OpenMotion Motion-Graphics Engine** inside
[`clipper/openmotion.py`](../clipper/openmotion.py):

- **4 Built-in Editing Styles**
  1. `podcast_captions` — **Podcast captions** (bold kinetic captions, reactive
     accent-tinted audio waveform, top brand/speaker pill, clean studio grade,
     dissolve transitions)
  2. `social_highlights` — **Social media highlights** (vertical `9:16` hook
     banner, dynamic punch-in zoom, pop captions, animated progress bar, vibrant
     grade, wipe transitions)
  3. `business_promo` — **Business and promotional videos** (branded intro slate
     with logo + reveal bar, animated lower-third brand bar, persistent corner
     bug, box-highlight captions, slide transitions, branded CTA outro card)
  4. `cinematic_storytelling` — **Cinematic storytelling** (filmic grade +
     vignette + editorial matte bars, wide-tracked title intro, gentle push-in
     zoom, minimal subtitles, crossfade transitions, ambient cinematic bed)
- **Full Brand Customization**: brand name, uploaded or Brand Kit logo, primary
  and accent colors, headline, subtitle, outro CTA, and intro/outro toggles.
- **Reference Video Style Inspiration**: real `ffprobe` + OpenCV cut-cadence,
  motion energy, brightness, and quantized dominant/accent hex palette analysis
  that recommends matching style and color tokens.
- **Async Background Jobs**: queued through `clipper/queue_worker.py` with live
  progress percentage, current step, ETA, timestamped logs, and cooperative
  cancellation.
- **Preview Before Export**: fast preview render (`mode=preview`, e.g. `540×960`
  for `9:16`) playable in Studio before committing a full-resolution export
  (`mode=export`, e.g. `1080×1920` for TikTok, Instagram Reels, and YouTube
  Shorts).
- **Portable Motion Package v0.2 Handoff**: every job produces a downloadable
  `.zip` (`MOTION.md`, `DESIGN.md`, `motion-package.json` with SHA-256 hashes,
  and a self-contained CSS-keyframe `index.html`) compatible with upstream
  OpenMotion Studio / Hyperframes inspection.

## Hardware Requirements

| Component | Minimum | Recommended (LILCHASER / RIQCO) |
|---|---|---|
| CPU | 4-core x64 / arm64 (`libx264` fallback) | Ryzen 7 9800X3D |
| GPU | None required (CPU fallback built in) | NVIDIA RTX 5070 (`h264_nvenc` + CUDA) |
| RAM | 8 GB | 32 GB DDR5 |
| Disk | ~1 GB working scratch per job | SSD / NVMe (Drive `E:` for local installs) |
| Runtime | Python `.venv` + Pillow, OpenCV, NumPy, FFmpeg 9.1 | Already installed in `E:\AI\ChaserClip\.venv` |

## External AI Providers & API Keys

**No external API keys are required** for core OpenMotion rendering, reference
video analysis, branded intros/outros, lower-thirds, waveforms, captions, or
Motion Package v0.2 export.

Optional server-side-only `.env` variables (never exposed to the frontend):

- `CLIPPER_OLLAMA=1` + optional `OLLAMA_URL` / `OLLAMA_MODEL` — uses a local
  Ollama model (`$0/request`) to refine hook/CTA copy.
- `OPENMOTION_LLM_API_KEY` + optional `OPENMOTION_LLM_BASE_URL` (OpenAI-compatible
  endpoint) + `OPENMOTION_LLM_MODEL` — optional server-side LLM copy refinement.
  Disabled unless explicitly set.

Note: Upstream OpenMotion's optional BYOK media generators (GPT Image, Seedance,
Suno, ElevenLabs) are **not** required or enabled by default. Users only pay
for them if they separately bring their own keys in an upstream OpenMotion
deployment.

## Running Costs

| Layer | Cost |
|---|---|
| Core OpenMotion rendering (local FFmpeg/Pillow/NVENC) | **$0.00 / render** |
| Reference video analysis (local OpenCV/ffprobe) | **$0.00 / video** |
| Optional synthesized ambient audio bed (FFmpeg `aevalsrc`) | **$0.00 / render** |
| Cloudflare R2 storage (private `clipper-media` bucket) | Free up to 10 GB/mo; **$0.015 / GB-mo** beyond free tier ($0 egress) |
| Supabase database | Free tier (500 MB DB) |
| Vercel frontend hosting | Hobby / Pro plan (heavy video work stays on RIQCO/LILCHASER) |

## Licensing Obligations

See [`OPENMOTION_NOTICE.md`](../OPENMOTION_NOTICE.md) for Apache-2.0 attribution
to `nexu-io/openmotion` and `heygen-com/hyperframes`. Keep `OPENMOTION_NOTICE.md`
included when redistributing source or derivative deployments.
