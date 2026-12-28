"""Abstract provider interfaces. Pipeline, compositor, batch, and MCP stay backend-agnostic."""
from __future__ import annotations

from abc import ABC, abstractmethod
from pathlib import Path
from typing import Any


class ImageProvider(ABC):
    name: str = 'image'
    paid: bool = False

    @abstractmethod
    def available(self) -> dict[str, Any]:
        raise NotImplementedError

    @abstractmethod
    def generate_keyframe(self, prompt: str, dest: Path, *, shot: dict[str, Any], preset: dict[str, Any], seed: int = 0) -> dict[str, Any]:
        raise NotImplementedError


class VideoProvider(ABC):
    name: str = 'video'
    paid: bool = False

    @abstractmethod
    def available(self) -> dict[str, Any]:
        raise NotImplementedError

    @abstractmethod
    def animate_shot(self, keyframe: Path, dest: Path, *, shot: dict[str, Any], duration_s: float, preset: dict[str, Any]) -> dict[str, Any]:
        raise NotImplementedError


class TTSProvider(ABC):
    name: str = 'tts'
    paid: bool = False

    @abstractmethod
    def synthesize(self, text: str, dest: Path, **kwargs: Any) -> dict[str, Any]:
        raise NotImplementedError


class VLMQAProvider(ABC):
    name: str = 'qa'
    paid: bool = False

    @abstractmethod
    def available(self) -> dict[str, Any]:
        raise NotImplementedError

    @abstractmethod
    def inspect_keyframe(self, image_path: Path, *, shot: dict[str, Any], preset: dict[str, Any]) -> dict[str, Any]:
        raise NotImplementedError


def detect_vram_gb() -> float | None:
    import shutil
    import subprocess

    exe = shutil.which('nvidia-smi')
    if not exe:
        return None
    try:
        proc = subprocess.run(
            [exe, '--query-gpu=memory.total', '--format=csv,noheader,nounits'],
            capture_output=True, text=True, timeout=8,
        )
        if proc.returncode != 0:
            return None
        first = (proc.stdout or '').strip().splitlines()[0]
        mib = float(first)
        return round(mib / 1024.0, 2)
    except Exception:
        return None


def hardware_profile() -> dict[str, Any]:
    vram = detect_vram_gb()
    if vram is None:
        mode = 'cpu'
        motion = 'local_rig'
        keyframes = 'local_rig'
    elif vram >= 12:
        mode = 'gpu_i2v'
        motion = 'local_comfy'
        keyframes = 'local_comfy'
    elif vram >= 6:
        mode = 'gpu_light'
        motion = 'local_rig'
        keyframes = 'local_comfy'
    else:
        mode = 'cpu'
        motion = 'local_rig'
        keyframes = 'local_rig'
    return {
        'vram_gb': vram,
        'mode': mode,
        'default_keyframe_provider': keyframes,
        'default_video_provider': motion,
        'cpu_fallback': 'local_rig',
    }
