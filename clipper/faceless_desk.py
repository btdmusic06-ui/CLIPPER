"""Offline helpers for the faceless workspace. No downloads, keys or cloud fallbacks."""
from __future__ import annotations

import base64
import functools
import http.client
import io
import json
import math
import re
import textwrap
import os
import secrets
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.parse
import wave
from pathlib import Path

from PIL import Image, ImageOps

from clipper import faceless_kokoro
from clipper.offline_worker_runtime import local_path, trusted_python, worker_env, PYTHON_FLAGS

PICTURE_DIMS = {'9:16': (576, 1024), '1:1': (768, 768), '16:9': (1024, 576)}
_picture_lock = threading.Lock()


_MODEL_COMPONENTS = {
    'sdxl': {
        'scheduler': ('diffusers', {'EulerAncestralDiscreteScheduler', 'EulerDiscreteScheduler', 'DDIMScheduler', 'DPMSolverMultistepScheduler'}),
        'text_encoder': ('transformers', {'CLIPTextModel'}),
        'text_encoder_2': ('transformers', {'CLIPTextModelWithProjection'}),
        'tokenizer': ('transformers', {'CLIPTokenizer'}),
        'tokenizer_2': ('transformers', {'CLIPTokenizer'}),
        'unet': ('diffusers', {'UNet2DConditionModel'}),
        'vae': ('diffusers', {'AutoencoderKL'}),
    },
    'ltx': {
        'scheduler': ('diffusers', {'FlowMatchEulerDiscreteScheduler'}),
        'text_encoder': ('transformers', {'T5EncoderModel'}),
        'tokenizer': ('transformers', {'T5Tokenizer'}),
        'transformer': ('diffusers', {'LTXVideoTransformer3DModel'}),
        'vae': ('diffusers', {'AutoencoderKLLTXVideo'}),
    },
}


def _compatible_snapshot(path, kind):
    """Recognize the expected built-in pipelines; require local safetensors.
    This file-layout check is not a trust or cryptographic authenticity proof.
    """
    if not path:
        return False
    components = _MODEL_COMPONENTS[kind]
    try:
        index = local_path(str(path / 'model_index.json'))
        if not index or index.stat().st_size > 64*1024:
            return False
        obj = json.loads(index.read_text(encoding='utf-8'))
        expected = 'StableDiffusionXLPipeline' if kind == 'sdxl' else 'LTXPipeline'
        if (not isinstance(obj, dict) or obj.get('_class_name') != expected
                or any(key in obj for key in ('custom_pipeline', 'custom_revision', 'auto_map', 'trust_remote_code'))):
            return False
        for key, (library, classes) in components.items():
            value = obj.get(key)
            if (not isinstance(value, list) or len(value) != 2 or value[0] != library
                    or not isinstance(value[1], str) or value[1] not in classes
                    or not local_path(str(path/key), directory=True)):
                return False
        # Reject custom component import specifications. Standard optional
        # null components and scalar pipeline configuration are fine.
        for key, value in obj.items():
            if key not in components and isinstance(value, (list, dict)):
                if key not in ('feature_extractor', 'image_encoder') or value != [None, None]:
                    return False
        required = ('unet', 'vae', 'text_encoder', 'text_encoder_2') if kind == 'sdxl' else ('transformer', 'vae', 'text_encoder')
        pattern = '*fp16*.safetensors' if kind == 'sdxl' else '*.safetensors'
        for part in required:
            files = [local_path(str(file)) for file in (path/part).glob(pattern)]
            if not files or not all(file and file.stat().st_size > 0 for file in files):
                return False
        return True
    except (OSError, ValueError, TypeError):
        return False


def _cached_snapshot(hf_home, kind):
    cache = local_path(str(hf_home), directory=True)
    if cache:
        folder = 'models--stabilityai--sdxl-turbo' if kind == 'sdxl' else 'models--Lightricks--LTX-Video-0.9.5'
        snapshots = local_path(str(cache/'hub'/folder/'snapshots'), directory=True)
        if snapshots:
            for snap in sorted(snapshots.glob('*')):
                path = local_path(str(snap), directory=True)
                if _compatible_snapshot(path, kind):
                    return path
    return None


def sdxl_snapshot(hf_home):
    configured = os.environ.get('CLIPPER_SDXL_MODEL_DIR', '').strip()
    if configured:
        path = local_path(configured, directory=True)
        return path if _compatible_snapshot(path, 'sdxl') else None
    return _cached_snapshot(hf_home, 'sdxl')


