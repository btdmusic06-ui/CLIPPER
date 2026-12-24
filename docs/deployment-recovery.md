# CLIPPA / CLIPPER — Deployment, Architecture & Recovery Guide

## 1. Architecture Overview

```
Users (Desktop / Mobile Browser)
        │  HTTPS
        ▼
Vercel Frontend (Next.js 15, scope: chaserr, clipper-wheat.vercel.app)
  • Public marketing, Studio UI, Account & Billing, Admin Panel (/admin)
  • Legal & GDPR (/privacy, /terms, Cookie Consent)
  • OAuth + GPU Bridge (/gpu/[...path])
        │  Authenticated Gateway / Outbound GPU Worker
        ▼
RIQCO / LILCHASER Processing Server (Windows 11, Ryzen 7 9800X3D, RTX 5070 12 GB)
  • FastAPI backend (clipper/api.py on 127.0.0.1:8000)
  • Persistent Queue (Redis optional + SQLite WAL fallback, GPU semaphore = 1)
  • AI Pipelines: FFmpeg 9.1 + NVENC, Faster-Whisper CUDA, InsightFace/OpenCV,
    Pyannote/diarization, eSpeak-NG dubbing, LTX-Video 2B, Auto-Edit
  • Local Storage Fallback (CLIPPER_DATA/_storage) OR Private Cloudflare R2
  • Local SQLite DB (F:\CLIPPER\data\jobs.db) OR Supabase PostgreSQL (RLS)
  • Stripe Billing (Subscriptions, Credit Packs, Customer Portal, Webhooks)
```

## 2. Drive & Environment Policy

- Keep all new local software, Python wheels, and caches on drive **`E:`** (`E:\AI\ChaserClip\.venv`).
- Existing data remains preserved on `F:\CLIPPER\data` and `G:\AI\ChaserClip-VideoGen`.
- Never expose private AI services, Redis, SQLite/PostgreSQL, or admin endpoints directly to the public internet.
- Keep `SUPABASE_SERVICE_ROLE_KEY`, `R2_SECRET_ACCESS_KEY`, `STRIPE_SECRET_KEY`, and `CLIPPER_GATEWAY_SECRET` exclusively on the backend.

## 3. Environment Variables Reference

Copy `.env.example` to `.env` on the server (never commit `.env`):

| Variable | Required | Purpose |
|---|---|---|
| `CLIPPER_DATA` | Optional | Data directory (`F:\CLIPPER\data` on LILCHASER) |
| `CLIPPER_PUBLIC_URL` | Yes (prod) | Public frontend URL for Stripe return links |
| `CLIPPER_COOKIE_SECURE` | Prod HTTPS | Set `1` behind HTTPS |
| `CLIPPER_TRUSTED_PROXIES` | Behind a proxy | IPs/CIDRs whose `X-Forwarded-For` is believed (default loopback) |
| `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` | Optional | Activate remote Supabase PostgreSQL + Auth |
| `R2_ACCOUNT_ID` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` / `R2_BUCKET` | Optional | Activate private Cloudflare R2 storage |
| `REDIS_URL` | Optional | Activate Redis priority queue (`sqlite-wal` fallback when unset) |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` / `STRIPE_PRICE_*` | Optional | Activate Stripe Checkout, Portal, Webhooks |
| `CLIPPER_GATEWAY_SECRET` / `CLIPPER_REQUIRE_GATEWAY_HMAC` | Recommended | HMAC-SHA256 service-to-service signing |
| `CLIPPER_RETENTION_DAYS` | Optional | Default user data retention period (90 days) |
| `CLIPPER_MAX_UPLOAD_MB` | Optional | Single upload limit (4096 MB) |

## 4. Database Migrations (Supabase)

Migration file: `supabase/migrations/20261220_0001_clippa_core.sql`

Includes 13 core tables + 4 config/support tables with full Row Level Security (RLS):
`profiles`, `projects`, `videos`, `clips`, `processing_jobs`, `transcripts`, `editing_templates`,
`subscriptions`, `credit_transactions`, `usage_records`, `exports`, `notifications`,
`admin_audit_logs`, `plan_configs`, `credit_packs`, `feature_flags`, `support_tickets`.

Apply once Supabase project is active:
```powershell
supabase db push --project-ref <CLIPPA_PROJECT_REF>
```

## 5. Admin and Owner Role Management

