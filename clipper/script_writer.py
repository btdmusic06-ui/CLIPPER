"""Script writer (CLIPEX 1.0.20): turn a plain description into a hook and script for a faceless video.

Home lets people describe the video they want ("a 30-second video on three money habits"). The
local AI model (Ollama) on the CLIPEX PC writes the opening hook and the words to be spoken; the
person reviews them in Faceless video before anything is made. A cold model can take minutes to
load, so writing runs as a background job.
"""
from __future__ import annotations

import json
import os
import re
import threading
import time
import urllib.request
import uuid
from typing import Any, Callable

from clipper import intelligence, trends

LENGTHS = (15, 30, 45, 60, 90)
WORDS_PER_SECOND = 2.6
JOB_TTL = 3600
MAX_ACTIVE_PER_OWNER = 2
MAX_RUNS_PER_HOUR = 20
AI_TIMEOUT = 300.0


class Busy(Exception):
    """Too many scripts being written for this account right now."""


class NoModel(Exception):
    """No local AI model is installed on the CLIPEX PC."""


_lock = threading.Lock()
_jobs: dict[str, dict[str, Any]] = {}
_runs: dict[str, list[float]] = {}


def normalize(description: str, seconds: int | None) -> tuple[str, int]:
    text = ' '.join(str(description or '').split())[:600]
    if len(text) < 4:
        raise ValueError('Describe the video you want, for example "a 30-second video on three money habits".')
    if seconds is None:
        match = re.search(r'\b(\d{1,3})\s*(?:-\s*)?(s|sec|secs|second|seconds|min|minute|minutes)\b', text, re.I)
        seconds = 30
        if match:
            value = int(match.group(1))
            seconds = value * 60 if match.group(2).lower().startswith('m') else value
    seconds = min(LENGTHS, key=lambda n: abs(n - int(seconds)))
    return text, seconds


def prompt_for(description: str, seconds: int) -> str:
    words = int(seconds * WORDS_PER_SECOND)
    return (
        'Write the voiceover for a faceless short video. The request below comes from the creator.\n'
        f'Request: {json.dumps(description, ensure_ascii=False)}\n'
        f'The video is about {seconds} seconds long, so the hook and script together are about {words} words. '
        'The hook is one short sentence that makes people stop scrolling. The script is what the narrator says '
        'after the hook: plain spoken sentences, no headings, no emojis, no stage directions, no hashtags. '
        'Return JSON only: {"title": "a short video title", "hook": "...", "script": "..."}'
    )


def parse(raw: str, seconds: int) -> dict[str, Any] | None:
    try:
        data = json.loads(raw)
    except (TypeError, json.JSONDecodeError):
        match = re.search(r'\{.*\}', raw or '', re.S)
        if not match:
            return None
        try:
            data = json.loads(match.group(0))
        except json.JSONDecodeError:
            return None
    if not isinstance(data, dict):
        return None
    clean = lambda value, limit: re.sub(r'[*_#`]+', '', ' '.join(str(value or '').split()))[:limit].strip()  # noqa: E731
    hook = clean(data.get('hook'), 200)
    script = clean(data.get('script'), 4000)
    if not script or len(script.split()) < 8:
        return None
    words = len(f'{hook} {script}'.split())
    return {
        'title': clean(data.get('title'), 120),
        'hook': hook,
        'script': script,
        'seconds': seconds,
        'words': words,
        'estimated_seconds': round(words / WORDS_PER_SECOND),
    }


def ask_model(description: str, seconds: int, *, timeout: float = AI_TIMEOUT) -> tuple[dict[str, Any] | None, str]:
    model = trends.pick_model(intelligence.ollama_available_models(timeout=2.0))
    if not model:
        raise NoModel('No AI model is installed on the CLIPEX PC, so the script could not be written.')
    base = os.environ.get('CLIPPER_OLLAMA_URL', 'http://127.0.0.1:11434').rstrip('/')
    payload = {
        'model': model,
        'prompt': prompt_for(description, seconds),
        'stream': False,
        'think': False,
        'format': 'json',
        'options': {'temperature': 0.7, 'num_predict': 900},
    }
    req = urllib.request.Request(f'{base}/api/generate', data=json.dumps(payload).encode(),
                                 headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = json.load(resp).get('response', '')
    return parse(raw, seconds), model


def _view(job: dict[str, Any]) -> dict[str, Any]:
    return {k: job.get(k) for k in ('id', 'description', 'seconds', 'status', 'error', 'result', 'model', 'created_at', 'finished_at')}


def _prune(now: float) -> None:
    for job_id, job in list(_jobs.items()):
        if now - job['created_at'] > JOB_TTL:
            _jobs.pop(job_id, None)
    for owner, runs in list(_runs.items()):
        _runs[owner] = [t for t in runs if now - t < 3600]


def start(owner: str, description: str, seconds: int | None = None, *, runner: Callable[[str], None] | None = None) -> dict[str, Any]:
    text, length = normalize(description, seconds)
    now = time.time()
    with _lock:
        _prune(now)
        if len([j for j in _jobs.values() if j['owner'] == owner and j['status'] == 'working']) >= MAX_ACTIVE_PER_OWNER:
            raise Busy('Wait for the script that is being written to finish.')
        if len(_runs.get(owner, [])) >= MAX_RUNS_PER_HOUR:
            raise Busy(f'You can have {MAX_RUNS_PER_HOUR} scripts written an hour. Try again later.')
        job_id = uuid.uuid4().hex
        job = {'id': job_id, 'owner': owner, 'description': text, 'seconds': length, 'status': 'working',
               'error': None, 'result': None, 'model': None, 'created_at': now, 'finished_at': None}
        _jobs[job_id] = job
        _runs.setdefault(owner, []).append(now)
    if runner is not None:
        runner(job_id)
    else:
        threading.Thread(target=run_job, args=(job_id,), name=f'script-{job_id[:8]}', daemon=True).start()
    return _view(job)


def run_job(job_id: str, *, ask: Callable[[str, int], tuple[dict[str, Any] | None, str]] = ask_model) -> None:
    with _lock:
        job = _jobs.get(job_id)
        if not job:
            return
        description, seconds = job['description'], job['seconds']
    try:
        result, model = ask(description, seconds)
        if not result:
            raise ValueError('The AI model did not return a usable script. Try again, or describe the video in more detail.')
        fields = {'status': 'done', 'result': result, 'model': model}
    except (NoModel, ValueError) as exc:
        fields = {'status': 'error', 'error': str(exc)}
    except Exception:
        fields = {'status': 'error', 'error': 'The AI model did not answer in time. Try again in a minute.'}
    with _lock:
        if job_id in _jobs:
            _jobs[job_id].update(fields, finished_at=time.time())


def get_job(owner: str, job_id: str) -> dict[str, Any]:
    with _lock:
        job = _jobs.get(job_id)
        if not job or job['owner'] != owner:
            raise KeyError(job_id)
        return _view(job)


def _reset_for_tests() -> None:
    with _lock:
        _jobs.clear()
        _runs.clear()
