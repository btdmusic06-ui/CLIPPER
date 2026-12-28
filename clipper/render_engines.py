"""Pluggable headless video render engines (FFmpeg default, Remotion, HyperFrames)."""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
from pathlib import Path
from typing import Any, Callable

from clipper import media_env
from clipper.offline_worker_runtime import local_path, worker_env

RENDER_ENGINES: tuple[str, ...] = ('ffmpeg', 'remotion', 'hyperframes')
DEFAULT_ENGINE = 'ffmpeg'

REPO_ROOT = Path(__file__).resolve().parent.parent
WORKER_DIR = REPO_ROOT / 'render-workers'
WORKER_SCRIPT = WORKER_DIR / 'worker.mjs'

FFMPEG_TEMPLATES: list[dict[str, Any]] = [
    {
        'id': 'native',
        'engine': 'ffmpeg',
        'label': 'Native FFmpeg Pipeline',
        'description': 'Default hardware-accelerated FFmpeg compositing, Ken Burns, and ASS captions.',
        'default_props': {},
    },
]

_PROBE_LOCK = threading.Lock()
_PROBE_CACHE: dict[str, Any] | None = None

# ───────── props a user may set on /api/render/engine-clip ─────────
# Users may only set text, colours, scene numbers and timed words. Media props such as
# backgroundImage/backgroundVideo are set by CLIPEX's own pipelines (faceless, OpenMotion) with
# server files; from a request they would make the renderer fetch any URL (SSRF) or local file.
_TEXT_PROPS = {'title', 'subtitle', 'badge', 'headline', 'body', 'metric'}
_COLOR_PROPS = {'accent', 'secondaryAccent', 'bgColor', 'highlightColor'}
_COUNT_PROPS = {'sceneIndex', 'totalScenes'}
_PUBLIC_PROPS: dict[str, set[str]] = {
    'KineticTitle': {'title', 'subtitle', 'badge', 'accent', 'secondaryAccent', 'bgColor'},
    'FacelessScene': {'headline', 'body', 'accent', 'secondaryAccent', 'sceneIndex', 'totalScenes'},
    'KineticCaptionCard': {'title', 'words', 'accent', 'highlightColor', 'bgColor'},
    'kinetic-opener': {'badge', 'title', 'subtitle', 'accent', 'secondaryAccent'},
    'lower-third-card': {'badge', 'title', 'subtitle', 'accent'},
    'stat-callout': {'metric', 'title', 'subtitle', 'accent'},
}
_HEX = re.compile(r'^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$')
_CONTROL = re.compile(r'[\x00-\x08\x0b-\x1f\x7f]')
MAX_TEXT = 300
MAX_WORDS = 400


def public_render_props(engine: str, template: str | None, props: dict[str, Any] | None) -> dict[str, Any]:
    """Check props sent by a user for a template; return a clean copy or raise ValueError."""
    eff = (template or '').strip() or default_template_for_engine(validate_engine(engine))
    allowed = _PUBLIC_PROPS.get(eff)
    if allowed is None:
        raise ValueError(f'Unknown template {eff!r}')
    props = dict(props or {})
    refused = sorted(set(props) - allowed)
    if refused:
        raise ValueError(f'These props cannot be set for {eff}: {", ".join(refused)}. Allowed: {", ".join(sorted(allowed))}')
    clean: dict[str, Any] = {}
    for key, value in props.items():
        if key in _TEXT_PROPS:
            if not isinstance(value, str) or len(value) > MAX_TEXT:
                raise ValueError(f'{key} must be text of at most {MAX_TEXT} characters')
            clean[key] = _CONTROL.sub(' ', value)
        elif key in _COLOR_PROPS:
            if not isinstance(value, str) or not _HEX.match(value):
                raise ValueError(f'{key} must be a hex colour such as #38BDF8')
            clean[key] = value
        elif key in _COUNT_PROPS:
            if isinstance(value, bool) or not isinstance(value, int) or not 0 <= value <= 1000:
                raise ValueError(f'{key} must be a whole number from 0 to 1000')
            clean[key] = value
        elif key == 'words':
            if not isinstance(value, list) or len(value) > MAX_WORDS:
                raise ValueError(f'words must be a list of at most {MAX_WORDS} items')
            words = []
            for w in value:
                ok = (isinstance(w, dict) and set(w) <= {'text', 'start', 'end'} and isinstance(w.get('text'), str)
                      and len(w['text']) <= 64 and all(isinstance(w.get(k), (int, float)) and not isinstance(w.get(k), bool)
                                                       and 0 <= w[k] <= 600 for k in ('start', 'end')))
                if not ok:
                    raise ValueError('each word needs text (up to 64 characters), start and end in seconds')
                words.append({'text': _CONTROL.sub(' ', w['text']), 'start': float(w['start']), 'end': float(w['end'])})
            clean[key] = words
    return clean


