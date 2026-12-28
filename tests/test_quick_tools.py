"""Voice Studio, background removal and caption translation (CLIPEX 1.0.18 quick tools)."""

import io

import numpy as np
import pytest
from PIL import Image

from clipper import caption_translate, cutout, voice_studio


# --- Voice Studio ---

def test_normalise_voice_reads_name_language_and_styles():
    voice = voice_studio.normalise_voice({
        'ShortName': 'en-US-AndrewMultilingualNeural',
        'Locale': 'en-US',
        'FriendlyName': 'Microsoft AndrewMultilingual Online (Natural) - English (United States)',
        'Gender': 'Male',
        'VoiceTag': {'ContentCategories': ['Conversation', 'Copilot'], 'VoicePersonalities': ['Warm', 'Confident']},
    })
    assert voice == {
        'id': 'en-US-AndrewMultilingualNeural',
        'name': 'Andrew Multilingual',
        'locale': 'en-US',
        'language': 'English (United States)',
        'language_code': 'en',
        'gender': 'male',
        'personalities': ['Warm', 'Confident'],
        'styles': ['Conversational', 'Multilingual'],
    }


@pytest.mark.parametrize('short', ['zh-CN-liaoning-XiaobeiNeural', 'iu-Cans-CA-SiqiniqNeural', 'fil-PH-BlessicaNeural'])
def test_voice_ids_with_regions_and_scripts_are_accepted(short):
    assert voice_studio.normalise_voice({'ShortName': short, 'FriendlyName': short})['id'] == short


@pytest.mark.parametrize('short', ['', '../etc', 'en-US-Jenny', '-f.env', 'en-US-JennyNeural; rm'])
def test_bad_voice_ids_are_dropped(short):
    assert voice_studio.normalise_voice({'ShortName': short}) is None


def test_validate_request_rejects_empty_long_or_out_of_range_input():
    with pytest.raises(ValueError, match='Type the text'):
        voice_studio.validate_request('   ', 'en-US-JennyNeural', 0, 0)
    with pytest.raises(ValueError, match='under'):
        voice_studio.validate_request('a' * (voice_studio.MAX_TEXT + 1), 'en-US-JennyNeural', 0, 0)
    with pytest.raises(ValueError, match='Choose a voice'):
        voice_studio.validate_request('Hello', 'not a voice', 0, 0)
    with pytest.raises(ValueError, match='Speed'):
        voice_studio.validate_request('Hello', 'en-US-JennyNeural', 101, 0)
    with pytest.raises(ValueError, match='Pitch'):
        voice_studio.validate_request('Hello', 'en-US-JennyNeural', 0, -51)
    assert voice_studio.validate_request(' Hi\x00 there ', 'en-US-JennyNeural', 10, -5) == 'Hi there'


def test_synthesize_joins_chunks(monkeypatch, tmp_path):
    calls = []

    def fake_chunk(text, voice, rate, pitch, out):
        calls.append((text, voice, rate, pitch))
        out.write_bytes(b'ID3' + text.encode())

    monkeypatch.setattr(voice_studio, 'edge_available', lambda: True)
    monkeypatch.setattr(voice_studio, '_speak_chunk', fake_chunk)
    audio = voice_studio.synthesize('Short line.', 'en-GB-SoniaNeural', rate=20, pitch=-10)
    assert audio == b'ID3Short line.'
    assert calls == [('Short line.', 'en-GB-SoniaNeural', 20, -10)]


# --- Caption translation ---

def test_translation_keeps_timings_and_order():
    segments = [{'start': 0.0, 'end': 1.2, 'text': 'Hello'}, {'start': 1.2, 'end': 2.5, 'text': 'Thanks'}]
    translated, engine = caption_translate.translate_segments(
        segments, 'es', generate=lambda prompt: '["Hola", "Gracias"]'
    )
    assert engine == 'supplied'
    assert translated == [{'start': 0.0, 'end': 1.2, 'text': 'Hola'}, {'start': 1.2, 'end': 2.5, 'text': 'Gracias'}]


