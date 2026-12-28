"""Phase 3: resumable batches, native project registration, MCP tools, and offline queue JSON."""
from __future__ import annotations

import json
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from clipper import api, api_keys
from clipper.generator.batch_runner import load_manifest, save_manifest, update_concept
from clipper.mcp_server import GENERATOR_TOOLS, ClipperMCPServer
from test_wave_b import _register_and_login


@pytest.fixture()
def env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    old = api.ROOT
    api.ROOT = tmp_path / 'data'
    api.ROOT.mkdir(parents=True, exist_ok=True)
    api_keys.rate_limiter.reset()
    monkeypatch.setenv('CLIPPER_ENFORCE_ENTITLEMENTS', '0')
    monkeypatch.setenv('CLIPPER_RATE_LIMIT', '500')
    monkeypatch.delenv('CLIPPER_GENERATOR_OFFLINE', raising=False)
    try:
        yield {'root': api.ROOT}
    finally:
        api.ROOT = old
        api_keys.rate_limiter.reset()


def _mcp(client: TestClient) -> tuple[ClipperMCPServer, str]:
    _register_and_login(client, 'creator@batch.test')
    key = client.post('/api/keys', json={'name': 'gen', 'scopes': ['read', 'write']})
    assert key.status_code == 201, key.text
    return ClipperMCPServer(api_key=key.json()['key'], http_client=client), key.json()['key']


def _call(server: ClipperMCPServer, name: str, args: dict | None = None):
    resp = server.handle_message({'jsonrpc': '2.0', 'id': 1, 'method': 'tools/call', 'params': {'name': name, 'arguments': args or {}}})
    return json.loads(resp['result']['content'][0]['text']), resp['result']['isError']


def test_generator_tools_are_registered():
    names = {tool['name'] for tool in GENERATOR_TOOLS}
    assert names == {
        'list_generation_presets', 'create_storyboard', 'generate_short',
        'generate_batch', 'get_generation_job', 'schedule_youtube_short',
    }


def test_offline_generation_returns_clean_json(env, monkeypatch):
    monkeypatch.setenv('CLIPPER_GENERATOR_OFFLINE', '1')
    client = TestClient(api.app)
    server, _ = _mcp(client)
    data, err = _call(server, 'generate_short', {'prompt': 'A stickman loses a sock.', 'lane': 'comedy'})
    assert err is False
    assert data['status'] == 'engine_offline'
    assert data['queued'] is True
    assert data['job_id']
    status, status_err = _call(server, 'get_generation_job', {'job_id': data['job_id']})
    assert status_err is False
    assert status['status'] == 'engine_offline'


def test_manifest_checkpoint_keeps_sibling_fields(tmp_path: Path):
    path = tmp_path / 'manifest.json'
    save_manifest(path, {
        'channel': 'Otaku Oasis',
        'style_preset': 'ricks_clips_stickman',
        'concepts': [{'id': '01', 'status': 'running', 'title': 'Sock', 'youtube_uploaded': False}],
    })
    update_concept(path, '01', status='done', mp4_path='/tmp/sock.mp4')
    update_concept(path, '01', youtube_video_id='abc', youtube_url='https://www.youtube.com/shorts/abc')
    saved = load_manifest(path)
    concept = saved['concepts'][0]
    assert concept['status'] == 'done'
    assert concept['mp4_path'] == '/tmp/sock.mp4'
    assert concept['youtube_url'].endswith('/abc')
    assert concept['title'] == 'Sock'


def test_mcp_batch_registers_project_and_dub(env):
    client = TestClient(api.app)
    server, _ = _mcp(client)
    presets, err = _call(server, 'list_generation_presets')
    assert err is False
    assert any(item['id'] == 'ricks_clips_stickman' for item in presets['presets'])
    board, err = _call(server, 'create_storyboard', {
        'title': 'Sock',
        'lane': 'comedy',
        'hook': 'A stickman loses one sock.',
        'premise': 'He checks the dryer and finds a mitten.',
        'takeaway': 'Look twice before the spin cycle.',
    })
    assert err is False and board['storyboard']['shots']
    started, err = _call(server, 'generate_batch', {
        'provider_mode': 'local_rig',
        'style_preset': 'ricks_clips_stickman',
        'concurrency': 1,
        'concepts': [
            {'id': '01', 'lane': 'comedy', 'slug': 'sock', 'title': 'The Missing Sock', 'hook': 'A stickman loses one sock.', 'premise': 'The dryer only gives him a mitten.', 'takeaway': 'Look twice before the spin cycle.', 'status': 'pending'},
            {'id': '02', 'lane': 'lessons', 'slug': 'cookie', 'title': 'The Last Cookie', 'hook': 'One cookie is left for two friends.', 'premise': 'They split it and crumbs go flying.', 'takeaway': 'Sharing still counts in tiny pieces.', 'status': 'pending'},
            {'id': '03', 'lane': 'games', 'slug': 'race', 'title': 'The Shoe Race', 'hook': 'The race starts before the shoes are tied.', 'premise': 'He hops and still crosses the line.', 'takeaway': 'A messy start can still finish.', 'status': 'pending'},
        ],
    })
    assert err is False, started
    job_id = started['job_id']
    final = None
    deadline = time.time() + 600
    while time.time() < deadline:
        final, err = _call(server, 'get_generation_job', {'job_id': job_id})
        assert err is False
        if final['status'] in ('complete', 'failed'):
            break
        time.sleep(2)
    assert final and final['status'] == 'complete', final
    project_id = final['project_id']
    assert project_id
    meta = json.loads((env['root'] / project_id / 'meta.json').read_text())
    assert meta['source_type'] == 'ai_generated'
    dub, dub_err = _call(server, 'dub_clip', {'project_id': project_id, 'clip_index': 1, 'target_language': 'en', 'translated_text': 'The tiny bug still wins.'})
    assert dub_err is False, dub
    assert (env['root'] / project_id / 'clip-1.mp4').is_file()
