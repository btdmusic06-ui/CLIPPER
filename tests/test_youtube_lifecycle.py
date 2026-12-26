from contextlib import closing
from datetime import datetime,timedelta,timezone
import json
from urllib.parse import parse_qs
import httpx
import pytest
from cryptography.fernet import Fernet
from clipper import social, social_crypto, social_providers, youtube_lifecycle as life

NOW=datetime(2026,12,26,17,0,tzinfo=timezone.utc)
YT_SCOPES=['https://www.googleapis.com/auth/youtube.upload','https://www.googleapis.com/auth/youtube.readonly']

@pytest.fixture
def env(tmp_path,monkeypatch):
    monkeypatch.setenv('CLIPPER_TOKEN_ENCRYPTION_KEY',Fernet.generate_key().decode())
    monkeypatch.setenv('YOUTUBE_CLIENT_ID','synthetic-test-client')
    monkeypatch.setenv('YOUTUBE_CLIENT_SECRET','synthetic-test-secret')
    monkeypatch.setattr(social,'_utc_now',lambda:NOW)
    return tmp_path/'jobs.db'

def conn(db,cid,owner='owner-a',channel='UC-shared',refresh='r-a',age=0,platform='youtube',hub=None):
    stamp=social._utc_iso(NOW-timedelta(days=age)); token=social_crypto.encrypt_secret('access-'+refresh,db) if refresh else None
    with closing(social.connect(db)) as c,c:
        c.execute('''INSERT INTO social_accounts(id,owner,platform,platform_account_id,username,display_name,avatar_url,
                   access_token_enc,refresh_token_enc,token_expires_at,scopes_json,status,metadata_json,connected_at,updated_at,hub_connection_id,youtube_validated_at)
                   VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',(cid,owner,platform,channel,'provider-name-'+cid,'provider-name-'+cid,'https://avatar.test/'+cid,
                   token,social_crypto.encrypt_secret(refresh,db) if refresh else None,social._utc_iso(NOW+timedelta(hours=1)),json.dumps(YT_SCOPES),'connected',json.dumps({'channel_id':channel}),stamp,stamp,hub,stamp))

def post(db,pid,cid,owner='owner-a',age=0,platform='youtube',status='published'):
    stamp=social._utc_iso(NOW-timedelta(days=age))
    with closing(social.connect(db)) as c,c:
        c.execute('''INSERT INTO social_posts(id,owner,social_account_id,platform,project_id,clip_index,title,status,
                   remote_post_id,remote_post_url,analytics_json,analytics_fetched_at,published_at,created_at,updated_at,youtube_api_fetched_at,platform_options_json)
                   VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',(pid,owner,cid,platform,'local-media',1,'My own title',status,'video-'+pid,'https://www.youtube.com/watch?v=video-'+pid,
                   json.dumps({'supported':True,'views':19,'likes':3}),stamp,stamp,stamp,stamp,stamp,json.dumps({'made_for_kids':False})))
        c.execute('INSERT INTO social_publish_attempts(id,post_id,owner,attempt_number,status,remote_id,error,started_at,finished_at) VALUES(?,?,?,?,?,?,?,?,?)',('attempt-'+pid,pid,owner,1,status,'video-'+pid,'provider-error-'+pid,stamp,stamp))

def raw(db,query,args=()):
    with closing(social.connect(db)) as c: return [dict(r) for r in c.execute(query,args)]

def mocked(handler):return httpx.Client(transport=httpx.MockTransport(handler))