def ltx_snapshot(hf_home):
    return _cached_snapshot(hf_home, 'ltx')


def picture_status(worker, hf_home):
    reason = 'Install the local CUDA picture runtime and restart CLIPEX. No model will be downloaded here.'
    if worker and trusted_python(str(worker)):
        if sdxl_snapshot(hf_home):
            return {'available': True, 'engine': 'SDXL-Turbo',
                    'reason': 'Local runtime and cached model files found. Compatibility and CUDA are checked at render time.'}
        reason = 'SDXL-Turbo is not cached for the selected local runtime. Import your own picture, or configure the model separately.'
    return {'available': False, 'engine': 'SDXL-Turbo', 'reason': reason}


def render_picture(worker, hf_home, root, prompt, shape):
    if shape not in PICTURE_DIMS or not 4 <= len(prompt.strip()) <= 600:
        raise ValueError('Enter a picture description (4–600 characters) and choose a supported shape.')
    status = picture_status(worker, hf_home)
    model_dir = sdxl_snapshot(hf_home) if status['available'] else None
    if not model_dir:
        raise RuntimeError(status['reason'] if not status['available'] else 'The selected model changed. Recheck the local picture engine.')
    if not _picture_lock.acquire(blocking=False):
        raise BlockingIOError('A picture is already rendering. Try again when it finishes.')
    try:
        # Directory is private to this request. Return bytes, never accept a client path.
        with tempfile.TemporaryDirectory(prefix='picture-', dir=root) as tmp:
            out = Path(tmp)
            cfg = {'mode': 'ai_scenes', 'model_id': str(model_dir), 'local_files_only': True,
                   'aspect_ratio': shape, 'out_dir': tmp, 'scenes': [{'prompt': prompt.strip(), 'seed': secrets.randbelow(2**30)+1}]}
            conf = out / 'request.json'
            conf.write_text(json.dumps(cfg), encoding='utf-8')
            env = worker_env(scratch=out)
            try:
                runtime = trusted_python(str(worker))
                if not runtime:
                    raise RuntimeError('The local picture runtime is unavailable.')
                result = subprocess.run([str(runtime), *PYTHON_FLAGS, '-u', str(Path(__file__).with_name('faceless_visual_worker.py')),
                                         '--config', str(conf)], capture_output=True, timeout=300, env=env,
                                        cwd=out, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
            except subprocess.TimeoutExpired:
                raise RuntimeError('The local picture worker timed out. Check GPU availability.') from None
            output = local_path(str(out / 'scene_000.png'))
            if result.returncode or not output or output.parent != out.resolve() or output.name != 'scene_000.png' or output.stat().st_size > 12*1024**2:
                raise RuntimeError('The local picture worker could not render. Check the CUDA runtime, cached model and free GPU memory.')
            with Image.open(output) as image:
                if image.format != 'PNG' or image.size != PICTURE_DIMS[shape]:
                    raise RuntimeError('The picture worker returned an unexpected image.')
                image.verify()
            return output.read_bytes()
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError, subprocess.SubprocessError):
        raise RuntimeError('The local picture worker failed. Check the trusted runtime, model and scratch storage.') from None
    finally:
        _picture_lock.release()


class LocalWriterError(Exception):
    """Only fixed, user-facing diagnostics. Never include remote response bodies."""


