"""Free TTS with WordBoundary timestamps, shot-fit retries, and offline fallback."""
from __future__ import annotations

import asyncio
import json
import logging
import re
import shutil
import subprocess
import wave
from pathlib import Path
from typing import Any

from clipper import media_env
from clipper.generator.constants import (
    DEFAULT_PITCH,
    DEFAULT_RATE,
    DEFAULT_VOICE,
    MAX_RATE,
    VO_MAX_S,
)

_log = logging.getLogger(__name__)

_FILLER = re.compile(
    r'\b(just|really|very|actually|basically|literally|simply|quite|pretty|kind of|sort of)\b',
    re.IGNORECASE,
)


def _rate_to_pct(rate: str) -> int:
    raw = (rate or '+0%').strip().replace('%', '')
    try:
        return int(raw)
    except ValueError:
        return 0


def _pct_to_rate(pct: int) -> str:
    pct = max(-50, min(50, int(pct)))
    return f'{pct:+d}%'


def tighten_line(text: str) -> str:
    """Drop light filler so a beat can fit the 4.80s shot window."""
    cleaned = _FILLER.sub('', text or '')
    cleaned = re.sub(r'\s{2,}', ' ', cleaned).strip(' ,;')
    words = cleaned.split()
    if len(words) > 13:
        cleaned = ' '.join(words[:13])
    return cleaned or (text or '').strip()


def probe_duration(path: Path) -> float:
    info = media_env.probe_media(path)
    duration = info.get('duration')
    if isinstance(duration, (int, float)) and duration > 0:
        return float(duration)
    if path.suffix.lower() == '.wav':
        with wave.open(str(path), 'rb') as wf:
            rate = wf.getframerate() or 1
            return wf.getnframes() / float(rate)
    return 0.0


def words_from_text(text: str, duration: float) -> list[dict[str, Any]]:
    tokens = [t for t in (text or '').split() if t]
    if not tokens:
        return []
    step = max(0.05, duration / len(tokens))
    words = []
    for i, token in enumerate(tokens):
        start = round(i * step, 3)
        end = round(min(duration, (i + 1) * step), 3)
        if end <= start:
            end = round(start + 0.05, 3)
        words.append({'start': start, 'end': end, 'text': token})
    return words


def validate_shot_fit(duration: float, *, limit: float = VO_MAX_S) -> dict[str, Any]:
    ok = 0 < duration <= limit + 1e-3
    return {'ok': ok, 'duration_s': round(duration, 3), 'limit_s': limit}


async def _edge_stream(text: str, out_mp3: Path, *, voice: str, rate: str, pitch: str) -> list[dict[str, Any]]:
    import edge_tts

    comm = edge_tts.Communicate(text, voice=voice, rate=rate, pitch=pitch, boundary='WordBoundary')
    words: list[dict[str, Any]] = []
    with out_mp3.open('wb') as fh:
        async for chunk in comm.stream():
            kind = chunk.get('type')
            if kind == 'audio':
                fh.write(chunk['data'])
            elif kind == 'WordBoundary':
                offset_s = float(chunk.get('offset', 0)) / 10_000_000.0
                dur_s = float(chunk.get('duration', 0)) / 10_000_000.0
                token = str(chunk.get('text', '')).strip()
                if token:
                    words.append({
                        'start': round(max(0.0, offset_s), 3),
                        'end': round(max(offset_s + 0.05, offset_s + dur_s), 3),
                        'text': token,
                    })
    if not out_mp3.is_file() or out_mp3.stat().st_size == 0:
        raise RuntimeError('edge-tts returned empty audio')
    return words


def _run_async(coro):
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return asyncio.run(coro)
    # Nested loop (e.g. inside FastAPI): run in a fresh loop on this thread via a dedicated policy.
    loop = asyncio.new_event_loop()
    try:
        return loop.run_until_complete(coro)
    finally:
        loop.close()


def synthesize_edge(
    text: str,
    out_mp3: Path,
    *,
    voice: str = DEFAULT_VOICE,
    rate: str = DEFAULT_RATE,
    pitch: str = DEFAULT_PITCH,
) -> tuple[list[dict[str, Any]], float, str]:
    words = _run_async(_edge_stream(text, out_mp3, voice=voice, rate=rate, pitch=pitch))
    duration = probe_duration(out_mp3)
    if not words:
        words = words_from_text(text, duration)
    return words, duration, f'edge-tts:{voice}'


