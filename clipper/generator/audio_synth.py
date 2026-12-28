"""Procedural marimba/pluck beds, cartoon SFX, sidechain ducking, and EBU R128 loudnorm."""
from __future__ import annotations

import math
import subprocess
import wave
from pathlib import Path
from typing import Any

import numpy as np

from clipper import media_env
from clipper.generator.constants import AUDIO_CHANNELS, AUDIO_RATE, TOTAL_DURATION_S

# MIDI-ish equal temperament around A4=440.
def _hz(midi: float) -> float:
    return 440.0 * (2.0 ** ((midi - 69.0) / 12.0))


LANE_PROGRESSIONS: dict[str, dict[str, Any]] = {
    'comedy': {
        'step_s': 0.22,
        'attack': 0.008,
        'decay': 0.28,
        # D major / A major / B minor / G major
        'chords': [
            (62, 66, 69),
            (69, 73, 76),
            (59, 62, 66),
            (55, 59, 62),
        ],
        'bass': (38, 45, 47, 43),
    },
    'games': {
        'step_s': 0.18,
        'attack': 0.006,
        'decay': 0.22,
        # C major / D minor / G major / C major
        'chords': [
            (60, 64, 67),
            (62, 65, 69),
            (55, 59, 62),
            (60, 64, 67),
        ],
        'bass': (36, 38, 43, 36),
    },
    'lessons': {
        'step_s': 0.26,
        'attack': 0.016,
        'decay': 0.36,
        'chords': [
            (60, 64, 67),
            (65, 69, 72),
            (67, 71, 74),
            (60, 64, 67),
        ],
        'bass': (36, 41, 43, 36),
    },
}


def _envelope(n: int, sr: int, attack: float, decay: float) -> np.ndarray:
    t = np.arange(n, dtype=np.float32) / float(sr)
    env = np.exp(-t / max(0.04, decay)).astype(np.float32)
    a = max(1, int(attack * sr))
    env[:a] *= np.linspace(0.0, 1.0, a, dtype=np.float32)
    return env


def _pluck(freq: float, duration: float, sr: int, *, attack: float, decay: float, brightness: float = 0.35) -> np.ndarray:
    n = max(1, int(duration * sr))
    t = np.arange(n, dtype=np.float32) / float(sr)
    wave_ = (
        np.sin(2 * math.pi * freq * t)
        + brightness * np.sin(2 * math.pi * freq * 2.01 * t)
        + 0.12 * np.sin(2 * math.pi * freq * 3.02 * t)
    )
    return (wave_ * _envelope(n, sr, attack, decay) * 0.22).astype(np.float32)


def _place(buf: np.ndarray, sample: np.ndarray, start: int) -> None:
    if start >= len(buf):
        return
    end = min(len(buf), start + len(sample))
    buf[start:end] += sample[: end - start]


def synthesize_music(lane: str, duration_s: float = TOTAL_DURATION_S, sr: int = AUDIO_RATE) -> np.ndarray:
    spec = LANE_PROGRESSIONS.get(lane) or LANE_PROGRESSIONS['comedy']
    n = int(round(duration_s * sr))
    left = np.zeros(n, dtype=np.float32)
    right = np.zeros(n, dtype=np.float32)
    step = float(spec['step_s'])
    chords = spec['chords']
    bass = spec['bass']
    t = 0.0
    i = 0
    while t < duration_s:
        chord = chords[i % len(chords)]
        bass_note = bass[i % len(bass)]
        start = int(t * sr)
        for j, midi in enumerate(chord):
            tone = _pluck(_hz(midi), spec['decay'] + 0.12, sr, attack=spec['attack'], decay=spec['decay'])
            pan = 0.35 + 0.15 * j
            _place(left, tone * (1.0 - pan + 0.35), start)
            _place(right, tone * (pan + 0.25), start)
        bass_tone = _pluck(_hz(bass_note), 0.32, sr, attack=0.01, decay=0.24, brightness=0.15) * 0.9
        _place(left, bass_tone, start)
        _place(right, bass_tone, start)
        t += step
        i += 1
    peak = max(1e-6, float(np.max(np.abs(left))), float(np.max(np.abs(right))))
    left /= peak / 0.55
    right /= peak / 0.55
    stereo = np.stack([left, right], axis=1)
    return np.clip(stereo, -1.0, 1.0)


