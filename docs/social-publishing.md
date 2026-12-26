# Social Media OAuth & Direct Publishing Setup

CLIPEX implements real OAuth 2.0 account connections and official platform publishing APIs for **YouTube**, **TikTok**, **Instagram**, **Facebook**, **LinkedIn**, and **X**. Existing webhook dispatch and manual `.zip` export bundles (`/publishing/*`) remain intact.

No mock accounts, fake connections, or placeholder publish responses exist in production code. When a platform's developer credentials are absent, `/api/social/platforms` reports `configured: false`, the app shows "Connection unavailable", and `/api/social/oauth/{platform}/start` returns HTTP `503`. Only operators (admin or owner) are told which environment variables are missing.

Customers never create a developer app or enter a key. CLIPEX's own credentials live only on the hosted backend.

## Security & Architecture

- **Encrypted token storage:** All access tokens, refresh tokens, and PKCE code verifiers are encrypted at rest with `MultiFernet` (AES-128-CBC + HMAC-SHA256) in `clipper/social_crypto.py`. Set `CLIPPER_TOKEN_ENCRYPTION_KEY` (comma-separated Fernet keys or passphrases for zero-downtime rotation) in production; locally, a random key is stored at `CLIPPER_DATA/.social_token.key` (`0600` permissions).
- **CSRF & PKCE protection:** Every OAuth authorization uses a single-use SHA-256-hashed `state` bound to the authenticated `account_id`, plus PKCE `S256` where supported.
- **Desktop-to-browser OAuth:** In Electron, `POST /api/social/oauth/{platform}/start` with `{ desktop: true }` creates a short-lived flow ID and secret `poll_token`. The system browser finishes OAuth at `/api/social/oauth/{platform}/callback`, never placing tokens in deep links. Desktop polls `/api/social/oauth/flows/{flow_id}` with `X-Flow-Token`.
- **Entitlements:** Publishing endpoints enforce `auth.enforce_feature(account, 'publishing')`. The verified platform owner role (from `clipper-admin owner <email>`) has full access; normal free customers still receive `403 upgrade_required`. Disconnect and history reads remain accessible to any authenticated account owner.
- **Retries & duplicate prevention:** Background worker `clipper-social-publisher` atomically claims due rows (`scheduled` or stale `publishing` locks >10 min), retries transient network/429/5xx errors with exponential backoff (`30s`, `2m`, `10m`, `30m`, max 4 attempts), halts on permanent errors (`auth_required` marks the account `reauth_required`), and enforces `UNIQUE(owner, idempotency_key)` plus remote ID checks so already-published videos are never re-uploaded.

## YouTube and TikTok in the installed app

An installed app runs its own engine on the customer's PC and has no provider credentials. It connects through the hosted backend, whose public address is `CLIPPER_SOCIAL_HUB_URL` (set in `desktop/src/main/engine.ts`).

1. The first **Connect Account** opens hosted CLIPEX in the system browser. The customer signs in with their CLIPEX login (or creates one) and continues. This is OAuth with PKCE and scope `social`, returning to `http://127.0.0.1:{port}/api/social/link/return`. Later connections skip this step.
2. The same tab goes on to Google or TikTok, which returns to the hosted callback. The app is polling and shows the channel by itself.
3. The hosted backend keeps the provider tokens. The app stores account names and one encrypted link key. That key only opens `/api/social/link/*` (`clipper/social_hub.py`); no other route accepts it, and ordinary API keys are refused there.
4. To publish, the app borrows a short-lived access token and uploads the clip straight from the PC. Refresh tokens and developer credentials are never returned.

The customer's plan is checked by the hosted backend when connecting and for every token. Reconnecting YouTube or TikTok must use the same channel, so scheduled posts cannot move to another one. Disconnecting YouTube or TikTok erases the tokens, the account's details, and the IDs, links and counts of its posts; the customer's own titles and dates stay. When nobody else in CLIPEX uses that channel, it is also revoked at the provider. Deleting a CLIPEX account does this for every connected account and erases the posts too. Scheduled posts still need the app to be running, because the clips are on the PC.

