"""Isolated optional Kokoro ONNX CPU voice worker; JSON in, JSON result out.

Only the engine process can configure local files. No API selects an executable,
downloads a model, clones a voice or sends narration to a remote service.
"""
from __future__ import annotations

import json
import math
import os
import re
import socket
import sys
import wave
from pathlib import Path

PRESETS = ('af_heart', 'am_michael')
SAMPLE_RATE = 24000


def phrases(text: str, limit: int = 170):
    """Keep punctuation and every original word, with bounded inference chunks."""
    tokens = text.split()
    out, current = [], []
    for token in tokens:
        if current and len(' '.join([*current, token])) > limit:
            out.append(' '.join(current))
            current = []
        current.append(token)
        if re.search(r'[.!?][\'”"\)]*$', token):
            out.append(' '.join(current))
            current = []
    if current:
        out.append(' '.join(current))
    return out


def _normalize(word: str) -> str:
    return ''.join(c for c in word.casefold() if c.isalnum())


def matched_timing(original, recognized, duration):
    """Never use the recognizer's text as the script. Only adopt exact word timing."""
    expected = [w for w in original if _normalize(w)]
    heard = [w for w in recognized if _normalize(w.get('text', ''))]
    if [_normalize(w) for w in expected] != [_normalize(w['text']) for w in heard]:
        return None
    if len(expected) != len(original) or not heard:
        return None
    result, last = [], 0.0
    for token, word in zip(expected, heard):
        start, end = float(word['start']), float(word['end'])
        if not math.isfinite(start) or not math.isfinite(end) or start < last - .02 or end <= start or end > duration + .05:
            return None
        start = max(start, last)
        end = min(end, duration)
        if end <= start:
            return None
        result.append({'text': token, 'start': start, 'end': end})
        last = end
    return result


def estimate_phrase(tokens, offset, duration):
    # Each phrase is independently timed from its real waveform. Give longer
    # syllable groups a little more time instead of a uniform global clock.
    weights = [max(1.0, math.sqrt(max(1, len(_normalize(t))))) for t in tokens]
    total = sum(weights)
    words, t = [], offset
    for token, weight in zip(tokens, weights):
        end = t + duration * weight / total
        words.append({'text': token, 'start': t, 'end': end})
        t = end
    return words


def _no_network(*_args, **_kwargs):
    raise RuntimeError('Network is not available in the offline narration worker.')


def _load_runtime(cfg):
    socket.socket.connect = _no_network
    socket.socket.connect_ex = _no_network
    socket.create_connection = _no_network
    import numpy as np
    import onnxruntime as rt
    # If the operator selected an installed dependency-only directory, add it
    # after this interpreter's compatible numpy/CPU ONNX runtime, never ahead.
    if cfg.get('extra'):
        sys.path.append(cfg['extra'])
    from kokoro_onnx import Kokoro
    import phonemizer
    import espeakng_loader
    if not Path(espeakng_loader.get_data_path()).is_dir() or 'CPUExecutionProvider' not in rt.get_available_providers():
        raise RuntimeError('Required local runtime unavailable.')
    # The selected standard local voice pack is NPZ (even if .bin named).
    with np.load(cfg['voice_pack'], allow_pickle=False) as pack:
        choices = [v for v in PRESETS if v in pack.files]
    return np, rt, Kokoro, choices


def _render(cfg, runtime):
    np, rt, Kokoro, choices = runtime
    text, voice = str(cfg.get('text') or ''), cfg.get('voice')
    if voice not in choices or not text.strip() or len(text) > 4200:
        raise ValueError('Invalid voice or script.')
    options = rt.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    session = rt.InferenceSession(cfg['model'], sess_options=options, providers=['CPUExecutionProvider'])
    engine = Kokoro.from_session(session, cfg['voice_pack'])
    chunks, words, offset = [], [], 0.0
    seq = phrases(text)
    for i, phrase in enumerate(seq):
        samples, sr = engine.create(phrase, voice=voice, speed=.90, lang='en-us')
        samples = np.asarray(samples, dtype=np.float32).reshape(-1)
        if sr != SAMPLE_RATE or samples.size < SAMPLE_RATE//10 or not np.isfinite(samples).all():
            raise RuntimeError('The offline model returned invalid speech.')
        # Retain short natural onset/release, then space clauses modestly.
        audible = np.flatnonzero(np.abs(samples) > .005)
        if audible.size:
            samples = samples[max(0, audible[0]-int(sr*.07)):min(len(samples), audible[-1]+int(sr*.08)+1)]
        duration = len(samples) / sr
        words.extend(estimate_phrase(phrase.split(), offset, duration))
        chunks.append(samples)
        pause = (.25 if re.search(r'[.!?][\'”"\)]*$', phrase) else .08) if i < len(seq)-1 else 0
        silent = np.zeros(round(sr*pause), dtype=np.float32)
        chunks.append(silent)
        offset += duration + len(silent)/sr
    all_samples = np.concatenate(chunks)
    if len(all_samples) / SAMPLE_RATE > 600:
        raise RuntimeError('The script produced too much speech.')
    # Guard against clipping, not an always-on compression/normalization effect.
    peak = float(np.max(np.abs(all_samples)))
    if peak < .001:
        raise RuntimeError('The offline voice produced no audible signal.')
    rms = float(np.sqrt(np.mean(all_samples**2)))
    gain = min(3.0, .14/max(rms, .001), .82/peak)
    pcm = (all_samples * gain * 32767).astype('<i2')
    out = Path(cfg['output'])
    with wave.open(str(out), 'wb') as wav:
        wav.setparams((1, 2, SAMPLE_RATE, 0, 'NONE', 'not compressed'))
        wav.writeframes(pcm.tobytes())
    dur = len(pcm)/SAMPLE_RATE
    aligned = None
    if cfg.get('whisper'):
        try:
            from faster_whisper import WhisperModel
            whisper = WhisperModel(cfg['whisper'], device='cpu', compute_type='int8', cpu_threads=2,
                                   num_workers=1, local_files_only=True)
            segments, _ = whisper.transcribe(str(out), language='en', beam_size=1, word_timestamps=True,
                                              condition_on_previous_text=False)
            heard = [{'text': w.word.strip(), 'start': w.start, 'end': w.end}
                     for segment in segments for w in (segment.words or [])]
            aligned = matched_timing(text.split(), heard, dur)
        except Exception:
            pass
    return {'words': aligned or words, 'duration': dur, 'timing': 'whisper' if aligned else 'estimated'}


def main():
    cfg = json.load(sys.stdin)
    runtime = _load_runtime(cfg)
    if cfg.get('action') == 'probe':
        whisper = False
        if cfg.get('whisper'):
            try:
                from faster_whisper import WhisperModel
                whisper = True
            except ImportError:
                pass
        result = {'voices': runtime[-1], 'whisper': whisper}
    elif cfg.get('action') == 'render':
        result = _render(cfg, runtime)
    else:
        raise ValueError('Unknown action.')
    print(json.dumps(result))


if __name__ == '__main__':
    os.environ['HF_HUB_OFFLINE'] = '1'
    os.environ['TRANSFORMERS_OFFLINE'] = '1'
    try:
        main()
    except Exception:
        # Keep local paths/model internals out of client-visible messages.
        sys.exit(1)
