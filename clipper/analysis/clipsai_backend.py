"""Optional ClipsAI clip-boundary finder. Falls back to CLIPPER intelligence windows."""
from __future__ import annotations

from pathlib import Path
from typing import Any


def clipsai_available() -> bool:
    try:
        import clipsai  # noqa: F401
        return True
    except Exception:
        return False


def find_clip_windows(
    source_path: str | Path,
    *,
    min_duration: float = 15,
    max_duration: float = 90,
) -> dict[str, Any]:
    """Return ClipsAI windows in seconds, or an honest unavailable payload."""
    if not clipsai_available():
        return {
            'engine': 'clipper-intelligence',
            'available': False,
            'reason': 'clipsai is not installed',
            'windows': [],
        }
    try:
        import clipsai
        transcriber = clipsai.Transcriber()
        transcription = transcriber.transcribe(audio_file_path=str(source_path))
        finder = clipsai.ClipFinder(
            min_clip_duration=int(min_duration),
            max_clip_duration=int(max_duration),
        )
        clips = finder.find_clips(transcription=transcription)
    except Exception as exc:
        return {
            'engine': 'clipper-intelligence',
            'available': False,
            'reason': f'clipsai failed: {str(exc)[:220]}',
            'windows': [],
        }

    windows: list[dict[str, float]] = []
    for clip in clips or []:
        try:
            start = float(getattr(clip, 'start_time', 0))
            end = float(getattr(clip, 'end_time', 0))
        except (TypeError, ValueError):
            continue
        if end > start:
            windows.append({'start': round(start, 3), 'end': round(end, 3)})
    if not windows:
        return {
            'engine': 'clipper-intelligence',
            'available': False,
            'reason': 'clipsai returned no windows',
            'windows': [],
        }
    return {
        'engine': 'clipsai',
        'available': True,
        'reason': None,
        'windows': windows,
    }


def words_in_window(words: list[dict[str, Any]], start: float, end: float) -> list[dict[str, Any]]:
    return [w for w in words if float(w['end']) > start and float(w['start']) < end]
