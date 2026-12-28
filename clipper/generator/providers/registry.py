"""Resolve image/video/TTS/QA providers without leaking backends into the compositor."""
from __future__ import annotations

from typing import Any

from clipper.generator.providers.base import hardware_profile
from clipper.generator.providers.cloud_fal import CloudImageProvider, CloudVideoProvider, cloud_status
from clipper.generator.providers.local_comfy import LocalComfyImageProvider, LocalComfyVideoProvider
from clipper.generator.providers.local_rig import LocalRigImageProvider, LocalRigVideoProvider
from clipper.generator.providers.tts_edge import EdgeTTSProvider
from clipper.generator.qa_gate import HeuristicQAProvider


def resolve_providers(provider_mode: str = 'auto') -> dict[str, Any]:
    mode = (provider_mode or 'auto').strip().lower()
    profile = hardware_profile()
    if mode in ('cpu', 'local_rig', 'rig'):
        image, video = LocalRigImageProvider(), LocalRigVideoProvider()
    elif mode in ('comfy', 'local_comfy', 'gpu'):
        image, video = LocalComfyImageProvider(), LocalComfyVideoProvider()
    elif mode.startswith('cloud_') or mode in ('fal', 'replicate', 'kling', 'veo', 'runway'):
        vendor = mode.replace('cloud_', '')
        image, video = CloudImageProvider(vendor), CloudVideoProvider(vendor)
    else:
        # auto: GPU Comfy when ready, otherwise CPU rig. Never requires paid keys.
        comfy_img, comfy_vid = LocalComfyImageProvider(), LocalComfyVideoProvider()
        if comfy_vid.available().get('available'):
            image, video = comfy_img, comfy_vid
        elif comfy_img.available().get('available'):
            image, video = comfy_img, LocalRigVideoProvider()
        else:
            image, video = LocalRigImageProvider(), LocalRigVideoProvider()
    return {
        'image': image,
        'video': video,
        'tts': EdgeTTSProvider(),
        'qa': HeuristicQAProvider(),
        'profile': profile,
        'mode': mode,
        'cloud': cloud_status(),
    }


def describe_providers() -> dict[str, Any]:
    auto = resolve_providers('auto')
    return {
        'hardware': hardware_profile(),
        'active': {
            'image': auto['image'].name,
            'video': auto['video'].name,
            'tts': auto['tts'].name,
            'qa': auto['qa'].name,
        },
        'providers': {
            'local_rig': LocalRigImageProvider().available(),
            'local_comfy_image': LocalComfyImageProvider().available(),
            'local_comfy_video': LocalComfyVideoProvider().available(),
            'cloud': cloud_status(),
        },
        'paid_keys_required': False,
    }
