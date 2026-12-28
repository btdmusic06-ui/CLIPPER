"""YouTube Data API v3 scheduled uploads with a 6/day free-quota guard."""
from __future__ import annotations

import argparse
import json
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import httpx

from clipper.generator.batch_runner import load_manifest, update_concept

DAILY_LIMIT = 6
UPLOAD_UNITS = 1600
PACIFIC = ZoneInfo('America/Los_Angeles')


class YouTubeScheduleError(RuntimeError):
    pass


def quota_path_for(manifest_path: Path | None, root: Path | None = None) -> Path:
    if manifest_path:
        return Path(manifest_path).parent / 'youtube_quota.json'
    base = Path(root or Path.cwd())
    base.mkdir(parents=True, exist_ok=True)
    return base / 'youtube_quota.json'


def pacific_day(now: datetime | None = None) -> str:
    moment = now or datetime.now(timezone.utc)
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return moment.astimezone(PACIFIC).date().isoformat()


def _read_quota(path: Path, day: str) -> dict[str, Any]:
    if not path.is_file():
        return {'day': day, 'count': 0, 'units': 0}
    try:
        data = json.loads(path.read_text(encoding='utf-8'))
    except json.JSONDecodeError:
        data = {}
    if data.get('day') != day:
        return {'day': day, 'count': 0, 'units': 0}
    return {'day': day, 'count': int(data.get('count') or 0), 'units': int(data.get('units') or 0)}


def quota_status(path: Path, now: datetime | None = None) -> dict[str, Any]:
    day = pacific_day(now)
    data = _read_quota(path, day)
    remaining = max(0, DAILY_LIMIT - data['count'])
    return {**data, 'limit': DAILY_LIMIT, 'remaining': remaining, 'units_each': UPLOAD_UNITS}


