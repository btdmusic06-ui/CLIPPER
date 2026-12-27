"""Portable runtime policy for the native macOS desktop engine.

Only Apple Silicon macOS 14+ is eligible for the current secure wheel-only local
runtime. Intel shell users may use the official online Studio explicitly; they
must never get an unsupported/downgraded encryption dependency or cloud upload
fallback through this Python process. No CUDA or experimental Metal inference is
claimed on macOS until its actual supported runtime is independently verified.
"""
from __future__ import annotations

import os
import platform
import re
import sys
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class MacLocalSupport:
    supported: bool
    architecture: str
    macos_version: str
    reason: str | None = None


def is_macos() -> bool:
    return sys.platform == 'darwin'


def mac_local_support(*, system: str | None = None, machine: str | None = None,
                      version: str | None = None) -> MacLocalSupport:
    system = sys.platform if system is None else system
    machine = platform.machine() if machine is None else machine
    version = platform.mac_ver()[0] if version is None else version
    arch = machine.lower()
    if system != 'darwin':
        return MacLocalSupport(False, arch, version, 'This is not a native macOS runtime.')
    if arch not in ('arm64', 'aarch64'):
        return MacLocalSupport(False, arch, version,
            'Local editing is not yet supported on Intel macOS with current secure dependencies. '
            'Use Open CLIPEX online, or install the Apple Silicon build on an Apple Silicon Mac.')
    match = re.match(r'^(\d+)(?:\.|$)', version)
    if not match or int(match.group(1)) < 14:
        return MacLocalSupport(False, arch, version,
            'The native local engine requires macOS 14 or newer. Open CLIPEX online or update macOS.')
    return MacLocalSupport(True, arch, version)


def mac_desktop_defaults(home: Path | None = None) -> dict[str, str]:
    """Use writable per-user folders, never the signed application bundle."""
    override = (os.environ.get('CLIPPER_DESKTOP_HOME') or '').strip()
    supplied_data = (os.environ.get('CLIPPER_DATA') or '').strip()
    if override:
        root = Path(override).expanduser()
    elif supplied_data:
        # Isolated/demo/dev callers that supply a data directory must not read
        # the user's real desktop .env or models as an implicit fallback.
        root = Path(supplied_data).expanduser().resolve().parent
    else:
        root = (home or Path.home()) / 'Library' / 'Application Support' / 'CLIPPER'
    engine = root / 'engine'
    models = engine / 'models'
    return {
        'CLIPPER_DATA': str(root / 'data'),
        'CLIPPER_HOME': str(engine),
        'CLIPPER_MODELS': str(models),
        'HF_HOME': str(models / 'huggingface'),
    }


def configure_macos_desktop() -> None:
    """Called only by packaged desktop_serve, before importing the API."""
    if not is_macos():
        return
    support = mac_local_support()
    if not support.supported:
        raise RuntimeError(support.reason)
    if sys.version_info[:2] != (3, 12):
        raise RuntimeError('The native macOS local runtime requires its managed Python 3.12 interpreter.')
    for key, value in mac_desktop_defaults().items():
        os.environ.setdefault(key, value)
    # The current native release has a CPU-only, local model contract. Never
    # inherit stale NVIDIA or remote Ollama endpoints from another workstation.
    os.environ.update(CLIPPER_NVENC='0', CLIPPER_DISABLE_NVENC_PROBE='1',
                      CLIPPER_WHISPER_DEVICE='cpu', CLIPPER_WHISPER_BATCH='0',
                      CLIPPER_OLLAMA_URL='http://127.0.0.1:11434',
                      OLLAMA_HOST='http://127.0.0.1:11434',
                      OLLAMA_URL='http://127.0.0.1:11434')
