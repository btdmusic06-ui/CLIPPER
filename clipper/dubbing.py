"""Real local AI video dubbing: Ollama translation (or supplied text) + offline TTS + FFmpeg duck/mux."""
from __future__ import annotations

import json
import math
import re
import shutil
import subprocess
import tempfile
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from functools import lru_cache
import time

from clipper import audio_ops, branding, caption_translate, faceless_desk, media_env, watermark

FLITE_VOICES = ('slt', 'rms', 'awb', 'kal16', 'kal')


@lru_cache(maxsize=2)
def _engines(_minute: int) -> dict[str, Any]:
    # Only advertise real, installed voices. A bare Piper executable is not a voice model.
    choices: dict[str, dict[str, str]] = {}
    for item in faceless_desk.voices():
        if item['id'].startswith('windows:'):
            lang = item['locale'].split('-')[0].lower()
            if lang in caption_translate.LANGUAGES:
                choices.setdefault(lang, {'engine': 'windows-speech', 'voice': item['id']})
    for name in ('espeak-ng', 'espeak'):
        exe = shutil.which(name)
        if not exe:
            continue
        try:
            res = subprocess.run([exe, '--voices'], capture_output=True, timeout=6)
            rows = res.stdout.decode('utf-8', 'replace').splitlines() if not res.returncode else []
            for line in rows:
                fields = line.split()
                if len(fields) >= 3 and fields[0].isdigit():
                    code = fields[1].lower().replace('_', '-')
                    lang = code.split('-')[0]
                    if lang in caption_translate.LANGUAGES and _ESPEAK_VOICE.fullmatch(code):
                        choices.setdefault(lang, {'engine': name, 'voice': code})
        except (OSError, subprocess.SubprocessError):
            pass
    if 'en' not in choices:
        try:
            res = subprocess.run([media_env.ffmpeg_bin(), '-hide_banner', '-filters'], capture_output=True, timeout=8)
            if not res.returncode and b' flite ' in res.stdout:
                choices['en'] = {'engine': 'ffmpeg-flite', 'voice': 'slt'}
        except (OSError, subprocess.SubprocessError):
            pass
    first = next(iter(choices.values()), {})
    return {'available': bool(choices), 'engine': first.get('engine'),
            'voices': [v['voice'] for v in choices.values()], 'languages': choices}


