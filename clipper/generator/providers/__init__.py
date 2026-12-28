"""Visual providers, the Revana adapter, and the local stickman puppet."""
from __future__ import annotations

from clipper.generator.providers.base import (
    CostCapExceeded,
    ImageProvider,
    ProviderStatus,
    ProviderUnavailable,
    TTSProvider,
    VLMQAProvider,
    VideoProvider,
)
from clipper.generator.providers.cloud_fal import FalProvider
from clipper.generator.providers.cloud_revana import RevanaProvider
from clipper.generator.providers.local_comfy import LocalComfyProvider
from clipper.generator.providers.local_rig import LocalRigProvider
from clipper.generator.providers.tts_edge import EdgeTTSProvider

__all__ = [
    'CostCapExceeded',
    'EdgeTTSProvider',
    'FalProvider',
    'ImageProvider',
    'LocalComfyProvider',
    'LocalRigProvider',
    'ProviderStatus',
    'ProviderUnavailable',
    'RevanaProvider',
    'TTSProvider',
    'VLMQAProvider',
    'VideoProvider',
]
