"""Voice Studio: turn typed text into speech with local or neural voices.

Local offline voices come from CLIPEX's existing installed local TTS engines
(Kokoro ONNX when configured, Windows System.Speech, and eSpeak). Online
Microsoft neural voices from edge-tts are optional when remote AI is allowed.
"""

from __future__ import annotations

import asyncio
import base64
import os
import re
import subprocess
import tempfile
import threading
import time
import wave
from pathlib import Path
from typing import Any

from . import media_env
from .faceless import _chunk_tts_text

MAX_TEXT = 5000
PREVIEW_TEXT = 'Hi! This is how I sound. I can read your script out loud for your next video.'
_VOICE_ID = re.compile(r'^[a-z]{2,3}-[A-Za-z0-9]{2,8}(?:-[A-Za-z0-9]{1,8})?-[A-Za-z0-9]{2,40}Neural$')
_KOKORO_VOICE_ID = re.compile(r'^local:kokoro:[a-z]{2}_[a-z]{2,20}$')
_WINDOWS_VOICE_ID = re.compile(r'^windows:[A-Za-z0-9 _().-]{1,64}$')
_ESPEAK_LOCAL_ID = 'local:espeak'
_CACHE_SECONDS = 6 * 3600
_cache: dict[str, Any] = {'at': 0.0, 'voices': []}
_cache_lock = threading.Lock()

_LOCALE_LABELS = {
    'en-us': 'English (United States)',
    'en-gb': 'English (United Kingdom)',
    'en-au': 'English (Australia)',
    'en-ca': 'English (Canada)',
    'es-es': 'Spanish (Spain)',
    'es-mx': 'Spanish (Mexico)',
    'fr-fr': 'French (France)',
    'de-de': 'German (Germany)',
    'it-it': 'Italian (Italy)',
    'pt-br': 'Portuguese (Brazil)',
}
_FEMALE_HINTS = ('ava', 'emma', 'jenny', 'sonia', 'aria', 'michelle', 'sara', 'zira', 'hazel', 'susan', 'eva', 'helena', 'sabina', 'hortense', 'hedda', 'haruka', 'huihui')
_MALE_HINTS = ('andrew', 'brian', 'guy', 'christopher', 'ryan', 'eric', 'davis', 'david', 'mark', 'george', 'richard', 'james', 'daniel', 'sean', 'stefan', 'paul')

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


def remote_allowed() -> bool:
    return os.environ.get('CLIPPER_NO_REMOTE_AI', '').strip().lower() not in ('1', 'true', 'yes')


def is_local_voice(voice: str) -> bool:
    text = voice or ''
    return bool(_KOKORO_VOICE_ID.match(text) or _WINDOWS_VOICE_ID.match(text) or text == _ESPEAK_LOCAL_ID)


def is_valid_voice_id(voice: str) -> bool:
    text = voice or ''
    return bool(_VOICE_ID.match(text) or is_local_voice(text))


def _locale_language(locale: str) -> str:
    clean = (locale or 'en-US').strip()
    return _LOCALE_LABELS.get(clean.lower(), clean)


def _infer_gender(name: str, fallback: str = 'neutral') -> str:
    low = (name or '').lower()
    if any(hint in low for hint in _FEMALE_HINTS):
        return 'female'
    if any(hint in low for hint in _MALE_HINTS):
        return 'male'
    return fallback


def local_voices() -> list[dict[str, Any]]:
    """Installed offline voices from CLIPEX's existing local TTS engines."""
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    try:
        from . import faceless_kokoro

        for choice in faceless_kokoro.status().get('choices') or []:
            vid = str(choice.get('id') or '')
            if not _KOKORO_VOICE_ID.match(vid) or vid in seen:
                continue
            seen.add(vid)
            locale = str(choice.get('locale') or 'en-US')
            label = str(choice.get('label') or vid).split(' (', 1)[0].strip()
            gender = str(choice.get('gender') or 'neutral').lower()
            out.append({
                'id': vid,
                'name': label,
                'locale': locale,
                'language': _locale_language(locale),
                'language_code': locale.split('-')[0].lower(),
                'gender': gender if gender in ('male', 'female') else 'neutral',
                'personalities': ['Neural', 'Local'],
                'styles': ['Local', 'Narration'],
                'local': True,
                'engine': 'kokoro',
            })
    except Exception:
        pass
    try:
        from . import faceless_desk

        for item in faceless_desk.voices():
            vid = str(item.get('id') or '')
            if vid in seen:
                continue
            if _WINDOWS_VOICE_ID.match(vid):
                seen.add(vid)
                locale = str(item.get('locale') or 'en-US')
                name = vid[len('windows:'):].strip()
                out.append({
                    'id': vid,
                    'name': f'{name} (Local)',
                    'locale': locale,
                    'language': _locale_language(locale),
                    'language_code': locale.split('-')[0].lower(),
                    'gender': _infer_gender(name),
                    'personalities': ['Offline'],
                    'styles': ['Local'],
                    'local': True,
                    'engine': 'windows-speech',
                })
            elif vid == _ESPEAK_LOCAL_ID:
                seen.add(vid)
                locale = str(item.get('locale') or 'en-US')
                out.append({
                    'id': vid,
                    'name': 'eSpeak English (Local)',
                    'locale': locale,
                    'language': _locale_language(locale),
                    'language_code': locale.split('-')[0].lower(),
                    'gender': 'neutral',
                    'personalities': ['Offline'],
                    'styles': ['Local'],
                    'local': True,
                    'engine': 'espeak',
                })
    except Exception:
        pass
    return out


