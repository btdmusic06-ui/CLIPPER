"""End-to-end integration tests for CLIPPER Wave B (6 backend features).
Uses real FFmpeg, OpenCV, libflite TTS, SQLite RBAC/audit logs, MCP stdio JSON-RPC 2.0,
Inspiration Gallery, and Social Scheduler worker + webhook HMAC + zip bundle.
"""
from __future__ import annotations

import io
import json
import sqlite3
import subprocess
import time
import zipfile
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from clipper import api, api_keys, media_env, publishing
from clipper import mcp_server
from clipper.mcp_server import ClipperMCPServer


def _make_test_video(path: Path, *, duration: float = 4.5) -> None:
    ff = media_env.ffmpeg_bin()
    half = max(1.0, duration / 2.0)
    cmd = [
        ff, '-v', 'error', '-y',
        '-f', 'lavfi', '-i', f'testsrc=size=320x240:rate=15:duration={half}',
        '-f', 'lavfi', '-i', f'color=c=white:size=320x240:rate=15:duration={duration - half}',
        '-f', 'lavfi', '-i', f'sine=frequency=440:sample_rate=48000:duration={duration}',
        '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[v]',
        '-map', '[v]', '-map', '2:a',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '128k',
        '-shortest', str(path),
    ]
    subprocess.run(cmd, check=True, timeout=60)


def _register_and_login(client: TestClient, email: str, password: str = 'SuperSecurePass123!') -> dict:
    r = client.post('/auth/register', json={'email': email, 'password': password})
    assert r.status_code == 201, r.text
    r2 = client.post('/auth/login', json={'email': email, 'password': password})
    assert r2.status_code == 200, r2.text
    return r2.json()


def _create_completed_project(
    client: TestClient,
    video_path: Path,
    words: list[dict],
    query: str = 'launch',
    team_id: str = '',
) -> str:
    data = {'transcript': json.dumps(words), 'query': query, 'target_length': 'short'}
    if team_id:
        data['team_id'] = team_id
    with video_path.open('rb') as fh:
        r = client.post('/projects', files={'video': (video_path.name, fh, 'video/mp4')}, data=data)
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
            pytest.fail(f'Project failed: {st.json()}')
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
    monkeypatch.setenv('CLIPPER_RATE_LIMIT', '200')
    media_env._CAP_CACHE = None

    vid = tmp_path / 'sample.mp4'
    _make_test_video(vid, duration=4.5)
    words = [
        {'start': 0.1, 'end': 0.7, 'text': 'Hello'},
        {'start': 0.7, 'end': 1.4, 'text': 'welcome'},
        {'start': 1.4, 'end': 2.2, 'text': 'to'},
        {'start': 2.2, 'end': 3.0, 'text': 'Clipper'},
        {'start': 3.0, 'end': 3.9, 'text': 'launch!'},
    ]
    try:
        yield {'root': api.ROOT, 'video': vid, 'words': words, 'tmp': tmp_path}
    finally:
        publishing.stop_scheduler_worker()
        api.ROOT = old_root
        api_keys.rate_limiter.reset()


def test_capabilities_reports_wave_b_ready(env):
    client = TestClient(api.app)
    r = client.get('/api/capabilities?refresh=1')
    assert r.status_code == 200
    data = r.json()
    assert data['tts']['available'] is True
    wb = data['wave_b']
    for k in ('ai_producer', 'team_workspace', 'ai_video_dubbing', 'mcp', 'inspiration_gallery', 'social_scheduler'):
        assert wb[k] == 'ready', f'{k} not ready: {wb}'


