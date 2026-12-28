"""Regression: only authorized direct file links, no YouTube or webpage scraping."""
from __future__ import annotations

import io
import json
import socket
import subprocess
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from clipper import api, ingestion, media_env, queue_worker


class Response(io.BytesIO):
    def __init__(self, content=b'', status=200, **headers):
        super().__init__(content)
        self.status = status
        self.headers = headers

    def getheader(self, name):
        return self.headers.get(name)


def transport(monkeypatch, responses):
    requested = []
    class FakeConnection:
        def __init__(self, url):
            self.url = url

        def request(self, method, target, headers=None):
            requested.append(self.url)

        def getresponse(self):
            return responses[self.url]

        def close(self):
            pass
    monkeypatch.setattr(ingestion, '_pinned_connection', FakeConnection)
    return requested


@pytest.mark.parametrize('url', [
    'https://youtube.com/watch?v=abc',
    'https://www.YouTube.com./watch?v=abc',
    'https://m.youtube.com/shorts/abc',
    'https://youtu.be/abc',
    'https://www.youtube-nocookie.com/embed/abc',
    'https://rr1.googlevideo.com/videoplayback',
    'https://youtubei.googleapis.com/v1/player',
    'https://www.youtube.co.uk/watch?v=abc',
])
def test_known_youtube_host_rejected_before_dns_or_http(tmp_path, monkeypatch, url):
    monkeypatch.setattr(socket, 'getaddrinfo', lambda *a, **k: pytest.fail('must not resolve prohibited destination'))
    monkeypatch.setattr(ingestion, '_pinned_connection', lambda *a: pytest.fail('must not make outbound HTTP'))
    with pytest.raises(ingestion.MediaPolicyError, match='YouTube'):
        ingestion.download_remote_media(url, tmp_path)
    assert not list(tmp_path.iterdir())


@pytest.mark.parametrize('url,provider', [
    ('https://www.twitch.tv/videos/abc', 'Twitch'),
    ('https://video-weaver.ttvnw.net/stream.mp4', 'Twitch'),
    ('https://clips-media-assets2.twitch.tv/clip.mp4', 'Twitch'),
    ('https://www.kick.com/channel/videos/abc', 'KICK'),
    ('https://cdn.kickcdn.com/recording.mp4', 'KICK'),
    ('https://clips.twitch.tv/ExampleSlug', 'Twitch'),
    ('https://TikTok.com./@creator/video/123', 'TikTok'),
    ('https://vm.tiktok.com/short', 'TikTok'),
    ('https://v1.tiktokv.com/file.mp4', 'TikTok'),
    ('https://v1.tiktokcdn.com/file.mp4', 'TikTok'),
    ('https://v1.tiktokcdn-us.com/file.mp4', 'TikTok'),
    ('https://v1.tiktokcdn-eu.com/file.mp4', 'TikTok'),
    ('https://v1.tiktokcdn.net/file.mp4', 'TikTok'),
])
def test_platform_export_guidance_rejects_before_dns_or_http(tmp_path, monkeypatch, url, provider):
    monkeypatch.setattr(socket, 'getaddrinfo', lambda *a, **k: pytest.fail('must not resolve prohibited destination'))
    monkeypatch.setattr(ingestion, '_pinned_connection', lambda *a: pytest.fail('must not make outbound HTTP'))
    with pytest.raises(ingestion.MediaPolicyError, match=provider):
        ingestion.download_remote_media(url, tmp_path)
    assert not list(tmp_path.iterdir())


@pytest.mark.parametrize('location', [
    'https://youtu.be/abc', '//www.youtube.com/watch?v=abc',
    'https://rr7.googlevideo.com/video', 'https://www.twitch.tv/videos/123',
    'https://cdn.kickcdn.com/recording.mp4', 'http://127.0.0.1:8000/private',
    'https://vm.tiktok.com/short', 'https://v1.tiktokcdn-us.com/file.mp4',
    'http://169.254.169.254/latest',
])
def test_hidden_redirect_is_rejected_before_fetching_destination(tmp_path, monkeypatch, location):
    initial = 'https://example.test/redirect'
    calls = transport(monkeypatch, {initial: Response(status=302, Location=location)})
    with pytest.raises(ingestion.UnsafeURLError):
        ingestion.download_remote_media(initial, tmp_path)
    assert calls == [initial]
    assert not list(tmp_path.iterdir())


