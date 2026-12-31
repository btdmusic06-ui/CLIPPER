"""Speech for 3D films, and opening a finished film in the editor."""
from __future__ import annotations

import asyncio
import base64
import sys
import types

import pytest

from clipper import voice_studio

VOICE = 'en-US-AvaMultilingualNeural'


def _fake_edge(monkeypatch, *, fail: int = 0, old: bool = False, silent: bool = False):
    """Stands in for edge-tts. `fail` requests break first; `old` rejects the newer option."""
    seen = {'lines': [], 'at_once': 0, 'most': 0, 'left': fail}

    class Communicate:
        def __init__(self, line, **options):
            if old and 'boundary' in options:
                raise TypeError("unexpected keyword argument 'boundary'")
            self.line = line
            seen['lines'].append((line, options))

        async def stream(self):
            seen['at_once'] += 1
            seen['most'] = max(seen['most'], seen['at_once'])
            try:
                await asyncio.sleep(0.01)
                if seen['left']:
                    seen['left'] -= 1
                    raise ConnectionError('network down')
                if not silent:
                    yield {'type': 'audio', 'data': self.line.encode()}
                for i, word in enumerate(self.line.split()):
                    yield {'type': 'WordBoundary', 'offset': i * 5_000_000, 'duration': 4_000_000, 'text': word}
            finally:
                seen['at_once'] -= 1

    monkeypatch.setitem(sys.modules, 'edge_tts', types.SimpleNamespace(Communicate=Communicate))
    monkeypatch.setattr(voice_studio, 'edge_available', lambda: True)
    return seen


def test_narrate_keeps_order_and_reports_words(monkeypatch):
    seen = _fake_edge(monkeypatch)
    lines = [f'line number {i}' for i in range(12)]
    out = voice_studio.narrate(lines, VOICE, rate=6, pitch=-2)
    assert [base64.b64decode(item['audio']).decode() for item in out] == lines
    assert out[3]['words'] == [
        {'text': 'line', 'start': 0.0, 'end': 0.4}, {'text': 'number', 'start': 0.5, 'end': 0.9}, {'text': '3', 'start': 1.0, 'end': 1.4},
    ]
    assert seen['most'] <= 4
    assert seen['lines'][0][1] == {'voice': VOICE, 'rate': '+6%', 'pitch': '-2Hz', 'boundary': 'WordBoundary'}


def test_narrate_retries_and_supports_older_edge_tts(monkeypatch):
    seen = _fake_edge(monkeypatch, fail=2, old=True)
    assert len(voice_studio.narrate(['Hello there'], VOICE)) == 1
    assert len(seen['lines']) == 3


@pytest.mark.parametrize('options', [{'fail': 99}, {'silent': True}])
def test_narrate_says_when_speech_fails(monkeypatch, options):
    _fake_edge(monkeypatch, **options)
    with pytest.raises(RuntimeError, match='Speech could not be made'):
        voice_studio.narrate(['Hello there'], VOICE)


def test_speech_never_calls_remote_when_disabled_without_local_voices(monkeypatch):
    monkeypatch.setenv('CLIPPER_NO_REMOTE_AI', '1')
    monkeypatch.setattr(voice_studio, 'local_voices', lambda: [])
    seen = _fake_edge(monkeypatch)
    with pytest.raises(RuntimeError, match='Install a local voice'):
        voice_studio.narrate(['Private film script'], VOICE)
    with pytest.raises(RuntimeError, match='Install a local voice'):
        voice_studio.synthesize('Private voiceover', VOICE)
    assert seen['lines'] == []


def test_narrate_limits(monkeypatch):
    _fake_edge(monkeypatch)
    with pytest.raises(ValueError):
        voice_studio.narrate([], VOICE)
    with pytest.raises(ValueError):
        voice_studio.narrate(['hi'] * (voice_studio.MAX_LINES + 1), VOICE)
    with pytest.raises(ValueError, match='whole script'):
        voice_studio.narrate(['x' * 599] * 40, VOICE)
    with pytest.raises(ValueError):
        voice_studio.narrate(['hi'], '--proxy=evil')


