"""Optional, local-only audio-event suggestions from one vetted YAMNet artifact.

No network, media acquisition, model download, or arbitrary model loading. Not a
speech/person/emotion classifier. Callers must explicitly enable it on the local
operator's machine and distinguish unavailability from a valid empty result.
"""
from __future__ import annotations

import csv
import hashlib
import io
import math
import os
from pathlib import Path
import re
import stat
import threading
import time
from typing import Final

_ENABLED: Final = "CLIPEX_LOCAL_AUDIO_EVENTS"
_DIRECTORY: Final = "CLIPEX_LOCAL_YAMNET_DIR"
_MODEL: Final = ("yamnet.onnx", 16093603, "1510041dce24a2e9e84ec546807ac408ae496da6d1ed41bc3ccba649623f8e19")
_MAP: Final = ("yamnet_class_map.csv", 14096, "cdf24d193e196d9e95912a2667051ae203e92a2ba09449218ccb40ef787c6df2")
_RATE: Final = 16000
_WINDOW: Final = 15600
_HOP: Final = 7680
_MAX_SAMPLES: Final = 60 * _RATE
_MAX_EVENTS: Final = 32
_MIN_SCORE: Final = 0.65
_MIN_RMS: Final = 0.003
# The known fixed-shape window is independently verified to yield one 521-class
# output row. Do not send an entire arbitrarily long recording into the model.
_WINDOW_BUDGET_SECONDS: Final = 5.0
_LANE = threading.BoundedSemaphore(1)

# Explicit AudioSet class IDs and exact display names from the pinned map.
# Labels suggest audible content only (e.g. an in-game explosion, not a person).
# No identity, age, emotion, speech content, or generic "excitement" inference.
_LABELS: Final = {
    6: "Shout", 8: "Whoop", 9: "Yell", 11: "Screaming", 13: "Laughter",
    15: "Giggle", 16: "Snicker", 17: "Belly laugh", 18: "Chuckle, chortle",
    58: "Clapping", 61: "Cheering", 62: "Applause", 420: "Explosion",
}


class AudioEventUnavailable(RuntimeError):
    """Optional classifier is disabled, not ready, busy, or failed safely."""


def _local_directory(raw: str) -> Path:
    # Operator-controlled environment only, never supplied by a browser/job.
    if not raw or len(raw) > 1024 or "\x00" in raw:
        raise AudioEventUnavailable("Local audio-event model folder is not configured.")
    folder = Path(raw)
    if not folder.is_absolute() or ".." in folder.parts:
        raise AudioEventUnavailable("Audio-event model folder must be an absolute local path.")
    if os.name == "nt":
        # Reject UNC, device paths, and mapped drives (which would permit remote I/O).
        if not re.fullmatch(r"[A-Za-z]:", folder.drive):
            raise AudioEventUnavailable("Audio-event model requires a local disk.")
        import ctypes
        if ctypes.windll.kernel32.GetDriveTypeW(folder.anchor) not in (2, 3):
            raise AudioEventUnavailable("Audio-event model requires a local disk.")
    try:
        # Refuse symlink/junction/reparse traversal for every existing component.
        for item in (folder, *folder.parents):
            info = item.lstat()
            if (not stat.S_ISDIR(info.st_mode) or stat.S_ISLNK(info.st_mode)
                    or getattr(info, "st_file_attributes", 0) & 0x400):
                raise AudioEventUnavailable("Audio-event model folder has an unsupported link.")
    except OSError:
        raise AudioEventUnavailable("Local audio-event model folder is unavailable.") from None
    return folder


