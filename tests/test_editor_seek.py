"""Silence/filler-cut renders must seek to the clip instead of decoding from 0:00."""
from pathlib import Path
from unittest.mock import patch

from clipper import editor, media_env


def _render_cmd(tmp_path, clip_start, keep_segments, *, has_audio=True):
    captured = {}

    def fake_encode(build_cmd, *, cwd, timeout, prefer_gpu):
        captured['cmd'] = build_cmd(False)
        return 'libx264'

    clip = {
        'start': clip_start,
        'end': clip_start + 30.0,
        'ratio': '9:16',
        'words': [],
        'brand': {},
    }
    with patch.object(media_env, 'run_ffmpeg_encode', side_effect=fake_encode), \
            patch.object(media_env, 'has_audio_stream', return_value=has_audio), \
            patch.object(media_env, 'ffmpeg_bin', return_value='ffmpeg'), \
            patch.object(editor, 'resolve_logo_asset', return_value=None):
        editor._export_with_cuts(
            tmp_path / 'source.mp4', clip, tmp_path / 'out.mp4', 1080, 1920,
            keep_segments, [], None, None, None,
        )
    return captured['cmd']


def test_cut_render_seeks_before_source_input(tmp_path: Path):
    cmd = _render_cmd(tmp_path, 1200.0, [(0.0, 4.0), (6.5, 30.0)])

    src = cmd.index('-i')
    assert '-ss' in cmd[:src], 'clip start must be an input seek, placed before -i'
    assert float(cmd[cmd.index('-ss') + 1]) == 1200.0
    assert '-t' in cmd[:src], 'decode must stop at the end of the last kept segment'
    assert float(cmd[cmd.index('-t') + 1]) == 30.0


def test_cut_render_trims_relative_to_the_seek_point(tmp_path: Path):
    cmd = _render_cmd(tmp_path, 1200.0, [(0.0, 4.0), (6.5, 30.0)])
    fc = cmd[cmd.index('-filter_complex') + 1]

    assert 'trim=start=0.0:end=4.0' in fc
    assert 'trim=start=6.5:end=30.0' in fc
    assert 'atrim=start=6.5:end=30.0' in fc
    assert '1200' not in fc, 'absolute source times would trim past the seeked input'


def test_cut_render_without_audio_still_seeks(tmp_path: Path):
    cmd = _render_cmd(tmp_path, 90.0, [(1.0, 10.0)], has_audio=False)
    src = cmd.index('-i')

    assert float(cmd[cmd.index('-ss') + 1]) == 90.0
    assert cmd.index('-ss') < src
    assert 'atrim' not in cmd[cmd.index('-filter_complex') + 1]
