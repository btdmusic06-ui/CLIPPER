# CLIPPER — Task D: Auth & Stripe Billing Architecture & Implementation Spec

> **Status:** Build-ready specification for `@BACKEND` and `@FRONTEND`  
> **Repo:** `/workspace/clipper-v6-work/`  
> **Stack:** Next.js 15 App Router (`web/`, deployed on Vercel `clipper-wheat.vercel.app`) + FastAPI & SQLite (`clipper/`, local LILCHASER backend)  
> **Standing Rules:** Zero fake checkout, zero simulated payments, zero fake testimonials/logos/stats. Real Stripe Checkout Sessions, real Stripe Customer Portal, real `stripe-signature` webhook verification, real scrypt password hashing, and honest unconfigured-billing fallback in local dev.

---

## 1. Recommended Auth Architecture

### 1.1 Architectural Decision: Extend Self-Hosted FastAPI + SQLite Auth (Not Supabase Auth)

**Decision:** Keep and harden CLIPPER's existing self-hosted FastAPI + SQLite authentication (`clipper/accounts.py` + new `clipper/auth.py`) rather than introducing Supabase Auth.

**Why this is the cleanest zero-friction choice for this repo:**
1. **Zero external dependency & offline/local-first parity:** `clipper/` runs locally on LILCHASER against a single SQLite file (`ROOT / 'jobs.db'`). Neither `pyproject.toml` nor `web/package.json` uses Supabase. Adding Supabase Auth would split user identity (Postgres) from projects, API keys, teams, and minute quotas (SQLite), breaking offline local runs and requiring cross-DB user syncing.
2. **Real foundations already exist in the repo:**
   - `clipper/accounts.py` already uses stdlib `hashlib.scrypt` (`n=16384, r=8, p=1`, 16-byte random salt, `hmac.compare_digest`), SHA-256-hashed opaque session tokens in SQLite (`sessions` table, 7-day TTL), and atomic `BEGIN IMMEDIATE` minute deductions.
   - `clipper/api_keys.py` (`clp_*` Bearer keys + sliding-window rate limiter) and `clipper/teams.py` (`teams`, `team_members`, `team_invites`, `audit_logs`) already reference `accounts.id` directly.
   - `tests/test_accounts.py`, `tests/test_auth.py`, and `desktop/src/renderer/src/lib/api.ts` already target `/auth/register`, `/auth/login`, `/auth/logout`, `/auth/me`, and `/auth/session`.
3. **Local + Vercel cookie parity via existing Next.js rewrites:**
   - `web/next.config.ts` already rewrites `/auth/:path*`, `/api/:path*`, `/projects/:path*`, `/publishing/:path*`, and `/health` to `process.env.CLIPPER_API_URL || 'http://127.0.0.1:8000'`.
   - Because browser requests stay **same-origin** (`https://clipper-wheat.vercel.app/auth/*` in prod, `http://localhost:3000/auth/*` locally) and Next.js proxies them to FastAPI, **HttpOnly `clipper_session` cookies work identically in both environments** with zero third-party cookie restrictions.
   - **Required cookie fix:** Change `samesite='strict'` to `samesite='lax'` on `clipper_session` in `clipper/api.py`. `SameSite=Strict` drops the cookie on top-level GET redirects returning from `https://checkout.stripe.com` or `https://billing.stripe.com` to `/account/billing?checkout=success`; `SameSite=Lax` preserves CSRF protection on cross-site POSTs while keeping the user signed in on Stripe return redirects.
   - **CORS alignment:** Update `CORSMiddleware` in `clipper/api.py` to also read `CLIPPER_CORS_ORIGINS` (matching the existing `same_origin` middleware) so Vercel/custom origins and Electron (`app://clipper`) stay aligned.

### 1.2 SQLite Schema Additions (`ROOT / 'jobs.db'`)

All migrations must be additive and idempotent (`CREATE TABLE IF NOT EXISTS` + `PRAGMA table_info(...)` checks before `ALTER TABLE`) so existing local databases upgrade cleanly.

#### Existing `accounts` table (extend in `clipper/accounts.py`)
Existing columns: `id TEXT PRIMARY KEY, email TEXT UNIQUE, password TEXT, plan TEXT, used INTEGER DEFAULT 0`.
Add columns if missing:
- `display_name TEXT DEFAULT ''`
- `stripe_customer_id TEXT` (unique index `idx_accounts_stripe_customer` where not null)
- `created_at TEXT`
- `updated_at TEXT`
- `period_start INTEGER` (Unix epoch seconds of current billing/quota cycle)
- `period_end INTEGER` (Unix epoch seconds when monthly usage resets)

#### Existing `sessions` table (unchanged, in `clipper/accounts.py`)
- `token_hash TEXT PRIMARY KEY, account TEXT NOT NULL, expires INTEGER NOT NULL`
- Add index: `CREATE INDEX IF NOT EXISTS idx_sessions_account ON sessions(account)` (for fast `logout-all`).