def _read_pinned(folder: Path, asset: tuple[str, int, str]) -> bytes:
    name, size, digest = asset
    path = folder / name
    try:
        info = path.lstat()
        if (not stat.S_ISREG(info.st_mode) or stat.S_ISLNK(info.st_mode)
                or getattr(info, "st_file_attributes", 0) & 0x400
                or info.st_size != size):
            raise AudioEventUnavailable("Local audio-event asset does not match the reviewed file.")
        # Pass bytes, never a path, to the ONNX parser/runtime. On platforms that
        # support it, no-follow also prevents a final-component symlink race.
        fd = os.open(path, os.O_RDONLY | getattr(os, "O_BINARY", 0) | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0))
        with os.fdopen(fd, "rb") as stream:
            now = os.fstat(stream.fileno())
            if not stat.S_ISREG(now.st_mode) or now.st_size != size:
                raise AudioEventUnavailable("Local audio-event asset does not match the reviewed file.")
            data = stream.read(size + 1)
    except OSError:
        raise AudioEventUnavailable("Required local audio-event asset is unavailable.") from None
    if len(data) != size or hashlib.sha256(data).hexdigest() != digest:
        raise AudioEventUnavailable("Local audio-event asset does not match the reviewed digest.")
    return data


def _validate_map(data: bytes) -> None:
    try:
        reader = csv.DictReader(io.StringIO(data.decode("utf-8"), newline=""))
        if reader.fieldnames != ["index", "mid", "display_name"]:
            raise ValueError("header")
        rows = list(reader)
        if len(rows) != 521:
            raise ValueError("class count")
        for index, row in enumerate(rows):
            if (row["index"] != str(index) or not row["mid"] or not row["display_name"]
                    or (index in _LABELS and row["display_name"] != _LABELS[index])):
                raise ValueError("class mismatch")
    except (ValueError, KeyError, TypeError, csv.Error):
        raise AudioEventUnavailable("Local audio-event class map failed validation.") from None


def _load_session(folder: Path):
    # The exact model hash was verified against the pinned upstream conversion;
    # graph inspection/checker confirmed no external data, custom operators,
    # graph-control or training functions. Do not accept another model hash.
    model = _read_pinned(folder, _MODEL)
    _validate_map(_read_pinned(folder, _MAP))
    try:
        import onnxruntime as ort
        options = ort.SessionOptions()
        options.intra_op_num_threads = 1
        options.inter_op_num_threads = 1
        options.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
        options.enable_cpu_mem_arena = False
        options.enable_mem_pattern = False
        options.enable_profiling = False
        options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_BASIC
        # No GPU, cloud/Azure EP, provider fallback, custom operator registration,
        # or on-disk optimized-model/cache. Only the exact validated bytes.
        session = ort.InferenceSession(model, sess_options=options, providers=["CPUExecutionProvider"])
        inputs, outputs = session.get_inputs(), session.get_outputs()
        if (session.get_providers() != ["CPUExecutionProvider"] or len(inputs) != 1
                or inputs[0].name != "waveform" or inputs[0].type != "tensor(float)"
                or len(inputs[0].shape) != 1 or len(outputs) != 3):
            raise ValueError("Unexpected model interface")
        for output, name, width in zip(outputs, ("output_0", "output_1", "output_2"), (521, 1024, 64)):
            if (output.name != name or output.type != "tensor(float)"
                    or len(output.shape) != 2 or output.shape[1] != width):
                raise ValueError("Unexpected model interface")
    except Exception:
        # Never echo runtime exceptions/paths or use an alternate provider.
        raise AudioEventUnavailable("Reviewed CPU audio-event runtime is unavailable.") from None
    return session


def _checked_pcm(pcm, sample_rate: int, offset_s: float):
    import numpy as np
    if (type(sample_rate) is not int or sample_rate != _RATE
            or not isinstance(pcm, np.ndarray) or pcm.dtype != np.float32
            or pcm.ndim != 1 or not 1 <= pcm.size <= _MAX_SAMPLES
            or not np.isfinite(pcm).all()
            or np.min(pcm) < -1.0 or np.max(pcm) > 1.0):
        raise ValueError("Expected bounded normalized mono float32 PCM at 16000 Hz (at most 60s).")
    if (isinstance(offset_s, bool) or not isinstance(offset_s, (int, float))
            or not math.isfinite(offset_s) or not 0 <= offset_s <= 86400):
        raise ValueError("Invalid source time offset.")
    # Copy to a bounded independent buffer so a caller cannot mutate PCM while
    # inference (a native operation which can release the GIL) is in progress.
    return np.array(pcm, dtype=np.float32, order="C", copy=True)


