"""Focused optional-offline narration and image-cache tests. No models are loaded."""
import json
from pathlib import Path
from unittest.mock import patch

import pytest

from clipper import faceless_desk as d, faceless_kokoro as k, faceless_kokoro_worker as w

CONFIG = ('CLIPPER_KOKORO_MODEL', 'CLIPPER_KOKORO_VOICES', 'CLIPPER_KOKORO_PYTHON',
          'CLIPPER_KOKORO_EXTRA_SITE_PACKAGES', 'CLIPPER_KOKORO_WHISPER_MODEL',
          'CLIPPER_SDXL_MODEL_DIR', 'CLIPPER_MODELS')


@pytest.fixture(autouse=True)
def config_only(monkeypatch):
    for name in CONFIG:
        monkeypatch.delenv(name, raising=False)
    k._probe.cache_clear()
    yield
    k._probe.cache_clear()


def fixture_model(path):
    for name in ('unet', 'vae', 'text_encoder', 'text_encoder_2', 'tokenizer', 'tokenizer_2', 'scheduler'):
        (path/name).mkdir(parents=True)
    for name in ('unet', 'vae', 'text_encoder', 'text_encoder_2'):
        (path/name/'test.fp16.safetensors').write_bytes(b'test-only')
    (path/'model_index.json').write_text(json.dumps({
        '_class_name':'StableDiffusionXLPipeline',
        **{key: [library, sorted(classes)[0]] for key, (library, classes) in d._MODEL_COMPONENTS['sdxl'].items()}
    }), encoding='utf-8')


def test_explicit_picture_cache_and_status_never_reveal_paths(tmp_path, monkeypatch):
    worker = tmp_path/'python.exe'
    worker.touch()
    directory = tmp_path/'private-label'/'sdxl'
    fixture_model(directory)
    monkeypatch.setenv('CLIPPER_SDXL_MODEL_DIR', str(directory))
    assert d.sdxl_snapshot(tmp_path/'not-existing-cache') == directory
    status = d.picture_status(worker, tmp_path/'not-existing-cache')
    assert status['available'] and 'CUDA' in status['reason']
    assert 'private-label' not in json.dumps(status)
    monkeypatch.setenv('CLIPPER_SDXL_MODEL_DIR', 'https://forbidden.invalid/model')
    assert not d.picture_status(worker, tmp_path/'not-existing-cache')['available']


def test_optional_voice_no_config_does_not_probe():
    with patch.object(k, '_worker', side_effect=AssertionError('Do not start a voice worker without configuration.')):
        assert k.config() is None
        assert not k.status()['available']


def test_optional_voice_probe_only_supported_presets_and_private_status(tmp_path, monkeypatch):
    model = tmp_path/'named-private-model.onnx'
    voices = tmp_path/'private-voice-pack.bin'
    model.touch()
    voices.touch()
    monkeypatch.setenv('CLIPPER_KOKORO_MODEL', str(model))
    monkeypatch.setenv('CLIPPER_KOKORO_VOICES', str(voices))
    monkeypatch.setattr(k, '_worker', lambda config, request, timeout:
                        {'voices': ['af_heart', 'invented_voice'], 'whisper': False})
    status = k.status()
    assert status['available'] and [v['id'] for v in status['choices']] == ['local:kokoro:af_heart']
    assert 'private-model' not in json.dumps(status) and 'private-voice-pack' not in json.dumps(status)
    assert status['timing'] == 'estimated'
    with pytest.raises(RuntimeError, match='no longer available'):
        k.synthesize('This voice is not installed', tmp_path/'narration.wav', 'local:kokoro:invented_voice')
    monkeypatch.setenv('CLIPPER_KOKORO_EXTRA_SITE_PACKAGES', 'relative/untrusted/path')
    assert not k.status()['available']


def test_phrase_segmentation_and_real_clock_estimation():
    text = 'The rain stopped. The little cup cooled on the table! One short line remained.'
    pieces = w.phrases(text)
    assert len(pieces) == 3
    assert ' '.join(pieces) == text
    assert all(len(p) <= 170 for p in w.phrases('word '*200))
    timed = w.estimate_phrase(pieces[0].split(), 1.0, 1.8)
    assert timed[0]['start'] == 1
    assert timed[-1]['end'] == pytest.approx(2.8)
    assert [t['text'] for t in timed] == pieces[0].split()


def test_whisper_adopt_only_exact_words_and_valid_timing():
    original = ['Hello,', 'world.']
    heard = [{'text':'hello', 'start':.1, 'end':.42}, {'text':'world', 'start':.5, 'end':.8}]
    result = w.matched_timing(original, heard, 1)
    assert [x['text'] for x in result] == original
    assert result[1]['start'] == .5
    assert w.matched_timing(original, [dict(heard[0], text='invented'), heard[1]], 1) is None
    assert w.matched_timing(original, [dict(heard[0], end=float('nan')), heard[1]], 1) is None
    assert w.matched_timing(original, [heard[0], dict(heard[1], start=.15)], 1) is None

