"""Local synthetic role and catalog regressions: no actual provider/network/media rendering."""
from contextlib import closing
from datetime import datetime, timedelta, timezone
import json
from unittest.mock import Mock
import uuid

import pytest
from fastapi.testclient import TestClient
from clipper import accounts, api, catalog, publishing, teams

@pytest.fixture
def project(tmp_path, monkeypatch):
    monkeypatch.setattr(api, 'ROOT', tmp_path)
    monkeypatch.setenv('CLIPPER_ENFORCE_ENTITLEMENTS', '0')
    monkeypatch.setenv('CLIPPER_AUTH_RATELIMIT', '0')
    monkeypatch.setenv('CLIPPER_FREE_MODE', '1')
    clients = {}
    aids = {}
    for role in ('owner', 'editor', 'viewer', 'outsider'):
        email = f'{role}@unit.example'
        aid = accounts.register(api.db_path(), email, 'UnitTestPassword123!')
        aids[role] = aid
        c = TestClient(api.app)
        c.cookies.set('clipper_session', accounts.create_session(api.db_path(), aid))
        clients[role] = c
    team = teams.create_team(api.db_path(), aids['owner'], 'Test team')['id']
    with closing(teams.connect(api.db_path())) as c, c:
        for role in ('editor', 'viewer'):
            c.execute('INSERT INTO team_members VALUES(?,?,?,?,?)', (uuid.uuid4().hex, team, aids[role], role, datetime.now(timezone.utc).isoformat()))
    pid=uuid.uuid4().hex
    folder=tmp_path/pid; folder.mkdir()
    (folder/'manifest.json').write_text(json.dumps([{'start':0,'end':4,'words':[{'text':'privatesyntheticword','start':0,'end':2}]}]))
    (folder/'source.mp4').write_bytes(b'synthetic')
    (folder/'clip-1.mp4').write_bytes(b'synthetic')
    with closing(api.db()) as c,c:
        c.execute('INSERT INTO jobs(id,status,owner,team_id) VALUES(?,?,?,?)',(pid,'complete',aids['owner'],team))
    try:
        yield pid,folder,team,aids,clients
    finally:
        for client in clients.values(): client.close()


def test_read_only_viewer_cannot_mutate_project(project, monkeypatch):
    pid,folder,team,aids,clients=project
    clip=f'/projects/{pid}/clips/1'
    cases=[('PUT',clip+'/captions',{'segments':[{'start':0,'end':1,'text':'synthetic edit'}]}),
           ('POST',clip+'/thumbnails',{}),('POST',clip+'/enhance-speech',{}),
           ('POST',f'/projects/{pid}/produce',{'render':False}),
           ('POST',f'/projects/{pid}/reference-style',{'clip_index':1}),
           ('POST',clip+'/publishing',{'platform':'youtube','made_for_kids':False,'caption':'test','scheduled_at':(datetime.now(timezone.utc)+timedelta(days=1)).isoformat()})]
    helpers=[(api.thumbnails,'generate_thumbnails'),(api.audio_ops,'enhance_clip_speech'),(api.producer,'build_producer_plan'),(api.producer,'extract_reference_style'),(api,'plan_create')]
    mocks=[]
    for obj,name in helpers:
        mock=Mock(side_effect=AssertionError('unauthorized side effect'))
        monkeypatch.setattr(obj,name,mock);mocks.append(mock)
    before={p.name:p.read_bytes() for p in folder.iterdir()}
    for role,status in [('viewer',403),('outsider',403)]:
        for method,path,payload in cases:
            r=clients[role].request(method,path,json=payload)
            assert r.status_code==status,(role,path,r.status_code,r.text)
    assert {p.name:p.read_bytes() for p in folder.iterdir()}==before
    for mock in mocks: mock.assert_not_called()
    assert clients['viewer'].get(clip+'/download').status_code==200
    assert clients['viewer'].get(clip+'/captions.srt').status_code==200
    for role in ('owner','editor'):
        r=clients[role].put(clip+'/captions',json=cases[0][2]); assert r.status_code==200,r.text
    assert (folder/'captions-1.json').exists()
    assert catalog.search_catalog(api.db_path(),api.ROOT,aids['editor'],q='synthetic')==[]
    assert catalog.search_catalog(api.db_path(),api.ROOT,aids['owner'],q='synthetic')