def test_ai_producer_reference_style_and_comments_apply(env):
    client = TestClient(api.app)
    _register_and_login(client, 'producer@example.com')
    pid = _create_completed_project(client, env['video'], env['words'])

    # Reference style via uploaded file
    with env['video'].open('rb') as fh:
        rs1 = client.post(f'/projects/{pid}/reference-style', files={'file': ('ref.mp4', fh, 'video/mp4')})
    assert rs1.status_code == 200, rs1.text
    prof = rs1.json()
    assert prof['frames_sampled'] > 0
    assert prof['pacing'] in ('fast', 'medium', 'slow')
    assert prof['audio'].get('mean_volume_db') is not None

    # Reference style via existing clip_index JSON
    rs2 = client.post(f'/projects/{pid}/reference-style', json={'clip_index': 1})
    assert rs2.status_code == 200, rs2.text

    # AI Producer multi-clip plan + batch render
    prod = client.post(
        f'/projects/{pid}/produce',
        json={'max_clips': 2, 'aspect_ratio': '9:16', 'apply_style_profile': prof, 'render': True},
    )
    assert prod.status_code == 200, prod.text
    pdata = prod.json()
    assert pdata['clip_count'] >= 1
    assert len(pdata['rendered_revisions']) >= 1
    dl = client.get(pdata['rendered_revisions'][0]['download'])
    assert dl.status_code == 200 and len(dl.content) > 1000

    # Pinned revision comments CRUD + apply
    c_post = client.post(
        f'/projects/{pid}/clips/1/comments',
        json={'timestamp_sec': 0.5, 'x': 0.4, 'y': 0.3, 'instruction': 'Switch to 1:1 square with pop captions and enhance speech'},
    )
    assert c_post.status_code == 201, c_post.text
    cid = c_post.json()['id']

    c_list = client.get(f'/projects/{pid}/clips/1/comments')
    assert c_list.status_code == 200 and len(c_list.json()['comments']) == 1

    # Patch by path param & patch by body
    p1 = client.patch(f'/projects/{pid}/clips/1/comments/{cid}', json={'timestamp_sec': 0.8})
    assert p1.status_code == 200 and p1.json()['timestamp_sec'] == 0.8
    p2 = client.patch(f'/projects/{pid}/clips/1/comments', json={'comment_id': cid, 'instruction': 'Make it 1:1 square with pop captions and enhance speech'})
    assert p2.status_code == 200

    # Apply open comments -> renders real FFmpeg revision + marks resolved
    applied = client.post(f'/projects/{pid}/clips/1/comments/apply', json={})
    assert applied.status_code == 200, applied.text
    adata = applied.json()
    assert cid in adata['applied_comment_ids']
    assert 'ratio=1:1' in adata['applied_actions']
    assert 'caption_style=pop' in adata['applied_actions']
    assert 'enhance_speech' in adata['applied_actions']
    rev_dl = client.get(adata['download'])
    assert rev_dl.status_code == 200 and len(rev_dl.content) > 1000

    after_comments = client.get(f'/projects/{pid}/clips/1/comments').json()['comments']
    assert after_comments[0]['status'] == 'resolved'
    assert after_comments[0]['revision_id'] == adata['revision']


def test_team_workspaces_rbac_and_audit_logs(env):
    owner = TestClient(api.app)
    editor = TestClient(api.app)
    viewer = TestClient(api.app)
    outsider = TestClient(api.app)

    _register_and_login(owner, 'owner@team.test')
    _register_and_login(editor, 'editor@team.test')
    _register_and_login(viewer, 'viewer@team.test')
    _register_and_login(outsider, 'outsider@team.test')

    t_resp = owner.post('/api/teams', json={'name': 'Studio Alpha'})
    assert t_resp.status_code == 201, t_resp.text
    team_id = t_resp.json()['id']

    assert len(owner.get('/api/teams').json()['teams']) == 1

    # Add editor, viewer, and invite unregistered email
    m_ed = owner.post(f'/api/teams/{team_id}/members', json={'email': 'editor@team.test', 'role': 'editor'})
    assert m_ed.status_code == 201 and m_ed.json()['status'] == 'active'
    m_vw = owner.post(f'/api/teams/{team_id}/members', json={'email': 'viewer@team.test', 'role': 'viewer'})
    assert m_vw.status_code == 201 and m_vw.json()['status'] == 'active'
    m_inv = owner.post(f'/api/teams/{team_id}/members', json={'email': 'newbie@team.test', 'role': 'editor'})
    assert m_inv.status_code == 201 and m_inv.json()['status'] == 'invited'

    members_data = owner.get(f'/api/teams/{team_id}/members').json()
    assert len(members_data['members']) == 3
    assert len(members_data['invites']) == 1

    # Viewer cannot create a team project (403)
    with env['video'].open('rb') as fh:
        denied_create = viewer.post(
            '/projects',
            files={'video': ('sample.mp4', fh, 'video/mp4')},
            data={'transcript': json.dumps(env['words']), 'team_id': team_id},
        )
    assert denied_create.status_code == 403

    # Owner creates a team project
    pid = _create_completed_project(owner, env['video'], env['words'], team_id=team_id)

    # Viewer can read clips (200), cannot edit (403), cannot read audit logs (403)
    v_clips = viewer.get(f'/projects/{pid}/clips')
    assert v_clips.status_code == 200
    c1 = v_clips.json()[0]
    assert viewer.post(f'/projects/{pid}/clips/1/edits', json={'start': c1['start'], 'end': c1['end'], 'ratio': '9:16'}).status_code == 403
    assert viewer.get(f'/api/teams/{team_id}/audit-logs').status_code == 403

    # Outsider gets 403
    assert outsider.get(f'/projects/{pid}/clips').status_code == 403

    # Editor can edit team project (200)
    ed_edit = editor.post(f'/projects/{pid}/clips/1/edits', json={'start': c1['start'], 'end': c1['end'], 'ratio': '9:16', 'resolution': '720p'})
    assert ed_edit.status_code == 200, ed_edit.text

    # Owner views audit logs and sees real actions
    logs = owner.get(f'/api/teams/{team_id}/audit-logs')
    assert logs.status_code == 200
    actions = {entry['action'] for entry in logs.json()['logs']}
    assert {'team.created', 'team.member_added', 'team.member_invited', 'project.created', 'clip.edited'} <= actions

    # Owner removes viewer
    assert owner.delete(f"/api/teams/{team_id}/members/{m_vw.json()['id']}").status_code == 200
    assert viewer.get(f'/projects/{pid}/clips').status_code == 403