def test_translation_retries_one_by_one_when_a_batch_loses_lines():
    replies = iter(['["Uno"]', '["Bonjour"]', '["Merci"]'])
    segments = [{'start': 0, 'end': 1, 'text': 'Hello'}, {'start': 1, 'end': 2, 'text': 'Thanks'}]
    translated, _ = caption_translate.translate_segments(segments, 'fr', generate=lambda prompt: next(replies))
    assert [s['text'] for s in translated] == ['Bonjour', 'Merci']


def test_translation_reads_numbered_lines_and_strips_thinking():
    reply = '<think>plan</think>\n1. Hallo\n2. Danke'
    translated, _ = caption_translate.translate_segments(
        [{'start': 0, 'end': 1, 'text': 'Hello'}, {'start': 1, 'end': 2, 'text': 'Thanks'}], 'de', generate=lambda p: reply
    )
    assert [s['text'] for s in translated] == ['Hallo', 'Danke']


def test_translation_rejects_unknown_language_and_empty_input():
    with pytest.raises(ValueError, match='language'):
        caption_translate.translate_segments([{'start': 0, 'end': 1, 'text': 'x'}], 'xx', generate=lambda p: '[]')
    with pytest.raises(ValueError, match='no captions'):
        caption_translate.translate_segments([], 'es', generate=lambda p: '[]')


def test_translation_without_ollama_says_what_is_missing(monkeypatch):
    monkeypatch.setattr(caption_translate.provider_routes, 'verified_model', lambda: '')
    with pytest.raises(RuntimeError, match='Ollama'):
        caption_translate.translate_segments([{'start': 0, 'end': 1, 'text': 'Hi'}], 'es')


@pytest.fixture
def no_jobs(monkeypatch):
    monkeypatch.setattr(caption_translate, '_jobs', {})


def test_translation_job_says_working_until_it_finishes(no_jobs):
    import threading

    release, calls = threading.Event(), []

    def slow(prompt):
        calls.append(prompt)
        release.wait(5)
        return '["Hola"]'

    segments = [{'start': 0.0, 'end': 1.0, 'text': 'Hello'}]
    assert caption_translate.translate_job('acct', 'p:1', segments, 'es', wait=0.05, generate=slow) == ('working', None)
    # Asking again joins the same job instead of starting another one.
    assert caption_translate.translate_job('acct', 'p:1', segments, 'es', wait=0.05, generate=slow) == ('working', None)
    release.set()
    state, (translated, engine) = caption_translate.translate_job('acct', 'p:1', segments, 'es', wait=5, generate=slow)
    assert state == 'done' and translated == [{'start': 0.0, 'end': 1.0, 'text': 'Hola'}] and engine == 'supplied'
    assert len(calls) == 1


def test_translation_job_checks_input_first_and_reports_failures(no_jobs):
    segments = [{'start': 0.0, 'end': 1.0, 'text': 'Hello'}]
    with pytest.raises(ValueError):
        caption_translate.translate_job('acct', 'p:1', segments, 'xx', generate=lambda p: '[]')
    assert caption_translate._jobs == {}

    def broken(prompt):
        raise RuntimeError('Ollama did not answer: refused')

    with pytest.raises(RuntimeError, match='Ollama'):
        caption_translate.translate_job('acct', 'p:1', segments, 'es', wait=5, generate=broken)
    assert caption_translate._jobs == {}  # a failed job is not kept, so the next try starts afresh


def test_translation_jobs_are_limited_per_account(no_jobs):
    import threading

    release = threading.Event()

    def slow(prompt):
        release.wait(5)
        return '["x"]'

    try:
        for n in range(caption_translate.MAX_JOBS_PER_OWNER):
            seg = [{'start': 0.0, 'end': 1.0, 'text': f'line {n}'}]
            assert caption_translate.translate_job('acct', 'p:1', seg, 'es', wait=0.01, generate=slow)[0] == 'working'
        with pytest.raises(caption_translate.Busy):
            caption_translate.translate_job('acct', 'p:1', [{'start': 0.0, 'end': 1.0, 'text': 'more'}], 'es', wait=0.01, generate=slow)
        # Another account is not held up by the first one's limit.
        assert caption_translate.translate_job('other', 'p:1', [{'start': 0.0, 'end': 1.0, 'text': 'more'}], 'es', wait=0.01, generate=slow)[0] == 'working'
    finally:
        release.set()