def test_stale_catalog_rows_fail_closed_and_reindex(project):
    pid,folder,team,aids,clients=project
    db=api.db_path()
    assert catalog.index_project(db,api.ROOT,pid,aids['owner'])>0
    # Simulate previously mis-owned derived rows, not any real user data.
    with closing(catalog.connect(db)) as c,c:
        c.execute('UPDATE catalog_entries SET owner=? WHERE project_id=?',(aids['viewer'],pid))
        c.execute('UPDATE catalog_index SET owner=? WHERE project_id=?',(aids['viewer'],pid))
    assert catalog.search_catalog(db,api.ROOT,aids['viewer'],q='privatesyntheticword')==[]
    assert catalog.search_catalog(db,api.ROOT,aids['viewer'])==[]
    with closing(teams.connect(db)) as c,c:
        c.execute('DELETE FROM team_members WHERE team_id=? AND account_id=?',(team,aids['viewer']))
    assert catalog.search_catalog(db,api.ROOT,aids['viewer'],q='privatesyntheticword')==[]
    assert catalog.index_project(db,api.ROOT,pid,aids['viewer'])==0
    assert catalog.search_catalog(db,api.ROOT,aids['owner'],q='privatesyntheticword')
    with closing(catalog.connect(db)) as c:
        assert {r[0] for r in c.execute('SELECT owner FROM catalog_entries WHERE project_id=?',(pid,))}=={aids['owner']}
    with closing(api.db()) as c,c:
        c.execute('DELETE FROM jobs WHERE id=?',(pid,))
    assert catalog.search_catalog(db,api.ROOT,aids['owner'])==[]


def test_publish_requires_current_write_role(project,monkeypatch):
    pid,folder,team,aids,clients=project
    schedule=(datetime.now(timezone.utc)+timedelta(days=1)).isoformat()
    payload={'platform':'youtube','made_for_kids':False,'caption':'synthetic','scheduled_at':schedule}
    result=clients['editor'].post(f'/projects/{pid}/clips/1/publishing',json=payload)
    assert result.status_code==201,result.text
    plan=result.json()['id']
    with closing(teams.connect(api.db_path())) as c,c:
        c.execute("UPDATE team_members SET role='viewer' WHERE team_id=? AND account_id=?",(team,aids['editor']))
    dispatch=Mock(side_effect=AssertionError('unauthorized dispatch'))
    bundle=Mock(side_effect=AssertionError('unauthorized bundle'))
    monkeypatch.setattr(publishing,'dispatch_now',dispatch)
    monkeypatch.setattr(publishing,'build_publishing_bundle',bundle)
    for path,method in [('dispatch-now','POST'),('bundle','GET')]:
        r=clients['editor'].request(method,f'/publishing/{plan}/{path}')
        assert r.status_code==403,r.text
    dispatch.assert_not_called();bundle.assert_not_called()
    assert clients['editor'].delete(f'/publishing/{plan}').status_code==200


def test_writers_keep_access_to_project_actions(project,monkeypatch):
    pid,folder,team,aids,clients=project
    monkeypatch.setattr(api.thumbnails,'generate_thumbnails',Mock(return_value=[{'id':'synthetic'}]))
    monkeypatch.setattr(api.audio_ops,'enhance_clip_speech',Mock(return_value={'filter_chain':'synthetic','duration':1,'before':{},'after':{}}))
    monkeypatch.setattr(api.producer,'build_producer_plan',Mock(return_value={'items':[]}))
    monkeypatch.setattr(api.producer,'extract_reference_style',Mock(return_value={'fixture':True}))
    clip=f'/projects/{pid}/clips/1'
    for role in ('owner','editor'):
        for path,body,status in [(clip+'/thumbnails',{},201),(clip+'/enhance-speech',{},200),(f'/projects/{pid}/produce',{'render':False},200),(f'/projects/{pid}/reference-style',{'clip_index':1},200)]:
            r=clients[role].post(path,json=body)
            assert r.status_code==status,(role,path,r.text)
    assert (folder/'producer_plan.json').exists()
    assert (folder/'reference_style.json').exists()


def test_empty_catalog_fails_closed(tmp_path):
    assert catalog.search_catalog(tmp_path/'new.db',tmp_path,'new-account')==[]
    assert catalog.search_catalog(tmp_path/'new.db',tmp_path,'new-account',q='test')==[]
