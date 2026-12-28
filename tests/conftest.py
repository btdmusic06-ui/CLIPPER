"""Make bundled FFmpeg discoverable so media tests can spawn it by name.

Several tests call ``ffmpeg``/``ffprobe`` directly. On a dev machine they may
only exist inside the Remotion compositor package (or not at all); prepend
that directory to PATH when needed so subprocesses find them.
"""
from __future__ import annotations

import os
import shutil
from pathlib import Path


def _ensure_ffmpeg_on_path() -> None:
    if shutil.which('ffmpeg') and shutil.which('ffprobe'):
        return
    root = Path(__file__).resolve().parent.parent
    # Prefer a full FFmpeg build: the desktop engine downloads one into
    # %LOCALAPPDATA%\CLIPPER\engine\ffmpeg\bin. The Remotion compositor build
    # is a fallback only — it lacks lavfi sources that fixtures rely on.
    candidates: list[Path] = []
    localappdata = os.environ.get('LOCALAPPDATA')
    if localappdata:
        candidates.append(Path(localappdata) / 'CLIPPER' / 'engine' / 'ffmpeg' / 'bin')
    clipper_bin = os.environ.get('CLIPPER_BIN')
    if clipper_bin:
        candidates.append(Path(clipper_bin))
    candidates.append(root / 'render-workers' / 'node_modules' / '@remotion' / 'compositor-win32-x64-msvc')
    candidates += sorted((root / 'render-workers' / 'node_modules' / '@remotion').glob('compositor-*'))
    exe = 'ffmpeg.exe' if os.name == 'nt' else 'ffmpeg'
    for directory in candidates:
        if (directory / exe).is_file():
            os.environ['PATH'] = str(directory) + os.pathsep + os.environ.get('PATH', '')
            return


_ensure_ffmpeg_on_path()
