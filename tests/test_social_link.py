"""Connecting accounts from an installed CLIPEX app, across two real processes.

"hub" is hosted CLIPEX with the developer credentials. "app" is a fresh installation: another
database, no credentials, no paid plan. Google and TikTok are stand-ins (social_link_server.py).
"""
from __future__ import annotations

import html
import json
import os
import re
import socket
import sqlite3
import subprocess
import sys
import time
from contextlib import closing
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest

from clipper import accounts

ROOT = Path(__file__).resolve().parent.parent
PASSWORD = 'TestPassword!12345'
SECRETS = ('yt-client-secret-value', 'tt-client-secret-value')
PROJECT = '0123456789abcdef0123456789abcdef'


def _port() -> int:
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


class Server:
    def __init__(self, data: Path, port: int, **env: str) -> None:
        data.mkdir(parents=True, exist_ok=True)
        self.data, self.url, self.db = data, f'http://127.0.0.1:{port}', data / 'jobs.db'
        clean = {k: v for k, v in os.environ.items()
                 if not k.startswith(('CLIPPER_', 'YOUTUBE_', 'TIKTOK_', 'INSTAGRAM_', 'FACEBOOK_', 'LINKEDIN_', 'X_CLIENT', 'R2_'))}
        clean.update(CLIPPER_DATA=str(data), CLIPPER_COOKIE_SECURE='0', CLIPPER_SOCIAL_FAST_POLL='1',
                     CLIPPER_AUTH_RATELIMIT='0', PYTHONUTF8='1', **env)
        self.log = (data / 'server.log').open('w', encoding='utf-8')
        self.process = subprocess.Popen([sys.executable, str(ROOT / 'tests' / 'social_link_server.py'), str(port)],
                                        cwd=ROOT, env=clean, stdout=self.log, stderr=subprocess.STDOUT)

    def ready(self) -> None:
        for _ in range(240):
            if self.process.poll() is not None:
                break
            try:
                if httpx.get(self.url + '/health', timeout=2).status_code == 200:
                    return
            except httpx.HTTPError:
                time.sleep(0.25)
        raise RuntimeError((self.data / 'server.log').read_text(encoding='utf-8')[-3000:])

    def stop(self) -> None:
        self.process.kill()
        self.process.wait(10)
        self.log.close()

    def calls(self) -> list[dict]:
        log = self.data / 'provider.log'
        return [json.loads(line) for line in log.read_text(encoding='utf-8').splitlines()] if log.exists() else []