def local_writer(prompt, timeout, *, diagnostics=False):
    """Use only the verified loopback Ollama writer; no redirects or cloud fallback."""
    from clipper import provider_routes

    def unavailable(reason):
        if diagnostics:
            raise LocalWriterError(reason)
        return None

    try:
        base = urllib.parse.urlsplit(os.environ.get('CLIPPER_OLLAMA_URL', 'http://127.0.0.1:11434'))
        if (base.scheme != 'http' or base.hostname not in ('127.0.0.1', 'localhost', '::1')
                or base.path not in ('', '/') or base.username or base.password or base.query or base.fragment):
            return unavailable('CLIPEX requires a local Ollama address. Start Ollama on this computer or edit your script directly.')
        host = '::1' if base.hostname == '::1' else '127.0.0.1'
        port = base.port or 11434
    except ValueError:
        return unavailable('CLIPEX requires a valid local Ollama address. Check the local setup or edit your script directly.')

    def call(path, body=None, seconds=2):
        c = http.client.HTTPConnection(host, port, timeout=seconds)
        try:
            c.request('GET' if body is None else 'POST', path, body=None if body is None else json.dumps(body),
                      headers={'Content-Type': 'application/json'})
            response = c.getresponse()
            if response.status != 200:
                return None
            raw = response.read(2*1024*1024 + 1)
            if len(raw) > 2*1024*1024:
                return None
            value = json.loads(raw)
            return value if isinstance(value, dict) else None
        finally:
            c.close()

    try:
        tags = call('/api/tags')
    except (OSError, ValueError, TypeError, http.client.HTTPException):
        return unavailable('Local Ollama is not responding. Start Ollama on this computer and try again, or edit your script directly.')
    if not isinstance(tags, dict) or not isinstance(tags.get('models'), list):
        return unavailable('Local Ollama did not provide its installed model list. Check the local service or edit your script directly.')
    model = provider_routes.verified_model(call, tags=tags)
    if not model:
        return unavailable('No eligible installed local text model was verified. Select an installed local text model in Ollama, or edit your script directly.')

    try:
        resp = call('/api/generate', {'model':model, 'prompt':prompt, 'stream':False, 'think':False, 'format':'json',
                                     'options':{'temperature':0.55, 'num_predict':1400}}, timeout)
    except (OSError, ValueError, TypeError, http.client.HTTPException):
        return unavailable('The installed local writer did not answer in time. Try again when Ollama is ready, or edit your script directly.')
    answer = resp.get('response') if isinstance(resp, dict) else None
    if not isinstance(answer, str) or not answer.strip():
        return unavailable('The installed local writer returned no storyline. Try again when Ollama is ready, or edit your script directly.')
    return answer, 'ollama:'+model


def _ps():
    return Path(os.environ.get('SystemRoot', r'C:\Windows')) / 'System32/WindowsPowerShell/v1.0/powershell.exe'