def test_documentary_subtitles_are_phrase_level_and_syntax_safe():
    words = [{'text':'The cup', 'start':.1, 'end':.7},
             {'text':'waits.', 'start':.7, 'end':1.2},
             {'text':r'{\pos(1,2)}', 'start':1.5, 'end':2.1},
             {'text':'Here.', 'start':2.1,'end':2.6}]
    ass = d.documentary_captions(words, 3.0, 1080, 1920)
    cues = [line for line in ass.splitlines() if line.startswith('Dialogue:')]
    assert len(cues) == 2
    assert '0:00:00.10,0:00:01.30' in cues[0] and 'The cup waits.' in cues[0]
    assert '0:00:01.50,0:00:02.70' in cues[1]
    assert r'{\pos(1,2)}' not in ass and 'pos(1,2)' in ass
    assert 'PlayResX: 1080' in ass and 'PlayResY: 1920' in ass

def sentinel_environment(monkeypatch):
    for name in ('OPENAI_API_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'CLIPPER_AUTH_TOKEN',
                 'SESSION_TOKEN', 'JWT_SECRET', 'HF_TOKEN', 'PYTHONPATH', 'PYTHONHOME',
                 'PYTHONSTARTUP', 'HTTP_PROXY', 'HTTPS_PROXY', 'LD_PRELOAD', 'HF_HOME'):
        monkeypatch.setenv(name, 'PRIVATE_SENTINEL_DO_NOT_FORWARD')
    monkeypatch.setenv('CUDA_VISIBLE_DEVICES', '0')


def assert_minimum_env(env):
    assert 'PRIVATE_SENTINEL_DO_NOT_FORWARD' not in json.dumps(env)
    assert 'PYTHONPATH' not in env and 'PYTHONHOME' not in env
    assert 'OPENAI_API_KEY' not in env and 'HF_TOKEN' not in env
    assert env['HF_HUB_OFFLINE'] == '1' and env['TRANSFORMERS_OFFLINE'] == '1'
    assert env['HF_HUB_DISABLE_IMPLICIT_TOKEN'] == '1'
    assert env['CUDA_VISIBLE_DEVICES'] == '0'


def test_isolated_worker_environment_does_not_inherit_secret_or_python_paths(tmp_path, monkeypatch):
    import os
    import sys
    import subprocess
    from clipper.offline_worker_runtime import worker_env, PYTHON_FLAGS
    sentinel_environment(monkeypatch)
    env = worker_env(scratch=tmp_path, cpu_voice=True)
    assert_minimum_env(env)
    assert env['TEMP'] == str(tmp_path.resolve())
    assert env['ONNX_PROVIDER'] == 'CPUExecutionProvider'
    # Actual child confirms flags/env, not just inspection of the constructed map.
    proc = subprocess.run([sys.executable, *PYTHON_FLAGS, '-c',
                           'import os,sys,json; print(json.dumps({"isolated":sys.flags.isolated,"env":dict(os.environ)}))'],
                          env=env, cwd=tmp_path, capture_output=True, encoding='utf-8', timeout=15, check=True)
    result = json.loads(proc.stdout)
    assert result['isolated'] == 1
    assert_minimum_env(result['env'])


def test_kokoro_launch_flags_and_no_private_error(tmp_path, monkeypatch):
    import subprocess
    import sys
    sentinel_environment(monkeypatch)
    monkeypatch.setenv('CLIPPER_HOME', str(tmp_path))
    def fail(argv, **kwargs):
        assert '-I' in argv and '-B' in argv
        assert_minimum_env(kwargs['env'])
        assert kwargs['env']['ONNX_PROVIDER']=='CPUExecutionProvider'
        raise OSError('PRIVATE_RUNTIME_PATH was not found')
    monkeypatch.setattr(subprocess, 'run', fail)
    answer = k._worker({'python': sys.executable}, {'action':'probe'}, 5)
    assert answer is None


def test_picture_worker_launch_path_is_sanitized(tmp_path, monkeypatch):
    import subprocess
    directory = tmp_path/'private-model'
    fixture_model(directory)
    runtime=tmp_path/'python.exe'; runtime.touch()
    monkeypatch.setenv('CLIPPER_SDXL_MODEL_DIR', str(directory))
    sentinel_environment(monkeypatch)
    def fail(argv, **kw):
        assert '-I' in argv
        assert_minimum_env(kw['env'])
        raise OSError('PRIVATE_RUNTIME_PATH: failed to launch')
    monkeypatch.setattr(subprocess, 'run', fail)
    with pytest.raises(RuntimeError) as err:
        d.render_picture(runtime, tmp_path, tmp_path, 'A calm window', '9:16')
    assert 'PRIVATE_RUNTIME_PATH' not in str(err.value)
    assert 'private-model' not in str(err.value)
    assert not list(tmp_path.glob('picture-*'))


