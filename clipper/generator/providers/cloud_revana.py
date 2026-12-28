"""Optional Revana cloud adapter (`https://api.revana.si/v1`).

Reads `REVANA_API_KEY` from the environment only. When the key is missing the
provider reports unavailable and does not call the network, so the default
CLIPEX tier stays on the free local puppet animator.

Tiers, used when the public catalog cannot be read:

* `budget_cloud`: Nano Banana 2 stills, then Wan 3.0 or Veo 3.1 Fast motion.
* `cinematic_cloud`: Nano Banana Pro or GPT Image 2 stills, then Kling 4.0 or
  Seedance 2.5 motion.
"""
from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path
from typing import Any, Callable

from clipper.generator.providers.base import (
    CostCapExceeded,
    ImageProvider,
    ProviderError,
    ProviderStatus,
    ProviderUnavailable,
    VideoProvider,
)

API_ROOT = 'https://api.revana.si/v1'
CATALOG_URL = 'https://revana.si/data/models.json'

FALLBACK_TIERS: dict[str, dict[str, Any]] = {
    'budget_cloud': {
        'label': 'Budget cloud',
        'image_models': ['nano-banana-2'],
        'image_names': ['Nano Banana 2'],
        'video_models': ['wan-3.0', 'veo-3.1-fast'],
        'video_names': ['Wan 3.0', 'Veo 3.1 Fast'],
        'image_resolution': '1K',
        'video_resolution': '720p',
        'image_cap_usd': 0.08,
        'video_cap_usd': 0.55,
    },
    'cinematic_cloud': {
        'label': 'Cinematic cloud',
        'image_models': ['nano-banana-pro', 'gpt-image-2'],
        'image_names': ['Nano Banana Pro', 'GPT Image 2'],
        'video_models': ['kling-4.0', 'seedance-2.5'],
        'video_names': ['Kling 4.0', 'Seedance 2.5'],
        'image_resolution': '1K',
        'video_resolution': '720p',
        'image_cap_usd': 0.12,
        'video_cap_usd': 1.60,
    },
}

_VIDEO_RANGE = {
    'wan-3.0': (2, 30),
    'veo-3.1-fast': (4, 8),
    'kling-4.0': (3, 30),
    'seedance-2.5': (4, 30),
}
_VEO_DURATIONS = (4, 6, 8)


class HttpResult:
    def __init__(self, status: int, body: bytes, headers: dict[str, str] | None = None):
        self.status = status
        self.body = body
        self.headers = headers or {}


Transport = Callable[[str, str, dict[str, str], bytes | None], HttpResult]


def revana_api_key() -> str:
    return os.environ.get('REVANA_API_KEY', '').strip()


def snap_duration(seconds: float, model_id: str) -> int:
    """Pick a duration the model accepts, nearest to the shot length."""
    if model_id == 'veo-3.1-fast':
        return min(_VEO_DURATIONS, key=lambda item: (abs(item - seconds), -item))
    lo, hi = _VIDEO_RANGE.get(model_id, (2, 30))
    return int(min(hi, max(lo, round(seconds))))


def urllib_transport(method: str, url: str, headers: dict[str, str], body: bytes | None) -> HttpResult:
    request = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return HttpResult(response.status, response.read(), {k.lower(): v for k, v in response.headers.items()})
    except urllib.error.HTTPError as exc:
        return HttpResult(exc.code, exc.read(), {k.lower(): v for k, v in exc.headers.items()})