def primary_engine(voices: list[dict[str, Any]] | None = None) -> str | None:
    items = voices if voices is not None else local_voices()
    for candidate in ('kokoro', 'windows-speech', 'espeak'):
        if any(v.get('engine') == candidate for v in items):
            return candidate
    if items:
        return str(items[0].get('engine') or 'edge-tts')
    return 'edge-tts' if edge_available() else None


def available() -> bool:
    return bool(local_voices()) or (remote_allowed() and edge_available())


def status() -> dict[str, Any]:
    locals_ = local_voices()
    edge = edge_available()
    engine = primary_engine(locals_) or ('edge-tts' if edge else None)
    return {
        'available': bool(locals_) or (remote_allowed() and edge),
        'local_available': bool(locals_),
        'edge_available': edge,
        'engine': engine,
        'max_text': MAX_TEXT,
    }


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
    """All local offline voices plus optional neural voices. Raises RuntimeError when none are available."""
    locals_ = local_voices()
    remote: list[dict[str, Any]] = []
    remote_error: Exception | None = None
    if remote_allowed() and edge_available():
        with _cache_lock:
            cached = list(_cache['voices']) if not refresh and _cache['voices'] and time.time() - _cache['at'] < _CACHE_SECONDS else None
        if cached is not None:
            remote = cached
        else:
            import edge_tts

            try:
                raw = asyncio.run(edge_tts.list_voices())
                remote = [v for v in (normalise_voice(item) for item in raw or []) if v]
                remote.sort(key=lambda v: (v['language'], v['name']))
                with _cache_lock:
                    _cache['voices'] = remote
                    _cache['at'] = time.time()
            except Exception as exc:  # network or service error
                remote_error = exc
    if locals_ or remote:
        return locals_ + remote
    if remote_error is not None:
        raise RuntimeError(f'Could not load the voice list: {str(remote_error)[:160]}') from remote_error
    raise RuntimeError('Voice Studio needs an installed local voice or the edge-tts package in the video engine.')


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
    if not is_valid_voice_id(voice):
        raise ValueError('Choose a voice from the list.')
    if not -50 <= rate <= 100:
        raise ValueError('Speed must be between -50% and +100%.')
    if not -50 <= pitch <= 50:
        raise ValueError('Pitch must be between -50 Hz and +50 Hz.')
    return cleaned


def _resolve_local_fallback(voice: str) -> str | None:
    """Map a default neural voice ID onto an installed local voice when offline."""
    locals_ = local_voices()
    if not locals_:
        return None
    preferred_ids = {
        'en-US-AndrewMultilingualNeural': ('local:kokoro:am_michael', 'local:kokoro:am_adam'),
        'en-US-AvaMultilingualNeural': ('local:kokoro:af_heart', 'local:kokoro:af_bella'),
        'en-US-BrianMultilingualNeural': ('local:kokoro:am_adam', 'local:kokoro:bm_george', 'local:kokoro:am_michael'),
        'en-US-EmmaMultilingualNeural': ('local:kokoro:af_bella', 'local:kokoro:bf_emma', 'local:kokoro:af_heart'),
    }
    by_id = {v['id']: v for v in locals_}
    for candidate in preferred_ids.get(voice, ()):
        if candidate in by_id:
            return candidate
    gender = _infer_gender(voice, fallback='')
    if gender:
        for item in locals_:
            if item.get('gender') == gender:
                return str(item['id'])
    return str(locals_[0]['id'])