def test_film_endpoints(monkeypatch, tmp_path):
    from fastapi.testclient import TestClient

    monkeypatch.setenv('CLIPPER_DATA', str(tmp_path))
    from clipper import api

    monkeypatch.setattr(api, 'ROOT', tmp_path)
    client, anonymous = TestClient(api.app), TestClient(api.app)
    account = {'email': 'film@example.test', 'password': 'Synthetic-password-123'}
    assert client.post('/auth/register', json=account).status_code == 201
    assert client.post('/auth/login', json=account).status_code == 200

    calls = []

    def narrate(lines, voice, rate=0, pitch=0):
        calls.append((lines, voice, rate, pitch))
        return [{'audio': 'QQ==', 'words': []} for _ in lines]

    monkeypatch.setattr(api.voice_studio, 'narrate', narrate)
    body = {'lines': ['One.', 'Two.'], 'voice': VOICE, 'rate': 4, 'pitch': 2}
    assert client.post('/api/voice-studio/narrate', json=body).json() == {'lines': [{'audio': 'QQ==', 'words': []}] * 2}
    assert calls == [(['One.', 'Two.'], VOICE, 4, 2)]
    assert anonymous.post('/api/voice-studio/narrate', json=body).status_code in (401, 403)
    for bad in ({'lines': []}, {'lines': ['']}, {'lines': ['x' * 601]}, {'lines': ['hi'] * 41}, {'rate': 500}, {'voice': 'x'}):
        assert client.post('/api/voice-studio/narrate', json={**body, **bad}).status_code == 422

    def offline(*_args, **_kwargs):
        raise RuntimeError('Speech could not be made: no network')

    monkeypatch.setattr(api.voice_studio, 'narrate', offline)
    reply = client.post('/api/voice-studio/narrate', json=body)
    assert reply.status_code == 503 and 'no network' in reply.json()['detail']

    staged = {}

    def stage(video, **options):
        staged.update(options, name=video.filename)
        return {'id': 'a' * 32, 'status': 'queued'}

    monkeypatch.setattr(api, '_stage_local_video', stage)
    video = {'video': ('film.mp4', b'\0\0\0\x18ftypmp42', 'video/mp4')}
    assert client.post('/api/films/open-in-editor', files=video, data={'title': '  My film '}).status_code == 202
    assert staged['query'] == 'My film' and staged['manual_import_only'] is True and staged['caption_mode'] == 'source'
    assert staged['source_meta'] == {'title': 'My film', 'origin': 'film3d'}
    assert client.post('/api/films/open-in-editor', files=video, data={'title': 'x' * 121}).status_code == 422
    assert anonymous.post('/api/films/open-in-editor', files=video, data={'title': 'x'}).status_code in (401, 403)


def test_local_tts_narrate_and_offline_fallback(monkeypatch):
    calls = []

    def fake_local_wav(text, voice, out_wav):
        calls.append((text, voice))
        out_wav.write_bytes(b'RIFF\x24\x00\x00\x00WAVEfmt ')
        return ([{'text': w, 'start': i * 0.3, 'end': i * 0.3 + 0.25} for i, w in enumerate(text.split())], 0.9)

    monkeypatch.setattr(voice_studio, '_synthesize_local_wav', fake_local_wav)
    monkeypatch.setattr(voice_studio, 'local_voices', lambda: [
        {'id': 'local:kokoro:am_michael', 'name': 'Kokoro · Michael', 'locale': 'en-US', 'language': 'English (United States)', 'language_code': 'en', 'gender': 'male', 'personalities': ['Neural', 'Local'], 'styles': ['Local', 'Narration'], 'local': True, 'engine': 'kokoro'},
        {'id': 'local:kokoro:af_heart', 'name': 'Kokoro · Heart', 'locale': 'en-US', 'language': 'English (United States)', 'language_code': 'en', 'gender': 'female', 'personalities': ['Neural', 'Local'], 'styles': ['Local', 'Narration'], 'local': True, 'engine': 'kokoro'},
    ])
    out = voice_studio.narrate(['Hello stickman.', 'Hello freestyle.'], 'local:kokoro:am_michael')
    assert len(out) == 2
    assert out[0]['mime'] == 'audio/wav'
    assert base64.b64decode(out[0]['audio']).startswith(b'RIFF')
    assert [w['text'] for w in out[0]['words']] == ['Hello', 'stickman.']

    monkeypatch.setenv('CLIPPER_NO_REMOTE_AI', '1')
    voices = voice_studio.list_voices()
    assert [v['id'] for v in voices] == ['local:kokoro:am_michael', 'local:kokoro:af_heart']
    calls.clear()
    out_offline = voice_studio.narrate(['Offline line.'], VOICE)
    assert len(out_offline) == 1 and out_offline[0]['mime'] == 'audio/wav'
    assert calls == [('Offline line.', 'local:kokoro:af_heart')]
