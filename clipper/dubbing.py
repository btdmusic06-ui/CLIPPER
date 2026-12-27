"""Real local AI video dubbing: Ollama translation (or supplied text) + offline TTS + FFmpeg duck/mux."""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import tempfile
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx

from clipper import audio_ops, branding, media_env, watermark, macos_speech

FLITE_VOICES = ('slt', 'rms', 'awb', 'kal16', 'kal')


def detect_tts_engine() -> dict[str, Any]:
    """Probe the best real offline speech synthesizer available on this host."""
    native_voices = macos_speech.installed_voices()
    if native_voices:
        return {'available': True, 'engine': 'macos-say', 'voices': [name for name, _ in native_voices]}
    if shutil.which('piper'):
        return {'available': True, 'engine': 'piper', 'voices': ['default']}
    for bin_name in ('espeak-ng', 'espeak'):
        if shutil.which(bin_name):
            return {'available': True, 'engine': bin_name, 'voices': ['default']}
    # Check FFmpeg built-in libflite audio filter
    try:
        ff = media_env.ffmpeg_bin()
        res = subprocess.run([ff, '-hide_banner', '-filters'], capture_output=True, text=True, timeout=10)
        if ' flite ' in (res.stdout or ''):
            return {'available': True, 'engine': 'ffmpeg-flite', 'voices': list(FLITE_VOICES)}
    except Exception:
        pass
    return {'available': False, 'engine': None, 'voices': []}


def translate_text(source_text: str, target_language: str, *, supplied_text: str | None = None) -> tuple[str, str]:
    """Return (text_to_speak, translation_engine). Never fabricates a fake translation."""
    if supplied_text and supplied_text.strip():
        return supplied_text.strip(), 'supplied'

    lang = (target_language or '').strip().lower()
    if lang in ('en', 'en-us', 'en-gb', 'english'):
        if source_text.strip():
            return source_text.strip(), 'source-english'
        raise ValueError('No source transcript text available to dub')

    # Try Ollama for real local translation
    caps = media_env.capabilities()
    ol = caps.get('ollama') or {}
    models = ol.get('models') or []
    if ol.get('available') and models:
        base = os.environ.get('OLLAMA_HOST', 'http://127.0.0.1:11434').rstrip('/')
        try:
            resp = httpx.post(
                f'{base}/api/generate',
                json={
                    'model': models[0],
                    'prompt': f'Translate the following speech transcript naturally into {target_language}. Return ONLY the translated text:\n{source_text}',
                    'stream': False,
                },
                timeout=25.0,
            )
        except httpx.HTTPError:
            resp = None
        if resp is not None and resp.status_code == 200:
            translated = (resp.json().get('response') or '').strip()
            if translated:
                return translated, f'ollama:{models[0]}'

    raise RuntimeError(
        f'Local translation to "{target_language}" requires Ollama or an explicit translated_text payload'
    )


_ESPEAK_VOICE = re.compile(r'^[a-z]{2,3}(?:-[a-z0-9]{1,8}){0,3}$')


def espeak_voice(language: str | None) -> str:
    """An espeak voice name from a language code such as "en", "pt-br" or "en-gb-x-rp".

    The language comes from the request, and espeak reads it as a command-line argument, so a
    value like "-f.env" would be an option. Anything that is not a plain language code becomes "en".
    """
    code = (language or '').strip().lower().replace('_', '-')
    return code if _ESPEAK_VOICE.match(code) else 'en'


