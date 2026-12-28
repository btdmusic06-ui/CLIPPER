"""Synthetic fixtures only. No provider request, real credential, account or media."""
from contextlib import closing
import json
import sqlite3
import ssl
import time

import pytest

from clipper import cloud_script as cloud, script_writer


FAKE_KEYS = {
    'gemini': 'AIza' + 'fictional-test-credential',
    'claude': 'sk-ant-api03-' + 'fictional-test-credential',
    'openai': 'sk-proj-' + 'fictional-test-credential',
    'grok': 'xai-' + 'fictional-test-credential',
    'groq': 'gsk_' + 'fictional-test-credential',
}
MODELS = {'gemini': 'gemini-fictional-text', 'claude': 'claude-fictional-text',
          'openai': 'gpt-fictional-text', 'grok': 'grok-fictional-text',
          'groq': 'openai/fictional-text'}
STORY = {
    'title': 'A paper boat',
    'visual_anchor': 'A quiet kitchen table, handmade paper, soft morning light',
    'scenes': [
        {'role': 'Hook', 'narration': 'One sheet of paper can become a boat.', 'visual': 'Close view of a single clean sheet on a sunlit wooden table.'},
        {'role': 'Core Turn', 'narration': 'Fold the corners inward, then open the center with your fingers.', 'visual': 'Hands gently folding a white paper boat in soft morning light.'},
        {'role': 'Payoff', 'narration': 'The little boat is ready to float in a shallow bowl of water.', 'visual': 'A tiny white paper boat rests in a glass bowl beside a window.'},
    ]
}
TEXT = json.dumps(STORY)
BASE = '/api/native/cloud-ai'
TOKEN = 'a' * 64


def reply(provider, text=TEXT):
    if provider == 'gemini':
        return {'candidates': [{'finishReason': 'STOP', 'content': {'parts': [{'text': text}]}}]}
    if provider == 'claude':
        return {'stop_reason': 'end_turn', 'content': [{'type': 'text', 'text': text}]}
    if provider == 'groq':
        return {'choices': [{'finish_reason': 'stop', 'message': {'content': text}}]}
    return {'status': 'completed', 'output': [
        {'type': 'reasoning', 'summary': []}, {'type': 'message', 'content': [{'type': 'output_text', 'text': text}]}
    ]}


@pytest.fixture
def store(tmp_path):
    if not cloud.available():
        pytest.skip('Real Windows DPAPI required for these local-storage checks')
    return tmp_path / 'fixture.sqlite'


def test_real_windows_dpapi_isolation(store):
    first = cloud.save(store, 'alice', 'openai', MODELS['openai'], FAKE_KEYS['openai'])
    assert first['providers'][2]['configured'] and first['providers'][2]['model'] == MODELS['openai']
    assert FAKE_KEYS['openai'] not in json.dumps(first) and FAKE_KEYS['openai'].encode() not in store.read_bytes()
    assert not any(p['configured'] for p in cloud.status(store, 'bob')['providers'])
    old = cloud.revision_for(store, 'alice', 'openai', MODELS['openai'])
    assert cloud._credential(store, 'alice', 'openai', MODELS['openai'], old) == FAKE_KEYS['openai']
    # DPAPI additional entropy binds ciphertext to this account and provider.
    with closing(sqlite3.connect(store)) as c, c:
        cipher = c.execute("SELECT encrypted FROM native_cloud_text_keys WHERE owner='alice'").fetchone()[0]
        c.execute('INSERT INTO native_cloud_text_keys VALUES (?,?,?,?,?)', ('bob', 'openai', MODELS['openai'], cipher, old))
    with pytest.raises(cloud.SecretStoreError):
        cloud._credential(store, 'bob', 'openai', MODELS['openai'], old)
    cloud.remove(store, 'alice', 'openai')
    with pytest.raises(cloud.CloudError):
        cloud._credential(store, 'alice', 'openai', MODELS['openai'], old)
    assert cloud.status(store, 'bob')['providers'][2]['configured']
    cloud.erase_owner(store, 'bob')
    assert all(not p['configured'] for p in cloud.status(store, 'bob')['providers'])


