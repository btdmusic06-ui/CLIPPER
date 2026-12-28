"""Phase 4: quote preview, YouTube schedule API, and general-audience default."""
from __future__ import annotations

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from clipper import api
from clipper.generator import compositor, service, youtube_scheduler


def test_free_quote_is_zero_and_cloud_quote_uses_revana_without_a_live_call(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.delenv('REVANA_API_KEY', raising=False)
    free = service.quote_tier('free')
    assert free['cost_usd'] == 0
    assert free['available'] is True
    blocked = service.quote_tier('budget_cloud')
    assert blocked['available'] is False
    assert blocked['cost_usd'] is None

    monkeypatch.setenv('REVANA_API_KEY', 'revana-test-key')

    def fake_quote(self, prompt):
        assert 'revana-test-key' not in prompt
        return {'quoted_usd': 0.04}

    def fake_video(self, prompt, duration_s):
        assert duration_s == 5.04
        return {'quoted_usd': 0.20}

    monkeypatch.setattr('clipper.generator.providers.cloud_revana.RevanaProvider.quote_image', fake_quote)
    monkeypatch.setattr('clipper.generator.providers.cloud_revana.RevanaProvider.quote_video', fake_video)
    quoted = service.quote_tier('cinematic_cloud', 'a park')
    assert quoted['available'] is True
    assert quoted['cost_usd'] == pytest.approx(0.24)
    assert quoted['shots'] == 4


def test_youtube_route_defaults_made_for_kids_false(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    root = tmp_path / 'data'
    root.mkdir()
    monkeypatch.setattr(api, 'ROOT', root)
    monkeypatch.setenv('CLIPPER_ENFORCE_ENTITLEMENTS', '0')
    monkeypatch.delenv('YOUTUBE_ACCESS_TOKEN', raising=False)
    monkeypatch.delenv('CLIPPER_YOUTUBE_ACCESS_TOKEN', raising=False)
    video = tmp_path / 'short.mp4'
    compositor.write_color_clip(video, '0x335577', frames=30)
    manifest = root / 'manifest.json'
    manifest.write_text(json.dumps({
        'concepts': [{
            'id': '01', 'title': 'Tiny', 'takeaway': 'Be kind.', 'status': 'done', 'mp4_path': str(video),
        }],
    }), encoding='utf-8')
    client = TestClient(api.app)
    assert client.post('/auth/register', json={'email': 'yt@example.com', 'password': 'SuperSecurePass123!'}).status_code == 201
    assert client.post('/auth/login', json={'email': 'yt@example.com', 'password': 'SuperSecurePass123!'}).status_code == 200
    response = client.post('/api/generator/youtube', json={
        'manifest_path': 'manifest.json',
        'concept_id': '01',
        'publish_at': '2026-12-29T07:00:00+01:00',
        'title': 'Tiny',
    })
    assert response.status_code == 200, response.text
    body = response.json()
    assert body['made_for_kids'] is False
    assert body['needs_auth'] is True
    saved = json.loads(manifest.read_text(encoding='utf-8'))
    assert saved['concepts'][0]['made_for_kids'] is False
    assert youtube_scheduler.made_for_kids_value(None) is False
    source = Path('web/app/create/CreatorStudio.tsx').read_text(encoding='utf-8')
    assert 'useState(false)' in source
    assert "useState<Tier>('free')" in source
    assert 'Made for Kids' in source


def test_create_page_and_faceless_selector_keep_the_free_default():
    page = Path('web/app/create/page.tsx').read_text(encoding='utf-8')
    studio = Path('web/app/create/CreatorStudio.tsx').read_text(encoding='utf-8')
    faceless = Path('desktop/src/renderer/src/views/FacelessView.tsx').read_text(encoding='utf-8')
    assert 'AI Creator' in page
    assert 'Single Short' in studio and '30-Video Batch' in studio
    assert 'Regenerate' in studio and 'Schedule queue' in studio
    assert "$0 Free / Local" in studio
    assert "useState<'free' | 'budget_cloud' | 'cinematic_cloud'>('free')" in faceless
    assert 'Stickman Shorts tier' in faceless
