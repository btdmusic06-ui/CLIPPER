"""Tests for pluggable Remotion + HyperFrames render engines and API routes."""
from __future__ import annotations

import shutil
import json
from pathlib import Path
from unittest import mock

import pytest
from fastapi.testclient import TestClient

from clipper import api, media_env, openmotion, render_engines


def test_validate_engine():
    assert render_engines.validate_engine(None) == 'ffmpeg'
    assert render_engines.validate_engine('') == 'ffmpeg'
    assert render_engines.validate_engine('FFMPEG') == 'ffmpeg'
    assert render_engines.validate_engine('remotion') == 'remotion'
    assert render_engines.validate_engine('hyperframes') == 'hyperframes'
    with pytest.raises(ValueError):
        render_engines.validate_engine('unknown-engine')


def test_probe_render_engines_real():
    info = render_engines.probe_render_engines(refresh=True)
    assert info['default'] == 'ffmpeg'
    engines = info['engines']
    assert set(engines.keys()) == {'ffmpeg', 'remotion', 'hyperframes'}
    assert engines['ffmpeg']['available'] is True
    assert engines['remotion']['available'] is False
    assert engines['hyperframes']['available'] is False
    assert engines['remotion']['reason'] and engines['hyperframes']['reason']
    assert engines['remotion']['templates'] == engines['hyperframes']['templates'] == []


def test_probe_reports_false_when_node_missing():
    orig_which = shutil.which

    def fake_which(cmd: str, *args, **kwargs):
        if cmd == 'node':
            return None
        return orig_which(cmd, *args, **kwargs)

    with mock.patch('clipper.render_engines.shutil.which', side_effect=fake_which):
        info = render_engines.probe_render_engines(refresh=True)
        assert info['node']['available'] is False
        assert info['engines']['remotion']['available'] is False
        assert info['engines']['hyperframes']['available'] is False
        assert 'Node.js' in (info['engines']['remotion']['reason'] or '')

    # Restore cache with real environment
    render_engines.probe_render_engines(refresh=True)


def test_list_render_templates():
    all_tpls = render_engines.list_render_templates()
    ids = {t['id'] for t in all_tpls}
    assert ids == {'native'}

    rem_tpls = render_engines.list_render_templates('remotion')
    assert all(t['engine'] == 'remotion' for t in rem_tpls)

    hf_tpls = render_engines.list_render_templates('hyperframes')
    assert all(t['engine'] == 'hyperframes' for t in hf_tpls)


def test_render_with_engine_validation(tmp_path: Path):
    with pytest.raises(ValueError):
        render_engines.render_with_engine('ffmpeg', 'native', {}, tmp_path / 'a.mp4')
    with pytest.raises(ValueError):
        render_engines.render_with_engine('remotion', 'DoesNotExist', {}, tmp_path / 'b.mp4')


def test_openmotion_compile_plan_accepts_engine():
    clip = {'start': 0.0, 'end': 5.0, 'title': 'Test Clip', 'words': []}
    plan = openmotion.compile_motion_plan(
        style_id='social_highlights',
        clip=clip,
        source_duration=5.0,
        engine='hyperframes',
        template='kinetic-opener',
    )
    assert plan['render_engine'] == 'hyperframes'
    assert plan['render_template'] == 'kinetic-opener'


def test_api_render_endpoints():
    client = TestClient(api.app)

    r_eng = client.get('/api/render/engines')
    assert r_eng.status_code == 200
    body = r_eng.json()
    assert body['default'] == 'ffmpeg'
    assert body['engines']['remotion']['available'] is False
    assert body['engines']['hyperframes']['available'] is False
    assert 'path' not in body['chrome']

    r_tpl = client.get('/api/render/templates?engine=remotion')
    assert r_tpl.status_code == 200
    assert r_tpl.json()['templates'] == []

    r_bad = client.get('/api/render/templates?engine=invalid')
    assert r_bad.status_code == 422

    r_caps = client.get('/api/capabilities')
    assert r_caps.status_code == 200
    assert 'render_engines' in r_caps.json()

    r_fl = client.get('/api/faceless/options')
    assert r_fl.status_code == 200
    assert 'render_engines' in r_fl.json()
    assert 'render_templates' in r_fl.json()


