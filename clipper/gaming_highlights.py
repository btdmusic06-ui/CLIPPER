"""Local gameplay-highlight suggestions based on measured media activity.

No recognition model, game-event classification, transcript generation, network
call, or automatic publishing. A facecam rectangle is a user-selected region,
not an inferred identity. Only sustained gameplay motion opens a candidate;
webcam motion and source audio can support (not independently trigger) it.
"""
from __future__ import annotations

import asyncio
import json
import math
import os
import subprocess
import tempfile
import threading
import shutil
import time
from pathlib import Path
from typing import Callable

import numpy as np
from pydantic import BaseModel, ConfigDict, Field

from clipper import media_env, offline_worker_runtime, watermark

MAX_SECONDS = 3600
MAX_DIMENSION = 4096
MAX_SCAN_SECONDS = 600
CHUNK_SECONDS = 60
SAMPLE_FPS = 2
WIDTH, HEIGHT = 160, 90
SAMPLE_RATE = 16000
MAX_CLIPS = 5
SCORING_MODE = 'gaming_activity'
UPLOAD_LANE = threading.BoundedSemaphore(1)
MAX_UPLOAD = 2 * 1024**3
MAX_FIELD = 1024 * 1024
EVENT_LABELS = frozenset({'Shout', 'Whoop', 'Yell', 'Screaming', 'Laughter', 'Giggle',
                         'Snicker', 'Belly laugh', 'Chuckle, chortle', 'Clapping',
                         'Cheering', 'Applause', 'Explosion'})
CORNERS = {'top-left': (0., 0.), 'top-right': (.7, 0.),
           'bottom-left': (0., .7), 'bottom-right': (.7, .7)}


class GamingOptions(BaseModel):
    model_config = ConfigDict(extra='forbid')
    facecam: str = Field(default='none', pattern=r'^(none|top-left|top-right|bottom-left|bottom-right)$')
    seconds: int = Field(default=30, strict=True, ge=15, le=60)
    audio_events: bool = Field(default=False, strict=True)


class GamingError(ValueError):
    """Fixed, safe user-facing message; never include command stderr or paths."""


class GamingCancelled(Exception):
    pass


class UploadTooLarge(GamingError):
    pass


async def read_form(request, root: Path, ordinary_limit: int):
    # Keep large uploads on the configured engine volume (not default OS temp).
    from starlette.formparsers import MultiPartParser, MultiPartException
    content_type = request.headers.get('content-type', '')
    if not content_type.lower().startswith('multipart/form-data;') or len(content_type) > 1024:
        raise GamingError('Choose a local video file.')
    maximum = min(MAX_UPLOAD, ordinary_limit) + MAX_FIELD + 64 * 1024
    length = request.headers.get('content-length')
    if length is not None:
        if not length.isascii() or not length.isdecimal() or len(length) > 12:
            raise GamingError('Invalid recording upload length.')
        if int(length) > maximum:
            raise UploadTooLarge()
        if shutil.disk_usage(root).free < int(length) * 4 + 512 * 1024**2:
            raise GamingError('Not enough local processing disk space for this recording.')
    class LocalParser(MultiPartParser):
        def on_part_begin(self):
            super().on_part_begin()
            self.header_bytes = 0

        def _header_size(self, start, end):
            self.header_bytes += end - start
            if self.header_bytes > 16 * 1024:
                raise MultiPartException('Header too large.')

        def on_header_field(self, data, start, end):
            self._header_size(start, end)
            return super().on_header_field(data, start, end)

        def on_header_value(self, data, start, end):
            self._header_size(start, end)
            return super().on_header_value(data, start, end)

        def on_headers_finished(self):
            super().on_headers_finished()
            if self._current_part.file is not None:
                # The default spool is still empty and has never rolled to disk.
                old = self._current_part.file.file
                new = tempfile.SpooledTemporaryFile(max_size=1024**2, dir=root)
                self._current_part.file.file = new
                self._files_to_close_on_error[-1] = new
                old.close()

    async def stream():
        seen = 0
        next_check = 0
        async for part in request.stream():
            seen += len(part)
            if seen > maximum:
                raise MultiPartException('Recording upload limit exceeded.')
            if seen >= next_check:
                if shutil.disk_usage(root).free < seen * 3 + 512 * 1024**2:
                    raise MultiPartException('Local processing disk space exceeded.')
                next_check = seen + 16 * 1024**2
            yield part
        if length is not None and seen != int(length):
            raise MultiPartException('Incomplete upload.')

    parser = LocalParser(request.headers, stream(), max_files=1, max_fields=3, max_part_size=MAX_FIELD)
    form = None
    try:
        form = await asyncio.wait_for(parser.parse(), timeout=600)
        return form
    except MultiPartException as exc:
        if exc.message == 'Recording upload limit exceeded.':
            raise UploadTooLarge() from None
        if exc.message == 'Local processing disk space exceeded.':
            raise GamingError('Not enough local processing disk space for this recording.') from None
        raise GamingError('Invalid recording upload.') from None
    except asyncio.TimeoutError:
        raise GamingError('Recording upload timed out. Try again.') from None
    except Exception:
        raise GamingError('Invalid recording upload.') from None
    finally:
        if form is None:
            for file in parser._files_to_close_on_error:
                file.close()


