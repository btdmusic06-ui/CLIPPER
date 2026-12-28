# Optional local audio-event classifier (review candidate)

This original adapter is **off by default**. It does not import the uploaded
archive's code, fetch media, download models, ship a model, install dependencies,
or replace the independent stickman generator. It accepts only already-decoded
normalized local mono PCM, not a path or URL supplied by a job or browser.
It is an optional support signal for best-moment/gaming highlights, not an
emotion, personality, identity or speech-transcription system. Audio effects can
come from gameplay, an editor, the room or a human. The model's scores are
uncalibrated; they do not prove that there was a reaction, kill, explosion or
notable action on screen. No representative gaming accuracy is claimed.

## Enablement and bounded operation

- Only a local operator can set both `CLIPEX_LOCAL_AUDIO_EVENTS=1` and
  `CLIPEX_LOCAL_YAMNET_DIR` to an absolute, local-disk directory containing
  the two exact files below. Missing opt-in, invalid files, wrong bytes,
  unavailable runtime, lane contention or budget failure returns/raises an
  explicit unavailable state. There is no model auto-download, model search,
  custom model acceptance, cloud fallback or browser-controlled model path.
- `probe_audio_events()` validates exact asset bytes and actually initializes
  the CPU session before saying available; it returns
  `{available, reason, engine}`. Do not call repeatedly in an unbounded
  polling loop. The status exposes no local paths or keys.
- `analyze_pcm(pcm, sample_rate=16000, offset_s=0.0)` (sample_rate is a
  required argument) accepts only a normalized float32 NumPy 1-D array, at most
  960,000 samples / 60 seconds. It returns zero or more (up to 32) timestamped
  allowlisted AudioSet labels in source seconds with the model score and
  `source: yamnet-local`. Quiet windows and incomplete tails are omitted;
  no synthetic filler is generated. A valid empty list means no allowlisted
  score crossed the fixed 0.65 threshold.
- Model bytes are read at exact known length and SHA-256 verified before
  initialization. A regular local file is required; Windows mapped/UNC drives
  and symlinks/junctions/reparse points are refused. On other OSes the operator
  must not configure an OS-mounted network filesystem.
- CPUExecutionProvider only (no Azure or GPU EP), one intra/inter-op thread,
  sequential execution, no ORT CPU arena/memory pattern or persistent cache.
  Each complete window is 15,600 samples / 0.975s, stride 7,680 samples / 0.48s,
  one score row of exactly 521 finite floats. The adapter only requests score
  output and validates all scores. A process-local, nonblocking single lane
  bounds concurrent init/inference. It imposes a five-second **soft** analysis
  budget checked between model calls. This is not a native process hang kill
  guarantee nor a global quota across processes. Callers must bound project-wide
  work and never silently convert unavailability into "no event."
- Labels are suggestions only; show the ordinary motion/audio heuristic when
  disabled/unavailable. Explicit user opt-in is additionally required before
  enabling this signal in an integrated gaming job; model installation and
  global enablement remain local-operator-only. The model and class-map data
  must not be embedded in the current released installer or repo.

## Asset provenance and attribution (unchanged files)

Original YAMNet model: Google / TensorFlow Models, [YAMNet](https://www.tensorflow.org/hub/tutorials/yamnet),
[original code/test](https://github.com/tensorflow/models/tree/master/research/audioset/yamnet).
Converted ONNX model: [zeropointnine/yamnet-onnx](https://github.com/zeropointnine/yamnet-onnx),
commit `ac2ca3bd45d12ec1f19f1144205ea529b4e9dedf`; identical published copy
[rostrumstudios/yamnet](https://huggingface.co/rostrumstudios/yamnet).
The weights are attributed to Google and distributed under
[Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0).
The unchanged AudioSet class map is attributed to Google AudioSet:
[official ontology/download](https://research.google.com/audioset/download.html),
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
No changes were made to either asset. If separately distributed later, retain
upstream notices, required license texts, attribution and share-alike terms
for the class map. The original CLIPEX adapter is not derived from the archive code.
Only allowlisted identifiers/display names are referenced; the complete map
remains external and is verified at runtime.

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| yamnet.onnx | 16093603 | 1510041dce24a2e9e84ec546807ac408ae496da6d1ed41bc3ccba649623f8e19 |
| yamnet_class_map.csv | 14096 | cdf24d193e196d9e95912a2667051ae203e92a2ba09449218ccb40ef787c6df2 |

The selected user's Clipper-Free.zip was matched to the exact supplied
15,204,151-byte archive (SHA256 a85915b08497829694101997e76370520486c5a68d0b997786b02e97ce7d32da).
Two unique regular, nonencrypted exact filename members were read with strict
size and digest checks into an isolated QA directory. No other member was
extracted or executed. The ONNX protobuf was inspected with external-data
loading disabled and checked with ONNX checker: IR 8; opsets default 15 and
ai.onnx.ml 2 (all actual nodes default domain), no external tensors, no
nested graph or training functions, ordinary finite convolution/shape/math
operators. Exact interface waveform float, score 521, embedding 1024 and
spectrogram 64. Runtime takes bytes only, no external model data paths.

## Offline verification

Run `tests/test_audio_events.py` with existing pytest/NumPy. To additionally
test the **real exact pinned** files, set test-only `CLIPEX_YAMNET_TEST_DIR`
to the isolated verified asset directory; neither tests nor application fetch
a model. ONNX graph audit test additionally requires existing ONNX Python
package. The tested Windows environment already had ONNX 1.24.0, ONNX Runtime
1.32.0 and NumPy 1.26.4; no installation was performed. Independent synthetic
diagnostics (silence, seeded white noise, single steady 440 Hz tone, no music
or user recordings) were chosen following [the original upstream test](https://github.com/tensorflow/models/blob/master/research/audioset/yamnet/yamnet_test.py).
Expected generic top-five classes are Silence, Static/White noise, and
Dial tone/Telephone/Busy signal respectively. Neither diagnosis nor human
reaction accuracy is implied. Actual maximum 60-second synthetic PCM call
is tested with source timestamps. Unit tests cover disabled/missing/malformed
config, mutated assets, nonfinite/out-of-bounds inputs, output and label
validation, lane release, deadline, silence, timing, event cap, and actual CPU
provider/interface. Run without explicit QA assets for fully mocked unit
coverage and transparent skips of the actual model and graph checks.
