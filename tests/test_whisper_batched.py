"""Transcription uses faster-whisper's batched pipeline on CUDA, with a sequential fallback."""
from types import SimpleNamespace
from unittest.mock import patch

import pytest

faster_whisper = pytest.importorskip('faster_whisper')

from clipper import ingestion


def _segments(text='Hello.'):
    word = SimpleNamespace(start=0.0, end=0.5, word=text, probability=0.9)
    return [SimpleNamespace(start=0.0, end=0.5, text=text, words=[word])]


INFO = SimpleNamespace(language='en', language_probability=0.99, duration=0.5)


class FakeModel:
    def __init__(self):
        self.calls = []

    def transcribe(self, audio, **kwargs):
        self.calls.append(kwargs)
        return iter(_segments('Sequential.')), INFO


class FakePipeline:
    instances = []

    def __init__(self, model):
        self.model = model
        self.calls = []
        FakePipeline.instances.append(self)

    def transcribe(self, audio, **kwargs):
        self.calls.append(kwargs)
        if FakePipeline.fail_next:
            raise RuntimeError('CUDA out of memory')
        return iter(_segments('Batched.')), INFO


@pytest.fixture
def fakes(monkeypatch):
    model = FakeModel()
    FakePipeline.instances = []
    FakePipeline.fail_next = False
    monkeypatch.delenv('CLIPPER_WHISPER_BATCH', raising=False)
    with patch.object(ingestion, '_get_whisper_model', return_value=model), \
            patch.object(ingestion, '_decode_audio_16k_mono', return_value=[0.0] * 16000), \
            patch.object(faster_whisper, 'BatchedInferencePipeline', FakePipeline):
        yield model


def test_cuda_uses_batched_pipeline_with_word_timestamps(fakes):
    words, meta = ingestion._run_whisper('x.mp4', 'small', 'cuda', 'float16', 'en')

    assert [w['text'] for w in words] == ['Batched.']
    call = FakePipeline.instances[0].calls[0]
    assert call['batch_size'] == 16
    assert call['word_timestamps'] is True
    assert call['vad_filter'] is True
    assert call['language'] == 'en'
    assert meta['batch_size'] == 16
    assert fakes.calls == []


def test_cpu_stays_sequential(fakes):
    words, meta = ingestion._run_whisper('x.mp4', 'small', 'cpu', 'int8', None)

    assert [w['text'] for w in words] == ['Sequential.']
    assert FakePipeline.instances == []
    assert meta['batch_size'] == 0


def test_batch_size_env_overrides_and_zero_disables(fakes, monkeypatch):
    monkeypatch.setenv('CLIPPER_WHISPER_BATCH', '8')
    ingestion._run_whisper('x.mp4', 'small', 'cuda', 'float16', None)
    assert FakePipeline.instances[-1].calls[-1]['batch_size'] == 8

    monkeypatch.setenv('CLIPPER_WHISPER_BATCH', '0')
    words, meta = ingestion._run_whisper('x.mp4', 'small', 'cuda', 'float16', None)
    assert [w['text'] for w in words] == ['Sequential.']
    assert meta['batch_size'] == 0


def _language_passed(monkeypatch, requested, env=None):
    seen = []

    def fake_run(path, size, device, compute_type, language):
        seen.append(language)
        return [], {'device': device}

    if env is None:
        monkeypatch.delenv('CLIPPER_WHISPER_LANGUAGE', raising=False)
    else:
        monkeypatch.setenv('CLIPPER_WHISPER_LANGUAGE', env)
    with patch.object(ingestion.media_env, 'capabilities', return_value={'cuda': {'available': False}}), \
            patch.object(ingestion, '_run_whisper', side_effect=fake_run):
        ingestion.transcribe_video('x.mp4', language=requested)
    return seen[0]


@pytest.mark.parametrize('requested', [None, '', '  '])
def test_unset_language_defaults_to_english(monkeypatch, requested):
    assert _language_passed(monkeypatch, requested) == 'en'