class Person:
    """One customer: the app window, a browser, and an account on each side."""

    def __init__(self, hub: Server, app: Server, name: str, plan: str = 'starter') -> None:
        self.hub, self.app, self.email = hub, app, f'{name}@example.com'
        self.seen: list[str] = []
        self.window = httpx.Client(base_url=app.url, timeout=60, event_hooks={'response': [self._remember]})
        self.browser = httpx.Client(timeout=60, event_hooks={'response': [self._remember]})
        login = {'email': self.email, 'password': PASSWORD}
        assert httpx.post(hub.url + '/auth/register', json=login).status_code == 201
        if plan != 'free':
            with closing(sqlite3.connect(hub.db)) as c, c:
                c.execute('UPDATE accounts SET plan=? WHERE email=?', (plan, self.email))
        assert self.window.post('/auth/register', json=login).status_code == 201
        assert self.window.post('/auth/login', json=login).status_code == 200

    def _remember(self, response: httpx.Response) -> None:
        response.read()
        self.seen.append(response.text + str(response.headers))

    def start(self, platform: str, reconnect: str | None = None) -> dict:
        r = self.window.post(f'/api/social/oauth/{platform}/start', json={'desktop': True, 'reconnect_connection_id': reconnect})
        assert r.status_code == 200, r.text
        return r.json()

    def clipex_page(self, url: str) -> httpx.Response:
        """Open hosted CLIPEX, signing in with the CLIPEX login when it asks."""
        page = self.browser.get(url)
        if 'type="password"' in page.text:
            assert self.browser.post(self.hub.url + '/auth/login', json={'email': self.email, 'password': PASSWORD}).status_code == 200
            page = self.browser.get(url)
        return page

    def decide(self, page: httpx.Response, decision: str = 'allow') -> httpx.Response:
        fields = {k: html.unescape(v) for k, v in re.findall(r'type="hidden" name="(\w+)" value="([^"]*)"', page.text)}
        back = self.browser.post(self.hub.url + '/oauth/authorize', data={**fields, 'decision': decision})
        assert back.status_code == 303, back.text
        assert back.headers['location'].startswith(self.app.url + '/api/social/link/return?')
        return self.browser.get(back.headers['location'])

    def to_provider(self, flow: dict) -> str:
        url = flow['authorize_url']
        if url.startswith(self.hub.url):
            url = self.decide(self.clipex_page(url)).headers['location']
        assert urlsplit(url).hostname in ('accounts.google.com', 'www.tiktok.com')
        return url

    def consent(self, provider_url: str, **answer: str) -> httpx.Response:
        query = {k: v[0] for k, v in parse_qs(urlsplit(provider_url).query).items()}
        assert query['redirect_uri'].startswith(self.hub.url + '/api/social/oauth/')
        return self.browser.get(query['redirect_uri'], params={'state': query['state'], **answer})

    def poll(self, flow: dict) -> dict:
        r = self.window.get(f'/api/social/oauth/flows/{flow["flow_id"]}', headers={'X-Flow-Token': flow['poll_token']})
        assert r.status_code == 200, r.text
        return r.json()

    def connect(self, platform: str, account: str, reconnect: str | None = None) -> dict:
        flow = self.start(platform, reconnect)
        page = self.consent(self.to_provider(flow), code=account)
        assert page.status_code == 200, page.text
        done = self.poll(flow)
        assert done['status'] == 'connected', done
        return done['connections'][0]

    def accounts(self) -> dict[str, str]:
        return {a['display_name']: a['status'] for a in self.window.get('/api/social/accounts').json()['accounts']}


@pytest.fixture(scope='module')
def servers(tmp_path_factory):
    base = tmp_path_factory.mktemp('link')
    hub_port, app_port = _port(), _port()
    hub_url = f'http://127.0.0.1:{hub_port}'
    hub = Server(base / 'hub', hub_port, CLIPPER_PUBLIC_URL=hub_url,
                 YOUTUBE_CLIENT_ID='yt-id', YOUTUBE_CLIENT_SECRET=SECRETS[0],
                 TIKTOK_CLIENT_KEY='tt-id', TIKTOK_CLIENT_SECRET=SECRETS[1])
    app = Server(base / 'app', app_port, CLIPPER_SOCIAL_HUB_URL=hub_url)
    try:
        hub.ready()
        app.ready()
        yield hub, app
    finally:
        hub.stop()
        app.stop()


@pytest.fixture(scope='module')
def ana(servers):
    return Person(*servers, 'ana')


@pytest.fixture(scope='module')
def ben(servers):
    return Person(*servers, 'ben')


def test_fresh_install_connects_with_only_the_clipex_login(servers, ana):
    hub, app = servers
    answer = ana.window.get('/api/social/platforms').json()
    assert set(answer) == {'platforms', 'public_media_ready', 'operator'} and answer['operator'] is False
    platforms = {p['id']: p for p in answer['platforms']}
    assert not {'missing_env', 'required_env', 'redirect_uri', 'docs_url'} & set(platforms['instagram'])
    assert [p for p, v in platforms.items() if v['configured']] == ['youtube', 'tiktok']
    assert set(platforms) == {'youtube', 'tiktok', 'instagram', 'facebook', 'linkedin', 'x'}

    flow = ana.start('youtube')
    assert ana.poll(flow)['status'] == 'pending'
    provider_url = ana.to_provider(flow)
    query = parse_qs(urlsplit(provider_url).query)
    assert query['scope'] == ['https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly']
    assert 'select_account' in query['prompt'][0] and query['code_challenge_method'] == ['S256']
    assert ana.poll(flow)['status'] == 'pending'
    page = ana.consent(provider_url, code='acme')
    assert 'YouTube Shorts connected' in page.text
    done = ana.poll(flow)
    assert done['status'] == 'connected'
    assert (done['connections'][0]['display_name'], done['connections'][0]['username']) == ('Acme Channel', '@acme')
    # The provider answer cannot be replayed.
    assert ana.consent(provider_url, code='acme').status_code == 400