def test_ai_video_dubbing_end_to_end(env, monkeypatch):
    from clipper import provider_routes
    monkeypatch.setenv('CLIPPER_NVENC', '0')
    monkeypatch.setattr(provider_routes, 'verified_model', lambda: '')
    client = TestClient(api.app)
    _register_and_login(client, 'dubber@example.com')
    # This editor operation starts on a finished native project. Use a completed,
    # synthetic local clip, without starting the unrelated upload/highlights worker.
    from uuid import uuid4
    pid = uuid4().hex
    project = env['root'] / pid
    project.mkdir()
    (project / 'source.mp4').write_bytes(env['video'].read_bytes())
    (project / 'manifest.json').write_text(json.dumps([{'start': 0.1, 'end': 4.1, 'words': env['words']}]))
    with closing(api.db()) as db, db:
        owner = db.execute('SELECT id FROM accounts WHERE email=?', ('dubber@example.com',)).fetchone()[0]
        db.execute('INSERT INTO jobs(id,status,error,owner) VALUES(?,?,?,?)', (pid, 'complete', None, owner))

    # Honest error when non-English requested without Ollama or translated_text
    no_trans = client.post(f'/projects/{pid}/clips/1/dub', json={'target_language': 'es'})
    assert no_trans.status_code in (400, 503)

    # Use a voice actually supported by the host; English-only voices must not claim Spanish support.
    from clipper import dubbing
    language = 'es' if 'es' in dubbing.detect_tts_engine()['languages'] else 'en'
    dub_resp = client.post(
        f'/projects/{pid}/clips/1/dub',
        json={
            'target_language': language,
            'translated_text': 'Hola amigos' if language == 'es' else 'Welcome to the studio',
            'voice': 'slt',
            'duck_original_db': -20.0,
            'burn_captions': True,
        },
    )
    assert dub_resp.status_code == 201, dub_resp.text
    ddata = dub_resp.json()
    assert ddata['caption_timing'] == 'estimated'
    assert ddata['translation_engine'] == 'supplied'
    assert ddata['duck_original_db'] == -20
    assert ddata['tts_engine'] is not None
    assert ddata['tts_audio_stats']['mean_volume_db'] > -60.0
    assert ddata['output_audio_stats']['mean_volume_db'] > -60.0

    # List dubs & download playable MP4 verified via ffprobe
    listed = client.get(f'/projects/{pid}/clips/1/dubs')
    assert listed.status_code == 200 and len(listed.json()['dubs']) == 1

    dl = client.get(ddata['download'])
    assert dl.status_code == 200 and dl.headers['content-type'].startswith('video/mp4')
    tmp_mp4 = env['tmp'] / 'downloaded_dub.mp4'
    tmp_mp4.write_bytes(dl.content)
    probe = media_env.probe_media(tmp_mp4)
    assert float(probe.get('duration') or 0) == pytest.approx(4.0, abs=0.15)
    assert media_env.has_audio_stream(tmp_mp4)
    assert media_env.has_audio_stream(env['video'])
    assert client.get(ddata['download'], headers={'Range': 'bytes=0-31'}).status_code == 206
    stranger = TestClient(api.app)
    _register_and_login(stranger, 'dub-stranger@example.com')
    assert stranger.get(ddata['download']).status_code == 404
    assert stranger.get(f'/projects/{pid}/clips/1/dubs').status_code == 404
    # Export an actual muted-original copy and measure its last half-second after speech.
    mute = client.post(f'/projects/{pid}/clips/1/dub',
        json={'target_language': language, 'translated_text': 'Hola' if language == 'es' else 'Hello',
              'duck_original_db': -80, 'burn_captions': False})
    assert mute.status_code == 201, mute.text
    assert mute.json()['caption_timing'] == 'none'
    muted_path = project / 'dubs' / (mute.json()['id'] + '.mp4')
    def tail_peak(path):
        import array
        out = subprocess.run([media_env.ffmpeg_bin(), '-v', 'error', '-ss', '3.2',
            '-i', str(path), '-t', '0.5', '-map', '0:a:0', '-f', 's16le', '-ar', '16000',
            '-ac', '1', 'pipe:1'], check=True, capture_output=True, timeout=30)
        pcm = array.array('h'); pcm.frombytes(out.stdout)
        return max(abs(v) for v in pcm)
    assert tail_peak(tmp_mp4) > 80
    assert tail_peak(muted_path) < 8
    # Excess speech must not be silently truncated or become a reusable export.
    too_long = client.post(f'/projects/{pid}/clips/1/dub',
        json={'target_language': language, 'translated_text': 'one two three four five ' * 14})
    assert too_long.status_code == 400 and 'too long' in too_long.text
    assert len(client.get(f'/projects/{pid}/clips/1/dubs').json()['dubs']) == 2


