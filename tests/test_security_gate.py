"""Regression tests for the local security gate.

Everything is synthetic and offline: temp databases, fake keys, mocked provider transport.
"""
from __future__ import annotations

import logging
import sqlite3
from concurrent.futures import ThreadPoolExecutor
import threading
import time
from contextlib import closing
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from clipper import accounts, api, auth, cloud_script, cloud_video, desktop_serve, social_api, storage, teams

KEY = 'hf_synth_id_990011:synth_secret_val_aabbccddeeff'
MODEL = 'alibaba/happy-wan/text-to-video'
PASSWORD = 'synthetic-password-123'
MP4 = b'\x00\x00\x00\x18ftypmp42' + b'\x00' * 128


# --------------------------------------------------------------------------- #
# paid video requests: one confirmation must never bill twice
# --------------------------------------------------------------------------- #

@pytest.fixture
def vault(tmp_path, monkeypatch):
    # DPAPI itself is covered by test_cloud_video.py; here only job handling matters.
    monkeypatch.setattr(cloud_script, 'available', lambda: True)
    monkeypatch.setattr(cloud_script, 'dpapi_protect', lambda raw, *_: bytes(b ^ 0x5A for b in raw))
    monkeypatch.setattr(cloud_script, 'dpapi_unprotect', lambda raw, *_: bytes(b ^ 0x5A for b in raw))
    db = tmp_path / 'vault.sqlite'
    cloud_video.save_key(db, 'alice', KEY)
    cloud_video.save_key(db, 'bob', KEY)
    return db, tmp_path


def submit(vault, owner='alice', prompt='Lanterns drifting over a harbor'):
    db, root = vault
    return cloud_video.create_job(
        db, root, owner, model_id=MODEL, prompt=prompt, duration_s=5, resolution='720p',
        aspect_ratio='9:16', consent=True, max_estimated_cost_usd=0.5,
    )


def accept(calls):
    def transport(method, path, headers, payload=None):
        calls.append((method, path))
        return {'status': 'queued', 'request_id': f'hf_req_synth_{len(calls):04d}'}
    return transport


def test_a_double_submit_sends_one_paid_request(vault, monkeypatch):
    calls, entered, release = [], threading.Event(), threading.Event()

    def slow(method, path, headers, payload=None):
        calls.append(path)
        entered.set()
        assert release.wait(10)
        return {'status': 'queued', 'request_id': 'hf_req_synth_0001'}

    monkeypatch.setattr(cloud_video, '_request_json', slow)
    result = {}
    first = threading.Thread(target=lambda: result.update(job=submit(vault)))
    first.start()
    try:
        assert entered.wait(10)
        # The request is on record before the provider can bill it.
        pending = cloud_video.list_jobs(vault[0], 'alice')
        assert len(pending) == 1 and pending[0]['status'] == 'queued'
        with pytest.raises(cloud_video.DuplicateSubmission):
            submit(vault)
        # It can be neither canceled nor deleted while the answer is unknown.
        with pytest.raises(cloud_video.VideoCloudError):
            cloud_video.cancel_job(vault[0], pending[0]['id'], 'alice')
        with pytest.raises(cloud_video.VideoCloudError):
            cloud_video.delete_job(vault[0], vault[1], pending[0]['id'], 'alice')
    finally:
        release.set()
        first.join(10)
    assert calls == ['/' + MODEL]
    assert result['job']['id'] == pending[0]['id'] and result['job']['request_id'] == 'hf_req_synth_0001'


def test_an_immediate_repeat_is_refused_but_other_requests_are_not(vault, monkeypatch):
    calls = []
    monkeypatch.setattr(cloud_video, '_request_json', accept(calls))
    submit(vault)
    with pytest.raises(cloud_video.DuplicateSubmission):
        submit(vault)
    submit(vault, prompt='A different prompt')
    submit(vault, owner='bob')
    assert len(calls) == 3
    # A deliberate second take later on is still possible.
    now = time.time()
    monkeypatch.setattr(cloud_video.time, 'time', lambda: now + cloud_video.DUPLICATE_WINDOW + 5)
    submit(vault)
    assert len(calls) == 4