#### New `subscriptions` table (in `clipper/billing.py`)
```sql
CREATE TABLE IF NOT EXISTS subscriptions (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL UNIQUE,
    stripe_customer_id TEXT NOT NULL,
    stripe_subscription_id TEXT UNIQUE,
    plan TEXT NOT NULL,                      -- free | starter | pro | business
    billing_interval TEXT NOT NULL DEFAULT 'month', -- month | year
    status TEXT NOT NULL,                    -- active | trialing | past_due | canceled | incomplete | unpaid
    current_period_start INTEGER,
    current_period_end INTEGER,
    cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_subscriptions_customer ON subscriptions(stripe_customer_id);
```

#### New `stripe_events` table (webhook idempotency, in `clipper/billing.py`)
```sql
CREATE TABLE IF NOT EXISTS stripe_events (
    event_id TEXT PRIMARY KEY,
    event_type TEXT NOT NULL,
    received_at TEXT NOT NULL,
    processed_at TEXT,
    status TEXT NOT NULL,                    -- processing | processed | failed
    error TEXT
);
```

#### New `usage_ledger` table (minute charge/refund/reset audit trail, in `clipper/billing.py`)
```sql
CREATE TABLE IF NOT EXISTS usage_ledger (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    project_id TEXT,
    delta_minutes INTEGER NOT NULL,          -- +N charge, -N refund, 0 reset
    reason TEXT NOT NULL,                    -- project.charge | project.refund | period.reset
    period_start INTEGER,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_usage_ledger_account ON usage_ledger(account_id, created_at DESC);
```

