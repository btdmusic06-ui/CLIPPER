"""Free voiceover with WordBoundary timings.

The preferred engine is edge-tts (`en-US-GuyNeural`, rate `+4%`, pitch `+3Hz`).
When that package or the network is unavailable, a deterministic offline
synthesizer still returns a WAV and word timings so local and CI runs never
crash. Every accepted beat is at most 4.80 seconds.
"""
from __future__ import annotations

import asyncio
import logging
import re
import wave
from dataclasses import dataclass

import numpy as np

from clipper.generator.timing import FIT_TARGET_S, MAX_BEAT_S, SAMPLE_RATE, beat_fits

logger = logging.getLogger(__name__)

DEFAULT_VOICE = 'en-US-GuyNeural'
DEFAULT_RATE = '+4%'
DEFAULT_PITCH = '+3Hz'
MAX_RATE_PERCENT = 8
_HUNDRED_NS = 10_000_000
_FILLERS = {
    'actually', 'absolutely', 'basically', 'just', 'literally', 'really',
    'simply', 'so', 'super', 'totally', 'very', 'well',
}


@dataclass(frozen=True)
class WordBoundary:
    """One spoken word and its start/end on the beat clock, in seconds."""

    text: str
    start: float
    end: float

    @property
    def duration(self) -> float:
        return self.end - self.start


@dataclass(frozen=True)
class SpeechResult:
    path: str
    words: tuple[WordBoundary, ...]
    duration_s: float
    voice: str
    rate: str
    pitch: str
    engine: str
    text: str


def parse_rate(rate: str) -> float:
    """Parse an edge-tts rate such as `+4%` into a percent delta."""
    match = re.fullmatch(r'([+-]?\d+(?:\.\d+)?)%', str(rate).strip())
    if not match:
        raise ValueError(f'unsupported speech rate: {rate}')
    return float(match.group(1))


def format_rate(percent: float) -> str:
    rounded = int(round(percent))
    sign = '+' if rounded >= 0 else ''
    return f'{sign}{rounded}%'


def parse_word_boundary(event: dict) -> WordBoundary | None:
    """Convert one edge-tts stream event into a WordBoundary.

    edge-tts reports `offset` and `duration` in 100-nanosecond ticks.
    """
    if not isinstance(event, dict) or event.get('type') != 'WordBoundary':
        return None
    text = str(event.get('text') or '').strip()
    if not text:
        return None
    try:
        offset = float(event.get('offset', 0))
        duration = float(event.get('duration', 0))
    except (TypeError, ValueError):
        return None
    start = max(0.0, offset / _HUNDRED_NS)
    dur = max(0.05, duration / _HUNDRED_NS)
    return WordBoundary(text=text, start=round(start, 4), end=round(start + dur, 4))


def layout_words(text: str, rate_percent: float) -> list[WordBoundary]:
    """Deterministic word timings used by the offline engine and the planner."""
    tokens = [tok for tok in str(text).split() if tok]
    if not tokens:
        return []
    scale = 1.0 / (1.0 + max(-50.0, rate_percent) / 100.0)
    per_char = 0.046 * scale
    gap = 0.04 * scale
    min_word = 0.11 * scale
    clock = 0.0
    words: list[WordBoundary] = []
    for token in tokens:
        letters = max(1, len(token.strip('.,!?;:"\'')))
        dur = max(min_word, per_char * letters)
        words.append(WordBoundary(token, round(clock, 4), round(clock + dur, 4)))
        clock += dur + gap
    return words


def speech_duration(text: str, rate_percent: float) -> float:
    words = layout_words(text, rate_percent)
    return words[-1].end if words else 0.0


def tighten_line(text: str) -> str:
    """Drop a filler, otherwise the last word, so a beat can fit its shot."""
    words = str(text).split()
    if len(words) <= 1:
        return words[0] if words else 'Wow.'
    for index, word in enumerate(words):
        bare = re.sub(r"[^a-zA-Z']", '', word).lower()
        if bare in _FILLERS:
            del words[index]
            return ' '.join(words)
    return ' '.join(words[:-1])


def fit_line(text: str, *, target_s: float = FIT_TARGET_S) -> tuple[str, float]:
    """Return text and a rate percent in [4, 8] whose offline timing fits."""
    current = ' '.join(str(text).split()) or 'Watch this.'
    rate = parse_rate(DEFAULT_RATE)
    for _ in range(24):
        if speech_duration(current, rate) <= target_s + 1e-6:
            return current, rate
        if rate < MAX_RATE_PERCENT:
            rate += 1
            continue
        nxt = tighten_line(current)
        if nxt == current:
            current = ' '.join(current.split()[:-1]) or 'Wow.'
        else:
            current = nxt
    return current, float(MAX_RATE_PERCENT)


def _buzz(n: int, sr: int, seed: int) -> np.ndarray:
    if n <= 0:
        return np.zeros(0, dtype=np.float32)
    rng = np.random.default_rng(1000 + seed)
    t = np.arange(n, dtype=np.float32) / sr
    f0 = 150.0 + (seed % 5) * 12.0
    tone = np.sin(2 * np.pi * f0 * t)
    tone += 0.35 * np.sin(2 * np.pi * (f0 * 2.2) * t)
    tone += 0.18 * np.sin(2 * np.pi * (f0 * 3.4) * t + 0.4)
    noise = rng.uniform(-1, 1, n).astype(np.float32) * 0.04
    env = np.minimum(1.0, t / 0.02) * np.exp(-6.5 * t)
    return ((tone + noise) * env * 0.55).astype(np.float32)


