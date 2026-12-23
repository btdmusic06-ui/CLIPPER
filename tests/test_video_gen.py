"""Tests for local AI Video Generation API, auth, validation, cancellation, and Editor handoff."""
from __future__ import annotations

import io
import json
import subprocess
import sys
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from clipper import api, auth, media_env, video_gen


def _register_and_login(client: TestClient, email: str, password: str = 'SuperSecurePass123!') -> dict:
    r = client.post('/auth/register', json={'email': email, 'password': password, 'display_name': 'VG Tester'})
    assert r.status_code == 201, r.text
    r2 = client.post('/auth/login', json={'email': email, 'password': password})
    assert r2.status_code == 200, r2.text
    return r2.json()


def _make_sample_video(path: Path, duration: float = 2.0) -> None:
    ff = media_env.ffmpeg_bin()
    subprocess.run(
        [
            ff, '-v', 'error', '-y',
            '-f', 'lavfi', '-i', f'color=c=navy:size=320x480:rate=24:duration={duration}',
            '-c:v', 'libx264', '-pix_fmt', 'yuv420p', str(path),
        ],
        check=True,
        timeout=30,
    )


def _make_png_bytes(color: tuple[int, int, int] = (200, 40, 40)) -> bytes:
    buf = io.BytesIO()
    Image.new('RGB', (128, 128), color=color).save(buf, format='PNG')
    return buf.getvalue()


@pytest.fixture()
def vg_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    old_root = api.ROOT
    api.ROOT = tmp_path / 'data'
    api.ROOT.mkdir(parents=True, exist_ok=True)
    auth.auth_rate_limiter.reset()
    video_gen._RECOVERED_DBS.clear()
    monkeypatch.setenv('CLIPPER_AUTH_RATELIMIT', '0')
    monkeypatch.setenv('CLIPPER_ENFORCE_ENTITLEMENTS', '0')
    monkeypatch.setattr(video_gen, 'probe_video_gen', lambda refresh=False: {
        'available': True,
        'ready': True,
        'model_id': video_gen.DEFAULT_MODEL_ID,
        'model_name': video_gen.DEFAULT_MODEL_NAME,
        'license': video_gen.DEFAULT_MODEL_LICENSE,
        'supported_modes': list(video_gen.SUPPORTED_MODES),
        'aspect_ratios': [{'id': k, 'width': v[0], 'height': v[1]} for k, v in video_gen.ASPECT_DIMS.items()],
        'durations': [{'seconds': k, 'frames': v, 'fps': 24} for k, v in video_gen.DURATION_FRAMES.items()],
        'qualities': [{'id': k, 'steps': v, 'label': k.title()} for k, v in video_gen.QUALITY_STEPS.items()],
        'styles': video_gen.STYLE_PRESETS,
        'supports_reference_image': True,
        'limitations': video_gen.MODEL_LIMITATIONS,
        'reason': None,
    })
    yield tmp_path
    api.ROOT = old_root


def _wait_for_status(client: TestClient, job_id: str, targets: set[str], timeout: float = 15.0) -> dict:
    deadline = time.monotonic() + timeout
    last = {}
    while time.monotonic() < deadline:
        r = client.get(f'/api/video-gen/jobs/{job_id}')
        assert r.status_code == 200, r.text
        last = r.json()
        if last['status'] in targets:
            return last
        time.sleep(0.1)
    raise AssertionError(f'Job {job_id} did not reach {targets}; last={last}')


def test_video_gen_requires_authentication():
    client = TestClient(api.app)
    assert client.get('/api/video-gen/status').status_code == 401
    assert client.get('/api/video-gen/jobs').status_code == 401
    assert client.post('/api/video-gen/jobs', data={'mode': 'text_to_video', 'prompt': 'hi'}).status_code == 401
    assert client.get('/api/video-gen/jobs/abc').status_code == 401
    assert client.post('/api/video-gen/jobs/abc/cancel').status_code == 401
    assert client.get('/api/video-gen/jobs/abc/media').status_code == 401
    assert client.post('/api/video-gen/jobs/abc/open-in-editor').status_code == 401
    assert client.delete('/api/video-gen/jobs/abc').status_code == 401


