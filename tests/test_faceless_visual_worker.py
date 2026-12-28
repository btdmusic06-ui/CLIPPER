"""Unit tests for isolated T5 prompt-encoding subprocess in faceless_visual_worker."""
from __future__ import annotations

import json
import sys
import types
from pathlib import Path
from unittest.mock import MagicMock

import pytest

from clipper import faceless_visual_worker as worker


def test_encode_prompts_subprocess_builds_utf8_payload_and_invokes_worker(monkeypatch, tmp_path: Path):
    work_dir = tmp_path / 'work'
    work_dir.mkdir()
    embeds_path = work_dir / 'prompt_embeds.pt'
    captured: dict = {}

    def fake_run(cmd, **kwargs):
        captured['cmd'] = cmd
        captured['kwargs'] = kwargs
        cfg_idx = cmd.index('--config') + 1
        captured['enc_cfg'] = json.loads(Path(cmd[cfg_idx]).read_text(encoding='utf-8'))
        embeds_path.write_bytes(b'dummy-embeds')
        return types.SimpleNamespace(returncode=0, stdout='', stderr='')

    monkeypatch.setattr(worker.subprocess, 'run', fake_run)

    worker._encode_prompts_subprocess(
        {
            'model_id': 'Lightricks/LTX-Video-0.9.5',
            'local_files_only': True,
            'scenes': [{'prompt': 'Neon rain in Tokyo — café reflection'}, {'prompt': 'Dark train station'}],
            'negative_prompt': 'blurry, text',
        },
        embeds_path,
        work_dir,
    )

    assert captured['cmd'][0] == sys.executable
    assert '--encode-prompts' in captured['cmd']
    assert captured['kwargs']['encoding'] == 'utf-8'
    assert captured['kwargs']['env']['PYTHONUTF8'] == '1'
    assert captured['kwargs']['env']['PYTHONIOENCODING'] == 'utf-8'
    assert captured['enc_cfg']['mode'] == 'encode_prompts'
    assert captured['enc_cfg']['embeds_path'] == str(embeds_path)
    assert captured['enc_cfg']['scenes'][0]['prompt'] == 'Neon rain in Tokyo — café reflection'
    assert captured['enc_cfg']['negative_prompt'] == 'blurry, text'


def test_encode_prompts_subprocess_raises_on_nonzero_exit_or_missing_file(monkeypatch, tmp_path: Path):
    work_dir = tmp_path / 'work'
    work_dir.mkdir()
    embeds_path = work_dir / 'prompt_embeds.pt'

    monkeypatch.setattr(
        worker.subprocess,
        'run',
        lambda cmd, **kwargs: types.SimpleNamespace(returncode=1, stdout='', stderr='MemoryError: OOM'),
    )
    with pytest.raises(RuntimeError, match='T5 prompt-encoding subprocess failed'):
        worker._encode_prompts_subprocess({'scenes': [{'prompt': 'test'}]}, embeds_path, work_dir)

    # Zero exit code but missing embeds file should also raise
    monkeypatch.setattr(
        worker.subprocess,
        'run',
        lambda cmd, **kwargs: types.SimpleNamespace(returncode=0, stdout='', stderr=''),
    )
    with pytest.raises(RuntimeError, match='no embeddings written'):
        worker._encode_prompts_subprocess({'scenes': [{'prompt': 'test'}]}, embeds_path, work_dir)


