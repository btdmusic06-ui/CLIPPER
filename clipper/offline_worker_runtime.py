"""Trusted local runtime selection and minimal environment for faceless workers.

This is defense in depth, not an operating-system sandbox. Python packages,
model files and the chosen interpreter must already be trusted by the operator.
"""
from __future__ import annotations

import os
import re
from pathlib import Path

# Only operating-system and runtime discovery settings. Never inherit provider
# credentials, arbitrary app settings, PYTHONPATH, PYTHONHOME or HF_TOKEN.
_OS_RUNTIME_KEYS = frozenset({
    'SYSTEMROOT', 'WINDIR', 'SYSTEMDRIVE', 'COMSPEC', 'PATHEXT', 'PATH',
    'TEMP', 'TMP', 'TMPDIR', 'LANG', 'LC_ALL', 'LC_CTYPE',
    'CUDA_PATH', 'CUDA_VISIBLE_DEVICES', 'LD_LIBRARY_PATH',
})
PYTHON_FLAGS = ('-I', '-B', '-X', 'utf8')


def _remote_path(path: Path) -> bool:
    if str(path).startswith(('\\\\', '//')):
        return True
    if os.name == 'nt':
        import ctypes
        # A drive letter mapped to a network share is also remote. Check the
        # anchor before and after resolve() so we skip direct remote paths.
        return ctypes.windll.kernel32.GetDriveTypeW(str(path.anchor)) == 4
    return False


def local_path(raw: str, *, directory: bool = False) -> Path | None:
    try:
        path = Path(raw)
        if not raw or not path.is_absolute() or _remote_path(path):
            return None
        path = path.resolve(strict=True)
        if _remote_path(path):
            return None
        return path if (path.is_dir() if directory else path.is_file()) else None
    except (OSError, ValueError, RuntimeError):
        return None


def trusted_python(raw: str) -> Path | None:
    """Only operator-selected existing local Python executables. No client input."""
    runtime = local_path(raw)
    if runtime and re.fullmatch(r'python(?:3(?:\.\d+)?)?(?:\.exe)?', Path(raw).name, re.I):
        # Validate the resolved target, but invoke the original local entry.
        # Resolving away a venv's python symlink would bypass its site-packages.
        return Path(os.path.abspath(raw))
    return None


def worker_env(*, scratch: Path | None = None, cpu_voice: bool = False):
    # Read only enumerated OS values. Do not iterate over unrelated secret
    # environment values merely to discard them.
    env = {key: os.environ[key] for key in _OS_RUNTIME_KEYS if key in os.environ}
    if scratch is None:
        for name in ('CLIPPER_HOME', 'CLIPPER_DATA', 'TEMP', 'TMP', 'TMPDIR'):
            scratch = local_path(os.environ.get(name, ''), directory=True)
            if scratch:
                break
    if scratch is None:
        raise ValueError('Configure a local engine or temporary directory for the worker.')
    directory = local_path(str(scratch), directory=True)
    if not directory:
        raise ValueError('The local worker scratch directory is unavailable.')
    # Redirect common default cache/profile writes to the engine-owned
    # scratch directory. The environment is for the child process only.
    env.update(HOME=str(directory), USERPROFILE=str(directory),
               TEMP=str(directory), TMP=str(directory), TMPDIR=str(directory),
               HF_HOME=str(directory / 'hf'),
               XDG_CACHE_HOME=str(directory / 'cache'),
               XDG_CONFIG_HOME=str(directory / 'config'),
               CUDA_CACHE_PATH=str(directory / 'cuda-cache'),
               TORCH_HOME=str(directory / 'torch'),
               TORCHINDUCTOR_CACHE_DIR=str(directory / 'torch-compile'),
               TRITON_CACHE_DIR=str(directory / 'triton'))
    env.update(HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1', HF_HUB_DISABLE_TELEMETRY='1',
               HF_HUB_DISABLE_PROGRESS_BARS='1', TQDM_DISABLE='1',
               HF_HUB_DISABLE_IMPLICIT_TOKEN='1')
    if cpu_voice:
        env.update(ONNX_PROVIDER='CPUExecutionProvider', OMP_NUM_THREADS='2', MKL_NUM_THREADS='2')
    return env