def test_tiktok_content_location_and_dns_alias_are_rejected(tmp_path, monkeypatch):
    url = 'https://media.example.test/file.mp4'
    calls = transport(monkeypatch, {
        url: Response(b'1234ftypmp42', **{'Content-Type':'video/mp4',
                     'Content-Location':'https://v1.tiktokv.com/file.mp4'})
    })
    with pytest.raises(ingestion.MediaPolicyError, match='TikTok'):
        ingestion.download_remote_media(url, tmp_path)
    assert calls == [url]
    assert not list(tmp_path.iterdir())
    # Resolve a synthetic canonical alias only; do not make a network request.
    monkeypatch.setattr(socket,'getaddrinfo',lambda *a,**k:[
        (socket.AF_INET,socket.SOCK_STREAM,6,'v1.tiktokcdn-us.com',('93.184.216.34',443))
    ])
    with pytest.raises(ingestion.MediaPolicyError, match='TikTok'):
        ingestion._resolve_media_target(url)


def test_dns_rebinding_guard_pins_verified_addresses(monkeypatch):
    url = 'https://videos.example.test/movie.mp4'
    monkeypatch.setattr(socket, 'getaddrinfo', lambda *a, **k: [
        (socket.AF_INET, socket.SOCK_STREAM, 6, 'videos.example.test', ('93.184.216.34', 443))
    ])
    pinned = []
    monkeypatch.setattr(socket, 'create_connection', lambda address, *a: pinned.append(address))
    conn = ingestion._pinned_connection(url)
    assert conn.host == 'videos.example.test'
    conn._create_connection(('videos.example.test', 443), 3, None)
    assert pinned == [('93.184.216.34', 443)]
    monkeypatch.setattr(socket, 'getaddrinfo', lambda *a, **k: [
        (socket.AF_INET, socket.SOCK_STREAM, 6, 'rr1.googlevideo.com', ('93.184.216.34', 443))
    ])
    with pytest.raises(ingestion.MediaPolicyError):
        ingestion._pinned_connection(url)
    monkeypatch.setattr(socket, 'getaddrinfo', lambda *a, **k: [
        (socket.AF_INET, socket.SOCK_STREAM, 6, '', ('10.0.0.9', 443))
    ])
    with pytest.raises(ingestion.UnsafeURLError):
        ingestion._pinned_connection(url)


@pytest.mark.parametrize('content_type,body', [
    ('text/html', b'<html><iframe src="https://youtube.com/embed/abc">'),
    ('application/octet-stream', b'#EXTM3U playlist disguised as file'),
    ('application/vnd.apple.mpegurl', b'#EXTM3U'),
    ('application/dash+xml', b'<MPD></MPD>'),
    ('video/mp4', b'<html>not a video</html>'),
    ('audio/mpeg', b'ID3not-video'),
])
def test_page_or_stream_playlist_never_scraped(tmp_path, monkeypatch, content_type, body):
    url = 'https://example.test/page'
    calls = transport(monkeypatch, {url: Response(body, **{'Content-Type': content_type})})
    with pytest.raises(ingestion.MediaPolicyError, match='direct downloadable'):
        ingestion.download_remote_media(url, tmp_path)
    assert calls == [url]
    assert not list(tmp_path.iterdir())


@pytest.fixture
def synthetic_video(tmp_path):
    p=tmp_path/'owned.mp4'
    subprocess.run([media_env.ffmpeg_bin(),'-v','error','-y','-f','lavfi','-i','color=c=black:s=320x180:r=10',
                    '-t','2','-pix_fmt','yuv420p','-threads','2',str(p)],check=True)
    return p


