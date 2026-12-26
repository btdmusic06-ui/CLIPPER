"""CLIPPER preflight checker.

Usage:
    python -m clipper.doctor          # human-readable PASS / WARN / FAIL table
    python -m clipper.doctor --json   # machine-readable report

Exit code is 0 when core runtime requirements (Python, FFmpeg, Node.js) are met,
1 otherwise. Optional components only produce WARN rows.
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import platform
import re
import shutil
import socket
import subprocess
import sys
import urllib.request
from dataclasses import asdict, dataclass, field
from typing import Callable

PASS, WARN, FAIL = 'PASS', 'WARN', 'FAIL'
MIN_PYTHON = (3, 11)
MIN_NODE = 20
PORTS = (8000, 3000)
PY_PACKAGES = {
    'fastapi': 'fastapi',
    'uvicorn': 'uvicorn',
    'PIL': 'pillow',
    'cv2': 'opencv-python-headless',
    'stripe': 'stripe',
}


@dataclass
class Check:
    name: str
    status: str
    detail: str
    hint: str = ''
    core: bool = False


@dataclass
class Report:
    os: str
    checks: list[Check] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return not any(c.core and c.status == FAIL for c in self.checks)

    def to_dict(self) -> dict:
        return {'os': self.os, 'ok': self.ok, 'checks': [asdict(c) for c in self.checks]}


def os_family(system: str | None = None) -> str:
    s = (system or platform.system()).lower()
    if s.startswith('win'):
        return 'windows'
    if s == 'darwin':
        return 'macos'
    return 'linux'


HINTS = {
    'python': {'windows': 'winget install -e --id Python.Python.3.12',
               'macos': 'brew install python@3.12',
               'linux': 'sudo apt install python3.12 python3.12-venv'},
    'ffmpeg': {'windows': 'winget install -e --id Gyan.FFmpeg',
               'macos': 'brew install ffmpeg',
               'linux': 'sudo apt install ffmpeg'},
    'node': {'windows': 'winget install -e --id OpenJS.NodeJS.LTS',
             'macos': 'brew install node@20',
             'linux': 'Install Node.js 20 LTS from https://nodejs.org (or: sudo apt install nodejs npm)'},
    'tts': {'windows': 'winget install -e --id eSpeak-NG.eSpeak-NG',
            'macos': 'brew install espeak-ng',
            'linux': 'sudo apt install espeak-ng'},
    'gpu': {'windows': 'Optional: install current NVIDIA drivers for h264_nvenc',
            'macos': 'Optional: NVENC is not available on macOS; CPU/VideoToolbox encoding is used',
            'linux': 'Optional: install NVIDIA drivers + an NVENC-enabled FFmpeg build'},
}


def hint(key: str, fam: str) -> str:
    return HINTS.get(key, {}).get(fam, '')


def _run(cmd: list[str], timeout: float = 10) -> str:
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        return (p.stdout or '') + (p.stderr or '')
    except (OSError, subprocess.SubprocessError):
        return ''


def parse_version(text: str) -> tuple[int, ...] | None:
    m = re.search(r'(\d+)\.(\d+)(?:\.(\d+))?', text or '')
    if not m:
        return None
    return tuple(int(g) for g in m.groups() if g is not None)


def check_python(version: tuple[int, ...] | None = None, fam: str = 'linux') -> Check:
    v = tuple(version or sys.version_info[:3])
    label = '.'.join(str(x) for x in v)
    if v[:2] >= MIN_PYTHON:
        return Check('Python >= 3.11', PASS, label, core=True)
    return Check('Python >= 3.11', FAIL, label + ' (too old)', hint('python', fam), core=True)


def check_binary(name: str, key: str, fam: str, which: Callable[[str], str | None] = shutil.which,
                 core: bool = True) -> Check:
    path = which(name)
    if path:
        first = _run([path, '-version']).splitlines()
        return Check(name, PASS, (first[0][:70] if first else path), core=core)
    return Check(name, FAIL if core else WARN, 'not found on PATH', hint(key, fam), core=core)


def check_node(fam: str, which: Callable[[str], str | None] = shutil.which,
               version_text: str | None = None) -> Check:
    path = which('node')
    if not path:
        return Check('node >= 20', FAIL, 'not found on PATH', hint('node', fam), core=True)
    text = version_text if version_text is not None else _run([path, '--version'])
    v = parse_version(text)
    if v and v[0] >= MIN_NODE:
        return Check('node >= 20', PASS, text.strip(), core=True)
    return Check('node >= 20', FAIL, (text.strip() or 'unknown') + ' (too old)', hint('node', fam), core=True)


def check_npm(fam: str, which: Callable[[str], str | None] = shutil.which) -> Check:
    path = which('npm') or which('npm.cmd')
    if path:
        return Check('npm', PASS, _run([path, '--version']).strip() or path, core=True)
    return Check('npm', FAIL, 'not found on PATH', hint('node', fam), core=True)


def check_tts(fam: str, which: Callable[[str], str | None] = shutil.which) -> Check:
    if fam == 'macos' and which('say'):
        return Check('offline TTS', PASS, 'macOS system speech (installed voices)')
    for name in ('piper', 'espeak-ng', 'espeak'):
        if which(name):
            return Check('offline TTS', PASS, name)
    return Check('offline TTS', WARN, 'none of piper / espeak-ng / espeak found (AI dubbing disabled)',
                 hint('tts', fam))


def check_gpu(fam: str, which: Callable[[str], str | None] = shutil.which,
              encoders_text: str | None = None) -> Check:
    ff = which('ffmpeg')
    if not ff:
        return Check('GPU / NVENC', WARN, 'ffmpeg missing, cannot probe', hint('gpu', fam))
    text = encoders_text if encoders_text is not None else _run([ff, '-hide_banner', '-encoders'])
    has_nvenc = 'h264_nvenc' in text
    has_smi = bool(which('nvidia-smi'))
    if has_nvenc and has_smi:
        return Check('GPU / NVENC', PASS, 'h264_nvenc + NVIDIA GPU detected')
    if has_nvenc:
        return Check('GPU / NVENC', WARN, 'FFmpeg has h264_nvenc but no NVIDIA GPU detected; CPU encoding used',
                     hint('gpu', fam))
    return Check('GPU / NVENC', WARN, 'no NVENC; CPU encoding (libx264) will be used', hint('gpu', fam))


def check_package(module: str, dist: str, find=importlib.util.find_spec) -> Check:
    try:
        found = find(module) is not None
    except (ImportError, ValueError):
        found = False
    if found:
        return Check('py:' + module, PASS, 'installed', core=module in ('fastapi', 'uvicorn'))
    core = module in ('fastapi', 'uvicorn')
    return Check('py:' + module, FAIL if core else WARN, 'not installed',
                 'pip install -e .   (or: pip install ' + dist + ')', core=core)


def _port_in_use(port: int, host: str = '127.0.0.1') -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        return s.connect_ex((host, port)) == 0


def _serves_clipper(port: int) -> bool:
    paths = ['/api/capabilities', '/health'] if port == 8000 else ['/studio', '/']
    for path in paths:
        try:
            with urllib.request.urlopen(f'http://127.0.0.1:{port}{path}', timeout=2) as r:
                body = r.read(200000).decode('utf-8', 'ignore')
                if r.status == 200 and ('clipper' in body.lower() or path == '/api/capabilities'):
                    return True
        except Exception:
            continue
    return False


def check_port(port: int, in_use: Callable[[int], bool] = _port_in_use,
               serves: Callable[[int], bool] = _serves_clipper) -> Check:
    name = f'port {port}'
    if not in_use(port):
        return Check(name, PASS, 'free')
    if serves(port):
        return Check(name, PASS, 'already serving CLIPPER')
    return Check(name, WARN, 'in use by another program',
                 'Stop the other program or free the port before starting CLIPPER')


def run_checks() -> Report:
    fam = os_family()
    rep = Report(os=f'{platform.system()} {platform.release()} ({fam})')
    rep.checks.append(check_python(fam=fam))
    rep.checks.append(check_binary('ffmpeg', 'ffmpeg', fam))
    rep.checks.append(check_binary('ffprobe', 'ffmpeg', fam))
    rep.checks.append(check_gpu(fam))
    rep.checks.append(check_tts(fam))
    rep.checks.append(check_node(fam))
    rep.checks.append(check_npm(fam))
    for mod, dist in PY_PACKAGES.items():
        rep.checks.append(check_package(mod, dist))
    for port in PORTS:
        rep.checks.append(check_port(port))
    return rep


def format_table(rep: Report) -> str:
    w = max(len(c.name) for c in rep.checks) if rep.checks else 10
    lines = [f'CLIPPER doctor - {rep.os}', '-' * 72]
    for c in rep.checks:
        lines.append(f'[{c.status}] {c.name.ljust(w)}  {c.detail}')
        if c.hint and c.status != PASS:
            lines.append(f'       {"".ljust(w)}  -> {c.hint}')
    lines.append('-' * 72)
    counts = {s: sum(1 for c in rep.checks if c.status == s) for s in (PASS, WARN, FAIL)}
    verdict = 'READY' if rep.ok else 'NOT READY (fix FAIL rows above)'
    lines.append(f'{counts[PASS]} pass, {counts[WARN]} warn, {counts[FAIL]} fail -> {verdict}')
    return '\n'.join(lines)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog='python -m clipper.doctor', description='CLIPPER preflight checker')
    ap.add_argument('--json', action='store_true', help='print a JSON report')
    args = ap.parse_args(argv)
    rep = run_checks()
    print(json.dumps(rep.to_dict(), indent=2) if args.json else format_table(rep))
    return 0 if rep.ok else 1


if __name__ == '__main__':
    sys.exit(main())
