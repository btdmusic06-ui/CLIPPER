"""Optional, explicitly configured offline narration. Values come from the local
engine operator's environment, never from a browser or job request.
No dependencies, models or voice packs are downloaded here.
"""
from __future__ import annotations

import functools
import json
import os
import subprocess
import sys
import time
from pathlib import Path

VOICE_CHOICES = {
    'af_heart': {'id': 'local:kokoro:af_heart', 'label': 'Kokoro · Heart (English, neural, offline)', 'gender': 'Female', 'locale': 'en-US'},
    'am_michael': {'id': 'local:kokoro:am_michael', 'label': 'Kokoro · Michael (English, neural, offline)', 'gender': 'Male', 'locale': 'en-US'},
}
WORKER = Path(__file__).with_name('faceless_kokoro_worker.py')


def local_path(raw: str, *, directory: bool = False) -> Path | None:
    """Do not resolve relative paths or remote network shares."""
    try:
        p = Path(raw)
        if not raw or not p.is_absolute() or str(p).startswith(('\\\\', '//')):
            return None
        p = p.resolve(strict=True)
        if str(p).startswith(('\\\\', '//')):
            return None
        return p if (p.is_dir() if directory else p.is_file()) else None
    except (OSError, ValueError, RuntimeError):
        return None


def config():
    model = local_path(os.environ.get('CLIPPER_KOKORO_MODEL', ''))
    voice_pack = local_path(os.environ.get('CLIPPER_KOKORO_VOICES', ''))
    python = local_path(os.environ.get('CLIPPER_KOKORO_PYTHON') or sys.executable)
    if not model or model.suffix.lower() != '.onnx' or not voice_pack or voice_pack.suffix.lower() not in ('.bin', '.npz') or not python:
        return None
    extra_raw = os.environ.get('CLIPPER_KOKORO_EXTRA_SITE_PACKAGES', '')
    extra = local_path(extra_raw, directory=True) if extra_raw else None
    if extra_raw and extra is None:
        return None
    whisper = local_path(os.environ.get('CLIPPER_KOKORO_WHISPER_MODEL', ''), directory=True)
    if whisper and not all((whisper / name).is_file() for name in ('config.json', 'model.bin', 'tokenizer.json')):
        whisper = None
    return {'model': str(model), 'voice_pack': str(voice_pack), 'python': str(python),
            'extra': str(extra) if extra else '', 'whisper': str(whisper) if whisper else ''}


def _worker(config, request, timeout):
    # The worker is our own code and receives trusted operator paths on stdin.
    # No path, stderr or arbitrary child output is returned to the client.
    env = dict(os.environ, HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1',
               HF_HUB_DISABLE_TELEMETRY='1', ONNX_PROVIDER='CPUExecutionProvider',
               PYTHONDONTWRITEBYTECODE='1', OMP_NUM_THREADS='2', MKL_NUM_THREADS='2',
               PYTHONIOENCODING='utf-8')
    try:
        result = subprocess.run([config['python'], '-B', str(WORKER)], input=json.dumps({**config, **request}),
                                capture_output=True, encoding='utf-8', timeout=timeout, env=env,
                                creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        if result.returncode:
            return None
        # The worker may emit library warnings. Accept only the final JSON result.
        return json.loads(result.stdout.strip().splitlines()[-1])
    except (OSError, ValueError, IndexError, subprocess.SubprocessError):
        return None


@functools.lru_cache(maxsize=6)
def _probe(signature, interval):
    cfg = dict(signature)
    return _worker(cfg, {'action': 'probe'}, 12)


def status():
    cfg = config()
    if not cfg:
        return {'available': False, 'reason': 'Optional Kokoro is not configured. Configure local model and voice-pack files, or use another offline voice.',
                'timing': 'estimated', 'choices': []}
    answer = _probe(tuple(sorted(cfg.items())), int(time.monotonic() // 60))
    if not isinstance(answer, dict):
        return {'available': False, 'reason': 'The configured Kokoro runtime or voice pack is not usable. Check the local setup.',
                'timing': 'estimated', 'choices': []}
    choices = [VOICE_CHOICES[v] for v in VOICE_CHOICES if v in (answer.get('voices') or [])]
    return {'available': bool(choices),
            'reason': ('Kokoro local runtime and supported voice presets found. Model inference is checked at render time.'
                       if choices else 'No supported Kokoro voice presets were found in the selected pack.'),
            'timing': 'whisper-if-matched' if choices and answer.get('whisper') else 'estimated',
            'choices': choices}


def synthesize(text, out, voice):
    allowed = {c['id'] for c in status()['choices']}
    if voice not in allowed:
        raise RuntimeError('The selected Kokoro voice is no longer available. Check the local voice setup.')
    cfg = config()
    if not cfg:
        raise RuntimeError('The local Kokoro configuration changed. Choose an offline voice again.')
    answer = _worker(cfg, {'action': 'render', 'text': text, 'voice': voice.rsplit(':', 1)[-1],
                          'output': str(out.resolve())}, 240)
    if not isinstance(answer, dict) or not out.is_file() or not answer.get('words') or not answer.get('duration'):
        raise RuntimeError('Local Kokoro narration could not finish. Check the configured runtime or try a shorter script.')
    return answer['words'], float(answer['duration']), voice + ':' + ('whisper' if answer.get('timing') == 'whisper' else 'phrase-estimated')
