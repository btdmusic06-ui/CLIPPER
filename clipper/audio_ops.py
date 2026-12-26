"""Engine 5 â€” Dead-air/filler removal with cumulative timestamp remapping, denoise, and loudnorm."""
from __future__ import annotations

import re
import subprocess
from pathlib import Path
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, model_validator

from clipper import media_env, watermark

FILLER_TOKENS = {'um', 'uh', 'erm', 'hmm', 'uhh', 'umm', 'ah', 'er'}


class SourceAudioRegion(BaseModel):
    """Audible absolute source interval; splitting never moves the picture."""

    model_config = ConfigDict(extra='forbid')
    start: float = Field(ge=0.0, allow_inf_nan=False, strict=True)
    end: float = Field(gt=0.0, allow_inf_nan=False, strict=True)

    @model_validator(mode='after')
    def validate_length(self):
        if self.end - self.start < 0.1 - 1e-6:
            raise ValueError('Original audio regions must be at least 0.1 seconds long')
        return self


class AudioOptions(BaseModel):
    remove_silence: bool = False
    min_silence_s: float = Field(default=0.7, ge=0.25, le=5.0)
    silence_pad_s: float = Field(default=0.14, ge=0.0, le=0.5)
    remove_fillers: bool = False
    denoise: bool = False
    loudnorm: bool = False
    mute: bool = False
    music: bool = False
    music_volume: float = Field(default=0.22, ge=0.0, le=1.0)
    music_duck: bool = True
    # Absolute timestamps in the chosen source clip; this window never moves picture or captions.
    # None preserves the legacy single window; [] explicitly silences all source audio.
    source_regions: list[SourceAudioRegion] | None = Field(default=None, max_length=20)
    source_start: float | None = Field(default=None, ge=0.0, allow_inf_nan=False)
    source_end: float | None = Field(default=None, gt=0.0, allow_inf_nan=False)
    source_gain_db: float = Field(default=0.0, ge=-24.0, le=12.0, allow_inf_nan=False)
    source_fade_in_s: float = Field(default=0.0, ge=0.0, le=30.0, allow_inf_nan=False)
    source_fade_out_s: float = Field(default=0.0, ge=0.0, le=30.0, allow_inf_nan=False)

    @model_validator(mode='after')
    def validate_source_window(self):
        if (self.source_start is None) != (self.source_end is None):
            raise ValueError('Specify both original audio window boundaries')
        if self.source_start is not None and self.source_end is not None and self.source_end <= self.source_start:
            raise ValueError('Original audio window must have positive duration')
        if self.source_regions is not None:
            if self.source_start is not None:
                raise ValueError('Use original audio regions or a single audio window, not both')
            previous_end = -1.0
            for region in self.source_regions:
                if region.start < previous_end:
                    raise ValueError('Original audio regions must be ordered and non-overlapping')
                previous_end = region.end
            if self.source_fade_in_s or self.source_fade_out_s:
                if not self.source_regions or any(
                    self.source_fade_in_s + self.source_fade_out_s > r.end - r.start + 1e-6
                    for r in self.source_regions
                ):
                    raise ValueError('Original audio fades must fit within every audible region')
        return self


def _clean_token(text: str) -> str:
    return re.sub(r"[^a-zA-Z0-9']+", '', text.strip().lower())


def detect_silence_intervals(
    video: str | Path,
    start: float,
    end: float,
    *,
    noise_db: float = -35.0,
    min_duration: float = 0.7,
) -> list[tuple[float, float]]:
    """Run FFmpeg silencedetect over [start, end] and return clip-relative (s, e) silence intervals."""
    dur = max(0.0, end - start)
    if dur <= 0.2 or not media_env.has_audio_stream(video):
        return []
    ff = media_env.ffmpeg_bin()
    cmd = [
        ff, '-hide_banner', '-ss', str(start), '-t', str(dur),
        '-i', str(video), '-vn',
        '-af', f'silencedetect=noise={noise_db}dB:d={min_duration}',
        '-f', 'null', '-',
    ]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
    except Exception:
        return []

    stderr = proc.stderr or ''
    intervals: list[tuple[float, float]] = []
    cur_start: float | None = None
    for line in stderr.splitlines():
        m_start = re.search(r'silence_start:\s*([0-9.]+)', line)
        if m_start:
            cur_start = float(m_start.group(1))
            continue
        m_end = re.search(r'silence_end:\s*([0-9.]+)', line)
        if m_end and cur_start is not None:
            s_end = min(dur, float(m_end.group(1)))
            if s_end > cur_start:
                intervals.append((max(0.0, cur_start), s_end))
            cur_start = None
    if cur_start is not None and dur > cur_start:
        intervals.append((max(0.0, cur_start), dur))
    return intervals


