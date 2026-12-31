"""Phase 4: YouTube publishAt scheduling, madeForKids, and the 6/day quota."""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx

from clipper.generator.batch_runner import load_manifest, save_manifest
from clipper.generator.compositor import write_color_clip
from clipper.generator.youtube_scheduler import DAILY_LIMIT, schedule_short


def _client(seen: list[dict]) -> httpx.Client:
    def handler(request: httpx.Request):
        raw = request.content or b''
        body = raw.decode() if request.headers.get('content-type', '').startswith('application/json') else ''
        seen.append({'method': request.method, 'url': str(request.url), 'body': body, 'headers': dict(request.headers)})
        if 'uploadType=resumable' in str(request.url):
            return httpx.Response(200, headers={'Location': 'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=slot'})
        if 'upload_id=slot' in str(request.url):
            return httpx.Response(200, json={'id': f'vid{len(seen)}'})
        return httpx.Response(404, json={'error': 'unexpected'})

    return httpx.Client(transport=httpx.MockTransport(handler))


def test_schedule_writes_youtube_url_and_stops_at_six(tmp_path: Path):
    manifest = tmp_path / 'manifest.json'
    concepts = []
    for i in range(1, 8):
        video = write_color_clip(tmp_path / f'{i}.mp4', '0x88AA66', frames=2)
        concepts.append({
            'id': f'{i:02d}',
            'title': f'Short {i}',
            'lane': 'comedy',
            'status': 'done',
            'mp4_path': str(video),
            'youtube_uploaded': False,
            'youtube_video_id': None,
            'youtube_url': None,
        })
    save_manifest(manifest, {'channel': 'Otaku Oasis', 'style_preset': 'ricks_clips_stickman', 'concepts': concepts})
    publish_at = (datetime.now(timezone.utc) + timedelta(days=2)).isoformat()
    seen: list[dict] = []
    client = _client(seen)
    urls = []
    for concept in concepts[:3]:
        result = schedule_short(
            mp4_path=Path(concept['mp4_path']),
            title=concept['title'],
            description='A stickman short',
            tags=['#stickman'],
            publish_at=publish_at,
            made_for_kids=True,
            manifest_path=manifest,
            concept_id=concept['id'],
            access_token='yt-test-token',
            http_client=client,
        )
        assert result['ok'] is True, result
        urls.append(result['youtube_url'])
    saved = load_manifest(manifest)
    linked = [c for c in saved['concepts'] if c.get('youtube_url')]
    assert len(linked) == 3
    assert all(item['youtube_url'].startswith('https://www.youtube.com/shorts/') for item in linked)
    assert urls == [item['youtube_url'] for item in linked]
    init = next(item for item in seen if item['method'] == 'POST')
    payload = json.loads(init['body'])
    assert payload['status']['selfDeclaredMadeForKids'] is True
    assert payload['status']['publishAt']
    for concept in concepts[3:]:
        result = schedule_short(
            mp4_path=Path(concept['mp4_path']),
            title=concept['title'],
            publish_at=publish_at,
            made_for_kids=False,
            manifest_path=manifest,
            concept_id=concept['id'],
            access_token='yt-test-token',
            http_client=client,
        )
        if concept['id'] == '07':
            assert result['ok'] is False
            assert 'quota' in result['error'].lower()
        else:
            assert result['ok'] is True
    final = load_manifest(manifest)
    uploaded = [c for c in final['concepts'] if c.get('youtube_uploaded')]
    assert len(uploaded) == DAILY_LIMIT
    assert final['concepts'][-1]['youtube_url'] is None


def test_made_for_kids_defaults_to_general_audience(tmp_path: Path):
    from clipper.generator.youtube_scheduler import schedule_short
    video = write_color_clip(tmp_path / 'one.mp4', '0x334455', frames=2)
    publish_at = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()
    seen: list[dict] = []
    result = schedule_short(
        mp4_path=video,
        title='General',
        publish_at=publish_at,
        access_token='yt-test-token',
        # Without a manifest the counter lives in the working directory and would outlast this run.
        quota_file=tmp_path / 'youtube_quota.json',
        http_client=_client(seen),
    )
    assert result['made_for_kids'] is False
    init = next(item for item in seen if item['method'] == 'POST')
    payload = json.loads(init['body'])
    assert payload['status']['selfDeclaredMadeForKids'] is False


def test_missing_youtube_token_does_not_invent_a_url(tmp_path: Path, monkeypatch):
    monkeypatch.delenv('YOUTUBE_ACCESS_TOKEN', raising=False)
    video = write_color_clip(tmp_path / 'one.mp4', '0x334455', frames=2)
    publish_at = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()
    try:
        schedule_short(
            mp4_path=video, title='Nope', publish_at=publish_at, made_for_kids=True, access_token='',
        )
    except Exception as exc:
        assert 'No upload was sent' in str(exc)
    else:
        raise AssertionError('expected a credential error')
