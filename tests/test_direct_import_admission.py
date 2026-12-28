"""Synthetic regressions for bounded, disk-safe direct imports."""
import json
import threading
from contextlib import closing
from pathlib import Path
from types import SimpleNamespace
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from clipper import api, auth, ingestion, queue_worker
from test_ytdlp_finder import Response, transport

LINK='https://files.example.test/owned.mp4'
HEAD=b'1234ftypmp42' + b'x'*52


@pytest.fixture
def studio(tmp_path, monkeypatch):
    root=tmp_path/'project-data'
    root.mkdir()
    monkeypatch.setattr(api,'ROOT',root)
    monkeypatch.setenv('CLIPPER_DATA',str(root))
    monkeypatch.setenv('CLIPPER_FREE_MODE','1')
    monkeypatch.setenv('CLIPPER_ENFORCE_ENTITLEMENTS','0')
    monkeypatch.setenv('CLIPPER_AUTH_RATELIMIT','0')
    monkeypatch.setattr(api.pool,'submit',lambda *a,**k:None)
    auth.auth_rate_limiter.reset()
    clients=[]
    for identity in ('owner','other'):
        client=TestClient(api.app)
        creds={'email':f'bounded-{identity}@example.test','password':'Synthetic-bounded-test-password'}
        assert client.post('/auth/register',json=creds).status_code==201
        assert client.post('/auth/login',json=creds).status_code==200
        clients.append(client)
    return root,*clients


def fake_file(url,temp):
    file=Path(temp)/'verified.mp4'
    file.write_bytes(HEAD)
    probe={'available':True,'valid':True,'duration':2.0,'width':64,'height':48,'has_audio':False}
    return file,{'url':url,'duration':2.0,'probe':probe,'import_kind':ingestion.DIRECT_IMPORT_KIND}


def assert_no_stage(root):
    assert not list(root.glob('.direct-import-*'))
    assert not ingestion._DIRECT_IMPORT_OWNERS


def test_both_routes_share_nonblocking_gate_through_enqueue_and_cleanup(studio,monkeypatch):
    root,owner,other=studio
    ready=threading.Event()
    release=threading.Event()
    seen=[]
    def download(url,folder):
        assert Path(folder).parent==root
        assert Path(folder).name.startswith('.direct-import-')
        seen.append(folder)
        # Hold a staged file during the final queue check, not just HTTP.
        return fake_file(url,folder)
    actual_enqueue=api._enqueue_project
    def hold(*a,**k):
        ready.set()
        assert release.wait(5)
        return actual_enqueue(*a,**k)
    monkeypatch.setattr(ingestion,'download_remote_media',download)
    monkeypatch.setattr(api,'_enqueue_project',hold)
    same=TestClient(api.app,cookies=dict(owner.cookies))
    anonymous=TestClient(api.app)
    with ThreadPoolExecutor(1) as pool:
        future=pool.submit(owner.post,'/projects/import-url',json={'url':LINK})
        try:
            assert ready.wait(5)
            assert anonymous.post('/projects/import-url',json={'url':LINK}).status_code==401
            a=same.post('/projects',data={'url':LINK})
            assert a.status_code==429 and 'already have' in a.text
            b=other.post('/projects/import-url',json={'url':LINK})
            assert b.status_code==429 and 'busy' in b.text
            assert len(seen)==1 and seen[0].is_dir()
        finally:
            release.set()
        res=future.result(timeout=5)
        assert res.status_code==202, res.text
    assert (root/res.json()['id']/'source.mp4').read_bytes()==HEAD
    assert_no_stage(root)
    assert other.post('/projects',data={'url':LINK}).status_code==202
    assert_no_stage(root)


