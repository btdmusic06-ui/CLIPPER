"""Tests for pluggable Remotion + HyperFrames render engines and API routes."""
from __future__ import annotations

import shutil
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
    if not all(engines[name]['available'] for name in engines):
        pytest.skip(f'render engines not installed on this machine: {info}')


def _engines_available() -> bool:
    info = render_engines.probe_render_engines(refresh=True)
    return all(info['engines'][name]['available'] for name in ('ffmpeg', 'remotion', 'hyperframes'))
    assert len(engines['remotion']['templates']) >= 3
    assert len(engines['hyperframes']['templates']) >= 3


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
    assert {'native', 'KineticTitle', 'FacelessScene', 'KineticCaptionCard', 'kinetic-opener', 'lower-third-card', 'stat-callout'}.issubset(ids)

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
    if not (body['engines']['remotion']['available'] and body['engines']['hyperframes']['available']):
        pytest.skip('remotion/hyperframes not installed on this machine')
    assert 'path' not in body['chrome']

    r_tpl = client.get('/api/render/templates?engine=remotion')
    assert r_tpl.status_code == 200
    assert any(t['id'] == 'KineticTitle' for t in r_tpl.json()['templates'])

    r_bad = client.get('/api/render/templates?engine=invalid')
    assert r_bad.status_code == 422

    r_caps = client.get('/api/capabilities')
    assert r_caps.status_code == 200
    assert 'render_engines' in r_caps.json()

    r_fl = client.get('/api/faceless/options')
    assert r_fl.status_code == 200
    assert 'render_engines' in r_fl.json()
    assert 'render_templates' in r_fl.json()


def test_real_remotion_and_hyperframes_smoke_renders(tmp_path: Path):
    if not _engines_available():
        pytest.skip('remotion/hyperframes/ffmpeg not installed on this machine')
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
