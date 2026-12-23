"""End-to-end integration tests for CLIPPER Wave A (7 backend features).
Uses real FFmpeg, OpenCV, Pillow, SQLite FTS5, and a local HTTP webhook receiver.
"""
from __future__ import annotations

import hashlib
import hmac
import http.server
import io
import json
import os
import subprocess
import threading
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from clipper import accounts, api, api_keys, branding, media_env


def _make_test_video(path: Path, *, duration: float = 5.0, color_a: str = 'navy', color_b: str = 'white') -> None:
    """Generate a real MP4 with scene change, motion, and sine audio via FFmpeg."""
    ff = media_env.ffmpeg_bin()
    half = max(1.0, duration / 2.0)
    cmd = [
        ff, '-v', 'error', '-y',
        '-f', 'lavfi', '-i', f'testsrc=size=320x240:rate=15:duration={half}',
        '-f', 'lavfi', '-i', f'color=c={color_b}:size=320x240:rate=15:duration={duration - half}',
        '-f', 'lavfi', '-i', f'sine=frequency=440:sample_rate=48000:duration={duration}',
        '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[v]',
        '-map', '[v]', '-map', '2:a',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '128k',
        '-shortest', str(path),
    ]
    subprocess.run(cmd, check=True, timeout=60)


def _make_tiny_broll_mp4(path: Path, duration: float = 2.0) -> None:
    ff = media_env.ffmpeg_bin()
    cmd = [
        ff, '-v', 'error', '-y',
        '-f', 'lavfi', '-i', f'color=c=green:size=320x240:rate=15:duration={duration}',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', str(path),
    ]
    subprocess.run(cmd, check=True, timeout=30)


def _make_png_bytes(color=(220, 40, 120), size=(200, 120)) -> bytes:
    buf = io.BytesIO()
    Image.new('RGB', size, color).save(buf, format='PNG')
    return buf.getvalue()


def _register_and_login(client: TestClient, email: str, password: str = 'SuperSecurePass123!') -> dict:
    r = client.post('/auth/register', json={'email': email, 'password': password})
    assert r.status_code == 201, r.text
    r2 = client.post('/auth/login', json={'email': email, 'password': password})
    assert r2.status_code == 200, r2.text
    return r2.json()


def _create_completed_project(client: TestClient, video_path: Path, words: list[dict], query: str = 'startup') -> str:
    with video_path.open('rb') as fh:
        r = client.post(
            '/projects',
            files={'video': (video_path.name, fh, 'video/mp4')},
            data={'transcript': json.dumps(words), 'query': query, 'target_length': 'short'},
        )
    assert r.status_code == 202, r.text
    pid = r.json()['id']
    deadline = time.time() + 30.0
    while time.time() < deadline:
        st = client.get(f'/projects/{pid}')
        assert st.status_code == 200
        status = st.json()['status']
        if status == 'complete':
            return pid
        if status == 'failed':
            pytest.fail(f'Project processing failed: {st.json()}')
        time.sleep(0.15)
    pytest.fail('Timed out waiting for project completion')


@pytest.fixture()
def env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    old_root = api.ROOT
    api.ROOT = tmp_path / 'data'
    api.ROOT.mkdir(parents=True, exist_ok=True)
    api_keys.rate_limiter.reset()
    monkeypatch.setenv('CLIPPER_ALLOW_LOCAL_WEBHOOKS', '1')
    monkeypatch.setenv('CLIPPER_ENFORCE_ENTITLEMENTS', '0')
    monkeypatch.setenv('CLIPPER_RATE_LIMIT', '100')
    media_env._CAP_CACHE = None

    vid = tmp_path / 'sample.mp4'
    _make_test_video(vid, duration=5.0)
    broll_vid = tmp_path / 'office_broll.mp4'
    _make_tiny_broll_mp4(broll_vid, duration=2.0)

    words = [
        {'start': 0.1, 'end': 0.6, 'text': 'Welcome'},
        {'start': 0.6, 'end': 1.2, 'text': 'to'},
        {'start': 1.2, 'end': 1.8, 'text': 'our'},
        {'start': 1.8, 'end': 2.5, 'text': 'startup'},
        {'start': 2.5, 'end': 3.2, 'text': 'office'},
        {'start': 3.2, 'end': 3.9, 'text': 'rocket'},
        {'start': 3.9, 'end': 4.6, 'text': 'launch!'},
    ]

    try:
        yield {'root': api.ROOT, 'video': vid, 'broll_vid': broll_vid, 'words': words, 'tmp': tmp_path}
    finally:
        api.ROOT = old_root
        api_keys.rate_limiter.reset()