def test_mcp_server_stdio_jsonrpc_end_to_end(env):
    client = TestClient(api.app)
    _register_and_login(client, 'mcpuser@example.com')
    pid = _create_completed_project(client, env['video'], env['words'])

    key_resp = client.post('/api/keys', json={'name': 'MCP Key', 'scopes': ['read', 'write']})
    assert key_resp.status_code == 201
    raw_key = key_resp.json()['key']

    bearer_client = TestClient(api.app)
    server = ClipperMCPServer(api_key=raw_key, http_client=bearer_client)

    requests = [
        {'jsonrpc': '2.0', 'id': 1, 'method': 'initialize', 'params': {}},
        {'jsonrpc': '2.0', 'method': 'notifications/initialized'},
        {'jsonrpc': '2.0', 'id': 2, 'method': 'tools/list'},
        {'jsonrpc': '2.0', 'id': 3, 'method': 'tools/call', 'params': {'name': 'list_projects', 'arguments': {}}},
        {'jsonrpc': '2.0', 'id': 4, 'method': 'tools/call', 'params': {'name': 'get_clips', 'arguments': {'project_id': pid}}},
        {'jsonrpc': '2.0', 'id': 5, 'method': 'tools/call', 'params': {'name': 'search_catalog', 'arguments': {'q': 'Clipper'}}},
        {'jsonrpc': '2.0', 'id': 6, 'method': 'tools/call', 'params': {'name': 'produce_clips', 'arguments': {'project_id': pid, 'max_clips': 1, 'render': False}}},
        {'jsonrpc': '2.0', 'id': 7, 'method': 'tools/call', 'params': {'name': 'export_xml', 'arguments': {'project_id': pid, 'clip_index': 1}}},
        {'jsonrpc': '2.0', 'id': 8, 'method': 'tools/call', 'params': {'name': 'generate_thumbnail', 'arguments': {'project_id': pid, 'clip_index': 1, 'headline': 'MCP Thumb', 'count': 1}}},
        {'jsonrpc': '2.0', 'id': 9, 'method': 'tools/call', 'params': {'name': 'dub_clip', 'arguments': {'project_id': pid, 'clip_index': 1, 'target_language': 'en', 'translated_text': 'Hello'}}},
    ]

    stdin = io.StringIO('\n'.join(json.dumps(r) for r in requests) + '\n')
    stdout = io.StringIO()
    server.serve_streams(stdin, stdout)

    responses = [json.loads(line) for line in stdout.getvalue().strip().splitlines()]
    assert len(responses) == 9  # notification produces no response
    by_id = {r['id']: r for r in responses}

    assert by_id[1]['result']['serverInfo']['name'] == 'clipper-mcp'
    tool_names = {t['name'] for t in by_id[2]['result']['tools']}
    assert tool_names == {
        'list_projects', 'get_clips', 'search_catalog', 'produce_clips',
        'render_edit', 'export_xml', 'generate_thumbnail', 'dub_clip',
        'import_video', 'get_project', 'edit_clip',
        'list_generation_presets', 'create_storyboard', 'generate_short', 'generate_batch',
        'get_generation_job', 'schedule_youtube_short',
    } | {t['name'] for t in mcp_server.TWISTCLIP_TOOLS}
    for rid in range(3, 10):
        assert by_id[rid]['result']['isError'] is False, by_id[rid]
    xml_payload = json.loads(by_id[7]['result']['content'][0]['text'])
    assert '<fcpxml' in xml_payload['xml']