def test_visual_worker_launch_path_is_sanitized(tmp_path, monkeypatch):
    import subprocess
    from clipper import faceless as f
    runtime=tmp_path/'python.exe';runtime.touch()
    model=tmp_path/'private-model';fixture_model(model)
    job=tmp_path/'job';job.mkdir()
    monkeypatch.setattr(f,'_resolve_worker_python',lambda:runtime)
    monkeypatch.setattr(f,'_resolve_hf_home',lambda:tmp_path)
    monkeypatch.setenv('CLIPPER_SDXL_MODEL_DIR', str(model))
    sentinel_environment(monkeypatch)
    def fail(argv, **kw):
        assert '-I' in argv
        assert_minimum_env(kw['env'])
        raise OSError('PRIVATE_RUNTIME_PATH and provider credential')
    monkeypatch.setattr(subprocess, 'Popen', fail)
    with pytest.raises(RuntimeError) as err:
        f._run_visual_worker(tmp_path/'db', 'fixture', job, 'ai_scenes','9:16',[{'prompt':'An amber cup'}])
    assert 'PRIVATE_RUNTIME_PATH' not in str(err.value) and 'provider credential' not in str(err.value)


def test_visual_child_messages_never_reach_job_and_output_is_confined(tmp_path, monkeypatch):
    import subprocess
    from clipper import faceless as f
    runtime=tmp_path/'python.exe';runtime.touch()
    model=tmp_path/'private-model';fixture_model(model)
    job=tmp_path/'job';job.mkdir()
    monkeypatch.setattr(f,'_resolve_worker_python',lambda:runtime)
    monkeypatch.setattr(f,'_resolve_hf_home',lambda:tmp_path)
    monkeypatch.setenv('CLIPPER_SDXL_MODEL_DIR', str(model))
    changes=[]
    monkeypatch.setattr(f,'_update_job',lambda *args, **kw:changes.append(kw))
    class Fake:
        def __enter__(self):return self
        def __exit__(self,*args):return None
        def wait(self,timeout):return 0
    file=job/'scenes'/'scene_000.png'
    def launch(*args,**kwargs):
        file.write_bytes(b'fake-test-result')
        fake=Fake()
        fake.stdout=iter([json.dumps({'type':'progress','stage':'loading_visual_model','progress':44,
                                     'message':'PRIVATE_PATH_TOKEN'}),
                          json.dumps({'type':'done','files':[str(file)],'engine':'PRIVATE_PATH_TOKEN'})])
        return fake
    monkeypatch.setattr(subprocess,'Popen',launch)
    response=f._run_visual_worker(tmp_path/'db', 'fixture', job, 'ai_scenes','9:16',[{'prompt':'A lamp'}])
    assert response['engine']=='sdxl-turbo'
    assert 'PRIVATE_PATH_TOKEN' not in json.dumps(changes)
    assert changes[0]['message']=='Loading the local visual model.'
    elsewhere=tmp_path/'unrelated.png';elsewhere.write_bytes(b'not a scene result')
    def stray(*args,**kwargs):
        fake=Fake()
        fake.stdout=iter([json.dumps({'type':'done','files':[str(elsewhere)]})])
        return fake
    monkeypatch.setattr(subprocess,'Popen',stray)
    with pytest.raises(RuntimeError,match='unexpected result'):
        f._run_visual_worker(tmp_path/'db', 'fixture', job, 'ai_scenes','9:16',[{'prompt':'A lamp'}])


def test_picture_model_rejects_custom_imports_and_non_safetensors(tmp_path, monkeypatch):
    directory=tmp_path/'custom';fixture_model(directory)
    index=directory/'model_index.json'
    obj=json.loads(index.read_text(encoding='utf-8'))
    monkeypatch.setenv('CLIPPER_SDXL_MODEL_DIR', str(directory))
    # A model may never select its own custom pipeline component.
    obj['unet']=['unsupported_package','UntrustedComponent']
    index.write_text(json.dumps(obj),encoding='utf-8')
    assert not d.sdxl_snapshot(tmp_path)
    obj['unet']=['diffusers','UNet2DConditionModel']
    index.write_text(json.dumps(obj),encoding='utf-8')
    assert d.sdxl_snapshot(tmp_path) == directory.resolve()
    file=next((directory/'unet').glob('*.safetensors'));file.write_bytes(b'')
    (directory/'unet'/'unsafe.bin').write_bytes(b'not-used')
    assert not d.sdxl_snapshot(tmp_path)

def test_only_absolute_local_python_entry_is_accepted(tmp_path):
    from clipper.offline_worker_runtime import trusted_python
    interpreter = tmp_path/'python.exe'
    interpreter.touch()
    unrelated = tmp_path/'unrelated.exe'
    unrelated.touch()
    assert trusted_python(str(interpreter)) == interpreter
    assert trusted_python(str(unrelated)) is None
    assert trusted_python('python.exe') is None
    assert trusted_python(r'\\example.invalid\remote\python.exe') is None