def test_capabilities_reports_wave_a_ready(env):
    client = TestClient(api.app)
    r = client.get('/api/capabilities?refresh=1')
    assert r.status_code == 200
    data = r.json()
    wave_a = data['wave_a']
    for key in ('api', 'thumbnail_generator', 'ai_broll', 'animated_captions', 'enhance_speech', 'clipanything', 'catalog_search'):
        assert wave_a[key] == 'ready', f'{key} not ready: {wave_a}'
    assert set(data['features']['caption_presets']) == {
        'karaoke', 'clean', 'bold', 'pop', 'bounce', 'box-highlight',
        'neon-glow', 'cinema', 'viral-punch', 'glass-pill',
        'editorial-serif', 'retro-vhs', 'brutalist', 'underline-accent',
    }


def test_api_keys_bearer_scopes_ratelimit_and_webhooks(env, monkeypatch):
    client = TestClient(api.app)
    _register_and_login(client, 'apiuser@example.com')

    # Create full-scope key & read-only key
    k_resp = client.post('/api/keys', json={'name': 'CI Key', 'scopes': ['read', 'write']})
    assert k_resp.status_code == 201, k_resp.text
    key_data = k_resp.json()
    raw_key = key_data['key']
    key_id = key_data['id']
    assert raw_key.startswith('clp_')

    ro_resp = client.post('/api/keys', json={'name': 'RO Key', 'scopes': ['read']})
    assert ro_resp.status_code == 201
    ro_key = ro_resp.json()['key']

    listed = client.get('/api/keys')
    assert listed.status_code == 200
    assert len(listed.json()['keys']) == 2
    assert 'key' not in listed.json()['keys'][0]  # Raw key never returned again

    # Bearer auth without cookies
    bearer_client = TestClient(api.app)
    me = bearer_client.get('/auth/me', headers={'Authorization': f'Bearer {raw_key}'})
    assert me.status_code == 200
    assert me.json()['email'] == 'apiuser@example.com'
    assert 'X-RateLimit-Limit' in me.headers
    assert 'X-RateLimit-Remaining' in me.headers

    # Read-only key cannot POST
    denied = bearer_client.post('/api/keys', json={'name': 'Nope'}, headers={'Authorization': f'Bearer {ro_key}'})
    assert denied.status_code == 403

    # Sliding-window 429 test
    monkeypatch.setenv('CLIPPER_RATE_LIMIT', '2')
    api_keys.rate_limiter.reset()
    h = {'Authorization': f'Bearer {raw_key}'}
    assert bearer_client.get('/auth/me', headers=h).status_code == 200
    r2 = bearer_client.get('/auth/me', headers=h)
    assert r2.status_code == 200
    assert r2.headers['X-RateLimit-Remaining'] == '0'
    r3 = bearer_client.get('/auth/me', headers=h)
    assert r3.status_code == 429
    assert r3.headers['X-RateLimit-Limit'] == '2'
    assert r3.headers['X-RateLimit-Remaining'] == '0'

    # Revoke key -> 401
    monkeypatch.setenv('CLIPPER_RATE_LIMIT', '100')
    api_keys.rate_limiter.reset()
    rev = client.delete(f'/api/keys/{key_id}')
    assert rev.status_code == 200 and rev.json()['revoked'] is True
    assert bearer_client.get('/auth/me', headers=h).status_code == 401

    # Local HTTP server for real HMAC webhook verification
    received: list[dict] = []

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_POST(self):
            length = int(self.headers.get('Content-Length', '0'))
            raw = self.rfile.read(length)
            received.append({'body': raw, 'headers': dict(self.headers)})
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'ok-received')

        def log_message(self, format, *args):
            pass

    server = http.server.HTTPServer(('127.0.0.1', 0), Handler)
    port = server.server_address[1]
    t = threading.Thread(target=server.serve_forever, daemon=True)
    t.start()
    try:
        wh_secret = 'test_secret_hmac_123'
        wh_resp = client.post(
            '/api/webhooks',
            json={'url': f'http://127.0.0.1:{port}/hook', 'events': ['project.completed', 'webhook.test'], 'secret': wh_secret},
        )
        assert wh_resp.status_code == 201, wh_resp.text
        wh_id = wh_resp.json()['id']

        assert len(client.get('/api/webhooks').json()['webhooks']) == 1

        test_deliv = client.post(f'/api/webhooks/{wh_id}/test')
        assert test_deliv.status_code == 200, test_deliv.text
        d = test_deliv.json()
        assert d['success'] is True
        assert d['status_code'] == 200
        assert d['response_body'] == 'ok-received'
        assert len(received) == 1

        # Verify real HMAC-SHA256 signature on received bytes
        expected_sig = 'sha256=' + hmac.new(wh_secret.encode(), received[0]['body'], hashlib.sha256).hexdigest()
        got_sig = received[0]['headers'].get('X-Clipper-Signature') or received[0]['headers'].get('x-clipper-signature')
        assert hmac.compare_digest(expected_sig, got_sig)

        # Verify recorded in SQLite webhook_deliveries
        owner_id = accounts.overview(api.db_path())[0]['id']
        logged = api_keys.list_deliveries(api.db_path(), owner_id, webhook_id=wh_id)
        assert len(logged) == 1 and logged[0]['success'] is True

        assert client.delete(f'/api/webhooks/{wh_id}').status_code == 200
    finally:
        server.shutdown()
        server.server_close()


