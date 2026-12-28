"""Synthetic tests: no model loads, GPU or network."""
import json
import sys
import types
from pathlib import Path

import pytest
from clipper import faceless_visual_worker as worker


def config(tmp_path):
    model = tmp_path / 'local_model'
    model.mkdir()
    return {'model_id': str(model), 'scenes': [{'prompt': 'Paper boat'}],
            'out_dir': str(tmp_path / 'output'), 'negative_prompt': 'text'}


def test_child_uses_only_local_runtime_and_no_secrets(monkeypatch, tmp_path):
    cfg = config(tmp_path)
    work = tmp_path / 'work'
    work.mkdir()
    monkeypatch.setenv('CLIPEX_NATIVE_AI_TOKEN', 'synthetic secret')
    monkeypatch.setenv('HF_TOKEN', 'synthetic secret')
    monkeypatch.setenv('OPENAI_API_KEY', 'synthetic secret')
    monkeypatch.setenv('PYTHONPATH', 'untrusted')
    cfg['local_files_only'] = False
    def run(cmd, **kwargs):
        assert cmd[:5] == [sys.executable, '-I', '-B', '-X', 'utf8']
        assert kwargs['timeout'] == worker.T5_TIMEOUT_S
        assert kwargs['cwd'] == str(work)
        assert kwargs['env']['HF_HUB_OFFLINE'] == '1'
        assert kwargs['env']['TRANSFORMERS_OFFLINE'] == '1'
        assert not {'CLIPEX_NATIVE_AI_TOKEN', 'HF_TOKEN', 'OPENAI_API_KEY', 'PYTHONPATH'} & kwargs['env'].keys()
        assert kwargs['stderr'] == worker.subprocess.DEVNULL
        request = json.loads(Path(cmd[-1]).read_text(encoding='utf-8'))
        assert request['local_files_only'] is True
        assert request['model_id'] == str(Path(cfg['model_id']).resolve())
        assert request['scenes'] == cfg['scenes']
        path = Path(request['embeds_path'])
        assert path.name == 'prompt_embeds.safetensors'
        path.write_bytes(b'fake tensors')
        return types.SimpleNamespace(returncode=0)
    monkeypatch.setattr(worker.subprocess, 'run', run)
    assert worker._encode_prompts_subprocess(cfg, work).is_file()


def test_child_rejects_remote_model_and_redacts_errors(monkeypatch, tmp_path):
    cfg = config(tmp_path)
    work = tmp_path / 'work'
    work.mkdir()
    monkeypatch.setattr(worker.subprocess, 'run', lambda *args, **kwargs: pytest.fail('must not launch remote model'))
    with pytest.raises(RuntimeError, match='local LTX snapshot'):
        worker._encode_prompts_subprocess({**cfg, 'model_id': 'Lightricks/LTX-Video'}, work)
    def timeout(*args, **kwargs):
        raise worker.subprocess.TimeoutExpired('private command', 600, output='private output')
    monkeypatch.setattr(worker.subprocess, 'run', timeout)
    with pytest.raises(RuntimeError, match='available RAM') as err:
        worker._encode_prompts_subprocess(cfg, work)
    assert 'private' not in str(err.value)
    monkeypatch.setattr(worker.subprocess, 'run', lambda *a, **k: types.SimpleNamespace(returncode=0))
    with pytest.raises(RuntimeError, match='available RAM'):
        worker._encode_prompts_subprocess(cfg, work)


