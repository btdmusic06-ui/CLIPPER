"""Speaker diarization via pyannote.audio (when HF_TOKEN is set) with a local
token-free neural fallback using Silero VAD + SpeechBrain ECAPA-TDNN embeddings.
"""
from __future__ import annotations

import importlib.util
import os
import subprocess
import tempfile
import threading
from pathlib import Path
from typing import Any

from clipper import media_env

_ECAPA_LOCK = threading.Lock()
_ECAPA_MODEL: Any = None
_SAMPLE_RATE = 16000


def resolve_hf_token() -> str:
    """Return a Hugging Face token from standard env vars or local HF cache, or empty string."""
    for name in (
        'HF_TOKEN',
        'HUGGINGFACE_HUB_TOKEN',
        'HUGGING_FACE_HUB_TOKEN',
        'HUGGINGFACE_TOKEN',
    ):
        val = (os.environ.get(name) or '').strip()
        if val:
            return val

    hf_home = (os.environ.get('HF_HOME') or '').strip()
    cache_candidates = []
    if hf_home:
        cache_candidates.append(Path(hf_home) / 'token')
    cache_candidates.append(Path.home() / '.cache' / 'huggingface' / 'token')
    for token_path in cache_candidates:
        try:
            if token_path.is_file():
                val = token_path.read_text(encoding='utf-8', errors='ignore').strip()
                if val:
                    return val
        except OSError:
            continue
    return ''


def _hf_token() -> str:
    return resolve_hf_token()


def local_diarization_available() -> bool:
    """Return True when local neural diarization dependencies are installed."""
    required = ('speechbrain', 'torch', 'sklearn', 'soundfile', 'numpy')
    for mod in required:
        try:
            if importlib.util.find_spec(mod) is None:
                return False
        except (ImportError, ValueError, ModuleNotFoundError):
            return False
    return True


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
         '-vn', '-ac', '1', '-ar', str(_SAMPLE_RATE), str(wav_path)],
        check=True, capture_output=True, timeout=1800,
    )


def _load_ecapa_model() -> Any:
    """Lazily load and cache the ungated SpeechBrain ECAPA-TDNN speaker encoder."""
    global _ECAPA_MODEL
    if _ECAPA_MODEL is not None:
        return _ECAPA_MODEL
    with _ECAPA_LOCK:
        if _ECAPA_MODEL is not None:
            return _ECAPA_MODEL
        os.environ.setdefault('HF_HUB_DISABLE_SYMLINKS_WARNING', '1')
        import torch
        from speechbrain.inference.speaker import EncoderClassifier
        from speechbrain.utils.fetching import LocalStrategy

        cache_root = Path(
            os.environ.get('CLIPPER_MODEL_CACHE')
            or (Path.home() / '.cache' / 'clipper')
        )
        savedir = cache_root / 'speechbrain_ecapa'
        savedir.mkdir(parents=True, exist_ok=True)
        device = 'cuda' if torch.cuda.is_available() else 'cpu'
        _ECAPA_MODEL = EncoderClassifier.from_hparams(
            source='speechbrain/spkrec-ecapa-voxceleb',
            savedir=str(savedir),
            run_opts={'device': device},
            local_strategy=LocalStrategy.COPY,
        )
        return _ECAPA_MODEL