def test_refuse_urls_media_models_and_oauth_tokens():
    for provider, model in [('gemini','https://bad.invalid/v1'),('gemini','gemini-../escape'),
                            ('openai','gpt-image-2'),('claude','gpt-6'),('grok','grok-video'),
                            ('groq','groq/compound'),('groq', FAKE_KEYS['groq'])]:
        with pytest.raises(ValueError):
            cloud.model_id(provider, model)
    with pytest.raises(ValueError):
        cloud.key_value('openai', FAKE_KEYS['claude'])
    for token in ('sk-ant-oat01-fictional-oauth-session', 'eyJfictional.jwt.token', 'sess-fictional-login-session'):
        with pytest.raises(ValueError):
            cloud.key_value('claude', token)
    assert cloud.suggest_provider('sk-ambiguous') is None
    assert cloud.model_id('gemini', 'models/gemini-fictional-text') == 'gemini-fictional-text'


@pytest.mark.parametrize('provider', list(FAKE_KEYS))
def test_exact_provider_adapter_with_no_network(store, monkeypatch, provider):
    calls = []
    cloud.save(store, 'account', provider, MODELS[provider], FAKE_KEYS[provider])
    rev = cloud.revision_for(store, 'account', provider, MODELS[provider])

    def transport(actual, path, headers, payload):
        calls.append((actual, path, headers, payload))
        return reply(provider)
    monkeypatch.setattr(cloud, '_request_json', transport)
    assert cloud.generate(store, 'account', provider, MODELS[provider], rev, 'Synthetic paper boat story') == TEXT
    assert len(calls) == 1
    actual, path, headers, payload = calls[0]
    assert actual == provider
    assert FAKE_KEYS[provider] not in json.dumps(payload)
    assert 'Synthetic paper boat story' in json.dumps(payload)
    assert not any(name in payload for name in ('tools','files','attachments'))
    if provider == 'gemini':
        assert path == '/v1beta/models/gemini-fictional-text:generateContent'
        assert headers == {'x-goog-api-key': FAKE_KEYS[provider]}
        assert payload['generationConfig']['maxOutputTokens'] == cloud.OUTPUT_TOKENS
    elif provider == 'claude':
        assert path == '/v1/messages' and headers['x-api-key'] == FAKE_KEYS[provider]
        assert headers['anthropic-version'] == '2026-10-21'
        assert payload['max_tokens'] == cloud.OUTPUT_TOKENS
    elif provider == 'groq':
        assert path == '/openai/v1/chat/completions' and headers['Authorization'] == 'Bearer ' + FAKE_KEYS[provider]
        assert payload['max_completion_tokens'] == cloud.OUTPUT_TOKENS
    else:
        assert path == '/v1/responses' and headers['Authorization'] == 'Bearer ' + FAKE_KEYS[provider]
        assert payload['store'] is False and payload['max_output_tokens'] == cloud.OUTPUT_TOKENS
    # Delete or replacement before the queued request begins cannot use stale credentials.
    cloud.save(store, 'account', provider, MODELS[provider], FAKE_KEYS[provider] + '_replacement')
    with pytest.raises(cloud.CloudError):
        cloud.generate(store, 'account', provider, MODELS[provider], rev, 'No send after replacement')
    assert len(calls) == 1


