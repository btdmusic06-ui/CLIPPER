"""Translate timed captions into another language, keeping every caption's timing.

Uses the local Ollama model, like dubbing. Captions are sent in numbered batches and the
reply must give back exactly one line per caption; a batch that comes back with the wrong
number of lines is retried one caption at a time, so timings never drift.
"""

from __future__ import annotations

import hashlib
import json
import urllib.request
import re
import threading
import time
from typing import Any, Callable

import httpx

from . import provider_routes

LANGUAGES: dict[str, str] = {
    'en': 'English', 'es': 'Spanish', 'fr': 'French', 'de': 'German', 'it': 'Italian',
    'pt': 'Portuguese', 'nl': 'Dutch', 'pl': 'Polish', 'tr': 'Turkish', 'ru': 'Russian',
    'uk': 'Ukrainian', 'ar': 'Arabic', 'hi': 'Hindi', 'bn': 'Bengali', 'ur': 'Urdu',
    'id': 'Indonesian', 'ms': 'Malay', 'fil': 'Filipino', 'vi': 'Vietnamese', 'th': 'Thai',
    'zh': 'Chinese (Simplified)', 'ja': 'Japanese', 'ko': 'Korean', 'sw': 'Swahili',
    'yo': 'Yoruba', 'ha': 'Hausa', 'tw': 'Twi', 'ro': 'Romanian', 'sv': 'Swedish', 'el': 'Greek',
}
BATCH = 30
MAX_SEGMENTS = 500
# The website reaches this engine through proxies that give up on slow answers, so a request
# waits at most POLL_WAIT seconds and the Studio asks again until the translation is ready.
POLL_WAIT = 20.0
JOB_TTL = 15 * 60
MAX_JOBS = 6
MAX_JOBS_PER_OWNER = 2

Generate = Callable[[str], str]


def language_name(code: str) -> str:
    name = LANGUAGES.get((code or '').strip().lower())
    if not name:
        raise ValueError('Choose a language from the list.')
    return name


def _ollama_generate() -> tuple[Generate, str]:
    # Local-only endpoint, no proxies, no redirects and no cloud aliases. Metadata does not load a model.
    model = provider_routes.verified_model()
    if not model:
        raise RuntimeError('Translation requires Ollama with an installed local text model. For dubbing, you can enter your own translated script.')
    def generate(prompt: str) -> str:
        req = urllib.request.Request(provider_routes.LOCAL_BASE + '/api/generate',
            data=json.dumps({'model': model, 'prompt': prompt, 'stream': False, 'think': False,
                'keep_alive': '2m', 'options': {'temperature': 0.1}}).encode(),
            headers={'Content-Type': 'application/json'})
        try:
            with provider_routes.local_open(req, timeout=120) as response:
                raw = response.read(1024 * 1024 + 1)
            if len(raw) > 1024 * 1024:
                raise ValueError('too large')
            value = json.loads(raw)
            if not isinstance(value, dict) or not isinstance(value.get('response'), str):
                raise ValueError('bad reply')
            return value['response']
        except (OSError, ValueError, TimeoutError) as exc:
            raise RuntimeError('The local Ollama model could not finish translating. Your original text is unchanged.') from exc

    return generate, f'ollama:{model}'


def _strip_think(text: str) -> str:
    return re.sub(r'<think>.*?</think>', '', text or '', flags=re.S).strip()


def _parse_lines(reply: str, expected: int) -> list[str] | None:
    reply = _strip_think(reply)
    match = re.search(r'\[.*\]', reply, flags=re.S)
    if match:
        try:
            data = json.loads(match.group(0))
            if isinstance(data, list) and len(data) == expected and all(isinstance(x, str) for x in data):
                return [x.strip() for x in data]
        except json.JSONDecodeError:
            pass
    numbered: dict[int, str] = {}
    for line in reply.splitlines():
        m = re.match(r'^\s*(\d+)\s*[.):\-]\s*(.+?)\s*$', line)
        if m:
            numbered[int(m.group(1))] = m.group(2)
    if len(numbered) == expected and sorted(numbered) == list(range(1, expected + 1)):
        return [numbered[i] for i in range(1, expected + 1)]
    return None


def _prompt(texts: list[str], language: str) -> str:
    payload = json.dumps(texts, ensure_ascii=False)
    return (
        f'Translate each subtitle line in this JSON array into {language}. Keep the meaning and tone, '
        'keep names as they are, and keep each line short enough to read as a subtitle. '
        f'Reply with ONLY a JSON array of exactly {len(texts)} strings, in the same order.\n{payload}'
    )