def _vad_speech_segments(audio: Any, sample_rate: int = _SAMPLE_RATE) -> list[tuple[float, float]]:
    """Detect speech intervals [(start_sec, end_sec), ...] using Silero VAD (or RMS fallback)."""
    import numpy as np

    if audio is None or len(audio) < int(sample_rate * 0.25):
        return []

    try:
        from faster_whisper.vad import VadOptions, get_speech_timestamps

        vad_opts = VadOptions(
            threshold=0.45,
            min_speech_duration_ms=250,
            min_silence_duration_ms=300,
            speech_pad_ms=100,
        )
        raw = get_speech_timestamps(audio, vad_options=vad_opts, sampling_rate=sample_rate)
        segs: list[tuple[float, float]] = []
        for item in raw:
            s = max(0.0, float(item['start']) / sample_rate)
            e = min(len(audio) / sample_rate, float(item['end']) / sample_rate)
            if e - s >= 0.20:
                segs.append((s, e))
        return segs
    except Exception:
        frame = int(sample_rate * 0.03)
        if frame <= 0 or len(audio) < frame:
            return []
        n_frames = len(audio) // frame
        rms = np.sqrt(np.mean(audio[: n_frames * frame].reshape(n_frames, frame) ** 2, axis=1))
        thresh = max(0.01, float(np.percentile(rms, 30)) * 2.5)
        active = rms > thresh
        segs = []
        start_idx = None
        for idx, is_speech in enumerate(active):
            if is_speech and start_idx is None:
                start_idx = idx
            elif not is_speech and start_idx is not None:
                s = start_idx * 0.03
                e = idx * 0.03
                if e - s >= 0.25:
                    segs.append((s, e))
                start_idx = None
        if start_idx is not None:
            s = start_idx * 0.03
            e = n_frames * 0.03
            if e - s >= 0.25:
                segs.append((s, e))
        return segs


def _build_windows(
    segments: list[tuple[float, float]],
    win_sec: float = 1.6,
    hop_sec: float = 1.0,
    min_embed_sec: float = 0.40,
) -> tuple[list[tuple[float, float]], list[tuple[float, float]]]:
    """Split VAD speech segments into embedding windows and short leftover segments."""
    total_speech = sum(e - s for s, e in segments)
    if total_speech > 720.0:
        hop_sec = min(2.5, max(hop_sec, total_speech / 600.0))

    windows: list[tuple[float, float]] = []
    short_segs: list[tuple[float, float]] = []
    for s, e in segments:
        dur = e - s
        if dur < min_embed_sec:
            short_segs.append((s, e))
            continue
        if dur <= win_sec + 0.6:
            windows.append((s, e))
            continue
        pos = s
        while pos < e:
            w_end = min(pos + win_sec, e)
            if w_end - pos < 0.75 and windows and windows[-1][0] >= s:
                prev_s, _ = windows[-1]
                windows[-1] = (prev_s, e)
                break
            windows.append((pos, w_end))
            if w_end >= e:
                break
            pos += hop_sec
    return windows, short_segs