def test_video_gen_upload_and_param_validation(vg_env: Path):
    client = TestClient(api.app)
    _register_and_login(client, 'alice@example.com')

    # live_transition without video
    r = client.post('/api/video-gen/jobs', data={'mode': 'live_transition', 'prompt': 'action scene'})
    assert r.status_code == 422

    # bad mode
    r = client.post('/api/video-gen/jobs', data={'mode': 'magic_portal', 'prompt': 'action'})
    assert r.status_code == 422

    # bad aspect ratio
    r = client.post('/api/video-gen/jobs', data={'mode': 'text_to_video', 'prompt': 'action', 'aspect_ratio': '21:9'})
    assert r.status_code == 422

    # bad duration
    r = client.post('/api/video-gen/jobs', data={'mode': 'text_to_video', 'prompt': 'action', 'duration_s': '30'})
    assert r.status_code == 422

    # corrupt reference image
    r = client.post(
        '/api/video-gen/jobs',
        data={'mode': 'text_to_video', 'prompt': 'action scene'},
        files={'reference_image': ('bad.png', b'not-an-image', 'image/png')},
    )
    assert r.status_code == 422

    # unsupported video extension
    r = client.post(
        '/api/video-gen/jobs',
        data={'mode': 'video_to_video', 'prompt': 'restyle'},
        files={'media': ('clip.avi', b'fake-video', 'video/x-msvideo')},
    )
    assert r.status_code == 422


def test_video_gen_cancellation_isolation_and_error_handling(vg_env: Path, monkeypatch: pytest.MonkeyPatch):
    cancel_worker = vg_env / 'cancel_worker.py'
    cancel_worker.write_text(
        (
            'import json, sys, time\n'
            'print(json.dumps({"type":"progress","stage":"denoising","progress":40,"step":4,"total_steps":10,"message":"Step 4/10"}), flush=True)\n'
            'time.sleep(30)\n'
        ),
        encoding='utf-8',
    )
    monkeypatch.setattr(video_gen, 'worker_python', lambda: Path(sys.executable))
    monkeypatch.setattr(video_gen, 'worker_script_path', lambda: cancel_worker)

    alice = TestClient(api.app)
    bob = TestClient(api.app)
    _register_and_login(alice, 'alice@example.com')
    _register_and_login(bob, 'bob@example.com')

    created = alice.post(
        '/api/video-gen/jobs',
        data={'mode': 'text_to_video', 'prompt': 'hero jumping', 'aspect_ratio': '9:16', 'duration_s': '2'},
        files={'reference_image': ('ref.png', _make_png_bytes(), 'image/png')},
    )
    assert created.status_code == 202, created.text
    job_id = created.json()['id']

    # Wait until running at step 4/10
    deadline = time.monotonic() + 8.0
    while time.monotonic() < deadline:
        cur = alice.get(f'/api/video-gen/jobs/{job_id}').json()
        if cur['status'] == 'running' and cur['progress'] >= 40:
            break
        time.sleep(0.08)

    # Cross-user isolation: Bob cannot see/cancel/delete/stream Alice's job
    assert bob.get(f'/api/video-gen/jobs/{job_id}').status_code == 404
    assert bob.post(f'/api/video-gen/jobs/{job_id}/cancel').status_code == 404
    assert bob.delete(f'/api/video-gen/jobs/{job_id}').status_code == 404
    assert bob.get(f'/api/video-gen/jobs/{job_id}/media').status_code == 404
    assert bob.post(f'/api/video-gen/jobs/{job_id}/open-in-editor').status_code == 404

    # Cannot delete while running
    assert alice.delete(f'/api/video-gen/jobs/{job_id}').status_code == 409

    # Cancel active subprocess cleanly
    cancelled = alice.post(f'/api/video-gen/jobs/{job_id}/cancel')
    assert cancelled.status_code == 200, cancelled.text
    assert cancelled.json()['status'] == 'cancelled'

    # Error translation check (CUDA OOM)
    oom_worker = vg_env / 'oom_worker.py'
    oom_worker.write_text(
        (
            'import json, sys\n'
            'print(json.dumps({"type":"error","code":"oom","message":"CUDA out of memory"}), flush=True)\n'
            'sys.exit(1)\n'
        ),
        encoding='utf-8',
    )
    monkeypatch.setattr(video_gen, 'worker_script_path', lambda: oom_worker)
    r2 = alice.post('/api/video-gen/jobs', data={'mode': 'text_to_video', 'prompt': 'big scene'})
    assert r2.status_code == 202
    failed = _wait_for_status(alice, r2.json()['id'], {'failed'})
    assert 'VRAM' in (failed['error'] or '')