def test_a_lost_reply_stays_on_record_and_blocks_a_blind_retry(vault, monkeypatch):
    class Dropped:
        def __init__(self, *_, **__): pass
        def set_debuglevel(self, _): pass
        def request(self, *_, **__): raise ConnectionResetError('synthetic')
        def close(self): pass

    monkeypatch.setattr(cloud_video.http.client, 'HTTPSConnection', Dropped)
    with pytest.raises(cloud_video.VideoCloudError):
        submit(vault)
    [job] = cloud_video.list_jobs(vault[0], 'alice')
    assert job['status'] == 'failed' and 'may have been billed' in job['error']
    with pytest.raises(cloud_video.DuplicateSubmission):
        submit(vault)
    # Deleting the entry is the user's decision that the request may be sent again.
    calls = []
    monkeypatch.setattr(cloud_video, '_request_json', accept(calls))
    cloud_video.delete_job(vault[0], vault[1], job['id'], 'alice')
    submit(vault)
    assert len(calls) == 1


@pytest.mark.parametrize('code', [401, 402, 422, 429])
def test_a_definite_refusal_leaves_nothing_behind(vault, monkeypatch, code):
    class Response:
        status = code

    class Refused:
        def __init__(self, *_, **__): pass
        def set_debuglevel(self, _): pass
        def request(self, *_, **__): pass
        def getresponse(self): return Response()
        def close(self): pass

    monkeypatch.setattr(cloud_video.http.client, 'HTTPSConnection', Refused)
    for _ in range(2):
        with pytest.raises(cloud_video.VideoCloudError) as caught:
            submit(vault)
        assert not isinstance(caught.value, cloud_video.DuplicateSubmission)
    assert cloud_video.list_jobs(vault[0], 'alice') == []


def test_a_submission_cut_off_by_a_crash_is_reported_as_uncertain(vault, monkeypatch):
    def killed(*_, **__):
        raise KeyboardInterrupt  # not handled: like the process ending mid-request

    monkeypatch.setattr(cloud_video, '_request_json', killed)
    with pytest.raises(KeyboardInterrupt):
        submit(vault)
    [job] = cloud_video.list_jobs(vault[0], 'alice')
    assert cloud_video.poll_job(vault[0], vault[1], job['id'], 'alice')['status'] == 'queued'
    now = time.time()
    monkeypatch.setattr(cloud_video.time, 'time', lambda: now + cloud_video.SUBMIT_TIMEOUT + 5)
    late = cloud_video.poll_job(vault[0], vault[1], job['id'], 'alice')
    assert late['status'] == 'failed' and 'may have been billed' in late['error']


def test_a_network_hiccup_does_not_throw_away_a_paid_video(vault, monkeypatch):
    calls = []
    monkeypatch.setattr(cloud_video, '_request_json', accept(calls))
    job = submit(vault)
    clock = [time.time()]
    monkeypatch.setattr(cloud_video.time, 'time', lambda: clock[0])

    def offline(*_, **__):
        calls.append('poll')
        raise cloud_video.VideoCloudError('Could not reach Higgsfield API.', transient=True)

    monkeypatch.setattr(cloud_video, '_request_json', offline)
    before = len(calls)
    state = cloud_video.poll_job(vault[0], vault[1], job['id'], 'alice')
    assert state['status'] == 'queued' and state['error']
    # The panel polls every 2.5 seconds; a failing provider is not hammered.
    cloud_video.poll_job(vault[0], vault[1], job['id'], 'alice')
    assert len(calls) == before + 1

    clock[0] += cloud_video.POLL_RETRY_AFTER + 1
    monkeypatch.setattr(cloud_video, '_request_json', lambda *_, **__: {
        'status': 'completed', 'video': {'url': 'https://cdn.higgsfield.ai/out.mp4'}})

    def dns_down(*_, **__):
        raise cloud_video.socket.gaierror(11001, 'synthetic')

    monkeypatch.setattr(cloud_video.socket, 'getaddrinfo', dns_down)
    assert cloud_video.poll_job(vault[0], vault[1], job['id'], 'alice')['status'] == 'queued'

    clock[0] += cloud_video.POLL_RETRY_AFTER + 1

    def download(_url, dest):
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(MP4)
        return len(MP4)

    monkeypatch.setattr(cloud_video, '_download_asset', download)
    done = cloud_video.poll_job(vault[0], vault[1], job['id'], 'alice')
    assert done['status'] == 'completed' and done['error'] == '' and done['has_media']


