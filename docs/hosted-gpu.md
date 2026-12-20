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

## Operation

The Windows sign-in shortcut named **CLIPPER GPU Backend** runs `start-clipper.ps1 -NoBrowser -BackendOnly`. Keep LILCHASER signed in, awake and connected. The standard `start-clipper.bat` opens local Studio and reuses a running backend. If the service stops, launch the shortcut again. Remove the shortcut from the current user's Startup folder to turn off automatic launch.

- Check [worker health](https://clipper-wheat.vercel.app/health) for an online response. It checks the queue connection. The approved Studio status page checks CUDA and the local model.
- Check `%LOCALAPPDATA%\ClipperGpu\backend.err.log` for connectivity errors. Internet outages trigger retries with increasing delays.
- Keep the Windows user-protected `worker.dpapi` file private. The matching production secret is `CLIPPER_GPU_KEY` in Vercel. Neither belongs in source control. To disable the connection, stop the backend, remove the key from the launcher configuration and restart without the secret.
- The Vercel project uses `web` as its root and requires the shared renderer sources. Keep `CLIPPER_API_URL` unset for this deployment. Setting it overrides the approval gateway with direct API rewrites.

## Data and limits

The Vercel function sends encrypted messages through Vercel Queues in iad1 with a 60-second retention setting. The PC polls outbound over HTTPS and dispatches a restricted set of actions inside FastAPI. No inbound port is required. Idle polling is about once every six seconds. Monitor Vercel Function and Queue usage, especially during transfers and heavy traffic.

Combined web uploads are limited to 4 MB per generation. Use local Studio for larger media. Uploaded inputs and generated media remain on the PC under the CLIPPER data folder. Delete unwanted jobs in Studio. The public connection supports generation, job management, previews, downloads and opening generated clips in the editor. Full editing, exports, account creation and other local tools remain local.
