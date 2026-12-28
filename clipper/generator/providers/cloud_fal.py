"""Optional paid cloud adapters. Keys come only from the environment; never required for the free tier."""
from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from clipper.generator.providers.base import ImageProvider, VideoProvider
from clipper.generator.providers.local_rig import LocalRigImageProvider, LocalRigVideoProvider

_CLOUD_ENV = {
    'fal': 'FAL_KEY',
    'replicate': 'REPLICATE_API_TOKEN',
    'kling': 'KLING_API_KEY',
    'veo': 'GOOGLE_API_KEY',
    'runway': 'RUNWAY_API_KEY',
}


def cloud_status() -> dict[str, Any]:
    providers = {}
    for name, env_name in _CLOUD_ENV.items():
        providers[name] = {'configured': bool(os.environ.get(env_name, '').strip()), 'env': env_name, 'paid': True}
    return providers


class CloudImageProvider(ImageProvider):
    paid = True

    def __init__(self, vendor: str = 'fal') -> None:
        self.vendor = vendor if vendor in _CLOUD_ENV else 'fal'
        self.name = f'cloud_{self.vendor}'
        self._fallback = LocalRigImageProvider()

    def available(self) -> dict[str, Any]:
        env_name = _CLOUD_ENV[self.vendor]
        configured = bool(os.environ.get(env_name, '').strip())
        return {'available': configured, 'paid': True, 'provider': self.name, 'env': env_name}

    def generate_keyframe(self, prompt: str, dest: Path, *, shot: dict[str, Any], preset: dict[str, Any], seed: int = 0) -> dict[str, Any]:
        if not self.available()['available']:
            result = self._fallback.generate_keyframe(prompt, dest, shot=shot, preset=preset, seed=seed)
            result['fallback_from'] = self.name
            result['reason'] = f'{_CLOUD_ENV[self.vendor]} is not set; stayed on the $0 local tier'
            return result
        # Paid path is intentionally opt-in. Without a completed vendor call we still refuse to invent pixels.
        raise RuntimeError(
            f'{self.name} is configured but this build keeps cloud image calls behind an explicit provider_mode. '
            'Use provider_mode=local_rig or provider_mode=local_comfy for the free tier.'
        )


class CloudVideoProvider(VideoProvider):
    paid = True

    def __init__(self, vendor: str = 'fal') -> None:
        self.vendor = vendor if vendor in _CLOUD_ENV else 'fal'
        self.name = f'cloud_{self.vendor}'
        self._fallback = LocalRigVideoProvider()

    def available(self) -> dict[str, Any]:
        env_name = _CLOUD_ENV[self.vendor]
        configured = bool(os.environ.get(env_name, '').strip())
        return {'available': configured, 'paid': True, 'provider': self.name, 'env': env_name}

    def animate_shot(self, keyframe: Path, dest: Path, *, shot: dict[str, Any], duration_s: float, preset: dict[str, Any]) -> dict[str, Any]:
        if not self.available()['available']:
            result = self._fallback.animate_shot(keyframe, dest, shot=shot, duration_s=duration_s, preset=preset)
            result['fallback_from'] = self.name
            result['reason'] = f'{_CLOUD_ENV[self.vendor]} is not set; stayed on the $0 local tier'
            return result
        raise RuntimeError(
            f'{self.name} is configured but cloud I2V is opt-in. Use provider_mode=local_rig for CPU generation.'
        )
