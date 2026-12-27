"""Real hardware, storage, and AI model telemetry for the Admin Panel."""
from __future__ import annotations

import os
import platform
import shutil
import subprocess
from pathlib import Path
from typing import Any

import httpx
import psutil

from clipper import media_env, queue_worker, storage, supabase_store, platform_runtime


def _gpu_metrics() -> dict[str, Any]:
    if platform_runtime.is_macos():
        return {'available': False, 'reason': 'Native macOS local runtime currently uses CPU; CUDA metrics are not available.'}
    smi = shutil.which('nvidia-smi')
    if not smi:
        return {'available': False, 'reason': 'nvidia-smi not found'}
    try:
        out = subprocess.check_output(
            [
                smi,
                '--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu',
                '--format=csv,noheader,nounits',
            ],
            text=True,
            timeout=5,
        ).strip()
        if not out:
            return {'available': False, 'reason': 'No GPU rows returned'}
        first = out.splitlines()[0]
        parts = [p.strip() for p in first.split(',')]
        if len(parts) < 5:
            return {'available': False, 'reason': 'Unexpected nvidia-smi output'}
        return {
            'available': True,
            'name': parts[0],
            'utilization_pct': float(parts[1]),
            'memory_used_mb': float(parts[2]),
            'memory_total_mb': float(parts[3]),
            'temperature_c': float(parts[4]),
        }
    except Exception as exc:
        return {'available': False, 'reason': str(exc)[:160]}


def _dir_size_bytes(folder: Path) -> int:
    total = 0
    if not folder.exists():
        return 0
    try:
        for entry in folder.rglob('*'):
            if entry.is_file():
                try:
                    total += entry.stat().st_size
                except OSError:
                    pass
    except OSError:
        pass
    return total


def _ollama_status() -> dict[str, Any]:
    base = (os.environ.get('OLLAMA_URL') or 'http://127.0.0.1:11434').rstrip('/')
    try:
        resp = httpx.get(f'{base}/api/tags', timeout=1.5)
        if resp.is_success:
            models = [m.get('name') for m in (resp.json().get('models') or []) if m.get('name')]
            return {'available': True, 'url': base, 'models': models}
    except Exception:
        pass
    return {'available': False, 'url': base, 'models': []}


def collect_system_telemetry(root: Path, db_path: Path | str) -> dict[str, Any]:
    mem = psutil.virtual_memory()
    cpu_pct = psutil.cpu_percent(interval=0.1)
    disk = shutil.disk_usage(str(root if root.exists() else Path.cwd()))
    caps = media_env.capabilities()

    data_bytes = _dir_size_bytes(root)
    db_bytes = Path(db_path).stat().st_size if Path(db_path).is_file() else 0

    return {
        'host': {
            'platform': platform.platform(),
            'python': platform.python_version(),
            'cpu_count': os.cpu_count() or 1,
            'cpu_percent': round(float(cpu_pct), 1),
            'ram_used_gb': round(mem.used / (1024 ** 3), 2),
            'ram_total_gb': round(mem.total / (1024 ** 3), 2),
            'ram_percent': round(float(mem.percent), 1),
            'disk_free_gb': round(disk.free / (1024 ** 3), 2),
            'disk_total_gb': round(disk.total / (1024 ** 3), 2),
            'disk_used_pct': round(((disk.total - disk.free) / max(1, disk.total)) * 100.0, 1),
        },
        'gpu': _gpu_metrics(),
        'storage': {
            **storage.storage_status(),
            'data_dir_bytes': data_bytes,
            'data_dir_mb': round(data_bytes / (1024 ** 2), 2),
            'db_bytes': db_bytes,
        },
        'queue': queue_worker.queue_status(),
        'database': supabase_store.supabase_status(),
        'ai_models': {
            'ffmpeg': caps.get('ffmpeg'),
            'nvenc': caps.get('nvenc'),
            'cuda': caps.get('cuda'),
            'whisper': caps.get('faster_whisper'),
            'opencv': caps.get('opencv'),
            'diarization': caps.get('diarization'),
            'ollama': _ollama_status(),
        },
    }