@pytest.mark.parametrize('account', [False, True])
def test_delete_drains_video_download(vault, monkeypatch, account):
    db, root = vault
    monkeypatch.setattr(cloud_video, '_request_json', accept([]))
    job = submit(vault)
    monkeypatch.setattr(cloud_video, '_request_json', lambda *_: {
        'status': 'completed', 'video': {'url': 'https://cdn.higgsfield.ai/out.mp4'}})
    entered, release = threading.Event(), threading.Event()

    def download(_url, dest):
        entered.set()
        assert release.wait(5)
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(MP4)
        return len(MP4)

    monkeypatch.setattr(cloud_video, '_download_asset', download)
    with ThreadPoolExecutor(2) as pool:
        poll = pool.submit(cloud_video.poll_job, db, root, job['id'], 'alice')
        assert entered.wait(5)
        if account:
            deletion = pool.submit(cloud_video.erase_owner_media, db, root, 'alice')
        else:
            deletion = pool.submit(cloud_video.delete_job, db, root, job['id'], 'alice')
        try:
            with pytest.raises(TimeoutError):
                deletion.result(timeout=0.1)
        finally:
            release.set()
        poll.result()
        deletion.result()
    assert not (root / '_cloud_video_jobs' / job['id']).exists()
    assert not cloud_video.list_jobs(db, 'alice')


def test_failed_editor_link_rolls_back_project(vault, monkeypatch):
    db, root = vault
    monkeypatch.setattr(cloud_video, '_request_json', accept([]))
    job = submit(vault)
    video = root / '_cloud_video_jobs' / job['id'] / 'output.mp4'
    video.parent.mkdir(parents=True)
    video.write_bytes(MP4)
    cloud_video._update_job(db, job['id'], 'alice', status='completed', local_video_path=str(video))
    with closing(sqlite3.connect(db)) as c:
        c.execute('CREATE TABLE jobs(id TEXT PRIMARY KEY,status TEXT,error TEXT)')
        c.execute("CREATE TRIGGER fail_link BEFORE UPDATE OF editor_project_id ON native_cloud_video_jobs "
                  "BEGIN SELECT RAISE(ABORT, 'link failure'); END")
        with pytest.raises(sqlite3.IntegrityError, match='link failure'):
            cloud_video.promote_to_editor_project(db, root, job['id'], 'alice')
        assert not c.execute('SELECT id FROM jobs').fetchall()
    assert not list(root.glob('*/source.mp4'))


def test_polling_gives_up_eventually(vault, monkeypatch):
    monkeypatch.setattr(cloud_video, '_request_json', accept([]))
    job = submit(vault)

    def offline(*_, **__):
        raise cloud_video.VideoCloudError('Could not reach Higgsfield API.', transient=True)

    monkeypatch.setattr(cloud_video, '_request_json', offline)
    now = time.time()
    monkeypatch.setattr(cloud_video.time, 'time', lambda: now + cloud_video.POLL_GIVE_UP + 5)
    assert cloud_video.poll_job(vault[0], vault[1], job['id'], 'alice')['status'] == 'failed'


# --------------------------------------------------------------------------- #
# HTTP API
# --------------------------------------------------------------------------- #

