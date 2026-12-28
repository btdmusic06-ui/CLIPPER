"""Optional local ComfyUI image/video provider with VRAM auto-detection."""
from __future__ import annotations

import os
import uuid
from pathlib import Path
from typing import Any
from urllib.parse import urljoin

import httpx

from clipper.generator.providers.base import ImageProvider, VideoProvider, detect_vram_gb, hardware_profile
from clipper.generator.providers.local_rig import LocalRigImageProvider, LocalRigVideoProvider


def comfy_url() -> str:
    return (os.environ.get('CLIPPER_COMFYUI_URL') or 'http://127.0.0.1:8188').rstrip('/')


def comfy_ready(timeout: float = 1.5) -> bool:
    try:
        resp = httpx.get(urljoin(comfy_url() + '/', 'system_stats'), timeout=timeout)
        return resp.status_code == 200
    except Exception:
        return False


class LocalComfyImageProvider(ImageProvider):
    name = 'local_comfy'
    paid = False

    def __init__(self) -> None:
        self._fallback = LocalRigImageProvider()

    def available(self) -> dict[str, Any]:
        vram = detect_vram_gb()
        ready = comfy_ready()
        profile = hardware_profile()
        return {
            'available': bool(ready and vram and vram >= 6),
            'comfyui': ready,
            'vram_gb': vram,
            'paid': False,
            'provider': self.name,
            'fallback': 'local_rig',
            'profile': profile,
        }

    def generate_keyframe(self, prompt: str, dest: Path, *, shot: dict[str, Any], preset: dict[str, Any], seed: int = 0) -> dict[str, Any]:
        status = self.available()
        if not status['available']:
            result = self._fallback.generate_keyframe(prompt, dest, shot=shot, preset=preset, seed=seed)
            result['fallback_from'] = self.name
            result['reason'] = 'ComfyUI or ≥6 GB VRAM not available; used CPU 2.5D rig'
            return result
        workflow = {
            'prompt': prompt,
            'negative': shot.get('negative_prompt') or preset.get('negative_prompt'),
            'width': 1080,
            'height': 1920,
            'seed': seed,
            'client_id': uuid.uuid4().hex,
        }
        try:
            resp = httpx.post(f'{comfy_url()}/prompt', json={'prompt': workflow}, timeout=30.0)
            resp.raise_for_status()
        except Exception as exc:
            result = self._fallback.generate_keyframe(prompt, dest, shot=shot, preset=preset, seed=seed)
            result['fallback_from'] = self.name
            result['reason'] = f'ComfyUI request failed: {exc}'
            return result
        # A full FLUX graph is environment-specific. If ComfyUI did not write dest, keep the free CPU path.
        if not Path(dest).is_file():
            result = self._fallback.generate_keyframe(prompt, dest, shot=shot, preset=preset, seed=seed)
            result['fallback_from'] = self.name
            result['comfy_prompt'] = resp.json() if resp.content else {}
            return result
        return {'path': str(dest), 'provider': self.name, 'paid': False}


class LocalComfyVideoProvider(VideoProvider):
    name = 'local_comfy'
    paid = False

    def __init__(self) -> None:
        self._fallback = LocalRigVideoProvider()

    def available(self) -> dict[str, Any]:
        vram = detect_vram_gb()
        ready = comfy_ready()
        return {
            'available': bool(ready and vram and vram >= 12),
            'comfyui': ready,
            'vram_gb': vram,
            'paid': False,
            'provider': self.name,
            'fallback': 'local_rig',
            'i2v': 'Wan2.1 when VRAM ≥ 12 GB',
        }

    def animate_shot(self, keyframe: Path, dest: Path, *, shot: dict[str, Any], duration_s: float, preset: dict[str, Any]) -> dict[str, Any]:
        status = self.available()
        if not status['available']:
            result = self._fallback.animate_shot(keyframe, dest, shot=shot, duration_s=duration_s, preset=preset)
            result['fallback_from'] = self.name
            result['reason'] = 'Wan2.1 I2V needs ComfyUI and ≥12 GB VRAM; used CPU 2.5D puppet'
            return result
        try:
            payload = {'keyframe': str(keyframe), 'duration_s': duration_s, 'shot': shot}
            resp = httpx.post(f'{comfy_url()}/prompt', json={'prompt': payload}, timeout=30.0)
            resp.raise_for_status()
        except Exception as exc:
            result = self._fallback.animate_shot(keyframe, dest, shot=shot, duration_s=duration_s, preset=preset)
            result['fallback_from'] = self.name
            result['reason'] = f'ComfyUI I2V failed: {exc}'
            return result
        if not Path(dest).is_file():
            result = self._fallback.animate_shot(keyframe, dest, shot=shot, duration_s=duration_s, preset=preset)
            result['fallback_from'] = self.name
            return result
        return {'path': str(dest), 'provider': self.name}