The app's side is `clipper/social_relay.py`. Instagram, Facebook, LinkedIn and X still use credentials in the engine they run on.

### Turning it on

1. Google Cloud: enable YouTube Data API v3 and create a **Web application** OAuth client with redirect URI `https://clipper.chaseros.eu/api/social/oauth/youtube/callback`. While the consent screen is in Testing, only listed test users can connect and access ends after 7 days. Google's OAuth verification is needed for more than 100 users and to remove the "unverified app" warning. Since November 2026 unverified projects can also upload public videos.
2. TikTok for Developers: add Login Kit and Content Posting API with redirect URI `https://clipper.chaseros.eu/api/social/oauth/tiktok/callback`. Until TikTok approves the app, only sandbox test users can connect.
3. In the hosted backend's `.env`, set `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` and `CLIPPER_TOKEN_ENCRYPTION_KEY`. Leave `CLIPPER_SOCIAL_HUB_URL` empty there.
4. Deploy the hosted backend, then ship a desktop build that contains this change.

## Redirect URI Pattern & Packaged Desktop Engine

Register these exact redirect URIs in each developer portal (replace `{BASE}` with `CLIPPER_SOCIAL_REDIRECT_BASE` or `CLIPPER_PUBLIC_URL`):

- YouTube: `{BASE}/api/social/oauth/youtube/callback`
- TikTok: `{BASE}/api/social/oauth/tiktok/callback`
- Instagram: `{BASE}/api/social/oauth/instagram/callback`
- Facebook: `{BASE}/api/social/oauth/facebook/callback`
- LinkedIn: `{BASE}/api/social/oauth/linkedin/callback`
- X: `{BASE}/api/social/oauth/x/callback`

In the packaged Windows desktop app (`clipper/desktop_serve.py`):
- The engine binds the stable loopback port **`17845`** (overridable via `CLIPPER_DESKTOP_PORT`) and only falls back to an OS-assigned port if `17845` is already occupied or Windows-reserved (`redirect_uri_ephemeral: true`).
- Before starting, it loads an allowlisted set of keys (`CLIPPER_SOCIAL_*`, `CLIPPER_PUBLIC_URL`, `CLIPPER_DESKTOP_PORT`, `CLIPPER_TOKEN_ENCRYPTION_KEY`, `YOUTUBE_*`, `TIKTOK_*`, `INSTAGRAM_*`, `FACEBOOK_*`, `LINKEDIN_*`, `X_*`, `R2_*`) with `override=False` from `%LOCALAPPDATA%\CLIPPER\data\.env` (and `%LOCALAPPDATA%\CLIPPER\.env`), which persists across app upgrades. Security/runtime keys like `CLIPPER_ENFORCE_ENTITLEMENTS`, `CLIPPER_FREE_MODE`, and `PYTHONPATH` are never loaded from that file.

## Required Developer Credentials, Approvals & Paid API Notes

| Platform | Env Vars | Required Scopes | Review / Access / Cost Notes |
| --- | --- | --- | --- |
| **YouTube** | `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET` | `youtube.upload`, `youtube.readonly` | Free default quota: 100 uploads a day for the whole project, shared by all customers. More needs a YouTube API audit. OAuth verification is needed for more than 100 users. |
| **TikTok** | `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` | `user.info.basic`, `video.upload` (plus `video.publish` when `TIKTOK_DIRECT_POST=1`) | Login Kit + Content Posting API review required. Unaudited apps must use `inbox_draft` mode or `SELF_ONLY` privacy. Uses direct `FILE_UPLOAD` chunks by default. |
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
- `tests/test_social_link.py` runs a hosted backend and a fresh installation as two processes, with stand-ins for Google and TikTok (`tests/social_link_server.py`): connecting, cancelling, missing permissions, provider errors, withdrawn access, several accounts, two users on one PC, plan checks, publishing and disconnecting.
- **Live testing with real authorized accounts has not been executed yet** because developer credentials for the 6 platforms are not configured in `.env`. Once credentials and test accounts are supplied, complete one OAuth connect + private/draft test upload per platform before production launch.