def synthesize_speech(text: str, out_wav: Path, *, voice: str = 'slt', language: str = 'en') -> dict[str, Any]:
    """Synthesize real non-silent speech audio to WAV using the detected local TTS engine."""
    info = detect_tts_engine()
    if not info['available']:
        raise RuntimeError('No local TTS engine available (install espeak-ng, piper, or FFmpeg with libflite)')

    clean_text = re.sub(r'[\r\n\t]+', ' ', (text or '').strip())
    if not clean_text:
        raise ValueError('Text to synthesize cannot be empty')

    out_wav = Path(out_wav)
    engine = info['engine']

    if engine == 'macos-say':
        voice = macos_speech.synthesize(clean_text, out_wav, language=language, voice=voice)
    elif engine in ('espeak-ng', 'espeak'):
        out_wav.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory() as short_tmp:
            short_wav = Path(short_tmp) / 's.wav'
            # The text comes from the user. On the command line, text such as "-f/proc/self/environ"
            # would be read as an option and make espeak speak a server file. It goes in a file instead.
            text_file = Path(short_tmp) / 'text.txt'
            text_file.write_text(clean_text, encoding='utf-8')
            cmd = [engine, '-v', espeak_voice(language), '-b', '1', '-w', str(short_wav), '-f', str(text_file)]
            res = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
            if res.returncode != 0 or not short_wav.is_file():
                raise RuntimeError(f'{engine} failed: {(res.stderr or "").strip()[:200]}')
            shutil.copy2(short_wav, out_wav)
    elif engine == 'ffmpeg-flite':
        ff = media_env.ffmpeg_bin()
        v = voice if voice in FLITE_VOICES else 'slt'
        # Strip characters that could confuse flite or filter parsing
        safe_txt = re.sub(r"[^A-Za-z0-9 ,.!?'-]", ' ', clean_text)
        with tempfile.NamedTemporaryFile('w', suffix='.txt', delete=False, encoding='utf-8') as tf:
            tf.write(safe_txt)
            tf_path = Path(tf.name)
        try:
            escaped_path = str(tf_path).replace('\\', '/').replace(':', '\\:')
            cmd = [
                ff, '-v', 'error', '-y',
                '-f', 'lavfi', '-i', f"flite=textfile='{escaped_path}':voice={v}",
                '-ar', '48000', '-ac', '1',
                str(out_wav),
            ]
            res = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
            if res.returncode != 0 or not out_wav.is_file():
                raise RuntimeError(f'FFmpeg flite failed: {(res.stderr or "").strip()[:200]}')
        finally:
            tf_path.unlink(missing_ok=True)
    else:
        raise RuntimeError(f'Unsupported TTS engine: {engine}')

    stats = audio_ops.measure_audio_stats(out_wav)
    if stats.get('mean_volume_db') is None or stats['mean_volume_db'] <= -75.0:
        raise RuntimeError('Synthesized TTS audio was silent or invalid')
    return {'engine': engine, 'voice': voice, 'audio_stats': stats}


def _dubs_index_path(project_dir: Path) -> Path:
    d = project_dir / 'dubs'
    d.mkdir(parents=True, exist_ok=True)
    return d / 'index.json'


def list_dubs(project_dir: Path, clip_index: int | None = None) -> list[dict[str, Any]]:
    p = _dubs_index_path(project_dir)
    if not p.is_file():
        return []
    try:
        items = json.loads(p.read_text())
    except Exception:
        return []
    out = []
    for it in items:
        if clip_index is not None and int(it.get('clip_index', 0)) != clip_index:
            continue
        if (project_dir / 'dubs' / f"{it['id']}.mp4").is_file():
            out.append(it)
    return out


def get_dub_file(project_dir: Path, dub_id: str) -> Path | None:
    if not re.fullmatch(r'[a-f0-9]{32}', dub_id or ''):
        return None
    p = project_dir / 'dubs' / f'{dub_id}.mp4'
    return p if p.is_file() else None