def _cluster_embeddings(
    embeddings: Any,
    durations: list[float],
    distance_threshold: float = 0.55,
    centroid_merge_distance: float = 0.48,
    min_silhouette: float = 0.20,
    max_speakers: int = 8,
) -> list[int]:
    """Cluster L2-normalized speaker embeddings, automatically determining speaker count (1..N)."""
    import numpy as np
    from sklearn.cluster import AgglomerativeClustering
    from sklearn.metrics import silhouette_score

    n = len(embeddings)
    if n <= 1:
        return [0] * n

    fit_indices = np.arange(n)
    if n > 800:
        fit_indices = np.linspace(0, n - 1, 800, dtype=int)
    fit_embs = embeddings[fit_indices]
    fit_durs = [durations[i] for i in fit_indices]

    sim = np.clip(fit_embs @ fit_embs.T, -1.0, 1.0)
    dist = np.clip(1.0 - sim, 0.0, 2.0)
    np.fill_diagonal(dist, 0.0)

    clustering = AgglomerativeClustering(
        n_clusters=None,
        metric='precomputed',
        linkage='average',
        distance_threshold=distance_threshold,
    )
    labels = clustering.fit_predict(dist).astype(int)

    unique, counts = np.unique(labels, return_counts=True)
    if len(unique) > 1:
        cluster_durs = {
            int(c): sum(fit_durs[i] for i in range(len(fit_durs)) if labels[i] == c)
            for c in unique
        }
        major = [int(c) for c, cnt in zip(unique, counts) if cnt >= 2 or cluster_durs[int(c)] >= 1.5]
        if major and len(major) < len(unique):
            centroids = {}
            for c in major:
                vec = fit_embs[labels == c].mean(axis=0)
                norm = float(np.linalg.norm(vec))
                centroids[c] = vec / norm if norm > 0 else vec
            for i in range(len(labels)):
                if int(labels[i]) not in centroids:
                    best_c = max(major, key=lambda c: float(np.dot(fit_embs[i], centroids[c])))
                    labels[i] = best_c

    while True:
        uniq = sorted(set(int(x) for x in labels))
        if len(uniq) <= 1:
            break
        cents = {}
        for c in uniq:
            vec = fit_embs[labels == c].mean(axis=0)
            norm = float(np.linalg.norm(vec))
            cents[c] = vec / norm if norm > 0 else vec
        best_pair = None
        best_dist = centroid_merge_distance
        for idx_a in range(len(uniq)):
            for idx_b in range(idx_a + 1, len(uniq)):
                ca, cb = uniq[idx_a], uniq[idx_b]
                cd = 1.0 - float(np.dot(cents[ca], cents[cb]))
                if cd < best_dist:
                    best_dist = cd
                    best_pair = (ca, cb)
        if best_pair is None:
            break
        ca, cb = best_pair
        labels[labels == cb] = ca

    while len(set(int(x) for x in labels)) > max_speakers:
        uniq = sorted(set(int(x) for x in labels))
        cents = {}
        for c in uniq:
            vec = fit_embs[labels == c].mean(axis=0)
            norm = float(np.linalg.norm(vec))
            cents[c] = vec / norm if norm > 0 else vec
        best_pair = min(
            ((uniq[i], uniq[j]) for i in range(len(uniq)) for j in range(i + 1, len(uniq))),
            key=lambda pair: 1.0 - float(np.dot(cents[pair[0]], cents[pair[1]])),
        )
        labels[labels == best_pair[1]] = best_pair[0]

    uniq = sorted(set(int(x) for x in labels))
    if len(uniq) >= 2 and len(fit_embs) >= len(uniq) + 1:
        try:
            sil = float(silhouette_score(dist, labels, metric='precomputed'))
            if sil < min_silhouette:
                labels[:] = 0
        except Exception:
            pass

    if len(fit_indices) < n:
        uniq = sorted(set(int(x) for x in labels))
        if len(uniq) == 1:
            return [0] * n
        cents = {}
        for c in uniq:
            vec = fit_embs[labels == c].mean(axis=0)
            norm = float(np.linalg.norm(vec))
            cents[c] = vec / norm if norm > 0 else vec
        return [
            max(uniq, key=lambda c: float(np.dot(embeddings[i], cents[c])))
            for i in range(n)
        ]

    return [int(x) for x in labels]