def test_second_account_and_tiktok_skip_the_clipex_sign_in(ana):
    flow = ana.start('youtube')
    assert urlsplit(flow['authorize_url']).hostname == 'accounts.google.com'
    ana.consent(flow['authorize_url'], code='studio')
    assert ana.poll(flow)['status'] == 'connected'
    flow = ana.start('tiktok')
    query = parse_qs(urlsplit(flow['authorize_url']).query)
    assert re.fullmatch(r'[0-9a-f]{64}', query['code_challenge'][0])  # TikTok checks a hex digest
    assert query['disable_auto_auth'] == ['1']
    ana.consent(flow['authorize_url'], code='acme')
    assert ana.poll(flow)['connections'][0]['display_name'] == 'Acme TikTok'
    assert ana.accounts() == {'Acme Channel': 'connected', 'Studio Channel': 'connected', 'Acme TikTok': 'connected'}


def test_cancelled_denied_and_failed_consent_are_explained(servers, ana):
    before = ana.accounts()
    flow = ana.start('youtube')
    assert 'not allowed' in ana.consent(flow['authorize_url'], error='access_denied').text
    done = ana.poll(flow)
    assert done['status'] == 'cancelled' and 'try again' in done['error']

    flow = ana.start('tiktok')
    ana.consent(flow['authorize_url'], code='acme+partial')
    done = ana.poll(flow)
    assert done['status'] == 'error' and 'permission' in done['error']

    flow = ana.start('youtube')
    page = ana.consent(flow['authorize_url'], code='broken')
    done = ana.poll(flow)
    assert done['status'] == 'error' and 'Please try again' in done['error']
    # What is wrong with our own setup is for the log, not for customers.
    assert 'client' not in done['error'] and 'invalid_client' not in page.text
    assert ana.accounts() == before


def test_two_users_on_one_computer_stay_apart(servers, ana, ben):
    hub, app = servers
    assert ben.accounts() == {}
    flow = ben.start('youtube')
    # Cancelling on the CLIPEX page ends the attempt too.
    ben.decide(ben.clipex_page(flow['authorize_url']), 'deny')
    assert ben.poll(flow)['status'] == 'cancelled'

    same = ben.connect('youtube', 'acme-manager-ben')  # same channel, independently authorized manager token
    assert ben.accounts() == {'Acme Channel': 'connected'}
    ana_ids = [a['id'] for a in ana.window.get('/api/social/accounts').json()['accounts']]
    assert same['id'] not in ana_ids
    for method, path in (('DELETE', ''), ('POST', '/refresh')):
        assert ben.window.request(method, f'/api/social/accounts/{ana_ids[0]}{path}').status_code in (403, 404)
    flow = ana.start('youtube')
    assert ben.window.get(f'/api/social/oauth/flows/{flow["flow_id"]}', headers={'X-Flow-Token': flow['poll_token']}).status_code == 404

    # Ben leaving must not cut off ana, who uses the same channel.
    revoked = [c for c in hub.calls() if 'revoke' in c['url']]
    assert ben.window.delete(f'/api/social/accounts/{same["id"]}').status_code == 200
    latest=[c for c in hub.calls() if 'revoke' in c['url']]
    assert len(latest)==len(revoked)+1 and latest[-1]['form']['token'].endswith('-acme-manager-ben')
    assert ben.accounts() == {}
    assert ana.accounts()['Acme Channel'] == 'connected'


