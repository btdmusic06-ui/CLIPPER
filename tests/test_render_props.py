"""/api/render/engine-clip: users may set text, colours and numbers, never media URLs.

backgroundImage/backgroundVideo used to pass straight from the request to Remotion, which fetched
them: any account could make the server request internal addresses (cloud metadata, LAN devices)
and download the result baked into an MP4.
"""
from __future__ import annotations

import threading

import pytest
from fastapi import HTTPException

from clipper import api, render_engines


@pytest.mark.parametrize('props', [
    {'backgroundImage': 'http://169.254.169.254/latest/meta-data/'},
    {'backgroundVideo': 'file:///etc/passwd'},
    {'headline': 'ok', 'backgroundVideo': 'http://10.0.0.5/cam.mp4'},
    {'durationInFrames': 99999},
    {'surprise': 1},
])
def test_media_and_unknown_props_are_refused(props):
    with pytest.raises(ValueError, match='cannot be set'):
        render_engines.public_render_props('remotion', 'FacelessScene', props)


@pytest.mark.parametrize('props, message', [
    ({'accent': 'url(http://x)'}, 'hex colour'),
    ({'accent': 'red'}, 'hex colour'),
    ({'title': 'x' * 301}, 'at most'),
    ({'title': 5}, 'text'),
    ({'sceneIndex': -1}, 'whole number'),
    ({'sceneIndex': True}, 'whole number'),
])
def test_values_are_checked(props, message):
    template = 'FacelessScene' if 'sceneIndex' in props else 'KineticTitle'
    with pytest.raises(ValueError, match=message):
        render_engines.public_render_props('remotion', template, props)


def test_allowed_props_pass_and_are_cleaned():
    out = render_engines.public_render_props('remotion', 'FacelessScene', {
        'headline': 'Hi\x00there', 'body': 'Text', 'accent': '#FF6B2B', 'sceneIndex': 2, 'totalScenes': 3})
    assert out == {'headline': 'Hi there', 'body': 'Text', 'accent': '#FF6B2B', 'sceneIndex': 2, 'totalScenes': 3}
    words = render_engines.public_render_props('remotion', 'KineticCaptionCard', {
        'words': [{'text': 'pop', 'start': 0, 'end': 0.5}]})['words']
    assert words == [{'text': 'pop', 'start': 0.0, 'end': 0.5}]
    with pytest.raises(ValueError, match='each word'):
        render_engines.public_render_props('remotion', 'KineticCaptionCard', {'words': [{'text': 'x', 'src': 'http://a'}]})
    assert render_engines.public_render_props('hyperframes', 'stat-callout', {'metric': '10x'}) == {'metric': '10x'}
    assert render_engines.public_render_props('remotion', '', {'title': 'Default template'})  # KineticTitle


def test_every_worker_template_has_an_allow_list():
    """A new template must get an allow-list entry, or users cannot render it (closed by default)."""
    worker = (render_engines.WORKER_DIR / 'worker.mjs').read_text(encoding='utf-8')
    import re
    ids = set(re.findall(r"id:\s*'([A-Za-z-]+)'", worker))
    assert ids and ids <= set(render_engines._PUBLIC_PROPS)


def _request(**props):
    return api.EngineClipRequest(engine='remotion', template='FacelessScene', props=props)


def test_route_refuses_url_props_before_rendering(monkeypatch):
    called = []
    monkeypatch.setattr(render_engines, 'render_with_engine', lambda *a, **k: called.append(a))
    with pytest.raises(HTTPException) as exc:
        api.api_render_engine_clip(_request(backgroundImage='http://169.254.169.254/'), {'id': 'acct-a'})
    assert exc.value.status_code == 422 and not called


def test_one_render_at_a_time_per_account(monkeypatch, tmp_path):
    monkeypatch.setattr(api, 'ROOT', tmp_path)
    started, release = threading.Event(), threading.Event()

    def slow_render(*args, **kwargs):
        started.set()
        release.wait(5)
        raise RuntimeError('stop here')  # the route answers 503; enough for this test
    monkeypatch.setattr(render_engines, 'render_with_engine', slow_render)

    first = threading.Thread(target=lambda: pytest.raises(HTTPException, api.api_render_engine_clip, _request(headline='a'), {'id': 'acct-b'}))
    first.start()
    assert started.wait(5)
    with pytest.raises(HTTPException) as busy:
        api.api_render_engine_clip(_request(headline='b'), {'id': 'acct-b'})
    assert busy.value.status_code == 429
    release.set()
    first.join(5)
    # finished: the account may render again (503 here only because the fake render stops)
    release.set()
    with pytest.raises(HTTPException) as again:
        api.api_render_engine_clip(_request(headline='c'), {'id': 'acct-b'})
    assert again.value.status_code == 503