def _crashing_worker(path: Path, crashes: int, sample_mp4: Path | None = None) -> Path:
    """A fake worker that crashes natively (like torch_cpu.dll's access violation) on its first `crashes` runs."""
    done = (
        f'    shutil.copy2({str(sample_mp4)!r}, cfg["output_path"])\n'
        '    print(json.dumps({"type":"done","output":cfg["output_path"],"width":320,"height":480,"duration":2.0,"seed":1}), flush=True)\n'
        if sample_mp4
        else ''
    )
    path.write_text(
        (
            'import argparse, json, os, shutil, signal, sys\n'
            'from pathlib import Path\n'
            'ap = argparse.ArgumentParser(); ap.add_argument("--config", required=True); args = ap.parse_args()\n'
            'cfg = json.loads(Path(args.config).read_text(encoding="utf-8"))\n'
            'counter = Path(cfg["job_dir"]) / "attempts.txt"\n'
            'n = int(counter.read_text()) + 1 if counter.exists() else 1\n'
            'counter.write_text(str(n))\n'
            'print(json.dumps({"type":"progress","stage":"loading_model","progress":28,"message":"Loading LTX-Video 2B transformer & VAE with CPU offload…"}), flush=True)\n'
            'print("Loading pipeline components...: 0%|          | 0/3 [00:00<?, ?it/s]", file=sys.stderr, flush=True)\n'
            f'if n <= {crashes}:\n'
            '    if os.name == "nt":\n'
            '        os._exit(-1073741819)  # 0xC0000005 access violation\n'
            '    os.kill(os.getpid(), signal.SIGSEGV)\n'
            'else:\n'
            f'{done or "    pass\n"}'
        ),
        encoding='utf-8',
    )
    return path


def test_video_gen_retries_once_after_native_worker_crash(vg_env: Path, monkeypatch: pytest.MonkeyPatch):
    sample_mp4 = vg_env / 'worker_out.mp4'
    _make_sample_video(sample_mp4, duration=2.0)
    worker = _crashing_worker(vg_env / 'crash_once.py', crashes=1, sample_mp4=sample_mp4)
    monkeypatch.setattr(video_gen, 'worker_python', lambda: Path(sys.executable))
    monkeypatch.setattr(video_gen, 'worker_script_path', lambda: worker)

    alice = TestClient(api.app)
    _register_and_login(alice, 'alice@example.com')
    r = alice.post('/api/video-gen/jobs', data={'mode': 'text_to_video', 'prompt': 'ink sprint'})
    assert r.status_code == 202, r.text
    job_id = r.json()['id']

    done = _wait_for_status(alice, job_id, {'complete', 'failed'})
    assert done['status'] == 'complete', done['error']
    assert (video_gen._job_dir(api.ROOT, job_id) / 'attempts.txt').read_text() == '2'


def test_video_gen_reports_a_repeated_native_crash_clearly(vg_env: Path, monkeypatch: pytest.MonkeyPatch):
    worker = _crashing_worker(vg_env / 'crash_always.py', crashes=99)
    monkeypatch.setattr(video_gen, 'worker_python', lambda: Path(sys.executable))
    monkeypatch.setattr(video_gen, 'worker_script_path', lambda: worker)

    alice = TestClient(api.app)
    _register_and_login(alice, 'alice@example.com')
    r = alice.post('/api/video-gen/jobs', data={'mode': 'text_to_video', 'prompt': 'ink sprint'})
    job_id = r.json()['id']

    failed = _wait_for_status(alice, job_id, {'failed'})
    error = failed['error'] or ''
    assert 'crashed' in error
    assert 'loading LTX-Video 2B transformer' in error
    assert '0%|' not in error  # never the tqdm progress bar
    assert (video_gen._job_dir(api.ROOT, job_id) / 'attempts.txt').read_text() == str(video_gen.CRASH_RETRIES + 1)


