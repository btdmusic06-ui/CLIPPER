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

from clipper.offline_worker_runtime import local_path, trusted_python, worker_env, PYTHON_FLAGS

from clipper.faceless_kokoro_worker import VOICE_CHOICES

WORKER = Path(__file__).with_name('faceless_kokoro_worker.py')


def config():
    raw_model = os.environ.get('CLIPPER_KOKORO_MODEL', '')
    raw_pack = os.environ.get('CLIPPER_KOKORO_VOICES', '')
    if raw_model or raw_pack:
        # Explicit configuration always wins, including invalid/partial values;
        # never silently replace the operator's selected files.
        model = local_path(raw_model)
        voice_pack = local_path(raw_pack)
        source = 'explicit'
    else:
        # Deterministic discovery in the engine's own model folder only. No
        # scan of drives, registry, user directories or browser-supplied paths.
        models = local_path(os.environ.get('CLIPPER_MODELS', ''), directory=True)
        folder = models / 'kokoro' if models else None
        if not folder or local_path(str(folder), directory=True) != folder:
            return None
        model = local_path(str(folder / 'kokoro-v1.0.onnx'))
        voice_pack = next((p for name in ('voices-v1.0.bin', 'voices-v1.0.npz')
                           if (p := local_path(str(folder / name))) == folder / name), None)
        if model != folder / 'kokoro-v1.0.onnx':
            return None
        source = 'engine-models'
    python = trusted_python(os.environ.get('CLIPPER_KOKORO_PYTHON') or sys.executable)
    if not model or model.suffix.lower() != '.onnx' or not voice_pack or voice_pack.suffix.lower() not in ('.bin', '.npz') or not python:
        return None
    extra_raw = os.environ.get('CLIPPER_KOKORO_EXTRA_SITE_PACKAGES', '')
    extra = local_path(extra_raw, directory=True) if extra_raw else None
    if extra_raw and extra is None:
        return None
    whisper = local_path(os.environ.get('CLIPPER_KOKORO_WHISPER_MODEL', ''), directory=True)
    if whisper and not all(local_path(str(whisper / name)) for name in ('config.json', 'model.bin', 'tokenizer.json')):
        whisper = None
    return {'model': str(model), 'voice_pack': str(voice_pack), 'python': str(python),
            'extra': str(extra) if extra else '', 'whisper': str(whisper) if whisper else '', 'source': source}


def _worker(config, request, timeout):
    # The worker is our own code and receives trusted operator paths on stdin.
    # No path, stderr or arbitrary child output is returned to the client.
    try:
        # A render already has an engine-owned output directory. Probe imports
        # only; it uses configured local engine/temp storage for any scratch.
        scratch = Path(request['output']).parent if request.get('output') else None
        env = worker_env(scratch=scratch, cpu_voice=True)
        cwd = local_path(env.get('TEMP') or env.get('TMP') or env.get('TMPDIR') or '', directory=True)
        result = subprocess.run([config['python'], *PYTHON_FLAGS, str(WORKER)], input=json.dumps({**config, **request}),
                                capture_output=True, encoding='utf-8', timeout=timeout, env=env, cwd=cwd,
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
                'timing': 'estimated', 'choices': [], 'voice_count': 0, 'setup_state': 'not-configured'}
    answer = _probe(tuple(sorted(cfg.items())), int(time.monotonic() // 60))
    if not isinstance(answer, dict):
        return {'available': False, 'reason': 'The configured Kokoro runtime or voice pack is not usable. Check the local setup.',
                'timing': 'estimated', 'choices': [], 'voice_count': 0, 'setup_state': 'runtime-unavailable'}
    reported = answer.get('voices')
    choices = [dict(VOICE_CHOICES[v]) for v in VOICE_CHOICES if isinstance(reported, list) and v in reported]
    return {'available': bool(choices),
            'reason': ('Kokoro local runtime and supported voice presets found. Model inference is checked at render time.'
                       if choices else 'No supported Kokoro voice presets were found in the selected pack.'),
            'timing': 'whisper-if-matched' if choices and answer.get('whisper') else 'estimated',
            'choices': choices, 'voice_count': len(choices), 'setup_state': 'ready' if choices else 'unsupported-pack',
            'source': cfg['source']}


def synthesize(text, out, voice):
    allowed = {c['id'] for c in status()['choices']}
    if voice not in allowed:
        raise RuntimeError('The selected Kokoro voice is no longer available. Check the local voice setup.')
    cfg = config()
    if not cfg:
        raise RuntimeError('The local Kokoro configuration changed. Choose an offline voice again.')
    try:
        output = str(out.resolve())
    except OSError:
        raise RuntimeError('The local narration output directory is unavailable.') from None
    answer = _worker(cfg, {'action': 'render', 'text': text, 'voice': voice.rsplit(':', 1)[-1],
                          'output': output}, 240)
    if not isinstance(answer, dict) or not out.is_file() or not answer.get('words') or not answer.get('duration'):
        raise RuntimeError('Local Kokoro narration could not finish. Check the configured runtime or try a shorter script.')
    return answer['words'], float(answer['duration']), voice + ':' + ('whisper' if answer.get('timing') == 'whisper' else 'phrase-estimated')
