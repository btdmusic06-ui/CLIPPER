"""Local ComfyUI adapter with NVIDIA VRAM detection.

This provider never invents a render. It selects a pipeline from GPU memory and
only calls ComfyUI when a URL and a workflow file are both configured. CPU-only
machines are reported as unavailable so the puppet animator can take over.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import urllib.request
from pathlib import Path
from typing import Any

from clipper.generator.providers.base import ImageProvider, ProviderStatus, ProviderUnavailable, VideoProvider

# 12 GB and 6 GB, expressed in MiB as nvidia-smi reports them.
WAN_VRAM_MB = 12288
LIGHT_VRAM_MB = 6144


def query_nvidia_smi() -> dict[str, Any]:
    exe = shutil.which('nvidia-smi')
    if not exe:
        return {'gpu_name': None, 'vram_total_mb': None, 'vram_free_mb': None}
    try:
        proc = subprocess.run(
            [exe, '--query-gpu=name,memory.total,memory.free', '--format=csv,noheader,nounits'],
            capture_output=True, text=True, timeout=6, check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return {'gpu_name': None, 'vram_total_mb': None, 'vram_free_mb': None}
    if proc.returncode != 0 or not proc.stdout.strip():
        return {'gpu_name': None, 'vram_total_mb': None, 'vram_free_mb': None}
    parts = [part.strip() for part in proc.stdout.strip().splitlines()[0].split(',')]
    def _num(index: int) -> int | None:
        try:
            return int(float(parts[index]))
        except (IndexError, ValueError):
            return None
    return {
        'gpu_name': parts[0] if parts else None,
        'vram_total_mb': _num(1),
        'vram_free_mb': _num(2),
    }


def select_pipeline(vram_total_mb: int | None) -> str:
    """Pick a local visual pipeline from total GPU memory."""
    if vram_total_mb is None:
        return 'cpu'
    if vram_total_mb >= WAN_VRAM_MB:
        return 'wan2.1-i2v'
    if vram_total_mb >= LIGHT_VRAM_MB:
        return 'flux-schnell+lightweight'
    return 'insufficient'


def comfy_url() -> str:
    return (os.environ.get('COMFYUI_URL') or os.environ.get('CLIPPER_COMFYUI_URL') or '').strip().rstrip('/')


class LocalComfyProvider(ImageProvider, VideoProvider):
    name = 'local_comfy'

    def __init__(self, gpu: dict[str, Any] | None = None):
        self._gpu = gpu

    def _gpu_info(self) -> dict[str, Any]:
        return dict(self._gpu if self._gpu is not None else query_nvidia_smi())

    def status(self) -> ProviderStatus:
        gpu = self._gpu_info()
        pipeline = select_pipeline(gpu.get('vram_total_mb'))
        details = {'pipeline': pipeline, **gpu}
        if pipeline == 'cpu':
            return ProviderStatus(self.name, False, 'No NVIDIA GPU detected; use the CPU puppet animator.', 'free', details)
        if pipeline == 'insufficient':
            return ProviderStatus(self.name, False, 'GPU VRAM is below 6 GB; use the CPU puppet animator.', 'free', details)
        url = comfy_url()
        details['comfy_url_set'] = bool(url)
        if not url:
            return ProviderStatus(self.name, False, 'COMFYUI_URL is not set.', 'free', details)
        if not os.environ.get('CLIPPER_COMFY_WORKFLOW'):
            return ProviderStatus(
                self.name, False,
                'CLIPPER_COMFY_WORKFLOW is not set, so ComfyUI will not be guessed.',
                'free', details,
            )
        return ProviderStatus(self.name, True, 'ComfyUI workflow is configured.', 'free', details)

    def _submit(self, kind: str, prompt: str, out_path: Path) -> Path:
        current = self.status()
        if not current.available:
            raise ProviderUnavailable(current.reason)
        workflow_path = Path(os.environ['CLIPPER_COMFY_WORKFLOW'])
        workflow = json.loads(workflow_path.read_text(encoding='utf-8'))
        body = json.dumps({'prompt': workflow, 'client_id': 'clipex', 'extra': {'kind': kind, 'text': prompt}}).encode()
        request = urllib.request.Request(
            f'{comfy_url()}/prompt', data=body, headers={'Content-Type': 'application/json'}, method='POST',
        )
        with urllib.request.urlopen(request, timeout=10) as response:
            payload = json.loads(response.read().decode())
        if not payload.get('prompt_id'):
            raise ProviderUnavailable('ComfyUI did not accept the workflow.')
        raise ProviderUnavailable(
            'ComfyUI accepted the workflow but this free tier does not download a remote render without a finished history item.'
        )

    def generate_keyframe(self, prompt: str, out_path: str | Path, *, negative_prompt: str = '', width: int = 1080, height: int = 1920, seed: int = 0, metadata: dict[str, Any] | None = None) -> Path:
        del negative_prompt, width, height, seed, metadata
        return self._submit('image', prompt, Path(out_path))

    def animate(self, keyframe: str | Path, out_path: str | Path, *, duration_s: float, motion: str = '', prompt: str = '', seed: int = 0, metadata: dict[str, Any] | None = None) -> Path:
        del keyframe, duration_s, motion, seed, metadata
        return self._submit('video', prompt, Path(out_path))
