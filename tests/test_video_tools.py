"""Video quick tools: stabilize, slow motion, resize and background removal (CLIPEX 1.0.20)."""

import io
import queue
import shutil
import subprocess

import numpy as np
import pytest

from clipper import cutout, media_env, video_tools as vt

HAS_FFMPEG = bool(media_env.find_binary('ffmpeg') and media_env.find_binary('ffprobe'))
needs_ffmpeg = pytest.mark.skipif(not HAS_FFMPEG, reason='FFmpeg is not installed')


@pytest.fixture(autouse=True)
def fresh(monkeypatch, tmp_path):
    monkeypatch.setenv('CLIPPER_DATA', str(tmp_path / 'data'))
    monkeypatch.setattr(vt, '_queue', queue.Queue())
    monkeypatch.setattr(vt, '_ensure_worker', lambda: None)
    vt._reset_for_tests()
    yield
    vt._reset_for_tests()


def make_video(path, seconds=1, size='64x48', audio=True):
    cmd = [media_env.ffmpeg_bin(), '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', f'testsrc2=size={size}:rate=10:duration={seconds}']
    if audio:
        cmd += ['-f', 'lavfi', '-i', f'sine=frequency=440:duration={seconds}', '-c:a', 'aac', '-shortest']
    cmd += ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', str(path)]
    subprocess.run(cmd, check=True)
    return path


def start(tool, options, path, owner='me'):
    with open(path, 'rb') as handle:
        return vt.create_job(owner, tool, options, path.name, handle)


# --- Settings ---

def test_options_fill_in_defaults():
    assert vt.normalize_options('stabilize', '{}') == {'strength': 'gentle'}
    assert vt.normalize_options('slow_motion', {}) == {'factor': 2, 'smooth': True, 'keep_audio': True}
    assert vt.normalize_options('slow_motion', {'factor': '4', 'smooth': 'false', 'keep_audio': 0}) == {'factor': 4, 'smooth': False, 'keep_audio': False}
    assert vt.normalize_options('resize', None) == {'aspect': '9:16', 'fit': 'blur'}
    assert vt.normalize_options('remove_background', {}) == {'background': 'transparent'}


@pytest.mark.parametrize('tool, options', [
    ('explode', {}),
    ('stabilize', {'strength': 'max'}),
    ('slow_motion', {'factor': 3}),
    ('resize', {'aspect': '3:2'}),
    ('resize', {'fit': 'stretch'}),
    ('remove_background', {'background': 'red'}),
    ('stabilize', '{not json'),
    ('stabilize', '[1, 2]'),
])
def test_bad_options_are_refused(tool, options):
    with pytest.raises(ValueError):
        vt.normalize_options(tool, options)


def test_resize_graph_for_each_fill():
    assert 'crop=1080:1920' in vt.resize_graph('9:16', 'crop')
    assert 'pad=1080:1080' in vt.resize_graph('1:1', 'bars')
    blur = vt.resize_graph('16:9', 'blur')
    assert 'gblur' in blur and 'overlay=(W-w)/2:(H-h)/2' in blur and blur.endswith('[v]')


def test_compose_frame_backgrounds():
    rgb = np.full((2, 2, 3), 200, dtype=np.uint8)
    alpha = np.array([[1.0, 0.0], [0.5, 0.0]], dtype=np.float32)
    rgba = vt.compose_frame(rgb, alpha, 'transparent')
    assert rgba.shape == (2, 2, 4) and rgba[0, 0, 3] == 255 and rgba[0, 1, 3] == 0
    green = vt.compose_frame(rgb, alpha, 'green')
    assert tuple(green[0, 1]) == (0, 177, 64) and tuple(green[0, 0]) == (200, 200, 200)
    assert tuple(vt.compose_frame(rgb, alpha, 'white')[1, 1]) == (255, 255, 255)
    assert vt.compose_frame(rgb, alpha, 'blur').shape == (2, 2, 3)


def test_download_names():
    job = {'source_name': 'My Trip (final).MOV', 'tool': 'resize', 'options': {'aspect': '4:5'}, 'output': 'x/resized-4x5.mp4'}
    assert vt.download_name(job) == 'My-Trip-final-4x5.mp4'
    job.update(tool='remove_background', options={'background': 'transparent'}, output='x/no-background.webm')
    assert vt.download_name(job) == 'My-Trip-final-no-background.webm'


# --- Uploads ---

def test_wrong_file_type_is_refused(tmp_path):
    with pytest.raises(ValueError, match='MP4'):
        vt.create_job('me', 'resize', {}, 'notes.txt', io.BytesIO(b'hello'))


@needs_ffmpeg
def test_files_that_are_not_videos_are_refused(tmp_path):
    with pytest.raises(ValueError, match='not a video'):
        vt.create_job('me', 'resize', {}, 'fake.mp4', io.BytesIO(b'not really a video'))
    assert vt.list_jobs('me') == []


