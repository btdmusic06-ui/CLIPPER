"""Optional analysis backends with honest capability detection and fallbacks."""

from clipper.analysis.detect import probe_optional_engines
from clipper.analysis.diarization import diarize_speakers, assign_speakers
from clipper.analysis.faces import insightface_available, detect_faces_insightface
from clipper.analysis.clipsai_backend import clipsai_available, find_clip_windows

__all__ = [
    'probe_optional_engines',
    'diarize_speakers',
    'assign_speakers',
    'insightface_available',
    'detect_faces_insightface',
    'clipsai_available',
    'find_clip_windows',
]