Grant or remove administrator and platform-owner roles strictly on the server. The owner
role gets every premium feature and unlimited usage without a paid plan; the normal
customer plan restrictions and Stripe billing are unchanged.
```powershell
# Platform owner: register the account in CLIPEX first, then run this on the engine host
E:\AI\ChaserClip\.venv\Scripts\python.exe -m clipper.admin_cli owner owner@example.com
# Administrator
E:\AI\ChaserClip\.venv\Scripts\python.exe -m clipper.admin_cli promote admin@example.com
# Back to a normal customer
E:\AI\ChaserClip\.venv\Scripts\python.exe -m clipper.admin_cli demote owner@example.com
E:\AI\ChaserClip\.venv\Scripts\python.exe -m clipper.admin_cli list
```
Roles are stored in SQLite and are never accepted from registration, profile updates, the
HTTP admin API, or environment email lists. Every grant or removal is recorded in
`admin_audit_logs` (`cli.role.owner`, `cli.role.admin`, `cli.role.user`). Add `--data <folder>`
when the engine uses a non-default data folder.

## 6. Windows Auto-Startup & Crash Recovery

- Use the existing `CLIPPER GPU Backend.lnk` shortcut or Windows Task Scheduler ("At startup" / "At log on" with restart-on-failure every 1 minute) pointing to `E:\AI\ChaserClip\start-clipper.ps1 -NoBrowser -BackendOnly`.
- On startup, `recover_interrupted()`:
  1. Removes expired temporary storage objects and abandoned multipart uploads.
  2. Re-queues any interrupted `running` or `queued` jobs from SQLite WAL / Redis in subscription priority order (`business > pro > starter > free`).
  3. Logs `"Recovered after server restart"` into each job's audit log and resumes processing automatically.
  4. Restarts the social publishing scheduler worker.

## 7. Backup & Restore

- **SQLite WAL backup:** `sqlite3 F:\CLIPPER\data\jobs.db ".backup F:\CLIPPER\backups\jobs-$(date +%F).db"`
- **Supabase:** automated daily backups + point-in-time recovery (Pro plan).
- **Cloudflare R2:** enable object versioning / lifecycle rules for temp prefixes.

## 8. Firewall & Gateway Hardening

- Keep Windows Firewall blocking inbound port `8000` (bind Uvicorn to `127.0.0.1:8000`).
- Expose processing ONLY through the outbound Vercel GPU Worker (`clipper/gpu_bridge.py`) or an authenticated Cloudflare Tunnel (`cloudflared`) with `CLIPPER_REQUIRE_GATEWAY_HMAC=1`.
- Never forward ports for Redis (`6379`), Ollama (`11434`), or database ports to the public internet.

## 9. Estimated Monthly Operating Costs

| Tier | Frontend (Vercel) | Database (Supabase) | Storage (Cloudflare R2) | Compute (RIQCO/LILCHASER) | Est. Total |
|---|---|---|---|---|---|
| **Bootstrap / MVP** | $0 (Hobby) | $0 (Free, 2-proj cap) or $25 (Pro if adding 3rd project) | $0 (first 10 GB free, $0 egress) | Electricity only (~$10–25/mo) | **$10–50/mo** |
| **Growth (~100 active users)** | $20 (Pro) | $25 (Pro) | ~$7.50 (500 GB stored, $0 egress) | Existing server + optional domain (~$1/mo) | **~$53–75/mo** |
| **Scale (~1,000 active users)** | $20 (Pro) | $25–75 | ~$45–75 (3–5 TB) | Dedicated GPU node / second RTX host | **~$200–450/mo** |

*Plus Stripe processing fees (~2.9% + $0.30 per card transaction).*

## 10. Pending External Activations

1. **Supabase `Clippa` project**: Org `qmsgdphndybpvrsimkmr` currently has 2 active Free projects (`QUOTELANE`, `ÉLITE ZGZ`). Choose to pause one, upgrade the org, or provide another org, then set `SUPABASE_URL` & `SUPABASE_SERVICE_ROLE_KEY`.
2. **Cloudflare R2**: Create private bucket and provide `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` (optional: `cloudflared` tunnel auth for direct large uploads).
3. **Stripe**: Add Clippa test-mode `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and configure Price IDs via `/admin` (or `.env`).
4. **GitHub `Chasserr` auth**: Authenticate `gh` as `Chasserr` and confirm target repository slug before pushing official `Chasserr` commits.