def validate_engine(engine: str | None) -> str:
    val = (engine or DEFAULT_ENGINE).strip().lower()
    if not val:
        return DEFAULT_ENGINE
    if val not in RENDER_ENGINES:
        raise ValueError(f'Unsupported render engine: {val}. Expected one of: {", ".join(RENDER_ENGINES)}')
    return val


# No optional renderer has an independently reviewed, offline-pinned resource
# bundle in this release. Dependency metadata alone does not establish integrity
# or prove that a browser worker will not fetch an external script. Enabling one
# requires a future reviewed release (never an environment or request override).
_OFFLINE_REVIEWED_ENGINES: frozenset[str] = frozenset()
_OPTIONAL_PINS = {
    'remotion': {'remotion': '4.0.551', '@remotion/renderer': '4.0.551',
                 '@remotion/bundler': '4.0.551', 'react': '18.3.1', 'react-dom': '18.3.1'},
    'hyperframes': {'hyperframes': '0.10.65'},
}
_HF_TEMPLATES = ('kinetic-opener', 'lower-third-card', 'stat-callout')


def _trusted_worker_dir() -> Path | None:
    # Only the source-controlled directory adjacent to the engine code. Never
    # search the CWD, environment overrides, user project directories or PATH.
    expected = REPO_ROOT / 'render-workers'
    directory = local_path(str(expected), directory=True)
    if directory != expected or local_path(str(expected / 'worker.mjs')) != expected / 'worker.mjs':
        return None
    return directory


def _bounded_local_text(directory: Path, relative: str, *, max_bytes: int = 256 * 1024) -> str | None:
    path = directory / relative
    try:
        if local_path(str(path)) != path or path.stat().st_size > max_bytes:
            return None
        return path.read_text(encoding='utf-8')
    except (OSError, UnicodeError, ValueError):
        return None


def _optional_worker_blockers(node_bin: str | None) -> dict[str, str | None]:
    reasons: dict[str, str | None] = {}
    if not node_bin or local_path(str(node_bin)) is None or Path(node_bin).name.lower() not in ('node', 'node.exe'):
        return {name: 'Local Node.js runtime not found' for name in _OPTIONAL_PINS}
    directory = _trusted_worker_dir()
    if directory is None:
        return {name: 'Trusted optional render-worker resources are not installed' for name in _OPTIONAL_PINS}
    for engine, pins in _OPTIONAL_PINS.items():
        if engine == 'hyperframes':
            content = [_bounded_local_text(directory, f'hyperframes/{name}/index.html') for name in _HF_TEMPLATES]
            if any(value is None for value in content):
                reasons[engine] = 'Local HyperFrames template assets are missing or unverified'
                continue
            if any(re.search(r"""<script[^>]+src\s*=\s*['"](?:https?:)?//""", value or '', re.I) for value in content):
                reasons[engine] = 'HyperFrames templates depend on external scripts; offline assets are not verified'
                continue
        version_ok = True
        for package, version in pins.items():
            raw = _bounded_local_text(directory, f'node_modules/{package}/package.json')
            try:
                meta = json.loads(raw or '{}')
                if not isinstance(meta, dict) or meta.get('version') != version:
                    version_ok = False
                    break
            except (TypeError, ValueError):
                version_ok = False
                break
        if not version_ok:
            reasons[engine] = 'Pinned local render-worker dependencies are missing or mismatched'
        elif engine not in _OFFLINE_REVIEWED_ENGINES:
            reasons[engine] = 'Optional renderer awaits independently verified offline resources'
        else:
            reasons[engine] = None
    return reasons


