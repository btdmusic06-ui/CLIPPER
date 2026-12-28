"""Phase 1 tests: word timings, music, captions, and a real 20.13s export."""
from __future__ import annotations

from pathlib import Path

import numpy as np

from clipper.generator import audio_synth, captions_ass, compositor, timing, tts_edge


def test_word_boundary_uses_100ns_ticks():
    word = tts_edge.parse_word_boundary({
        'type': 'WordBoundary',
        'offset': 2_500_000,
        'duration': 3_000_000,
        'text': 'Hello',
    })
    assert word is not None
    assert word.text == 'Hello'
    assert word.start == 0.25
    assert abs(word.end - 0.55) < 1e-6
    assert tts_edge.parse_word_boundary({'type': 'audio', 'text': 'Nope'}) is None
    assert tts_edge.parse_word_boundary({'type': 'WordBoundary', 'text': '  '}) is None


def test_beat_fit_validator_rejects_overflow():
    assert timing.beat_fits(4.80)
    assert timing.beat_fits(4.799)
    assert not timing.beat_fits(4.81)
    assert not timing.beat_fits(5.04)


def test_offline_speech_fits_a_long_line_and_survives_missing_edge(monkeypatch, tmp_path: Path):
    monkeypatch.setattr(tts_edge, 'edge_available', lambda: False)

    def _boom(*_args, **_kwargs):
        raise RuntimeError('network down')

    monkeypatch.setattr(tts_edge, '_synthesize_edge', _boom)
    line = (
        'This is really just a very actually extremely long sentence with many extra words '
        'that would never fit inside one stickman shot window at all whatsoever today'
    )
    result = tts_edge.synthesize_beat(line, str(tmp_path / 'beat.wav'), offline=None)
    assert result.engine == 'offline'
    assert result.words
    assert timing.beat_fits(result.duration_s)
    assert result.duration_s <= timing.MAX_BEAT_S
    assert result.rate in {f'+{n}%' for n in range(4, 9)}
    spoken = ' '.join(word.text for word in result.words)
    assert spoken == result.text
    assert Path(result.path).stat().st_size > 1000


def test_edge_failure_falls_back_without_raising(monkeypatch, tmp_path: Path):
    monkeypatch.setattr(tts_edge, 'edge_available', lambda: True)
    monkeypatch.setattr(tts_edge, '_synthesize_edge', lambda *_a, **_k: (_ for _ in ()).throw(OSError('offline')))
    result = tts_edge.synthesize_beat('One tiny mosquito ruins camp.', str(tmp_path / 'a.wav'), offline=None)
    assert result.engine == 'offline'
    assert timing.beat_fits(result.duration_s)


def test_caption_chunks_cover_every_word_without_overlap():
    words = tts_edge.layout_words(
        'Camping feels perfect until one tiny mosquito shows up and the whole camp loses',
        4,
    )
    chunks = captions_ass.compile_chunks(words)
    assert captions_ass.validate_chunks(chunks, words) == []
    assert all(2 <= len(chunk.words) <= 3 for chunk in chunks)
    flat = [word.text for chunk in chunks for word in chunk.words]
    assert flat == [word.text for word in words]
    for earlier, later in zip(chunks, chunks[1:]):
        assert earlier.end <= later.start + 1e-6


def test_caption_overlap_is_repaired_without_skipping_words():
    words = [
        tts_edge.WordBoundary('One', 0.00, 0.30),
        tts_edge.WordBoundary('tiny', 0.20, 0.50),
        tts_edge.WordBoundary('bug', 0.40, 0.70),
        tts_edge.WordBoundary('wins', 0.60, 0.90),
    ]
    chunks = captions_ass.compile_chunks(words)
    assert captions_ass.validate_chunks(chunks, words) == []
    assert chunks[0].end <= chunks[1].start + 1e-6
    assert [word.text for chunk in chunks for word in chunk.words] == ['One', 'tiny', 'bug', 'wins']


def test_ass_document_uses_margin_v_420():
    words = tts_edge.layout_words('The tiniest bug always wins the trip now', 4)
    document, chunks = captions_ass.compile_ass(words)
    assert f',80,80,{captions_ass.MARGIN_V},1' in document
    assert document.count(f',0,0,{captions_ass.MARGIN_V},') == len(chunks)
    assert 'PlayResX: 1080' in document and 'PlayResY: 1920' in document
    assert '&H00FFFFFF' in document and '&H0000D7FF' in document
    for word in words:
        assert word.text in document


