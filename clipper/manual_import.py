"""A faithful, unscored editable preview for valid video without spoken words."""
from __future__ import annotations

import json
import math
import os
import subprocess
import uuid
from pathlib import Path

from clipper import media_env, watermark

MAX_EDITABLE_SECONDS = 120.0  # Existing timeline editor maximum.
MAX_PREVIEW_LONG_EDGE = 1920
OLD_NO_SPEECH_ERROR = 'Processing failed: No speech detected in video'
OLD_NO_AUDIO_ERROR = 'Processing failed: Unable to decode audio track for transcription'
SCORING_MODE = 'manual_import'


def valid_source(source: Path) -> dict:
    """Validate actual readable video; do not mistake invalid media for silence."""
    if not source.is_file() or source.is_symlink() or source.resolve().parent != source.parent.resolve():
        raise ValueError('Saved source video is unavailable. Upload the original file.')
    probe = media_env.probe_media(source)
    width, height, duration = probe.get('width'), probe.get('height'), probe.get('duration')
    if (not probe.get('valid') or not isinstance(width, int) or not isinstance(height, int)
            or width < 2 or height < 2 or not isinstance(duration, (int, float))
            or not math.isfinite(duration) or duration <= 0):
        raise ValueError('Unable to read a valid video stream. Upload a playable video file.')
    if duration < 0.5:
        raise ValueError('Video must be at least half a second long for editing.')
    return probe


def recovery_eligible(project: Path, error: str | None) -> bool:
    """Legacy no-speech failures may use their already uploaded file, never a remote URL."""
    if error not in (OLD_NO_SPEECH_ERROR, OLD_NO_AUDIO_ERROR):
        return False
    request = project / 'request.json'
    if not request.is_file() or request.is_symlink() or request.resolve().parent != project.resolve():
        return False
    try:
        if not isinstance(json.loads(request.read_text(encoding='utf-8')), dict):
            return False
        # The no-audio legacy error is ambiguous; only match an actually missing
        # audio stream, not a corrupt/audio-decode failure that could lose sound.
        probe = valid_source(project / 'source.mp4')
    except (ValueError, OSError, UnicodeError):
        return False
    return error == OLD_NO_SPEECH_ERROR or not probe.get('has_audio')


def _target_dimensions(probe: dict) -> tuple[int, int]:
    w, h = int(probe['width']), int(probe['height'])
    factor = min(1.0, MAX_PREVIEW_LONG_EDGE / max(w, h))
    return max(2, round(w * factor) // 2 * 2), max(2, round(h * factor) // 2 * 2)


def render_preview(source: Path, output: Path, probe: dict, duration: float) -> dict:
    """Render a bounded native-aspect H.264 preview with original audio and no subtitles.

    An image/rotation-aware FFmpeg scale preserves the complete frame. Never crop
    to portrait or run speech/face/score engines. Original source stays unchanged;
    the preview respects the configured app watermark policy.
    """
    if not math.isfinite(duration) or not 0.5 <= duration <= MAX_EDITABLE_SECONDS:
        raise ValueError('Editable source preview is outside the supported duration.')
    w, h = _target_dimensions(probe)
    # Use dimensions observed after FFmpeg's rotation handling. Fit rather than
    # crop, and leave the source orientation and image content intact.
    vf = ("scale=w='min(iw,1920)':h='min(ih,1920)':"
          'force_original_aspect_ratio=decrease:force_divisible_by=2:flags=bicubic,setsar=1')
    if watermark.enabled():
        vf += ',' + watermark.chain(w, h)
    tmp = output.with_name(f'.manual-preview-{uuid.uuid4().hex}.mp4')
    process_options = {'creationflags': subprocess.BELOW_NORMAL_PRIORITY_CLASS} if os.name == 'nt' else {}
    audio_args = (['-c:a', 'copy'] if probe.get('audio_codec') == 'aac'
                  else ['-c:a', 'aac', '-b:a', '192k'])
    try:
        subprocess.run(
            [media_env.ffmpeg_bin(), '-hide_banner', '-nostdin', '-v', 'error', '-y',
             '-threads', '1', '-i', str(source.resolve()), '-t', f'{duration:.6f}',
             '-map', '0:v:0', '-map', '0:a:0?', '-sn', '-dn', '-map_metadata', '-1',
             '-filter_threads', '2', '-filter_complex_threads', '2',
             '-vf', vf, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22',
             '-threads', '2', '-pix_fmt', 'yuv420p',
             *audio_args, '-movflags', '+faststart', str(tmp.resolve())],
            cwd=output.parent, check=True, timeout=240, capture_output=True, **process_options,
        )
        result = media_env.probe_media(tmp)
        if (not result.get('valid') or result.get('video_codec') != 'h264'
                or abs(float(result.get('duration') or 0) - duration) > 0.3):
            raise RuntimeError('Editable preview could not be verified against the source.')
        if bool(result.get('has_audio')) != bool(probe.get('has_audio')):
            raise RuntimeError('Editable preview did not preserve the source audio track.')
        tmp.replace(output)
        return result
    finally:
        tmp.unlink(missing_ok=True)


def prepare(project: Path, probe: dict, reason: str, caption_mode: str) -> tuple[dict, dict]:
    """One explicit, unscored source segment, never an invented AI highlight."""
    source = project / 'source.mp4'
    duration = float(probe['duration'])
    editable = min(duration, MAX_EDITABLE_SECONDS)
    limited = duration > editable + 0.001
    rendered = render_preview(source, project / 'clip-1.mp4', probe, editable)
    # Keep source-relative timings within the actual source and verified preview.
    end = round(min(editable, float(rendered['duration'])), 3)
    if end < 0.5:
        raise RuntimeError('Editable preview is too short.')
    title = 'Original video — manual edit' if not limited else 'First 120 seconds — manual edit'
    message = ('Speech analysis was skipped in AI settings.' if reason == 'manual_preference' else
               'No audio track detected.' if reason == 'no_audio' else
               'No speech detected in the source audio.')
    ratio = rendered['width'] / rendered['height']
    choices = {'9:16': 9/16, '1:1': 1.0, '16:9': 16/9, '4:5': 4/5}
    recommended = min(choices, key=lambda key: abs(math.log(ratio / choices[key])))
    clip = {
        'start': 0.0, 'end': end, 'words': [], 'title': title,
        'recommended_ratio': recommended,
        'description': '', 'scoring_mode': SCORING_MODE, 'score_is_estimate': False,
        'reasons': [message, 'Ready for manual editing; no engagement score or automatic captions.'],
        'caption_mode': caption_mode,
        'encoder': 'libx264',
    }
    info = {
        'reason': reason, 'source_duration_s': round(duration, 3),
        'editable_duration_s': end, 'limited': limited,
        'message': message + (
            ' The first 120 seconds are ready for manual editing. The full original is preserved.'
            if limited else ' The original video is ready for manual editing.'
        ),
        'preview_width': rendered['width'], 'preview_height': rendered['height'],
    }
    return clip, info