def _synthesize_local_wav(text: str, voice: str, out_wav: Path) -> tuple[list[dict[str, Any]], float]:
    if _KOKORO_VOICE_ID.match(voice):
        from . import faceless_kokoro

        words, duration, _ = faceless_kokoro.synthesize(text, out_wav, voice)
    elif _WINDOWS_VOICE_ID.match(voice):
        from . import faceless_desk

        words, duration = faceless_desk.windows_narration(text, out_wav, voice)
    elif voice == _ESPEAK_LOCAL_ID:
        from . import dubbing

        dubbing.synthesize_speech(text, out_wav, language='en')
        with wave.open(str(out_wav), 'rb') as wav:
            duration = wav.getnframes() / float(wav.getframerate() or 1)
        tokens = text.split()
        step = duration / max(1, len(tokens))
        words = [{'text': tok, 'start': i * step, 'end': (i + 1) * step} for i, tok in enumerate(tokens)]
    else:
        raise ValueError('Choose a voice from the list.')
    cleaned_words = [
        {'text': str(w['text']), 'start': round(float(w['start']), 3), 'end': round(float(w['end']), 3)}
        for w in words
    ]
    return cleaned_words, float(duration)


def _wav_to_mp3(wav_path: Path, mp3_path: Path) -> bytes:
    subprocess.run(
        [media_env.ffmpeg_bin(), '-hide_banner', '-loglevel', 'error', '-y',
         '-i', str(wav_path), '-c:a', 'libmp3lame', '-b:a', '128k', str(mp3_path)],
        check=True,
        timeout=180,
        capture_output=True,
    )
    return mp3_path.read_bytes()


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
    target = voice
    if not is_local_voice(target) and (not remote_allowed() or not edge_available()):
        fallback = _resolve_local_fallback(target)
        if fallback:
            target = fallback
    if is_local_voice(target):
        with tempfile.TemporaryDirectory(prefix='clipex-voice-') as tmp:
            root = Path(tmp)
            wav_path = root / 'speech.wav'
            mp3_path = root / 'speech.mp3'
            _synthesize_local_wav(cleaned, target, wav_path)
            return _wav_to_mp3(wav_path, mp3_path)
    if not edge_available():
        raise RuntimeError('Voice Studio needs an installed local voice or the edge-tts package in the video engine.')
    chunks = _chunk_tts_text(cleaned, max_chars=420)
    with tempfile.TemporaryDirectory(prefix='clipex-voice-') as tmp:
        root = Path(tmp)
        parts: list[Path] = []
        for index, chunk in enumerate(chunks):
            part = root / f'part-{index:03d}.mp3'
            _speak_chunk(chunk, target, rate, pitch, part)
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


def _narrate_local(lines: list[str], voice: str) -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = []
    with tempfile.TemporaryDirectory(prefix='clipex-narrate-') as tmp:
        root = Path(tmp)
        for index, line in enumerate(lines):
            wav_path = root / f'line-{index:03d}.wav'
            words, _ = _synthesize_local_wav(line, voice, wav_path)
            raw = wav_path.read_bytes()
            if not raw:
                raise RuntimeError('The local voice returned no audio.')
            results.append({
                'audio': base64.b64encode(raw).decode('ascii'),
                'mime': 'audio/wav',
                'words': words,
            })
    return results


def narrate(lines: list[str], voice: str, *, rate: int = 0, pitch: int = 0) -> list[dict[str, Any]]:
    """Speech and word times for each line of a film, in order."""
    if not 1 <= len(lines) <= MAX_LINES:
        raise ValueError(f'Send 1 to {MAX_LINES} lines.')
    cleaned = [validate_request(line, voice, rate, pitch) for line in lines]
    if sum(map(len, cleaned)) > MAX_TEXT:
        raise ValueError(f'Keep the whole script under {MAX_TEXT} characters.')
    target = voice
    if not is_local_voice(target) and (not remote_allowed() or not edge_available()):
        fallback = _resolve_local_fallback(target)
        if fallback:
            target = fallback
    if is_local_voice(target):
        return _narrate_local(cleaned, target)
    if not edge_available():
        raise RuntimeError('Voice Studio needs an installed local voice or the edge-tts package in the video engine.')

    async def _run() -> list[dict[str, Any]]:
        gate = asyncio.Semaphore(_NARRATION_AT_ONCE)

        async def one(line: str) -> dict[str, Any]:
            async with gate:
                return await _narrate_line(line, target, rate, pitch)

        return list(await asyncio.gather(*(one(line) for line in cleaned)))

    return asyncio.run(_run())