def audio_events_configured() -> bool:
    # Capability metadata never validates/loads a graph or exposes local paths.
    # The explicit per-job checkbox initiates the actual pinned readiness check.
    import importlib.util
    try:
        return bool(os.environ.get('CLIPEX_LOCAL_AUDIO_EVENTS') == '1'
                    and os.environ.get('CLIPEX_LOCAL_YAMNET_DIR')
                    and importlib.util.find_spec('clipper.analysis.audio_events'))
    except (ImportError, ValueError):
        return False


def audio_events_ready() -> bool:
    # Optional separately audited local model. Never import or load if the
    # operator has not configured the exact validated local weights.
    if os.environ.get('CLIPEX_LOCAL_AUDIO_EVENTS') != '1':
        return False
    try:
        from clipper.analysis.audio_events import probe_audio_events
        return bool(probe_audio_events().get('available'))
    except Exception:
        return False


def _validated_events(items, offset: float, span: float) -> list[dict]:
    out = []
    if not isinstance(items, list):
        return out
    for item in items[:32]:
        try:
            label = item['label']
            a, b, score = float(item['start']), float(item['end']), float(item['score'])
            if (label in EVENT_LABELS and item['source'] == 'yamnet-local'
                    and all(map(math.isfinite, (a, b, score))) and offset <= a < b <= offset + span + 1e-6
                    and b - a <= 5 and .65 <= score <= 1):
                out.append({'label': label, 'start': round(a, 3), 'end': round(b, 3),
                            'score': round(score, 4), 'source': 'yamnet-local'})
        except (KeyError, TypeError, ValueError):
            continue
    return out


def _demuxer(source: Path) -> str:
    """Only direct local files of known container types; refuse playlists/URLs."""
    if (not source.is_file() or source.is_symlink()
            or source.resolve().parent != source.parent.resolve()
            or offline_worker_runtime.local_path(str(source.resolve())) is None):
        raise GamingError('Use a saved local video file for gaming highlights.')
    with source.open('rb') as f:
        head = f.read(16)
    if len(head) >= 8 and head[4:8] == b'ftyp':
        return 'mov'
    if head.startswith(b'\x1a\x45\xdf\xa3'):
        return 'matroska'
    if head.startswith(b'RIFF') and head[8:12] == b'AVI ':
        return 'avi'
    raise GamingError('Gaming highlights supports local MP4, MOV, MKV, WebM or AVI files.')


def _input_options(demuxer: str) -> list[str]:
    return ['-protocol_whitelist', 'file,pipe', '-f', demuxer,
            *(['-enable_drefs', '0', '-use_absolute_path', '0'] if demuxer == 'mov' else [])]