def test_admission_released_on_preflight_and_enqueue_failure(studio,monkeypatch):
    root,owner,other=studio
    monkeypatch.setattr(ingestion,'download_remote_media',lambda *a,**k: pytest.fail('must not fetch on low disk'))
    with monkeypatch.context() as m:
        m.setattr(ingestion.shutil,'disk_usage',lambda _:SimpleNamespace(free=0))
        assert owner.post('/projects/import-url',json={'url':LINK}).status_code==507
        assert owner.post('/projects',data={'url':LINK}).status_code==507
    assert_no_stage(root)
    monkeypatch.setattr(ingestion,'download_remote_media',fake_file)
    with monkeypatch.context() as m:
        from fastapi import HTTPException
        def fail(*a,**k): raise HTTPException(429,'queue filled while downloading')
        m.setattr(api,'_enqueue_project',fail)
        assert other.post('/projects/import-url',json={'url':LINK}).status_code==429
    assert_no_stage(root)
    assert other.post('/projects/import-url',json={'url':LINK}).status_code==202
    assert_no_stage(root)


def test_full_processing_queue_preflight_does_not_download(studio,monkeypatch):
    root,owner,other=studio
    monkeypatch.setattr(ingestion,'download_remote_media',lambda *a,**k: pytest.fail('queue full, do not fetch'))
    with closing(api.db()) as c,c:
        aid=c.execute('SELECT id FROM accounts WHERE email=?',('bounded-owner@example.test',)).fetchone()[0]
        for i in range(2):
            c.execute("INSERT INTO jobs(id,status,owner) VALUES(?, 'queued', ?)",(str(i), aid))
    assert owner.post('/projects/import-url',json={'url':LINK}).status_code==429
    assert owner.post('/projects',data={'url':LINK}).status_code==429
    assert_no_stage(root)


def test_known_length_requires_staging_and_processing_before_body(tmp_path,monkeypatch):
    class NoRead(Response):
        def read1(self,*a):
            pytest.fail('known excessive length must be rejected before media reads')
    # 512 MiB + 3x 100-byte payload required; this is one byte below.
    monkeypatch.setattr(ingestion.shutil,'disk_usage',lambda _:SimpleNamespace(free=ingestion.PROCESSING_HEADROOM+299))
    response=NoRead(HEAD,status=200,**{'Content-Type':'video/mp4','Content-Length':'100'})
    calls=transport(monkeypatch,{LINK:response})
    with pytest.raises(ingestion.DirectImportSpace):
        ingestion.download_remote_media(LINK,tmp_path)
    assert calls==[LINK] and response.closed and not list(tmp_path.iterdir())


def test_disk_drop_mid_stream_cleans_partial(tmp_path,monkeypatch):
    free=[ingestion.PROCESSING_HEADROOM+1000000]
    class DropDisk(Response):
        def read1(self,size):
            block=super().read1(size)
            if self.tell()>64: free[0]=ingestion.PROCESSING_HEADROOM
            return block
    monkeypatch.setattr(ingestion.shutil,'disk_usage',lambda _:SimpleNamespace(free=free[0]))
    r=DropDisk(HEAD+b'x'*4096,**{'Content-Type':'video/mp4'})
    calls=transport(monkeypatch,{LINK:r})
    with pytest.raises(ingestion.DirectImportSpace):
        ingestion.download_remote_media(LINK,tmp_path)
    assert calls==[LINK] and r.closed and not list(tmp_path.iterdir())


def test_disk_drop_on_redirect_never_fetches_next_hop(tmp_path,monkeypatch):
    free=[ingestion.PROCESSING_HEADROOM+1000]
    final='https://other.example.test/owned.mp4'
    class Redirect(Response):
        def getheader(self,name):
            value=super().getheader(name)
            if name=='Location': free[0]=0
            return value
    monkeypatch.setattr(ingestion.shutil,'disk_usage',lambda _:SimpleNamespace(free=free[0]))
    calls=transport(monkeypatch,{LINK:Redirect(status=302,Location=final)})
    with pytest.raises(ingestion.DirectImportSpace):
        ingestion.download_remote_media(LINK,tmp_path)
    assert calls==[LINK] and not list(tmp_path.iterdir())


