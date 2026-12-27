"""Remove the background from a photo with a local segmentation model.

The model is IS-Net (general use, Apache-2.0), run with onnxruntime. It is downloaded once,
when the user first asks for it, checked against the size and MD5 checksum its publisher lists, and kept in the data folder.
"""

from __future__ import annotations

import hashlib
import io
import threading
import urllib.request
from pathlib import Path
from typing import Any

import numpy as np

from . import media_env, platform_runtime

MODEL_NAME = 'isnet-general-use.onnx'
MODEL_URL = 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx'
# Size and MD5 as published by rembg (the model's distributor) for this release asset.
MODEL_BYTES = 178_648_008
MODEL_MD5 = 'fc16ebd8b0c10d971d3513d564d01e29'
MODEL_MB = 171
INPUT_SIZE = 1024
MAX_UPLOAD = 20 * 1024 * 1024
MAX_SIDE = 4096

_state: dict[str, Any] = {'downloading': False, 'received': 0, 'total': 0, 'error': ''}
_lock = threading.Lock()
_session: Any = None


def model_path() -> Path:
    return media_env.default_data_dir() / 'models' / MODEL_NAME


def _md5(path: Path) -> str:
    digest = hashlib.md5()
    with path.open('rb') as handle:
        for block in iter(lambda: handle.read(1 << 20), b''):
            digest.update(block)
    return digest.hexdigest()


def runtime_available() -> bool:
    try:
        import onnxruntime as ort
        return 'CPUExecutionProvider' in ort.get_available_providers()
    except Exception:
        return False


def status() -> dict[str, Any]:
    available = runtime_available() if platform_runtime.is_macos() else True
    with _lock:
        state = dict(_state)
    ready = available and model_path().is_file() and not state['downloading']
    total = state['total'] or MODEL_BYTES
    return {
        'available': available,
        'ready': ready,
        'downloading': state['downloading'],
        'progress': round(min(1.0, state['received'] / total), 3) if state['downloading'] else (1.0 if ready else 0.0),
        'size_mb': MODEL_MB,
        'error': state['error'] if available else 'Local ONNX CPU inference is unavailable. Re-run local engine setup.',
    }


def _download() -> None:
    target = model_path()
    target.parent.mkdir(parents=True, exist_ok=True)
    part = target.with_suffix('.part')
    try:
        request = urllib.request.Request(MODEL_URL, headers={'User-Agent': 'CLIPEX-Studio'})
        with urllib.request.urlopen(request, timeout=60) as response, part.open('wb') as handle:
            total = int(response.headers.get('Content-Length') or 0)
            with _lock:
                _state['total'] = total
            while True:
                block = response.read(1 << 20)
                if not block:
                    break
                handle.write(block)
                with _lock:
                    _state['received'] += len(block)
        if part.stat().st_size != MODEL_BYTES or _md5(part) != MODEL_MD5:
            raise RuntimeError('The downloaded model did not match its published checksum, so it was discarded.')
        part.replace(target)
    except Exception as exc:
        part.unlink(missing_ok=True)
        with _lock:
            _state['error'] = str(exc)[:200]
    finally:
        with _lock:
            _state['downloading'] = False


def prepare() -> dict[str, Any]:
    """Start the one-time model download if it is not there yet."""
    if platform_runtime.is_macos() and not runtime_available():
        return status()
    if model_path().is_file():
        return status()
    with _lock:
        if not _state['downloading']:
            _state.update(downloading=True, received=0, total=0, error='')
            threading.Thread(target=_download, name='cutout-model-download', daemon=True).start()
    return status()


def _get_session() -> Any:
    global _session
    if _session is not None:
        return _session
    if not model_path().is_file():
        raise RuntimeError('Download the background removal model first.')
    import onnxruntime as ort

    available = set(ort.get_available_providers())
    if platform_runtime.is_macos():
        if 'CPUExecutionProvider' not in available:
            raise RuntimeError('Local ONNX CPU inference is unavailable.')
        providers = ['CPUExecutionProvider']
    else:
        providers = [p for p in ('CUDAExecutionProvider', 'CPUExecutionProvider') if p in available] or None
    _session = ort.InferenceSession(str(model_path()), providers=providers)
    return _session


def _prepare_input(image: Any) -> np.ndarray:
    from PIL import Image

    resized = image.convert('RGB').resize((INPUT_SIZE, INPUT_SIZE), Image.LANCZOS)
    arr = np.asarray(resized).astype(np.float32)
    arr = arr / max(float(arr.max()), 1e-6)
    mean = np.array([0.485, 0.456, 0.406], dtype=np.float32)
    arr = arr - mean  # IS-Net uses a standard deviation of 1.0
    return np.expand_dims(arr.transpose(2, 0, 1), 0).astype(np.float32)


def mask_from_prediction(pred: np.ndarray, size: tuple[int, int]) -> Any:
    """Turn the model's raw output into an 8-bit mask the size of the photo."""
    from PIL import Image

    plane = np.squeeze(np.asarray(pred, dtype=np.float32))
    lo, hi = float(plane.min()), float(plane.max())
    plane = (plane - lo) / (hi - lo) if hi > lo else np.zeros_like(plane)
    mask = Image.fromarray((plane * 255).astype(np.uint8), mode='L')
    return mask.resize(size, Image.LANCZOS)


def load_image(data: bytes) -> Any:
    from PIL import Image, ImageOps

    if not data:
        raise ValueError('Choose a photo to cut out.')
    if len(data) > MAX_UPLOAD:
        raise ValueError('Photos must be 20 MB or smaller.')
    try:
        image = Image.open(io.BytesIO(data))
        image.load()
    except Exception as exc:
        raise ValueError('That file is not a photo CLIPEX can read (use JPG, PNG or WebP).') from exc
    image = ImageOps.exif_transpose(image)
    if max(image.size) > MAX_SIDE:
        image.thumbnail((MAX_SIDE, MAX_SIDE))
    return image


def remove_background(data: bytes) -> bytes:
    """PNG bytes of the photo with a transparent background."""
    image = load_image(data)
    session = _get_session()
    input_name = session.get_inputs()[0].name
    outputs = session.run(None, {input_name: _prepare_input(image)})
    mask = mask_from_prediction(outputs[0][:, 0, :, :], image.size)
    cut = image.convert('RGBA')
    cut.putalpha(mask)
    buffer = io.BytesIO()
    cut.save(buffer, format='PNG', optimize=True)
    return buffer.getvalue()