def detect_tts_engine() -> dict[str, Any]:
    return _engines(int(time.monotonic() // 60))


def translate_text(source_text: str, target_language: str, *, supplied_text: str | None = None) -> tuple[str, str]:
    """A supplied script is already in its target language; never relabel the source as English."""
    language = caption_translate.language_name(target_language)
    if supplied_text and supplied_text.strip():
        return supplied_text.strip(), 'supplied'
    if not source_text.strip():
        raise ValueError('This clip has no transcript. Enter a script in the target language.')
    generate, engine = caption_translate._ollama_generate()
    lines = caption_translate._parse_lines(generate(caption_translate._prompt([source_text], language)), 1)
    if not lines or not lines[0].strip():
        raise RuntimeError('The local model did not return a translation. Enter a translated script instead.')
    if len(lines[0]) > 5000:
        raise ValueError('The translated script is too long. Enter a shorter translation.')
    return lines[0], engine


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
        raise RuntimeError('No local TTS engine available (enable a Windows system voice, eSpeak or an English FFmpeg Flite voice)')

    clean_text = re.sub(r'[\r\n\t]+', ' ', (text or '').strip())
    if not clean_text:
        raise ValueError('Text to synthesize cannot be empty')

    out_wav = Path(out_wav)
    lang = espeak_voice(language).split('-')[0]
    selected = (info.get('languages') or {}).get(lang)
    if 'languages' in info and not selected:
        raise ValueError('No matching offline voice is installed for this language. Choose an available language or install a matching system voice.')
    engine = (selected or info)['engine']
    if engine == 'windows-speech':
        voice = selected['voice']
        faceless_desk.windows_narration(clean_text, out_wav, voice)
    elif engine in ('espeak-ng', 'espeak'):
        out_wav.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory() as short_tmp:
            short_wav = Path(short_tmp) / 's.wav'
            # The text comes from the user. On the command line, text such as "-f/proc/self/environ"
            # would be read as an option and make espeak speak a server file. It goes in a file instead.
            text_file = Path(short_tmp) / 'text.txt'
            text_file.write_text(clean_text, encoding='utf-8')
            voice = selected['voice'] if selected else espeak_voice(language)
            cmd = [engine, '-v', voice, '-b', '1', '-w', str(short_wav), '-f', str(text_file)]
            res = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
            if res.returncode != 0 or not short_wav.is_file():
                raise RuntimeError(f'{engine} failed: {(res.stderr or "").strip()[:200]}')
            shutil.copy2(short_wav, out_wav)
    elif engine == 'ffmpeg-flite':
        if lang != 'en':
            raise ValueError('The installed Flite voice only speaks English.')
        ff = media_env.ffmpeg_bin()
        v = voice = voice if voice in FLITE_VOICES else 'slt'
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
    dur = end - start
    if not math.isfinite(start) or not math.isfinite(dur) or start < 0 or dur < 0.05:
        raise ValueError('This clip has no valid interval to dub.')
    requested = (target_language or '').strip().lower().replace('_', '-')
    if not _ESPEAK_VOICE.fullmatch(requested):
        raise ValueError('Choose an installed voice language.')
    target_language = requested.split('-')[0]
    caps = detect_tts_engine()
    if not caps.get('available'):
        raise RuntimeError('No local TTS voice is installed.')
    if 'languages' in caps and target_language.strip().lower() not in caps['languages']:
        raise ValueError('No matching offline voice is installed for this language. Choose an available language or install a matching system voice.')
    source_text = ' '.join(w.get('text', '').strip() for w in (clip.get('words') or [])).strip()

    spoken_text, trans_engine = translate_text(source_text, target_language, supplied_text=translated_text)
    dub_id = uuid.uuid4().hex
    dubs_dir = project_dir / 'dubs'
    dubs_dir.mkdir(parents=True, exist_ok=True)
    out_mp4 = dubs_dir / f'{dub_id}.mp4'

    ff = media_env.ffmpeg_bin()
    media = media_env.probe_media(source_video, local_only=True)
    width, height = int(media.get('width') or 0), int(media.get('height') or 0)
    if not width or not height:
        raise ValueError('The source has no readable video track.')
    has_orig_audio = media.get('has_audio')
    if end > float(media.get('duration') or 0) + 0.1:
        raise ValueError('The clip extends beyond the source. Select a shorter interval.')

    with tempfile.TemporaryDirectory(dir=dubs_dir) as tmpdir:
        tmp = Path(tmpdir)
        tts_wav = tmp / 'speech.wav'
        tts_meta = synthesize_speech(spoken_text, tts_wav, voice=voice, language=target_language)

        # Never silently cut the last words off. Small adjustments preserve pitch.
        speech_seconds = float(media_env.probe_media(tts_wav, local_only=True).get('duration') or 0)
        if not math.isfinite(speech_seconds) or speech_seconds <= 0:
            raise RuntimeError('Could not measure the generated speech.')
        tempo = max(1.0, speech_seconds / dur)
        if tempo > 1.35:
            raise ValueError('The spoken script is too long for this clip. Shorten it or choose a longer clip; no words were cut.')
        speech = f'[1:a]aresample=48000,atempo={tempo:.6f},apad'
        spoken_span = min(dur, speech_seconds / tempo)
        # Build FFmpeg mux command (duck original or replace, optionally burn translated ASS captions)
        cmd: list[str] = [
            ff, '-v', 'error', '-y',
            '-ss', str(start), '-t', str(dur), '-i', str(source_video),
            '-i', str(tts_wav),
        ]

        fc_parts: list[str] = []
        v_map = '0:v:0'
        video_filters: list[str] = []
        if burn_captions:
            tokens = spoken_text.split()
            step = spoken_span / max(1, len(tokens))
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
            # Fixed relative filename; tmp is the process cwd, never interpolated into a filter.
            video_filters.append('ass=dub.ass')
        if watermark.enabled():
            video_filters.append(watermark.chain(width, height))
        if video_filters:
            fc_parts.append('[0:v:0]' + ','.join(video_filters) + '[vout]')
            v_map = '[vout]'

        if has_orig_audio and float(duck_original_db) > -60.0:
            fc_parts.append(
                f'[0:a]volume={float(duck_original_db):.1f}dB[orig];'
                f'{speech}[dub];'
                f'[orig][dub]amix=inputs=2:duration=longest:normalize=0,alimiter=limit=0.93:level=0:latency=1[aout]'
            )
            a_map = '[aout]'
        else:
            fc_parts.append(speech + '[aout]')
            a_map = '[aout]'

        cmd.extend(['-filter_complex', ';'.join(fc_parts), '-map', v_map, '-map', a_map])
        # Re-encode the selected interval, even without captions: stream-copy can snap to a prior keyframe.
        cmd.extend(['-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac',
                    '-b:a', '192k', '-movflags', '+faststart', '-t', str(dur), str(tmp / 'result.mp4')])
        res = subprocess.run(cmd, cwd=tmp, capture_output=True, timeout=180)
        if res.returncode or not (tmp / 'result.mp4').is_file():
            raise RuntimeError('Could not render the dubbed MP4. Check the local media engine and available space.')
        result = tmp / 'result.mp4'
        probe = media_env.probe_media(result, local_only=True)
        final_stats = audio_ops.measure_audio_stats(result)
        if not probe.get('valid') or not probe.get('has_audio') or final_stats.get('mean_volume_db') is None:
            raise RuntimeError('The dubbed export did not contain valid video and audio.')
        result.replace(out_mp4)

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
        'speech_tempo': round(tempo, 3),
        'caption_timing': 'estimated' if burn_captions else 'none',
        'tts_audio_stats': tts_meta['audio_stats'],
        'output_audio_stats': final_stats,
        'download': f'/projects/{project_id}/dubs/{dub_id}/download',
        'created_at': datetime.now(timezone.utc).isoformat(),
    }

    existing = list_dubs(project_dir)
    existing.append(record)
    _dubs_index_path(project_dir).write_text(json.dumps(existing, indent=2))
    return record