def test_thumbnails_broll_captions_enhance_search_and_catalog(env):
    client_a = TestClient(api.app)
    _register_and_login(client_a, 'creator_a@example.com')

    # Upload a brand logo for thumbnail + brand kit integration
    logo_resp = client_a.post('/api/brand-kit/assets/logo', files={'file': ('logo.png', _make_png_bytes((163, 230, 53), (120, 60)), 'image/png')})
    assert logo_resp.status_code == 200

    pid = _create_completed_project(client_a, env['video'], env['words'], query='startup office')

    # --- Feature 2: Thumbnail Generator ---
    th_169 = client_a.post(
        f'/projects/{pid}/clips/1/thumbnails',
        json={'headline': 'Launch Day Rocket', 'aspect_ratio': '16:9', 'count': 2, 'use_brand_kit': True},
    )
    assert th_169.status_code == 201, th_169.text
    thumbs = th_169.json()['thumbnails']
    assert len(thumbs) == 2

    th_916 = client_a.post(
        f'/projects/{pid}/clips/1/thumbnails',
        json={'headline': 'Vertical Short', 'aspect_ratio': '9:16', 'count': 1, 'use_brand_kit': True},
    )
    assert th_916.status_code == 201

    listed_th = client_a.get(f'/projects/{pid}/clips/1/thumbnails')
    assert listed_th.status_code == 200
    assert len(listed_th.json()['thumbnails']) == 3

    img_resp = client_a.get(thumbs[0]['url'])
    assert img_resp.status_code == 200
    assert img_resp.headers['content-type'].startswith('image/png')
    with Image.open(io.BytesIO(img_resp.content)) as im:
        assert im.size == (1280, 720)

    img_916 = client_a.get(th_916.json()['thumbnails'][0]['url'])
    with Image.open(io.BytesIO(img_916.content)) as im:
        assert im.size == (720, 1280)

    # --- Feature 3: B-Roll Asset Library, Suggestions & Multi-Range FFmpeg Render ---
    with env['broll_vid'].open('rb') as fh:
        br1 = client_a.post(
            '/api/brand-kit/broll',
            files={'file': ('office_broll.mp4', fh, 'video/mp4')},
            data={'tags': 'office, startup'},
        )
    assert br1.status_code == 201, br1.text
    b1 = br1.json()
    assert b1['duration'] > 0

    br2 = client_a.post(
        '/api/brand-kit/broll',
        files={'file': ('rocket.png', _make_png_bytes((255, 100, 30), (320, 240)), 'image/png')},
        data={'tags': 'rocket, launch'},
    )
    assert br2.status_code == 201, br2.text
    b2 = br2.json()

    assert len(client_a.get('/api/brand-kit/broll').json()['assets']) == 2

    sug = client_a.get(f'/projects/{pid}/clips/1/broll-suggestions')
    assert sug.status_code == 200, sug.text
    suggestions = sug.json()['suggestions']
    assert len(suggestions) >= 2
    assert all({'asset_id', 'start', 'end', 'score', 'matched_tags'} <= set(s.keys()) for s in suggestions)

    clips = client_a.get(f'/projects/{pid}/clips').json()
    c1 = clips[0]

    # Render edit with 2 broll_ranges + animated caption preset 'pop'
    edit_resp = client_a.post(
        f'/projects/{pid}/clips/1/edits',
        json={
            'start': c1['start'],
            'end': c1['end'],
            'ratio': '9:16',
            'resolution': '720p',
            'brand': {'style': 'pop', 'accent': '#A3E635'},
            'broll_ranges': [
                {'asset_id': b1['id'], 'start': 0.2, 'end': 1.2},
                {'asset_id': b2['id'], 'start': 1.5, 'end': 2.5},
            ],
        },
    )
    assert edit_resp.status_code == 200, edit_resp.text
    dl = client_a.get(edit_resp.json()['download'])
    assert dl.status_code == 200 and len(dl.content) > 1000

    # Delete one broll asset
    assert client_a.delete(f"/api/brand-kit/broll/{b2['id']}").status_code == 200
    assert len(client_a.get('/api/brand-kit/broll').json()['assets']) == 1

    # --- Feature 4: Animated Captions Presets + SRT/VTT + Override ---
    for preset in branding.CAPTION_PRESETS:
        ass_out = branding.branded_captions(c1, branding.Brand(style=preset))
        assert '[Events]' in ass_out
        if preset in ('pop', 'bounce'):
            assert r'\t(' in ass_out and r'\fscx' in ass_out
        if preset == 'box-highlight':
            assert r'\bord10' in ass_out and r'\3c&H' in ass_out

    # Render box-highlight through real FFmpeg/libass
    box_edit = client_a.post(
        f'/projects/{pid}/clips/1/edits',
        json={'start': c1['start'], 'end': c1['end'], 'ratio': '9:16', 'resolution': '720p', 'brand': {'style': 'box-highlight'}},
    )
    assert box_edit.status_code == 200, box_edit.text

    srt_before = client_a.get(f'/projects/{pid}/clips/1/captions.srt')
    assert srt_before.status_code == 200 and '-->' in srt_before.text
    vtt_before = client_a.get(f'/projects/{pid}/clips/1/captions.vtt')
    assert vtt_before.status_code == 200 and vtt_before.text.startswith('WEBVTT')

    put_cap = client_a.put(
        f'/projects/{pid}/clips/1/captions',
        json={'segments': [{'start': 0.0, 'end': 1.8, 'text': 'Custom Quantum Override'}]},
    )
    assert put_cap.status_code == 200
    assert 'Custom Quantum Override' in client_a.get(f'/projects/{pid}/clips/1/captions.srt').text
    assert 'Custom Quantum Override' in client_a.get(f'/projects/{pid}/clips/1/captions.vtt').text

    # --- Feature 5: Enhance Speech Standalone ---
    enh = client_a.post(f'/projects/{pid}/clips/1/enhance-speech')
    assert enh.status_code == 200, enh.text
    enh_data = enh.json()
    assert 'highpass=f=80' in enh_data['filter_chain']
    assert enh_data['before']['mean_volume_db'] is not None
    assert enh_data['after']['mean_volume_db'] is not None
    assert enh_data['after']['integrated_lufs'] is not None

    enh_dl = client_a.get(enh_data['download'])
    assert enh_dl.status_code == 200
    assert enh_dl.headers['content-type'].startswith('video/mp4')
    assert len(enh_dl.content) > 1000

    # --- Feature 6: ClipAnything Re-Query & Visual Frame Indexing ---
    used_before = client_a.get('/auth/me').json()['used']
    search_resp = client_a.post(
        f'/projects/{pid}/search',
        json={'query': 'bright scene change startup rocket', 'limit': 5},
    )
    assert search_resp.status_code == 200, search_resp.text
    sdata = search_resp.json()
    assert sdata['frames_indexed'] > 0
    assert len(sdata['results']) >= 1
    top = sdata['results'][0]
    assert {'transcript_score', 'visual_score', 'combined_score', 'matched_signals', 'visual_metrics'} <= set(top.keys())
    assert (env['root'] / pid / 'visual_index.json').is_file()
    # Must NOT re-bill account
    assert client_a.get('/auth/me').json()['used'] == used_before

    # --- Feature 7: Catalog & Archive Search (FTS5) + Cross-Account Isolation ---
    cat = client_a.get('/api/catalog/search', params={'q': 'Quantum', 'project_id': pid})
    assert cat.status_code == 200, cat.text
    cdata = cat.json()
    assert cdata['count'] >= 1
    assert all(r['project_id'] == pid for r in cdata['results'])

    # Filter by has_face=false
    cat_no_face = client_a.get('/api/catalog/search', params={'has_face': 'false'})
    assert cat_no_face.status_code == 200
    assert all(r['has_face'] is False for r in cat_no_face.json()['results'])

    # Account B must NOT see Account A's projects or thumbnails
    client_b = TestClient(api.app)
    _register_and_login(client_b, 'creator_b@example.com')
    cat_b = client_b.get('/api/catalog/search', params={'q': 'Quantum'})
    assert cat_b.status_code == 200
    assert cat_b.json()['count'] == 0
    assert client_b.get(thumbs[0]['url']).status_code == 404