@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(api, 'ROOT', tmp_path)
    monkeypatch.setenv('CLIPPER_ENFORCE_ENTITLEMENTS', '0')
    monkeypatch.delenv('CLIPPER_AUTH_RATELIMIT', raising=False)
    monkeypatch.delenv('CLIPPER_EXPOSE_RESET_TOKEN', raising=False)
    auth.auth_rate_limiter.reset()
    yield TestClient(api.app)
    auth.auth_rate_limiter.reset()


def register(client, email='alice@example.test'):
    response = client.post('/auth/register', json={'email': email, 'password': PASSWORD})
    assert response.status_code == 201, response.text
    assert client.post('/auth/login', json={'email': email, 'password': PASSWORD}).status_code == 200
    with closing(accounts.connect(api.db_path())) as c:
        return c.execute('SELECT id FROM accounts WHERE email=?', (email,)).fetchone()['id']


def test_account_deletion_removes_generated_videos(client, tmp_path):
    owner = register(client)
    ids = {'mine': 'a' * 32, 'other': 'b' * 32}
    with closing(cloud_video._connect(api.db_path())) as c, c:
        for name, job_id in ids.items():
            c.execute(
                'INSERT INTO native_cloud_video_jobs(id, owner, provider, model_id, model_label, mode, prompt, duration_s, '
                'resolution, aspect_ratio, estimated_cost_usd, cost_cap_usd, key_revision, request_id, status, error, '
                'local_video_path, editor_project_id, created_at, updated_at) '
                "VALUES(?,?,'higgsfield','m','m','text_to_video','p',5,'720p','9:16',0.1,1,'r','','completed','','','',1,1)",
                (job_id, owner if name == 'mine' else 'someone-else'),
            )
    for job_id in ids.values():
        folder = tmp_path / '_cloud_video_jobs' / job_id
        folder.mkdir(parents=True)
        (folder / 'output.mp4').write_bytes(MP4)
    response = client.request('DELETE', '/api/account', json={'password': PASSWORD})
    assert response.status_code == 200, response.text
    assert not (tmp_path / '_cloud_video_jobs' / ids['mine']).exists()
    assert (tmp_path / '_cloud_video_jobs' / ids['other'] / 'output.mp4').is_file()


def test_forgot_password_does_not_reveal_which_emails_exist(client, monkeypatch):
    register(client)
    sent = []
    monkeypatch.setattr(api.supabase_store, 'send_password_reset', lambda email: sent.append(email) or True)
    known = client.post('/auth/forgot-password', json={'email': 'alice@example.test'})
    unknown = client.post('/auth/forgot-password', json={'email': 'nobody@example.test'})
    assert known.status_code == unknown.status_code == 200
    assert known.json() == unknown.json()
    assert sent == ['alice@example.test']


def test_forgot_password_is_limited(client):
    codes = [client.post('/auth/forgot-password', json={'email': 'nobody@example.test'}).status_code for _ in range(12)]
    assert codes[0] == 200 and codes[-1] == 429


@pytest.mark.parametrize('method,path,field', [
    ('POST', '/auth/change-password', 'current_password'),
    ('DELETE', '/api/account', 'password'),
])
def test_a_stolen_session_cannot_guess_the_password(client, method, path, field):
    register(client)

    def attempt(password):
        body = {field: password}
        if path.endswith('change-password'):
            body['new_password'] = 'another-synthetic-password-1'
        return client.request(method, path, json=body).status_code

    codes = [attempt(f'wrong-guess-{n:04d}') for n in range(12)]
    assert codes[0] == 401 and codes[-1] == 429
    # Once locked, even the right password is refused, so nothing is learned.
    assert attempt(PASSWORD) == 429


def test_rate_limiter_forgets_idle_keys(monkeypatch):
    limiter = auth.AuthRateLimiter()
    clock = [1000.0]
    monkeypatch.setattr(auth.time, 'monotonic', lambda: clock[0])
    for n in range(auth.AuthRateLimiter.MAX_KEYS + 50):
        limiter.record(f'spray-{n}')
    clock[0] += auth.AuthRateLimiter.MAX_AGE + 1
    limiter.record('fresh')
    assert len(limiter._hits) == 1


