"""Optional Fal cloud adapter.

The key is read from `FAL_KEY` or `FAL_API_KEY`. With neither set, the provider
reports unavailable and makes no network call.
"""
from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Callable

from clipper.generator.providers.base import (
    ImageProvider,
    ProviderError,
    ProviderStatus,
    ProviderUnavailable,
    VideoProvider,
)

HttpResult = tuple[int, bytes]
Transport = Callable[[str, str, dict[str, str], bytes | None], HttpResult]

DEFAULT_IMAGE_MODEL = 'fal-ai/flux/schnell'
DEFAULT_VIDEO_MODEL = 'fal-ai/wan/v2.1/image-to-video'


def fal_api_key() -> str:
    return (os.environ.get('FAL_KEY') or os.environ.get('FAL_API_KEY') or '').strip()


def _urllib_transport(method: str, url: str, headers: dict[str, str], body: bytes | None) -> HttpResult:
    request = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return response.status, response.read()
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read()


class FalProvider(ImageProvider, VideoProvider):
    name = 'cloud_fal'

    def __init__(self, api_key: str | None = None, transport: Transport | None = None):
        self.api_key = fal_api_key() if api_key is None else api_key.strip()
        self.transport = transport or _urllib_transport
        self.image_model = os.environ.get('FAL_IMAGE_MODEL', DEFAULT_IMAGE_MODEL)
        self.video_model = os.environ.get('FAL_VIDEO_MODEL', DEFAULT_VIDEO_MODEL)

    def status(self) -> ProviderStatus:
        if not self.api_key:
            return ProviderStatus(self.name, False, 'FAL_KEY is not set.', 'cloud', {'configured': False})
        return ProviderStatus(self.name, True, 'Fal key is configured.', 'cloud', {'configured': True})

    def _require(self) -> None:
        if not self.api_key:
            raise ProviderUnavailable('FAL_KEY is not set. The free local tier does not need Fal.')

    def _post(self, model: str, payload: dict[str, Any]) -> dict[str, Any]:
        self._require()
        status, body = self.transport(
            'POST',
            f'https://fal.run/{model}',
            {
                'Authorization': f'Key {self.api_key}',
                'Content-Type': 'application/json',
                'Accept': 'application/json',
            },
            json.dumps(payload).encode(),
        )
        if status >= 400:
            text = body.decode('utf-8', 'replace').replace(self.api_key, '[redacted]')
            raise ProviderError(f'Fal request failed ({status}): {text[:300]}')
        return json.loads(body.decode())

    def _download(self, url: str, dest: Path) -> Path:
        # The CDN link is already signed. Do not attach the Fal key to another host.
        status, body = self.transport('GET', url, {}, None)
        if status != 200:
            raise ProviderError(f'Fal download failed ({status})')
        dest.write_bytes(body)
        return dest

    def generate_keyframe(self, prompt: str, out_path: str | Path, *, negative_prompt: str = '', width: int = 1080, height: int = 1920, seed: int = 0, metadata: dict[str, Any] | None = None) -> Path:
        del metadata
        data = self._post(self.image_model, {
            'prompt': prompt,
            'negative_prompt': negative_prompt,
            'image_size': {'width': width, 'height': height},
            'num_images': 1,
            'seed': seed,
        })
        images = data.get('images') or []
        if not images or not images[0].get('url'):
            raise ProviderError('Fal image response did not include a file URL')
        dest = Path(out_path)
        dest.parent.mkdir(parents=True, exist_ok=True)
        return self._download(images[0]['url'], dest)

    def animate(self, keyframe: str | Path, out_path: str | Path, *, duration_s: float, motion: str = '', prompt: str = '', seed: int = 0, metadata: dict[str, Any] | None = None) -> Path:
        del metadata
        data = self._post(self.video_model, {
            'prompt': ' '.join(part for part in (prompt, motion) if part),
            'image_url': str(keyframe),
            'duration': duration_s,
            'seed': seed,
        })
        video = data.get('video') or {}
        url = video.get('url') or data.get('url')
        if not url:
            raise ProviderError('Fal video response did not include a file URL')
        dest = Path(out_path)
        dest.parent.mkdir(parents=True, exist_ok=True)
        return self._download(url, dest)
