"""Transcription uses faster-whisper's batched pipeline on CUDA, with a sequential fallback."""
from types import SimpleNamespace
from unittest.mock import patch

import faster_whisper
import pytest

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


def test_batched_failure_falls_back_to_sequential_on_same_device(fakes):
    FakePipeline.fail_next = True
    words, meta = ingestion._run_whisper('x.mp4', 'small', 'cuda', 'float16', None)

    assert [w['text'] for w in words] == ['Sequential.']
    assert meta['device'] == 'cuda'
    assert meta['batch_size'] == 0
    assert 'out of memory' in meta['batched_error']