def test_link_key_opens_nothing_else(servers, ana):
    hub, app = servers
    with closing(sqlite3.connect(hub.db)) as c:
        owner = c.execute('SELECT id FROM accounts WHERE email=?', (ana.email,)).fetchone()[0]
        connection = c.execute('SELECT id FROM social_accounts WHERE owner=?', (owner,)).fetchone()[0]
        assert {r[0] for r in c.execute('SELECT scopes FROM api_keys WHERE owner=?', (owner,))} == {'["social"]'}
    from clipper import api_keys
    link = api_keys.create_key(hub.db, owner, 'link', social_link=True)['key']
    normal = api_keys.create_key(hub.db, owner, 'normal', ['read', 'write', 'admin'])['key']
    with pytest.raises(ValueError):
        api_keys.create_key(hub.db, owner, 'sneaky', ['social'])
    token = f'/api/social/link/accounts/{connection}/token'
    assert httpx.post(hub.url + token, headers={'Authorization': f'Bearer {link}'}).status_code == 200
    assert httpx.post(hub.url + token, headers={'Authorization': f'Bearer {normal}'}).status_code == 401
    assert httpx.post(hub.url + token).status_code == 401
    assert httpx.get(hub.url + '/projects', headers={'Authorization': f'Bearer {link}'}).status_code == 403
    assert httpx.get(hub.url + '/api/social/accounts', headers={'Authorization': f'Bearer {link}'}).status_code == 403
    # Another website cannot ask for this scope.
    client = httpx.post(hub.url + '/oauth/register', json={'redirect_uris': ['https://evil.example/cb']}).json()
    page = httpx.get(hub.url + '/oauth/authorize', params={
        'response_type': 'code', 'client_id': client['client_id'], 'redirect_uri': 'https://evil.example/cb',
        'code_challenge': 'x' * 43, 'code_challenge_method': 'S256', 'scope': 'social'})
    assert page.status_code == 400 and 'only be connected from the CLIPEX app' in page.text


def _publish(person: Person, account: str, **extra) -> dict:
    ids = {a['display_name']: a['id'] for a in person.window.get('/api/social/accounts').json()['accounts']}
    if 'Channel' in account and 'platform_options' not in extra: extra['platform_options']={'made_for_kids':False}
    r = person.window.post('/api/social/posts', json={
        'project_id': PROJECT, 'clip_index': 1, 'social_account_id': ids[account], 'title': 'My clip', 'mode': 'immediate', **({'platform_options': {'made_for_kids': False}} if account.endswith('Channel') else {}), **extra})
    assert r.status_code == 201, r.text
    for _ in range(100):
        post = person.window.get('/api/social/posts/' + r.json()['post']['id']).json()
        if post['status'] in ('published', 'failed'):
            return post
        time.sleep(0.1)
    raise AssertionError(post)


def test_app_publishes_from_this_computer_and_the_hub_checks_the_plan(servers, ana):
    hub, app = servers
    project = app.data / PROJECT
    project.mkdir()
    (project / 'clip-1.mp4').write_bytes(b'\x00\x00\x00\x18ftypmp42' + b'X' * 4096)
    (project / 'manifest.json').write_text(json.dumps([{'start': 0, 'end': 5, 'words': []}]), encoding='utf-8')
    with closing(sqlite3.connect(app.db)) as c, c:
        owner = c.execute('SELECT id FROM accounts WHERE email=?', (ana.email,)).fetchone()[0]
        c.execute('CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, status TEXT, error TEXT, owner TEXT, team_id TEXT)')
        c.execute("INSERT INTO jobs(id, status, owner) VALUES (?, 'complete', ?)", (PROJECT, owner))

    post = _publish(ana, 'Studio Channel', privacy='private')
    assert (post['status'], post['remote_post_id']) == ('published', 'yt_video_1'), post
    upload = next(c for c in app.calls() if 'uploadType=resumable' in c['url'])
    assert upload['bearer'].endswith('-studio') and '"private"' in upload['body']
    draft = _publish(ana, 'Acme TikTok', platform_options={'mode': 'inbox_draft'})
    assert draft['status'] == 'published', draft
    assert any(c['url'].endswith('/inbox/video/init/') for c in app.calls())
    # The app only ever talks to the upload APIs: signing in and renewing happen at the hub.
    assert not any('/token' in c['url'] or 'oauth' in c['url'] for c in app.calls())

    with closing(sqlite3.connect(hub.db)) as c, c:
        c.execute("UPDATE accounts SET plan='free' WHERE email=?", (ana.email,))
    try:
        post = _publish(ana, 'Studio Channel', privacy='private')
        assert post['status'] == 'failed' and 'plan' in post['last_error'].lower()
    finally:
        with closing(sqlite3.connect(hub.db)) as c, c:
            c.execute("UPDATE accounts SET plan='starter' WHERE email=?", (ana.email,))


