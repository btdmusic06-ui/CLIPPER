"""YouTube Data API v3 scheduling for generated Shorts.

Uploads use ``videos.insert`` with ``status.publishAt`` (RFC 3339) and
``status.privacyStatus=private``. ``made_for_kids`` defaults to false so the
upload stays a general-audience video: YouTube comments and subscriber
notifications remain available unless the caller explicitly opts in.

The free quota is 10,000 units/day and each insert costs 1,600 units, which is
6 uploads. The counter resets at 00:00 America/Los_Angeles (09:00 CET in winter).
"""
from __future__ import annotations

import argparse
import json
import os
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable
from zoneinfo import ZoneInfo

from clipper.generator.manifest_io import ManifestLock, atomic_write_text, dump_json, read_json, update_concept

PACIFIC = ZoneInfo('America/Los_Angeles')
DAILY_LIMIT = 6
INSERT_URL = 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status'

Transport = Callable[[str, str, dict[str, str], bytes | None], tuple[int, dict[str, str], bytes]]


class YouTubeError(RuntimeError):
    """The upload could not be sent."""


def made_for_kids_value(value: Any = None) -> bool:
    """Missing or blank means a general audience. Only an explicit true opts in."""
    if value is None or value == '':
        return False
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)) and value in (0, 1):
        return bool(value)
    if isinstance(value, str):
        token = value.strip().lower()
        if token in {'1', 'true', 'yes', 'on'}:
            return True
        if token in {'0', 'false', 'no', 'off'}:
            return False
    raise ValueError('made_for_kids must be a boolean')


def parse_publish_at(value: str) -> datetime:
    text = str(value or '').strip()
    if not text:
        raise ValueError('publish_at is required')
    if text.endswith('Z'):
        text = text[:-1] + '+00:00'
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError as exc:
        raise ValueError('publish_at must be RFC 3339') from exc
    if parsed.tzinfo is None:
        raise ValueError('publish_at must include a timezone offset')
    return parsed.astimezone(timezone.utc)


def format_rfc3339(moment: datetime) -> str:
    return moment.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def quota_day(moment: datetime | None = None) -> str:
    """Pacific calendar day. 00:00 Pacific is 09:00 CET while standard time is in effect."""
    current = moment or datetime.now(timezone.utc)
    if current.tzinfo is None:
        current = current.replace(tzinfo=timezone.utc)
    return current.astimezone(PACIFIC).date().isoformat()