# --- Background removal ---

def _png(size=(64, 48), color=(200, 30, 30)) -> bytes:
    buffer = io.BytesIO()
    Image.new('RGB', size, color).save(buffer, format='PNG')
    return buffer.getvalue()


def test_mask_from_prediction_scales_to_photo_size_and_full_range():
    pred = np.array([[[0.2, 0.6], [0.6, 1.0]]], dtype=np.float32)
    mask = cutout.mask_from_prediction(pred, (40, 30))
    assert mask.size == (40, 30) and mask.mode == 'L'
    values = np.asarray(mask)
    assert values.min() == 0 and values.max() == 255


def test_load_image_rejects_non_images_and_oversize(monkeypatch):
    with pytest.raises(ValueError, match='Choose a photo'):
        cutout.load_image(b'')
    with pytest.raises(ValueError, match='not a photo'):
        cutout.load_image(b'not an image at all')
    monkeypatch.setattr(cutout, 'MAX_UPLOAD', 10)
    with pytest.raises(ValueError, match='20 MB'):
        cutout.load_image(_png())


def test_remove_background_uses_the_model_mask(monkeypatch):
    class FakeInput:
        name = 'input'

    class FakeSession:
        def get_inputs(self):
            return [FakeInput()]

        def run(self, _outputs, feeds):
            assert feeds['input'].shape == (1, 3, cutout.INPUT_SIZE, cutout.INPUT_SIZE)
            pred = np.zeros((1, 1, cutout.INPUT_SIZE, cutout.INPUT_SIZE), dtype=np.float32)
            pred[:, :, :, cutout.INPUT_SIZE // 2:] = 1.0  # right half is the subject
            return [pred]

    monkeypatch.setattr(cutout, '_get_session', lambda: FakeSession())
    out = Image.open(io.BytesIO(cutout.remove_background(_png((80, 40)))))
    assert out.mode == 'RGBA' and out.size == (80, 40)
    alpha = np.asarray(out)[:, :, 3]
    assert alpha[:, :30].max() < 30 and alpha[:, 50:].min() > 225


def test_status_before_download(monkeypatch, tmp_path):
    monkeypatch.setattr(cutout, 'model_path', lambda: tmp_path / 'models' / cutout.MODEL_NAME)
    state = cutout.status()
    assert state['ready'] is False and state['downloading'] is False and state['size_mb'] == cutout.MODEL_MB


# --- API endpoints ---

def test_quick_tool_endpoints(monkeypatch, tmp_path):
    from contextlib import closing

    from fastapi.testclient import TestClient

    monkeypatch.setenv('CLIPPER_DATA', str(tmp_path))
    from clipper import accounts, api

    monkeypatch.setattr(api, 'ROOT', tmp_path)
    client, anonymous = TestClient(api.app), TestClient(api.app)
    password = 'Synthetic-password-123'
    assert client.post('/auth/register', json={'email': 'voice@example.test', 'password': password}).status_code == 201
    assert client.post('/auth/login', json={'email': 'voice@example.test', 'password': password}).status_code == 200

    voices = [{'id': 'en-GB-SoniaNeural', 'name': 'Sonia'}]
    monkeypatch.setattr(api.voice_studio, 'list_voices', lambda refresh=False: voices)
    monkeypatch.setattr(api.voice_studio, 'synthesize', lambda text, voice, rate=0, pitch=0: b'ID3audio')
    assert client.get('/api/voice-studio/voices').json()['voices'] == voices
    spoken = client.post('/api/voice-studio/speak', json={'text': 'Hello there', 'voice': 'en-GB-SoniaNeural'})
    assert spoken.status_code == 200 and spoken.headers['content-type'] == 'audio/mpeg' and spoken.content == b'ID3audio'
    assert client.post('/api/voice-studio/speak', json={'text': '', 'voice': 'en-GB-SoniaNeural'}).status_code == 422
    assert anonymous.post('/api/voice-studio/speak', json={'text': 'Hi', 'voice': 'en-GB-SoniaNeural'}).status_code in (401, 403)

    def no_voices(refresh=False):
        raise RuntimeError('Voice Studio needs the edge-tts package in the video engine.')

    monkeypatch.setattr(api.voice_studio, 'list_voices', no_voices)
    assert client.get('/api/voice-studio/voices').status_code == 503

    monkeypatch.setattr(api.cutout, 'model_path', lambda: tmp_path / 'models' / api.cutout.MODEL_NAME)
    assert client.get('/api/cutout/status').json()['ready'] is False
    missing = client.post('/api/cutout', files={'image': ('photo.png', _png(), 'image/png')})
    assert missing.status_code == 409 and 'Download' in missing.json()['detail']
    assert client.post('/api/cutout', files={'image': ('x.txt', b'nope', 'text/plain')}).status_code == 422
    assert anonymous.get('/api/cutout/status').status_code in (401, 403)

    body = {'language': 'es', 'segments': [{'start': 0, 'end': 1, 'text': 'Hello'}]}
    assert client.post('/projects/nope/clips/1/captions/translate', json=body).status_code == 404
    with closing(accounts.connect(tmp_path / 'jobs.db')):
        pass


def test_caption_translation_endpoint_can_answer_in_steps(monkeypatch, tmp_path, no_jobs):
    import threading

    from fastapi.testclient import TestClient

    monkeypatch.setenv('CLIPPER_DATA', str(tmp_path))
    from clipper import api

    monkeypatch.setattr(api, 'ROOT', tmp_path)
    client = TestClient(api.app)
    password = 'Synthetic-password-123'
    assert client.post('/auth/register', json={'email': 'captions@example.test', 'password': password}).status_code == 201
    assert client.post('/auth/login', json={'email': 'captions@example.test', 'password': password}).status_code == 200
    monkeypatch.setattr(api, 'clip_list', lambda id, owner, require_write=False: [{'index': 1}])
    release = threading.Event()

    def slow(prompt):
        release.wait(5)
        return '["Hola"]'

    monkeypatch.setattr(caption_translate, '_ollama_generate', lambda: (slow, 'ollama:test'))
    monkeypatch.setattr(api.caption_translate, 'POLL_WAIT', 0.05)
    body = {'language': 'es', 'segments': [{'start': 0, 'end': 1, 'text': 'Hello'}]}
    url = '/projects/' + 'a' * 32 + '/clips/1/captions/translate?poll=1'
    first = client.post(url, json=body)
    assert first.status_code == 202 and first.json()['status'] == 'working'
    release.set()
    monkeypatch.setattr(api.caption_translate, 'POLL_WAIT', 5)
    done = client.post(url, json=body)
    assert done.status_code == 200
    assert done.json() == {'language': 'es', 'engine': 'ollama:test', 'segments': [{'start': 0.0, 'end': 1.0, 'text': 'Hola'}]}
    assert client.post(url, json={**body, 'language': 'xx'}).status_code == 422


def test_translation_rejects_broken_single_retry_without_relabeling_source():
    original = [{'start': 0, 'end': 1, 'text': 'Original sentence'}]
    with pytest.raises(RuntimeError, match='original captions are unchanged'):
        caption_translate.translate_segments(original, 'es', generate=lambda _: 'not a translation array')
    assert original[0]['text'] == 'Original sentence'


def test_english_dub_does_not_assume_source_language(monkeypatch):
    from clipper import dubbing
    monkeypatch.setattr(caption_translate.provider_routes, 'verified_model', lambda: '')
    with pytest.raises(RuntimeError, match='requires Ollama'):
        dubbing.translate_text('Bonjour', 'en')
    assert dubbing.translate_text('Bonjour', 'en', supplied_text='Hello') == ('Hello', 'supplied')