def _events(session, pcm, offset_s: float) -> list[dict]:
    import numpy as np
    deadline = time.monotonic() + _WINDOW_BUDGET_SECONDS
    candidates: list[dict] = []
    last_by_label: dict[str, dict] = {}
    for start in range(0, pcm.size - _WINDOW + 1, _HOP):
        if time.monotonic() >= deadline:
            raise AudioEventUnavailable("Audio-event analysis reached its local time budget.")
        # Only complete windows: no synthetic pad or invented coverage of tails.
        window = pcm[start:start + _WINDOW]
        if float(np.sqrt(np.mean(window * window, dtype=np.float64))) < _MIN_RMS:
            continue
        try:
            scores = session.run(["output_0"], {"waveform": window})[0]
            if (not isinstance(scores, np.ndarray) or scores.dtype != np.float32
                    or scores.shape != (1, 521) or not np.isfinite(scores).all()
                    or np.min(scores) < 0.0 or np.max(scores) > 1.0):
                raise ValueError("Invalid score matrix")
        except Exception:
            raise AudioEventUnavailable("Audio-event model returned an invalid result.") from None
        # Between fixed, independently checked model calls. This is a soft time
        # budget, not an OS-level kill guarantee for a faulty native runtime.
        if time.monotonic() >= deadline:
            raise AudioEventUnavailable("Audio-event analysis reached its local time budget.")
        index = max(_LABELS, key=lambda idx: float(scores[0, idx]))
        score = float(scores[0, index])
        if score < _MIN_SCORE:
            continue
        label = _LABELS[index]
        begin = round(offset_s + start / _RATE, 6)
        end = round(offset_s + (start + _WINDOW) / _RATE, 6)
        prior = last_by_label.get(label)
        if prior and begin <= prior["end"] and end - prior["start"] <= 5.0:
            prior["end"] = end
            prior["score"] = max(prior["score"], round(score, 4))
        else:
            event = {"label": label, "start": begin, "end": end,
                     "score": round(score, 4), "source": "yamnet-local"}
            candidates.append(event)
            last_by_label[label] = event
    strongest = sorted(candidates, key=lambda event: (-event["score"], event["start"], event["label"]))[:_MAX_EVENTS]
    return sorted(strongest, key=lambda event: (event["start"], event["end"], event["label"]))


def probe_audio_events() -> dict:
    """Verify opt-in, exact assets and CPU runtime; disclose no paths or keys."""
    try:
        if os.environ.get(_ENABLED) != "1":
            raise AudioEventUnavailable("Local audio-event model is disabled.")
        if not _LANE.acquire(blocking=False):
            raise AudioEventUnavailable("Local audio-event model is busy.")
        try:
            import numpy  # noqa: F401 - actual PCM runtime prerequisite
            folder = _local_directory(os.environ.get(_DIRECTORY, ""))
            _load_session(folder)
        finally:
            _LANE.release()
    except AudioEventUnavailable as exc:
        return {"available": False, "reason": str(exc), "engine": None}
    except Exception:
        return {"available": False, "reason": "Local audio-event runtime is unavailable.", "engine": None}
    return {"available": True, "reason": None, "engine": "yamnet-local"}


def analyze_pcm(pcm, sample_rate: int, offset_s: float = 0.0) -> list[dict]:
    """Return bounded, non-calibrated audio-event suggestions in source seconds.

    Only a local operator can opt in via the two environment variables. No file,
    URL or model path is accepted from jobs. A valid [] means no allowlisted
    label crossed the threshold, not that no notable event happened. A typed
    AudioEventUnavailable means a caller should preserve its existing heuristic
    and accurately show that the optional classifier did not run.
    """
    if os.environ.get(_ENABLED) != "1":
        raise AudioEventUnavailable("Local audio-event model is disabled.")
    if not _LANE.acquire(blocking=False):
        raise AudioEventUnavailable("Local audio-event model is busy.")
    try:
        try:
            bounded = _checked_pcm(pcm, sample_rate, offset_s)
        except ImportError:
            raise AudioEventUnavailable("Local audio-event runtime is unavailable.") from None
        folder = _local_directory(os.environ.get(_DIRECTORY, ""))
        session = _load_session(folder)
        return _events(session, bounded, float(offset_s))
    finally:
        _LANE.release()
