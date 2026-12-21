"""Real end-to-end tests for CLIPPER Native OpenMotion integration.

Uses real FFmpeg-generated videos (audio + moving visual scene), a real
multi-scene reference video, and a real transparent PNG brand logo — zero mocks
of video processing, Pillow card generation, OpenCV analysis, or FFmpeg encoding.
"""
from __future__ import annotations

import io
import json
import subprocess
import time
import zipfile
from pathlib import Path

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from clipper import api, billing, media_env


def _ff() -> str:
    return media_env.ffmpeg_bin()


def _make_source_video(dest: Path, duration_s: float = 4.0) -> Path:
    """Create a real 640x360 H.264 + AAC test video with moving bars and tone audio."""
    subprocess.run(
        [
            _ff(), '-v', 'error', '-y',
            '-f', 'lavfi', '-i', f'testsrc2=size=640x360:rate=30:duration={duration_s}',
            '-f', 'lavfi', '-i', f'sine=frequency=440:sample_rate=48000:duration={duration_s}',
            '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
            '-c:a', 'aac', '-b:a', '128k',
            str(dest),
        ],
        check=True,
        timeout=60,
    )
    return dest


def _make_reference_video(dest: Path) -> Path:
    """Create a real 4-second 9:16 multi-cut reference video (distinct vivid scenes)."""
    subprocess.run(
        [
            _ff(), '-v', 'error', '-y',
            '-f', 'lavfi', '-i', 'color=c=0x101828:s=360x640:r=30:d=1.0',
            '-f', 'lavfi', '-i', 'color=c=0x22C55E:s=360x640:r=30:d=1.0',
            '-f', 'lavfi', '-i', 'color=c=0x6366F1:s=360x640:r=30:d=1.0',
            '-f', 'lavfi', '-i', 'color=c=0xF59E0B:s=360x640:r=30:d=1.0',
            '-f', 'lavfi', '-i', 'sine=frequency=523:sample_rate=48000:duration=4.0',
            '-filter_complex', '[0:v][1:v][2:v][3:v]concat=n=4:v=1:a=0[v]',
            '-map', '[v]', '-map', '4:a',
            '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
            '-c:a', 'aac', '-b:a', '96k',
            str(dest),
        ],
        check=True,
        timeout=60,
    )
    return dest


