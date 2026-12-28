"""Phase 3: resumable batches, native project registration, MCP tools, offline queue."""
from __future__ import annotations

import json
import sqlite3
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from clipper import api, media_env
from clipper.generator import batch_runner, compositor, manifest_io, offline_queue, projects, service, youtube_scheduler
from clipper.mcp_server import ClipperMCPServer


CONCEPTS = [
    {
        'id': '01',
        'lane': 'comedy',
        'slug': 'stickman-vs-one-tiny-mosquito',
        'title': 'Stickman vs One Tiny Mosquito',
        'hook': 'Camping feels perfect until one tiny mosquito shows up.',
        'premise': 'He tries to swat it and misses. The mosquito slips into his ear and the campsite panics.',
        'takeaway': 'The tiniest bug always wins the trip.',
        'tags': ['#stickman', '#comedy', '#shorts'],
        'status': 'pending',
    },
    {
        'id': '02',
        'lane': 'lessons',
        'slug': 'share-the-last-cookie',
        'title': 'Share The Last Cookie',
        'hook': 'Two friends find one cookie and both want the last bite.',
        'premise': 'They argue, then split it. Sharing turns the snack into a laugh.',
        'takeaway': 'A shared cookie is twice as sweet.',
        'status': 'pending',
    },
    {
        'id': '03',
        'lane': 'games',
        'slug': 'the-countdown-race',
        'title': 'The Countdown Race',
        'hook': 'The game show clock starts and the stickman has ten seconds.',
        'premise': 'He guesses wrong, then spots the hidden clue. The buzzer saves him.',
        'takeaway': 'Look twice before the clock hits zero.',
        'status': 'pending',
    },
]


def _tiny_mp4(path: Path) -> Path:
    compositor.write_color_clip(path, '0x264653', frames=45)
    return path


def _fake_render(template: Path):
    def render(concept, workspace, provider_mode):
        del provider_mode
        workspace = Path(workspace)
        workspace.mkdir(parents=True, exist_ok=True)
        board = {
            'title': concept['title'],
            'lane': concept['lane'],
            'style_preset': concept.get('style_preset') or 'ricks_clips_stickman',
            'shots': [
                {'vo_text': concept['hook'], 'vo_window': [0.2, 1.0], 'start': 0, 'end': 1.2},
            ],
        }
        (workspace / 'storyboard.json').write_text(json.dumps(board), encoding='utf-8')
        (workspace / 'keyframe_0.png').write_bytes(b'\x89PNG\r\n\x1a\n' + b'0' * 32)
        master = workspace / 'short.mp4'
        master.write_bytes(template.read_bytes())
        return {
            'mp4_path': str(master),
            'storyboard_path': str(workspace / 'storyboard.json'),
            'provider': 'local_rig',
            'qa_report': [{'retries': 0, 'passed': True}],
        }
    return render


def test_batch_is_resumable_and_keeps_youtube_fields(tmp_path: Path):
    template = _tiny_mp4(tmp_path / 'tiny.mp4')
    manifest_path = tmp_path / 'batch' / 'manifest.json'
    manifest_path.parent.mkdir()
    manifest_io.atomic_write_text(manifest_path, manifest_io.dump_json({
        'channel': 'Otaku Oasis',
        'style_preset': 'ricks_clips_stickman',
        'concepts': CONCEPTS,
    }))
    calls = []
    base = _fake_render(template)

    def render(concept, workspace, provider_mode):
        calls.append(concept['id'])
        if concept['id'] == '02' and calls.count('02') == 1:
            raise RuntimeError('simulated crash')
        return base(concept, workspace, provider_mode)

    first = batch_runner.run_batch(manifest_path, concurrency=2, render=render)
    assert first['failed'] == 1
    assert first['completed'] == 2
    saved = manifest_io.load_manifest(manifest_path)
    by_id = {item['id']: item for item in saved['concepts']}
    assert by_id['01']['status'] == 'done'
    assert by_id['02']['status'] == 'failed'
    assert Path(by_id['01']['mp4_path']).name == '01-comedy-stickman-vs-one-tiny-mosquito.mp4'
    workspace = manifest_path.parent / 'video-01-stickman-vs-one-tiny-mosquito'
    assert (workspace / 'storyboard.json').is_file()
    assert (workspace / 'keyframes' / 'keyframe_0.png').is_file()
    manifest_io.update_concept(manifest_path, '01', {'youtube_video_id': 'abc123', 'youtube_url': 'https://www.youtube.com/shorts/abc123'})

    second = batch_runner.run_batch(manifest_path, concurrency=1, render=render)
    assert second['completed'] == 1
    assert second['skipped'] == 2
    assert calls.count('01') == 1
    assert calls.count('03') == 1
    again = manifest_io.load_manifest(manifest_path)
    done = {item['id']: item for item in again['concepts']}
    assert done['02']['status'] == 'done'
    assert done['01']['youtube_video_id'] == 'abc123'
    assert batch_runner.mp4_is_valid(done['02']['mp4_path'])