## YouTube API-data lifecycle review (2026-12-26)

YouTube media retrieval remains disabled. The two existing scopes and official publishing endpoints are unchanged. This design concerns only authorization and provider-returned metadata for the current publishing integration.

- YouTube connection metadata is validated via the existing official token refresh + `channels.list(mine=true)` path daily while the hosted engine is online. The separate bounded lifecycle worker retries temporary failures; new token use is blocked when due validation fails. A definitive withdrawn/expired grant, missing approved channel or explicit loss of required permissions purges the affected connection and its YouTube API data. A transient failure or invalid OAuth client configuration is not treated as proof the user withdrew consent. The hard 30-day deadline still removes unverified/stale channel data rather than retaining it indefinitely.
- `youtube_validated_at` records the actual verified channel lookup (not general token refresh or a desktop sync). Legacy channel freshness falls back conservatively to initial connection time. Linked desktop copies inherit the host's validation timestamp, purge on missing grant/hosted-sign-in invalidation, and enforce expiration before returning data. No provider password/refresh token is sent to the desktop.
- Explicit disconnect removes the actual credential's locally retained YouTube data transactionally before attempting official Google revocation. Same channel identity is not proof of the same authorization: independently issued different credentials are preserved and individually checked. Identical grant tokens are blocked and their dependent copies purged as one grant. Google may itself invalidate related tokens for the same Google user/project; further use fails closed and provider authorization is revalidated. If Google is unreachable, store only encrypted revocation token plus retry timing in a bounded-purpose vault for at most 7 days, attempt immediately and retry every 4 hours while running. The response distinguishes success from a pending/unconfirmed revoke and directs the user to Google security permissions. A provider restriction or outage after deadline is not reported as a successful upstream revoke. Other social providers retain their existing handling.
- Provider-returned video IDs/URLs/status and analytics expire after 30 days unless refreshed. On disconnect, owner-scoped source identifiers and associated provider-derived attempt/event/audit records are purged; pending posts are cancelled. Independent source media, editing projects, user-authored title/caption/date and published history remain. A completed transfer may still finish after a mid-flight revoke; late response guards avoid recreating erased API data. The user deletes already-published content directly on YouTube. Current raw per-video views/likes/comments are source-labeled, unavailable counts are not fabricated zeros; YouTube counts are excluded from computed aggregate statistics and third-party webhooks.

### Before a production rollout or audit attestation

Run a clean, synthetic/mock provider test and verify both hosted backend and exact installed desktop build use this code. Back up according to owner-approved operational procedure, inventory only relevant schemas and record counts (not secret or customer data); the migration adds nullable freshness columns and the encrypted retry table. Validate no active job/revoke in progress, deploy compatible host and desktop, verify public health and normal OAuth scope/consent without triggering actual user revocations, then verify dedicated test-owner connect, refresh, private publish and disconnect with separate approval. Review that SQLite WAL and operational backups are securely pruned within applicable deadlines, including external log/webhook backups. The code uses SQLite secure_delete for targeted purge paths; that does not prove offline copies or external backups are erased. A PC that is switched off cannot run calendar-time cleanup, and an older desktop build cannot be remotely forced to purge. Ensure an always-on hosted compliance worker and update policy/desktop distribution are operational before representing fixed deadlines as guaranteed. Confirm an OAuth-only user's account-erasure path is usable and existing legal consent is accepted. These are separate remaining review items, not tested or claimed complete by this source-only remediation.

No new scope, model, credential, upload, download, deployment or provider approval is authorized by this code. YouTube creator-authorized retrieval requires explicit prior written approval and a documented supported method; keep disabled until then.