def _make_logo_png(dest: Path) -> Path:
    img = Image.new('RGBA', (160, 160), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle([8, 8, 152, 152], radius=34, fill=(99, 102, 241, 255))
    draw.polygon([(56, 44), (118, 80), (56, 116)], fill=(255, 255, 255, 255))
    img.save(dest)
    return dest


def _wait_job(client: TestClient, job_id: str, timeout_s: float = 120.0) -> dict:
    deadline = time.time() + timeout_s
    last = {}
    while time.time() < deadline:
        r = client.get(f'/api/openmotion/jobs/{job_id}')
        assert r.status_code == 200, r.text
        last = r.json()
        if last['status'] in ('complete', 'failed', 'canceled'):
            return last
        time.sleep(0.4)
    raise AssertionError(f'OpenMotion job {job_id} timed out: {last}')


def _frame_variance(video_path: Path) -> float:
    cap = cv2.VideoCapture(str(video_path))
    samples = []
    count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    for idx in (0, max(0, count // 2), max(0, count - 2)):
        cap.set(cv2.CAP_PROP_POS_FRAMES, idx)
        ok, frame = cap.read()
        if ok and frame is not None:
            samples.append(frame.astype(np.float32))
    cap.release()
    assert len(samples) >= 2, 'Could not decode frames from rendered MP4'
    return float(np.std(np.stack(samples, axis=0)))


@pytest.fixture
def env_clients(tmp_path: Path, monkeypatch):
    data_root = tmp_path / 'data'
    data_root.mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(api, 'ROOT', data_root)
    monkeypatch.setenv('CLIPPER_ENFORCE_ENTITLEMENTS', '0')
    # Force local storage for hermetic tests (never write test blobs to live R2)
    for k in ('R2_ENDPOINT', 'R2_ACCOUNT_ID', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'):
        monkeypatch.delenv(k, raising=False)

    src_vid = _make_source_video(tmp_path / 'source.mp4', duration_s=4.0)
    ref_vid = _make_reference_video(tmp_path / 'reference.mp4')
    logo_png = _make_logo_png(tmp_path / 'logo.png')

    c1 = TestClient(api.app)
    r1 = c1.post('/auth/register', json={'email': 'om-owner@example.test', 'password': 'StrongPassword123!'})
    assert r1.status_code in (200, 201), r1.text
    l1 = c1.post('/auth/login', json={'email': 'om-owner@example.test', 'password': 'StrongPassword123!'})
    assert l1.status_code == 200, l1.text

    c2 = TestClient(api.app)
    r2 = c2.post('/auth/register', json={'email': 'om-other@example.test', 'password': 'StrongPassword456!'})
    assert r2.status_code in (200, 201), r2.text
    l2 = c2.post('/auth/login', json={'email': 'om-other@example.test', 'password': 'StrongPassword456!'})
    assert l2.status_code == 200, l2.text

    return {
        'root': data_root,
        'tmp': tmp_path,
        'src': src_vid,
        'ref': ref_vid,
        'logo': logo_png,
        'owner': c1,
        'other': c2,
    }


def test_openmotion_status_and_styles(env_clients):
    client: TestClient = env_clients['owner']
    st = client.get('/api/openmotion/status')
    assert st.status_code == 200
    body = st.json()
    assert body['ready'] is True
    assert body['external_api_required'] is False
    assert body['cost_per_render_usd'] == 0.0
    assert 'Apache-2.0' in body['license']
    assert body['styles_count'] == 4
    assert 'api_key' not in json.dumps(body).lower()

    styles = client.get('/api/openmotion/styles')
    assert styles.status_code == 200
    s_data = styles.json()
    ids = {s['id'] for s in s_data['styles']}
    assert ids == {'podcast_captions', 'social_highlights', 'business_promo', 'cinematic_storytelling'}
    plat_ids = {p['id'] for p in s_data['platforms']}
    assert {'tiktok', 'instagram_reels', 'youtube_shorts', 'linkedin', 'youtube'}.issubset(plat_ids)


def test_openmotion_upload_preview_export_reference_package_and_isolation(env_clients):
    owner: TestClient = env_clients['owner']
    other: TestClient = env_clients['other']
    tmp: Path = env_clients['tmp']

    # 1. Analyze real multi-cut reference video
    with env_clients['ref'].open('rb') as rf:
        ref_res = owner.post(
            '/api/openmotion/analyze-reference',
            files={'reference_video': ('ref.mp4', rf, 'video/mp4')},
        )
    assert ref_res.status_code == 200, ref_res.text
    ref_profile = ref_res.json()
    assert ref_profile['aspect_ratio'] == '9:16'
    assert ref_profile['cut_count'] >= 2
    assert len(ref_profile['palette']) >= 2
    assert ref_profile['primary_color'].startswith('#')
    assert ref_profile['accent_color'].startswith('#')
    assert ref_profile['recommended_style'] in {
        'podcast_captions', 'social_highlights', 'business_promo', 'cinematic_storytelling'
    }

    # 2. Direct video upload -> PREVIEW (business_promo, 9:16 vertical, brand logo + colors + intro/outro)
    with env_clients['src'].open('rb') as vf, env_clients['logo'].open('rb') as lf:
        create_prev = owner.post(
            '/api/openmotion/jobs',
            data={
                'style': 'business_promo',
                'mode': 'preview',
                'platform': 'instagram_reels',
                'aspect_ratio': '9:16',
                'resolution': '1080p',
                'brand_name': 'Acme Launch',
                'primary_color': '#0F172A',
                'accent_color': '#6366F1',
                'headline': 'Ship Faster Today',
                'subtitle': 'Automated creator video',
                'outro_cta': 'Visit acme.example',
                'include_intro': 'true',
                'include_outro': 'true',
                'captions_enabled': 'true',
                'background_music': 'true',
                'reference_profile_json': json.dumps(ref_profile),
            },
            files={
                'video': ('launch.mp4', vf, 'video/mp4'),
                'logo': ('logo.png', lf, 'image/png'),
            },
        )
    assert create_prev.status_code == 202, create_prev.text
    prev_job_id = create_prev.json()['id']
    project_id = create_prev.json()['project_id']
    assert owner.get(f'/projects/{project_id}/clips').status_code == 200

    prev_done = _wait_job(owner, prev_job_id)
    assert prev_done['status'] == 'complete', prev_done
    res = prev_done['result']
    assert res['mode'] == 'preview'
    assert res['width'] == 540 and res['height'] == 960
    assert res['duration'] > 5.5  # proves intro + outro slates were really joined!
    assert 'branded_intro_card' in res['effects_applied']
    assert 'branded_outro_cta' in res['effects_applied']
    assert any(fx.startswith('xfade(') for fx in res['effects_applied']), res['effects_applied']

    media_res = owner.get(res['preview_url'])
    assert media_res.status_code == 200
    assert len(media_res.content) > 10_000
    preview_file = tmp / 'downloaded_preview.mp4'
    preview_file.write_bytes(media_res.content)
    probe = media_env.probe_media(preview_file)
    assert probe['valid'] and probe['width'] == 540 and probe['height'] == 960 and probe['has_audio']
    assert _frame_variance(preview_file) > 15.0

    # 3. Full HD EXPORT (1080x1920 9:16) on existing Clippa project with real transcript words
    clips_file = env_clients['root'] / project_id / 'manifest.json'
    clips_file.write_text(
        json.dumps([
            {
                'start': 0.0,
                'end': 3.5,
                'score': 94,
                'rank': 1,
                'title': 'Launch Moment',
                'words': [
                    {'start': 0.2, 'end': 0.8, 'text': 'Ship'},
                    {'start': 0.9, 'end': 1.5, 'text': 'faster'},
                    {'start': 1.6, 'end': 2.2, 'text': 'with'},
                    {'start': 2.3, 'end': 3.1, 'text': 'OpenMotion'},
                ],
            }
        ]),
        encoding='utf-8',
    )

    exp_res = owner.post(
        '/api/openmotion/jobs',
        data={
            'project_id': project_id,
            'clip_index': '1',
            'style': 'podcast_captions',
            'mode': 'export',
            'platform': 'tiktok',
            'aspect_ratio': '9:16',
            'resolution': '1080p',
            'brand_name': 'Acme Podcast',
            'accent_color': '#38BDF8',
            'include_intro': 'false',
            'include_outro': 'true',
            'captions_enabled': 'true',
            'background_music': 'false',
        },
    )
    assert exp_res.status_code == 202, exp_res.text
    exp_job_id = exp_res.json()['id']
    exp_done = _wait_job(owner, exp_job_id)
    assert exp_done['status'] == 'complete', exp_done
    eres = exp_done['result']
    assert eres['mode'] == 'export'
    assert eres['width'] == 1080 and eres['height'] == 1920
    assert 'audio_waveform' in eres['effects_applied']
    assert 'animated_captions(pop)' in eres['effects_applied']

    dl = owner.get(eres['download_url'])
    assert dl.status_code == 200
    exp_file = tmp / 'downloaded_export.mp4'
    exp_file.write_bytes(dl.content)
    eprobe = media_env.probe_media(exp_file)
    assert eprobe['valid'] and eprobe['width'] == 1080 and eprobe['height'] == 1920 and eprobe['has_audio']

    # Verify export history recorded via API
    exports_list = owner.get('/api/exports').json()
    assert any(row['revision'] == exp_job_id and row['kind'] == 'openmotion' for row in exports_list)

    # 4. Verify downloadable Motion Package v0.2 .zip
    pkg_res = owner.get(eres['package_url'])
    assert pkg_res.status_code == 200
    with zipfile.ZipFile(io.BytesIO(pkg_res.content), 'r') as zf:
        names = set(zf.namelist())
        assert {'MOTION.md', 'DESIGN.md', 'motion-package.json', 'index.html'}.issubset(names)
        motion_txt = zf.read('MOTION.md').decode('utf-8')
        assert 'Acme Podcast' in motion_txt
        assert '#38BDF8' in motion_txt
        manifest = json.loads(zf.read('motion-package.json').decode('utf-8'))
        assert manifest['specVersion'] == '0.2'
        fmt = manifest['extensions']['clipper.render']['format']
        assert fmt['width'] == 1080 and fmt['height'] == 1920
        assert manifest['motion'] == 'MOTION.md'
        assert manifest['design'] == {'path': 'DESIGN.md', 'format': 'markdown'}
        assert manifest['licenseFile'] in names
        assert {entry['path'] for entry in manifest['files']} == names - {'motion-package.json'}

    # 5. Tenant isolation: second user cannot access job, media, or package
    assert other.get(f'/api/openmotion/jobs/{exp_job_id}').status_code == 403
    assert other.get(eres['preview_url']).status_code == 403
    assert other.get(eres['package_url']).status_code == 403


def test_openmotion_social_and_cinematic_styles(env_clients):
    owner: TestClient = env_clients['owner']
    for style_id, expected_fx in (
        ('social_highlights', 'dynamic_zoom'),
        ('cinematic_storytelling', 'cinematic_matte_bars'),
    ):
        with env_clients['src'].open('rb') as vf:
            cr = owner.post(
                '/api/openmotion/jobs',
                data={
                    'style': style_id,
                    'mode': 'preview',
                    'platform': 'youtube_shorts',
                    'aspect_ratio': '9:16',
                    'resolution': '1080p',
                    'brand_name': 'Clippa Test',
                    'accent_color': '#00FF00',
                    'include_intro': 'false',
                },
                files={'video': (f'{style_id}.mp4', vf, 'video/mp4')},
            )
        assert cr.status_code == 202, cr.text
        done = _wait_job(owner, cr.json()['id'])
        assert done['status'] == 'complete', done
        assert expected_fx in done['result']['effects_applied']
        assert done['result']['width'] == 540 and done['result']['height'] == 960
        if style_id == 'social_highlights':
            video = owner.get(done['result']['preview_url'])
            assert video.status_code == 200
            video_path = env_clients['tmp'] / 'progress-check.mp4'
            video_path.write_bytes(video.content)
            cap = cv2.VideoCapture(str(video_path))
            widths = []
            for second in (0.5, 3.2):
                cap.set(cv2.CAP_PROP_POS_MSEC, second * 1000)
                ok, frame = cap.read()
                assert ok
                strip = frame[-4:-1, :, :].astype(np.int16).mean(axis=0)
                green = (strip[:, 1] > 170) & (strip[:, 1] > strip[:, 0] + 45) & (strip[:, 1] > strip[:, 2] + 45)
                widths.append(int(green.sum()))
            cap.release()
            assert widths[1] > widths[0] + 150, widths


def test_openmotion_export_resolution_is_normalized_and_authorized(env_clients, monkeypatch):
    owner = env_clients['owner']
    seen = []

    def reject(account, resolution):
        seen.append(resolution)
        raise api.HTTPException(403, 'Resolution not allowed')

    monkeypatch.setattr(api.auth, 'enforce_resolution', reject)
    response = owner.post('/api/openmotion/jobs', data={'mode': 'export', 'resolution': ' 4K '})
    assert response.status_code == 403
    assert seen == ['4k']
    response = owner.post('/api/openmotion/jobs', data={'mode': 'export', 'resolution': '8k'})
    assert response.status_code == 422
    assert seen == ['4k']


def test_openmotion_history_filters_before_limit(tmp_path, monkeypatch):
    from clipper import queue_worker
    monkeypatch.setattr(queue_worker, '_redis_client', lambda: None)
    path = tmp_path / 'queue.sqlite'
    expected = queue_worker.enqueue_job(path, owner='owner', job_type='openmotion_preview')
    for _ in range(5):
        queue_worker.enqueue_job(path, owner='owner', job_type='clip_project', plan='business')
    queue_worker.enqueue_job(path, owner='other', job_type='openmotion_export', plan='business')
    result = queue_worker.list_jobs(path, owner='owner', job_type_prefix='openmotion_', limit=1)
    assert [job['id'] for job in result] == [expected['id']]


def test_short_clip_transition_duration_uses_actual_overlap():
    from clipper import openmotion
    plan = openmotion.compile_motion_plan(style_id='business_promo', clip={'start': 0, 'end': 0.6}, source_duration=0.6, include_intro=True, include_outro=True)
    durations = [plan['intro_duration_s'], plan['body_duration_s'], plan['outro_duration_s']]
    schedule, expected = openmotion._transition_schedule(durations, openmotion.XFADE_DURATION_S)
    assert schedule[0][1] == pytest.approx(0.252)
    assert plan['total_duration_s'] == pytest.approx(expected, abs=0.001)


def test_openmotion_recovery_uses_saved_render_inputs(tmp_path, monkeypatch):
    monkeypatch.setattr(api, 'ROOT', tmp_path)
    submitted = []
    monkeypatch.setattr(api.pool, 'submit', lambda *args: submitted.append(args))
    pid, jid = 'a' * 32, 'b' * 32
    assets = tmp_path / pid / f'openmotion-{jid}-assets'
    assets.mkdir(parents=True)
    (assets / 'logo.png').write_bytes(b'logo')
    params = {'style': 'business_promo', 'resolution': '1080p', 'clip_index': 2, 'brand_name': 'Test'}
    item = {'id': jid, 'owner': 'owner', 'project_id': pid, 'payload': {'render_params': params, 'logo_filename': 'logo.png'}}
    api._submit_openmotion_job(item)
    assert submitted[0][1:6] == (jid, 'owner', pid, 2, params)
    assert submitted[0][6] == str(assets / 'logo.png')
    item['payload']['logo_filename'] = '../other.png'
    with pytest.raises(ValueError):
        api._submit_openmotion_job(item)


def test_retry_submits_openmotion_only_after_failure(tmp_path, monkeypatch):
    from clipper import queue_worker
    path = tmp_path / 'queue.sqlite'
    monkeypatch.setattr(api, 'db_path', lambda: path)
    monkeypatch.setattr(queue_worker, '_redis_client', lambda: None)
    submitted = []
    monkeypatch.setattr(api.pool, 'submit', lambda *args: submitted.append(args))
    pid, jid = 'c' * 32, 'd' * 32
    params = {'style': 'social_highlights', 'mode': 'preview', 'clip_index': 0, 'resolution': '1080p'}
    queue_worker.enqueue_job(path, owner='owner', project_id=pid, job_id=jid, job_type='openmotion_preview', payload={'render_params': params})
    account = {'id': 'owner', 'role': 'user'}
    api.api_retry_job(jid, account)
    assert submitted == []  # A queued job must not be submitted twice.
    queue_worker.mark_failed(path, jid, 'render failed')
    api.api_retry_job(jid, account)
    assert len(submitted) == 1
    assert submitted[0][1:6] == (jid, 'owner', pid, 0, params)
    queue_worker.mark_complete(path, jid)
    api.api_retry_job(jid, account)
    assert len(submitted) == 1  # A completed job must not be started again.


def test_concurrent_retries_only_queue_once(tmp_path, monkeypatch):
    from concurrent.futures import ThreadPoolExecutor
    from clipper import queue_worker
    monkeypatch.setattr(queue_worker, '_redis_client', lambda: None)
    path = tmp_path / 'queue.sqlite'
    job = queue_worker.enqueue_job(path, owner='owner', job_type='openmotion_preview')
    queue_worker.mark_failed(path, job['id'], 'render failed')
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: queue_worker.retry_job(path, job['id'], owner='owner'), range(2)))
    assert sum(bool(result['_retry_queued']) for result in results) == 1
    assert all(result['status'] == 'queued' for result in results)
