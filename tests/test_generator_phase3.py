"""Phase 3: resumable batches, native project registration, MCP tools, and offline queue JSON."""
from __future__ import annotations

import json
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


def test_generator_tools_definitions_preserved_but_not_discovered():
    names = {tool['name'] for tool in GENERATOR_TOOLS}
    assert names == {
        'list_generation_presets', 'create_storyboard', 'generate_short',
        'generate_batch', 'get_generation_job', 'schedule_youtube_short',
    }
    for allow_twistclip in (True, False):
        server = ClipperMCPServer(api_key='synthetic-key', allow_twistclip=allow_twistclip)
        listed = server.handle_message({'jsonrpc':'2.0','id':1,'method':'tools/list'})
        assert not names & {tool['name'] for tool in listed['result']['tools']}


def test_offline_generation_mcp_is_retired_not_fake_queued(env, monkeypatch):
    monkeypatch.setenv('CLIPPER_GENERATOR_OFFLINE', '1')
    client = TestClient(api.app)
    server, _ = _mcp(client)
    data, err = _call(server, 'generate_short', {'prompt': 'A stickman loses a sock.', 'lane': 'comedy'})
    assert err is True and 'local Windows Studio' in data['error']
    assert 'queued' not in data and 'job_id' not in data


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


def test_retired_generator_tools_never_invoke_legacy_api(monkeypatch):
    server = ClipperMCPServer(api_key='synthetic-key')
    def blocked(*args, **kwargs):
        pytest.fail('A retired generator MCP tool called an engine route')
    monkeypatch.setattr(server, '_request', blocked)
    for tool in GENERATOR_TOOLS:
        data, err = _call(server, tool['name'])
        assert err is True and 'local Windows Studio' in data['error']
