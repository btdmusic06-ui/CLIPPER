"""Tests for yt-dlp YouTube JS solver, Twitch Clips listing, and /api/video-search."""
from __future__ import annotations

from unittest.mock import patch

from fastapi.testclient import TestClient

from clipper import api, ingestion


def test_yt_dlp_base_cmd_uses_deno_or_node_ejs():
    with patch('clipper.ingestion.shutil.which', side_effect=lambda name: 'C:/node.exe' if name == 'node' else None):
        cmd = ingestion._yt_dlp_base_cmd()
    assert '--js-runtimes' in cmd
    assert 'node' in cmd
    assert '--remote-components' in cmd
    assert 'ejs:github' in cmd

    with patch('clipper.ingestion.shutil.which', side_effect=lambda name: 'C:/deno.exe' if name == 'deno' else None):
        cmd_deno = ingestion._yt_dlp_base_cmd()
    assert '--js-runtimes' in cmd_deno
    assert 'deno' in cmd_deno
    assert 'ejs:github' not in cmd_deno


def test_video_search_requires_auth_and_accepts_twitch_clips(tmp_path, monkeypatch):
    monkeypatch.setattr(api, 'ROOT', tmp_path)
    c = TestClient(api.app)

    assert c.get('/api/video-search?q=shroud&source=twitch_clips').status_code == 401

    assert c.post('/auth/register', json={'email': 'yt@example.test', 'password': 'StrongPassword123!'}).status_code in (200, 201)
    assert c.post('/auth/login', json={'email': 'yt@example.test', 'password': 'StrongPassword123!'}).status_code == 200

    fake_results = [
        {
            'url': 'https://www.twitch.tv/shroud/clip/TestClip',
            'title': 'Test Clip',
            'channel': 'shroud',
            'duration': 22.0,
            'thumbnail': '',
            'too_long': False,
        }
    ]
    with patch('clipper.ingestion.search_videos', return_value=fake_results) as mock_search:
        for src in ('youtube', 'twitch', 'twitch_clips'):
            res = c.get(f'/api/video-search?q=shroud&source={src}')
            assert res.status_code == 200, res.text
            assert res.json()['results'] == fake_results
            mock_search.assert_called_with('shroud', src)


def test_live_ytdlp_youtube_search_twitch_clips_and_inspect():
    yt = ingestion.search_videos('me at the zoo', 'youtube', limit=2)
    assert len(yt) >= 1
    assert yt[0]['url'].startswith('https://')

    tw = ingestion.search_videos('shroud', 'twitch_clips', limit=2)
    assert len(tw) >= 1
    assert 'twitch.tv' in tw[0]['url']

    meta = ingestion.inspect_remote_media('https://www.youtube.com/watch?v=jNQXAC9IVRw')
    assert meta['duration'] and meta['duration'] > 10
    assert 'Me at the zoo' in meta['title']