#### Existing Links to `teams` & `api_keys`
- `api_keys.owner` -> `accounts.id` (unchanged; API key creation and per-key rate limits now check the owner's plan entitlements).
- `teams.owner_id` & `team_members.account_id` -> `accounts.id` (unchanged; team creation and inviting members beyond seat cap now check the team owner's plan entitlements).

### 1.3 Auth Endpoints & Security Checklist

#### Endpoints
| Method | Path | Auth | Behavior |
|---|---|---|---|
| `POST` | `/auth/register` | Public | Validates email + password (12–128 chars) + optional `display_name`. Creates `free` account. Returns `201` with public account + entitlements. Keeps existing `201` contract for `tests/test_auth.py`. |
| `POST` | `/auth/login` | Public | Rate-limited (10 failed attempts / 15 min per IP+email -> `429` + `Retry-After`). Verifies scrypt hash with `hmac.compare_digest`. Sets `clipper_session` cookie (`HttpOnly`, `SameSite=Lax`, `Secure` when `CLIPPER_COOKIE_SECURE=1`, `Path=/`). Returns `200` with public account + entitlements. |
| `POST` | `/auth/logout` | Session | Revokes current `token_hash` from `sessions`, clears `clipper_session` cookie. |
| `POST` | `/auth/logout-all` | Session | Deletes all rows in `sessions` for `account['id']`, clears cookie. |
| `POST` | `/auth/change-password` | Session | Requires `current_password` + `new_password` (12–128 chars). Verifies current password, re-salts scrypt hash, revokes other sessions, issues fresh session cookie. |
| `GET` | `/auth/me` | Session or Bearer | Returns public account + `entitlements` + `subscription` summary. |
| `GET` | `/auth/session` | Public | Never throws 401; returns `{authenticated: bool, account: ... | null}`. |

#### Security Checklist
- **Password hashing:** Stdlib `hashlib.scrypt(n=16384, r=8, p=1)` with 16-byte `secrets.token_hex(16)` salt and `hmac.compare_digest`. Never log or return password hashes.
- **Session tokens:** 256-bit `secrets.token_urlsafe(32)`; only SHA-256 hash stored in SQLite. Expired sessions pruned on login/lookup.
- **Brute-force protection:** In-memory thread-safe sliding-window `AuthRateLimiter` in `clipper/auth.py` on `/auth/login` (10 attempts / 15 min per IP+email) and `/auth/register` (10 attempts / 15 min per IP).
- **CSRF / Origin protection:** `SameSite=Lax` cookie + existing `same_origin` middleware on non-GET requests. **Must exempt `POST /api/billing/webhook`** from `same_origin` (authenticated solely via Stripe HMAC `stripe-signature`).
- **Open-redirect prevention:** Frontend `/login?next=...` must only allow relative paths starting with `/` and not `//`. Backend `POST /api/billing/checkout` and `POST /api/billing/portal` must build `success_url` / `cancel_url` / `return_url` from `CLIPPER_PUBLIC_URL` (never trusting arbitrary client-supplied redirect URLs).
- **MVP scope note (Password Reset):** Email delivery (Resend/SMTP) is out of scope for Task D; password changes are handled authenticated via `POST /auth/change-password`. A CLI/admin reset helper can be added later when transactional email is wired.

---

## 2. Pricing Tiers & Feature Entitlements

> **Pricing Note:** Dollar prices below are **proposed launch defaults**. Meshack can adjust any price in the Stripe Dashboard before creating live Price IDs; the app reads price availability from configured Stripe Price IDs and never hardcodes live Stripe charges.
> **Legacy Plan Aliases:** `clipper/accounts.py` currently defines `free`, `creator`, `pro`, `agency`. Maintain `PLAN_ALIASES = {'creator': 'starter', 'agency': 'business'}` so existing SQLite rows and tests remain 100% backward-compatible.

| Entitlement / Real CLIPPER Feature | **Free** (`free`) | **Starter** (`starter`) | **Pro** (`pro`) | **Business** (`business`) | Mapped Backend Route(s) |
|---|---|---|---|---|---|
| **Proposed Price (Monthly / Annual)** | $0 | $19/mo · $15/mo billed annually ($180/yr) | $49/mo · $39/mo billed annually ($468/yr) | $149/mo · $119/mo billed annually ($1,428/yr) | `/api/billing/checkout` |
| **Monthly Processing Minutes** | 30 min | 150 min | 500 min | 1,500 min | `POST /projects`, `POST /projects/import-url` |
| **Max Export Resolution** | 720p | 1080p | 4K (2160p) | 4K (2160p) | `POST /projects/{id}/clips/{index}/edits`, `/timeline` |
| **Watermark-Free Exports** | No (CLIPPER badge) | Yes | Yes | Yes | `clipper/branding.py`, `/edits` |
| **Core Clipping, Captions & Reframe** | Included | Included | Included | Included | `/projects`, `/clips`, `/transcript`, `/tracking`, `/captions.*` |
| **Brand Kit & Custom Assets** | 1 basic kit | Full Brand Kit | Full Brand Kit | Shared Brand Kits | `/api/brand-kit`, `/api/brand-kit/assets/{kind}` |
| **AI Speech Enhancement** | — | Included | Included | Included | `POST /projects/{id}/clips/{index}/enhance-speech` |
| **AI Thumbnails** | — | Included | Included | Included | `POST /projects/{id}/clips/{index}/thumbnails` |
| **B-Roll Library & Suggestions** | — | Included | Included | Included | `/api/brand-kit/broll`, `/broll-suggestions` |
| **Social Copy & Publishing Scheduler** | — | Included | Included | Included | `/social-copy`, `/publishing`, `/dispatch-now`, `/bundle` |
| **AI Producer & Reference Style** | — | — | Included | Included | `POST /projects/{id}/produce`, `/reference-style`, `/comments/apply` |
| **ClipAnything & FTS5 Catalog Search** | — | — | Included | Included | `POST /projects/{id}/search`, `GET /api/catalog/search` |
| **AI Dubbing** | — | — | Included | Included | `POST /projects/{id}/clips/{index}/dub`, `/dubs` |
| **FCPXML 1.9 Export & Batch ZIP** | — | — | Included | Included | `/export-xml`, `POST /projects/{id}/export-zip` |
| **Gallery Templates** | Browse only | Browse only | Publish & Apply | Publish & Apply | `POST /api/gallery`, `/apply-template` |
| **REST API Keys, Webhooks & MCP** | — | — | Included (60 req/min) | Included (300 req/min) | `/api/keys`, `/api/webhooks`, `clipper-mcp` |
| **Team Workspaces, RBAC & Audit Logs** | 1 seat | 1 seat | 1 seat | Up to 10 seats | `/api/teams`, `/members`, `/audit-logs` |

---

## 3. Backend Implementation Spec (`@BACKEND`)

### 3.1 Dependencies & Files to Create / Edit

1. **`pyproject.toml` (edit):**
   - Add `"stripe>=11.0"` to `[project].dependencies`.
   - No new crypto/JWT packages needed (`hashlib.scrypt`, `hmac`, `secrets`, `sqlite3` are Python stdlib).

2. **`clipper/accounts.py` (edit — backward-compatible):**
   - Update `PLANS = {'free': 30, 'starter': 150, 'pro': 500, 'business': 1500, 'creator': 150, 'agency': 1500}` and add `normalize_plan(plan: str) -> str` mapping `creator -> starter`, `agency -> business`.
   - In `connect(path)`, run idempotent `ALTER TABLE accounts ADD COLUMN ...` checks for `display_name`, `stripe_customer_id`, `created_at`, `updated_at`, `period_start`, `period_end`, plus `idx_sessions_account` and `idx_accounts_stripe_customer`.
   - Keep `register(path, email, password, display_name='')`, `verify`, `charge`, `refund`, `overview`, `account`, `create_session`, `session_account`, `revoke_session` backward-compatible with existing tests.
   - Add helpers:
     - `update_password(path, account_id, new_password) -> bool`
     - `revoke_all_sessions(path, account_id) -> int`
     - `set_stripe_customer(path, account_id, customer_id) -> None`
     - `find_by_stripe_customer(path, customer_id) -> dict | None`
     - `set_plan(path, account_id, plan, *, period_start=None, period_end=None, reset_usage=False) -> dict | None`

3. **`clipper/auth.py` (new):**
   - `PLAN_ORDER = ('free', 'starter', 'pro', 'business')`
   - `PLAN_ENTITLEMENTS: dict[str, dict[str, Any]]` — single source of truth for `minutes`, `max_resolution`, `watermark_free`, `max_team_seats`, `api_rate_limit`, and `features: frozenset[str]` (`brand_kit`, `enhance_speech`, `thumbnails`, `broll`, `publishing`, `ai_producer`, `catalog_search`, `dubbing`, `export_xml`, `batch_zip`, `gallery_publish`, `api_keys`, `teams`).
   - `AuthRateLimiter` — thread-safe sliding-window limiter (`check(key, limit=10, window=900)`, `reset()`).
   - `entitlements_for_plan(plan: str) -> dict[str, Any]` and `has_feature(account: dict, feature: str) -> bool`.
   - `required_plan_for_feature(feature: str) -> str`.
   - `enforce_feature(account: dict, feature: str) -> None`: raises `HTTPException(403, detail={'code': 'upgrade_required', 'message': ..., 'feature': feature, 'current_plan': ..., 'required_plan': ..., 'upgrade_url': '/pricing'})` when `os.environ.get('CLIPPER_ENFORCE_ENTITLEMENTS', '1') != '0'` and account lacks the feature.
     - *Test compatibility note:* Existing Wave A/B tests (`tests/test_wave_a.py`, `tests/test_wave_b.py`) register a default `free` account and call Wave A/B routes. Either set `CLIPPER_ENFORCE_ENTITLEMENTS=0` in those legacy test `setUp()` methods or upgrade the test fixture account to `business` via `accounts.set_plan(...)`, while `tests/test_billing.py` explicitly tests enforcement with `CLIPPER_ENFORCE_ENTITLEMENTS=1` (the production default).

4. **`clipper/billing.py` (new):**
   - `connect(path)`: creates `subscriptions`, `stripe_events`, and `usage_ledger` tables.
   - `PRICE_ENV_MAP`: maps `(plan, interval)` to env var names:
     - `('starter', 'month') -> 'STRIPE_PRICE_STARTER_MONTHLY'`
     - `('starter', 'year')  -> 'STRIPE_PRICE_STARTER_ANNUAL'`
     - `('pro', 'month')     -> 'STRIPE_PRICE_PRO_MONTHLY'`
     - `('pro', 'year')      -> 'STRIPE_PRICE_PRO_ANNUAL'`
     - `('business', 'month')-> 'STRIPE_PRICE_BUSINESS_MONTHLY'`
     - `('business', 'year') -> 'STRIPE_PRICE_BUSINESS_ANNUAL'`
   - `billing_status() -> dict`: inspects `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and `PRICE_ENV_MAP`. Returns:
     ```json
     {
       "configured": true,
       "mode": "test",
       "webhook_configured": true,
       "plans": [
         {
           "id": "free",
           "name": "Free",
           "minutes": 30,
           "monthly_price_usd": 0,
           "annual_price_usd": 0,
           "checkout_enabled": false,
           "entitlements": { ... }
         },
         {
           "id": "starter",
           "name": "Starter",
           "minutes": 150,
           "monthly_price_usd": 19,
           "annual_price_usd": 180,
           "checkout_enabled": true,
           "intervals": { "month": true, "year": true },
           "entitlements": { ... }
         }
       ]
     }
     ```
     When `STRIPE_SECRET_KEY` is unset/empty, `configured: false`, `mode: "unconfigured"`, and `checkout_enabled: false` on all paid tiers. `mode` is derived strictly from key prefix (`sk_live_` -> `"live"`, `sk_test_` -> `"test"`) — **never** log or return the key itself.
   - `create_checkout_session(db_path, account, plan, interval) -> dict`:
     - Validates `plan in ('starter', 'pro', 'business')` and `interval in ('month', 'year')` (else `422`).
     - If `STRIPE_SECRET_KEY` or the target Price ID env var is missing -> raises `HTTPException(503, detail={'error': 'billing_not_configured', 'detail': 'Stripe billing is not configured on this instance.'})`.
     - Ensures a Stripe Customer exists for `account['id']` (reuses `stripe_customer_id` or calls `stripe.Customer.create(email=account['email'], metadata={'account_id': account['id']})` and saves it).
     - Builds `base = os.environ.get('CLIPPER_PUBLIC_URL', 'http://localhost:3000').rstrip('/')`.
     - Calls `stripe.checkout.Session.create(mode='subscription', customer=customer_id, line_items=[{'price': price_id, 'quantity': 1}], allow_promotion_codes=True, client_reference_id=account['id'], metadata={'account_id': account['id'], 'plan': plan, 'interval': interval}, subscription_data={'metadata': {'account_id': account['id'], 'plan': plan, 'interval': interval}}, success_url=f'{base}/account/billing?checkout=success&session_id={{CHECKOUT_SESSION_ID}}', cancel_url=f'{base}/pricing?checkout=canceled')`.
     - Returns `{'url': session.url, 'session_id': session.id}`.
   - `create_portal_session(db_path, account) -> dict`:
     - If `STRIPE_SECRET_KEY` is missing -> `503 {'error': 'billing_not_configured', ...}`.
     - Looks up `stripe_customer_id`; if none -> `400 {'error': 'no_billing_customer', 'detail': 'No active billing profile found. Choose a plan first.'}`.
     - Calls `stripe.billing_portal.Session.create(customer=customer_id, return_url=f'{base}/account/billing')`.
     - Returns `{'url': session.url}`.
   - `process_webhook(db_path, payload: bytes, sig_header: str | None) -> dict`:
     - If `STRIPE_WEBHOOK_SECRET` is missing -> `503 {'error': 'webhook_not_configured'}`.
     - If `sig_header` missing -> `400 {'error': 'missing_signature'}`.
     - Verifies raw bytes with `stripe.Webhook.construct_event(payload, sig_header, webhook_secret)`; catches `ValueError` & `stripe.error.SignatureVerificationError` -> `400 {'error': 'invalid_signature'}`.
     - **Idempotency:** Inserts `event.id` into `stripe_events` with `status='processing'` inside a transaction; if `sqlite3.IntegrityError` (already exists and `status='processed'`), returns `{'received': True, 'duplicate': True}`.
     - **Handled Events:**
       - `checkout.session.completed`: resolves `account_id` from `client_reference_id` / `metadata.account_id`, persists `stripe_customer_id`, retrieves or links subscription ID, activates plan.
       - `customer.subscription.created` & `customer.subscription.updated`: maps `items.data[0].price.id` back to canonical `(plan, interval)` via `PRICE_ENV_MAP` (fallback to `metadata.plan`), upserts `subscriptions` row, syncs `accounts.plan` (only grants paid plan when status in `('active', 'trialing', 'past_due')`), and if `current_period_start` advanced past stored `accounts.period_start`, resets `accounts.used = 0` and inserts a `period.reset` row in `usage_ledger`.
       - `customer.subscription.deleted`: marks `subscriptions.status = 'canceled'`, downgrades `accounts.plan = 'free'`.
       - `invoice.payment_failed`: updates `subscriptions.status = 'past_due'` (preserves access during Stripe Smart Retries while surfacing a billing alert in `/account/billing`).
       - `invoice.paid`: ensures `subscriptions.status = 'active'`, syncs period rollover reset if `period_start` advanced.
     - Marks `stripe_events.status = 'processed'` + `processed_at`. On unhandled exception, marks `status='failed'`, stores error message, and re-raises `500` so Stripe retries.
   - `record_usage(db_path, account_id, delta_minutes, reason, project_id=None)`: writes `usage_ledger` rows when `_enqueue_project` charges or refunds minutes.
   - `billing_me(db_path, account) -> dict`: returns `account` (with `used`, `allowance`, `remaining`, `plan`), `subscription` (or `None`), `entitlements`, `configured`, and last 20 `usage_ledger` entries.

5. **`clipper/api.py` (edits):**
   - Update `CORSMiddleware` `allow_origins` to include `CLIPPER_CORS_ORIGINS` entries.
   - Update `same_origin` middleware to skip origin rejection for `request.url.path == '/api/billing/webhook'`.
   - Change `COOKIE` `samesite` from `'strict'` to `'lax'` on `/auth/login` and `/auth/logout`.
   - Update `public_account(info)` to include `entitlements` and `display_name` while preserving all 5 existing keys (`email`, `plan`, `used`, `allowance`, `remaining`).
   - Add auth rate limiting on `/auth/login` and `/auth/register`.
   - Add endpoints:
     - `POST /auth/change-password`
     - `POST /auth/logout-all`
     - `GET /api/billing/status`
     - `GET /api/billing/me`
     - `POST /api/billing/checkout`
     - `POST /api/billing/portal`
     - `POST /api/billing/webhook` (reads `await request.body()` directly — **never** parse as Pydantic JSON before signature verification!)
   - Wire `auth.enforce_feature(account, ...)` into gated endpoints:
     - `enhance_speech`: `POST /projects/{id}/clips/{index}/enhance-speech`
     - `thumbnails`: `POST /projects/{id}/clips/{index}/thumbnails`
     - `broll`: `POST /api/brand-kit/broll`, `GET /projects/{id}/clips/{index}/broll-suggestions`
     - `publishing`: `POST /projects/{id}/clips/{index}/publishing`, `POST /publishing/{id}/dispatch-now`
     - `ai_producer`: `POST /projects/{id}/produce`, `POST /projects/{id}/reference-style`
     - `catalog_search`: `POST /projects/{id}/search`, `GET /api/catalog/search`
     - `dubbing`: `POST /projects/{id}/clips/{index}/dub`
     - `export_xml`: `GET/POST /projects/{id}/clips/{index}/export-xml`
     - `batch_zip`: `POST /projects/{id}/export-zip`
     - `gallery_publish`: `POST /api/gallery`, `POST /api/gallery/{item_id}/apply-template`
     - `api_keys`: `POST /api/keys`, `POST /api/webhooks` (also scale `api_keys.rate_limiter` limit: 60/min on Pro, 300/min on Business)
     - `teams`: `POST /api/teams`, `POST /api/teams/{team_id}/members` (also enforce `max_team_seats = 10` on Business)
   - Update HTTP `402` quota error in `_enqueue_project` to return structured JSON detail: `{'code': 'quota_exceeded', 'message': ..., 'current_plan': ..., 'allowance': ..., 'used': ..., 'remaining': ..., 'required_minutes': minutes, 'upgrade_url': '/pricing'}`.

### 3.2 Pytest Coverage (`@BACKEND`)

1. **Extend `tests/test_auth.py`:**
   - Keep all existing assertions passing unchanged.
   - Add tests for: login rate-limiting (`429` after 10 failures), `POST /auth/change-password` (invalid current password -> `401`, valid -> revokes old sessions), `POST /auth/logout-all`, and `SameSite=Lax` cookie attribute on login.
2. **Create `tests/test_billing.py`:**
   - **Unconfigured Stripe fallback:** with `STRIPE_SECRET_KEY` unset, `GET /api/billing/status` returns `200 {configured: false}`, `POST /api/billing/checkout` and `POST /api/billing/portal` return `503 {error: 'billing_not_configured'}`, and `POST /api/billing/webhook` returns `503`.
   - **Checkout & Portal creation (mocked Stripe SDK):** with env vars set and `stripe.Customer.create`, `stripe.checkout.Session.create`, `stripe.billing_portal.Session.create` mocked via `unittest.mock.patch`, verify customer persistence, `metadata.account_id`, `success_url`/`cancel_url` derived from `CLIPPER_PUBLIC_URL`, and `400 no_billing_customer` for portal before subscribing.
   - **Webhook signature verification:** missing header -> `400`; tampered signature -> `400`; valid mocked `construct_event` -> `200`.
   - **Webhook idempotency:** sending the same `event_id` twice executes state transition once and returns `{received: true, duplicate: true}` on replay.
   - **Subscription lifecycle:** `checkout.session.completed` upgrades account to `pro` (500 min); `customer.subscription.updated` with new `current_period_start` resets `used` to `0` and writes `usage_ledger`; `invoice.payment_failed` sets `past_due`; `customer.subscription.deleted` downgrades to `free` (30 min).
   - **Entitlement enforcement:** `free` user calling `POST /projects/{id}/produce` or `POST /api/keys` gets `403 {code: 'upgrade_required', required_plan: 'pro'}`; after upgrading to `pro`, same call succeeds; `pro` user calling `POST /api/teams` gets `403 {code: 'upgrade_required', required_plan: 'business'}`; minute exhaustion returns `402 {code: 'quota_exceeded'}`.

---

## 4. Frontend Implementation Spec (`@FRONTEND`)

All new UI must match CLIPPER's existing dark visual system (`bg-[#0a0a0b]`, card `bg-[#0e0e10]`, `border-white/[0.08]`, accent `lime-300`/`lime-400`, `PageShell`, `lucide-react`, `zod`). **Zero fake customer logos, zero fake testimonials, zero invented user/clip counts.**

### 4.1 Files to Create / Edit in `web/app/`

1. **`web/app/lib/authClient.ts` (new):**
   - Uses relative paths (`/auth/*`, `/api/billing/*`) with `credentials: 'include'` so Next.js `rewrites()` route seamlessly on both localhost and Vercel.
   - Zod schemas for `Account`, `Entitlements`, `Subscription`, `BillingStatus`, `BillingMe`.
   - Exports typed functions: `fetchSession()`, `login(email, password)`, `register(email, password, displayName?)`, `logout()`, `logoutAll()`, `changePassword(current, next)`, `fetchBillingStatus()`, `fetchBillingMe()`, `createCheckout(plan, interval)`, `createPortal()`.
   - Exports `UpgradeRequiredError` (HTTP `403` `code === 'upgrade_required'`) and `QuotaExceededError` (HTTP `402` `code === 'quota_exceeded'`) parsers.

2. **`web/app/components/AuthProvider.tsx` (new) + `web/app/layout.tsx` (edit):**
   - Client context wrapping `{children}` in `web/app/layout.tsx`.
   - Loads `/auth/session` and `/api/billing/status` on mount.
   - Exposes `{ authenticated, account, billingStatus, loading, refresh, logout, upgradePrompt, openUpgradePrompt, closeUpgradePrompt }`.
   - Renders the global `<UpgradeModal />` when `upgradePrompt` is non-null.

3. **`web/app/components/SiteHeader.tsx` (edit):**
   - Replace hardcoded `/studio?auth=signin` and `/studio?auth=signup` links with `useAuth()` state:
     - **Loading:** subtle skeleton pill (prevents layout shift).
     - **Signed out:** `Sign in` (`/login`) + `Get started free` (`/signup`).
     - **Signed in:** plan pill badge (`Free` / `Starter` / `Pro` / `Business`) + user avatar/email dropdown menu containing:
       - `Open Studio` (`/studio`)
       - `Billing & Plan` (`/account/billing`)
       - `Upgrade Plan` (`/pricing`, shown when `plan !== 'business'`)
       - `Sign out` (calls `logout()`, refreshes router)

4. **`web/app/login/page.tsx` (new):**
   - Centered dark card inside `PageShell` with `ClipperLogo`.
   - Email + password inputs, submit calls `login()`.
   - Inline error banner for `401` ("Invalid email or password") and `429` ("Too many attempts — try again shortly").
   - Reads `?next=` query param; validates it starts with `/` and not `//`, defaults to `/studio`.
   - Footer link to `/signup`.

5. **`web/app/signup/page.tsx` (new):**
   - Centered dark card inside `PageShell`.
   - Optional display name, email, password (12–128 chars with live length hint matching `accounts.py`).
   - Calls `register()` then `login()` (establishes session cookie while preserving `POST /auth/register`'s clean `201` contract).
   - If `?plan=(starter|pro|business)&interval=(month|year)` is present and `billingStatus.configured` is `true`, immediately calls `createCheckout(plan, interval)` and redirects via `window.location.assign(url)`; otherwise redirects to `?next=` or `/studio`.

6. **`web/app/pricing/page.tsx` & `web/app/components/PricingTiers.tsx` (edit):**
   - Monthly / Annual toggle pill (shows exact annual discount percentage computed from monthly vs annual prices).
   - 4 tier cards: **Free**, **Starter**, **Pro** (highlighted), **Business**, each listing real CLIPPER Wave A + B features from Section 2.
   - **Honest unconfigured fallback:** If `billingStatus?.configured === false`, render an amber/zinc notice banner at the top of the pricing grid: *"Stripe billing is not configured on this instance. Free local accounts are active; configure Stripe environment variables to enable paid Checkout."* Paid tier CTAs show `Billing not configured` (disabled) rather than any simulated checkout.
   - **Real Checkout flow:** When `billingStatus?.configured === true`:
     - Signed out -> links to `/signup?plan={id}&interval={month|year}`.
     - Signed in on same plan -> `Current plan` badge + link to `/account/billing`.
     - Signed in on different paid plan -> calls `POST /api/billing/checkout` and redirects via `window.location.assign(res.url)` (with spinner + error handling).
   - Remove the old "during local beta" copy and keep the real engine capabilities link without any fake logos or testimonials.

7. **`web/app/account/billing/page.tsx` (new):**
   - Redirects to `/login?next=/account/billing` if unauthenticated.
   - Fetches `GET /api/billing/me`.
   - Handles `?checkout=success`: displays a confirmation banner and polls `/api/billing/me` up to 5 times (1.5s interval) until webhook sync reflects the upgraded plan.
   - Displays:
     - **Plan & Status Card:** plan name, status pill (`active`, `past_due`, `canceled`, `free`), renewal or cancellation date (`current_period_end`), and `past_due` alert banner if payment failed.
     - **Actions:** `Manage Billing` button -> `POST /api/billing/portal` -> `window.location.assign(url)` (shown when `stripe_customer_id` exists and `configured === true`), `Upgrade Plan` -> `/pricing`. If `configured === false`, shows honest unconfigured notice.
     - **Usage Meter:** `used / allowance` processing minutes progress bar + remaining minutes + recent `usage_ledger` table.
     - **Included Features:** real entitlement checklist from `entitlements`.
     - **Security Section:** `Change password` form (`POST /auth/change-password`) + `Sign out all devices` button (`POST /auth/logout-all`).

8. **`web/app/components/UpgradeGate.tsx` (new):**
   - Reusable wrapper `<UpgradeGate feature="dubbing" fallback={...}>{children}</UpgradeGate>` checking `account?.entitlements.features.includes(feature)`.
   - Reusable `<UpgradeModal />` triggered on HTTP `402` (`quota_exceeded`) or `403` (`upgrade_required`) responses: displays the blocked feature or minute shortfall, current plan vs required plan, and CTA to `/pricing` (or `/account/billing` if `past_due`).

---

## 5. Environment Variables & Live Activation Checklist

> **Security Rule:** Environment variable **names only**. Never commit secret values to git, never prefix backend secrets with `NEXT_PUBLIC_`, and never print secret values in logs or API responses.

### 5.1 Required Environment Variables

#### Backend (FastAPI on LILCHASER / host server)
| Variable Name | Required For | Purpose / Notes |
|---|---|---|
| `STRIPE_SECRET_KEY` | Live/Test Stripe | Stripe API secret key (`sk_test_...` or `sk_live_...`). Already available in Meshack's secrets. If unset, billing degrades gracefully to `configured: false` / HTTP `503`. |
| `STRIPE_WEBHOOK_SECRET` | Live/Test Webhooks | Signing secret (`whsec_...`) for `POST /api/billing/webhook` HMAC verification. |
| `STRIPE_PRICE_STARTER_MONTHLY` | Checkout | Stripe Price ID (`price_...`) for Starter Monthly. |
| `STRIPE_PRICE_STARTER_ANNUAL` | Checkout | Stripe Price ID (`price_...`) for Starter Annual. |
| `STRIPE_PRICE_PRO_MONTHLY` | Checkout | Stripe Price ID (`price_...`) for Pro Monthly. |
| `STRIPE_PRICE_PRO_ANNUAL` | Checkout | Stripe Price ID (`price_...`) for Pro Annual. |
| `STRIPE_PRICE_BUSINESS_MONTHLY` | Checkout | Stripe Price ID (`price_...`) for Business Monthly. |
| `STRIPE_PRICE_BUSINESS_ANNUAL` | Checkout | Stripe Price ID (`price_...`) for Business Annual. |
| `CLIPPER_PUBLIC_URL` | Checkout & Portal | Canonical frontend origin (e.g. `https://clipper-wheat.vercel.app` in prod, `http://localhost:3000` locally) used to build `success_url`, `cancel_url`, and `return_url`. |
| `CLIPPER_COOKIE_SECURE` | Production HTTPS | Set to `1` in production so `clipper_session` sets the `Secure` flag; `0` on plain HTTP localhost. |
| `CLIPPER_CORS_ORIGINS` | Production / Desktop | Comma-separated allowed origins (e.g. `https://clipper-wheat.vercel.app`). |
| `CLIPPER_ENFORCE_ENTITLEMENTS` | Optional Toggle | Defaults to `1` (enforced). Set to `0` only for local unrestricted testing if needed. |

#### Frontend (Vercel `clipper-wheat.vercel.app`)
| Variable Name | Required For | Purpose / Notes |
|---|---|---|
| `CLIPPER_API_URL` | Vercel Rewrites | Server-side FastAPI backend base URL used in `web/next.config.ts` `rewrites()` (e.g. Meshack's HTTPS tunnel/domain to LILCHASER). Not exposed to browser. |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Optional (Future) | Not strictly required for Stripe-hosted Checkout & Customer Portal redirects, but reserve if Stripe Elements is ever added later. |

### 5.2 Live Stripe Activation Checklist (for Meshack)

1. **Create Products & Prices in Stripe Dashboard** (start in **Test Mode**, then repeat in **Live Mode**):
   - Create 3 Products: `CLIPPER Starter`, `CLIPPER Pro`, `CLIPPER Business`.
   - Add 2 recurring Prices to each (Monthly and Yearly, USD or preferred currency).
   - Copy the 6 `price_...` IDs into the 6 `STRIPE_PRICE_*` backend env vars.
2. **Configure Stripe Customer Portal:**
   - In Stripe Dashboard -> *Settings -> Billing -> Customer Portal*, enable:
     - Invoice history & payment method updates
     - Subscription cancellation (at period end)
     - Plan switching across Starter, Pro, and Business prices
   - Set default return URL to `https://clipper-wheat.vercel.app/account/billing`.
3. **Register Webhook Endpoint:**
   - URL: `https://<backend-domain>/api/billing/webhook` (or via `https://clipper-wheat.vercel.app/api/billing/webhook` if proxied cleanly with raw body intact — **prefer direct backend HTTPS URL** so Vercel's rewrite layer never alters raw body bytes).
   - Subscribe to exactly these 6 events:
     - `checkout.session.completed`
     - `customer.subscription.created`
     - `customer.subscription.updated`
     - `customer.subscription.deleted`
     - `invoice.paid`
     - `invoice.payment_failed`
   - Copy the endpoint signing secret into `STRIPE_WEBHOOK_SECRET`.
4. **Local End-to-End Verification (Test Mode):**
   - Run `stripe listen --forward-to http://127.0.0.1:8000/api/billing/webhook` using Stripe CLI and put its `whsec_...` into local `STRIPE_WEBHOOK_SECRET`.
   - Verify `GET /api/billing/status` returns `configured: true, mode: "test"`.
   - Complete a test Checkout with Stripe test card `4242 4242 4242 4242`, confirm webhook updates `subscriptions` + `accounts.plan`, open Customer Portal, cancel subscription, and confirm downgrade back to `free`.
5. **Production Cutover:**
   - Swap `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and the 6 `STRIPE_PRICE_*` env vars to Live Mode values, set `CLIPPER_COOKIE_SECURE=1` and `CLIPPER_PUBLIC_URL=https://clipper-wheat.vercel.app`, and verify `GET /api/billing/status` reports `mode: "live"`.