def _node_worker_env(*, scratch: Path | None = None) -> dict[str, str]:
    # The same allowlist as other offline engine workers; no provider credentials,
    # NODE_OPTIONS, NODE_PATH, arbitrary proxy/Chrome settings or private profile.
    env = worker_env(scratch=scratch)
    home = Path(env['HOME'])
    env.update(APPDATA=str(home / 'appdata'), LOCALAPPDATA=str(home / 'local-appdata'),
               NODE_COMPILE_CACHE=str(home / 'node-cache'), NPM_CONFIG_CACHE=str(home / 'npm-cache'),
               npm_config_offline='true', HYPERFRAMES_TELEMETRY='0', DO_NOT_TRACK='1',
               PUPPETEER_SKIP_DOWNLOAD='true', PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD='1')
    return env


def _probe_worker(node_bin: str) -> dict[str, Any] | None:
    if all(reason is not None for reason in _optional_worker_blockers(node_bin).values()):
        return None
    directory = _trusted_worker_dir()
    if directory is None:
        return None
    try:
        proc = subprocess.run(
            [node_bin, str(directory / 'worker.mjs'), '--probe'],
            cwd=str(directory),
            env=_node_worker_env(),
            capture_output=True,
            text=True,
            timeout=15,
            check=False,
        )
        if proc.returncode != 0 or not proc.stdout.strip():
            return None
        return json.loads(proc.stdout)
    except Exception:
        return None


def probe_render_engines(refresh: bool = False) -> dict[str, Any]:
    """Probe real local availability of FFmpeg, Remotion, and HyperFrames."""
    global _PROBE_CACHE
    with _PROBE_LOCK:
        if _PROBE_CACHE is not None and not refresh:
            return _PROBE_CACHE

        ff_bin = media_env.ffmpeg_bin()
        ff_available = bool(shutil.which(ff_bin) or Path(ff_bin).is_file())

        node_bin = shutil.which('node')
        blockers = _optional_worker_blockers(node_bin)
        worker_data = _probe_worker(node_bin) if node_bin and any(reason is None for reason in blockers.values()) else None

        node_info = (
            worker_data.get('node', {'available': True, 'version': None})
            if worker_data
            else {'available': bool(node_bin), 'version': None}
        )
        chrome_info = (
            worker_data.get('chrome', {'available': False, 'path': None})
            if worker_data
            else {'available': False, 'path': None}
        )

        worker_engines = (worker_data or {}).get('engines', {})
        missing_reason = (
            'Node.js not found on PATH'
            if not node_bin
            else ('render-workers/worker.mjs not found' if not WORKER_SCRIPT.is_file() else 'Render worker probe failed')
        )

        rem_raw = worker_engines.get('remotion') or {}
        hf_raw = worker_engines.get('hyperframes') or {}

        rem_avail = blockers['remotion'] is None and bool(rem_raw.get('available'))
        hf_avail = blockers['hyperframes'] is None and bool(hf_raw.get('available'))

        result: dict[str, Any] = {
            'default': DEFAULT_ENGINE,
            'node': {
                'available': bool(node_info.get('available')),
                'version': node_info.get('version'),
            },
            'chrome': {
                'available': bool(chrome_info.get('available')),
                'path': chrome_info.get('path'),
            },
            'engines': {
                'ffmpeg': {
                    'id': 'ffmpeg',
                    'label': 'FFmpeg (Default)',
                    'available': ff_available,
                    'installed': ff_available,
                    'default': True,
                    'version': None,
                    'reason': None if ff_available else 'FFmpeg binary not found',
                    'templates': [dict(t, available=ff_available) for t in FFMPEG_TEMPLATES],
                },
                'remotion': {
                    'id': 'remotion',
                    'label': 'Remotion (React)',
                    'available': rem_avail,
                    'installed': bool(rem_raw.get('installed')),
                    'default': False,
                    'version': rem_raw.get('version'),
                    'reason': blockers['remotion'] or (rem_raw.get('reason') if worker_data else missing_reason),
                    'templates': [
                        dict(t, available=rem_avail)
                        for t in (rem_raw.get('templates') or [])
                    ],
                },
                'hyperframes': {
                    'id': 'hyperframes',
                    'label': 'HyperFrames (HTML/GSAP)',
                    'available': hf_avail,
                    'installed': bool(hf_raw.get('installed')),
                    'default': False,
                    'version': hf_raw.get('version'),
                    'reason': blockers['hyperframes'] or (hf_raw.get('reason') if worker_data else missing_reason),
                    'templates': [
                        dict(t, available=hf_avail)
                        for t in (hf_raw.get('templates') or [])
                    ],
                },
            },
        }
        _PROBE_CACHE = result
        return result