def _tone_burst(freq: float, duration: float, sr: int, decay: float) -> np.ndarray:
    n = max(1, int(duration * sr))
    t = np.arange(n, dtype=np.float32) / float(sr)
    env = np.exp(-t / decay).astype(np.float32)
    return (np.sin(2 * math.pi * freq * t) * env).astype(np.float32)


def synthesize_sfx(kind: str, sr: int = AUDIO_RATE) -> np.ndarray:
    kind = (kind or 'pop').lower()
    if kind == 'whoosh':
        n = int(0.28 * sr)
        noise = np.random.default_rng(7).normal(0, 0.18, n).astype(np.float32)
        env = np.hanning(n).astype(np.float32)
        mono = noise * env
    elif kind == 'boing':
        n = int(0.32 * sr)
        t = np.arange(n, dtype=np.float32) / float(sr)
        freq = 420 * np.exp(-t * 4.5) + 140
        phase = np.cumsum(2 * math.pi * freq / sr)
        mono = (np.sin(phase) * np.exp(-t / 0.12)).astype(np.float32) * 0.45
    elif kind == 'chime':
        a = _tone_burst(880, 0.35, sr, 0.16)
        b = _tone_burst(1320, 0.35, sr, 0.14) * 0.6
        n = max(len(a), len(b))
        mono = np.zeros(n, dtype=np.float32)
        mono[: len(a)] += a
        mono[: len(b)] += b
        mono *= 0.35
    else:  # pop
        n = int(0.12 * sr)
        t = np.arange(n, dtype=np.float32) / float(sr)
        mono = (np.sin(2 * math.pi * 180 * t) * np.exp(-t / 0.03)).astype(np.float32) * 0.55
    stereo = np.stack([mono, mono], axis=1)
    return np.clip(stereo, -1.0, 1.0)


def write_wav(path: Path, samples: np.ndarray, sr: int = AUDIO_RATE) -> Path:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    data = np.clip(samples, -1.0, 1.0)
    if data.ndim == 1:
        data = np.stack([data, data], axis=1)
    pcm = (data * 32767.0).astype(np.int16)
    with wave.open(str(path), 'wb') as wf:
        wf.setnchannels(AUDIO_CHANNELS)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())
    return path


def _ffmpeg_to_wav(src: Path, dest: Path, sr: int = AUDIO_RATE) -> Path:
    ff = media_env.ffmpeg_bin()
    subprocess.run(
        [ff, '-v', 'error', '-y', '-i', str(src), '-ac', '2', '-ar', str(sr), str(dest)],
        check=True, timeout=60,
    )
    return dest


def _read_wav_stereo(path: Path) -> tuple[np.ndarray, int]:
    with wave.open(str(path), 'rb') as wf:
        sr = wf.getframerate()
        ch = wf.getnchannels()
        sw = wf.getsampwidth()
        raw = wf.readframes(wf.getnframes())
    if sw != 2:
        raise RuntimeError('Expected 16-bit WAV')
    pcm = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32767.0
    if ch == 1:
        pcm = np.stack([pcm, pcm], axis=1)
    else:
        pcm = pcm.reshape(-1, ch)[:, :2]
    return pcm, sr


def build_sfx_bed(duration_s: float, hit_times: list[float], sr: int = AUDIO_RATE) -> np.ndarray:
    n = int(round(duration_s * sr))
    bed = np.zeros((n, 2), dtype=np.float32)
    kinds = ('whoosh', 'pop', 'boing', 'chime')
    for i, t in enumerate(hit_times):
        sample = synthesize_sfx(kinds[i % len(kinds)], sr=sr)
        start = int(max(0.0, t) * sr)
        end = min(n, start + len(sample))
        if start < n:
            bed[start:end] += sample[: end - start]
    return np.clip(bed, -1.0, 1.0)


