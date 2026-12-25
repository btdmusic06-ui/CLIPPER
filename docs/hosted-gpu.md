# Hosted GPU access

Sign in at [AI Video Generation](https://clipper-wheat.vercel.app/studio?tool=video-gen).
The public site accepts existing CLIPPER accounts approved on LILCHASER. Create accounts in local Studio first. Anyone using an approved account can see and manage that account's existing generations. Use separate accounts for separate people.

## Approvals on LILCHASER

Run these commands in PowerShell, replacing the example email with the account email. No restart is needed.

```powershell
Set-Location E:\AI\ChaserClip
.\.venv\Scripts\python.exe -m clipper.gpu_bridge list
.\.venv\Scripts\python.exe -m clipper.gpu_bridge approve you@example.com
.\.venv\Scripts\python.exe -m clipper.gpu_bridge revoke you@example.com
```

Approval binds to the account ID. Revoking removes remote access on the next request. Reapproving requires a new sign-in. Revocation does not cancel jobs already submitted or end local sessions.

## Sign-in providers

The [production login page](https://clipper-wheat.vercel.app/login) and the hosted Studio prompt display providers returned by `/gpu/providers`. Only configured providers appear. Password sign-in remains available. Provider sign-in requires the same local approval as password sign-in.

| Provider | Exact web callback | Vercel production variables |
| --- | --- | --- |
| Google | `https://clipper-wheat.vercel.app/gpu/oauth/google/callback` | `CLIPPER_GOOGLE_ID`, `CLIPPER_GOOGLE_SECRET` |
| GitHub | `https://clipper-wheat.vercel.app/gpu/oauth/github/callback` | `CLIPPER_GITHUB_ID`, `CLIPPER_GITHUB_SECRET` |
| Microsoft | `https://clipper-wheat.vercel.app/gpu/oauth/microsoft/callback` | `CLIPPER_MICROSOFT_ID`, `CLIPPER_MICROSOFT_SECRET` |
| Discord | `https://clipper-wheat.vercel.app/gpu/oauth/discord/callback` | `CLIPPER_DISCORD_ID`, `CLIPPER_DISCORD_SECRET` |

Store both values in Vercel as sensitive production variables and deploy again after a change. Never commit client secrets.

The provider buttons appear on every domain of the site (`clipper.chaseros.eu`, `clipper-wheat.vercel.app`). The providers only redirect to the callbacks above, so sign-in started on another domain runs on `clipper-wheat.vercel.app` and then returns to the domain it started on. A cookie set on that domain when sign-in started ties the result to the same browser. To move the callbacks to another domain, register `https://<domain>/gpu/oauth/<provider>/callback` with every provider first, then set `CLIPPER_OAUTH_ORIGIN=https://<domain>` in Vercel and deploy again.

Sign-in only returns to domains on an allowed list: the callback domain plus `CLIPPER_SIGNIN_ORIGINS` (comma-separated https origins, default `https://clipper.chaseros.eu`). The verified identity is sent to those domains, so list only domains you have registered and control. Vercel serves the site on every domain attached to the project, including one nobody has bought yet, and anyone who later registers such a domain would receive sign-ins sent there. Before adding a domain to the project, buy it, then add it to `CLIPPER_SIGNIN_ORIGINS` and deploy again.

When `CLIPPER_API_URL` is set, `/auth` and the rest of Studio go straight to the engine. A provider sign-in then also sets the engine's own `clipper_session` cookie, so the session works on the full Studio. Connecting a provider to an account (the password step) always goes through `/gpu/auth/login`. The worker stores a provider identifier and account link in SQLite. Provider access tokens stay in the Vercel callback and are discarded after the identity check.

On first sign-in, Google can match a verified Gmail address to an approved account. Other identities require entering the approved CLIPPER credentials once on the connection screen. Verify that the provider and account are yours before connecting. Revoking an approval removes the provider links. Sign-in attempts expire after ten minutes.

For a local check, run `node web/scripts/provider-check.mjs` with Node 24 or later. This exercises the flows with fixtures. To verify a live setup, use the public login page and confirm the provider returns you to the signed-in video generation page.

## Operation

The Windows sign-in shortcut named **CLIPPER GPU Backend** runs `start-clipper.ps1 -NoBrowser -BackendOnly`. Keep LILCHASER signed in, awake and connected. The standard `start-clipper.bat` opens local Studio and reuses a running backend. If the service stops, launch the shortcut again. Remove the shortcut from the current user's Startup folder to turn off automatic launch.

- Check [worker health](https://clipper-wheat.vercel.app/health) for an online response. It checks the queue connection. The approved Studio status page checks CUDA and the local model.
- Check `%LOCALAPPDATA%\ClipperGpu\backend.err.log` for connectivity errors. Internet outages trigger retries with increasing delays.
- Keep the Windows user-protected `worker.dpapi` file private. The matching production secret is `CLIPPER_GPU_KEY` in Vercel. Neither belongs in source control. To disable the connection, stop the backend, remove the key from the launcher configuration and restart without the secret.
- The Vercel project uses `web` as its root and requires the shared renderer sources. Keep `CLIPPER_API_URL` unset for this deployment. Setting it overrides the approval gateway with direct API rewrites.
- The Studio follows the same setting when the site is built (`CLIPPER_GATEWAY` in `web/next.config.ts`), not the domain it is served from. Through the gateway it hides account creation, skips the background workspace refresh and caps video generation uploads at 4 MB. With direct rewrites every domain gets the full Studio. Redeploy after changing `CLIPPER_API_URL`.

## Data and limits

The Vercel function sends encrypted messages through Vercel Queues in iad1 with a 60-second retention setting. The PC polls outbound over HTTPS and dispatches a restricted set of actions inside FastAPI. No inbound port is required. Idle polling is about once every six seconds. Monitor Vercel Function and Queue usage, especially during transfers and heavy traffic.

Combined web uploads are limited to 4 MB per generation. Use local Studio for larger media. Uploaded inputs and generated media remain on the PC under the CLIPPER data folder. Delete unwanted jobs in Studio. The public connection supports generation, job management, previews, downloads and opening generated clips in the editor. Full editing, exports, account creation and other local tools remain local.