def test_response_rejects_truncated_and_reflected_secret(store, monkeypatch):
    cloud.save(store, 'a', 'openai', MODELS['openai'], FAKE_KEYS['openai'])
    rev = cloud.revision_for(store, 'a', 'openai', MODELS['openai'])
    calls = []
    def bad(*_args):
        calls.append(1)
        return {'status': 'incomplete', 'output': []}
    monkeypatch.setattr(cloud, '_request_json', bad)
    with pytest.raises(cloud.CloudError):
        cloud.generate(store, 'a', 'openai', MODELS['openai'], rev, 'paper boat')
    assert len(calls) == 1
    monkeypatch.setattr(cloud, '_request_json', lambda *_: reply('openai', json.dumps({'script': FAKE_KEYS['openai']})))
    with pytest.raises(cloud.CloudError, match='safely displayed'):
        cloud.generate(store, 'a', 'openai', MODELS['openai'], rev, 'paper boat')


def test_direct_tls_host_only_and_no_redirects(monkeypatch):
    seen = []
    class FakeResponse:
        status = 302

    class FakeConnection:
        def __init__(self, host, port, timeout, context):
            seen.append(('init', host, port))
            assert port == 443 and timeout == 15
            assert context.check_hostname and context.verify_mode == ssl.CERT_REQUIRED
        def set_debuglevel(self, n):
            assert n == 0
        def request(self, method, path, body, headers):
            seen.append(('request', method, path))
            assert headers['Authorization'].startswith('Bearer ')
        def getresponse(self):
            return FakeResponse()
        def close(self):
            seen.append(('close',))
    monkeypatch.setattr(cloud.http.client, 'HTTPSConnection', FakeConnection)
    with pytest.raises(cloud.CloudError, match='no retry'):
        cloud._request_json('openai', '/v1/responses', {'Authorization': 'Bearer fictional-test-key'}, {'input':'sample'})
    assert seen == [('init','api.openai.com',443), ('request','POST','/v1/responses'), ('close',)]
    with pytest.raises(cloud.CloudError):
        cloud._request_json('openai', 'https://other.invalid/', {}, {'input':'sample'})
    assert len(seen) == 3


