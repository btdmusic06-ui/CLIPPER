# Optional local faceless quality engines

This is an isolated review feature, not a bundled model or a downloader. The existing
imported-picture, system-voice and caption-only workflows still work without these
optional resources. No network voice, paid AI, reference-cloning or music is enabled.

## Select the resources on the engine host

The engine operator can set the following **local process environment** variables,
using already installed trusted software and compatible model files. They are never
accepted as browser/job request parameters and are never returned by status endpoints.
Do not place keys in these values or use network shares. Select only model files,
voice packs, Python executables and dependency directories whose source you trust. Restart only the affected
engine after configuring it.

- `CLIPPER_SDXL_MODEL_DIR`: absolute directory containing a compatible local SDXL-Turbo
  Diffusers snapshot (model index, tokenizer/scheduler folders and FP16 safetensors).
  If unset, CLIPEX chooses an installed complete snapshot under the configured
  `CLIPPER_VIDEOGEN_HF_HOME` cache. `CLIPPER_VIDEOGEN_PYTHON` still selects the optional
  local CUDA runtime. Existing supported built-in pipelines use local snapshots
  with safetensors weights; no custom pipeline import, model download or cache
  migration is performed here.
- `CLIPPER_KOKORO_MODEL`: absolute path to the compatible Kokoro v1 ONNX model.
  Alternatively, when neither explicit path is set, the engine looks only for
  its own model folder's kokoro subdirectory, with files named kokoro-v1.0.onnx
  and voices-v1.0.bin (or voices-v1.0.npz). Partial or invalid explicit settings
  fail closed rather than triggering a fallback scan or download.
- `CLIPPER_KOKORO_VOICES`: absolute path to its standard local NPZ voice-pack file
  (the pack may use a .bin extension).
- `CLIPPER_KOKORO_PYTHON`: optional absolute path to the already installed trusted
  Python executable with CPU ONNX runtime and Kokoro dependencies. Defaults to the
  engine interpreter. CLIPEX does not install these dependencies.
- `CLIPPER_KOKORO_EXTRA_SITE_PACKAGES`: optional absolute dependency directory from
  an existing trusted compatible environment; appended after the selected
  interpreter's ONNX runtime and NumPy, never prepended. Leave unset for a normal
  installation. Only select a directory whose code you trust.
- `CLIPPER_KOKORO_WHISPER_MODEL`: optional absolute path to an already installed
  compatible CTranslate2 English speech-recognition model. With local faster-whisper
  installed, word timing is imported only when the spoken words match the original
  script. Otherwise CLIPEX keeps phrase-based estimates; it does not rewrite the
  captions or silently send them elsewhere.

## Use the faceless workshop

1. Choose a story topic and write/review the actual narration.
2. On **Voice**, select one of the Kokoro presets *only if detected*. They are
   fixed standard English narration presets: up to 28 supported names grouped
   by American/British English and female/male preset. Each detected voice must
   have a valid finite v1 voice tensor in the trusted local pack. Accent follows
   the actual phonemizer locale; emotional style or cloned identity is not promised.
   The Voice step includes local setup guidance and a recheck button. Readiness
   checks local files and dependencies; actual inference is checked on generation.
3. On **Look**, Natural Documentary provides softer real-world light, simpler
   compositions and less stylized colors. On Captions, select Documentary subtitles for quieter phrase-length captions
   without word flashes, or keep any existing caption style. Long prompts should place important
   visible details first, within the model's token limit.
4. On **Motion**, select local AI scenes with the configured cache, or explicitly
   choose your own pictures. This feature never silently substitutes imported art,
   a remote model or a different voice.
5. Review and export.

Kokoro is CPU-only in this integration, with bounded local phrase synthesis and
small sentence pauses. The finished narration is leveled conservatively. Its
caption timing metadata identifies actual local Whisper alignment versus
phrase-estimated timing. No bundled music or protected recordings are included.

Readiness checks do not load large models. If rendering fails due to hardware or
incompatible files, the user sees a generic local setup failure without any private
paths or raw subprocess messages. Keep the existing renderer and caption-only
workflow available while optional hardware/dependency problems are resolved.

## Trust boundary

Optional workers are launched with Python isolated mode, a restricted set of OS
and runtime environment variables, and engine-owned scratch/cache paths where
supplied. Inherited Python module paths, app/session/provider variables and
implicit Hugging Face tokens are not passed to workers. The engine operator's
explicitly configured Python/ONNX/CUDA packages and model files remain trusted
inputs. The local-file and safetensors checks establish a usable file layout,
not the authenticity or provenance of weights.

Python-level socket guards and offline loader flags help prevent accidental
network use. They are **not an OS sandbox**: native extensions, trusted local
executables or compromised dependencies are not confined by these Python
guards. For strict network isolation, run the engine/workers in an independently
configured OS-level restricted environment. The Studio has no browser endpoint
for selecting arbitrary executables or server file paths.