def test_explicit_language_and_auto_are_respected(monkeypatch):
    assert _language_passed(monkeypatch, 'fr') == 'fr'
    assert _language_passed(monkeypatch, 'auto') is None


def test_default_language_env_override(monkeypatch):
    assert _language_passed(monkeypatch, None, env='es') == 'es'
    assert _language_passed(monkeypatch, None, env='auto') is None


def _w(texts, step=0.5):
    return [{'start': i * step, 'end': i * step + 0.4, 'text': t} for i, t in enumerate(texts)]


def test_collapse_repeats_cuts_long_phrase_loops():
    words = _w(['If', 'you', 'compare'] + ["Who's", 'that?'] * 11 + ['Bye.'])
    out = [w['text'] for w in ingestion.collapse_repeats(words)]
    assert out == ['If', 'you', 'compare'] + ["Who's", 'that?'] * 3 + ['Bye.']


def test_collapse_repeats_cuts_single_token_and_symbol_loops():
    out = [w['text'] for w in ingestion.collapse_repeats(_w(['\u17d2'] * 9 + ['We', 'adapt.'] * 15))]
    assert out == ['\u17d2'] * 3 + ['We', 'adapt.'] * 3


def test_collapse_repeats_keeps_normal_repetition():
    texts = ['No,', 'no,', 'no,', 'no,', 'no.', 'They', 'used', 'to', 'beat', 'us.', 'They', 'used', 'to', 'beat', 'us.']
    assert [w['text'] for w in ingestion.collapse_repeats(_w(texts))] == texts


def test_whisper_output_passes_through_repeat_guard(fakes):
    loop = [SimpleNamespace(start=i * 0.5, end=i * 0.5 + 0.4, word=' Okay.', probability=0.9) for i in range(10)]
    fakes.transcribe = lambda audio, **kw: (iter([SimpleNamespace(start=0, end=5, text='', words=loop)]), INFO)
    words, _ = ingestion._run_whisper('x.mp4', 'small', 'cpu', 'int8', 'en')
    assert [w['text'] for w in words] == ['Okay.'] * 3


def test_batched_failure_falls_back_to_sequential_on_same_device(fakes):
    FakePipeline.fail_next = True
    words, meta = ingestion._run_whisper('x.mp4', 'small', 'cuda', 'float16', None)

    assert [w['text'] for w in words] == ['Sequential.']
    assert meta['device'] == 'cuda'
    assert meta['batch_size'] == 0
    assert 'out of memory' in meta['batched_error']


MISSING = 'Library cublas64_12.dll is not found or cannot be loaded'


def test_missing_cuda_library_is_not_retried_on_the_same_model(fakes):
    """After this error the model hangs forever, so asking it again would leave the project stuck."""
    with patch.object(FakePipeline, 'transcribe', side_effect=RuntimeError(MISSING)), \
            pytest.raises(RuntimeError, match='cublas64_12'):
        ingestion._run_whisper('x.mp4', 'small', 'cuda', 'float16', None)
    assert fakes.calls == []


def test_missing_cuda_library_uses_the_cpu_from_then_on(monkeypatch):
    devices = []

    def fake_run(path, size, device, compute_type, language):
        devices.append(device)
        if device == 'cuda':
            raise RuntimeError(MISSING)
        return [], {'device': device}

    monkeypatch.delenv('CLIPPER_WHISPER_DEVICE', raising=False)
    monkeypatch.setattr(ingestion, '_MISSING_CUDA_LIBRARY', None)
    with patch.object(ingestion.media_env, 'capabilities', return_value={'cuda': {'available': True}}), \
            patch.object(ingestion, '_run_whisper', side_effect=fake_run):
        for _ in range(2):
            _, meta = ingestion.transcribe_video('x.mp4')
            assert meta['fallback_from_cuda'] is True
            assert 'cublas64_12' in meta['cuda_error']
    assert devices == ['cuda', 'cpu', 'cpu']
