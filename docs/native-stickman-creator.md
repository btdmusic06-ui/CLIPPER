# Windows Studio Stickman Creator — reviewed local wrapper

This candidate preserves every independent `clipper/generator/**` source
file and all legacy job data. The existing full pipeline cannot safely serve
this Studio action: it always makes a music bed, its offline fallback makes
placeholder buzz rather than real speech, and the CPU rig ignores arbitrary
visual prompts. The original wrapper calls only its actual
`LocalRigProvider.generate_keyframe` and `LocalRigProvider.animate`
methods, using the existing locked preset geometry. It does **not** call the
legacy full pipeline, provider selection, cloud, schedule, batch or music paths.

## Actual supported workflow

- Windows desktop native Studio only (`app://clipper`, trusted loopback,
  authenticated owner cookie plus per-launch nonce added only by Electron for
  the exact status/jobs/job-id/keyframes/media paths). Credentialless CORS
  preflight merely negotiates the exact allowed method+headers; raw OPTIONS,
  forwarded/gateway/API-key/upload credentials, browser origins and missing nonce
  are refused before processing. New and retired routes are excluded from
  OpenAPI discovery. Private no-store and Range proxy protection apply.
- Explicit user acknowledgment: preset-driven visual movement, not an
  arbitrary prompt-to-video model. Four editable plain narration lines (up to
  13 words and 100 characters each), fixed Hook/Setup/Escalation/Payoff order,
  three location presets, four emotion presets and one/two locked characters.
- Only the exact existing local Kokoro Michael voice is supported at this
  initial review. Actual readiness does an independent short offline speech
  inference, validates nonempty PCM and removes the probe audio. If the
  configured local model/voice pack/runtime is unavailable, Generate must be
  disabled with the returned reason. Windows SAPI voices were deliberately not
  advertised: a standalone Windows speech render succeeded, but repeated native
  API route SAPI rendering failed. No alternative voice, eSpeak, buzz, online
  fallback, provider key, upload URL, model download, or generated music/SFX.
  Local operator may configure the existing 'CLIPPER_KOKORO_MODEL',
  'CLIPPER_KOKORO_VOICES', 'CLIPPER_KOKORO_PYTHON',
  optional 'CLIPPER_KOKORO_EXTRA_SITE_PACKAGES' / 'CLIPPER_KOKORO_WHISPER_MODEL'.
  No machine-specific absolute paths are embedded in source or installer;
  the model files must already exist, and are not distributed by this patch.
- Speech synthesized independently per line, must actually fit the locked
  windows. Overlong speech fails with the particular scene to shorten. No
  clipped lines, speed forcing, or fabricated speech. Existing local phrase
  subtitles (approximate timing) optional; no ASS control characters or
  user-supplied expressions/filters. The FFmpeg composition uses only four
  genuine speech inputs delayed to their shot slots, no music/SFX sources.
- Fixed 604 frames / 30 fps = 20.1333 seconds, 1080 x 1920 H.264 + AAC MP4.
  Four rig keyframes actually decoded and checked for expected dimensions,
  contrast, preset geometry (2 arms/2 legs), cast size and safe-zone metadata.
  Final worker actually decodes/counts frames, checks codecs/dimensions/stream
  count/duration; user can view the ready job's private MP4 and four keyframes.
  Tokens, model paths, local file paths and raw worker error output never
  appear in API responses. Artifact digest/owner/fixed directory checks reject
  file replacement; no other owner's files or arbitrary local path accepted.
- Local worker uses isolated Python, explicit operator-validated offline paths,
  minimal environment, CPU provider, no remote credentials or GPU. On Windows,
  worker narrows CPU affinity where supported. One admitted local render
  process, bounded JSON, exact allowlisted presets, 210s worker timeout with
  process-tree termination, worker progress stage/shot only (no fake %
  progress), disk headroom check and output/retained-job caps. Terminal failure
  removes partial job files, recovery marks interrupted jobs failed, explicit
  deletion removes files, and native account deletion cleans new owner jobs
  under admission lock. One native engine process is assumed; no server or
  multimachine render farm.
- Job persistence and completion are actual. POST returns an admitted running
  job only if a real worker thread was started; readiness is unavailable when
  prerequisites fail. GET jobs is owner-scoped, bounded to 12; GET one job
  maps only fixed native paths and does not reveal keyframe/media URLs until
  worker verified them.

## Legacy retirement

All HTTP paths under /api/generator are refused before request-body processing,
even in native transport; prior owner rows/data are not erased. API startup
no longer automatically resumes legacy generator queues. All 6 retired
local/remote MCP aliases are excluded from discovery and hard-denied before any
engine request: list_generation_presets, create_storyboard, generate_short,
generate_batch, get_generation_job, schedule_youtube_short. Other MCP tools
remain unchanged. The public website Creator/route guard is a separate
coordinated web patch; do not activate or publish either half independently.

## Verification

Focused backend tests:
`tests/test_native_stickman.py`, `tests/test_generator_phase3.py`,
`tests/test_mcp_twistclip_tools.py`. Tests use synthetic local accounts,
mocked fixtures for authorization, path/origin/nonce/preflight, range, owner
isolation, digest mismatch, revocation, cleanup, stale jobs, limits, and
legacy transport discovery/invocation. Only explicit
'CLIPEX_STICKMAN_REAL_TEST=1' plus existing, locally configured Kokoro
model/voicepack/runtime runs a real synthetic four-shot Short through the
authenticated native API, verifying the two separate synthetic owners,
actual local MP4/keyframe bytes, range and decoded 604 frames. No real account,
owner media, external provider, model download, protected music, or
legacy complete-generator execution. Desktop node/web TS and exact
'desktop/src/main/nativeStickman.test.ts' cover the Electron route allowlist.
Full real app-protocol/renderer confirmation is run independently on the
combined candidate before publication; no release or installed app changes
from this patch.