def synthesize_espeak(text: str, out_wav: Path) -> tuple[list[dict[str, Any]], float, str]:
    exe = shutil.which('espeak-ng') or shutil.which('espeak')
    if not exe:
        raise RuntimeError('Neither edge-tts nor espeak-ng is available for TTS.')
    out_wav = Path(out_wav)
    text_file = out_wav.with_name(out_wav.stem + '.tts.txt')
    text_file.write_text(text, encoding='utf-8')
    try:
        subprocess.run(
            [exe, '-v', 'en-us', '-s', '158', '-b', '1', '-w', str(out_wav), '-f', str(text_file)],
            check=True, timeout=60,
        )
    finally:
        text_file.unlink(missing_ok=True)
    duration = probe_duration(out_wav)
    return words_from_text(text, duration), duration, 'espeak-ng:en-us'


def synthesize_piper(text: str, out_wav: Path) -> tuple[list[dict[str, Any]], float, str] | None:
    exe = shutil.which('piper')
    model = None
    env_model = __import__('os').environ.get('CLIPPER_PIPER_MODEL', '').strip()
    if env_model and Path(env_model).is_file():
        model = env_model
    if not exe or not model:
        return None
    proc = subprocess.run(
        [exe, '--model', model, '--output_file', str(out_wav)],
        input=text.encode('utf-8'), capture_output=True, timeout=60,
    )
    if proc.returncode != 0 or not out_wav.is_file():
        return None
    duration = probe_duration(out_wav)
    return words_from_text(text, duration), duration, 'piper'


def synthesize_line(
    text: str,
    dest: Path,
    *,
    voice: str = DEFAULT_VOICE,
    rate: str = DEFAULT_RATE,
    pitch: str = DEFAULT_PITCH,
) -> dict[str, Any]:
    dest = Path(dest)
    dest.parent.mkdir(parents=True, exist_ok=True)
    spoken = (text or '').strip()
    if not spoken:
        raise ValueError('Cannot synthesize an empty line')
    mp3 = dest.with_suffix('.mp3')
    try:
        words, duration, engine = synthesize_edge(spoken, mp3, voice=voice, rate=rate, pitch=pitch)
        audio_path = mp3
    except Exception as exc:
        _log.warning('edge-tts failed (%s); trying offline fallback', exc)
        wav = dest.with_suffix('.wav')
        piper = synthesize_piper(spoken, wav)
        if piper:
            words, duration, engine = piper
            audio_path = wav
        else:
            words, duration, engine = synthesize_espeak(spoken, wav)
            audio_path = wav
    sidecar = dest.with_suffix('.words.json')
    sidecar.write_text(json.dumps({'text': spoken, 'words': words, 'duration_s': duration, 'engine': engine}, indent=2), encoding='utf-8')
    return {
        'text': spoken,
        'path': str(audio_path),
        'words': words,
        'duration_s': round(duration, 3),
        'engine': engine,
        'rate': rate,
        'voice': voice,
        'fit': validate_shot_fit(duration),
    }


def synthesize_fitted_beat(
    text: str,
    dest: Path,
    *,
    voice: str = DEFAULT_VOICE,
    rate: str = DEFAULT_RATE,
    pitch: str = DEFAULT_PITCH,
    max_attempts: int = 4,
) -> dict[str, Any]:
    """Synthesize a VO beat and retry until duration is <= 4.80s."""
    spoken = (text or '').strip()
    current_rate = rate
    last: dict[str, Any] | None = None
    for attempt in range(max_attempts):
        last = synthesize_line(spoken, dest, voice=voice, rate=current_rate, pitch=pitch)
        last['attempts'] = attempt + 1
        last['original_text'] = text
        if last['fit']['ok']:
            return last
        spoken = tighten_line(spoken)
        pct = min(_rate_to_pct(MAX_RATE), _rate_to_pct(current_rate) + 2)
        current_rate = _pct_to_rate(pct)
    assert last is not None
    if not last['fit']['ok']:
        raise RuntimeError(
            f'Voiceover beat still {last["duration_s"]:.2f}s after fit retries (limit {VO_MAX_S:.2f}s): {spoken}'
        )
    return last


class EdgeTTSProvider:
    """TTSProvider implementation used by the generation pipeline."""

    name = 'edge-tts'

    def synthesize(self, text: str, dest: Path, **kwargs: Any) -> dict[str, Any]:
        return synthesize_fitted_beat(text, dest, **kwargs)