def test_run_encode_prompts_saves_scene_and_negative_embeddings(monkeypatch, tmp_path: Path):
    saved: dict = {}

    class FakeTensor:
        def __init__(self, label: str):
            self.label = label

        def bool(self):
            return FakeTensor(f'{self.label}.bool')

        def to(self, **_kwargs):
            return self

        def contiguous(self):
            return self

    class FakeNoGrad:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

    fake_torch = types.ModuleType('torch')
    fake_torch.bfloat16 = 'bfloat16'
    fake_torch.no_grad = lambda: FakeNoGrad()
    fake_torch.save = lambda obj, path: saved.update({'obj': obj, 'path': Path(path)})

    encoded_inputs: list[str] = []

    class FakeTokenizer:
        @classmethod
        def from_pretrained(cls, model_id, subfolder=None, local_files_only=True):
            saved['tok_args'] = (model_id, subfolder, local_files_only)
            return cls()

        def __call__(self, texts, **kwargs):
            encoded_inputs.append(texts[0])
            assert kwargs['max_length'] == 256
            return types.SimpleNamespace(
                input_ids=FakeTensor(f'ids:{texts[0]}'),
                attention_mask=FakeTensor(f'mask:{texts[0]}'),
            )

    class FakeEncoder:
        @classmethod
        def from_pretrained(cls, model_id, subfolder=None, torch_dtype=None, low_cpu_mem_usage=None, local_files_only=True):
            saved['enc_args'] = (model_id, subfolder, torch_dtype, low_cpu_mem_usage, local_files_only)
            return cls()

        def eval(self):
            saved['eval_called'] = True

        def __call__(self, input_ids, attention_mask=None):
            return (FakeTensor(f'emb:{input_ids.label}'),)

    fake_transformers = types.ModuleType('transformers')
    fake_transformers.T5Tokenizer = FakeTokenizer
    fake_transformers.T5EncoderModel = FakeEncoder

    monkeypatch.setitem(sys.modules, 'torch', fake_torch)
    monkeypatch.setitem(sys.modules, 'transformers', fake_transformers)

    embeds_path = tmp_path / 'out' / 'embeds.pt'
    worker.run_encode_prompts({
        'model_id': 'Lightricks/LTX-Video-0.9.5',
        'local_files_only': True,
        'scenes': [{'prompt': 'Scene one'}, {'prompt': ''}],
        'negative_prompt': 'bad quality',
        'embeds_path': str(embeds_path),
    })

    assert saved['eval_called'] is True
    assert saved['path'] == embeds_path
    assert encoded_inputs == ['Scene one', 'cinematic atmospheric motion scene', 'bad quality']
    assert len(saved['obj']['scenes']) == 2
    assert saved['obj']['neg'][0].label == 'emb:ids:bad quality'


def test_run_ai_motion_encodes_in_subprocess_before_loading_pipeline(monkeypatch, tmp_path: Path):
    order: list[str] = []
    emitted: list[dict] = []

    class FakeTensor:
        def __init__(self, name: str):
            self.name = name

        def to(self, device):
            return FakeTensor(f'{self.name}@{device}')

    class FakeGenerator:
        def __init__(self, device='cuda'):
            self.device = device

        def manual_seed(self, seed: int):
            self.seed = seed
            return self

    fake_torch = types.ModuleType('torch')
    fake_torch.bfloat16 = 'bfloat16'
    fake_torch.cuda = types.SimpleNamespace(
        is_available=lambda: True,
        empty_cache=lambda: None,
    )
    fake_torch.Generator = FakeGenerator
    fake_torch.load = lambda path, map_location='cpu': {
        'scenes': [(FakeTensor('s0_emb'), FakeTensor('s0_mask'))],
        'neg': (FakeTensor('neg_emb'), FakeTensor('neg_mask')),
    }

    class FakePipe:
        def __init__(self):
            self.vae = types.SimpleNamespace(enable_tiling=lambda: order.append('vae_tiling'))

        @classmethod
        def from_pretrained(cls, model_id, **kwargs):
            order.append('load_pipeline')
            assert kwargs['text_encoder'] is None
            assert kwargs['tokenizer'] is None
            return cls()

        def enable_model_cpu_offload(self):
            order.append('cpu_offload')

        def set_progress_bar_config(self, **_kwargs):
            pass

        def __call__(self, **kwargs):
            order.append('run_pipeline')
            assert kwargs['prompt'] is None
            assert kwargs['prompt_embeds'].name == 's0_emb@cuda'
            assert kwargs['negative_prompt_embeds'].name == 'neg_emb@cuda'
            return types.SimpleNamespace(frames=[[MagicMock()]])

    fake_diffusers = types.ModuleType('diffusers')
    fake_diffusers.LTXConditionPipeline = FakePipe

    monkeypatch.setitem(sys.modules, 'torch', fake_torch)
    monkeypatch.setitem(sys.modules, 'diffusers', fake_diffusers)
    monkeypatch.setattr(worker, 'emit', emitted.append)

    def fake_subproc(cfg, embeds_path, work_dir):
        order.append('encode_subprocess')
        embeds_path.write_bytes(b'ok')

    monkeypatch.setattr(worker, '_encode_prompts_subprocess', fake_subproc)
    monkeypatch.setattr(
        worker,
        'encode_frames_to_mp4',
        lambda ffmpeg_bin, frames, fps, out_mp4, work_dir: out_mp4.write_bytes(b'mp4'),
    )

    out_dir = tmp_path / 'scenes'
    worker.run_ai_motion({
        'mode': 'ai_motion',
        'out_dir': str(out_dir),
        'aspect_ratio': '9:16',
        'scenes': [{'prompt': 'Rainy alley', 'duration_s': 3.5}],
    })

    assert order == ['encode_subprocess', 'load_pipeline', 'vae_tiling', 'cpu_offload', 'run_pipeline']
    assert (out_dir / 'scene_000.mp4').is_file()
    assert emitted[-1]['type'] == 'done'
    assert emitted[-1]['engine'] == 'ltx-video-0.9.5'