def test_direct_file_and_non_youtube_redirect_succeed(synthetic_video, tmp_path, monkeypatch):
    original = 'https://example.test/link'
    final = 'https://files.example.test/owned.mp4'
    calls = transport(monkeypatch,{
        original:Response(status=302,Location=final),
        final:Response(synthetic_video.read_bytes(), **{'Content-Type':'video/mp4'}),
    })
    path, meta=ingestion.download_remote_media(original,tmp_path/'import')
    assert calls == [original,final]
    assert path.read_bytes()==synthetic_video.read_bytes()
    assert meta['import_kind']==ingestion.DIRECT_IMPORT_KIND
    assert meta['duration']>=1.9 and meta['width']==320


def test_previously_cached_youtube_metadata_cannot_bypass(tmp_path,monkeypatch):
    monkeypatch.setattr(ingestion,'_pinned_connection',lambda *a:pytest.fail('must not fetch cached YouTube URL'))
    with pytest.raises(ingestion.MediaPolicyError):
        ingestion.download_remote_media('https://files.example.test/a.mp4',tmp_path,
                      meta={'url':'https://youtu.be/abc','duration':10})


@pytest.fixture
def studio(tmp_path,monkeypatch):
    monkeypatch.setattr(api,'ROOT',tmp_path)
    monkeypatch.setenv('CLIPPER_DATA',str(tmp_path))
    monkeypatch.setenv('CLIPPER_ENFORCE_ENTITLEMENTS','0')
    monkeypatch.setattr(api.pool,'submit',lambda *a,**k:None)
    client=TestClient(api.app)
    creds={'email':'policy-test@example.test','password':'Synthetic-policy-test-password'}
    assert client.post('/auth/register',json=creds).status_code==201
    assert client.post('/auth/login',json=creds).status_code==200
    return client


def test_all_studio_url_search_and_pending_job_paths(studio, synthetic_video,tmp_path,monkeypatch):
    # Reject direct and hidden YouTube links before charging/queuing a project.
    for url in ('https://youtu.be/abc','https://www.youtube-nocookie.com/embed/abc','https://www.twitch.tv/videos/321','https://kick.com/video/321','https://tiktok.com/@creator/video/123','https://v1.tiktokcdn-us.com/file.mp4'):
        assert studio.post('/projects/import-url',json={'url':url}).status_code==422
        assert studio.post('/projects',data={'url':url}).status_code==422
    for source in ('youtube','twitch','twitch_clips'):
        assert studio.get('/api/video-search',params={'q':'test','source':source}).status_code==422
    assert studio.post('/api/trends/research',json={'topic':'fitness'}).status_code==422
    assert studio.get('/api/trends/status').json()['available'] is False
    assert studio.get('/auth/me').json()['used']==0
    direct='https://files.example.test/a.mp4'
    calls=transport(monkeypatch,{direct:Response(synthetic_video.read_bytes(),**{'Content-Type':'video/mp4'})})
    r=studio.post('/projects/import-url',json={'url':direct})
    assert r.status_code==202,r.text
    assert calls==[direct]
    # A normal local upload is still accepted; no import transport is used.
    with synthetic_video.open('rb') as f:
        upload=studio.post('/projects',files={'video':('owned.mp4',f,'video/mp4')})
    assert upload.status_code==202,upload.text
    assert calls==[direct]
    pid=r.json()['id']
    folder=tmp_path/pid
    original=(folder/'source.mp4').read_bytes()
    req=json.loads((folder/'request.json').read_text())
    req['source_url']='https://youtu.be/previous-job'
    req['source_meta']={'url':req['source_url'],'extractor':'youtube'}
    (folder/'request.json').write_text(json.dumps(req))
    monkeypatch.setattr(ingestion,'transcribe_video',lambda *a,**k:pytest.fail('blocked job must not transcribe'))
    api.process(pid,None,'',job_id=pid)
    assert studio.get('/projects/'+pid).json()['status']=='needs_source'
    assert queue_worker.get_job(api.db_path(),pid)['status']=='needs_source'
    assert studio.post('/api/jobs/'+pid+'/retry').status_code==422
    assert (folder/'source.mp4').read_bytes()==original
    assert calls==[direct]