def _merge_intervals(intervals: list[tuple[float, float]], min_gap: float = 0.05) -> list[tuple[float, float]]:
    valid = [(a, b) for a, b in intervals if b > a]
    if not valid:
        return []
    valid.sort(key=lambda x: x[0])
    merged = [valid[0]]
    for a, b in valid[1:]:
        pa, pb = merged[-1]
        if a <= pb + min_gap:
            merged[-1] = (pa, max(pb, b))
        else:
            merged.append((a, b))
    return merged


def remap_timestamp(t: float, keep_segments: list[tuple[float, float]]) -> float | None:
    """Map an original clip-relative timestamp t into the concatenated timeline."""
    acc = 0.0
    for s, e in keep_segments:
        if t < s:
            return None
        if s <= t <= e:
            return round(acc + (t - s), 3)
        acc += (e - s)
    return None


def compute_keep_segments(
    clip: dict[str, Any],
    opts: AudioOptions,
    *,
    detected_silences: list[tuple[float, float]] | None = None,
) -> tuple[list[tuple[float, float]], list[dict[str, Any]], dict[str, Any]]:
    """Compute clip-relative kept intervals and cumulatively remapped word timestamps.

    Input `clip['words']` use absolute source timestamps; returned `remapped_words`
    use clip-relative timestamps starting at 0.0 (matching the concatenated output).
    """
    clip_start = float(clip['start'])
    clip_end = float(clip['end'])
    dur = max(0.0, clip_end - clip_start)
    words = list(clip.get('words') or [])

    if dur <= 0.5 or (not opts.remove_silence and not opts.remove_fillers):
        rel_words = [
            dict(
                w,
                start=round(max(0.0, float(w['start']) - clip_start), 3),
                end=round(min(dur, float(w['end']) - clip_start), 3),
            )
            for w in words
            if float(w['end']) > clip_start and float(w['start']) < clip_end
        ]
        return [(0.0, round(dur, 3))], rel_words, {
            'original_duration': round(dur, 3),
            'trimmed_duration': round(dur, 3),
            'removed_seconds': 0.0,
            'removed_fillers': 0,
            'segment_count': 1,
        }

    cuts: list[tuple[float, float]] = []
    removed_fillers = 0

    # Relative word spans
    rel_words_orig = []
    for w in words:
        ws = max(0.0, float(w['start']) - clip_start)
        we = min(dur, float(w['end']) - clip_start)
        if we > ws:
            rel_words_orig.append((ws, we, w))

    # 1. Filler word cuts
    kept_word_tuples = []
    for ws, we, w in rel_words_orig:
        if opts.remove_fillers and _clean_token(w['text']) in FILLER_TOKENS:
            cuts.append((ws, we))
            removed_fillers += 1
        else:
            kept_word_tuples.append((ws, we, w))

    # 2. Dead-air cuts (from silencedetect and/or inter-word gaps)
    if opts.remove_silence:
        pad = float(opts.silence_pad_s)
        min_sil = float(opts.min_silence_s)
        if detected_silences:
            for ss, se in detected_silences:
                if se - ss >= min_sil:
                    c0 = ss + pad
                    c1 = se - pad
                    if c1 - c0 >= 0.15:
                        cuts.append((max(0.0, c0), min(dur, c1)))
        # Also trim dead-air gaps between transcript words that exceed min_silence_s
        if kept_word_tuples:
            prev_end = 0.0
            for ws, we, _w in kept_word_tuples:
                gap = ws - prev_end
                if gap >= min_sil:
                    c0 = prev_end + pad
                    c1 = ws - pad
                    if c1 - c0 >= 0.15:
                        cuts.append((max(0.0, c0), min(dur, c1)))
                prev_end = max(prev_end, we)
            tail_gap = dur - prev_end
            if tail_gap >= min_sil:
                c0 = prev_end + pad
                if dur - c0 >= 0.15:
                    cuts.append((max(0.0, c0), dur))

    merged_cuts = _merge_intervals(cuts, min_gap=0.04)

    # Invert cuts into keep segments
    keep: list[tuple[float, float]] = []
    cursor = 0.0
    for cs, ce in merged_cuts:
        if cs > cursor + 0.05:
            keep.append((round(cursor, 3), round(cs, 3)))
        cursor = max(cursor, ce)
    if dur > cursor + 0.05:
        keep.append((round(cursor, 3), round(dur, 3)))

    # Safety: never collapse clip below 0.5s
    kept_total = sum(e - s for s, e in keep)
    if not keep or kept_total < 0.5:
        keep = [(0.0, round(dur, 3))]
        kept_total = dur

    # Remap surviving words cumulatively across keep segments
    remapped_words: list[dict[str, Any]] = []
    last_start = 0.0
    for ws, we, w in kept_word_tuples:
        # Find keep segment overlapping this word
        acc = 0.0
        mapped_s = None
        mapped_e = None
        for ks, ke in keep:
            ov_s = max(ws, ks)
            ov_e = min(we, ke)
            if ov_e > ov_s:
                ns = acc + (ov_s - ks)
                ne = acc + (ov_e - ks)
                mapped_s = ns if mapped_s is None else min(mapped_s, ns)
                mapped_e = ne if mapped_e is None else max(mapped_e, ne)
            acc += (ke - ks)
        if mapped_s is not None and mapped_e is not None:
            ns = max(last_start, round(mapped_s, 3))
            ne = max(round(ns + 0.04, 3), round(mapped_e, 3))
            entry = dict(w)
            entry['start'] = ns
            entry['end'] = ne
            remapped_words.append(entry)
            last_start = ns

    stats = {
        'original_duration': round(dur, 3),
        'trimmed_duration': round(kept_total, 3),
        'removed_seconds': round(max(0.0, dur - kept_total), 3),
        'removed_fillers': removed_fillers,
        'segment_count': len(keep),
    }
    return keep, remapped_words, stats