def test_motion_loads_pipeline_after_child_and_cleans_scratch(monkeypatch, tmp_path):
    cfg = config(tmp_path)
    events = []
    torch = types.ModuleType('torch')
    torch.cuda = types.SimpleNamespace(is_available=lambda: True, empty_cache=lambda: None)
    torch.bfloat16 = 'bfloat16'
    fake_tensor = types.SimpleNamespace(to=lambda device: fake_tensor, clone=lambda: fake_tensor)
    torch.Generator = lambda **kwargs: types.SimpleNamespace(manual_seed=lambda seed: None)
    monkeypatch.setitem(sys.modules, 'torch', torch)
    safe = types.ModuleType('safetensors')
    safet = types.ModuleType('safetensors.torch')
    safet.load_file = lambda path, device: {
        'scene_000_embed': fake_tensor, 'scene_000_mask': fake_tensor,
        'neg_embed': fake_tensor, 'neg_mask': fake_tensor,
    }
    safe.torch = safet
    monkeypatch.setitem(sys.modules, 'safetensors', safe)
    monkeypatch.setitem(sys.modules, 'safetensors.torch', safet)
    def child(cfg, work):
        events.append('child-exit')
        path = work / 'prompt_embeds.safetensors'
        path.write_bytes(b'fake')
        return path
    monkeypatch.setattr(worker, '_encode_prompts_subprocess', child)
    class Pipeline:
        vae = types.SimpleNamespace(enable_tiling=lambda: None)
        def enable_model_cpu_offload(self): pass
        def set_progress_bar_config(self, **kwargs): pass
        def __call__(self, **kwargs):
            assert kwargs['prompt_embeds'] is fake_tensor
            return types.SimpleNamespace(frames=[[object()]])
        @classmethod
        def from_pretrained(cls, model, **kwargs):
            assert events == ['child-exit']
            assert kwargs['local_files_only'] is True and kwargs['use_safetensors'] is True
            assert kwargs['text_encoder'] is None
            events.append('pipeline')
            return cls()
    diffusers = types.ModuleType('diffusers')
    diffusers.LTXConditionPipeline = Pipeline
    monkeypatch.setitem(sys.modules, 'diffusers', diffusers)
    monkeypatch.setattr(worker, 'encode_frames_to_mp4', lambda ff, frames, fps, output, work: output.write_bytes(b'fake'))
    worker.run_ai_motion(cfg)
    assert events == ['child-exit', 'pipeline']
    assert [p.name for p in Path(cfg['out_dir']).iterdir()] == ['scene_000.mp4']
    monkeypatch.setattr(worker, '_encode_prompts_subprocess', lambda *args: (_ for _ in ()).throw(RuntimeError('test failure')))
    with pytest.raises(RuntimeError, match='test failure'):
        worker.run_ai_motion(cfg)
    assert [p.name for p in Path(cfg['out_dir']).iterdir()] == ['scene_000.mp4']

def test_encoder_serializes_only_named_tensors_and_forces_offline(monkeypatch, tmp_path):
    cfg = config(tmp_path)
    work = tmp_path / 'work'
    work.mkdir()
    monkeypatch.chdir(work)
    cfg.update(embeds_path=str(work / 'prompt_embeds.safetensors'), local_files_only=False)
    captured = {}
    class Tensor:
        def bool(self): return self
        def to(self, **kwargs): return self
        def contiguous(self): return self
    class NoGrad:
        def __enter__(self): pass
        def __exit__(self, *args): pass
    class Tokenizer:
        @classmethod
        def from_pretrained(cls, model, **kwargs):
            assert kwargs['local_files_only'] is True
            assert kwargs['trust_remote_code'] is False
            return cls()
        def __call__(self, *args, **kwargs):
            return types.SimpleNamespace(attention_mask=Tensor(), input_ids=Tensor())
    class Encoder:
        @classmethod
        def from_pretrained(cls, model, **kwargs):
            assert kwargs['local_files_only'] is True
            assert kwargs['trust_remote_code'] is False
            assert kwargs['use_safetensors'] is True
            return cls()
        def eval(self): pass
        def __call__(self, *args, **kwargs): return [Tensor()]
    torch = types.ModuleType('torch')
    torch.bfloat16 = 'bfloat16'
    torch.no_grad = NoGrad
    tf = types.ModuleType('transformers')
    tf.T5EncoderModel = Encoder
    tf.T5Tokenizer = Tokenizer
    safe = types.ModuleType('safetensors')
    safet = types.ModuleType('safetensors.torch')
    def save(tensors, path):
        captured['keys'] = set(tensors)
        Path(path).write_bytes(b'test tensor serialization')
    safet.save_file = save
    safe.torch = safet
    for name, mod in [('torch',torch), ('transformers',tf), ('safetensors',safe), ('safetensors.torch',safet)]:
        monkeypatch.setitem(sys.modules, name, mod)
    worker.run_encode_prompts(cfg)
    assert captured['keys'] == {'scene_000_embed','scene_000_mask','neg_embed','neg_mask'}
    assert Path(cfg['embeds_path']).is_file()
    with pytest.raises(RuntimeError, match='scratch path'):
        worker.run_encode_prompts({**cfg, 'embeds_path': str(tmp_path / 'prompt_embeds.safetensors')})