def test_size_cap_rejects_before_writing_and_pause_does_not_delete(tmp_path,monkeypatch):
    url='https://files.example.test/large.mp4'
    monkeypatch.setattr(ingestion,'max_upload_bytes',lambda:32)
    calls=transport(monkeypatch,{url:Response(b'1234ftypmp42',**{'Content-Type':'video/mp4','Content-Length':'100'})})
    with pytest.raises(ingestion.MediaPolicyError,match='file size'):
        ingestion.download_remote_media(url,tmp_path)
    assert calls==[url] and not list(tmp_path.iterdir())
    with pytest.raises(ingestion.MediaPolicyError,match='older link-import'):
        ingestion.validate_saved_source({'source_meta':{'url':'https://example.test/old-page','extractor':'generic'}})
    ingestion.validate_saved_source({'source_meta':{'url':url,'import_kind':ingestion.DIRECT_IMPORT_KIND}})
    ingestion.validate_saved_source({})

@pytest.mark.parametrize('url', [
    'https://instagram.com/reel/abc',
    'https://fb.watch/video',
    'https://video.xx.fbcdn.net/example.mp4',
    'https://vimeo.com/abc',
    'https://player.vimeo.com/video/abc',
    'https://video.twimg.com/example.mp4',
    'https://twitter.com/example/status/1',
    'https://x.com/example/status/1',
    'https://dai.ly/abc',
    'https://www.loom.com/share/example',
])
def test_other_watch_pages_and_playback_hosts_fail_without_extractor_or_dns(url, tmp_path, monkeypatch):
    def fail(*a, **k):
        pytest.fail('must not launch download tools, perform DNS or make HTTP requests')
    monkeypatch.setattr(ingestion.subprocess, 'run', fail)
    monkeypatch.setattr(ingestion.subprocess, 'Popen', fail)
    monkeypatch.setattr(socket, 'getaddrinfo', fail)
    monkeypatch.setattr(ingestion, '_pinned_connection', fail)
    with pytest.raises(ingestion.MediaPolicyError):
        ingestion.inspect_remote_media(url)
    with pytest.raises(ingestion.MediaPolicyError):
        ingestion.download_remote_media(url, tmp_path)
    assert not list(tmp_path.iterdir())


def test_wrong_mime_and_magic_stops_without_an_extractor(tmp_path, monkeypatch):
    monkeypatch.setattr(ingestion.subprocess, 'run', lambda *a, **k: pytest.fail('extractor must not run'))
    monkeypatch.setattr(ingestion.subprocess, 'Popen', lambda *a, **k: pytest.fail('extractor must not run'))
    u = 'https://files.example.test/page'
    transport(monkeypatch, {u:Response(b'#EXTM3U', **{'Content-Type':'video/mp4'})})
    with pytest.raises(ingestion.MediaPolicyError):
        ingestion.download_remote_media(u, tmp_path)
    assert not list(tmp_path.iterdir())


def test_incomplete_video_is_cleaned_even_if_header_looks_valid(tmp_path, monkeypatch):
    u = 'https://files.example.test/part.mp4'
    transport(monkeypatch, {u:Response(b'1234ftypmp42', **{'Content-Type':'video/mp4','Content-Length':'100'})})
    with pytest.raises(ingestion.MediaPolicyError, match='incomplete'):
        ingestion.download_remote_media(u, tmp_path)
    assert not list(tmp_path.iterdir())


def test_nat64_and_6to4_private_addresses_blocked_before_connect(monkeypatch):
    u = 'https://example.test/recording.mp4'
    for ip in ('64:ff9b::a00:1', '2002:0a00:0001::1'):
        monkeypatch.setattr(socket,'getaddrinfo',lambda *a,**k:[(socket.AF_INET6,socket.SOCK_STREAM,6,'',(ip,443,0,0))])
        with pytest.raises(ingestion.UnsafeURLError):
            ingestion._pinned_connection(u)