def test_free_plan_is_told_to_upgrade(servers):
    cleo = Person(*servers, 'cleo', plan='free')
    page = cleo.clipex_page(cleo.start('youtube')['authorize_url'])
    assert page.status_code == 403 and 'Starter' in page.text and cleo.accounts() == {}


def test_withdrawn_permission_asks_to_reconnect_the_same_account(servers, ana):
    hub, app = servers
    with closing(sqlite3.connect(hub.db)) as c, c:
        c.execute("UPDATE social_accounts SET token_expires_at='2020-01-01T00:00:00+00:00' WHERE username IN ('@acme', '@studio')")
    # The app is told, so its screen can renew them. One renews, the other turns out to be withdrawn.
    assert ana.accounts() == {'Acme Channel': 'token_expiring', 'Studio Channel': 'token_expiring', 'Acme TikTok': 'connected'}
    acme = next(a for a in ana.window.get('/api/social/accounts').json()['accounts'] if a['username'] == '@acme')
    assert acme['has_refresh_token'] is True
    assert ana.window.post(f'/api/social/accounts/{acme["id"]}/refresh').status_code == 200
    assert ana.accounts()['Acme Channel'] == 'connected'
    (hub.data / 'withdrawn.txt').write_text('studio')
    before = {a['display_name']: a['id'] for a in ana.window.get('/api/social/accounts').json()['accounts']}
    r = ana.window.post(f'/api/social/accounts/{before["Studio Channel"]}/refresh')
    assert r.status_code == 400
    assert 'Studio Channel' not in ana.accounts()
    assert ana.accounts()['Acme Channel'] == 'connected'
    with closing(sqlite3.connect(hub.db)) as c:
        assert not c.execute("SELECT 1 FROM social_accounts WHERE platform='youtube' AND username='@studio'").fetchone()
    with closing(sqlite3.connect(app.db)) as c:
        assert not c.execute("SELECT 1 FROM social_accounts WHERE platform='youtube' AND username='@studio'").fetchone()

    # A revoked grant is gone, not a retained reconnect target. Re-consent must be explicit.
    (hub.data / 'withdrawn.txt').write_text('')
    again = ana.connect('youtube', 'studio')
    assert again['id'] != before['Studio Channel'] and again['status'] == 'connected'
    # A still-active connection retains same-channel reconnect protection.
    flow = ana.start('youtube', reconnect=again['id'])
    ana.consent(flow['authorize_url'], code='other')
    done = ana.poll(flow)
    assert done['status'] == 'error' and 'Studio Channel' in done['error']
    assert 'Other Channel' not in ana.accounts()


def test_nothing_secret_reaches_the_app(servers, ana, ben):
    hub, app = servers
    stored = b''.join(p.read_bytes() for p in app.data.glob('jobs.db*')) + (app.data / 'server.log').read_bytes()
    for secret in (*SECRETS, 'PROVIDERTOKEN', 'clp_'):
        if secret != 'clp_':  # clp_ is also how public client ids start
            assert secret.encode() not in stored
            assert not any(secret in text for text in ana.seen + ben.seen)
    with closing(sqlite3.connect(app.db)) as c:
        keys = [r[0] for r in c.execute('SELECT key_enc FROM social_hub_links')]
    assert keys and all(k.startswith('v1:') and 'clp_' not in k for k in keys)
    assert b'PROVIDERTOKEN' not in b''.join(p.read_bytes() for p in hub.data.glob('jobs.db*'))
    for text in ana.seen:
        assert 'YOUTUBE_CLIENT' not in text and 'TIKTOK_CLIENT' not in text


def _everything(server: Server) -> str:
    with closing(sqlite3.connect(server.db)) as c:
        return '\n'.join(c.iterdump())