@needs_ffmpeg
def test_videos_over_the_tool_limit_are_refused(monkeypatch, tmp_path):
    monkeypatch.setitem(vt.MAX_SECONDS, 'slow_motion', 1)
    clip = make_video(tmp_path / 'long.mp4', seconds=3)
    with pytest.raises(ValueError, match='up to 1 seconds'):
        start('slow_motion', {}, clip)
    assert not any((vt.work_root()).glob('*/input.mp4'))


@needs_ffmpeg
def test_each_account_can_queue_three_videos(tmp_path):
    clip = make_video(tmp_path / 'a.mp4')
    for _ in range(vt.MAX_JOBS_PER_OWNER):
        start('resize', {}, clip)
    with pytest.raises(vt.Busy):
        start('resize', {}, clip)
    start('resize', {}, clip, owner='someone-else')


def test_background_removal_needs_the_model(monkeypatch, tmp_path):
    monkeypatch.setattr(cutout, 'model_path', lambda: tmp_path / 'missing.onnx')
    with pytest.raises(RuntimeError, match='model'):
        vt.create_job('me', 'remove_background', {}, 'a.mp4', io.BytesIO(b'x'))


# --- Running jobs ---

@needs_ffmpeg
def test_resize_runs_and_only_the_owner_can_see_it(tmp_path):
    job = start('resize', {'aspect': '1:1', 'fit': 'bars'}, make_video(tmp_path / 'clip.mp4'))
    assert job['status'] == 'queued' and job['jobs_ahead'] == 0
    vt.run_job(job['id'])
    done = vt.get_job(job['id'], 'me')
    assert done['status'] == 'done' and done['progress'] == 1.0 and done['expires_at']
    assert done['output']['filename'] == 'clip-1x1.mp4'
    path, name, media_type = vt.media(job['id'], 'me')
    probe = media_env.probe_media(path)
    assert (probe['width'], probe['height'], probe['has_audio']) == (1080, 1080, True)
    assert media_type == 'video/mp4'
    assert not any(path.parent.glob('input.*'))
    with pytest.raises(PermissionError):
        vt.get_job(job['id'], 'intruder')
    assert vt.get_job(job['id'], 'intruder', is_admin=True)['id'] == job['id']
    vt.cancel(job['id'], 'me')
    with pytest.raises(KeyError):
        vt.get_job(job['id'], 'me')
    assert not path.parent.exists()


@needs_ffmpeg
def test_stabilize_and_slow_motion_run(tmp_path):
    clip = make_video(tmp_path / 'clip.mp4', seconds=2)
    steady = start('stabilize', {'strength': 'strong'}, clip)
    vt.run_job(steady['id'])
    assert vt.get_job(steady['id'], 'me')['status'] == 'done'
    slow = start('slow_motion', {'factor': 2, 'smooth': False}, clip)
    vt.run_job(slow['id'])
    path, _, _ = vt.media(slow['id'], 'me')
    assert media_env.probe_media(path)['duration'] == pytest.approx(4.0, abs=0.3)


@needs_ffmpeg
@pytest.mark.parametrize('factor,smooth', [(2, False), (2, True), (4, True)])
def test_slow_motion_keeps_final_frame_and_expected_duration(tmp_path, factor, smooth):
    # No audio stream to hide a truncated video track in the container duration.
    path = tmp_path / 'last-frame.mp4'
    subprocess.run([
        media_env.ffmpeg_bin(), '-v', 'error', '-y', '-f', 'lavfi', '-i',
        'color=red:s=64x48:r=10:d=1',
        '-vf', "drawbox=x=0:y=0:w=iw:h=ih:c=blue:t=fill:enable='gte(n,9)'",
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', str(path),
    ], check=True)
    job = start('slow_motion', {'factor':factor, 'smooth':smooth, 'keep_audio':False}, path)
    vt.run_job(job['id'])
    assert vt.get_job(job['id'], 'me')['status'] == 'done'
    out = vt.media(job['id'], 'me')[0]
    assert media_env.probe_media(out)['duration'] == pytest.approx(factor, abs=1 / vt.OUTPUT_FPS)
    frames = subprocess.run([
        media_env.ffmpeg_bin(), '-v', 'error', '-i', str(out), '-an', '-pix_fmt', 'rgb24',
        '-f', 'rawvideo', 'pipe:1',
    ], check=True, capture_output=True).stdout
    decoded = np.frombuffer(frames, dtype=np.uint8).reshape((-1, 48, 64, 3))
    assert len(decoded) == factor * vt.OUTPUT_FPS
    assert decoded[-1, 24, 32, 2] > 225 and decoded[-1, 24, 32, 0] < 30


