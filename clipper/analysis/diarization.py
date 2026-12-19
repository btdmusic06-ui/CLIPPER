"""Speaker diarization via pyannote.audio, with a deterministic single-speaker fallback."""
from __future__ import annotations

import os
from pathlib import Path
from typing import Any


def _hf_token() -> str:
    return (os.environ.get('HF_TOKEN') or os.environ.get('HUGGINGFACE_TOKEN') or '').strip()


def diarize_speakers(media_path: str | Path) -> dict[str, Any]:
    """Return speaker turns for ``media_path``.

    When pyannote.audio is missing or HF_TOKEN is unset, returns a single
    speaker covering the whole file only if duration can be probed; otherwise
    an empty turn list. Never fabricates speaker identities.
    """
    path = Path(media_path)
    token = _hf_token()
    try:
        from pyannote.audio import Pipeline  # type: ignore
    except Exception as exc:
        return {
            'engine': 'fallback-single-speaker',
            'available': False,
            'reason': f'pyannote.audio unavailable: {exc.__class__.__name__}',
            'speakers': [],
            'turns': [],
        }

    if not token:
        return {
            'engine': 'fallback-single-speaker',
            'available': False,
            'reason': 'HF_TOKEN is not set; pyannote.audio models cannot be loaded',
            'speakers': [],
            'turns': [],
        }

    try:
        pipeline = Pipeline.from_pretrained(
            'pyannote/speaker-diarization-3.1',
            use_auth_token=token,
        )
        diarization = pipeline(str(path))
    except Exception as exc:
        return {
            'engine': 'fallback-single-speaker',
            'available': False,
            'reason': f'pyannote.audio failed: {str(exc)[:220]}',
            'speakers': [],
            'turns': [],
        }

    turns: list[dict[str, Any]] = []
    speakers: set[str] = set()
    for turn, _, speaker in diarization.itertracks(yield_label=True):
        label = str(speaker)
        speakers.add(label)
        turns.append({
            'start': round(float(turn.start), 3),
            'end': round(float(turn.end), 3),
            'speaker': label,
        })
    turns.sort(key=lambda t: (t['start'], t['end']))
    return {
        'engine': 'pyannote.audio',
        'available': True,
        'reason': None,
        'speakers': sorted(speakers),
        'turns': turns,
    }


def assign_speakers(words: list[dict[str, Any]], turns: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Attach the overlapping speaker label to each word. Unmatched words stay unlabeled."""
    if not words:
        return words
    if not turns:
        return [dict(w) for w in words]
    out: list[dict[str, Any]] = []
    for word in words:
        start = float(word['start'])
        end = float(word['end'])
        mid = (start + end) / 2.0
        label = None
        best_overlap = 0.0
        for turn in turns:
            ov = min(end, float(turn['end'])) - max(start, float(turn['start']))
            if ov > best_overlap:
                best_overlap = ov
                label = turn['speaker']
            elif label is None and float(turn['start']) <= mid <= float(turn['end']):
                label = turn['speaker']
        item = dict(word)
        if label and best_overlap > 0:
            item['speaker'] = label
        out.append(item)
    return out