def test_deleting_the_clipex_account_erases_its_social_data(servers, ana):
    hub, app = servers
    dora = Person(hub, app, 'dora')
    dora.connect('youtube', 'dorachan')
    dora.connect('youtube', 'acme-manager-dora')  # same channel, independent authorization
    assert 'dorachan' in _everything(hub) and 'dorachan' in _everything(app)
    login = {'email': dora.email, 'password': PASSWORD}
    site = httpx.Client(base_url=hub.url, timeout=60)
    assert site.post('/auth/login', json=login).status_code == 200
    assert site.request('DELETE', '/api/account', json={'password': 'wrong'}).status_code == 401
    assert 'dorachan' in _everything(hub)
    assert site.request('DELETE', '/api/account', json={'password': PASSWORD}).status_code == 200
    assert 'dorachan' not in _everything(hub).lower()
    revoked = [c['form'].get('token', '') for c in hub.calls() if 'revoke' in c['url']]
    assert any(t.endswith('-dorachan') for t in revoked) and any(t.endswith('-acme-manager-dora') for t in revoked) and not any(t.endswith('-acme') for t in revoked)
    assert ana.window.post(f"/api/social/accounts/{next(a['id'] for a in ana.window.get('/api/social/accounts').json()['accounts'] if a['username'] == '@acme')}/refresh").status_code == 200

    # An invalid hosted link immediately purges the local YouTube cache too.
    left=dora.window.get('/api/social/accounts').json()['accounts']
    assert left == []
    assert 'dorachan' not in _everything(app).lower()


def test_disconnecting_signs_out_and_an_outage_is_not_a_disconnect(servers, ana, ben):
    hub, app = servers
    ids = {a['display_name']: a['id'] for a in ana.window.get('/api/social/accounts').json()['accounts']}
    assert ana.window.delete(f'/api/social/accounts/{ids["Acme Channel"]}').status_code == 200
    assert any('revoke' in c['url'] and c['form'].get('token', '').endswith('-acme') for c in hub.calls())
    assert 'Acme Channel' not in ana.accounts()
    with closing(sqlite3.connect(hub.db)) as c:
        assert not c.execute("SELECT 1 FROM social_accounts WHERE platform='youtube' AND username='@acme'").fetchone()

    # Posts keep the customer's own words, and nothing that came from YouTube.
    studio = ids['Studio Channel']
    assert _publish(ana, 'Studio Channel', privacy='private')['status']=='published'
    assert any(p['remote_post_url'] for p in ana.window.get('/api/social/posts').json()['posts'] if p['social_account_id'] == studio)
    assert ana.window.delete(f'/api/social/accounts/{studio}').status_code == 200
    posts = [p for p in ana.window.get('/api/social/posts').json()['posts'] if p['social_account_id'] == studio]
    assert posts and all(p['title'] == 'My clip' and not p['remote_post_id'] and not p['remote_post_url'] for p in posts)
    assert 'yt_video_1' not in _everything(app)
    ids['Studio Channel'] = ana.connect('youtube', 'studio')['id']
    assert ana.accounts()['Studio Channel'] == 'connected'

    # Removing the app's key online signs this app out. It asks to sign in and then works again.
    with closing(sqlite3.connect(hub.db)) as c, c:
        c.execute("UPDATE api_keys SET revoked_at='now' WHERE scopes='[\"social\"]'")
    assert 'Studio Channel' not in ana.accounts()
    ids['Studio Channel']=ana.connect('youtube','studio')['id']
    assert ana.accounts()['Acme TikTok'] == 'connected'

    ben.connect('youtube', 'ben')
    ben_id = next(a['id'] for a in ben.window.get('/api/social/accounts').json()['accounts'] if a['status'] == 'connected')
    assert ben.window.delete(f'/api/social/accounts/{ben_id}').status_code == 200
    assert ben.start('youtube')['authorize_url'].startswith(hub.url)  # last one gone: signed out

    hub.stop()
    assert ana.accounts()['Studio Channel'] == 'connected'
    r = ana.window.delete(f'/api/social/accounts/{ids["Studio Channel"]}')
    assert r.status_code == 503 and 'could not be reached' in r.json()['detail']['message']
    assert ana.accounts()['Studio Channel'] == 'connected'