@needs_ffmpeg
def test_ffmpeg_failures_are_reported(monkeypatch, tmp_path):
    job = start('resize', {}, make_video(tmp_path / 'clip.mp4'))
    monkeypatch.setattr(vt, 'resize_graph', lambda aspect, fit: '[0:v]nosuchfilter[v]')
    vt.run_job(job['id'])
    failed = vt.get_job(job['id'], 'me')
    assert failed['status'] == 'error' and 'FFmpeg could not process this video' in failed['error']


@needs_ffmpeg
def test_background_removal_uses_the_mask(monkeypatch, tmp_path):
    model = tmp_path / 'model.onnx'
    model.write_bytes(b'x')
    monkeypatch.setattr(cutout, 'model_path', lambda: model)

    class FakeInput:
        name = 'input_image'

    class FakeSession:
        def get_inputs(self):
            return [FakeInput()]

        def run(self, _outputs, feeds):
            plane = np.zeros((1, 1, 1024, 1024), dtype=np.float32)
            plane[..., :, :512] = 1.0  # the left half is the subject
            return [plane]

    monkeypatch.setattr(cutout, '_get_session', lambda: FakeSession())
    job = start('remove_background', {'background': 'green'}, make_video(tmp_path / 'clip.mp4', size='64x48'))
    vt.run_job(job['id'])
    done = vt.get_job(job['id'], 'me')
    assert done['status'] == 'done', done['error']
    path, name, _ = vt.media(job['id'], 'me')
    assert name == 'clip-no-background.mp4'
    frame = subprocess.run(
        [media_env.ffmpeg_bin(), '-v', 'error', '-i', str(path), '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'],
        capture_output=True, check=True,
    ).stdout
    pixels = np.frombuffer(frame, dtype=np.uint8).reshape(48, 64, 3)
    right = pixels[:, 56:].reshape(-1, 3).mean(axis=0)
    assert right[1] > 150 and right[0] < 40  # the background half became green


@needs_ffmpeg
def test_cancelling_a_waiting_job_removes_it(tmp_path):
    job = start('resize', {}, make_video(tmp_path / 'clip.mp4'))
    vt.cancel(job['id'], 'me')
    assert vt.list_jobs('me') == []
    vt.run_job(job['id'])  # the worker skips it
    assert not (vt.work_root() / job['id']).exists()


# --- Endpoints ---

@needs_ffmpeg
def test_video_tool_endpoints(monkeypatch, tmp_path):
    from fastapi.testclient import TestClient

    from clipper import api

    monkeypatch.setattr(api, 'ROOT', tmp_path)
    client, other, anonymous = TestClient(api.app), TestClient(api.app), TestClient(api.app)
    password = 'Synthetic-password-123'
    for session, email in ((client, 'tools@example.test'), (other, 'other@example.test')):
        assert session.post('/auth/register', json={'email': email, 'password': password}).status_code == 201
        assert session.post('/auth/login', json={'email': email, 'password': password}).status_code == 200

    status = client.get('/api/video-tools/status').json()
    assert status['available'] is True and status['tools']['remove_background']['max_seconds'] == 30
    clip = make_video(tmp_path / 'clip.mp4').read_bytes()
    created = client.post('/api/video-tools/jobs', data={'tool': 'resize', 'options': '{"aspect": "16:9", "fit": "crop"}'},
                          files={'video': ('clip.mp4', clip, 'video/mp4')})
    assert created.status_code == 202, created.text
    job_id = created.json()['id']
    assert client.get('/api/video-tools/jobs').json()['jobs'][0]['id'] == job_id
    assert client.get(f'/api/video-tools/jobs/{job_id}/media').status_code == 404
    vt.run_job(job_id)
    assert client.get(f'/api/video-tools/jobs/{job_id}').json()['status'] == 'done'
    media = client.get(f'/api/video-tools/jobs/{job_id}/media?download=1')
    assert media.status_code == 200 and media.headers['content-type'] == 'video/mp4'
    assert media.headers['content-disposition'] == 'attachment; filename="clip-16x9.mp4"'
    assert other.get(f'/api/video-tools/jobs/{job_id}').status_code == 403
    assert other.get('/api/video-tools/jobs').json()['jobs'] == []
    assert anonymous.get(f'/api/video-tools/jobs/{job_id}').status_code in (401, 403)
    bad = client.post('/api/video-tools/jobs', data={'tool': 'resize', 'options': '{"aspect": "2:1"}'},
                      files={'video': ('clip.mp4', clip, 'video/mp4')})
    assert bad.status_code == 422 and '9:16' in bad.json()['detail']
    assert client.delete(f'/api/video-tools/jobs/{job_id}').json() == {'ok': True}
    assert client.get(f'/api/video-tools/jobs/{job_id}').status_code == 404


def test_upload_token_is_accepted_for_video_tools_only_on_create():
    from clipper import api

    assert any('/api/video-tools/jobs'.startswith(prefix) for prefix in api._DIRECT_UPLOAD_PATH_PREFIXES)