def _run(args: list[str], source: Path, timeout: float, maximum: int) -> bytes:
    try:
        # Arguments are fixed/validated numerics and our saved file only. A
        # bounded decode command cannot follow network protocols or inherit keys.
        proc = subprocess.run(
            args, capture_output=True, check=True, timeout=max(.1, timeout),
            cwd=source.parent, env=offline_worker_runtime.worker_env(scratch=source.parent),
            **({'creationflags': subprocess.BELOW_NORMAL_PRIORITY_CLASS} if os.name == 'nt' else {}),
        )
        if len(proc.stdout) > maximum:
            raise GamingError('Gaming analysis exceeded the local processing limit.')
        return proc.stdout
    except (OSError, subprocess.SubprocessError) as exc:
        raise GamingError('Could not decode this recording locally. Try a playable MP4 or a shorter recording.') from None


def probe(source: Path) -> dict:
    demuxer = _demuxer(source)
    executable = media_env.find_binary('ffprobe')
    if not executable:
        raise GamingError('The local FFmpeg and ffprobe tools are required for gaming highlights.')
    try:
        metadata = json.loads(_run(
            [executable, '-v', 'error', *_input_options(demuxer), '-of', 'json',
             '-show_entries', 'format=duration:stream=codec_type,codec_name,width,height,duration',
             str(source.resolve())], source, 20, 128 * 1024))
        streams = metadata['streams']
        v = next(s for s in streams if s['codec_type'] == 'video')
        a = next((s for s in streams if s['codec_type'] == 'audio'), None)
        duration = float(metadata['format']['duration'])
        w, h = int(v['width']), int(v['height'])
        if not (math.isfinite(duration) and duration >= 0.5
                and 2 <= w <= MAX_DIMENSION and 2 <= h <= MAX_DIMENSION):
            raise ValueError()
    except (KeyError, StopIteration, TypeError, ValueError, UnicodeError):
        raise GamingError('Could not verify a playable local video. Use a valid video file.') from None
    if duration > MAX_SECONDS:
        raise GamingError('Gaming highlights supports recordings up to 60 minutes. Split longer recordings first.')
    return {'valid': True, 'width': w, 'height': h, 'duration': duration,
            'has_audio': a is not None, 'video_codec': v.get('codec_name'),
            'audio_codec': a.get('codec_name') if a else None}


def _region_mask(facecam: str) -> np.ndarray:
    mask = np.zeros((HEIGHT, WIDTH), dtype=bool)
    if facecam in CORNERS:
        x, y = CORNERS[facecam]
        px, py = round(x * WIDTH), round(y * HEIGHT)
        mask[py:py + round(.3 * HEIGHT), px:px + round(.3 * WIDTH)] = True
    return mask


def _decode_video(source: Path, demuxer: str, offset: float, span: float, timeout: float) -> np.ndarray:
    count = math.ceil(span * SAMPLE_FPS) + 1
    data = _run(
        [media_env.ffmpeg_bin(), '-v', 'error', '-nostdin', '-threads', '2',
         *_input_options(demuxer), '-ss', f'{offset:.6f}', '-i', str(source.resolve()),
         '-t', f'{span:.6f}', '-map', '0:v:0', '-an', '-sn', '-dn', '-filter_threads', '1',
         '-vf', f'fps={SAMPLE_FPS},scale={WIDTH}:{HEIGHT}:flags=area,format=gray',
         '-threads', '1', '-frames:v', str(count),
         '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:1'],
        source, timeout, count * WIDTH * HEIGHT)
    if len(data) % (WIDTH * HEIGHT):
        raise GamingError('The video frame scan was incomplete.')
    frames = np.frombuffer(data, np.uint8).reshape((-1, HEIGHT, WIDTH))
    if len(frames) < max(1, math.floor(span * SAMPLE_FPS) - 2):
        raise GamingError('The video frame scan was incomplete.')
    return frames