def translate_segments(
    segments: list[dict[str, Any]],
    target_language: str,
    *,
    generate: Generate | None = None,
) -> tuple[list[dict[str, Any]], str]:
    """Return (translated segments with the same start/end, engine label)."""
    language = language_name(target_language)
    if not segments:
        raise ValueError('There are no captions to translate.')
    if len(segments) > MAX_SEGMENTS:
        raise ValueError(f'Translate at most {MAX_SEGMENTS} captions at a time.')
    engine = 'supplied'
    if generate is None:
        generate, engine = _ollama_generate()
    texts = [str(s.get('text') or '').strip() for s in segments]
    out: list[str] = []
    for start in range(0, len(texts), BATCH):
        batch = texts[start:start + BATCH]
        lines = None
        try:
            lines = _parse_lines(generate(_prompt(batch, language)), len(batch))
        except httpx.HTTPError as exc:
            raise RuntimeError(f'Ollama did not answer: {str(exc)[:120]}') from exc
        if lines is None or any(text and not line for text, line in zip(batch, lines)):
            lines = []
            for text in batch:
                one = _parse_lines(generate(_prompt([text], language)), 1) if text else ['']
                if not one or (text and not one[0]):
                    raise RuntimeError('The model did not translate every caption. Your original captions are unchanged.')
                lines.append(one[0])
        out.extend(lines)
    translated = [
        {'start': float(seg['start']), 'end': float(seg['end']), 'text': text[:300]}
        for seg, text in zip(segments, out)
    ]
    return translated, engine


class Busy(RuntimeError):
    """Too many translations are already waiting."""


_jobs: dict[str, dict[str, Any]] = {}
_jobs_lock = threading.Lock()
_model_lock = threading.Lock()  # translations share the local model, so they run one at a time


def _run(job: dict[str, Any], segments: list[dict[str, Any]], target_language: str, generate: Generate | None) -> None:
    try:
        with _model_lock:
            job['result'] = translate_segments(segments, target_language, generate=generate)
    except (ValueError, RuntimeError) as exc:
        job['error'] = exc
    except Exception as exc:  # a network error while single captions are retried
        job['error'] = RuntimeError(f'The captions could not be translated: {str(exc)[:120]}')
    finally:
        job['finished'] = time.monotonic()
        job['done'].set()


def translate_job(
    owner: str,
    scope: str,
    segments: list[dict[str, Any]],
    target_language: str,
    *,
    wait: float | None = None,
    generate: Generate | None = None,
) -> tuple[str, tuple[list[dict[str, Any]], str] | None]:
    """Start or join a background translation and wait up to `wait` seconds for it.

    Returns ('working', None) while it runs and ('done', (segments, engine)) once it is ready.
    The same account asking again with the same captions joins the job already running.
    Raises ValueError for bad input, Busy when too many are waiting, RuntimeError when it failed.
    """
    language_name(target_language)
    if not segments:
        raise ValueError('There are no captions to translate.')
    if len(segments) > MAX_SEGMENTS:
        raise ValueError(f'Translate at most {MAX_SEGMENTS} captions at a time.')
    key = hashlib.sha256(
        json.dumps([owner, scope, target_language.strip().lower(), segments], sort_keys=True, default=str).encode('utf-8')
    ).hexdigest()
    now = time.monotonic()
    with _jobs_lock:
        for old, item in list(_jobs.items()):
            if item['done'].is_set() and now - item['finished'] > JOB_TTL:
                del _jobs[old]
        job = _jobs.get(key)
        if job is None:
            waiting = [item for item in _jobs.values() if not item['done'].is_set()]
            if len(waiting) >= MAX_JOBS or sum(item['owner'] == owner for item in waiting) >= MAX_JOBS_PER_OWNER:
                raise Busy('CLIPEX is already translating captions. Try again in a few minutes.')
            job = {'owner': owner, 'done': threading.Event(), 'result': None, 'error': None, 'finished': 0.0}
            _jobs[key] = job
            threading.Thread(
                target=_run, args=(job, segments, target_language, generate), name='caption-translate', daemon=True,
            ).start()
    if not job['done'].wait(POLL_WAIT if wait is None else wait):
        return 'working', None
    if job['error'] is not None:
        with _jobs_lock:
            if _jobs.get(key) is job:
                del _jobs[key]  # let the next try start afresh
        raise job['error']
    return 'done', job['result']