def dub_clip(
    project_id: str,
    project_dir: Path,
    source_video: Path,
    clip: dict[str, Any],
    clip_index: int,
    *,
    target_language: str,
    translated_text: str | None = None,
    voice: str = 'slt',
    duck_original_db: float = -18.0,
    burn_captions: bool = False,
) -> dict[str, Any]:
    """Run full local dubbing pipeline: translate -> TTS WAV -> FFmpeg duck/mix (+ optional captions) -> MP4."""
    start = float(clip['start'])
    end = float(clip['end'])
    dur = max(0.5, end - start)
    source_text = ' '.join(w.get('text', '').strip() for w in (clip.get('words') or [])).strip()

    spoken_text, trans_engine = translate_text(source_text, target_language, supplied_text=translated_text)
    dub_id = uuid.uuid4().hex
    dubs_dir = project_dir.resolve() / 'dubs'
    dubs_dir.mkdir(parents=True, exist_ok=True)
    out_mp4 = dubs_dir / f'{dub_id}.mp4'

    ff = media_env.ffmpeg_bin()
    has_orig_audio = media_env.has_audio_stream(source_video)

    with tempfile.TemporaryDirectory(dir=dubs_dir) as tmpdir:
        tmp = Path(tmpdir)
        tts_wav = tmp / 'speech.wav'
        tts_meta = synthesize_speech(spoken_text, tts_wav, voice=voice, language=target_language)

        # Build FFmpeg mux command (duck original or replace, optionally burn translated ASS captions)
        cmd: list[str] = [
            ff, '-v', 'error', '-y',
            '-ss', str(start), '-t', str(dur), '-i', str(source_video.resolve()),
            '-i', str(tts_wav),
        ]

        fc_parts: list[str] = []
        v_map = '0:v'
        if burn_captions:
            tokens = spoken_text.split()
            step = dur / max(1, len(tokens))
            dub_words = [
                {'start': start + i * step, 'end': start + (i + 1) * step, 'text': tok}
                for i, tok in enumerate(tokens)
            ]
            ass_text = branding.branded_captions(
                {'start': start, 'end': end, 'words': dub_words},
                branding.Brand(style='karaoke'),
            )
            ass_file = tmp / 'dub.ass'
            ass_file.write_text(ass_text, encoding='utf-8')
            fc_parts.append('[0:v]ass=dub.ass[vout]')
            v_map = '[vout]'

        if has_orig_audio and float(duck_original_db) > -60.0:
            fc_parts.append(
                f'[0:a]volume={float(duck_original_db):.1f}dB[orig];'
                f'[1:a]aresample=48000,apad[dub];'
                f'[orig][dub]amix=inputs=2:duration=first:dropout_transition=2[aout]'
            )
            a_map = '[aout]'
        else:
            fc_parts.append('[1:a]aresample=48000,apad[aout]')
            a_map = '[aout]'

        cmd.extend(['-filter_complex', ';'.join(fc_parts), '-map', v_map, '-map', a_map])
        if burn_captions:
            cmd.extend(['-c:v', 'libx264', '-pix_fmt', 'yuv420p'])
        else:
            cmd.extend(['-c:v', 'copy'])
        cmd.extend(['-c:a', 'aac', '-b:a', '192k', '-t', str(dur), str(out_mp4)])

        res = subprocess.run(cmd, cwd=tmp, capture_output=True, text=True, timeout=180)
        if res.returncode != 0 or not out_mp4.is_file():
            raise RuntimeError(f'FFmpeg dub mux failed: {(res.stderr or "").strip()[:240]}')
        watermark.stamp(out_mp4)

    probe = media_env.probe_media(out_mp4)
    final_stats = audio_ops.measure_audio_stats(out_mp4)

    record = {
        'id': dub_id,
        'clip_index': clip_index,
        'target_language': target_language,
        'translated_text': spoken_text,
        'translation_engine': trans_engine,
        'tts_engine': tts_meta['engine'],
        'voice': tts_meta['voice'],
        'duck_original_db': float(duck_original_db),
        'burn_captions': bool(burn_captions),
        'duration': round(float(probe.get('duration') or dur), 3),
        'tts_audio_stats': tts_meta['audio_stats'],
        'output_audio_stats': final_stats,
        'download': f'/projects/{project_id}/dubs/{dub_id}/download',
        'created_at': datetime.now(timezone.utc).isoformat(),
    }

    existing = list_dubs(project_dir)
    existing.append(record)
    _dubs_index_path(project_dir).write_text(json.dumps(existing, indent=2))
    return record