def sanitize_render_engines_for_public(info: dict[str, Any]) -> dict[str, Any]:
    """Strip local filesystem paths before returning engine status to unauthenticated/public callers."""
    engines_out: dict[str, Any] = {}
    for key, eng in (info.get('engines') or {}).items():
        engines_out[key] = {
            'id': eng.get('id', key),
            'label': eng.get('label', key),
            'available': bool(eng.get('available')),
            'installed': bool(eng.get('installed')),
            'default': bool(eng.get('default')),
            'version': eng.get('version'),
            'reason': eng.get('reason'),
            'templates': eng.get('templates') or [],
        }
    return {
        'default': info.get('default', DEFAULT_ENGINE),
        'node': {
            'available': bool((info.get('node') or {}).get('available')),
            'version': (info.get('node') or {}).get('version'),
        },
        'chrome': {
            'available': bool((info.get('chrome') or {}).get('available')),
        },
        'engines': engines_out,
    }


def list_render_templates(engine: str | None = None, refresh: bool = False) -> list[dict[str, Any]]:
    info = probe_render_engines(refresh=refresh)
    engines_map = info.get('engines') or {}
    if engine:
        eng_id = validate_engine(engine)
        return list((engines_map.get(eng_id) or {}).get('templates') or [])
    out: list[dict[str, Any]] = []
    for eng_id in RENDER_ENGINES:
        out.extend((engines_map.get(eng_id) or {}).get('templates') or [])
    return out


def default_template_for_engine(engine: str, context: str = 'title') -> str:
    eng = validate_engine(engine)
    if eng == 'remotion':
        return 'FacelessScene' if context == 'faceless' else 'KineticTitle'
    if eng == 'hyperframes':
        return 'kinetic-opener'
    return 'native'