def _fake_runtime(monkeypatch, tmp_path):
    root = tmp_path / 'approved-source'
    worker = root / 'render-workers'
    worker.mkdir(parents=True)
    (worker / 'worker.mjs').write_text('// synthetic', encoding='utf-8')
    node = tmp_path / 'node.exe'
    node.write_bytes(b'not executable')
    monkeypatch.setattr(render_engines, 'REPO_ROOT', root)
    monkeypatch.setenv('CLIPPER_RENDER_WORKERS_DIR', str(tmp_path / 'untrusted'))
    monkeypatch.setattr(render_engines, '_PROBE_CACHE', None)
    return worker, str(node)


def _pin_packages(worker):
    for pins in render_engines._OPTIONAL_PINS.values():
        for package, version in pins.items():
            meta = worker / 'node_modules' / package / 'package.json'
            meta.parent.mkdir(parents=True, exist_ok=True)
            meta.write_text(json.dumps({'name': package, 'version': version}), encoding='utf-8')


def _templates(worker, html):
    for name in render_engines._HF_TEMPLATES:
        template = worker / 'hyperframes' / name / 'index.html'
        template.parent.mkdir(parents=True, exist_ok=True)
        template.write_text(html, encoding='utf-8')


def test_missing_mismatched_cdn_and_unreviewed_assets_fail_closed(monkeypatch, tmp_path):
    worker, node = _fake_runtime(monkeypatch, tmp_path)
    assert 'dependencies' in render_engines._optional_worker_blockers(node)['remotion']
    assert 'assets' in render_engines._optional_worker_blockers(node)['hyperframes']
    _pin_packages(worker)
    (worker / 'node_modules' / 'remotion' / 'package.json').write_text(
        '{"version":"4.0.242"}', encoding='utf-8')
    _templates(worker, '<script src="https://invalid.example/fixture.js"></script>')
    blockers = render_engines._optional_worker_blockers(node)
    assert 'mismatched' in blockers['remotion']
    assert 'external scripts' in blockers['hyperframes']
    _pin_packages(worker)
    _templates(worker, '<script src="./fixture.js"></script>')
    blockers = render_engines._optional_worker_blockers(node)
    assert all('independently verified' in reason for reason in blockers.values())


def test_node_workers_never_launch_even_with_stale_available_cache(monkeypatch, tmp_path):
    worker, node = _fake_runtime(monkeypatch, tmp_path)
    _pin_packages(worker)
    _templates(worker, '<p>local</p>')
    original_which = shutil.which
    monkeypatch.setattr(render_engines.shutil, 'which',
                        lambda binary: node if binary == 'node' else original_which(binary))
    monkeypatch.setattr(render_engines.subprocess, 'run', lambda *a, **k: pytest.fail('must not start Node'))
    monkeypatch.setattr(render_engines.subprocess, 'Popen', lambda *a, **k: pytest.fail('must not start Node'))
    info = render_engines.probe_render_engines(refresh=True)
    assert not info['engines']['remotion']['available']
    assert not info['engines']['hyperframes']['available']
    assert render_engines._probe_worker(node) is None
    monkeypatch.setattr(render_engines, '_PROBE_CACHE', {'engines': {'remotion': {'available': True}}})
    for engine, template in [('remotion', 'KineticTitle'), ('hyperframes', 'kinetic-opener')]:
        with pytest.raises(RuntimeError, match='independently verified'):
            render_engines.render_with_engine(engine, template, {}, tmp_path / 'out.mp4')
    assert not (tmp_path / 'out.mp4').exists()


def test_worker_environment_never_inherits_secrets_or_node_injections(monkeypatch, tmp_path):
    blocked = ('CLIPEX_NATIVE_AI_TOKEN', 'OPENAI_API_KEY', 'GEMINI_API_KEY', 'ANTHROPIC_API_KEY',
               'XAI_API_KEY', 'GROQ_API_KEY', 'HF_TOKEN', 'NODE_OPTIONS', 'NODE_PATH',
               'HTTP_PROXY', 'HTTPS_PROXY', 'CHROME_PATH', 'CLIPPER_RENDER_WORKERS_DIR')
    for key in blocked:
        monkeypatch.setenv(key, 'synthetic secret')
    env = render_engines._node_worker_env(scratch=tmp_path)
    assert not set(blocked) & env.keys()
    assert env['USERPROFILE'] == env['HOME'] == str(tmp_path.resolve())
    assert env['LOCALAPPDATA'].startswith(str(tmp_path.resolve()))
    assert env['npm_config_offline'] == 'true'
    assert env['PUPPETEER_SKIP_DOWNLOAD'] == 'true'
    assert env['HYPERFRAMES_TELEMETRY'] == '0'


