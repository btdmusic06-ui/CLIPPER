# macOS native local-engine review

This is a test-only source candidate based on the published Windows 1.0.26 engine. It does not certify a Mac installer, native Mac inference, or feature parity with CUDA-enabled Windows. The desktop shell and packaging are reviewed separately.

## Supported runtime contract

| Mac | Local editing engine | Other mode |
| --- | --- | --- |
| Apple Silicon, macOS 14+ | Native ARM64 CPython 3.12, pinned CPU wheels, native FFmpeg/ffprobe. Must pass native preflight | Explicit **Open CLIPEX online** if setup is unavailable or fails |
| Intel or a Rosetta x86_64 process | Not yet supported with current secure native dependency wheels | Native macOS shell, explicit **Open CLIPEX online** in the default browser |
| macOS older than 14 | Native local engine is not supported by this dependency set | Explicit online mode if the desktop shell itself supports that OS |

Reason for the Intel limitation: the current cryptography release no longer supports macOS x86_64 or publishes its wheels. Earlier Intel wheels are unsupported and miss later security updates. The current ONNX Runtime release also lacks Intel macOS wheels. Do not silently downgrade, ship unverified compiled security libraries, implement replacement cryptography, or pretend that Intel local inference has been tested. Source-build feasibility would need upstream support and real, repeatable native Intel security testing. The desktop shell can be compiled separately for each architecture; opening the website is an explicit different mode, not remote execution of local editing. It does not automatically upload files. Hosted processing still depends on the availability of the existing hosted backend.

Primary references: [CTranslate2 installation](https://opennmt.net/CTranslate2/installation), [CTranslate2 hardware support](https://opennmt.net/CTranslate2/hardware_support.html), [Faster-Whisper CPU usage](https://github.com/SYSTRAN/faster-whisper), [cryptography supported platforms](https://cryptography.io/en/stable/installation/), [cryptography security support and changelog](https://cryptography.io/en/stable/security/), [PyTorch Intel macOS deprecation](https://pytorch.org/blog/pytorch2-2/), [uv platform-specific dependency resolution](https://docs.astral.sh/uv/concepts/resolution/).

## Setup and local storage

Use a native managed Python 3.12 virtual environment. `desktop/engine/requirements-macos.txt` is a distinct, exact, hash-locked ARM64 dependency list generated from `requirements-macos.in`. The Windows `requirements.txt` is unchanged. Resolution used official PyPI, `MACOSX_DEPLOYMENT_TARGET=14.0`, binary-only mode, and a native ARM target. Each of the 54 pinned packages had a non-yanked compatible official ARM macOS 14 / CPython 3.12 wheel with a matching hash when checked. On the Mac use `uv pip install --only-binary :all: --require-hashes --index-url https://pypi.org/simple -r requirements-macos.txt --python <managed venv/bin/python>`; do not build third-party source distributions during first run.

Require native FFmpeg and ffprobe with `libx264` and `libass`; the shell must verify the user's existing executable before setup. A conventional ARM Homebrew installation may be found under `/opt/homebrew/bin`. Installing system software or Homebrew is a separate user action; no automatic administrator privileges, shell install scripts, or unverified binary downloads. The Python engine uses explicit `CLIPPER_HOME`, `CLIPPER_DATA`, `CLIPPER_MODELS`, `CLIPPER_BIN`, `HF_HOME` values from Electron and writable per-user defaults in `~/Library/Application Support/CLIPPER` when no path is specified. An isolated data override never falls back to the real desktop `.env` or model folders. The engine is bound to `127.0.0.1`; authentication, ownership, CSRF/origin protection and local token encryption are retained.

Before starting local editing, run `python -m clipper.macos_preflight` from the resource source root using the managed Python. A success requires an actual native Apple Silicon Mac with macOS 14+, Python 3.12, core imports, CPU INT8 compute type, ONNX CPU provider, authenticated encryption round trip, SQLite FTS5, and a tiny real CPU H.264 + ASS encode verified by ffprobe. No project/customer records or model weights are read/downloaded by this preflight. `--portable` on Windows/Linux checks portable primitives only; `native_supported` and `ready` remain false there. Do not confuse an import check with real speech-to-text inference.

## Feature boundaries

- Local upload/authorized direct-video-file import, FFmpeg CPU clip editing, caption rendering and Creative Studio's deterministic 2D and simulated 2.5D photo-to-video motion use portable primitives. YouTube media downloads and scraping remain disabled. The Mac path does not use NVENC, CUDA, or pretend to support Metal generation. Native functional testing must still establish performance and fidelity on a real Mac.
- Faster-Whisper selects CPU INT8; the first real transcription may need the user's chosen compatible Whisper model download (the preflight does not download one). Once cached, transcription is local. Manually supplied transcripts do not require a speech model. Do not prefetch large models.
- OpenCV Haar detection and existing center-crop fallback remain. PyTorch, pyannote and InsightFace are not part of the default Mac setup. Their CUDA-only neural paths and heavy AI video-generation/faceless pipelines are not supported or silently simulated; users can use deterministic Creative motion or choose the explicit online mode.
- Local background removal requires the verified ONNX CPU provider and its separate one-time IS-Net model preparation (approximately 171 MiB). Without the runtime, the user sees an unavailable state rather than a model download. Optional local OCR requires a working OCR binary; uncertain source captions retain manual controls.
- Local system sound generation for dubbing may use preinstalled macOS system voices (`say`) and FFmpeg. Voice choice is matched to installed language metadata; input text is passed by a private temporary file, not as command options. Native speech execution is unverified until real Mac testing. Voice Studio neural Edge voices explicitly require internet, and local AI text/translation features require an existing loopback Ollama model. No paid API or automatic remote model fallback.

## Residual dependency security

The public OSV version audit on the 54-package lock found one current moderate Pillow 13.0.0 advisory ([GHSA-rr9w-vmjp-9cg9](https://github.com/advisories/GHSA-rr9w-vmjp-9cg9)): specifically ImageMath signed integer divide/modulo on a crafted mode-I image can crash a process. No fixed Pillow release was available when reviewed. CLIPEX does not use ImageMath divide/modulo or evaluate ImageMath expressions; Creative image uploads are limited to still PNG, JPEG and WebP with dimension/byte bounds. This is not a claim that Pillow or all media formats are vulnerability-free. Keep the latest version, review when a fix becomes available, and do not execute crafted exploit inputs.

## Native test gates (required before distributing as working local engine)

1. Run actual first-run bootstrap and this readiness preflight on an Apple Silicon Mac running macOS 14 or newer. Keep all test user data isolated; no public provider credentials.
2. Launch `python -m clipper.desktop_serve` from a fixture resource directory with a space in the path. Verify loopback bind and sign-in/restart, account isolation and no external network exposure.
3. Run `tests/test_macos_runtime.py`, `tests/test_desktop_serve.py`, `tests/test_creative_video.py`, `tests/test_creative_motion.py`, `tests/test_direct_upload.py`, `tests/test_auth.py`, `tests/test_source_caption_policy.py` with fixture media, no model downloads and no live user actions. Verify actual MP4/ASS outputs, non-burned caption policy and CPU path, optional native `say` synthesis with installed voices, installed-app UI, and current system library compatibility. Physical Mac inference remains separate from CPU-type availability.
4. Verify the Intel shell never downloads/installs an unsupported native engine and only opens the online experience by explicit user choice. Do not release unverified archives, claim native Mac inference on an unsupported machine, or substitute Windows tests for native Mac execution.
