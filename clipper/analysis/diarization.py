"""Speaker diarization via pyannote.audio, with a deterministic single-speaker fallback."""
from __future__ import annotations

import os
import subprocess
import tempfile
from pathlib import Path
from typing import Any

from clipper import media_env


def _hf_token() -> str:
    return (os.environ.get('HF_TOKEN') or os.environ.get('HUGGINGFACE_TOKEN') or '').strip()


def _checkpoint_globals():
    """Allow the types pyannote stores in its checkpoints.

    Since torch 2.6, torch.load only unpickles allow-listed types. Naming them
    keeps that protection, unlike loading with weights_only=False.
    """
    import torch
    from pyannote.audio.core.task import Problem, Resolution, Specifications

    return torch.serialization.safe_globals(
        [torch.torch_version.TorchVersion, Problem, Resolution, Specifications]
    )


def _extract_wav(media_path: Path, wav_path: Path) -> None:
    """Write 16 kHz mono audio. torchaudio on Windows cannot open video containers."""
    subprocess.run(
        [media_env.ffmpeg_bin(), '-v', 'error', '-nostdin', '-y', '-i', str(media_path),
         '-vn', '-ac', '1', '-ar', '16000', str(wav_path)],
        check=True, capture_output=True, timeout=1800,
    )


def diarize_speakers(media_path: str | Path) -> dict[str, Any]:
    """Return speaker turns for ``media_path``.

    When pyannote.audio is missing or HF_TOKEN is unset, returns a single
    speaker covering the whole file only if duration can be probed; otherwise
    an empty turn list. Never fabricates speaker identities.
    """
    path = Path(media_path)
    token = _hf_token()
    if not token:
        return {
            'engine': 'fallback-single-speaker',
            'available': False,
            'reason': 'HF_TOKEN is not set; pyannote.audio models cannot be loaded',
            'speakers': [],
            'turns': [],
        }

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

    try:
        with _checkpoint_globals():
            pipeline = Pipeline.from_pretrained(
                'pyannote/speaker-diarization-3.1',
                use_auth_token=token,
            )
        if pipeline is None:
            raise RuntimeError('model access denied; check HF_TOKEN and accept the model terms')
        with tempfile.TemporaryDirectory() as tmp:
            wav = Path(tmp) / 'audio.wav'
            _extract_wav(path, wav)
            diarization = pipeline(str(wav))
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
