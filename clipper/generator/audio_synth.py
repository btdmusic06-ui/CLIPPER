"""Procedural marimba bed, cartoon SFX, sidechain ducking, and EBU R128 AAC.

No samples and no paid music APIs. Comedy, lessons, and games each get their
own chord progression. The master is AAC, 48 kHz, stereo, 192 kbps.
"""
from __future__ import annotations

import json
import subprocess
import wave
from pathlib import Path

import numpy as np

from clipper import media_env
from clipper.generator.timing import MEDIA_DURATION_S, SAMPLE_RATE, SHOT_COUNT

LOUDNORM = 'loudnorm=I=-14:TP=-1.5:LRA=7'
# Step between marimba attacks, locked for the comedy lane and shared so the
# other lanes stay in the same 20-second grid.
STEP_S = 0.22

# (root, third, fifth) in Hz.
PROGRESSIONS: dict[str, tuple[tuple[float, float, float], ...]] = {
    'comedy': (
        (293.66, 369.99, 440.00),   # D major
        (220.00, 277.18, 329.63),   # A major
        (246.94, 293.66, 369.99),   # B minor
        (196.00, 246.94, 293.66),   # G major
    ),
    'games': (
        (261.63, 329.63, 392.00),   # C major
        (293.66, 349.23, 440.00),   # D minor
        (196.00, 246.94, 293.66),   # G major
        (261.63, 329.63, 392.00),   # C major
    ),
    'lessons': (
        (261.63, 329.63, 392.00),   # C major
        (174.61, 220.00, 261.63),   # F major
        (196.00, 246.94, 293.66),   # G major
        (220.00, 277.18, 329.63),   # A minor, softer colour into the last bar
    ),
}

_ATTACK = {'comedy': 0.008, 'games': 0.005, 'lessons': 0.02}
_DECAY = {'comedy': 5.5, 'games': 7.2, 'lessons': 3.4}


def normalize_lane(lane: str) -> str:
    key = str(lane or 'comedy').strip().lower()
    if key not in PROGRESSIONS:
        raise ValueError(f'unknown music lane: {lane}')
    return key


def _note(freq: float, n: int, sr: int, attack: float, decay: float, brightness: float) -> np.ndarray:
    t = np.arange(n, dtype=np.float32) / sr
    tone = np.sin(2 * np.pi * freq * t)
    tone += brightness * np.sin(2 * np.pi * freq * 4 * t)
    tone += 0.18 * np.sin(2 * np.pi * freq * 2 * t)
    env = (1.0 - np.exp(-t / max(attack, 1e-4))) * np.exp(-decay * t)
    return (tone * env).astype(np.float32)