def build_audio_filter(opts: AudioOptions | dict[str, Any] | None) -> str | None:
    """Build FFmpeg audio filter chain for denoise (afftdn) and -14 LUFS loudnorm."""
    if opts is None:
        return None
    ao = opts if isinstance(opts, AudioOptions) else AudioOptions(**opts)
    filters: list[str] = []
    if ao.denoise:
        filters.append('afftdn=nf=-25')
    if ao.loudnorm:
        filters.append('loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000')
    return ','.join(filters) if filters else None


def apply_source_audio(rendered: Path, ao: AudioOptions, *, clip_start: float, duration: float) -> None:
    """Edit original audio samples without shifting video, captions or other tracks.

    PCM is decoded and processed in bounded chunks. A final audio-only encode
    copies rendered video verbatim. Source-time gain/fade calculations remain
    continuous across trimmed and reordered source parts.
    """
    import array
    import sys
    import tempfile
    import wave

    if ao.source_regions is None and ao.source_start is None and ao.source_gain_db == 0.0 and not ao.source_fade_in_s and not ao.source_fade_out_s:
        return
    gain = 10 ** (ao.source_gain_db / 20)
    regions = (
        [(r.start, r.end) for r in ao.source_regions] if ao.source_regions is not None else
        [(ao.source_start if ao.source_start is not None else clip_start,
          ao.source_end if ao.source_end is not None else clip_start + duration)]
    )
    # Each part has its own decoder; its source clock advances monotonically,
    # even when the sequence contains reordered or repeated source sections.
    region_index = 0
    ff = media_env.ffmpeg_bin()
    with tempfile.TemporaryDirectory(dir=rendered.parent) as tmp:
        folder = Path(tmp)
        decoded, edited, result = folder / 'source.wav', folder / 'edited.wav', folder / 'render.mp4'
        subprocess.run(
            [ff, '-v', 'error', '-y', '-i', str(rendered), '-map', '0:a:0', '-vn',
             '-c:a', 'pcm_s16le', str(decoded)],
            capture_output=True, check=True, timeout=120,
        )
        with wave.open(str(decoded), 'rb') as src, wave.open(str(edited), 'wb') as dest:
            rate, channels = src.getframerate(), src.getnchannels()
            dest.setparams((channels, 2, rate, 0, 'NONE', 'not compressed'))
            frames = max(1, round(duration * rate))
            for base in range(0, frames, 4096):
                size = min(4096, frames - base)
                samples = array.array('h', src.readframes(size))
                if sys.byteorder == 'big':
                    samples.byteswap()
                if len(samples) < size * channels:
                    samples.extend([0] * (size * channels - len(samples)))
                for frame in range(size):
                    t = clip_start + (base + frame) / rate
                    while region_index < len(regions) and regions[region_index][1] <= t:
                        region_index += 1
                    if region_index < len(regions):
                        start, end = regions[region_index]
                        factor = gain if start <= t < end else 0.0
                    else:
                        factor = 0.0
                    if factor and ao.source_fade_in_s:
                        factor *= min(1.0, max(0.0, (t - start) / ao.source_fade_in_s))
                    if factor and ao.source_fade_out_s:
                        factor *= min(1.0, max(0.0, (end - t) / ao.source_fade_out_s))
                    if factor != 1.0:
                        for channel in range(channels):
                            pos = frame * channels + channel
                            samples[pos] = max(-32768, min(32767, round(samples[pos] * factor)))
                if sys.byteorder == 'big':
                    samples.byteswap()
                dest.writeframesraw(samples.tobytes())
        subprocess.run(
            [ff, '-v', 'error', '-y', '-i', str(rendered), '-i', str(edited),
             '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-aac_coder', 'fast', '-b:a', '192k',
             str(result)],
            capture_output=True, check=True, timeout=120,
        )
        result.replace(rendered)