def test_video_gen_ignores_progress_bars_when_picking_an_error_line():
    bar = 'Loading pipeline components...: 0%|          | 0/3 [00:00<?, ?it/s]'
    assert video_gen._last_real_stderr([bar]) is None
    assert video_gen._last_real_stderr(['RuntimeError: boom', bar]) == 'RuntimeError: boom'
    assert video_gen._is_native_crash(3221225477)  # 0xC0000005
    assert video_gen._is_native_crash(-11)  # SIGSEGV
    assert not video_gen._is_native_crash(1)


def test_video_gen_open_in_editor_full_handoff(vg_env: Path, monkeypatch: pytest.MonkeyPatch):
    sample_mp4 = vg_env / 'worker_out.mp4'
    _make_sample_video(sample_mp4, duration=2.0)

    ok_worker = vg_env / 'ok_worker.py'
    ok_worker.write_text(
        (
            'import argparse, json, shutil\n'
            'from pathlib import Path\n'
            'ap = argparse.ArgumentParser()\n'
            'ap.add_argument("--config", required=True)\n'
            'args = ap.parse_args()\n'
            'cfg = json.loads(Path(args.config).read_text(encoding="utf-8"))\n'
            'print(json.dumps({"type":"progress","stage":"denoising","progress":50,"step":10,"total_steps":20,"message":"Denoising"}), flush=True)\n'
            f'shutil.copy2({str(sample_mp4)!r}, cfg["output_path"])\n'
            f'shutil.copy2({str(sample_mp4)!r}, cfg["ai_segment_path"])\n'
            'from PIL import Image\n'
            'Image.new("RGB", (320, 480), (20, 20, 30)).save(cfg["poster_path"], "JPEG")\n'
            'print(json.dumps({"type":"done","output":cfg["output_path"],"ai_segment":cfg["ai_segment_path"],"poster":cfg["poster_path"],"width":320,"height":480,"duration":2.0,"fps":24,"seed":cfg["seed"],"peak_vram_mb":5120.5}), flush=True)\n'
        ),
        encoding='utf-8',
    )
    monkeypatch.setattr(video_gen, 'worker_python', lambda: Path(sys.executable))
    monkeypatch.setattr(video_gen, 'worker_script_path', lambda: ok_worker)

    alice = TestClient(api.app)
    _register_and_login(alice, 'alice@example.com')

    src_mp4 = vg_env / 'input.mp4'
    _make_sample_video(src_mp4, duration=2.5)
    created = alice.post(
        '/api/video-gen/jobs',
        data={'mode': 'live_transition', 'prompt': 'anime ink jump', 'style': 'anime_ink_wash', 'duration_s': '2'},
        files={'media': ('input.mp4', src_mp4.read_bytes(), 'video/mp4')},
    )
    assert created.status_code == 202, created.text
    job_id = created.json()['id']

    done = _wait_for_status(alice, job_id, {'complete'})
    assert done['width'] == 320
    assert done['height'] == 480
    assert done['peak_vram_mb'] == 5120.5
    assert done['output_url'] == f'/api/video-gen/jobs/{job_id}/media'

    # Stream output & poster
    assert alice.get(f'/api/video-gen/jobs/{job_id}/media').status_code == 200
    assert alice.get(f'/api/video-gen/jobs/{job_id}/media?variant=poster').status_code == 200

    # Promote into Clippa Editor project (idempotent)
    promo1 = alice.post(f'/api/video-gen/jobs/{job_id}/open-in-editor')
    assert promo1.status_code == 200, promo1.text
    pid = promo1.json()['project_id']
    promo2 = alice.post(f'/api/video-gen/jobs/{job_id}/open-in-editor')
    assert promo2.status_code == 200
    assert promo2.json()['project_id'] == pid
    assert promo2.json()['reused'] is True

    # Clippa project & Editor download/edit endpoints work cleanly on the promoted clip
    assert alice.get(f'/projects/{pid}').status_code == 200
    clips = alice.get(f'/projects/{pid}/clips').json()
    assert len(clips) == 1
    assert alice.get(f'/projects/{pid}/clips/1/download').status_code == 200

    edit_res = alice.post(
        f'/projects/{pid}/clips/1/edits',
        json={'start': 0.0, 'end': 1.5, 'ratio': '9:16'},
    )
    assert edit_res.status_code == 200, edit_res.text

    # Delete job cleanly (promoted project persists independently in ROOT)
    assert alice.delete(f'/api/video-gen/jobs/{job_id}').status_code == 200
    assert alice.get(f'/projects/{pid}').status_code == 200
