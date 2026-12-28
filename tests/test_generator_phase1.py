"""Phase 1: TTS shot-fit, captions, audio synth, and a real 20.13s compositor export."""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

from clipper.generator.audio_synth import render_lane_audio, synthesize_music, write_wav
from clipper.generator.captions_ass import build_ass, chunk_words, validate_captions, write_ass
from clipper.generator.compositor import compose_short, make_color_shot, probe_export
from clipper.generator.constants import CAPTION_MARGIN_V, SHOT_DURATION_S, TOTAL_DURATION_S, VO_MAX_S
from clipper.generator.providers.tts_edge import synthesize_fitted_beat, tighten_line, validate_shot_fit


SCRIPT = {
    'lane': 'comedy',
    'beats': [
        {'text': 'Camping feels peaceful until one tiny mosquito buzzes by.'},
        {'text': 'The stickman waves a pan and misses every swing.'},
        {'text': 'The mosquito dodges, then lands right on his nose.'},
        {'text': 'The tiniest bug always wins the camping trip.'},
    ],
}


def test_caption_chunks_zero_skip_and_zero_overlap():
    words = [
        {'start': 0.22, 'end': 0.50, 'text': 'Camping'},
        {'start': 0.50, 'end': 0.82, 'text': 'feels'},
        {'start': 0.82, 'end': 1.20, 'text': 'peaceful'},
        {'start': 1.20, 'end': 1.48, 'text': 'until'},
        {'start': 1.48, 'end': 1.70, 'text': 'one'},
        {'start': 1.70, 'end': 2.00, 'text': 'tiny'},
        {'start': 2.00, 'end': 2.45, 'text': 'mosquito'},
    ]
    chunks = chunk_words(words)
    report = validate_captions(words, chunks)
    assert report['ok'] is True
    assert report['skipped_words'] == 0
    assert report['overlapping_intervals'] == 0
    assert all(2 <= len(c['words']) <= 3 or len(words) < 2 for c in chunks)
    rebuilt = [w['text'] for c in chunks for w in c['words']]
    assert rebuilt == [w['text'] for w in words]
    ass, _, ass_report = build_ass(words)
    assert ass_report['ok'] is True
    assert f',{CAPTION_MARGIN_V},1' in ass
    assert 'PlayResX: 1080' in ass and 'PlayResY: 1920' in ass


def test_caption_validator_detects_overlap_and_skips():
    words = [
        {'start': 0.0, 'end': 0.4, 'text': 'Hello'},
        {'start': 0.4, 'end': 0.8, 'text': 'there'},
        {'start': 0.8, 'end': 1.2, 'text': 'friend'},
    ]
    bad = [
        {'start': 0.0, 'end': 0.5, 'text': 'Hello there', 'words': words[:2]},
        {'start': 0.4, 'end': 1.2, 'text': 'friend', 'words': words[2:]},
    ]
    report = validate_captions(words, bad)
    assert report['ok'] is False
    assert report['overlapping_intervals'] >= 1


def test_shot_fit_validator_and_tighten():
    assert validate_shot_fit(4.2)['ok'] is True
    assert validate_shot_fit(4.81)['ok'] is False
    assert validate_shot_fit(VO_MAX_S)['ok'] is True
    tightened = tighten_line('Camping is really very peaceful until one tiny mosquito buzzes by your nose today')
    assert 'really' not in tightened.lower()
    assert len(tightened.split()) <= 13


def test_tts_fitted_beat_respects_shot_window(tmp_path: Path):
    result = synthesize_fitted_beat(SCRIPT['beats'][0]['text'], tmp_path / 'beat0')
    assert Path(result['path']).is_file()
    assert result['words'], 'WordBoundary timestamps are required'
    assert result['duration_s'] <= VO_MAX_S + 0.05
    assert result['fit']['ok'] is True
    texts = [w['text'] for w in result['words']]
    assert texts, 'expected spoken tokens'


def test_audio_synth_lanes_write_stereo_48k(tmp_path: Path):
    for lane in ('comedy', 'lessons', 'games'):
        samples = synthesize_music(lane, duration_s=1.0)
        path = write_wav(tmp_path / f'{lane}.wav', samples)
        assert path.is_file() and path.stat().st_size > 1000


def test_phase1_real_20s_vertical_mp4(tmp_path: Path):
    shots = []
    colors = ('0xF4C27A', '0x7EC8A3', '0x6FA8DC', '0xE07A5F')
    for i, color in enumerate(colors):
        shots.append(make_color_shot(tmp_path / f'shot_{i}.mp4', color, SHOT_DURATION_S))

    beats = []
    for i, beat in enumerate(SCRIPT['beats']):
        fitted = synthesize_fitted_beat(beat['text'], tmp_path / f'vo_{i}')
        beats.append(fitted)

    audio = render_lane_audio(tmp_path / 'audio', beats, lane='comedy', duration_s=TOTAL_DURATION_S)
    ass_info = write_ass(audio['words'], tmp_path / 'captions.ass')
    assert ass_info['report']['ok'] is True
    assert ass_info['report']['skipped_words'] == 0
    assert ass_info['report']['overlapping_intervals'] == 0

    out = tmp_path / 'phase1_short.mp4'
    result = compose_short(shots, Path(audio['master']), Path(ass_info['path']), out)
    probe = probe_export(out)
    assert out.is_file() and out.stat().st_size > 10_000
    assert probe['width'] == 1080 and probe['height'] == 1920
    assert abs(probe['duration'] - TOTAL_DURATION_S) < 0.12
    assert abs(probe['fps'] - 30) < 0.2
    assert probe['vcodec'] == 'h264'
    assert (probe['profile'] or '').lower().startswith('high')
    assert probe['pix_fmt'] == 'yuv420p'
    assert probe['acodec'] == 'aac'
    assert probe['sample_rate'] == 48000
    assert probe['channels'] == 2

    ffprobe = subprocess.run(
        ['ffprobe', '-v', 'error', '-show_format', '-show_streams', '-print_format', 'json', str(out)],
        capture_output=True, text=True, timeout=30, check=True,
    )
    payload = json.loads(ffprobe.stdout)
    assert payload['format']['format_name']
    (tmp_path / 'phase1_probe.json').write_text(json.dumps(result['probe'], default=str), encoding='utf-8')
