import subprocess
from unittest.mock import patch

import pytest

from clipper import api, media_env, vision


def test_piecewise_linear_expr_handles_long_clips_within_windows_cmdline_limit():
    # 800 samples (~6.6 minutes at 0.5s intervals) previously exceeded Windows 32KB CreateProcess limit
    pts = [(i * 0.5, 400.0 + (i % 7) * 80.0) for i in range(800)]
    expr = vision.piecewise_linear_expr(pts)
    assert len(expr) < 20000
    # Balanced tree nesting depth should stay shallow (<= 10)
    depth = 0
    max_depth = 0
    for ch in expr:
        if ch == '(':
            depth += 1
            max_depth = max(max_depth, depth)
        elif ch == ')':
            depth -= 1
    assert max_depth <= 12
    assert vision.piecewise_linear_expr([]) == '0'


def test_public_error_message_sanitizes_ffmpeg_and_windows_paths():
    raw_cmd = [
        r'F:\CLIPPER\bin\ffmpeg.exe',
        '-hide_banner',
        '-i',
        r'F:\CLIPPER\data\99ad5779df91427698250e8c9a2d9037\source.mp4',
        'clip-1.mp4',
    ]
    exc = subprocess.CalledProcessError(1, raw_cmd, stderr='Error parsing expression')
    msg = api._public_error_message(exc, context='project_processing')
    assert msg == 'Video processing failed while rendering clips. Please try again.'
    assert 'F:\\' not in msg
    assert 'ffmpeg' not in msg.lower()
    assert '99ad5779' not in msg

    timeout_exc = subprocess.TimeoutExpired(raw_cmd, 300)
    tmsg = api._public_error_message(timeout_exc, context='project_processing')
    assert 'timed out' in tmsg.lower()
    assert 'ffmpeg' not in tmsg.lower()

    # Clean user-facing ValueError stays readable
    clean = api._public_error_message(ValueError('No speech detected in video'), context='project_processing')
    assert clean == 'Processing failed: No speech detected in video'


def test_sanitize_error_text_hides_stored_paths_for_regular_users():
    leaked = (
        "Processing failed: Command '['F:\\CLIPPER\\bin\\ffmpeg.exe', '-i', "
        "'F:\\CLIPPER\\data\\99ad5779\\source.mp4']'"
    )
    sanitized = api._sanitize_error_text(leaked, is_admin=False)
    assert sanitized == 'Video processing failed while rendering clips. Please try again.'
    assert 'ffmpeg' not in sanitized.lower()
    assert 'F:\\' not in sanitized
    # Admins can still inspect diagnostic text
    assert api._sanitize_error_text(leaked, is_admin=True) == leaked


def test_sanitize_job_for_user_redacts_error_and_logs():
    raw_job = {
        'id': 'job1',
        'status': 'failed',
        'error': r"Processing failed: Command '['F:\CLIPPER\bin\ffmpeg.exe']'",
        'logs': [
            {'step': 'rendering_clips', 'message': 'Tracking & rendering clip 1/1'},
            {'step': 'failed', 'message': r"Failed: Processing failed: Command '['F:\CLIPPER\bin\ffmpeg.exe']'"},
        ],
    }
    safe = api._sanitize_job_for_user(raw_job, is_admin=False)
    assert 'ffmpeg' not in safe['error'].lower()
    assert safe['logs'][0]['message'] == 'Tracking & rendering clip 1/1'
    assert 'ffmpeg' not in safe['logs'][1]['message'].lower()


def test_run_ffmpeg_encode_captures_cpu_stderr_on_failure(tmp_path):
    class FakeResult:
        def __init__(self, rc, stderr=''):
            self.returncode = rc
            self.stdout = ''
            self.stderr = stderr

    calls = []

    def fake_run(cmd, **kwargs):
        calls.append((cmd, kwargs))
        return FakeResult(1, stderr='synthetic ffmpeg failure')

    with patch.object(media_env, 'should_use_gpu', return_value=True),          patch.object(media_env.subprocess, 'run', side_effect=fake_run):
        with pytest.raises(subprocess.CalledProcessError) as exc_info:
            media_env.run_ffmpeg_encode(lambda gpu: ['ffmpeg', 'gpu' if gpu else 'cpu'], cwd=tmp_path)
    assert len(calls) == 2
    assert calls[1][1].get('capture_output') is True
    assert exc_info.value.stderr == 'synthetic ffmpeg failure'