def test_untrusted_override_is_not_considered(monkeypatch, tmp_path):
    source = tmp_path / 'source'
    source.mkdir()
    external = tmp_path / 'external'
    external.mkdir()
    (external / 'worker.mjs').write_text('// synthetic', encoding='utf-8')
    monkeypatch.setattr(render_engines, 'REPO_ROOT', source)
    monkeypatch.setenv('CLIPPER_RENDER_WORKERS_DIR', str(external))
    monkeypatch.chdir(external)
    assert render_engines._trusted_worker_dir() is None

def test_mocked_future_probe_uses_exact_worker_and_scrubbed_env(monkeypatch, tmp_path):
    worker, node = _fake_runtime(monkeypatch, tmp_path)
    _pin_packages(worker)
    _templates(worker, '<p>local</p>')
    # Unit-test the subprocess boundary without enabling either real engine.
    monkeypatch.setattr(render_engines, '_OFFLINE_REVIEWED_ENGINES', frozenset({'remotion'}))
    monkeypatch.setenv('OPENAI_API_KEY', 'synthetic secret')
    monkeypatch.setenv('CLIPEX_NATIVE_AI_TOKEN', 'synthetic secret')
    monkeypatch.setenv('NODE_OPTIONS', 'synthetic injection')
    monkeypatch.setenv('CLIPPER_HOME', str(tmp_path))
    def run(cmd, **kwargs):
        assert cmd == [node, str(worker / 'worker.mjs'), '--probe']
        assert kwargs['cwd'] == str(worker)
        assert not {'OPENAI_API_KEY','CLIPEX_NATIVE_AI_TOKEN','NODE_OPTIONS'} & kwargs['env'].keys()
        assert kwargs['env']['npm_config_offline'] == 'true'
        return mock.Mock(returncode=0, stdout='{"engines":{}}')
    monkeypatch.setattr(render_engines.subprocess, 'run', run)
    assert render_engines._probe_worker(node) == {'engines': {}}


@pytest.mark.skipif(
    render_engines._OFFLINE_REVIEWED_ENGINES != frozenset({'remotion', 'hyperframes'}),
    reason='Optional engines remain disabled until their pinned offline resources are independently verified.',
)
def test_real_remotion_and_hyperframes_smoke_renders(tmp_path: Path):
    rem_events: list[tuple[int, str, str]] = []
    rem_out = tmp_path / 'remotion_test.mp4'
    rem_res = render_engines.render_with_engine(
        'remotion',
        'KineticTitle',
        {'title': 'PYTEST REMOTION', 'subtitle': 'Verified', 'accent': '#38BDF8'},
        rem_out,
        width=1080,
        height=1920,
        fps=30,
        duration_s=2.0,
        quality='draft',
        on_progress=lambda p, s, m: rem_events.append((p, s, m)),
    )
    assert rem_out.is_file() and rem_res['file_size'] > 0
    assert len(rem_events) > 0
    rem_probe = media_env.probe_media(rem_out)
    assert rem_probe.get('valid') is True
    assert rem_probe.get('width') == 1080
    assert rem_probe.get('height') == 1920
    assert float(rem_probe.get('duration') or 0) >= 1.9

    hf_events: list[tuple[int, str, str]] = []
    hf_out = tmp_path / 'hyperframes_test.mp4'
    hf_res = render_engines.render_with_engine(
        'hyperframes',
        'kinetic-opener',
        {'title': 'PYTEST HYPERFRAMES', 'subtitle': 'Verified', 'accent': '#A855F7'},
        hf_out,
        width=1080,
        height=1920,
        fps=30,
        duration_s=2.0,
        quality='draft',
        on_progress=lambda p, s, m: hf_events.append((p, s, m)),
    )
    assert hf_out.is_file() and hf_res['file_size'] > 0
    assert len(hf_events) > 0
    hf_probe = media_env.probe_media(hf_out)
    assert hf_probe.get('valid') is True
    assert hf_probe.get('width') == 1080
    assert hf_probe.get('height') == 1920
    assert float(hf_probe.get('duration') or 0) >= 1.9