def test_exact_revoke_distinct_grants_same_channel_preserved(env):
    conn(env,'a');conn(env,'b','owner-b',refresh='r-b');conn(env,'same','owner-c',refresh='r-a');conn(env,'t','owner-a',refresh='tt',platform='tiktok')
    for pid,cid,owner,platform in [('pa','a','owner-a','youtube'),('pb','b','owner-b','youtube'),('pc','same','owner-c','youtube'),('pt','t','owner-a','tiktok')]:post(env,pid,cid,owner,platform=platform)
    calls=[]
    def handle(req):
        calls.append(parse_qs(req.read().decode())['token'][0]);return httpx.Response(200)
    with mocked(handle) as h: out=social.disconnect_connection(env,'owner-a','a',http_client=h)
    assert out['revoked_upstream'] and not out['revocation_pending'] and calls==['r-a']
    assert {r['id'] for r in raw(env,'SELECT id FROM social_accounts')}=={'b','t'}
    rows={r['id']:r for r in raw(env,'SELECT * FROM social_posts')}
    assert rows['pa']['remote_post_id'] is None and rows['pc']['analytics_json'] is None
    assert rows['pa']['title']=='My own title' and rows['pa']['project_id']=='local-media' and rows['pa']['status']=='published'
    assert rows['pb']['remote_post_id']=='video-pb' and rows['pt']['remote_post_id']=='video-pt'
    assert not raw(env,'SELECT * FROM youtube_revoke_queue')

def test_revoke_outage_retry_and_seven_day_vault_limit(env,monkeypatch):
    conn(env,'a');post(env,'pa','a');calls=[]
    def outage(req): calls.append(req.url.path);return httpx.Response(503)
    with mocked(outage) as h: out=social.disconnect_connection(env,'owner-a','a',http_client=h)
    assert out['revocation_pending'] and not out['revoked_upstream'];assert social._get_connection_row(env,'owner-a','a') is None
    q=raw(env,'SELECT * FROM youtube_revoke_queue')[0];assert q['token_enc'].startswith('v1:') and 'r-a' not in q['token_enc']
    assert q['attempts']==1 and q['expires_at']==social._utc_iso(NOW+timedelta(days=7))
    monkeypatch.setattr(social,'_utc_now',lambda:NOW+timedelta(hours=5))
    with mocked(lambda req:httpx.Response(200)) as h: life.sweep(env,http_client=h)
    assert not raw(env,'SELECT * FROM youtube_revoke_queue')
    conn(env,'two',refresh='r-two')
    with mocked(outage) as h: social.disconnect_connection(env,'owner-a','two',http_client=h)
    monkeypatch.setattr(social,'_utc_now',lambda:NOW+timedelta(days=8))
    with mocked(lambda req:pytest.fail('expired token must not be sent')) as h:life.sweep(env,http_client=h)
    assert not raw(env,'SELECT * FROM youtube_revoke_queue')

def test_periodic_refresh_validates_and_updates_profile(env):
    conn(env,'a',age=2);calls=[]
    def provider(req):
        calls.append(req.url.path)
        if req.url.path=='/token': return httpx.Response(200,json={'access_token':'fresh','expires_in':3600})
        if req.url.path=='/youtube/v3/channels':return httpx.Response(200,json={'items':[{'id':'UC-shared','snippet':{'title':'Updated channel','customUrl':'@updated'}}]})
        pytest.fail('unexpected endpoint')
    with mocked(provider) as h:life.sweep(env,http_client=h)
    r=raw(env,'SELECT * FROM social_accounts')[0]
    assert r['display_name']=='Updated channel' and r['youtube_validated_at']==social._utc_iso(NOW)
    assert r['youtube_next_check_at']==social._utc_iso(NOW+timedelta(days=1))
    assert calls==['/token','/youtube/v3/channels']

def test_provider_revocation_purges_only_owner_data(env):
    conn(env,'a',age=2);conn(env,'b','owner-b',refresh='r-b');post(env,'pa','a');post(env,'pb','b','owner-b');
    with mocked(lambda req:httpx.Response(400,json={'error':'invalid_grant','error_description':'Token has been expired or revoked.'})) as h:
        life.sweep(env,http_client=h,limit=1)
    assert not social._get_connection_row(env,'owner-a','a')
    assert social._get_connection_row(env,'owner-b','b')
    assert social.get_post(env,'owner-a','pa')['remote_post_id'] is None
    assert social.get_post(env,'owner-b','pb')['analytics']['views']==19