class RevanaClient:
    def __init__(
        self,
        api_key: str | None = None,
        transport: Transport | None = None,
        *,
        catalog_url: str = CATALOG_URL,
    ):
        self.api_key = revana_api_key() if api_key is None else api_key.strip()
        self.transport = transport or urllib_transport
        self.catalog_url = catalog_url

    def _redact(self, text: str) -> str:
        if self.api_key:
            return text.replace(self.api_key, '[redacted]')
        return text

    def _request(
        self,
        method: str,
        path: str,
        body: dict[str, Any] | None = None,
        *,
        extra_headers: dict[str, str] | None = None,
        auth: bool = True,
    ) -> Any:
        if auth and not self.api_key:
            raise ProviderUnavailable('REVANA_API_KEY is not set. Staying on the free local tier.')
        headers = {'Accept': 'application/json'}
        if auth:
            headers['Authorization'] = f'Bearer {self.api_key}'
        payload = None
        if body is not None:
            headers['Content-Type'] = 'application/json'
            payload = json.dumps(body).encode()
        if extra_headers:
            headers.update(extra_headers)
        url = path if path.startswith('http') else API_ROOT + path
        try:
            result = self.transport(method, url, headers, payload)
        except Exception as exc:
            raise ProviderError(self._redact(f'Revana network error: {exc}')) from exc
        if result.status >= 400:
            snippet = self._redact(result.body.decode('utf-8', 'replace')[:400])
            if result.status == 422 and 'max_cost_exceeded' in snippet:
                raise CostCapExceeded(snippet)
            raise ProviderError(f'Revana request failed ({result.status}): {snippet}')
        if not result.body:
            return {}
        return json.loads(result.body.decode())

    def fetch_catalog(self) -> dict[str, Any]:
        """Read the public model catalog. Failure returns an empty live list."""
        try:
            result = self.transport('GET', self.catalog_url, {'Accept': 'application/json'}, None)
        except Exception:
            return {'source': 'fallback', 'models': []}
        if result.status != 200:
            return {'source': 'fallback', 'models': []}
        try:
            data = json.loads(result.body.decode())
        except (UnicodeDecodeError, json.JSONDecodeError):
            return {'source': 'fallback', 'models': []}
        if not isinstance(data, dict):
            return {'source': 'fallback', 'models': []}
        data['source'] = 'live'
        return data

    def resolve_tier(self, tier: str) -> dict[str, Any]:
        preset = FALLBACK_TIERS.get(tier)
        if preset is None:
            raise ValueError(f'unknown Revana tier: {tier}')
        catalog = self.fetch_catalog()
        live = {
            model['id']: model
            for model in catalog.get('models') or []
            if isinstance(model, dict) and model.get('id')
        }

        def pick(ids: list[str]) -> tuple[str, str]:
            for model_id in ids:
                if model_id in live:
                    return model_id, 'live'
            return ids[0], 'fallback'

        image_id, image_source = pick(preset['image_models'])
        video_id, video_source = pick(preset['video_models'])
        return {
            'tier': tier,
            'label': preset['label'],
            'image_id': image_id,
            'video_id': video_id,
            'image_models': list(preset['image_models']),
            'video_models': list(preset['video_models']),
            'image_names': list(preset['image_names']),
            'video_names': list(preset['video_names']),
            'source': 'live' if live else 'fallback',
            'image_source': image_source,
            'video_source': video_source,
            'image_resolution': preset['image_resolution'],
            'video_resolution': preset['video_resolution'],
            'image_cap_usd': preset['image_cap_usd'],
            'video_cap_usd': preset['video_cap_usd'],
        }

    def quote(self, model: str, payload_input: dict[str, Any], *, max_cost_usd: float | None = None) -> dict[str, Any]:
        body: dict[str, Any] = {'model': model, 'input': payload_input}
        if max_cost_usd is not None:
            body['max_cost_usd'] = max_cost_usd
        return self._request('POST', '/generations/quote', body)

    def submit(
        self,
        model: str,
        payload_input: dict[str, Any],
        *,
        idempotency_key: str,
        max_cost_usd: float | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        body: dict[str, Any] = {'model': model, 'input': payload_input}
        if max_cost_usd is not None:
            body['max_cost_usd'] = max_cost_usd
        if metadata:
            body['metadata'] = metadata
        return self._request(
            'POST', '/generations', body,
            extra_headers={'Idempotency-Key': idempotency_key},
        )

    def poll(self, generation_id: str) -> dict[str, Any]:
        return self._request('GET', f'/generations/{generation_id}')

    def wait(
        self,
        generation_id: str,
        *,
        timeout_s: float = 90,
        interval_s: float = 0.01,
        sleep: Callable[[float], None] = time.sleep,
    ) -> dict[str, Any]:
        deadline = time.monotonic() + timeout_s
        while True:
            data = self.poll(generation_id)
            status = data.get('status')
            if status == 'succeeded':
                return data
            if status in {'failed', 'cancelled', 'canceled'}:
                raise ProviderError(self._redact(str(data.get('error') or status)))
            if time.monotonic() >= deadline:
                raise ProviderError(f'generation {generation_id} timed out')
            sleep(interval_s)

    def upload_file(self, path: Path) -> str:
        data = path.read_bytes()
        created = self._request('POST', '/uploads', {
            'content_type': 'image/png',
            'bytes': len(data),
            'filename': path.name,
        })
        headers = {str(key): str(value) for key, value in (created.get('upload_headers') or {}).items()}
        result = self.transport(str(created.get('upload_method') or 'PUT'), created['upload_url'], headers, data)
        if result.status not in {200, 201, 204}:
            raise ProviderError(f'Revana upload failed ({result.status})')
        return str(created['url'])

    def download(self, url: str, dest: Path) -> Path:
        host = urllib.parse.urlparse(url).hostname or ''
        headers: dict[str, str] = {}
        if host.endswith('api.revana.si') and self.api_key:
            headers['Authorization'] = f'Bearer {self.api_key}'
        result = self.transport('GET', url, headers, None)
        if result.status != 200:
            raise ProviderError(f'Revana download failed ({result.status})')
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(result.body)
        return dest


def _quoted_price(quote: dict[str, Any]) -> float | None:
    for key in ('reserved_usd', 'quoted_usd'):
        if quote.get(key) is not None:
            return float(quote[key])
    return None


class RevanaProvider(ImageProvider, VideoProvider):
    name = 'cloud_revana'

    def __init__(
        self,
        *,
        tier: str = 'budget_cloud',
        api_key: str | None = None,
        transport: Transport | None = None,
        max_cost_usd: float | None = None,
    ):
        if tier not in FALLBACK_TIERS:
            raise ValueError(f'unknown Revana tier: {tier}')
        self.tier = tier
        self.max_cost_usd = max_cost_usd
        self.client = RevanaClient(api_key=api_key, transport=transport)

    def status(self) -> ProviderStatus:
        details = {
            'tier': self.tier,
            'image_models': FALLBACK_TIERS[self.tier]['image_models'],
            'video_models': FALLBACK_TIERS[self.tier]['video_models'],
            'configured': bool(self.client.api_key),
        }
        if not self.client.api_key:
            return ProviderStatus(
                self.name, False,
                'REVANA_API_KEY is not set. CLIPEX stays on the free local tier.',
                'cloud', details,
            )
        return ProviderStatus(self.name, True, 'Revana key is configured.', 'cloud', details)

    def _require(self) -> None:
        if not self.client.api_key:
            raise ProviderUnavailable('REVANA_API_KEY is not set. CLIPEX stays on the free local tier.')

    def _cap(self, kind: str, resolved: dict[str, Any]) -> float:
        if self.max_cost_usd is not None:
            return float(self.max_cost_usd)
        return float(resolved['image_cap_usd'] if kind == 'image' else resolved['video_cap_usd'])

    def _guard(self, quote: dict[str, Any], cap: float) -> None:
        price = _quoted_price(quote)
        if price is not None and price > cap + 1e-9:
            raise CostCapExceeded(f'quote ${price:.4f} exceeds max_cost_usd ${cap:.4f}')

    def quote_image(self, prompt: str) -> dict[str, Any]:
        self._require()
        resolved = self.client.resolve_tier(self.tier)
        cap = self._cap('image', resolved)
        return self.client.quote(resolved['image_id'], self._image_input(prompt, ''), max_cost_usd=cap)

    def quote_video(self, prompt: str, duration_s: float) -> dict[str, Any]:
        self._require()
        resolved = self.client.resolve_tier(self.tier)
        cap = self._cap('video', resolved)
        return self.client.quote(
            resolved['video_id'],
            self._video_input(prompt, 'https://example.com/frame.png', duration_s, resolved['video_id']),
            max_cost_usd=cap,
        )

    def _image_input(self, prompt: str, negative_prompt: str) -> dict[str, Any]:
        text = prompt if not negative_prompt else f'{prompt}\nAvoid: {negative_prompt}'
        resolved_resolution = FALLBACK_TIERS[self.tier]['image_resolution']
        return {
            'prompt': text,
            'aspect_ratio': '9:16',
            'resolution': resolved_resolution,
            'output_format': 'png',
            'num_images': 1,
        }

    def _video_input(self, prompt: str, image_url: str, duration_s: float, model_id: str) -> dict[str, Any]:
        return {
            'prompt': prompt,
            'image_url': image_url,
            'aspect_ratio': '9:16',
            'resolution': FALLBACK_TIERS[self.tier]['video_resolution'],
            'duration': snap_duration(duration_s, model_id),
            'audio': False,
        }

    def _finish(self, model: str, payload_input: dict[str, Any], cap: float, kind: str, dest: Path) -> Path:
        quote = self.client.quote(model, payload_input, max_cost_usd=cap)
        self._guard(quote, cap)
        created = self.client.submit(
            model, payload_input,
            idempotency_key=str(uuid.uuid4()),
            max_cost_usd=cap,
            metadata={'app': 'clipex', 'kind': kind, 'tier': self.tier},
        )
        generation_id = str(created.get('id') or '')
        if not generation_id:
            raise ProviderError('Revana did not return a generation id')
        done = self.client.wait(generation_id)
        urls = ((done.get('output') or {}).get('urls')) or []
        if not urls:
            raise ProviderError('Revana generation succeeded without a file URL')
        return self.client.download(str(urls[0]), dest)

    def generate_keyframe(
        self,
        prompt: str,
        out_path: str | Path,
        *,
        negative_prompt: str = '',
        width: int = 1080,
        height: int = 1920,
        seed: int = 0,
        metadata: dict[str, Any] | None = None,
    ) -> Path:
        del width, height, seed, metadata
        self._require()
        resolved = self.client.resolve_tier(self.tier)
        dest = Path(out_path)
        return self._finish(
            resolved['image_id'],
            self._image_input(prompt, negative_prompt),
            self._cap('image', resolved),
            'image',
            dest,
        )

    def animate(
        self,
        keyframe: str | Path,
        out_path: str | Path,
        *,
        duration_s: float,
        motion: str = '',
        prompt: str = '',
        seed: int = 0,
        metadata: dict[str, Any] | None = None,
    ) -> Path:
        del seed, metadata
        self._require()
        resolved = self.client.resolve_tier(self.tier)
        image_url = self.client.upload_file(Path(keyframe))
        text = ' '.join(part for part in (prompt, motion) if part)
        dest = Path(out_path)
        return self._finish(
            resolved['video_id'],
            self._video_input(text, image_url, duration_s, resolved['video_id']),
            self._cap('video', resolved),
            'video',
            dest,
        )