def test_storage_uploads_are_bounded_and_counted(client, monkeypatch):
    owner = register(client)
    monkeypatch.setattr(storage, 'MAX_BODY_BYTES', 1000)
    signed = client.post('/api/storage/signed-upload', json={'filename': 'a.mp4'}).json()
    assert client.put(signed['upload_url'], content=b'x' * 1001).status_code == 413
    assert client.put(signed['upload_url'], content=b'x' * 500).status_code == 200

    # No declared size: the quota is still checked against what really arrives.
    monkeypatch.setattr(storage, 'user_storage_usage', lambda *_: {'used_bytes': 0, 'quota_bytes': 100, 'quota_gb': 0})
    signed = client.post('/api/storage/signed-upload', json={'filename': 'b.mp4'}).json()
    assert client.put(signed['upload_url'], content=b'x' * 101).status_code in (402, 507)

    upload = client.post('/api/storage/uploads/init', json={'filename': 'c.mp4'}).json()['upload_id']
    part = f'/api/storage/uploads/{upload}/parts/'
    assert client.put(part + '1', content=b'x' * 1001).status_code == 413
    assert client.put(part + '1', content=b'x' * 60).status_code == 200
    assert client.put(part + '1', content=b'x' * 60).status_code == 200  # replaces, does not add
    assert client.put(part + '2', content=b'x' * 60).status_code in (402, 507)
    assert storage.verify_token(signed['upload_url'].rsplit('/', 1)[1])['owner'] == owner


# --------------------------------------------------------------------------- #
# team ownership
# --------------------------------------------------------------------------- #

@pytest.fixture
def team(client):
    """A team with an owner, an admin and an editor; `login` switches the session."""
    ids = {name: register(client, f'{name}@example.test') for name in ('admin', 'editor', 'owner')}
    team_id = client.post('/api/teams', json={'name': 'Synthetic team'}).json()['id']
    for name in ('admin', 'editor'):
        added = client.post(f'/api/teams/{team_id}/members', json={'email': f'{name}@example.test', 'role': name})
        assert added.status_code == 201, added.text

    def login(name):
        response = client.post('/auth/login', json={'email': f'{name}@example.test', 'password': PASSWORD})
        assert response.status_code == 200, response.text

    return team_id, ids, login


def team_members(client, team_id):
    response = client.get(f'/api/teams/{team_id}/members')
    assert response.status_code == 200, response.text
    return {m['account_id']: m for m in response.json()['members']}


@pytest.mark.parametrize('actor', ['admin', 'owner'])
@pytest.mark.parametrize('email', ['owner@example.test', '  OWNER@Example.Test '])
def test_inviting_the_owner_again_cannot_demote_them(client, team, actor, email):
    team_id, ids, login = team
    login(actor)
    for role in ('viewer', 'editor', 'admin'):
        response = client.post(f'/api/teams/{team_id}/members', json={'email': email, 'role': role})
        assert response.status_code == 422, response.text
    assert team_members(client, team_id)[ids['owner']]['role'] == 'owner'
    logs = client.get(f'/api/teams/{team_id}/audit-logs').json()['logs']
    assert not [e for e in logs if e['details'].get('email') == 'owner@example.test']


def test_an_admin_cannot_take_over_by_demoting_then_removing_the_owner(client, team):
    team_id, ids, login = team
    login('admin')
    client.post(f'/api/teams/{team_id}/members', json={'email': 'owner@example.test', 'role': 'viewer'})
    member_id = team_members(client, team_id)[ids['owner']]['id']
    assert client.delete(f'/api/teams/{team_id}/members/{member_id}').status_code == 422
    assert team_members(client, team_id)[ids['owner']]['role'] == 'owner'


