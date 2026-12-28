# Local licensed soundtrack import (Faceless Music step)

Isolated review candidate from ad99c696b29afe56198521f969ab31eab6295bf1.
No app installation, release/packaging or deployment. Music is optional,
off by default. No generator, external library, mapping to protected
songs, automatic replacement, or downloading. The user selects a file
they own or have permission to use, checks the rights statement, previews
locally, chooses 0–100% gain/optional narration ducking, or removes it.
Tracks shorter than the video end naturally; longer tracks are trimmed;
they never loop automatically. Names stay in the local UI.

The Music step keeps the user File/Blob local until Generate. The dedicated
POST /api/native/faceless/soundtrack-jobs is never sent through the public
direct-upload helper. Actual origin, loopback host/client, no forwarded
credentials or bearer/upload token, native-mode flag and authenticated
cookie are enforced before body collection; only the Electron app protocol uses
the already established per-launch nonce. Same-origin HTTP browser requests
are refused for both soundtrack import and the bounded caption preview. The existing local-browser editor remains editor-only and its
API allowlist is unchanged. No public backend/marketing site route is
enabled for this import. Existing plain and imported-photo faceless job
routes remain unchanged.

Limits: one multipart rights/story metadata part, one soundtrack, optional
up to six matched imported stills. 32 MiB raw audio, max 6 MiB per photo,
bounded entire input even without Content-Length, single in-memory import
lane with 60s timeout and no OS temp spooling. Force only WAV/MP3/M4A/AAC/
FLAC/OGG/Opus demuxers; no arbitrary URL or filename path, no video/artwork/
extra streams, only mono/stereo 8–96 kHz, finite 0.1–600 seconds. Local-only
FFmpeg file,pipe protocol, bounded probe+decode time, output size and
duration verification. Normalize to bounded 48 kHz stereo PCM with metadata
removed; local stage disk free-space guard, stripped source in private
job directory only. Raw upload and temporary request directory removed;
normalized input removed on successful/failed render and interruption
recovery. One active imported soundtrack job per owner, two globally.
Owner-scoped job/media/delete, active soundtrack deletion blocked until
render completes; account deletion serializes with submission, rechecks
session after decode and purges the owner's soundtrack jobs. Do not retain
the original file or music library on this machine; only final owner output
contains selected audio.

Narration remains timing master. Actual local FFmpeg composition uses
sidechain compression when narration exists, gain and peak limiting; no
substitution if input vanishes, and missing track fails before narration
or visual AI work. Historic completed videos left unchanged; no new
ambient synthesis is invoked.

## QA (synthetic only)

32/32 backend tests passed across test_faceless_soundtrack.py,
test_faceless.py, test_faceless_desk.py, test_faceless_quality.py.
New tests use only solid-color images and constant diagnostic sine tones
without melody or copyrighted music. Real authenticated endpoint writes
a valid H264/AAC MP4, verifies owner isolation/download/deletion, rights,
local gate/nonce, failed file rejection and bounded source cleanup.
Real decoded samples compare no soundtrack, ducked/unducked, short/long,
mute and voice timing, aspect/resolution and peak. Missing file rejects
before voice/model. Actual local-browser/native builds and both desktop
TypeScript projects passed. Hidden Electron fixture
desktop/scripts/qa-faceless-soundtrack.cjs passed 11/11 actual React
steps: local Blob metadata, no autoplay, preview gain, removal/revoke,
renew rights, finish summary, exact File+photos+rights/volume/duck submitted
only on Generate, no public direct upload even with synthetic remote URL,
no external requests. All tests offline; no owner media or live app.

## Merge notes
Keep integrated voice/theme/caption edits intact. Changes touch only the
soundtrack input fields, private API route/middleware and nonce path,
music mix, source lifetime, Music wizard/import branch and finish summary.
New files: clipper/faceless_soundtrack.py, tests/test_faceless_soundtrack.py,
desktop/scripts/qa-faceless-soundtrack.cjs. Existing soundtrack-free
renders retain their established narration/caption clock and aspect.