def test_concurrent_manifest_updates_do_not_drop_fields(tmp_path: Path):
    manifest_path = tmp_path / 'manifest.json'
    manifest_io.atomic_write_text(manifest_path, manifest_io.dump_json({
        'concepts': [{'id': '01', 'status': 'pending'}, {'id': '02', 'status': 'pending'}],
    }))

    def writer(concept_id: str, key: str, value: str) -> None:
        for _ in range(8):
            manifest_io.update_concept(manifest_path, concept_id, {key: value})

    threads = [
        threading.Thread(target=writer, args=('01', 'status', 'done')),
        threading.Thread(target=writer, args=('02', 'youtube_video_id', 'vid')),
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    saved = manifest_io.load_manifest(manifest_path)
    by_id = {item['id']: item for item in saved['concepts']}
    assert by_id['01']['status'] == 'done'
    assert by_id['02']['youtube_video_id'] == 'vid'


def test_register_generated_project_is_a_native_clipex_project(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    root = tmp_path / 'data'
    root.mkdir()
    monkeypatch.setattr(api, 'ROOT', root)
    video = _tiny_mp4(tmp_path / 'short.mp4')
    board = tmp_path / 'storyboard.json'
    board.write_text(json.dumps({
        'title': 'Tiny',
        'shots': [{'vo_text': 'Hello there friend', 'vo_window': [0.1, 1.2]}],
    }), encoding='utf-8')
    registered = projects.register_generated_project(
        root=root,
        db_path=root / 'jobs.db',
        owner='owner1',
        mp4_path=video,
        storyboard_path=board,
        style_preset='ricks_clips_stickman',
        manifest_id='01',
        title='Tiny',
    )
    meta = json.loads((root / registered['project_id'] / 'meta.json').read_text(encoding='utf-8'))
    assert meta['source_type'] == 'ai_generated'
    assert meta['style_preset'] == 'ricks_clips_stickman'
    assert meta['manifest_id'] == '01'
    assert meta['mp4_path']
    assert meta['storyboard_path']
    clips = json.loads((root / registered['project_id'] / 'manifest.json').read_text(encoding='utf-8'))
    assert clips[0]['words'][0]['text'] == 'Hello'
    with sqlite3.connect(root / 'jobs.db') as connection:
        row = connection.execute('SELECT status, owner FROM jobs WHERE id=?', (registered['project_id'],)).fetchone()
    assert row == ('complete', 'owner1')


def test_offline_queue_drains_once(tmp_path: Path):
    directory = tmp_path / 'queue'
    queued = offline_queue.enqueue(directory, method='POST', path='/api/generator/storyboards', body={'title': 'Hi'}, headers={'authorization': 'Bearer x'})
    assert queued == {'status': 'engine_offline', 'queued': True, 'job_id': queued['job_id']}
    seen = []
    first = offline_queue.drain(directory, lambda record: seen.append(record['path']) or {'ok': True})
    second = offline_queue.drain(directory, lambda record: seen.append('again') or {'ok': True})
    assert seen == ['/api/generator/storyboards']
    assert first[0]['ok'] is True
    assert second == []


def test_youtube_defaults_to_general_audience_and_stops_at_six(tmp_path: Path):
    video = _tiny_mp4(tmp_path / 'short.mp4')
    manifest_path = tmp_path / 'manifest.json'
    concepts = []
    for index in range(7):
        concepts.append({
            'id': f'{index + 1:02d}',
            'title': f'Short {index}',
            'takeaway': 'Be kind.',
            'status': 'done',
            'mp4_path': str(video),
            'scheduled_publish_at': '2026-12-29T07:00:00+01:00',
        })
    manifest_io.atomic_write_text(manifest_path, manifest_io.dump_json({'concepts': concepts}))
    calls = []

    def transport(method, url, headers, body):
        calls.append((method, url, headers, body))
        assert 'Bearer test-token' == headers['Authorization']
        if method == 'POST':
            payload = json.loads(body)
            assert payload['status']['selfDeclaredMadeForKids'] is False
            assert payload['status']['madeForKids'] is False
            assert payload['status']['publishAt'] == '2026-12-29T06:00:00Z'
            assert payload['status']['privacyStatus'] == 'private'
            return 200, {'location': 'https://upload.example/session'}, b''
        return 200, {}, json.dumps({'id': f'vid{len(calls)}'}).encode()

    now = datetime(2026, 12, 28, 12, 0, tzinfo=timezone.utc)
    results = youtube_scheduler.schedule_pending(
        manifest_path, token='test-token', transport=transport, now=now,
    )
    uploaded = [item for item in results if item.get('uploaded')]
    deferred = [item for item in results if item.get('deferred')]
    assert len(uploaded) == 6
    assert len(deferred) == 1
    assert deferred[0]['reason'] == 'daily_quota'
    saved = manifest_io.load_manifest(manifest_path)
    assert saved['concepts'][0]['youtube_video_id']
    assert saved['concepts'][0]['youtube_url'].startswith('https://www.youtube.com/shorts/')
    assert saved['concepts'][0]['made_for_kids'] is False
    assert youtube_scheduler.uploads_on(manifest_path, now) == 6
    # 09:00 CET in December is the Pacific reset.
    before = datetime(2026, 12, 28, 8, 59, tzinfo=youtube_scheduler.ZoneInfo('Europe/Paris'))
    after = datetime(2026, 12, 28, 9, 0, tzinfo=youtube_scheduler.ZoneInfo('Europe/Paris'))
    assert youtube_scheduler.quota_day(before) == '2026-12-27'
    assert youtube_scheduler.quota_day(after) == '2026-12-28'
    source = Path('clipper/generator/youtube_scheduler.py').read_text(encoding='utf-8')
    assert 'made_for_kids: bool = False' in source
    assert 'rk_' not in source and 'sk-' not in source


def _login(client: TestClient, email: str) -> None:
    assert client.post('/auth/register', json={'email': email, 'password': 'SuperSecurePass123!'}).status_code == 201
    assert client.post('/auth/login', json={'email': email, 'password': 'SuperSecurePass123!'}).status_code == 200


def test_mcp_generation_tools_and_storyboard(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    root = tmp_path / 'data'
    root.mkdir()
    monkeypatch.setattr(api, 'ROOT', root)
    monkeypatch.setenv('CLIPPER_ENFORCE_ENTITLEMENTS', '0')
    monkeypatch.setenv('CLIPPER_GENERATOR_INLINE', '1')
    monkeypatch.delenv('REVANA_API_KEY', raising=False)
    client = TestClient(api.app)
    _login(client, 'gen@example.com')
    key = client.post('/api/keys', json={'name': 'gen', 'scopes': ['read', 'write']}).json()['key']
    bearer = TestClient(api.app)
    server = ClipperMCPServer(api_key=key, http_client=bearer)

    def call(name, args=None):
        response = server.handle_message({'jsonrpc': '2.0', 'id': 1, 'method': 'tools/call', 'params': {'name': name, 'arguments': args or {}}})
        payload = json.loads(response['result']['content'][0]['text'])
        return payload, response['result']['isError']

    presets, failed = call('list_generation_presets')
    assert failed is False
    assert any(item['id'] == 'ricks_clips_stickman' for item in presets['presets'])
    assert presets['default_made_for_kids'] is False
    assert presets['default_tier'] == 'free'
    assert 'cloud_revana' in presets
    assert presets['gpu']['ready'] is True
    board, failed = call('create_storyboard', {
        'title': 'Stickman vs One Tiny Mosquito',
        'lane': 'comedy',
        'hook': 'Camping feels perfect until one tiny mosquito shows up.',
        'premise': 'He tries to swat it and misses. The mosquito slips into his ear.',
        'takeaway': 'The tiniest bug always wins the trip.',
        'style_preset': 'ricks_clips_stickman',
        'target_duration_s': 20.13,
    })
    assert failed is False
    assert len(board['storyboard']['shots']) == 4
    schedule = next(tool for tool in server.tools if tool['name'] == 'schedule_youtube_short')
    assert schedule['inputSchema']['properties']['made_for_kids']['default'] is False


def test_three_video_cpu_batch_registers_and_native_tools_work(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """Acceptance: 3 Shorts on the $0 CPU tier, then dub, thumbnail, edit, and XML."""
    root = tmp_path / 'data'
    root.mkdir()
    monkeypatch.setattr(api, 'ROOT', root)
    monkeypatch.setenv('CLIPPER_ENFORCE_ENTITLEMENTS', '0')
    monkeypatch.setenv('CLIPPER_RATE_LIMIT', '200')
    client = TestClient(api.app)
    _login(client, 'batch@example.com')
    with sqlite3.connect(root / 'jobs.db') as connection:
        owner = connection.execute('SELECT id FROM accounts WHERE email=?', ('batch@example.com',)).fetchone()[0]
    manifest_path = tmp_path / 'accept' / 'manifest.json'
    manifest_path.parent.mkdir()
    manifest_io.atomic_write_text(manifest_path, manifest_io.dump_json({
        'channel': 'Otaku Oasis',
        'style_preset': 'ricks_clips_stickman',
        'concepts': CONCEPTS,
    }))

    def register(concept, export, storyboard):
        return projects.register_generated_project(
            root=root,
            db_path=root / 'jobs.db',
            owner=owner,
            mp4_path=export,
            storyboard_path=storyboard,
            style_preset='ricks_clips_stickman',
            manifest_id=str(concept['id']),
            title=str(concept['title']),
        )

    summary = batch_runner.run_batch(
        manifest_path, concurrency=1, provider_mode='cpu', register=register,
    )
    assert summary['failed'] == 0, summary
    assert summary['completed'] == 3
    saved = manifest_io.load_manifest(manifest_path)
    for concept in saved['concepts']:
        assert concept['status'] == 'done'
        assert concept['project_id']
        probe = media_env.probe_media(concept['mp4_path'])
        assert probe['valid'] and probe['width'] == 1080 and probe['height'] == 1920
        assert float(probe['duration']) == pytest.approx(20.13, abs=0.2)
        meta = json.loads((root / concept['project_id'] / 'meta.json').read_text(encoding='utf-8'))
        assert meta['source_type'] == 'ai_generated'
        assert meta['style_preset'] == 'ricks_clips_stickman'
        assert meta['manifest_id'] == concept['id']
    project_id = saved['concepts'][0]['project_id']
    assert client.get(f'/projects/{project_id}').json()['status'] == 'complete'
    xml = client.get(f'/projects/{project_id}/clips/1/export-xml', params={'ratio': '9:16'})
    assert xml.status_code == 200 and '<fcpxml' in xml.text
    thumb = client.post(f'/projects/{project_id}/clips/1/thumbnails', json={'headline': 'Mosquito', 'count': 1, 'aspect_ratio': '9:16'})
    assert thumb.status_code == 201, thumb.text
    dub = client.post(f'/projects/{project_id}/clips/1/dub', json={
        'target_language': 'en', 'translated_text': 'The tiny bug wins.', 'voice': 'slt',
    })
    assert dub.status_code == 201, dub.text
    edited = client.post(f'/projects/{project_id}/auto-edit', json={
        'prompt': 'vertical', 'clip_index': 1, 'aspect_ratio': '9:16',
    })
    assert edited.status_code == 200, edited.text
    # A second run must not re-render finished exports.
    again = batch_runner.run_batch(manifest_path, concurrency=1, provider_mode='cpu', register=register)
    assert again['completed'] == 0
    assert again['skipped'] == 3