def test_only_an_owner_can_remove_a_co_owner(client, team):
    team_id, ids, login = team
    # No endpoint creates a second owner, but the sole-owner check allows for one.
    with closing(teams.connect(api.db_path())) as c, c:
        c.execute("UPDATE team_members SET role='owner' WHERE team_id=? AND account_id=?", (team_id, ids['editor']))
    login('admin')
    members = team_members(client, team_id)
    assert client.delete(f"/api/teams/{team_id}/members/{members[ids['owner']]['id']}").status_code == 422
    assert ids['owner'] in team_members(client, team_id)
    login('owner')
    assert client.delete(f"/api/teams/{team_id}/members/{members[ids['editor']]['id']}").status_code == 200
    # The last owner stays.
    assert client.delete(f"/api/teams/{team_id}/members/{members[ids['owner']]['id']}").status_code == 422


def test_other_members_can_still_be_changed_and_removed(client, team):
    team_id, ids, login = team
    login('admin')
    changed = client.post(f'/api/teams/{team_id}/members', json={'email': 'editor@example.test', 'role': 'viewer'})
    assert changed.status_code == 201
    member = team_members(client, team_id)[ids['editor']]
    assert member['role'] == 'viewer'
    assert client.delete(f"/api/teams/{team_id}/members/{member['id']}").status_code == 200
    assert ids['editor'] not in team_members(client, team_id)


# --------------------------------------------------------------------------- #
# packaged desktop engine
# --------------------------------------------------------------------------- #

def test_desktop_engine_refuses_other_host_names(client):
    guarded = TestClient(desktop_serve.LoopbackHostOnly(api.app), base_url='http://127.0.0.1:17845')
    assert guarded.get('/health').status_code == 200
    assert guarded.get('/health', headers={'host': 'localhost:17845'}).status_code == 200
    for host in ('rebind.attacker.test:17845', '127.0.0.1.attacker.test', 'localhost@attacker.test', ''):
        assert guarded.get('/health', headers={'host': host}).status_code == 403, host
    # DNS rebinding: the page's own origin matches its host, which the origin check alone accepts.
    rebound = {'host': 'rebind.attacker.test:17845', 'origin': 'http://rebind.attacker.test:17845'}
    body = {'email': 'mallory@example.test', 'password': PASSWORD}
    assert guarded.post('/auth/register', json=body, headers=rebound).status_code == 403


def test_access_log_hides_signed_url_tokens():
    signed = storage._sign_token({'op': 'get', 'exp': 1})
    for prefix in ('/api/storage/download/', '/api/storage/upload/', '/api/social/media/'):
        record = logging.LogRecord('uvicorn.access', logging.INFO, '', 0, '%s - "%s %s HTTP/%s" %d',
                                   ('127.0.0.1:1', 'GET', prefix + signed, '1.1', 200), None)
        assert social_api._OAuthCallbackAccessFilter().filter(record)
        assert signed not in record.getMessage() and prefix in record.getMessage()


# --------------------------------------------------------------------------- #
# build contexts
# --------------------------------------------------------------------------- #

def test_secret_files_stay_out_of_git_and_docker_images():
    root = Path(__file__).resolve().parents[1]
    docker = (root / '.dockerignore').read_text(encoding='utf-8').split()
    git = (root / '.gitignore').read_text(encoding='utf-8').split()
    # A bare ".env" in .dockerignore matches the context root only, not web/.env.local.
    assert {'**/.env', '**/.env.*'} <= set(docker)
    assert '.env*' in git


def test_accounts_module_keeps_reset_tokens_hashed(tmp_path):
    db = tmp_path / 'jobs.db'
    accounts.register(db, 'alice@example.test', PASSWORD)
    raw = accounts.create_password_reset(db, 'alice@example.test')
    with closing(accounts.connect(db)) as c:
        stored = [row[0] for row in c.execute('SELECT token_hash FROM password_reset_tokens')]
    assert raw and raw not in stored
