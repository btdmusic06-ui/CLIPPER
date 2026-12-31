# AI Connections / Bring Your Own API Key (Desktop vs Hosted)

## Capability Matrix

| Capability | Windows Desktop (`app://clipper`) | Hosted / Browser Studio (`web/`) |
| --- | --- | --- |
| Free local Three.js 3D films (Stickman & Freestyle) | **Supported · Default & Unlimited** | Supported where local browser engine is enabled (no key required) |
| AI Director BYOK (Claude, OpenAI, Gemini, Grok, Groq — text planning only) | **Supported** (Windows current-user DPAPI per-account vault, masked keys, save/rotate/remove, per-request confirmation) | **Explicitly Blocked** (HTTP 501/403, zero key inputs, zero localStorage/sessionStorage persistence, never queued to owner PC) |
| Premium Video BYOK (Higgsfield API — documented models, cost estimate/cap, poll/cancel/error, Editor import) | **Supported** (isolated DPAPI video-key vault, strict `api.higgsfield.ai` host, per-generation consent + USD cost cap, media upload consent for I2V, real Editor project handoff) | **Explicitly Blocked** (HTTP 501/403, zero key inputs, never queued to owner PC) |

## Why Hosted Studio BYOK Is Explicitly Blocked

The hosted web deployment (`web/`) currently authenticates and proxies `/api/*` through `/gpu/[...path]` to the owner PC worker queue when `CLIPPER_API_URL` is unset, and does not provide an independently verified multi-tenant account auth & encrypted server-side key vault outside the owner PC. Rather than exposing pretend UI, storing secrets in browser `localStorage`/`sessionStorage`, or forwarding customer keys to the owner PC:

* `web/app/api/hosted/cloud-ai/[[...path]]/route.ts` returns HTTP `501` (`Cache-Control: private, no-store`).
* `web/app/api/native/cloud-ai/[[...path]]/route.ts` returns HTTP `403` (`Cache-Control: private, no-store`).
* `web/app/gpu/[...path]/route.ts` explicitly rejects `/api/native/cloud-ai*` and `/api/hosted/cloud-ai*` both on ingress (`403`) and in the worker queue poll filter so customer keys can never reach the owner PC.
* Studio UI (`AiSettings.tsx`, `CloudProvidersPanel.tsx`, `PremiumVideoPanel.tsx`) renders a read-only blocked notice with zero key input fields when running outside the Electron desktop bridge.

## Desktop AI Connections (Windows DPAPI Per-Account Vault)

### 1. Free Local Defaults
Local Three.js 3D film creation (`Film3DView`), local Ollama / rule-based clip scoring, local Faster-Whisper captions, local LTX-Video GPU generation, and local editing/rendering remain **free, unlimited, and default**. CLIPEX never uses an owner API key or automatically starts paid cloud usage.

### 2. AI Director (Text Planning Only)
* **Primary providers:** Claude (`api.anthropic.com`, `POST /v1/messages`, `x-api-key`, `anthropic-version: 2026-10-21`), OpenAI (`api.openai.com`, `POST /v1/responses`, `Authorization: Bearer`, `store: false`), Gemini (`generativelanguage.googleapis.com`, `POST /v1beta/models/{model}:generateContent`, `x-goog-api-key`), plus existing xAI Grok and Groq text endpoints.
* **Subscription / OAuth tokens rejected:** ChatGPT, Codex, Claude Pro/Max subscription/OAuth/session tokens (`sk-ant-oat*`, `sk-ant-ort*`, `sk-ant-sid*`, `sess-*`, `chatgpt-*`, `codex-oauth*`, `ya29.*`, JWTs, `Bearer`, URLs) are strictly refused on both client and server.
* **Vault & masking:** Keys are encrypted with Windows current-user DPAPI (`CryptProtectData`) plus per-account and per-provider entropy. Status responses return a fixed mask (`••••••••••••`) with zero raw key characters or suffixes. Rotating a key mints a fresh revision and invalidates stale queued requests.
* **Usage:** Opt-in inside Faceless Studio and 3D Films script planning, with explicit per-request confirmation. Sends typed text only — never video, photos, or audio.

### 3. Premium Video (Higgsfield API — BYOK)
* **Official API reference:** [docs.higgsfield.ai](https://docs.higgsfield.ai) (`https://api.higgsfield.ai`), server-side developer key auth `Authorization: Key <KEY_ID>:<KEY_SECRET>` billed to the customer's own prepaid Higgsfield API USD balance (separate from consumer web subscriptions).
* **Documented model allowlist & published regular cost estimates:**
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:924c6e6974f03f4322a901b41be7da708553a971db20b2e61d8cf3d9a0f0cd68 -->

  * `alibaba/happy-wan/text-to-video` — 480p/720p/1080p, 3–15s ($0.05/s at 480p, $0.10/s at 720p, $0.20/s at 1080p)
  * `alibaba/wan-3.0-prime/text-to-video` — 480p/720p/1080p, 3–15s ($0.051/s at 480p, $0.105/s at 720p, $0.210/s at 1080p)
  * `kling-video/v4.0/text-to-video` — 720p/1080p, 3/5/10s (~$0.1257/s at 720p, ~$0.1879/s at 1080p)
  * `bytedance/seedance-2.5/text-to-video` — 720p/1080p, 4/5/8/10s ($0.2647/s at 720p, $0.6518/s at 1080p)

<!-- /coderabbit-ai-generated:v1 -->
  * `kling-video/v4.0/image-to-video` — 720p/1080p, 3/5/10s (~$0.1257/s at 720p, ~$0.1879/s at 1080p, requires explicit local media upload consent)
* **Security & Billing Safeguards:**
  * Isolated Windows DPAPI entropy domain (`CLIPEX cloud video key v1`) per account.
  * Every generation requires explicit `consent: true`, a per-generation `max_estimated_cost_usd` cap covering the estimated cost, and (for Image-to-Video) explicit `media_upload_consent: true` before uploading a validated PNG/JPEG/WebP image via `POST /files/generate-upload-url`.
  * Strict SSRF protection: status polling (`GET /requests/{request_id}/status`) and cancellation (`POST /requests/{request_id}/cancel`) always target fixed `https://api.higgsfield.ai` using a validated `request_id` (remote `status_url`/`cancel_url` hosts are ignored). Presigned upload and finished video download URLs require HTTPS port 443, an allowlisted CDN host suffix, public DNS IP verification (blocking loopback/private/link-local/metadata IPs), no redirects, bounded transfer size, and zero `Authorization` header forwarding.
  * Completed videos download into the per-account job folder and import directly into the real CLIPEX Editor via `POST /api/native/cloud-ai/video/jobs/{job_id}/open-in-editor` (`source.mp4`, `clip-1.mp4`, `manifest.json`, `meta.json`, `jobs` table row — zero secrets stored).

## Verification

All verification runs offline using synthetic keys, real Windows DPAPI against isolated temp SQLite stores, and mock HTTP transports (zero live paid calls):
* `python -B -m unittest -v tests/test_cloud_video.py`
* `desktop`: TypeScript typecheck (`tsc --noEmit`) + Vitest (`vitest run`, including `nativeAi.test.ts`, `cloudAi.test.ts`, `AiConnections.test.ts`)
* `web`: `node --experimental-strip-types scripts/test-hosted-cloud-ai.mjs`