def test_native_routes_owner_scope_consent_and_real_storyboard(store, monkeypatch):
    from fastapi.testclient import TestClient
    from clipper import api
    script_writer._reset_for_tests()
    monkeypatch.setattr(api, 'db_path', lambda: store)
    monkeypatch.setenv('CLIPEX_NATIVE_AI_SETTINGS', '1')
    monkeypatch.setattr(api, '_NATIVE_CLOUD_TOKEN', TOKEN)
    monkeypatch.setenv('CLIPPER_REQUIRE_GATEWAY_HMAC', '0')
    monkeypatch.setattr(api.accounts, 'session_account', lambda _db, session: {'id': session} if session in ('alice','bob') else None)
    calls = []
    def transport(provider, path, headers, payload):
        calls.append((provider, path, json.dumps(payload)))
        return reply(provider)
    monkeypatch.setattr(cloud, '_request_json', transport)
    def client(owner, *, nonce=TOKEN, origin='app://clipper', host='127.0.0.1'):
        return TestClient(api.app, base_url='http://127.0.0.1:8000',
                          cookies={api.COOKIE: owner}, client=(host, 2345),
                          headers={'Origin': origin, 'X-CLIPEX-Native-AI-Token': nonce})
    c, other = client('alice'), client('bob')
    assert client('alice', nonce='b'*64).get(BASE).status_code == 403
    assert client('alice', origin='https://clipper.chaseros.eu').get(BASE).status_code == 403
    assert client('alice', host='198.51.100.10').get(BASE).status_code == 403
    assert c.get(BASE, headers={'X-Forwarded-For': '198.51.100.10'}).status_code == 403
    assert client('alice').get(BASE, headers={'Authorization': 'Bearer invented'}).status_code == 403
    assert client('nobody').get(BASE).status_code == 401
    first = c.get(BASE)
    assert first.status_code == 200 and 'no-store' in first.headers['cache-control']
    scope = first.json()['owner_scope']
    other_scope = other.get(BASE).json()['owner_scope']
    payload = {'provider':'gemini','model':MODELS['gemini'],'key':FAKE_KEYS['gemini'],'owner_scope':scope}
    wrong = other.put(BASE, json=payload)
    assert wrong.status_code == 409 and FAKE_KEYS['gemini'] not in wrong.text
    wrong = c.put(BASE, json={**payload, 'provider':'grok'})
    assert wrong.status_code == 422 and FAKE_KEYS['gemini'] not in wrong.text
    malformed = c.put(BASE, json={'key':FAKE_KEYS['gemini']})
    assert malformed.status_code == 400 and FAKE_KEYS['gemini'] not in malformed.text
    response = c.put(BASE, json=payload)
    assert response.status_code == 200 and FAKE_KEYS['gemini'] not in response.text
    assert not calls and response.json()['providers'][0]['configured']
    assert not other.get(BASE).json()['providers'][0]['configured']
    draft = {'provider':'gemini','model':MODELS['gemini'],'owner_scope':scope,'consent':True,
             'description':'a video about folding a paper boat','seconds':15,'scene_count':3}
    assert c.post(BASE+'/script-drafts',json={**draft,'consent':False}).status_code == 422
    assert other.post(BASE+'/script-drafts',json=draft).status_code == 409
    assert c.post(BASE+'/script-drafts',json={**draft,'model':'gemini-wrong'}).status_code == 409
    assert not calls
    started=c.post(BASE+'/script-drafts', json=draft)
    assert started.status_code == 202, started.text
    did=started.json()['id']
    for _ in range(50):
        item=c.get(BASE+'/script-drafts/'+did).json()
        if item['status'] != 'working':
            break
        time.sleep(.025)
    assert item['status']=='done', item
    assert item['result']['title']=='A paper boat' and len(item['result']['scenes'])==3
    assert item['model'].startswith('Gemini')
    assert len(calls)==1 and 'paper boat' in calls[0][2]
    assert FAKE_KEYS['gemini'] not in json.dumps(calls) and FAKE_KEYS['gemini'] not in json.dumps(item)
    assert c.get('/api/faceless/script-drafts/'+did).status_code==404
    assert other.get(BASE+'/script-drafts/'+did).status_code==404
    assert other.request('DELETE', BASE+'/gemini', json={'owner_scope':scope}).status_code==409
    assert c.request('DELETE', BASE+'/gemini', json={'owner_scope':scope}).status_code==200
    assert c.post(BASE+'/script-drafts',json=draft).status_code==409
    assert len(calls)==1 and not c.get(BASE).json()['providers'][0]['configured']
    monkeypatch.setenv('CLIPEX_NATIVE_AI_SETTINGS', '0')
    assert c.get(BASE).status_code==404
    script_writer._reset_for_tests()


def test_native_nonce_not_inherited_by_any_spawn(tmp_path):
    import os
    import subprocess
    import sys
    env = {k: os.environ[k] for k in ('SystemRoot','WINDIR','PATH','PATHEXT','TEMP','TMP','HOME','USERPROFILE','LOCALAPPDATA','APPDATA','HF_HOME','HF_HUB_OFFLINE','TRANSFORMERS_OFFLINE','CLIPPER_BIN') if k in os.environ}
    env.update(CLIPEX_NATIVE_AI_TOKEN=TOKEN, CLIPPER_DATA=str(tmp_path))
    code = (
        "import os,subprocess,sys; from clipper import api; "
        "assert api._NATIVE_CLOUD_TOKEN == 'a'*64; "
        "assert 'CLIPEX_NATIVE_AI_TOKEN' not in os.environ; "
        "subprocess.run([sys.executable,'-B','-c',"
        "'import os; assert \"CLIPEX_NATIVE_AI_TOKEN\" not in os.environ'],check=True)"
    )
    # No credential values are printed or read from the owner environment.
    subprocess.run([sys.executable, '-B', '-c', code], env=env, cwd=str(__import__('pathlib').Path(__file__).resolve().parents[1]),
                   capture_output=True, check=True, timeout=30)