def _decode_audio(source: Path, demuxer: str, offset: float, span: float, timeout: float) -> np.ndarray:
    data = _run(
        [media_env.ffmpeg_bin(), '-v', 'error', '-nostdin', '-threads', '1',
         *_input_options(demuxer), '-ss', f'{offset:.6f}', '-i', str(source.resolve()),
         '-t', f'{span:.6f}', '-map', '0:a:0', '-vn', '-sn', '-dn',
         '-ac', '1', '-ar', str(SAMPLE_RATE), '-f', 's16le', 'pipe:1'],
        source, timeout, (math.ceil(span * SAMPLE_RATE) + SAMPLE_RATE) * 2)
    if len(data) % 2:
        raise GamingError('The source audio scan was incomplete.')
    pcm = np.frombuffer(data, dtype='<i2').astype(np.float32) / 32768.0
    return pcm


def scan(source: Path, info: dict, options: GamingOptions, *,
         progress: Callable[[float], None] = lambda _: None,
         canceled: Callable[[], bool] = lambda: False, metadata: dict | None = None) -> list[dict]:
    """Scan 2fps downscaled luma and mono audio in fixed chunks, never read whole media."""
    demuxer = _demuxer(source)
    duration = info['duration']
    if not math.isfinite(duration) or not .5 <= duration <= MAX_SECONDS:
        raise GamingError('Invalid source duration for local gaming analysis.')
    metadata = metadata if metadata is not None else {}
    use_events = options.audio_events and bool(info.get('has_audio')) and audio_events_ready()
    metadata['audio_events'] = ('requested' if use_events else 'unavailable' if options.audio_events else 'off')
    mask = _region_mask(options.facecam)
    has_facecam = bool(mask.any())
    started = time.monotonic()
    size = int(math.ceil(duration))
    rows = [dict(time=i, game_motion=0., facecam_motion=0., rms=0., peak=0.) for i in range(size)]
    previous = None
    for offset in range(0, size, CHUNK_SECONDS):
        if canceled():
            raise GamingCancelled()
        span = min(CHUNK_SECONDS, duration - offset)
        remaining = MAX_SCAN_SECONDS - (time.monotonic() - started)
        if remaining <= 1:
            raise GamingError('Gaming analysis reached its time limit. Try a shorter recording.')
        frames = _decode_video(source, demuxer, offset, span, min(55, remaining))
        # Preserve frame-to-frame continuity at chunk boundaries. Per-second mean
        # of luma difference discounts brief one-frame changes; 2+ active seconds
        # are required later. No face detector or implicit model.
        values = [[] for _ in range(math.ceil(span))]
        faces = [[] for _ in values]
        for j, frame in enumerate(frames):
            i = min(len(values) - 1, j // SAMPLE_FPS)
            if previous is not None:
                diff = np.abs(frame.astype(np.int16) - previous.astype(np.int16)) / 255.
                game = diff[~mask]
                # Area-weighted motion: tiny changing HUD/alert pixels contribute
                # less than larger moving regions.
                values[i].append(float(game.mean()))
                if has_facecam:
                    faces[i].append(float(diff[mask].mean()))
            previous = frame
        for i, xs in enumerate(values):
            rows[offset + i]['game_motion'] = round(float(np.mean(xs)) if xs else 0., 6)
            rows[offset + i]['facecam_motion'] = round(float(np.mean(faces[i])) if faces[i] else 0., 6)
        if info.get('has_audio'):
            remaining = MAX_SCAN_SECONDS - (time.monotonic() - started)
            if remaining <= 1:
                raise GamingError('Gaming analysis reached its time limit. Try a shorter recording.')
            pcm = _decode_audio(source, demuxer, offset, span, min(55, remaining))
            if use_events:
                try:
                    from clipper.analysis.audio_events import analyze_pcm
                    # Strictly bounded 60s mono normalized float32; only opted-in
                    # local model, never a cloud transcription service.
                    for e in _validated_events(analyze_pcm(pcm[:int(span*SAMPLE_RATE)], SAMPLE_RATE, float(offset)), offset, span):
                        i = min(size - 1, int(e['start']))
                        rows[i].setdefault('audio_events', []).append(e)
                    metadata['audio_events'] = 'completed'
                except Exception:
                    # Optional classification never fails or substitutes the
                    # deterministic baseline. Drop partial labels if interrupted.
                    use_events = False
                    metadata['audio_events'] = 'unavailable'
                    for row in rows:
                        row.pop('audio_events', None)
            for i in range(math.ceil(span)):
                samples = pcm[i*SAMPLE_RATE:(i+1)*SAMPLE_RATE]
                if samples.size:
                    rows[offset + i]['rms'] = round(float(np.sqrt(np.mean(samples * samples))), 6)
                    rows[offset + i]['peak'] = round(float(np.max(np.abs(samples))), 6)
        progress(min(1., (offset + span) / duration))
    return rows


def _normalize(values: np.ndarray, floor: float) -> np.ndarray:
    # A relative measure with an absolute noise floor. A static source or barely
    # changing compression artifacts cannot become a high score by normalization.
    lower = float(np.quantile(values, .35))
    upper = float(np.quantile(values, .92))
    return np.clip((values - lower) / max(floor, upper - lower), 0., 1.)


def _pause_points(words: list[dict], duration: float) -> list[float]:
    valid = []
    for w in words or []:
        try:
            a, b = float(w['start']), float(w['end'])
        except (KeyError, ValueError, TypeError):
            continue
        if math.isfinite(a) and math.isfinite(b) and 0 <= a < b <= duration and isinstance(w.get('text'), str) and w['text'].strip():
            valid.append((a, b))
    result = []
    end = None
    for a, b in sorted(valid):
        if end is not None and a - end >= .6:
            result.append((a + end) / 2.)
        end = max(end or b, b)
    return result


def _window(anchor: float, duration: float, length: int, pauses: list[float]) -> tuple[float, float]:
    length = min(float(length), duration)
    start = max(0., min(duration - length, anchor - length * .35))
    end = start + length
    # Genuine pauses only, never inferred speech from energy or silence in game audio.
    def near(point):
        candidates = [p for p in pauses if abs(point - p) <= 1.8]
        return min(candidates, key=lambda p: abs(point - p)) if candidates else point
    new_start, new_end = near(start), near(end)
    if 15 <= new_end - new_start <= 60 and new_start <= anchor < new_end:
        start, end = new_start, new_end
    return round(start, 3), round(end, 3)


def select(rows: list[dict], *, duration: float, options: GamingOptions,
           words: list[dict] | None = None) -> list[dict]:
    if duration < 15 or len(rows) < 15:
        return []
    game = np.array([r['game_motion'] for r in rows], dtype=float)
    face = np.array([r['facecam_motion'] for r in rows], dtype=float)
    rms = np.array([r['rms'] for r in rows], dtype=float)
    peak = np.array([r['peak'] for r in rows], dtype=float)
    norm_game, norm_face = _normalize(game, .025), _normalize(face, .025)
    norm_rms, norm_peak = _normalize(rms, .035), _normalize(peak, .075)
    # A high-motion entire recording still has meaningful activity; blend
    # absolute strength with per-source relative salience. Audio alone cannot pick.
    game_strength = .65 * norm_game + .35 * np.minimum(1., game / .1)
    face_strength = .65 * norm_face + .35 * np.minimum(1., face / .09)
    audio_strength = .75 * norm_rms + .25 * norm_peak
    active = game >= .023
    pauses = _pause_points(words or [], duration)
    proposals = []
    for i in range(len(rows)):
        lo, hi = max(0, i - 2), min(len(rows), i + 3)
        # Reject isolated flashes, static audio alerts, and facecam-only movements.
        if not active[i] or sum(bool(active[j] and active[j+1]) for j in range(lo, hi-1)) < 1:
            continue
        activity = float(.76 * game_strength[i] + .12 * np.mean(game_strength[lo:hi])
                         + .08 * audio_strength[i] + .04 * face_strength[i])
        if activity < .16:
            continue
        start, end = _window(i + .5, duration, options.seconds, pauses)
        if not 15 <= end - start <= 60:
            continue
        reasons = ['Gameplay motion peak' if norm_game[i] >= .45 else 'Sustained gameplay motion']
        if options.facecam != 'none' and face[i] >= .018 and face_strength[i] >= .2:
            reasons.append('Facecam region motion')
        if rms[i] >= .02 and audio_strength[i] >= .25:
            reasons.append('Audio energy')
        proposals.append((activity, i, start, end, reasons))
    proposals.sort(key=lambda t: (-t[0], t[1]))
    out = []
    for value, i, start, end, reasons in proposals:
        if any(min(end, c['end']) > max(start, c['start']) for c in out):
            continue
        # Existing word timings, bounded to chosen range, never invent dialogue.
        selected = []
        for w in words or []:
            try:
                a, b, text = float(w['start']), float(w['end']), w['text']
                if math.isfinite(a) and math.isfinite(b) and isinstance(text, str) and 0 <= a < b <= duration and min(b, end) > max(a, start):
                    selected.append({**w, 'start': max(start, a), 'end': min(end, b)})
            except (KeyError, TypeError, ValueError):
                continue
        support = [event for row in rows[max(0, int(start)):min(len(rows), math.ceil(end))]
                   for event in row.get('audio_events', [])
                   if event['end'] > start and event['start'] < end]
        # Never use a classifier label as a trigger or as a gameplay event.
        support = sorted(support, key=lambda e: -e['score'])
        unique = []
        for event in support:
            if all(e['label'] != event['label'] for e in unique):
                unique.append(event)
            if len(unique) >= 3:
                break
        out.append({'start': start, 'end': end, 'activity_score': round(value * 100, 1),
                    'activity': {'peak_time': i + .5, 'gameplay_motion': float(game[i]),
                                 'facecam_motion': float(face[i]), 'audio_rms': float(rms[i]),
                                 'audio_peak': float(peak[i]), 'audio_events': unique},
                    'reasons': reasons, 'words': selected,
                    'scoring_mode': SCORING_MODE, 'score_is_estimate': False,
                    'title': f'Gaming highlight {len(out) + 1}'})
        if len(out) >= MAX_CLIPS:
            break
    return out


def render_preview(source: Path, output: Path, info: dict, clip: dict) -> dict:
    """Faithful review cut in original aspect, original audio only; CPU bounded."""
    start, end = float(clip['start']), float(clip['end'])
    duration = end - start
    if not (math.isfinite(start) and math.isfinite(end) and 0 <= start < end <= info['duration'] and 0.5 <= duration <= 60):
        raise GamingError('Invalid local review range.')
    demuxer = _demuxer(source)
    scale = "scale=w='min(iw,1920)':h='min(ih,1920)':force_original_aspect_ratio=decrease:force_divisible_by=2:flags=bicubic,setsar=1"
    if watermark.enabled():
        factor = min(1., 1920 / max(info['width'], info['height']))
        scale += ',' + watermark.chain(max(2, round(info['width'] * factor) // 2 * 2),
                                       max(2, round(info['height'] * factor) // 2 * 2))
    tmp = output.with_suffix('.partial.mp4')
    try:
        _run([media_env.ffmpeg_bin(), '-v', 'error', '-nostdin', '-y', '-threads', '2',
              *_input_options(demuxer), '-ss', f'{start:.6f}', '-i', str(source.resolve()),
              '-t', f'{duration:.6f}', '-map', '0:v:0', '-map', '0:a:0?', '-sn', '-dn',
              '-map_metadata', '-1', '-filter_threads', '1', '-vf', scale,
              '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-threads', '2',
              '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k',
              '-movflags', '+faststart', str(tmp.resolve())], source, 180, 0)
        rendered = probe(tmp)
        if (rendered['video_codec'] != 'h264' or abs(rendered['duration'] - duration) > .4
                or rendered['has_audio'] != info['has_audio']):
            raise GamingError('The local review preview could not be verified.')
        tmp.replace(output)
        ratio = rendered['width'] / rendered['height']
        choices = {'9:16': 9/16, '1:1': 1., '16:9': 16/9, '4:5': 4/5}
        clip['recommended_ratio'] = min(choices, key=lambda k: abs(math.log(ratio / choices[k])))
        clip['encoder'] = 'libx264'
        return rendered
    finally:
        tmp.unlink(missing_ok=True)