def test_chunk_sizes_never_leave_a_single_word_tail():
    assert captions_ass.chunk_sizes(1) == [1]
    assert captions_ass.chunk_sizes(4) == [2, 2]
    assert captions_ass.chunk_sizes(5) == [3, 2]
    assert captions_ass.chunk_sizes(7) == [3, 2, 2]
    assert captions_ass.chunk_sizes(10) == [3, 3, 2, 2]
    for count in range(2, 16):
        sizes = captions_ass.chunk_sizes(count)
        assert sum(sizes) == count
        assert all(2 <= size <= 3 for size in sizes)


def test_lanes_use_distinct_progressions_and_a_point_two_two_step():
    assert audio_synth.STEP_S == 0.22
    assert audio_synth.PROGRESSIONS['comedy'][0][0] == 293.66
    assert audio_synth.PROGRESSIONS['games'][1][0] == 293.66
    assert audio_synth.PROGRESSIONS['lessons'][1][0] == 174.61
    comedy = audio_synth.synthesize_music('comedy', duration_s=2.2)
    lessons = audio_synth.synthesize_music('lessons', duration_s=2.2)
    assert comedy.shape[1] == 2
    assert comedy.shape[0] == int(round(2.2 * timing.SAMPLE_RATE))
    assert not np.allclose(comedy, lessons)
    assert float(np.max(np.abs(comedy))) > 0.05


def test_sidechain_ducks_music_under_the_voice():
    sr = timing.SAMPLE_RATE
    n = sr
    music = np.ones((n, 2), dtype=np.float32) * 0.4
    voice = np.zeros(n, dtype=np.float32)
    voice[: sr // 2] = 0.8
    ducked = audio_synth.sidechain_duck(music, voice)
    loud = float(np.mean(np.abs(ducked[: sr // 2, 0])))
    quiet = float(np.mean(np.abs(ducked[sr // 2 + 4000:, 0])))
    assert loud < quiet * 0.6
    assert loud < 0.2


def test_loudnorm_filter_targets_ebu_r128():
    assert audio_synth.loudnorm_filter() == 'loudnorm=I=-14:TP=-1.5:LRA=7'
    measured = audio_synth.loudnorm_filter(measured={
        'input_i': '-20.0', 'input_tp': '-2.0', 'input_lra': '5.0',
        'input_thresh': '-30.0', 'target_offset': '0.4',
    })
    assert 'measured_I=-20.0' in measured and 'LRA=7' in measured


def test_export_command_is_h264_high_aac_and_faststart(tmp_path: Path):
    clips = [tmp_path / f's{i}.mp4' for i in range(4)]
    cmd = compositor.export_command(clips, tmp_path / 'a.m4a', 'captions.ass', tmp_path / 'out.mp4')
    joined = ' '.join(cmd)
    assert '-profile:v' in cmd and 'high' in cmd
    assert 'yuv420p' in cmd and '-crf' in cmd and '19' in cmd
    assert '+faststart' in joined
    assert '-c:a' in cmd and 'aac' in cmd and '192k' in cmd
    assert 'ass=captions.ass' in joined
    assert f'trim=end_frame={timing.FRAMES_PER_SHOT}' in joined
    assert str(timing.TOTAL_FRAMES) in cmd


def test_foundation_exports_a_20_second_vertical_master(tmp_path: Path):
    script = {
        'lane': 'comedy',
        'beats': [
            'One tiny mosquito ruins camp.',
            'He swings and misses again.',
            'The bug buzzes inside his ear.',
            'The tiniest bug always wins.',
        ],
    }
    colors = ('0xE76F51', '0x2A9D8F', '0xF4A261', '0x1D3557')
    clips = [
        compositor.write_color_clip(tmp_path / f'clip_{index}.mp4', color)
        for index, color in enumerate(colors)
    ]
    output = compositor.render_foundation(script, tmp_path / 'out', clips, offline_tts=True)
    info = compositor.probe_export(output)
    assert info['width'] == 1080
    assert info['height'] == 1920
    assert abs(info['fps'] - 30) < 0.05
    assert abs(info['duration'] - 20.13) < 0.02
    assert round(info['duration'], 2) == 20.13
    assert info['video_codec'] == 'h264'
    assert info['profile'] == 'High'
    assert info['pix_fmt'] == 'yuv420p'
    assert info['audio_codec'] == 'aac'
    assert info['sample_rate'] == 48000
    assert info['channels'] == 2
    ass = (tmp_path / 'out' / 'captions.ass').read_text(encoding='utf-8')
    assert 'MarginV' in ass or ',420,' in ass
    assert 'mosquito' in ass and 'wins' in ass
