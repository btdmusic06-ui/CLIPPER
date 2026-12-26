# CLIPEX native macOS review (test-only)

This branch is based on the shipped Windows 1.0.26 source. It does not claim a new
public release/version. The original electron-builder Windows config, updater
feed, and installer remain unchanged.

## Platform support

- **Apple Silicon (arm64), macOS 14+:** scoped local CPU-only AI engine candidate.
  One-time setup downloads the app's managed Python 3.12 and hash-locked native
  wheels. The user must have a trusted native FFmpeg + ffprobe pair (e.g. their
  existing Homebrew installation). CLIPEX does not install Homebrew, global
  packages or system dependencies, request sudo, or alter OS security policy.
  Speech-model downloads occur only when that model is needed. No CUDA/NVIDIA,
  Windows-only acceleration or unverified Metal/MPS parity is claimed.
- **Intel (x64) or older Mac shell (macOS 12+):** native Electron shell, local AI
  engine explicitly unavailable. Current secure dependencies no longer support
  Intel macOS; do not install old vulnerable wheels or imply unsupported local
  inference. The user may click **Open CLIPEX online** to open the existing
  official website in their default browser. That is a separate online service,
  subject to its existing availability; no file is automatically uploaded.
- Mac app files are under the normal user-specific Application Support directory.
  The isolated engine and media home is Application Support/CLIPPER unless the
  user explicitly sets CLIPPER_DESKTOP_HOME for testing; Effects output uses the
  normal Movies directory and reveals files in Finder.

## Native test package

On a matching Mac with Node 22, uv, FFmpeg and ffprobe from trusted sources:

    cd desktop
    npm ci
    npm run typecheck
    npm test
    npm run package:mac-test
    node scripts/smoke-macos.mjs

The Mac-specific config produces architecture-specific test DMG and ZIP files in
release-macos. It uses an ad-hoc signature for local native-host verification; it
does NOT have an Apple Developer ID certificate or notarization. This is not a
public distributable or Mac App Store build. Do not remove quarantine, bypass
Gatekeeper, or guide customers to install an untrusted artifact. A trusted public
Mac release requires appropriate signing and notarization independently tested
with normal security settings. Electron 38 is kept here to preserve verified
Windows lineage; review a supported Electron upgrade and regression-test both
platforms before a trusted public Mac release.

Mac automatic updating is intentionally disabled for test packages; no Mac test
manifest or asset is sent to the public Windows release repository. Future
Developer-ID-signed Mac auto-updates require separate Mac ZIP/DMG, verified
architecture-specific manifests and an appropriate release policy. Existing
Windows NSIS update metadata must never be overwritten.

The macOS CI uses standard free public-repository native labels macos-15
(arm64) and macos-15-intel (x64), no paid larger runners and no caching or
artifact upload by default. A manual optional one-day artifact upload is only
for a separately verified/approved storage allowance; Action artifacts on a
public source repo are not a private distribution channel. No signing secrets,
release credentials or customer data enter this workflow. CI checks actual
app architecture, ad-hoc signature, DMG/ZIP integrity, native shell startup,
offline Intel fallback, Apple Silicon CPU photo-motion render via real local
UI/API, media Range and unscored editor handoff, window close/reopen, and absence
of a live updater feed. No real account, paid API, inference model download, or
external social actions.

## Reference docs

- https://www.electron.build/v26/docs/mac/
- https://www.electron.build/docs/features/auto-update/
- https://www.electronjs.org/blog/electron-38-0
- https://docs.github.com/en/actions/reference/runners/github-hosted-runners
- https://docs.github.com/en/billing/concepts/product-billing/github-actions