def next_reset(moment: datetime | None = None) -> datetime:
    current = moment or datetime.now(timezone.utc)
    if current.tzinfo is None:
        current = current.replace(tzinfo=timezone.utc)
    local = current.astimezone(PACIFIC)
    tomorrow = (local + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    return tomorrow


def _ledger_path(manifest_path: Path) -> Path:
    return manifest_path.parent / 'youtube_quota.json'


def _read_ledger(path: Path) -> dict[str, int]:
    if not path.is_file():
        return {}
    try:
        data = read_json(path)
    except (OSError, json.JSONDecodeError):
        return {}
    days = data.get('days') if isinstance(data, dict) else None
    if not isinstance(days, dict):
        return {}
    cleaned: dict[str, int] = {}
    for key, value in days.items():
        try:
            cleaned[str(key)] = int(value)
        except (TypeError, ValueError):
            continue
    return cleaned


def uploads_on(manifest_path: str | Path, moment: datetime | None = None) -> int:
    return _read_ledger(_ledger_path(Path(manifest_path))).get(quota_day(moment), 0)


def _write_ledger(path: Path, days: dict[str, int]) -> None:
    atomic_write_text(path, dump_json({'days': days, 'timezone': 'America/Los_Angeles', 'limit': DAILY_LIMIT}))


def _reserve_upload(manifest_path: Path, moment: datetime) -> tuple[bool, int]:
    """Count an insert before the request. False means the Pacific day is already at 6."""
    path = _ledger_path(manifest_path)
    with ManifestLock(path):
        days = _read_ledger(path)
        key = quota_day(moment)
        used = days.get(key, 0)
        if used >= DAILY_LIMIT:
            return False, used
        days[key] = used + 1
        _write_ledger(path, days)
        return True, days[key]


def _release_upload(manifest_path: Path, moment: datetime) -> None:
    path = _ledger_path(manifest_path)
    with ManifestLock(path):
        days = _read_ledger(path)
        key = quota_day(moment)
        days[key] = max(0, days.get(key, 0) - 1)
        _write_ledger(path, days)


def insert_body(
    *,
    title: str,
    description: str,
    tags: list[str],
    publish_at: str,
    made_for_kids: bool = False,
) -> dict[str, Any]:
    """Metadata for videos.insert. Kids flag defaults off."""
    kids = made_for_kids_value(made_for_kids)
    return {
        'snippet': {
            'title': title[:100],
            'description': description[:5000],
            'tags': [str(tag)[:60] for tag in tags][:15],
            'categoryId': '22',
        },
        'status': {
            'privacyStatus': 'private',
            'publishAt': publish_at,
            'selfDeclaredMadeForKids': kids,
            'madeForKids': kids,
        },
    }


def access_token() -> str:
    return (os.environ.get('YOUTUBE_ACCESS_TOKEN') or os.environ.get('CLIPPER_YOUTUBE_ACCESS_TOKEN') or '').strip()


def urllib_transport(method: str, url: str, headers: dict[str, str], body: bytes | None) -> tuple[int, dict[str, str], bytes]:
    request = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            return response.status, {key.lower(): value for key, value in response.headers.items()}, response.read()
    except urllib.error.HTTPError as exc:
        return exc.code, {key.lower(): value for key, value in exc.headers.items()}, exc.read()


def _youtube_url(video_id: str) -> str:
    return f'https://www.youtube.com/shorts/{video_id}'


def _upload(mp4: Path, metadata: dict[str, Any], token: str, transport: Transport) -> str:
    payload = json.dumps(metadata).encode()
    status, headers, body = transport('POST', INSERT_URL, {
        'Authorization': f'Bearer {token}',
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': 'video/mp4',
        'X-Upload-Content-Length': str(mp4.stat().st_size),
    }, payload)
    if status not in {200, 201}:
        snippet = body.decode('utf-8', 'replace')[:300]
        raise YouTubeError(f'YouTube rejected the upload session ({status}): {snippet}')
    location = headers.get('location')
    if not location:
        raise YouTubeError('YouTube did not return an upload URL')
    put_status, _put_headers, put_body = transport('PUT', location, {
        'Authorization': f'Bearer {token}',
        'Content-Type': 'video/mp4',
    }, mp4.read_bytes())
    if put_status not in {200, 201}:
        snippet = put_body.decode('utf-8', 'replace')[:300]
        raise YouTubeError(f'YouTube rejected the video bytes ({put_status}): {snippet}')
    try:
        data = json.loads(put_body.decode() or '{}')
    except json.JSONDecodeError as exc:
        raise YouTubeError('YouTube returned a response that was not JSON') from exc
    video_id = str(data.get('id') or '')
    if not video_id:
        raise YouTubeError('YouTube did not return a video id')
    return video_id


def schedule_upload(
    manifest_path: str | Path,
    concept_id: str,
    *,
    publish_at: str,
    title: str | None = None,
    description: str = '',
    tags: list[str] | None = None,
    made_for_kids: bool = False,
    token: str | None = None,
    transport: Transport | None = None,
    now: datetime | None = None,
    mp4_path: str | Path | None = None,
) -> dict[str, Any]:
    """Schedule one Short. Stops at 6 inserts for the Pacific day and never sends a kids flag by default."""
    manifest_path = Path(manifest_path)
    kids = made_for_kids_value(made_for_kids)
    requested = parse_publish_at(publish_at)
    moment = now or datetime.now(timezone.utc)
    concept_patch_base = {'made_for_kids': kids}
    from clipper.generator.manifest_io import load_manifest
    manifest = load_manifest(manifest_path)
    concept = next((item for item in manifest['concepts'] if str(item.get('id')) == str(concept_id)), None)
    if concept is None:
        raise YouTubeError(f'concept {concept_id} is not in the manifest')
    if concept.get('youtube_uploaded') and concept.get('youtube_video_id'):
        return {
            'uploaded': True,
            'skipped': True,
            'made_for_kids': kids,
            'youtube_video_id': concept['youtube_video_id'],
            'youtube_url': concept.get('youtube_url'),
            'publish_at': concept.get('scheduled_publish_at'),
        }
    video = Path(mp4_path or concept.get('mp4_path') or '')
    if not video.is_file():
        raise YouTubeError('the concept has no mp4 to upload')
    secret = access_token() if token is None else token.strip()
    stamp = format_rfc3339(requested)
    headline = (title or concept.get('title') or 'Short')[:100]
    blurb = description or str(concept.get('takeaway') or '')
    tag_list = list(tags if tags is not None else concept.get('tags') or [])
    if not secret:
        update_concept(manifest_path, concept_id, {
            **concept_patch_base,
            'scheduled_publish_at': stamp,
            'youtube_uploaded': False,
        })
        return {
            'uploaded': False,
            'needs_auth': True,
            'queued': False,
            'made_for_kids': kids,
            'publish_at': stamp,
            'uploads_today': uploads_on(manifest_path, moment),
            'limit': DAILY_LIMIT,
        }
    reserved, used = _reserve_upload(manifest_path, moment)
    if not reserved:
        deferred = next_reset(moment)
        when = requested if requested >= deferred else deferred
        deferred_stamp = format_rfc3339(when)
        update_concept(manifest_path, concept_id, {
            **concept_patch_base,
            'scheduled_publish_at': deferred_stamp,
            'youtube_uploaded': False,
            'youtube_deferred': True,
        })
        return {
            'uploaded': False,
            'deferred': True,
            'queued': True,
            'reason': 'daily_quota',
            'made_for_kids': kids,
            'publish_at': deferred_stamp,
            'uploads_today': used,
            'limit': DAILY_LIMIT,
        }
    sender = transport or urllib_transport
    metadata = insert_body(
        title=headline,
        description=blurb,
        tags=tag_list,
        publish_at=stamp,
        made_for_kids=kids,
    )
    try:
        video_id = _upload(video, metadata, secret, sender)
    except Exception:
        _release_upload(manifest_path, moment)
        raise
    url = _youtube_url(video_id)
    update_concept(manifest_path, concept_id, {
        **concept_patch_base,
        'scheduled_publish_at': stamp,
        'youtube_uploaded': True,
        'youtube_deferred': False,
        'youtube_video_id': video_id,
        'youtube_url': url,
    })
    return {
        'uploaded': True,
        'deferred': False,
        'made_for_kids': kids,
        'publish_at': stamp,
        'youtube_video_id': video_id,
        'youtube_url': url,
        'uploads_today': used,
        'limit': DAILY_LIMIT,
    }


def schedule_pending(
    manifest_path: str | Path,
    *,
    publish_at: str | None = None,
    made_for_kids: bool = False,
    token: str | None = None,
    transport: Transport | None = None,
    now: datetime | None = None,
    limit: int | None = None,
) -> list[dict[str, Any]]:
    """Upload concepts that are rendered and not yet on YouTube, honoring the daily cap."""
    from clipper.generator.manifest_io import load_manifest
    manifest = load_manifest(manifest_path)
    results = []
    sent = 0
    for concept in manifest['concepts']:
        if concept.get('youtube_uploaded') and concept.get('youtube_video_id'):
            continue
        if str(concept.get('status') or '') != 'done' or not concept.get('mp4_path'):
            continue
        if limit is not None and sent >= limit:
            break
        when = str(concept.get('scheduled_publish_at') or publish_at or '')
        if not when:
            raise YouTubeError(f"concept {concept.get('id')} has no publish_at")
        result = schedule_upload(
            manifest_path,
            str(concept['id']),
            publish_at=when,
            made_for_kids=made_for_kids,
            token=token,
            transport=transport,
            now=now,
        )
        results.append({'id': concept['id'], **result})
        if result.get('uploaded') and not result.get('skipped'):
            sent += 1
        if result.get('deferred'):
            break
    return results


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description='Schedule a generated Short on YouTube.')
    parser.add_argument('--manifest', required=True)
    parser.add_argument('--id', required=True)
    parser.add_argument('--publish-at', required=True, help='RFC 3339 timestamp with a timezone')
    parser.add_argument('--title', default='')
    parser.add_argument('--description', default='')
    parser.add_argument('--tags', default='', help='Comma-separated tags')
    parser.add_argument(
        '--made-for-kids',
        action='store_true',
        help='Declare the video as made for kids. Off by default so comments and notifications stay on.',
    )
    args = parser.parse_args(argv)
    tags = [part.strip() for part in args.tags.split(',') if part.strip()]
    result = schedule_upload(
        args.manifest,
        args.id,
        publish_at=args.publish_at,
        title=args.title or None,
        description=args.description,
        tags=tags,
        made_for_kids=args.made_for_kids,
    )
    print(json.dumps(result, indent=2))
    return 0 if result.get('uploaded') or result.get('deferred') or result.get('needs_auth') else 1


if __name__ == '__main__':
    raise SystemExit(main())