def test_inspiration_gallery_and_social_scheduler_worker_bundle(env):
    client = TestClient(api.app)
    _register_and_login(client, 'creator@gallery.test')
    pid = _create_completed_project(client, env['video'], env['words'])

    # --- Inspiration Gallery ---
    g_all = client.get('/api/gallery')
    assert g_all.status_code == 200
    sys_items = g_all.json()['items']
    assert len(sys_items) >= 4
    assert all(it['is_system_template'] is True for it in sys_items)

    # Filter by aspect ratio
    g_169 = client.get('/api/gallery', params={'aspect_ratio': '16:9'}).json()['items']
    assert len(g_169) >= 1 and all(it['aspect_ratio'] == '16:9' for it in g_169)

    # Publish real workspace clip preset
    pub = client.post(
        '/api/gallery',
        json={
            'project_id': pid,
            'clip_index': 1,
            'title': 'My Launch Preset',
            'description': 'Bounce captions in violet',
            'category': 'launch',
            'aspect_ratio': '9:16',
            'preset': {'caption_style': 'bounce', 'accent': '#A855F7', 'font_size': 74},
        },
    )
    assert pub.status_code == 201, pub.text
    item_id = pub.json()['id']

    # Apply template into caller Brand Kit
    applied = client.post(f'/api/gallery/{item_id}/apply-template')
    assert applied.status_code == 200, applied.text
    kit = applied.json()['brand_kit']
    assert kit['caption_style'] == 'bounce'
    assert kit['accent'].upper() == '#A855F7'
    assert kit['font_size'] == 74

    # --- Social Scheduler: Bundle, Dispatch-Now Webhook HMAC, and Background Worker ---
    future = (datetime.now(timezone.utc) + timedelta(hours=2)).isoformat()
    plan_resp = client.post(
        f'/projects/{pid}/clips/1/publishing',
        json={'platform': 'tiktok', 'caption': 'Launch day clip #clipper', 'scheduled_at': future},
    )
    assert plan_resp.status_code == 201, plan_resp.text
    plan_id = plan_resp.json()['id']

    # Downloadable .zip bundle
    bundle_resp = client.get(f'/publishing/{plan_id}/bundle')
    assert bundle_resp.status_code == 200
    assert bundle_resp.headers['content-type'] == 'application/zip'
    with zipfile.ZipFile(io.BytesIO(bundle_resp.content)) as zf:
        names = set(zf.namelist())
        assert {'manifest.json', 'social_copy.json', 'captions.srt', 'clip-1.mp4'} <= names
        assert len(zf.read('clip-1.mp4')) > 1000

    # Outbound webhooks are paused even when legacy subscriptions exist.
    assert client.post('/api/webhooks',json={'url':'https://example.invalid/hook'}).status_code == 403
    from test_webhook_pause import seed_legacy_webhook
    with closing(publishing.connect(api.db_path())) as c:
        owner=c.execute('SELECT owner FROM publishing WHERE id=?',(plan_id,)).fetchone()['owner']
    webhook_id=seed_legacy_webhook(api.db_path(),owner)
    disp=client.post(f'/publishing/{plan_id}/dispatch-now')
    assert disp.status_code == 200, disp.text
    assert disp.json()['plan']['status'] == 'dispatched'
    assert disp.json()['dispatched_count'] == 0

    # Background worker still handles due posts without automatically sending a webhook.
    past=(datetime.now(timezone.utc)-timedelta(seconds=5)).isoformat()
    with closing(publishing.connect(api.db_path())) as c,c:
        c.execute(
            'INSERT INTO publishing(id,project,clip,platform,caption,scheduled_at,status,owner,dispatched_at,last_error,made_for_kids) VALUES(?,?,?,?,?,?,?,?,NULL,NULL,0)',
            ('dueplan0000000000000000000000001',pid,1,'youtube','Due post',past,'planned',owner),
        )
    publishing.start_scheduler_worker(api.db_path,poll_interval=0.1)
    try:
        deadline=time.time()+3.0
        while time.time()<deadline and publishing.get_plan(api.db_path(),'dueplan0000000000000000000000001')['status']!='ready_manual':
            time.sleep(0.1)
        assert publishing.get_plan(api.db_path(),'dueplan0000000000000000000000001')['status']=='ready_manual'
        assert api_keys.list_deliveries(api.db_path(),owner,webhook_id=webhook_id)==[]
    finally:
        publishing.stop_scheduler_worker()
