"""Synthetic local Ollama protocol tests; no actual model/server/network."""
import json
import http.client
from pathlib import Path

import pytest
from clipper import faceless_desk, provider_routes, script_writer


VERIFIED = {'details': {'quantization_level': 'Q4_K_M'},
            'model_info': {'general.architecture': 'qwen35'},
            'capabilities': ['completion']}
TAGS = {'models': [
    {'name': 'pilot3-qwen4b:f16', 'size': 8_000_000_000},
    {'name': 'qwen3.5:4b', 'size': 3_000_000_000},
    {'name': 'remote:cloud'}, {'name': 'remotealias', 'remote_host': 'example.invalid'},
    {'name': 'embed-model:v1'}, {'name': 'https://example.invalid/foo'},
    'malformed metadata',
]}


def fake_http(monkeypatch, handler):
    calls = []
    monkeypatch.setenv('CLIPPER_OLLAMA_URL', 'http://localhost:11434')
    monkeypatch.setenv('CLIPPER_OLLAMA_MODEL','')
    class Response:
        def __init__(self,status,body):
            self.status = status
            self.body = json.dumps(body).encode()
        def read(self, limit):
            return self.body[:limit]
    class Connection:
        def __init__(self,host,port,timeout):
            assert host == '127.0.0.1' and port == 11434
        def request(self,method,path,body=None,headers=None):
            data = json.loads(body) if body is not None else None
            self.call = (path, data)
            calls.append(self.call)
        def getresponse(self):
            status, body = handler(*self.call)
            return Response(status,body)
        def close(self):
            pass
    monkeypatch.setattr(http.client,'HTTPConnection',Connection)
    return calls


def test_priority_prefers_verified_light_model_over_first_pilot_tag(monkeypatch):
    def handler(path, data):
        if path == '/api/tags':
            return 200, TAGS
        if path == '/api/show':
            assert data['model'] == 'qwen3.5:4b'
            return 200, VERIFIED
        assert path == '/api/generate' and data['model'] == 'qwen3.5:4b'
        assert data['prompt'] == 'Synthetic private topic' and data['stream'] is False
        return 200, {'response':'{"title":"Test"}', 'unexpected':'not exported'}
    calls = fake_http(monkeypatch,handler)
    result = faceless_desk.local_writer('Synthetic private topic',2,diagnostics=True)
    assert result == ('{"title":"Test"}','ollama:qwen3.5:4b')
    assert [a for a,_ in calls] == ['/api/tags','/api/show','/api/generate']


def test_explicit_verified_preference_and_rejection_of_remote_preference(monkeypatch):
    shown=[]
    def lookup(path,data=None):
        if path == '/api/tags':
            return TAGS
        shown.append(data['model'])
        return VERIFIED
    assert provider_routes.verified_model(lookup, preferred='pilot3-qwen4b:f16') == 'pilot3-qwen4b:f16'
    assert shown == ['pilot3-qwen4b:f16']
    shown.clear()
    assert provider_routes.verified_model(lookup, preferred='remotealias') == 'qwen3.5:4b'
    assert shown == ['qwen3.5:4b']


def test_remote_and_malformed_show_metadata_never_reach_generation(monkeypatch):
    def handler(path,data):
        if path == '/api/tags':
            return 200, {'models':[{'name':'qwen3.5:4b'}, {'name':'lfm3:1.7b'},
                                   {'name':'qwen3.5:9b'}, {'name':'cloud:alias'}, {'name':'embed-model:v1'}]}
        assert path == '/api/show'
        if data['model']=='qwen3.5:4b':
            return 200, {**VERIFIED, 'remote_model':'private-provider-name'}
        if data['model']=='lfm3:1.7b':
            return 200, {**VERIFIED, 'capabilities':['embedding']}
        return 200, {'details':['invalid'] , 'model_info': 'private response'}
    calls=fake_http(monkeypatch,handler)
    with pytest.raises(faceless_desk.LocalWriterError,match='No eligible installed local text model') as err:
        faceless_desk.local_writer('Synthetic private topic',3,diagnostics=True)
    assert 'private-provider' not in str(err.value)
    assert [a for a,_ in calls] == ['/api/tags','/api/show','/api/show','/api/show']


def test_distinct_service_list_nonresponse_and_timeout_diagnostics(monkeypatch):
    def absent(path,data):
        raise ConnectionRefusedError('private local details')
    fake_http(monkeypatch, absent)
    with pytest.raises(script_writer.NoModel,match='Local Ollama is not responding') as err:
        script_writer.ask_model('A short synthetic story about paper boats',30)
    assert str(err.value).count('Start Ollama') == 1
    assert 'private local details' not in str(err.value)

    fake_http(monkeypatch, lambda path,data: (503,{'error':'private upstream details'}))
    with pytest.raises(script_writer.NoModel,match='did not provide its installed model list'):
        script_writer.ask_model('A short synthetic story about paper boats',30)

    def no_answer(path,data):
        if path == '/api/tags': return 200,TAGS
        if path == '/api/show': return 200,VERIFIED
        return 503,{'error':'private model failure'}
    calls=fake_http(monkeypatch,no_answer)
    with pytest.raises(script_writer.NoModel,match='returned no storyline') as err:
        script_writer.ask_model('A short synthetic story about paper boats',30)
    assert not 'private model failure' in str(err.value)
    assert [a for a,_ in calls].count('/api/generate') == 1

    def timeout(path,data):
        if path == '/api/tags': return 200,TAGS
        if path == '/api/show': return 200,VERIFIED
        raise TimeoutError('private runtime details')
    calls=fake_http(monkeypatch,timeout)
    with pytest.raises(script_writer.NoModel,match='did not answer in time'):
        script_writer.ask_model('A short synthetic story about paper boats',30)
    assert [a for a,_ in calls].count('/api/generate') == 1


def test_nonloopback_config_never_opens_connection(monkeypatch):
    for url in ('https://example.invalid','http://127.0.0.1.example.invalid','http://user:pass@127.0.0.1:11434','http://127.0.0.1:bad'):
        monkeypatch.setenv('CLIPPER_OLLAMA_URL',url)
        monkeypatch.setattr(http.client,'HTTPConnection',lambda *a,**kw: pytest.fail('must not connect'))
        with pytest.raises(script_writer.NoModel,match='local Ollama address'):
            script_writer.ask_model('A short synthetic story about paper boats',30)


def test_failed_show_check_skips_to_next_verified_local_candidate(monkeypatch):
    checked=[]
    def lookup(path,data=None):
        if path=='/api/tags': return TAGS
        checked.append(data['model'])
        if data['model']=='qwen3.5:4b':
            raise TimeoutError()
        return VERIFIED
    assert provider_routes.verified_model(lookup,preferred='')=='pilot3-qwen4b:f16'
    assert checked==['qwen3.5:4b','pilot3-qwen4b:f16']