def _diarize_speechbrain(path: Path) -> dict[str, Any]:
    """Run local token-free neural speaker diarization using Silero VAD + SpeechBrain ECAPA."""
    import numpy as np
    import soundfile as sf
    import torch

    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / 'audio.wav'
        _extract_wav(path, wav)
        audio, sr = sf.read(str(wav), dtype='float32', always_2d=False)

    if audio.ndim > 1:
        audio = audio.mean(axis=1)
    if sr != _SAMPLE_RATE:
        raise RuntimeError(f'Unexpected WAV sample rate: {sr}')

    segments = _vad_speech_segments(audio, sample_rate=_SAMPLE_RATE)
    if not segments:
        return {
            'engine': 'speechbrain-ecapa',
            'available': True,
            'reason': None,
            'speakers': [],
            'turns': [],
        }

    windows, short_segs = _build_windows(segments)
    if not windows:
        turns = [
            {'start': round(s, 3), 'end': round(e, 3), 'speaker': 'SPEAKER_00'}
            for s, e in short_segs
        ]
        return {
            'engine': 'speechbrain-ecapa',
            'available': True,
            'reason': None,
            'speakers': ['SPEAKER_00'] if turns else [],
            'turns': turns,
        }

    clf = _load_ecapa_model()
    device = next(clf.mods.parameters()).device

    batch_size = 32
    emb_chunks = []
    with torch.no_grad():
        for i in range(0, len(windows), batch_size):
            batch_wins = windows[i : i + batch_size]
            slices = [
                audio[int(s * _SAMPLE_RATE) : max(int(s * _SAMPLE_RATE) + 1600, int(e * _SAMPLE_RATE))]
                for s, e in batch_wins
            ]
            max_len = max(len(x) for x in slices)
            tensor = torch.zeros((len(slices), max_len), dtype=torch.float32)
            wav_lens = torch.zeros((len(slices),), dtype=torch.float32)
            for j, arr in enumerate(slices):
                tensor[j, : len(arr)] = torch.from_numpy(arr)
                wav_lens[j] = len(arr) / float(max_len)
            embs = clf.encode_batch(tensor.to(device), wav_lens.to(device))
            embs_np = embs.squeeze(1).detach().cpu().numpy().astype(np.float32)
            if embs_np.ndim == 1:
                embs_np = embs_np[None, :]
            norms = np.linalg.norm(embs_np, axis=1, keepdims=True)
            norms = np.where(norms > 1e-8, norms, 1.0)
            emb_chunks.append(embs_np / norms)

    embeddings = np.vstack(emb_chunks)
    durations = [e - s for s, e in windows]
    raw_labels = _cluster_embeddings(embeddings, durations)

    order_map: dict[int, str] = {}
    labeled_wins: list[tuple[float, float, str]] = []
    for (s, e), cid in zip(windows, raw_labels):
        if cid not in order_map:
            order_map[cid] = f'SPEAKER_{len(order_map):02d}'
        labeled_wins.append((s, e, order_map[cid]))

    resolved: list[list[Any]] = []
    for s, e, spk in labeled_wins:
        if not resolved:
            resolved.append([s, e, spk])
            continue
        prev = resolved[-1]
        if prev[2] == spk and s - prev[1] <= 0.45:
            prev[1] = max(prev[1], e)
        else:
            if s < prev[1]:
                mid = (s + prev[1]) / 2.0
                prev[1] = mid
                s = mid
            if e - s >= 0.05:
                resolved.append([s, e, spk])

    for s, e in short_segs:
        mid = (s + e) / 2.0
        nearest = min(resolved, key=lambda t: min(abs(mid - t[0]), abs(mid - t[1])))
        resolved.append([s, e, nearest[2]])
    resolved.sort(key=lambda t: (t[0], t[1]))

    merged: list[dict[str, Any]] = []
    for s, e, spk in resolved:
        if merged and merged[-1]['speaker'] == spk and s - merged[-1]['end'] <= 0.45:
            merged[-1]['end'] = round(max(merged[-1]['end'], float(e)), 3)
        elif e - s >= 0.10:
            merged.append({
                'start': round(float(s), 3),
                'end': round(float(e), 3),
                'speaker': spk,
            })

    speakers = sorted({t['speaker'] for t in merged})
    return {
        'engine': 'speechbrain-ecapa',
        'available': True,
        'reason': None,
        'speakers': speakers,
        'turns': merged,
    }


def diarize_speakers(media_path: str | Path) -> dict[str, Any]:
    """Return speaker turns for media_path.

    Uses pyannote.audio when an HF token is configured and pyannote is installed;
    otherwise automatically runs local neural speaker diarization (Silero VAD +
    SpeechBrain ECAPA-TDNN) with zero external tokens required. Never fabricates
    speaker identities if audio cannot be decoded or no engine is available.
    """
    path = Path(media_path)
    token = _hf_token()
    pyannote_error: str | None = None

    if token:
        try:
            from pyannote.audio import Pipeline  # type: ignore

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
        except Exception as exc:
            pyannote_error = f'pyannote.audio failed: {str(exc)[:180]}'

    if local_diarization_available():
        try:
            return _diarize_speechbrain(path)
        except Exception as exc:
            reason = f'speechbrain-ecapa failed: {str(exc)[:220]}'
            if pyannote_error:
                reason = f'{pyannote_error}; {reason}'
            return {
                'engine': 'fallback-single-speaker',
                'available': False,
                'reason': reason,
                'speakers': [],
                'turns': [],
            }

    return {
        'engine': 'fallback-single-speaker',
        'available': False,
        'reason': pyannote_error or 'HF_TOKEN is not set and local speechbrain diarization is not installed',
        'speakers': [],
        'turns': [],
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