def render_words(words: list[WordBoundary], sr: int = SAMPLE_RATE) -> np.ndarray:
    if not words:
        return np.zeros(int(sr * 0.2), dtype=np.float32)
    n = max(1, int(round(words[-1].end * sr)))
    audio = np.zeros(n, dtype=np.float32)
    for index, word in enumerate(words):
        start = min(n, max(0, int(round(word.start * sr))))
        end = min(n, max(start + 1, int(round(word.end * sr))))
        audio[start:end] += _buzz(end - start, sr, index)
    peak = float(np.max(np.abs(audio))) if audio.size else 0.0
    if peak > 0.9:
        audio *= 0.9 / peak
    return audio


def write_mono_wav(path: str, audio: np.ndarray, sr: int = SAMPLE_RATE) -> float:
    pcm = np.clip(audio, -1, 1)
    frames = (pcm * 32767.0).astype(np.int16).tobytes()
    with wave.open(path, 'wb') as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(sr)
        handle.writeframes(frames)
    return len(pcm) / float(sr)


def edge_available() -> bool:
    try:
        import edge_tts  # noqa: F401
    except Exception:
        return False
    return True


def _synthesize_edge(text: str, out_path: str, voice: str, rate: str, pitch: str) -> SpeechResult:
    import edge_tts

    async def _run() -> list[WordBoundary]:
        comm = edge_tts.Communicate(
            text, voice=voice, rate=rate, pitch=pitch, boundary='WordBoundary',
        )
        words: list[WordBoundary] = []
        with open(out_path, 'wb') as handle:
            async for chunk in comm.stream():
                kind = chunk.get('type')
                if kind == 'audio':
                    handle.write(chunk['data'])
                elif kind == 'WordBoundary':
                    word = parse_word_boundary(chunk)
                    if word is not None:
                        words.append(word)
        return words

    words = asyncio.run(asyncio.wait_for(_run(), timeout=20))
    duration = words[-1].end if words else 0.0
    if not words:
        tokens = layout_words(text, parse_rate(rate))
        words = tokens
        duration = tokens[-1].end if tokens else 0.0
    return SpeechResult(
        path=out_path,
        words=tuple(words),
        duration_s=duration,
        voice=voice,
        rate=rate,
        pitch=pitch,
        engine='edge-tts',
        text=text,
    )


def _synthesize_offline(text: str, out_path: str, voice: str, rate: str, pitch: str) -> SpeechResult:
    words = layout_words(text, parse_rate(rate))
    audio = render_words(words)
    duration = write_mono_wav(out_path, audio)
    # The file clock is the source of truth so captions cannot run past the WAV.
    if words and abs(duration - words[-1].end) > 0.02:
        scale = duration / words[-1].end if words[-1].end else 1
        words = [
            WordBoundary(w.text, round(w.start * scale, 4), round(min(duration, w.end * scale), 4))
            for w in words
        ]
    return SpeechResult(
        path=out_path,
        words=tuple(words),
        duration_s=duration,
        voice=voice,
        rate=rate,
        pitch=pitch,
        engine='offline',
        text=text,
    )


def synthesize_beat(
    text: str,
    out_path: str,
    *,
    voice: str = DEFAULT_VOICE,
    rate: str = DEFAULT_RATE,
    pitch: str = DEFAULT_PITCH,
    offline: bool | None = None,
    limit_s: float = MAX_BEAT_S,
) -> SpeechResult:
    """Synthesize one shot of narration that fits inside `limit_s`.

    `offline=True` skips edge-tts. `offline=None` tries edge-tts and falls
    back to the local engine on any import, network, or timing failure.
    """
    fitted, rate_percent = fit_line(text, target_s=min(FIT_TARGET_S, limit_s))
    chosen_rate = format_rate(rate_percent)
    # Honour an explicit faster request, but never exceed +8% on the free tier.
    if rate and rate != DEFAULT_RATE:
        try:
            asked = min(MAX_RATE_PERCENT, max(rate_percent, parse_rate(rate)))
            if speech_duration(fitted, asked) <= limit_s:
                chosen_rate = format_rate(asked)
        except ValueError:
            pass
    use_offline = offline if offline is not None else not edge_available()
    if not use_offline:
        try:
            result = _synthesize_edge(fitted, out_path, voice, chosen_rate, pitch)
            if beat_fits(result.duration_s, limit_s) and result.words:
                return result
            logger.warning('edge-tts beat ran long (%.2fs); using the offline fitter', result.duration_s)
        except Exception as exc:
            logger.warning('edge-tts unavailable, using offline speech: %s', exc)
    result = _synthesize_offline(fitted, out_path, voice, chosen_rate, pitch)
    if not beat_fits(result.duration_s, limit_s):
        raise RuntimeError(f'voiceover beat is {result.duration_s:.3f}s, over the {limit_s:.2f}s shot budget')
    return result