def synthesize_music(lane: str, duration_s: float = MEDIA_DURATION_S, sr: int = SAMPLE_RATE) -> np.ndarray:
    """Stereo marimba/pluck bed. Shape is (samples, 2)."""
    lane = normalize_lane(lane)
    chords = PROGRESSIONS[lane]
    n = int(round(duration_s * sr))
    left = np.zeros(n, dtype=np.float32)
    right = np.zeros(n, dtype=np.float32)
    step = int(round(STEP_S * sr))
    note_len = int(sr * (0.42 if lane != 'games' else 0.28))
    attack = _ATTACK[lane]
    decay = _DECAY[lane]
    brightness = 0.22 if lane == 'lessons' else 0.42
    hits = max(1, int(np.ceil(n / step)))
    for hit in range(hits):
        chord = chords[(hit // 3) % len(chords)]
        freq = chord[hit % 3]
        start = hit * step
        if start >= n:
            break
        end = min(n, start + note_len)
        tone = _note(freq, end - start, sr, attack, decay, brightness) * 0.34
        # Alternate a few milliseconds of width so the bed is actually stereo.
        if hit % 2 == 0:
            left[start:end] += tone
            delayed = min(n, start + int(0.008 * sr))
            stop = min(n, delayed + tone.size)
            right[delayed:stop] += tone[: stop - delayed] * 0.85
        else:
            right[start:end] += tone
            delayed = min(n, start + int(0.008 * sr))
            stop = min(n, delayed + tone.size)
            left[delayed:stop] += tone[: stop - delayed] * 0.85
        # Soft sustained fifth underneath the pluck.
        pad_end = min(n, start + step)
        pad = np.sin(2 * np.pi * (chord[2] / 2) * np.arange(pad_end - start) / sr).astype(np.float32)
        pad *= np.linspace(0.08, 0.02, pad.size, dtype=np.float32)
        left[start:pad_end] += pad
        right[start:pad_end] += pad * 0.9
    stereo = np.column_stack((left, right))
    peak = float(np.max(np.abs(stereo))) if stereo.size else 0.0
    if peak > 0:
        stereo *= 0.6 / peak
    return stereo.astype(np.float32)


def _whoosh(sr: int, rng: np.random.Generator) -> np.ndarray:
    n = int(sr * 0.32)
    noise = rng.uniform(-1, 1, n).astype(np.float32)
    kernel = np.ones(64, dtype=np.float32) / 64
    filtered = np.convolve(noise, kernel, mode='same')
    env = np.sin(np.linspace(0, np.pi, n, dtype=np.float32)) ** 2
    return filtered * env * 0.7


def _pop(sr: int) -> np.ndarray:
    n = int(sr * 0.09)
    t = np.arange(n, dtype=np.float32) / sr
    return (np.sin(2 * np.pi * 210 * t) * np.exp(-32 * t) * 0.8).astype(np.float32)


def _boing(sr: int) -> np.ndarray:
    n = int(sr * 0.38)
    t = np.arange(n, dtype=np.float32) / sr
    freq = 340 * np.exp(-3.4 * t) + 80
    phase = 2 * np.pi * np.cumsum(freq) / sr
    return (np.sin(phase) * np.exp(-3.6 * t) * 0.7).astype(np.float32)


def _chime(sr: int) -> np.ndarray:
    n = int(sr * 0.42)
    t = np.arange(n, dtype=np.float32) / sr
    tone = np.sin(2 * np.pi * 880 * t) + 0.45 * np.sin(2 * np.pi * 1320 * t)
    return (tone * np.exp(-4.2 * t) * 0.45).astype(np.float32)


def synthesize_sfx(
    duration_s: float = MEDIA_DURATION_S,
    sr: int = SAMPLE_RATE,
    *,
    shot_count: int = SHOT_COUNT,
    punch_times: tuple[float, ...] = (),
) -> np.ndarray:
    """Whoosh, pop, boing, and chime hits on shot changes and punchlines."""
    n = int(round(duration_s * sr))
    mono = np.zeros(n, dtype=np.float32)
    rng = np.random.default_rng(7)
    span = duration_s / shot_count
    cues = (
        _whoosh(sr, rng),
        _pop(sr),
        _boing(sr),
        _chime(sr),
    )
    for index, cue in enumerate(cues[:shot_count]):
        _mix_at(mono, cue, int(round(index * span * sr)))
    for when in punch_times:
        start = int(round(float(when) * sr))
        _mix_at(mono, _chime(sr) * 0.7, start)
    stereo = np.column_stack((mono, mono * 0.92))
    return stereo.astype(np.float32)


def _mix_at(dest: np.ndarray, clip: np.ndarray, start: int) -> None:
    if start >= dest.size:
        return
    if start < 0:
        clip = clip[-start:]
        start = 0
    end = min(dest.size, start + clip.size)
    dest[start:end] += clip[: end - start]


def sidechain_duck(
    music: np.ndarray,
    voice: np.ndarray,
    *,
    depth: float = 0.72,
    threshold: float = 0.03,
    sr: int = SAMPLE_RATE,
) -> np.ndarray:
    """Pull the music down while the voice is speaking.

    `music` is stereo (N, 2) and `voice` is mono. The return matches `music`.
    """
    if music.ndim != 2 or music.shape[1] != 2:
        raise ValueError('music must be stereo shaped (samples, 2)')
    n = music.shape[0]
    voice = np.asarray(voice, dtype=np.float32).reshape(-1)
    if voice.size < n:
        voice = np.pad(voice, (0, n - voice.size))
    voice = voice[:n]
    hop = 64
    usable = voice.size - (voice.size % hop)
    if usable <= 0:
        return music.copy()
    peaks = np.max(np.abs(voice[:usable]).reshape(-1, hop), axis=1)
    # Short release so the bed returns between words without pumping the whole shot.
    smooth = np.zeros_like(peaks)
    level = 0.0
    release = np.exp(-hop / (0.16 * sr))
    attack = np.exp(-hop / (0.01 * sr))
    for index, peak in enumerate(peaks):
        coef = attack if peak > level else release
        level = coef * level + (1.0 - coef) * float(peak)
        smooth[index] = level
    env = np.repeat(smooth, hop)
    if env.size < n:
        env = np.pad(env, (0, n - env.size), mode='edge')
    env = env[:n]
    amount = np.clip((env - threshold) / max(1e-4, 0.25 - threshold), 0.0, 1.0)
    gain = (1.0 - depth * amount).astype(np.float32)
    return music * gain[:, None]


def mix_stems(
    voice: np.ndarray,
    music: np.ndarray,
    sfx: np.ndarray,
    *,
    voice_gain: float = 0.9,
    music_gain: float = 0.34,
    sfx_gain: float = 0.28,
) -> np.ndarray:
    n = music.shape[0]
    voice = np.asarray(voice, dtype=np.float32).reshape(-1)
    if voice.size < n:
        voice = np.pad(voice, (0, n - voice.size))
    ducked = sidechain_duck(music, voice[:n])
    sfx = np.asarray(sfx, dtype=np.float32)
    if sfx.shape[0] < n:
        sfx = np.pad(sfx, ((0, n - sfx.shape[0]), (0, 0)))
    mix = ducked[:n] * music_gain
    mix += sfx[:n, :2] * sfx_gain
    mix[:, 0] += voice[:n] * voice_gain
    mix[:, 1] += voice[:n] * voice_gain
    peak = float(np.max(np.abs(mix))) if mix.size else 0.0
    if peak > 0.98:
        mix *= 0.98 / peak
    return mix.astype(np.float32)


def write_stereo_wav(path: str | Path, stereo: np.ndarray, sr: int = SAMPLE_RATE) -> None:
    pcm = np.clip(stereo, -1, 1)
    interleaved = (pcm * 32767.0).astype(np.int16)
    with wave.open(str(path), 'wb') as handle:
        handle.setnchannels(2)
        handle.setsampwidth(2)
        handle.setframerate(sr)
        handle.writeframes(interleaved.tobytes())


def loudnorm_filter(*, measured: dict | None = None) -> str:
    """EBU R128 loudnorm string. Pass measured values for the second pass."""
    if not measured:
        return LOUDNORM
    return (
        f'{LOUDNORM}:measured_I={measured["input_i"]}:measured_TP={measured["input_tp"]}:'
        f'measured_LRA={measured["input_lra"]}:measured_thresh={measured["input_thresh"]}:'
        f'offset={measured["target_offset"]}:linear=true'
    )


def _loudnorm_measurement(wav_path: Path) -> dict | None:
    ff = media_env.ffmpeg_bin()
    proc = subprocess.run(
        [ff, '-hide_banner', '-i', str(wav_path), '-af', f'{LOUDNORM}:print_format=json', '-f', 'null', '-'],
        capture_output=True, text=True, timeout=120,
    )
    text = (proc.stderr or '') + (proc.stdout or '')
    start = text.rfind('{')
    end = text.rfind('}')
    if start < 0 or end <= start:
        return None
    try:
        data = json.loads(text[start:end + 1])
    except json.JSONDecodeError:
        return None
    needed = ('input_i', 'input_tp', 'input_lra', 'input_thresh', 'target_offset')
    if any(key not in data for key in needed):
        return None
    if any(str(data[key]).lower() in {'-inf', 'inf', 'nan'} for key in needed):
        return None
    return data


def master_aac(wav_path: str | Path, out_path: str | Path, *, sr: int = SAMPLE_RATE) -> Path:
    """Two-pass EBU R128 loudnorm into AAC 48 kHz stereo at 192 kbps."""
    wav_path = Path(wav_path)
    out_path = Path(out_path)
    ff = media_env.ffmpeg_bin()
    measured = _loudnorm_measurement(wav_path)
    filt = loudnorm_filter(measured=measured)
    proc = subprocess.run(
        [
            ff, '-hide_banner', '-y', '-i', str(wav_path),
            '-af', filt,
            '-ar', str(sr), '-ac', '2',
            '-c:a', 'aac', '-b:a', '192k',
            str(out_path),
        ],
        capture_output=True, text=True, timeout=180,
    )
    if proc.returncode != 0 or not out_path.is_file():
        tail = (proc.stderr or '')[-800:]
        raise RuntimeError(f'loudnorm AAC encode failed: {tail}')
    return out_path


def place_voice(segments: list[np.ndarray], starts: list[float], n: int, sr: int = SAMPLE_RATE) -> np.ndarray:
    """Lay each beat's mono WAV onto the full timeline at `starts` seconds."""
    voice = np.zeros(n, dtype=np.float32)
    for audio, start_s in zip(segments, starts):
        start = int(round(start_s * sr))
        clip = np.asarray(audio, dtype=np.float32).reshape(-1)
        _mix_at(voice, clip, start)
    return voice


def build_master(
    voice_segments: list[np.ndarray],
    voice_starts: list[float],
    lane: str,
    out_aac: str | Path,
    *,
    punch_times: tuple[float, ...] = (),
    duration_s: float = MEDIA_DURATION_S,
    work_dir: str | Path | None = None,
) -> Path:
    """Mix voice, ducked music, and SFX, then write a loudnorm AAC master."""
    sr = SAMPLE_RATE
    n = int(round(duration_s * sr))
    voice = place_voice(voice_segments, voice_starts, n, sr)
    music = synthesize_music(lane, duration_s, sr)
    sfx = synthesize_sfx(duration_s, sr, punch_times=punch_times)
    mix = mix_stems(voice, music, sfx)
    out_aac = Path(out_aac)
    wav_path = Path(work_dir or out_aac.parent) / 'mix.wav'
    write_stereo_wav(wav_path, mix, sr)
    return master_aac(wav_path, out_aac, sr=sr)
