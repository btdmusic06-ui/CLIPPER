"""Runtime probes for optional analysis engines. Never invents availability."""
from __future__ import annotations

import importlib.util
import os
from typing import Any


def _spec(name: str) -> bool:
    try:
        return importlib.util.find_spec(name) is not None
    except (ImportError, ValueError, ModuleNotFoundError):
        return False


def _version(dist_name: str) -> str | None:
    try:
        from importlib.metadata import version
        return version(dist_name)
    except Exception:
        return None


def probe_optional_engines() -> dict[str, Any]:
    """Return installed/active status for TwistClip-style analysis extras."""
    hf_token = bool((os.environ.get('HF_TOKEN') or os.environ.get('HUGGINGFACE_TOKEN') or '').strip())

    whisper = _spec('faster_whisper')
    av_ok = _spec('av')
    pyannote = _spec('pyannote.audio') or _spec('pyannote')
    insight = _spec('insightface')
    onnx = _spec('onnxruntime')
    clipsai = _spec('clipsai')
    numpy_ok = _spec('numpy')
    opencv = _spec('cv2')

    pyannote_ready = bool(pyannote and hf_token)
    insight_ready = bool(insight and onnx)

    return {
        'faster_whisper': {
            'installed': whisper,
            'available': whisper,
            'version': _version('faster-whisper') if whisper else None,
            'active': whisper,
            'fallback': None if whisper else 'manual transcript JSON required',
        },
        'av': {
            'installed': av_ok,
            'available': av_ok,
            'version': _version('av') if av_ok else None,
            'active': av_ok,
            'fallback': None if av_ok else 'ffmpeg audio decode',
        },
        'pyannote': {
            'installed': pyannote,
            'available': pyannote_ready,
            'version': _version('pyannote.audio') if pyannote else None,
            'hf_token': hf_token,
            'active': pyannote_ready,
            'fallback': None if pyannote_ready else (
                'HF_TOKEN required for pyannote.audio' if pyannote and not hf_token
                else 'single-speaker heuristic (no diarization model)'
            ),
        },
        'insightface': {
            'installed': insight,
            'available': insight_ready,
            'version': _version('insightface') if insight else None,
            'onnxruntime': onnx,
            'active': insight_ready,
            'fallback': None if insight_ready else (
                'opencv haar + mouth-activity tracking' if opencv else 'center crop'
            ),
        },
        'onnxruntime': {
            'installed': onnx,
            'available': onnx,
            'version': _version('onnxruntime') if onnx else None,
            'active': onnx,
        },
        'clipsai': {
            'installed': clipsai,
            'available': clipsai,
            'version': _version('clipsai') if clipsai else None,
            'active': clipsai,
            'fallback': None if clipsai else 'CLIPPER intelligence candidate windows',
        },
        'numpy': {
            'installed': numpy_ok,
            'available': numpy_ok,
            'version': _version('numpy') if numpy_ok else None,
        },
        'opencv': {
            'installed': opencv,
            'available': opencv,
            'version': _version('opencv-python-headless') or _version('opencv-python') if opencv else None,
        },
    }
