"""Voice Studio: turn typed text into speech with a choice of neural voices.

Voices come from edge-tts (Microsoft neural voices, the same engine faceless videos use).
The voice list is fetched once and kept for a few hours. Speech is made in sentence chunks
that are joined with FFmpeg, so long scripts do not hit the service's per-request limit.
"""

from __future__ import annotations

import asyncio
import base64
import re
import subprocess
import tempfile
import threading
import time
from pathlib import Path
from typing import Any

from . import media_env
from .faceless import _chunk_tts_text

MAX_TEXT = 5000
PREVIEW_TEXT = 'Hi! This is how I sound. I can read your script out loud for your next video.'
_VOICE_ID = re.compile(r'^[a-z]{2,3}-[A-Za-z0-9]{2,8}(?:-[A-Za-z0-9]{1,8})?-[A-Za-z0-9]{2,40}Neural$')
_CACHE_SECONDS = 6 * 3600
_cache: dict[str, Any] = {'at': 0.0, 'voices': []}
_cache_lock = threading.Lock()

# Edge "content categories" grouped into the filters the Studio shows.
_STYLE_GROUPS = {
    'News': 'Narration',
    'Novel': 'Narration',
    'Audiobook': 'Narration',
    'Conversation': 'Conversational',
    'Copilot': 'Conversational',
    'Cartoon': 'Characters',
    'Sports': 'Energetic',
    'Dialect': 'Accents',
}


def edge_available() -> bool:
    try:
        import edge_tts  # noqa: F401
    except Exception:
        return False
    return True


def status() -> dict[str, Any]:
    return {'available': edge_available(), 'engine': 'edge-tts' if edge_available() else None, 'max_text': MAX_TEXT}


def _voice_name(short_name: str, friendly: str) -> str:
    # "en-US-JennyNeural" -> "Jenny"; "en-US-AndrewMultilingualNeural" -> "Andrew Multilingual"
    core = short_name.split('-')[-1].removesuffix('Neural') or friendly
    return re.sub(r'(?<=[a-z])(?=[A-Z])', ' ', core)


def _language_label(friendly: str, locale: str) -> str:
    # "Microsoft Jenny Online (Natural) - English (United States)" -> "English (United States)"
    if ' - ' in friendly:
        return friendly.split(' - ', 1)[1].strip()
    return locale


def normalise_voice(raw: dict[str, Any]) -> dict[str, Any] | None:
    short = str(raw.get('ShortName') or '').strip()
    if not _VOICE_ID.match(short):
        return None
    locale = str(raw.get('Locale') or short.rsplit('-', 1)[0])
    friendly = str(raw.get('FriendlyName') or short)
    tag = raw.get('VoiceTag') or {}
    categories = [str(c) for c in (tag.get('ContentCategories') or []) if c]
    personalities = [str(p) for p in (tag.get('VoicePersonalities') or []) if p]
    styles = sorted({_STYLE_GROUPS[c] for c in categories if c in _STYLE_GROUPS})
    if 'Multilingual' in short:
        styles.append('Multilingual')
    return {
        'id': short,
        'name': _voice_name(short, friendly),
        'locale': locale,
        'language': _language_label(friendly, locale),
        'language_code': locale.split('-')[0].lower(),
        'gender': str(raw.get('Gender') or '').lower() or 'neutral',
        'personalities': personalities[:4],
        'styles': styles,
    }


def list_voices(*, refresh: bool = False) -> list[dict[str, Any]]:
    """All neural voices, sorted by language then name. Raises RuntimeError when unavailable."""
    if not edge_available():
        raise RuntimeError('Voice Studio needs the edge-tts package in the video engine.')
    with _cache_lock:
        if not refresh and _cache['voices'] and time.time() - _cache['at'] < _CACHE_SECONDS:
            return list(_cache['voices'])
    import edge_tts

    try:
        raw = asyncio.run(edge_tts.list_voices())
    except Exception as exc:  # network or service error
        raise RuntimeError(f'Could not load the voice list: {str(exc)[:160]}') from exc
    voices = [v for v in (normalise_voice(item) for item in raw or []) if v]
    voices.sort(key=lambda v: (v['language'], v['name']))
    with _cache_lock:
        _cache['voices'] = voices
        _cache['at'] = time.time()
    return list(voices)


def _signed_percent(value: int) -> str:
    return f'{value:+d}%'


def _signed_hz(value: int) -> str:
    return f'{value:+d}Hz'


def clean_text(text: str) -> str:
    text = re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f]', ' ', text or '')
    return re.sub(r'[ \t]+', ' ', text).strip()


def validate_request(text: str, voice: str, rate: int, pitch: int) -> str:
    cleaned = clean_text(text)
    if not cleaned:
        raise ValueError('Type the text you want read aloud.')
    if len(cleaned) > MAX_TEXT:
        raise ValueError(f'Keep the text under {MAX_TEXT} characters.')
    if not _VOICE_ID.match(voice or ''):
        raise ValueError('Choose a voice from the list.')
    if not -50 <= rate <= 100:
        raise ValueError('Speed must be between -50% and +100%.')
    if not -50 <= pitch <= 50:
        raise ValueError('Pitch must be between -50 Hz and +50 Hz.')
    return cleaned