def render_with_engine(
    engine: str,
    template: str | None,
    props: dict[str, Any] | None,
    output_path: Path | str,
    *,
    width: int = 1080,
    height: int = 1920,
    fps: int = 30,
    duration_s: float = 3.0,
    quality: str = 'looks',
    on_progress: Callable[[int, str, str], None] | None = None,
    timeout_s: int = 300,
) -> dict[str, Any]:
    """Render a clip via Remotion or HyperFrames worker into output_path (MP4)."""
    eng = validate_engine(engine)
    if eng == 'ffmpeg':
        raise ValueError('render_with_engine is only for external engines (remotion, hyperframes); use FFmpeg directly for ffmpeg.')

    if (template or '').strip() and template.strip() not in {
        'remotion': {'KineticTitle', 'FacelessScene', 'KineticCaptionCard'},
        'hyperframes': set(_HF_TEMPLATES),
    }[eng]:
        raise ValueError('Unknown render template')
    node_bin = shutil.which('node')
    blocker = _optional_worker_blockers(node_bin)[eng]
    if blocker is not None:
        raise RuntimeError(blocker)
    directory = _trusted_worker_dir()
    if directory is None:
        raise RuntimeError('Trusted optional render-worker resources are not installed')
    info = probe_render_engines()
    eng_meta = (info.get('engines') or {}).get(eng) or {}
    if not eng_meta.get('available'):
        reason = eng_meta.get('reason') or f'{eng} render engine is unavailable'
        raise RuntimeError(f'Render engine {eng!r} is not available: {reason}')

    if not node_bin:
        raise RuntimeError('Local Node.js runtime not found')

    eff_template = (template or '').strip() or default_template_for_engine(eng)
    known_ids = {t['id'] for t in (eng_meta.get('templates') or []) if isinstance(t, dict) and t.get('id')}
    if known_ids and eff_template not in known_ids:
        raise ValueError(f'Unknown template {eff_template!r} for engine {eng!r}. Known: {", ".join(sorted(known_ids))}')

    out_path = Path(output_path).resolve()
    out_path.parent.mkdir(parents=True, exist_ok=True)

    payload = {
        'engine': eng,
        'template': eff_template,
        'props': dict(props or {}),
        'output': str(out_path),
        'width': max(320, int(width)),
        'height': max(320, int(height)),
        'fps': max(12, min(60, int(fps))),
        'duration_s': max(0.5, float(duration_s)),
        'quality': str(quality or 'looks'),
    }

    tmp_fd, tmp_job_path = tempfile.mkstemp(prefix='clipex-render-job-', suffix='.json')
    try:
        with os.fdopen(tmp_fd, 'w', encoding='utf-8') as fh:
            json.dump(payload, fh)

        proc = subprocess.Popen(
            [node_bin, str(directory / 'worker.mjs'), '--job', tmp_job_path],
            cwd=str(directory),
            env=_node_worker_env(),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding='utf-8',
            errors='replace',
        )

        last_error: str | None = None
        done_payload: dict[str, Any] | None = None
        assert proc.stdout is not None

        for raw_line in proc.stdout:
            line = raw_line.strip()
            if not line:
                continue
            try:
                evt = json.loads(line)
            except json.JSONDecodeError:
                continue
            evt_type = evt.get('type')
            if evt_type == 'progress' and on_progress:
                pct = int(evt.get('percent') or 0)
                stage = str(evt.get('stage') or 'rendering')
                msg = str(evt.get('message') or '')
                try:
                    on_progress(pct, stage, msg)
                except Exception:
                    pass
            elif evt_type == 'done':
                done_payload = evt
            elif evt_type == 'error':
                last_error = str(evt.get('error') or 'Render worker failed')

        stderr_text = proc.stderr.read() if proc.stderr else ''
        rc = proc.wait(timeout=timeout_s)
        if rc != 0:
            detail = last_error or stderr_text.strip()[-600:] or f'Worker exited with code {rc}'
            raise RuntimeError(f'{eng} render failed: {detail}')

        if not out_path.is_file() or out_path.stat().st_size == 0:
            raise RuntimeError(f'{eng} render completed without producing a valid MP4 at {out_path}')

        return {
            'engine': eng,
            'template': eff_template,
            'output': str(out_path),
            'width': int((done_payload or {}).get('width') or payload['width']),
            'height': int((done_payload or {}).get('height') or payload['height']),
            'fps': int((done_payload or {}).get('fps') or payload['fps']),
            'duration_s': float((done_payload or {}).get('duration_s') or payload['duration_s']),
            'file_size': out_path.stat().st_size,
        }
    finally:
        try:
            os.unlink(tmp_job_path)
        except OSError:
            pass