def test_timeout_and_unknown_length_overflow_leave_no_files(tmp_path,monkeypatch):
    with monkeypatch.context() as m:
        m.setattr(ingestion,'DOWNLOAD_TIMEOUT_S',0)
        calls=transport(m,{})
        with pytest.raises(ingestion.MediaPolicyError,match='timed out'):
            ingestion.download_remote_media(LINK,tmp_path)
        assert calls==[]
    with monkeypatch.context() as m:
        m.setattr(ingestion,'max_upload_bytes',lambda:128)
        calls=transport(m,{LINK:Response(HEAD+b'x'*300,**{'Content-Type':'video/mp4'})})
        with pytest.raises(ingestion.MediaPolicyError,match='file size'):
            ingestion.download_remote_media(LINK,tmp_path)
        assert calls==[LINK]
    assert not list(tmp_path.iterdir())


def test_retry_invalid_or_private_saved_url_pauses_without_refetch(studio,monkeypatch):
    root,owner,other=studio
    monkeypatch.setattr(ingestion,'download_remote_media',fake_file)
    res=owner.post('/projects/import-url',json={'url':LINK})
    assert res.status_code==202,res.text
    pid=res.json()['id']
    req=root/pid/'request.json'
    payload=json.loads(req.read_text())
    payload['source_url']='http://127.0.0.1/private.mp4'
    req.write_text(json.dumps(payload))
    monkeypatch.setattr(ingestion,'download_remote_media',lambda *a,**k:pytest.fail('must not refetch'))
    assert owner.post(f'/api/jobs/{pid}/retry').status_code==422
    assert queue_worker.get_job(api.db_path(),pid)['status']=='needs_source'
    assert (root/pid/'source.mp4').read_bytes()==HEAD
    assert other.post(f'/api/jobs/{pid}/retry').status_code==403


def test_legacy_missing_verified_file_never_starts_remote_fetch(studio,monkeypatch):
    root,owner,other=studio
    monkeypatch.setattr(ingestion,'download_remote_media',fake_file)
    res=owner.post('/projects/import-url',json={'url':LINK})
    assert res.status_code==202,res.text
    pid=res.json()['id']
    (root/pid/'source.mp4').unlink()
    monkeypatch.setattr(ingestion,'download_remote_media',lambda *a,**k:pytest.fail('must not refetch'))
    api.process(pid,None,'',job_id=pid)
    assert owner.get(f'/projects/{pid}').json()['status']=='needs_source'
    assert queue_worker.get_job(api.db_path(),pid)['status']=='needs_source'
    assert_no_stage(root)

def test_atomic_enqueue_refuses_when_other_work_fills_queue_during_transfer(studio,monkeypatch):
    root,owner,_=studio
    def raced_download(url,temp):
        result=fake_file(url,temp)
        with closing(api.db()) as c,c:
            aid=c.execute('SELECT id FROM accounts WHERE email=?',('bounded-owner@example.test',)).fetchone()[0]
            for i in range(2):
                c.execute("INSERT INTO jobs(id,status,owner) VALUES(?, 'queued', ?)",(str(i), aid))
        return result
    monkeypatch.setattr(ingestion,'download_remote_media',raced_download)
    res=owner.post('/projects/import-url',json={'url':LINK})
    assert res.status_code==429,res.text
    # The atomic enqueue refused late and removed the staged source/new project.
    assert_no_stage(root)
    assert not [p for p in root.iterdir() if p.is_dir() and len(p.name)==32]
    assert owner.get('/auth/me').json()['used']==0


def test_transfer_deadline_expires_during_body_and_removes_partial(tmp_path,monkeypatch):
    time_now=[0.0]
    monkeypatch.setattr(ingestion,'time',SimpleNamespace(monotonic=lambda:time_now[0]))
    class SlowBody(Response):
        def read1(self,size):
            block=super().read1(size)
            if self.tell()>64:
                time_now[0]=ingestion.DOWNLOAD_TIMEOUT_S+1
            return block
    r=SlowBody(HEAD+b'x'*4096,**{'Content-Type':'video/mp4'})
    calls=transport(monkeypatch,{LINK:r})
    with pytest.raises(ingestion.MediaPolicyError,match='timed out'):
        ingestion.download_remote_media(LINK,tmp_path)
    assert calls==[LINK] and r.closed and not list(tmp_path.iterdir())