SPEECH_ENHANCE_FILTER = 'highpass=f=80,afftdn=nf=-25,acompressor,loudnorm=I=-14:TP=-1.5:LRA=11'


def measure_audio_stats(media_path: Path, start: float | None = None, end: float | None = None) -> dict[str, Any]:
    """Measure real audio loudness and volume statistics via FFmpeg volumedetect and ebur128."""
    ff = media_env.ffmpeg_bin()
    cmd = [ff, '-hide_banner', '-nostats']
    if start is not None and start > 0:
        cmd.extend(['-ss', str(float(start))])
    cmd.extend(['-i', str(media_path)])
    if start is not None and end is not None and end > start:
        cmd.extend(['-t', str(float(end - start))])
    cmd.extend(['-af', 'volumedetect,ebur128=peak=true', '-f', 'null', '-'])
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
    stderr = res.stderr or ''

    def _find_float(pattern: str) -> float | None:
        matches = re.findall(pattern, stderr)
        if not matches:
            return None
        try:
            return round(float(matches[-1]), 2)
        except ValueError:
            return None

    return {
        'mean_volume_db': _find_float(r'mean_volume:\s*([-0-9.]+)\s*dB'),
        'max_volume_db': _find_float(r'max_volume:\s*([-0-9.]+)\s*dB'),
        'integrated_lufs': _find_float(r'\bI:\s*([-0-9.]+)\s*LUFS'),
        'lra_lu': _find_float(r'\bLRA:\s*([-0-9.]+)\s*LU'),
        'true_peak_dbtp': _find_float(r'\bPeak:\s*([-0-9.]+)\s*dBFS'),
    }


def enhance_clip_speech(source_video: Path, start: float, end: float, out_path: Path) -> dict[str, Any]:
    """Run real FFmpeg speech enhancement chain and return measured before/after audio stats."""
    ff = media_env.ffmpeg_bin()
    dur = max(0.2, float(end) - float(start))
    before = measure_audio_stats(source_video, start=start, end=end)
    out_path = Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        ff, '-v', 'error', '-y',
        '-ss', str(float(start)),
        '-i', str(source_video),
        '-t', str(dur),
        '-c:v', 'copy',
        '-af', SPEECH_ENHANCE_FILTER,
        '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
        str(out_path),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
    if res.returncode != 0 or not out_path.is_file():
        raise RuntimeError(f'Speech enhancement failed: {(res.stderr or "").strip()[:240]}')
    watermark.stamp(out_path)
    after = measure_audio_stats(out_path)
    return {
        'filter_chain': SPEECH_ENHANCE_FILTER,
        'before': before,
        'after': after,
        'duration': round(dur, 3),
    }