@functools.lru_cache(maxsize=2)
def _voices(interval):
    voices = []
    if os.name == 'nt' and _ps().is_file():
        script = ("$ErrorActionPreference='Stop';[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);"
                  "Add-Type -AssemblyName System.Speech;$sp=New-Object System.Speech.Synthesis.SpeechSynthesizer;"
                  "@($sp.GetInstalledVoices()|Where-Object Enabled|ForEach-Object {$_.VoiceInfo}|"
                  "Select-Object Name,@{n='locale';e={$_.Culture.Name}})|ConvertTo-Json -Compress")
        try:
            p = subprocess.run([str(_ps()), '-NoProfile', '-NonInteractive','-Command', script],
                               capture_output=True, timeout=6, creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
            data = json.loads(p.stdout.decode('utf-8-sig'))
            for v in data if isinstance(data,list) else [data]:
                if isinstance(v.get('Name'),str) and len(v['Name']) < 54:
                    voices.append({'id':'windows:'+v['Name'], 'label':v['Name']+' (offline)', 'locale':v['locale'], 'gender':'Local'})
        except (ValueError, KeyError, TypeError, OSError, subprocess.SubprocessError):
            pass
    if shutil.which('espeak-ng') or shutil.which('espeak'):
        voices.append({'id':'local:espeak', 'label':'eSpeak English (offline)', 'locale':'en-US', 'gender':'Local'})
    return voices


def voices():
    return list(_voices(int(time.monotonic() // 60))) + faceless_kokoro.status()["choices"]


def windows_narration(text, out, voice):
    if voice not in {v['id'] for v in voices() if v['id'].startswith('windows:')}:
        raise RuntimeError('Select an installed offline voice and retry.')
    # The PowerShell program is constant; user text + OS voice names are data passed on stdin.
    script = ("$ErrorActionPreference='Stop';$x=[Console]::In.ReadToEnd()|ConvertFrom-Json;"
              "Add-Type -AssemblyName System.Speech;$sp=New-Object System.Speech.Synthesis.SpeechSynthesizer;"
              "try{$sp.SelectVoice($x.voice);$sp.SetOutputToWaveFile($x.out);$sp.Speak($x.text)}finally{$sp.Dispose()}")
    proc = subprocess.run([str(_ps()), '-NoProfile', '-NonInteractive', '-EncodedCommand',
                           base64.b64encode(script.encode('utf-16le')).decode('ascii')],
                          input=json.dumps({'text':text,'out':str(out.resolve()),'voice':voice[8:]}).encode('ascii'),
                          capture_output=True, timeout=120, creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    if proc.returncode:
        raise RuntimeError('Windows offline voice could not complete the narration.')
    with wave.open(str(out), 'rb') as wav:
        duration = wav.getnframes()/wav.getframerate()
    tokens = text.split()
    if not tokens or duration <= 0:
        raise RuntimeError('The offline voice returned no speech.')
    delta = duration/len(tokens)
    return [{'text':t,'start':i*delta,'end':(i+1)*delta} for i,t in enumerate(tokens)], duration


def normalized_still(payload):
    if not payload or len(payload) > 6*1024**2:
        raise ValueError('Each picture must be at most 6 MB.')
    try:
        with Image.open(io.BytesIO(payload)) as source:
            if source.format not in ('JPEG', 'PNG', 'WEBP') or source.width*source.height > 32_000_000 or getattr(source, 'is_animated', False):
                raise ValueError('Use a still PNG, JPEG or WebP under 32 megapixels.')
            source.thumbnail((1280,1280))
            image = ImageOps.exif_transpose(source).convert('RGB')
            out=io.BytesIO()
            image.save(out, format='JPEG', quality=92)
            return out.getvalue()
    except (OSError, Image.DecompressionBombError) as exc:
        raise ValueError('One of the imported pictures could not be decoded.') from exc


def caption_clock(text, path):
    tokens=text.split()
    if not tokens:
        raise ValueError('Write some words to display as captions.')
    duration=max(1.5,len(tokens)/2.6)
    with wave.open(str(path),'wb') as track:
        track.setnchannels(1)
        track.setsampwidth(2)
        track.setframerate(16000)
        track.writeframes(bytes(round(16000*duration)*2))
    step=duration/len(tokens)
    return [{'text':t,'start':i*step,'end':(i+1)*step} for i,t in enumerate(tokens)],duration

def documentary_captions(words, duration, width, height):
    """Quiet phrase-level subtitles: no word flashes or aggressive animation."""
    portrait = height > width
    font = max(34, round(min(width, height) * (0.052 if portrait else 0.045)))
    margin = round(height*(.14 if portrait else .11))
    align = 8 if portrait else 2
    side = round(width*.10)
    header = (
        '[Script Info]\nScriptType: v4.00+\nWrapStyle: 0\nScaledBorderAndShadow: yes\n'
        f'PlayResX: {width}\nPlayResY: {height}\n\n[V4+ Styles]\n'
        'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, '
        'Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, '
        'MarginL, MarginR, MarginV, Encoding\n'
        f'Style: Story,DejaVu Sans,{font},&H00FFFFFF,&H00FFFFFF,&H00141B20,&H6410161B,0,0,0,0,100,100,0,0,1,2.4,1.1,{align},{side},{side},{margin},1\n\n'
        '[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n'
    )
    def stamp(t):
        ticks = round(max(0.0, t)*100)
        return f'{ticks//360000}:{ticks//6000%60:02}:{ticks//100%60:02}.{ticks%100:02}'
    def literal(text):
        # ASS treats braces/backslashes as override syntax. Render visible
        # equivalents so narration text cannot inject drawing or positioning.
        return re.sub(r'[\x00-\x1f\x7f]', '', text).translate(str.maketrans({'{':'｛', '}':'｝', '\\':'＼'}))
    cues = []
    current = []
    last_end = 0.0
    for word in words:
        try:
            token = str(word['text']).strip()
            start, end = float(word['start']), float(word['end'])
            if not token or not math.isfinite(start) or not math.isfinite(end) or not 0 <= start < end:
                continue
            start = max(start, last_end)
            end = min(end, duration)
            if start >= end:
                continue
            last_end = end
        except (KeyError, ValueError, TypeError):
            continue
        if current and (len(' '.join(t[0] for t in current))+len(token)>65 or start-current[0][1]>3.2):
            cues.append(current); current = []
        current.append((token, start, end))
        if re.search(r'[.!?][\'”"\)]*$', token):
            cues.append(current); current = []
    if current:
        cues.append(current)
    for i, cue in enumerate(cues):
        start = cue[0][1]
        next_start = cues[i+1][0][1] if i+1<len(cues) else duration
        end = min(duration, next_start, cue[-1][2] + .10)
        if round(end*100) <= round(start*100):
            continue
        line = textwrap.fill(literal(' '.join(t[0] for t in cue)), width=35 if portrait else 55)
        header += f'Dialogue: 0,{stamp(start)},{stamp(end)},Story,,0,0,0,,{line.replace(chr(10), chr(92)+"N")}\n'
    return header