def test_transient_outage_preserves_fresh_but_blocks_use_and_expires_old(env,monkeypatch):
    conn(env,'a',age=2);post(env,'pa','a');conn(env,'old','owner-b',age=30,refresh='r-old');post(env,'po','old','owner-b',age=30)
    with mocked(lambda req:httpx.Response(503)) as h:
        with pytest.raises(social_providers.SocialProviderError):social.ensure_valid_access_token(env,'owner-a','a',http_client=h)
        life.sweep(env,http_client=h)
    assert social._get_connection_row(env,'owner-a','a') and not social._get_connection_row(env,'owner-b','old')
    assert not social.get_post(env,'owner-b','po')['remote_post_id']

def test_ttl_removes_remote_api_data_and_stats_but_not_project(env):
    conn(env,'a');post(env,'expired','a',age=30);post(env,'fresh','a',age=1);post(env,'other','a',age=90,platform='tiktok')
    with closing(social.connect(env)) as c,c:
        c.execute("UPDATE social_posts SET analytics_fetched_at=? WHERE id='fresh'",(social._utc_iso(NOW-timedelta(days=30)),))
    result={r['id']:r for r in social.list_posts(env,'owner-a')}
    assert result['expired']['remote_post_id'] is None and result['expired']['title']=='My own title'
    assert result['expired']['status']=='published' and result['expired']['project_id']=='local-media'
    assert result['fresh']['remote_post_id']=='video-fresh' and result['fresh']['analytics'] is None
    assert result['other']['analytics']['views']==19
    assert raw(env,"SELECT remote_id,error FROM social_publish_attempts WHERE post_id='expired'")==[{'remote_id':None,'error':None}]

def test_per_video_api_counts_only_no_fake_zero_or_aggregate(env):
    conn(env,'a');post(env,'pa','a');post(env,'t','a',platform='tiktok')
    with mocked(lambda req:httpx.Response(200,json={'items':[{'id':'video-pa','statistics':{'viewCount':'7'}}]})) as h:
        out=social.sync_post_analytics(env,'owner-a','pa',http_client=h)
    assert out['analytics']=={'supported':True,'views':7}
    totals=social.analytics_summary(env,'owner-a')
    assert totals['totals']['views']==19 and totals['by_platform']['youtube']['views']==0
    assert next(p for p in totals['recent_published'] if p['id']=='pa')['analytics']['views']==7

def test_late_analytics_after_disconnect_cannot_restore_data(env):
    conn(env,'a');post(env,'pa','a')
    def handler(req):
        with closing(social.connect(env)) as c,c:life.purge_connection(c,'owner-a','a')
        return httpx.Response(200,json={'items':[{'id':'video-pa','statistics':{'viewCount':'7'}}]})
    with mocked(handler) as h: assert social.sync_post_analytics(env,'owner-a','pa',http_client=h) is None
    out=social.get_post(env,'owner-a','pa');assert not out['remote_post_id'] and not out['analytics']

def test_linked_copy_purged_when_signin_removed(env,monkeypatch):
    from clipper import social_relay
    conn(env,'local','owner-a',refresh='',hub='hosted-1');post(env,'pa','local')
    conn(env,'other','owner-a',platform='tiktok',refresh='',hub='hosted-2');post(env,'tt','other',platform='tiktok')
    monkeypatch.setenv('CLIPPER_SOCIAL_HUB_URL','https://isolated.example.test')
    social_relay._signed_out(env,'owner-a')
    assert not social._get_connection_row(env,'owner-a','local') and social._get_connection_row(env,'owner-a','other')
    assert not social.get_post(env,'owner-a','pa')['remote_post_id'] and social.get_post(env,'owner-a','tt')['remote_post_id']