def _write_quota(path: Path, data: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix('.json.tmp')
    tmp.write_text(json.dumps(data, indent=2), encoding='utf-8')
    os.replace(tmp, path)


def reserve_upload_slot(path: Path, now: datetime | None = None) -> dict[str, Any]:
    day = pacific_day(now)
    path = Path(path)
    # A lock file via exclusive create keeps two schedulers from both passing the 6th slot.
    lock = path.with_suffix('.lock')
    lock.parent.mkdir(parents=True, exist_ok=True)
    import time
    deadline = time.time() + 10
    while True:
        try:
            fd = os.open(str(lock), os.O_CREAT | os.O_EXCL | os.O_WRONLY)
            os.close(fd)
            break
        except FileExistsError:
            if time.time() > deadline:
                raise YouTubeScheduleError('YouTube quota tracker is busy')
            time.sleep(0.05)
    try:
        data = _read_quota(path, day)
        if data['count'] >= DAILY_LIMIT:
            status = quota_status(path, now)
            status['ok'] = False
            return status
        data['count'] += 1
        data['units'] += UPLOAD_UNITS
        _write_quota(path, data)
        status = quota_status(path, now)
        status['ok'] = True
        return status
    finally:
        lock.unlink(missing_ok=True)


def release_upload_slot(path: Path, now: datetime | None = None) -> None:
    day = pacific_day(now)
    data = _read_quota(Path(path), day)
    data['count'] = max(0, data['count'] - 1)
    data['units'] = max(0, data['units'] - UPLOAD_UNITS)
    _write_quota(Path(path), data)


def _parse_publish_at(value: str) -> datetime:
    text = (value or '').strip()
    if not text:
        raise YouTubeScheduleError('--publish-at is required (RFC 3339)')
    if text.endswith('Z'):
        text = text[:-1] + '+00:00'
    try:
        moment = datetime.fromisoformat(text)
    except ValueError as exc:
        raise YouTubeScheduleError('--publish-at must be an RFC 3339 timestamp') from exc
    if moment.tzinfo is None:
        raise YouTubeScheduleError('--publish-at must include a timezone')
    if moment <= datetime.now(timezone.utc):
        raise YouTubeScheduleError('--publish-at must be in the future')
    return moment.astimezone(timezone.utc)


def _upload(
    client: httpx.Client,
    token: str,
    video: Path,
    *,
    title: str,
    description: str,
    tags: list[str],
    publish_at: datetime,
    made_for_kids: bool,
) -> dict[str, Any]:
    snippet: dict[str, Any] = {
        'title': (title or 'CLIPEX Short')[:100],
        'description': (description or '')[:5000],
        'categoryId': '22',
    }
    clean_tags = [t.lstrip('#').strip() for t in tags if str(t).strip()][:20]
    if clean_tags:
        snippet['tags'] = clean_tags
    body = {
        'snippet': snippet,
        'status': {
            'privacyStatus': 'private',
            'publishAt': publish_at.isoformat().replace('+00:00', 'Z'),
            'selfDeclaredMadeForKids': bool(made_for_kids),
        },
    }
    init = client.post(
        'https://www.googleapis.com/upload/youtube/v3/videos',
        params={'uploadType': 'resumable', 'part': 'snippet,status'},
        json=body,
        headers={
            'Authorization': f'Bearer {token}',
            'Content-Type': 'application/json; charset=UTF-8',
            'X-Upload-Content-Length': str(video.stat().st_size),
            'X-Upload-Content-Type': 'video/mp4',
        },
    )
    if init.status_code >= 400:
        raise YouTubeScheduleError(f'YouTube upload initialize failed ({init.status_code})')
    location = init.headers.get('location') or init.headers.get('Location')
    if not location:
        raise YouTubeScheduleError('YouTube did not return an upload URL')
    uploaded = client.put(
        location,
        content=video.read_bytes(),
        headers={'Content-Type': 'video/mp4', 'Content-Length': str(video.stat().st_size)},
    )
    if uploaded.status_code >= 400:
        raise YouTubeScheduleError(f'YouTube upload failed ({uploaded.status_code})')
    created = uploaded.json()
    video_id = str(created.get('id') or '')
    if not video_id:
        raise YouTubeScheduleError('YouTube upload did not return a video id')
    return {'youtube_video_id': video_id, 'youtube_url': f'https://www.youtube.com/shorts/{video_id}'}


def schedule_short(
    *,
    mp4_path: Path,
    title: str,
    description: str = '',
    tags: list[str] | None = None,
    publish_at: str,
    made_for_kids: bool | None = False,
    manifest_path: Path | None = None,
    concept_id: str | None = None,
    access_token: str | None = None,
    quota_file: Path | None = None,
    http_client: httpx.Client | None = None,
) -> dict[str, Any]:
    if made_for_kids is None:
        made_for_kids = False
    if type(made_for_kids) is not bool:
        raise YouTubeScheduleError('madeForKids must be true or false')
    video = Path(mp4_path)
    if not video.is_file():
        raise YouTubeScheduleError(f'Video not found: {video}')
    when = _parse_publish_at(publish_at)
    token = (access_token or os.environ.get('YOUTUBE_ACCESS_TOKEN') or '').strip()
    if not token:
        raise YouTubeScheduleError('YouTube is not connected. Set YOUTUBE_ACCESS_TOKEN. No upload was sent.')
    quota_file = Path(quota_file or quota_path_for(manifest_path))
    slot = reserve_upload_slot(quota_file)
    if not slot.get('ok'):
        return {
            'ok': False,
            'uploaded': False,
            'error': 'Free YouTube quota reached (6 videos.insert calls/day, 1600 units each). Remaining Shorts stay queued until 00:00 Pacific.',
            'quota': slot,
        }
    client = http_client or httpx.Client(timeout=120.0)
    owns = http_client is None
    try:
        created = _upload(
            client, token, video,
            title=title, description=description, tags=list(tags or []),
            publish_at=when, made_for_kids=made_for_kids,
        )
    except Exception:
        release_upload_slot(quota_file)
        raise
    finally:
        if owns:
            client.close()
    if manifest_path and concept_id:
        update_concept(
            Path(manifest_path), str(concept_id),
            youtube_uploaded=True,
            youtube_video_id=created['youtube_video_id'],
            youtube_url=created['youtube_url'],
            scheduled_publish_at=when.isoformat(),
        )
    return {'ok': True, 'uploaded': True, **created, 'publish_at': when.isoformat(), 'made_for_kids': made_for_kids, 'quota': quota_status(quota_file)}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description='Schedule a CLIPEX Short on YouTube with publishAt')
    parser.add_argument('--mp4', required=True)
    parser.add_argument('--title', required=True)
    parser.add_argument('--description', default='')
    parser.add_argument('--tags', default='')
    parser.add_argument('--publish-at', required=True)
    parser.add_argument('--made-for-kids', default='false', choices=('true', 'false'), help='Defaults to false so comments and subscriber notifications stay on.')
    parser.add_argument('--manifest', default='')
    parser.add_argument('--concept-id', default='')
    args = parser.parse_args(argv)
    result = schedule_short(
        mp4_path=Path(args.mp4),
        title=args.title,
        description=args.description,
        tags=[t for t in args.tags.split(',') if t.strip()],
        publish_at=args.publish_at,
        made_for_kids=args.made_for_kids == 'true',
        manifest_path=Path(args.manifest) if args.manifest else None,
        concept_id=args.concept_id or None,
    )
    print(json.dumps(result))
    return 0 if result.get('ok') else 1


if __name__ == '__main__':
    raise SystemExit(main())
