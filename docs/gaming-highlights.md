# Optional offline Gaming highlights

In the native CLIPEX app, choose **Upload a video**, **Gaming highlights**, and
an original local MP4, MOV, MKV or WebM recording (also accepts AVI at engine
level). Select an approximate webcam corner if the game recording has one.
Choose 15, 30, 45 or 60 seconds. Max source: 60 minutes and 2 GiB (ordinary
engine upload limits may be lower). Standard clips remains the default.

The local engine uses bounded 2fps downscaled luma differences, independently
measuring the chosen corner and remaining gameplay region, plus bounded 16kHz
mono RMS/peak analysis. Two sustained gameplay seconds must support a candidate;
an isolated alert, webcam-only movement or speech-free footage cannot invent a
reaction. Peak candidates are ranked on relative and absolute media activity,
not on popularity. It returns up to five non-overlapping 15–60s ranges, snapping
only near genuine pauses in optional user-provided word timings. No ASR, LLM,
video-link download, automatic edits, music generation or public posting is
invoked. An unscored manual preview remains if no candidate qualifies. No
outbound completion webhook for this opt-in local workflow.

Actual H.264 review cuts retain the complete source frame, source audio and
source-clock ranges; inspect/edit them in the existing Editor. This does not
identify game-specific actions or infer an accurate webcam rectangle. Motion
such as camera cuts/loading screens can still look salient; review is essential.

Optional local YAMNet analysis is a separately vetted adapter, not bundled
weights. The UI shows an optional checkbox only when the operator explicitly
configures the local adapter. The actual pinned asset/runtime checks occur only
when selected. Experimental AudioSet labels and uncalibrated confidence are
evidence suggestions in candidate windows, never trigger/rank signals, person
or reaction claims. If interrupted/unavailable, partial labels are discarded;
the deterministic baseline remains and the result says the classifier was
unavailable.

The native upload has an exact app protocol nonce + loopback + live account
session gate, exact credentialless preflight negotiation, no direct-upload
helper or redirect, and no new public route/allowlist. One bounded
multipart lane spools on the engine data volume, validates container and
duration before enqueue, and rechecks session before submit. FFmpeg has an
explicit file/pipe protocol and known demuxer, bounded sample chunks and
allowlisted child environment. Original bytes are preserved. No new binaries,
unlicensed archive code, fonts, assets, model downloads or external provider
charges.

Synthetic tests use only colored geometric regions, silent clips and diagnostic
tone bursts. They verify two true activity suggestions, nonoverlap, static
audio alert and webcam-only false positives, silent selection, static manual
fallback, real protected queue/render/owner boundaries, and source preservation.