def lay_voiceover(
    beats: list[dict[str, Any]],
    dest: Path,
    *,
    duration_s: float = TOTAL_DURATION_S,
    windows: tuple[tuple[float, float], ...] | None = None,
) -> dict[str, Any]:
    """Place each beat's audio at its shot window and shift WordBoundary times onto the master clock."""
    from clipper.generator.constants import VO_WINDOWS

    windows = windows or VO_WINDOWS
    sr = AUDIO_RATE
    n = int(round(duration_s * sr))
    master = np.zeros((n, 2), dtype=np.float32)
    master_words: list[dict[str, Any]] = []
    placed = []
    tmp_dir = Path(dest).parent
    for i, beat in enumerate(beats):
        src = Path(beat['path'])
        wav = tmp_dir / f'_vo_{i:02d}.wav'
        _ffmpeg_to_wav(src, wav, sr)
        samples, _ = _read_wav_stereo(wav)
        start_s = windows[i][0] if i < len(windows) else i * (duration_s / max(1, len(beats)))
        start = int(round(start_s * sr))
        end = min(n, start + len(samples))
        if start < n:
            master[start:end] += samples[: end - start]
        for word in beat.get('words') or []:
            master_words.append({
                'start': round(float(word['start']) + start_s, 3),
                'end': round(float(word['end']) + start_s, 3),
                'text': word['text'],
            })
        placed.append({'index': i, 'start_s': start_s, 'duration_s': beat.get('duration_s'), 'text': beat.get('text')})
        wav.unlink(missing_ok=True)
    write_wav(dest, master, sr)
    return {'path': str(dest), 'words': master_words, 'beats': placed, 'duration_s': duration_s}


def master_mix(
    vo_wav: Path,
    music_wav: Path,
    sfx_wav: Path,
    dest: Path,
    *,
    duration_s: float = TOTAL_DURATION_S,
) -> Path:
    """Sidechain-duck music under VO, mix SFX, apply loudnorm, write 48 kHz stereo WAV."""
    ff = media_env.ffmpeg_bin()
    dest = Path(dest)
    mixed = dest.with_name(dest.stem + '.pre_norm.wav')
    filt = (
        f'[1:a]aformat=sample_fmts=fltp:sample_rates={AUDIO_RATE}:channel_layouts=stereo,volume=0.42[music];'
        f'[0:a]aformat=sample_fmts=fltp:sample_rates={AUDIO_RATE}:channel_layouts=stereo,volume=1.0,asplit=2[vo][sc];'
        f'[2:a]aformat=sample_fmts=fltp:sample_rates={AUDIO_RATE}:channel_layouts=stereo,volume=0.55[sfx];'
        f'[music][sc]sidechaincompress=threshold=0.04:ratio=8:attack=15:release=220:makeup=1[ducked];'
        f'[vo][ducked][sfx]amix=inputs=3:duration=first:dropout_transition=0:normalize=0[mix]'
    )
    subprocess.run(
        [
            ff, '-v', 'error', '-y',
            '-i', str(vo_wav), '-i', str(music_wav), '-i', str(sfx_wav),
            '-filter_complex', filt, '-map', '[mix]',
            '-t', f'{duration_s:.3f}', '-ac', '2', '-ar', str(AUDIO_RATE),
            str(mixed),
        ],
        check=True, timeout=120,
    )
    subprocess.run(
        [
            ff, '-v', 'error', '-y', '-i', str(mixed),
            '-af', 'loudnorm=I=-14:TP=-1.5:LRA=7',
            '-ac', '2', '-ar', str(AUDIO_RATE), str(dest),
        ],
        check=True, timeout=120,
    )
    mixed.unlink(missing_ok=True)
    return dest


def render_lane_audio(
    workdir: Path,
    beats: list[dict[str, Any]],
    *,
    lane: str = 'comedy',
    duration_s: float = TOTAL_DURATION_S,
) -> dict[str, Any]:
    workdir = Path(workdir)
    workdir.mkdir(parents=True, exist_ok=True)
    vo_path = workdir / 'voiceover.wav'
    laid = lay_voiceover(beats, vo_path, duration_s=duration_s)
    music = synthesize_music(lane, duration_s=duration_s)
    music_path = write_wav(workdir / 'music.wav', music)
    hits = [0.05, 5.04, 10.08, 15.12, duration_s - 0.45]
    sfx = build_sfx_bed(duration_s, hits)
    sfx_path = write_wav(workdir / 'sfx.wav', sfx)
    master = master_mix(vo_path, music_path, sfx_path, workdir / 'master.wav', duration_s=duration_s)
    return {
        'voiceover': str(vo_path),
        'music': str(music_path),
        'sfx': str(sfx_path),
        'master': str(master),
        'words': laid['words'],
        'lane': lane,
        'duration_s': duration_s,
    }
