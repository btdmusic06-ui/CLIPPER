"""Clip templates: the built-in caption and layout looks, and applying one to a clip (CLIPEX 1.0.20)."""

import pytest

from clipper import brandkit, gallery
from clipper.editor import Edit


def test_built_in_templates_cover_every_caption_style_and_shape():
    templates = gallery.SYSTEM_TEMPLATES
    assert len(templates) == 16
    assert len({t['id'] for t in templates}) == 16
    styles = {t['preset']['caption_style'] for t in templates}
    assert styles == set(brandkit.BrandKit.model_fields['caption_style'].annotation.__args__)
    assert {t['aspect_ratio'] for t in templates} == set(gallery.CLIP_RATIOS)
    for template in templates:
        brandkit.BrandKit(**template['preset'])  # "Use for new clips" accepts every one


@pytest.mark.parametrize('template', gallery.SYSTEM_TEMPLATES, ids=lambda t: t['id'])
def test_every_template_makes_a_valid_clip_edit(template):
    kit = brandkit.default_kit() | {'watermark': '@me', 'custom_logo': True, 'logo_x': 0.1}
    request = gallery.clip_edit_for_template(template, kit, {'start': 3.0, 'end': 9.5, 'words': []})
    edit = Edit(**request)
    assert (edit.start, edit.end, edit.ratio) == (3.0, 9.5, template['aspect_ratio'])
    assert edit.brand.style == template['preset']['caption_style']
    assert edit.brand.accent == template['preset']['accent']
    assert edit.brand.position == template['preset']['position']
    assert (edit.brand.watermark, edit.brand.custom_logo, edit.brand.logo_x) == ('@me', True, 0.1)
    assert edit.reframe is not None and edit.reframe.mode == 'auto'


def test_new_templates_reach_existing_workspaces(tmp_path):
    db = tmp_path / 'clipper.db'
    gallery.ensure_system_templates(db)
    items = gallery.list_gallery(db, 'a' * 32)
    assert len([i for i in items if i['is_system_template']]) == 16
    assert gallery.get_item(db, 'a' * 32, 'sys-gaming-top')['preset']['position'] == 'top'
    assert gallery.get_item(db, 'a' * 32, 'nope') is None


def test_apply_to_clip_endpoint(monkeypatch, tmp_path):
    from fastapi.testclient import TestClient

    monkeypatch.setenv('CLIPPER_DATA', str(tmp_path))
    from clipper import api

    monkeypatch.setattr(api, 'ROOT', tmp_path)
    client = TestClient(api.app)
    password = 'Synthetic-password-123'
    assert client.post('/auth/register', json={'email': 'templates@example.test', 'password': password}).status_code == 201
    assert client.post('/auth/login', json={'email': 'templates@example.test', 'password': password}).status_code == 200
    monkeypatch.setattr(api, 'clip_list', lambda id, owner, require_write=False: [{'start': 1.0, 'end': 7.0, 'words': []}])
    seen = {}

    def fake_edit(id, index, edit, account):
        seen.update(id=id, index=index, edit=edit)
        return {'revision': 'r1', 'download': f'/projects/{id}/edits/r1/download'}

    monkeypatch.setattr(api, 'edit_clip', fake_edit)
    project = 'b' * 32
    done = client.post('/api/gallery/sys-neon-night/apply-to-clip', json={'project_id': project, 'clip_index': 1})
    assert done.status_code == 200, done.text
    assert done.json() == {
        'revision': 'r1', 'download': f'/projects/{project}/edits/r1/download',
        'applied_item_id': 'sys-neon-night', 'applied_title': 'Neon Night', 'ratio': '9:16',
    }
    assert seen['index'] == 1 and seen['edit'].brand.style == 'neon-glow' and seen['edit'].start == 1.0
    assert client.post('/api/gallery/sys-neon-night/apply-to-clip', json={'project_id': project, 'clip_index': 2}).status_code == 404
    assert client.post('/api/gallery/nope/apply-to-clip', json={'project_id': project, 'clip_index': 1}).status_code == 404
    assert client.post('/api/gallery/sys-neon-night/apply-to-clip', json={'project_id': 'x', 'clip_index': 1}).status_code == 422