def _speak_chunk(text: str, voice: str, rate: int, pitch: int, out_mp3: Path) -> None:
    import edge_tts

    async def _run() -> None:
        comm = edge_tts.Communicate(text, voice=voice, rate=_signed_percent(rate), pitch=_signed_hz(pitch))
        with out_mp3.open('wb') as handle:
            async for chunk in comm.stream():
                if chunk.get('type') == 'audio':
                    handle.write(chunk['data'])

    last: Exception | None = None
    for _attempt in range(3):
        try:
            asyncio.run(_run())
            if out_mp3.is_file() and out_mp3.stat().st_size > 0:
                return
            last = RuntimeError('The voice service returned no audio.')
        except Exception as exc:
            last = exc
        time.sleep(0.6)
    raise RuntimeError(f'Speech could not be made: {str(last)[:160]}')


def synthesize(text: str, voice: str, *, rate: int = 0, pitch: int = 0) -> bytes:
    """Speech for `text` as MP3 bytes."""
    cleaned = validate_request(text, voice, rate, pitch)
    if not edge_available():
        raise RuntimeError('Voice Studio needs the edge-tts package in the video engine.')
    chunks = _chunk_tts_text(cleaned, max_chars=420)
    with tempfile.TemporaryDirectory(prefix='clipex-voice-') as tmp:
        root = Path(tmp)
        parts: list[Path] = []
        for index, chunk in enumerate(chunks):
            part = root / f'part-{index:03d}.mp3'
            _speak_chunk(chunk, voice, rate, pitch, part)
            parts.append(part)
        if len(parts) == 1:
            return parts[0].read_bytes()
        listing = root / 'parts.txt'
        listing.write_text(''.join(f"file '{p.as_posix()}'\n" for p in parts), encoding='utf-8')
        out = root / 'speech.mp3'
        subprocess.run(
            [media_env.ffmpeg_bin(), '-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0',
             '-i', str(listing), '-c:a', 'libmp3lame', '-b:a', '128k', str(out)],
            check=True,
            timeout=180,
            capture_output=True,
        )
        return out.read_bytes()


MAX_LINES = 40
_NARRATION_AT_ONCE = 4


def _word_stream(line: str, voice: str, rate: int, pitch: int):
    """A speech request that also reports when each word is spoken."""
    import edge_tts

    options = {'voice': voice, 'rate': _signed_percent(rate), 'pitch': _signed_hz(pitch)}
    try:
        return edge_tts.Communicate(line, boundary='WordBoundary', **options)
    except TypeError:  # edge-tts before 7.2 always reports words
        return edge_tts.Communicate(line, **options)


async def _narrate_line(line: str, voice: str, rate: int, pitch: int) -> dict[str, Any]:
    last: Exception | None = None
    for attempt in range(3):
        audio = bytearray()
        words: list[dict[str, Any]] = []
        try:
            async for chunk in _word_stream(line, voice, rate, pitch).stream():
                if chunk.get('type') == 'audio':
                    audio.extend(chunk['data'])
                elif chunk.get('type') == 'WordBoundary':
                    start = chunk['offset'] / 1e7
                    words.append({'text': str(chunk['text']), 'start': round(start, 3), 'end': round(start + chunk['duration'] / 1e7, 3)})
            if audio:
                return {'audio': base64.b64encode(bytes(audio)).decode('ascii'), 'words': words}
            last = RuntimeError('The voice service returned no audio.')
        except Exception as exc:  # network or service error
            last = exc
        await asyncio.sleep(0.4 * (attempt + 1))
    raise RuntimeError(f'Speech could not be made: {str(last)[:160]}')


def narrate(lines: list[str], voice: str, *, rate: int = 0, pitch: int = 0) -> list[dict[str, Any]]:
    """Speech and word times for each line of a film, in order."""
    if not 1 <= len(lines) <= MAX_LINES:
        raise ValueError(f'Send 1 to {MAX_LINES} lines.')
    cleaned = [validate_request(line, voice, rate, pitch) for line in lines]
    if sum(map(len, cleaned)) > MAX_TEXT:
        raise ValueError(f'Keep the whole script under {MAX_TEXT} characters.')
    if not edge_available():
        raise RuntimeError('Voice Studio needs the edge-tts package in the video engine.')

    async def _run() -> list[dict[str, Any]]:
        gate = asyncio.Semaphore(_NARRATION_AT_ONCE)

        async def one(line: str) -> dict[str, Any]:
            async with gate:
                return await _narrate_line(line, voice, rate, pitch)

        return list(await asyncio.gather(*(one(line) for line in cleaned)))

    return asyncio.run(_run())
