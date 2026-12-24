# Social Media OAuth & Direct Publishing Setup

CLIPEX implements real OAuth 2.0 account connections and official platform publishing APIs for **YouTube**, **TikTok**, **Instagram**, **Facebook**, **LinkedIn**, and **X**. Existing webhook dispatch and manual `.zip` export bundles (`/publishing/*`) remain intact.

No mock accounts, fake connections, or placeholder publish responses exist in production code. When a platform's developer credentials are absent, `/api/social/platforms` reports `configured: false` with the missing environment variable names, and `/api/social/oauth/{platform}/start` returns HTTP `503`.

## Security & Architecture

- **Encrypted token storage:** All access tokens, refresh tokens, and PKCE code verifiers are encrypted at rest with `MultiFernet` (AES-128-CBC + HMAC-SHA256) in `clipper/social_crypto.py`. Set `CLIPPER_TOKEN_ENCRYPTION_KEY` (comma-separated Fernet keys or passphrases for zero-downtime rotation) in production; locally, a random key is stored at `CLIPPER_DATA/.social_token.key` (`0600` permissions).
- **CSRF & PKCE protection:** Every OAuth authorization uses a single-use SHA-256-hashed `state` bound to the authenticated `account_id`, plus PKCE `S256` where supported.
- **Desktop-to-browser OAuth:** In Electron, `POST /api/social/oauth/{platform}/start` with `{ desktop: true }` creates a short-lived flow ID and secret `poll_token`. The system browser finishes OAuth at `/api/social/oauth/{platform}/callback`, never placing tokens in deep links. Desktop polls `/api/social/oauth/flows/{flow_id}` with `X-Flow-Token`.
- **Entitlements:** Publishing endpoints enforce `auth.enforce_feature(account, 'publishing')`. The verified platform owner role (from `clipper-admin owner <email>`) has full access; normal free customers still receive `403 upgrade_required`. Disconnect and history reads remain accessible to any authenticated account owner.
- **Retries & duplicate prevention:** Background worker `clipper-social-publisher` atomically claims due rows (`scheduled` or stale `publishing` locks >10 min), retries transient network/429/5xx errors with exponential backoff (`30s`, `2m`, `10m`, `30m`, max 4 attempts), halts on permanent errors (`auth_required` marks the account `reauth_required`), and enforces `UNIQUE(owner, idempotency_key)` plus remote ID checks so already-published videos are never re-uploaded.

## Redirect URI Pattern

Register these exact redirect URIs in each developer portal (replace `{BASE}` with `CLIPPER_SOCIAL_REDIRECT_BASE` or `CLIPPER_PUBLIC_URL`):

- YouTube: `{BASE}/api/social/oauth/youtube/callback`
- TikTok: `{BASE}/api/social/oauth/tiktok/callback`
- Instagram: `{BASE}/api/social/oauth/instagram/callback`
- Facebook: `{BASE}/api/social/oauth/facebook/callback`
- LinkedIn: `{BASE}/api/social/oauth/linkedin/callback`
- X: `{BASE}/api/social/oauth/x/callback`

## Required Developer Credentials, Approvals & Paid API Notes

| Platform | Env Vars | Required Scopes | Review / Access / Cost Notes |
| --- | --- | --- | --- |
| **YouTube** | `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET` | `openid`, `profile`, `youtube.upload`, `youtube.readonly` | Free default quota (10,000 units/day; ~1,600 units per upload). Unverified apps are restricted to `private` uploads until Google OAuth verification + YouTube API audit pass. |
| **TikTok** | `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` | `user.info.basic`, `video.upload`, `video.publish` | Login Kit + Content Posting API review required. Unaudited apps must use `inbox_draft` mode or `SELF_ONLY` privacy. Uses direct `FILE_UPLOAD` chunks by default. |
| **Instagram** | `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET` | `instagram_business_basic`, `instagram_business_content_publish`, `instagram_business_manage_insights` | Requires Business/Creator Instagram account + Meta App Review for non-tester users. Meta requires a **publicly reachable HTTPS `video_url`** — configure Cloudflare R2 or an HTTPS `CLIPPER_PUBLIC_URL` / `CLIPPER_SOCIAL_MEDIA_BASE_URL`. |
| **Facebook** | `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` | `pages_show_list`, `pages_read_engagement`, `pages_manage_posts` | Free Meta app. Publishes to Facebook **Pages** (not personal profiles). Every authorized Page is connected as its own account. Meta App Review required for non-tester users. Supports Reels (3-phase `rupload.facebook.com`) and Feed videos (with custom thumbnails). |
| **LinkedIn** | `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET` (`LINKEDIN_API_VERSION=202603`, `LINKEDIN_ENABLE_ORG_SCOPES=0`) | `openid`, `profile`, `w_member_social` | Enable OpenID Connect + Share on LinkedIn. Company Page posting and org analytics require approved Community Management API access and `LINKEDIN_ENABLE_ORG_SCOPES=1`. |
| **X** | `X_CLIENT_ID`, `X_CLIENT_SECRET` | `tweet.read`, `tweet.write`, `users.read`, `media.write`, `offline.access` | **Paid API tier required** (Basic or higher / pay-per-use credits) for reliable posting and metrics. Uses X API v2 chunked media upload (`/2/media/upload/initialize`, `/{id}/append`, `/{id}/finalize`, `STATUS`) and `POST /2/tweets`. |

## Webhook Events

In addition to existing `publishing.ready` and `publishing.dispatched` events for manual export bundles, direct social publishing emits HMAC-signed webhooks for:

- `social.post.published`
- `social.post.failed`

## Verification

- Automated backend integration suite (`tests/test_social_publishing.py`) tests encryption, key rotation, CSRF/PKCE state safety, desktop handoff polling, all 6 platform OAuth exchanges and video publishing flows against `httpx.MockTransport` (strictly test-only), token refresh/revoke, retry backoff, stale-lock recovery, duplicate prevention, analytics aggregation, and owner vs. free entitlement checks.
- **Live testing with real authorized accounts has not been executed yet** because developer credentials for the 6 platforms are not configured in `.env`. Once credentials and test accounts are supplied, complete one OAuth connect + private/draft test upload per platform before production launch.
