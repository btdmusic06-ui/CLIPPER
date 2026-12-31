import os, json, time, uuid, tempfile, unittest, hashlib
from contextlib import closing
from pathlib import Path
from unittest.mock import patch
from datetime import datetime, timezone, timedelta
from concurrent.futures import ThreadPoolExecutor

_BASE=tempfile.TemporaryDirectory()
os.environ['CLIPPER_DATA']=_BASE.name
from clipper import api, accounts
from fastapi.testclient import TestClient

EMAIL='alice@example.com'; PASSWORD='long-password-123'
WORDS=[{'start':0,'end':3,'text':'Hello world.'},{'start':3,'end':5,'text':'Finish.'}]
FUTURE=(datetime.now(timezone.utc)+timedelta(hours=1)).isoformat()

class AuthTests(unittest.TestCase):
    def setUp(self):
        self._old_ent = os.environ.get('CLIPPER_ENFORCE_ENTITLEMENTS')
        os.environ['CLIPPER_ENFORCE_ENTITLEMENTS'] = '0'
        self._root=tempfile.TemporaryDirectory()
        self.root=Path(self._root.name)
        api.ROOT=self.root
        self.c=TestClient(api.app)
    def tearDown(self):
        if self._old_ent is None: os.environ.pop('CLIPPER_ENFORCE_ENTITLEMENTS', None)
        else: os.environ['CLIPPER_ENFORCE_ENTITLEMENTS'] = self._old_ent
        self._root.cleanup()
    def register(self,c,email=EMAIL,password=PASSWORD):
        r=c.post('/auth/register',json={'email':email,'password':password})
        self.assertEqual(r.status_code,201,r.text)
        return r
    def login(self,c,email=EMAIL,password=PASSWORD):
        r=c.post('/auth/login',json={'email':email,'password':password})
        self.assertEqual(r.status_code,200,r.text)
        return r
    def account_id(self,email=EMAIL):
        with closing(accounts.connect(self.root/'jobs.db')) as db:
            return db.execute('SELECT id FROM accounts WHERE email=?',(email,)).fetchone()['id']
    def seed_project(self,owner):
        pid=uuid.uuid4().hex; rev=uuid.uuid4().hex; p=self.root/pid; p.mkdir()
        manifest=[{'start':0,'end':5,'score':80,'rank':80,'words':WORDS}]
        (p/'manifest.json').write_text(json.dumps(manifest))
        (p/'clip-1.mp4').write_bytes(b'clipdata'); (p/'source.mp4').write_bytes(b'source')
        spec={'start':0,'end':5,'words':WORDS,'ratio':'9:16','brand':{}}
        (p/f'edit-{rev}.mp4').write_bytes(b'editdata'); (p/f'edit-{rev}.json').write_text(json.dumps(spec))
        with closing(api.db()) as db, db: db.execute('INSERT INTO jobs(id,status,error,owner) VALUES(?,?,?,?)',(pid,'complete',None,owner))
        return pid,rev
    def wait_terminal(self,c,pid):
        for _ in range(120):
            s=c.get('/projects/'+pid).json()['status']
            if s in ('complete','failed'): return s
            time.sleep(.05)
        self.fail('job did not finish')

    def test_register_login_me_logout(self):
        r=self.register(self.c)
        body=r.json()
        self.assertEqual(body['email'],EMAIL); self.assertEqual(body['plan'],'free')
        self.assertEqual(body['used'],0); self.assertEqual(body['allowance'],120)
        self.assertNotIn('password',r.text.lower()); self.assertNotIn('scrypt',r.text.lower())
        r=self.login(self.c)
        self.assertEqual(r.json()['email'],EMAIL)
        cookie=r.headers.get('set-cookie','').lower()
        self.assertIn('httponly',cookie); self.assertIn('samesite=lax',cookie)
        self.assertIn('path=/',cookie); self.assertIn('max-age=',cookie)
        token=r.cookies.get('clipper_session'); self.assertTrue(token)
        with closing(accounts.connect(self.root/'jobs.db')) as db:
            stored=db.execute('SELECT token_hash FROM sessions').fetchone()['token_hash']
        self.assertNotEqual(stored,token); self.assertEqual(stored,hashlib.sha256(token.encode()).hexdigest())
        me=self.c.get('/auth/me'); self.assertEqual(me.status_code,200)
        self.assertEqual(me.json()['email'],EMAIL); self.assertEqual(me.json()['allowance'],120)
        self.assertNotIn('password',me.text.lower())
        self.assertEqual(self.c.post('/auth/logout').status_code,200)
        self.assertEqual(self.c.get('/auth/me').status_code,401)
        old=TestClient(api.app); old.cookies.set('clipper_session',token)
        self.assertEqual(old.get('/auth/me').status_code,401)
        self.assertEqual(TestClient(api.app).post('/auth/logout').status_code,401)

    def test_duplicate_email_and_login_errors(self):
        self.register(self.c)
        self.c.post('/auth/logout')
        dup=self.c.post('/auth/register',json={'email':'ALICE@example.com','password':PASSWORD})
        self.assertEqual(dup.status_code,409); self.assertNotIn('password',dup.text.lower())
        wrong=TestClient(api.app).post('/auth/login',json={'email':EMAIL,'password':'wrong-password-123'})
        unknown=TestClient(api.app).post('/auth/login',json={'email':'nobody@example.com','password':'wrong-password-123'})
        self.assertEqual(wrong.status_code,401); self.assertEqual(unknown.status_code,401)
        self.assertEqual(wrong.json()['detail'],unknown.json()['detail'])
        self.assertNotIn('set-cookie',wrong.headers)
        weak=TestClient(api.app).post('/auth/register',json={'email':'weak@example.com','password':'short'})
        self.assertTrue(400<=weak.status_code<500)
        bad=TestClient(api.app).post('/auth/register',json={'email':'not-an-email','password':PASSWORD})
        self.assertTrue(400<=bad.status_code<500)
        with closing(accounts.connect(self.root/'jobs.db')) as db:
            self.assertEqual(db.execute('SELECT COUNT(*) AS n FROM accounts').fetchone()['n'],1)

    def test_forged_expired_and_missing_cookie(self):
        self.register(self.c)
        self.assertEqual(self.c.get('/auth/me').status_code,401)
        forged=TestClient(api.app); forged.cookies.set('clipper_session','forged-token-value')
        self.assertEqual(forged.get('/auth/me').status_code,401)
        self.login(self.c)
        good=self.c.cookies.get('clipper_session')
        tampered=TestClient(api.app); tampered.cookies.set('clipper_session',good+'x')
        self.assertEqual(tampered.get('/auth/me').status_code,401)
        expired=accounts.create_session(self.root/'jobs.db',self.account_id(),ttl=-1)
        old=TestClient(api.app); old.cookies.set('clipper_session',expired)
        self.assertEqual(old.get('/auth/me').status_code,401)
        self.assertEqual(old.get('/projects').status_code,401)

    def test_protected_routes_require_session(self):
        pid='a'*32; rev='b'*32; plan='c'*32
        checks=[
            ('get','/projects',{}),('post','/projects',{'files':{'video':('x.mp4',b'x')},'data':{'transcript':json.dumps(WORDS)}}),
            ('get','/projects/'+pid,{}),('get',f'/projects/{pid}/clips',{}),
            ('get',f'/projects/{pid}/clips/1/download',{}),
            ('post',f'/projects/{pid}/clips/1/edits',{'json':{'start':0,'end':2}}),
            ('get',f'/projects/{pid}/edits/{rev}/download',{}),
            ('post',f'/projects/{pid}/clips/1/timeline',{'json':{'segments':[{'start':0,'end':2}]}}),
            ('get',f'/projects/{pid}/revisions',{}),
            ('get',f'/projects/{pid}/clips/1/social-copy',{}),
            ('post',f'/projects/{pid}/clips/1/publishing',{'json':{'platform':'youtube','made_for_kids':False,'caption':'x','scheduled_at':FUTURE}}),
            ('get','/publishing',{}),('delete','/publishing/'+plan,{})
        ]
        anon=TestClient(api.app)
        for method,path,kwargs in checks:
            with self.subTest(method=method,path=path):
                self.assertEqual(getattr(anon,method)(path,**kwargs).status_code,401)
        self.assertEqual(anon.get('/health').status_code,200)
        landing=anon.get('/'); self.assertEqual(landing.status_code,200); self.assertIn('Turn Long Videos Into',landing.text)
        page=anon.get('/studio'); self.assertEqual(page.status_code,200); self.assertIn('authform',page.text)
        self.assertEqual(anon.get('/assets/app.js').status_code,200)
        self.assertEqual(anon.get('/assets/landing.js').status_code,200)
        cross=anon.post('/auth/login',json={'email':EMAIL,'password':PASSWORD},headers={'origin':'https://evil.example'})
        self.assertEqual(cross.status_code,403)

    def test_cross_account_isolation(self):
        a=TestClient(api.app); b=TestClient(api.app)
        self.register(a,'a@example.com'); self.register(b,'b@example.com')
        self.login(a,'a@example.com'); self.login(b,'b@example.com')
        aid=self.account_id('a@example.com'); self.seed_project(aid)
        pid,rev=self.seed_project(aid)
        self.assertEqual(a.get('/projects/'+pid).status_code,200)
        self.assertEqual(a.get('/projects/'+pid+'/clips').status_code,200)
        self.assertEqual(a.get('/projects/'+pid+'/clips/1/download').status_code,200)
        self.assertEqual(a.get('/projects/'+pid+'/edits/'+rev+'/download').status_code,200)
        self.assertEqual(a.get('/projects/'+pid+'/revisions').status_code,200)
        self.assertEqual(a.get('/projects/'+pid+'/clips/1/social-copy').status_code,200)
        self.assertIn(pid,[x['id'] for x in a.get('/projects').json()])
        for method,path,kwargs in [
            ('get',f'/projects/{pid}',{}),('get',f'/projects/{pid}/clips',{}),
            ('get',f'/projects/{pid}/clips/1/download',{}),
            ('post',f'/projects/{pid}/clips/1/edits',{'json':{'start':0,'end':2}}),
            ('get',f'/projects/{pid}/edits/{rev}/download',{}),
            ('post',f'/projects/{pid}/clips/1/timeline',{'json':{'segments':[{'start':0,'end':2}]}}),
            ('get',f'/projects/{pid}/revisions',{}),
            ('get',f'/projects/{pid}/clips/1/social-copy',{}),
            ('post',f'/projects/{pid}/clips/1/publishing',{'json':{'platform':'youtube','made_for_kids':False,'caption':'x','scheduled_at':FUTURE}}),
        ]:
            with self.subTest(method=method,path=path):
                self.assertEqual(getattr(b,method)(path,**kwargs).status_code,404)
        self.assertEqual(b.get('/projects').json(),[])
        self.assertEqual(b.get('/projects/not-a-valid-id').status_code,404)
        self.assertEqual(b.get(f'/projects/{pid}/edits/not-a-revision/download').status_code,404)
        r=a.post(f'/projects/{pid}/clips/1/publishing',json={'platform':'youtube','made_for_kids':False,'caption':'hi','scheduled_at':FUTURE})
        self.assertEqual(r.status_code,201,r.text); plan=r.json()['id']
        self.assertEqual([x['id'] for x in a.get('/publishing').json()],[plan])
        self.assertEqual(b.get('/publishing').json(),[])
        self.assertEqual(b.delete('/publishing/'+plan).status_code,404)
        self.assertEqual(a.get('/publishing').json()[0]['status'],'planned')
        self.assertEqual(a.delete('/publishing/'+plan).status_code,200)
        self.assertEqual(a.get('/publishing').json()[0]['status'],'cancelled')

    def test_quota_enforcement_before_creation(self):
        self.register(self.c); self.login(self.c)
        aid=self.account_id()
        long_words=json.dumps([{'start':0,'end':7260,'text':'Long.'}])
        # Uploads are probed before they are billed, so stand in readable videos of known length.
        probe={'valid':True,'has_video':True,'has_audio':True,'width':1280,'height':720,'duration':7260.0}
        probed=patch.object(api.media_env,'probe_media',side_effect=lambda *a,**k:dict(probe))
        probed.start(); self.addCleanup(probed.stop)
        r=self.c.post('/projects',files={'video':('x.mp4',b'x')},data={'transcript':long_words})
        self.assertEqual(r.status_code,402,r.text)
        self.assertIn('Daily allowance exceeded', r.json()['detail']['message'])
        self.assertEqual(self.c.get('/auth/me').json()['used'],0)
        self.assertEqual(self.c.get('/projects').json(),[])
        self.assertEqual([p.name for p in self.root.iterdir()],['jobs.db'])
        with closing(api.db()) as db: self.assertEqual(db.execute('SELECT COUNT(*) FROM jobs').fetchone()[0],0)
        ok_words=json.dumps([{'start':0,'end':7200,'text':'Exactly.'}]); probe['duration']=7200.0
        r=self.c.post('/projects',files={'video':('x.mp4',b'x')},data={'transcript':ok_words})
        self.assertEqual(r.status_code,202,r.text); pid=r.json()['id']
        self.assertEqual(r.json()['billed_minutes'],120)
        self.assertEqual(self.c.get('/auth/me').json()['used'],120)
        self.assertIn(self.wait_terminal(self.c,pid),('failed','complete'))
        probe['duration']=60.0
        over=self.c.post('/projects',files={'video':('x.mp4',b'x')},data={'transcript':json.dumps([{'start':0,'end':60,'text':'More.'}])})
        self.assertEqual(over.status_code,402)
        self.assertEqual(self.c.get('/auth/me').json()['used'],120)
        self.assertEqual(len(self.c.get('/projects').json()),1)
        self.assertEqual(len([p for p in self.root.iterdir() if p.is_dir()]),1)
        bad=self.c.post('/projects',files={'video':('x.mp4',b'x')},data={'transcript':json.dumps([{'start':0,'end':0,'text':'Zero.'}])})
        self.assertEqual(bad.status_code,422)
        self.assertEqual(self.c.get('/auth/me').json()['used'],120)

    def test_concurrent_charges_never_exceed_allowance(self):
        path=self.root/'jobs.db'; uid=accounts.register(path,'race@example.com',PASSWORD)
        with ThreadPoolExecutor(max_workers=16) as ex:
            results=list(ex.map(lambda _:accounts.charge(path,uid,1),range(150)))
        self.assertEqual(sum(1 for x in results if x),120)
        self.assertEqual(accounts.account(path,uid)['used'],120)
        self.assertFalse(accounts.charge(path,uid,1))

    def test_passwords_hashed_and_invalid_inputs_not_charged(self):
        self.register(self.c); self.login(self.c)
        with closing(accounts.connect(self.root/'jobs.db')) as db:
            stored=db.execute('SELECT password FROM accounts').fetchone()['password']
        salt,hashed=stored.split(':')
        self.assertNotEqual(stored,PASSWORD); self.assertNotIn(PASSWORD,stored)
        self.assertEqual(len(salt),32); self.assertEqual(len(hashed),128)
        self.assertNotIn(PASSWORD.encode(),(self.root/'jobs.db').read_bytes())
        empty=self.c.post('/projects',files={'video':('x.mp4',b'')},data={'transcript':json.dumps(WORDS)})
        self.assertEqual(empty.status_code,422)
        bad_transcript=self.c.post('/projects',files={'video':('x.mp4',b'x')},data={'transcript':'not json'})
        self.assertEqual(bad_transcript.status_code,422)
        reversed_ts=self.c.post('/projects',files={'video':('x.mp4',b'x')},data={'transcript':json.dumps([{'start':5,'end':3,'text':'x'}])})
        self.assertEqual(reversed_ts.status_code,422)
        long_query=self.c.post('/projects',files={'video':('x.mp4',b'x')},data={'transcript':json.dumps(WORDS),'query':'a'*1001})
        self.assertEqual(long_query.status_code,422)
        no_transcript=self.c.post('/projects',files={'video':('x.mp4',b'x')},data={})
        self.assertEqual(no_transcript.status_code,422)
        self.assertEqual(self.c.get('/auth/me').json()['used'],0)
        self.assertEqual(self.c.get('/projects').json(),[])
        self.assertEqual([p.name for p in self.root.iterdir()],['jobs.db'])


    def test_login_rate_limiting_returns_429(self):
        self.register(self.c, 'ratelimit@example.com')
        for _ in range(10):
            r = self.c.post('/auth/login', json={'email': 'ratelimit@example.com', 'password': 'wrong-password-123'})
            self.assertEqual(r.status_code, 401)
        blocked = self.c.post('/auth/login', json={'email': 'ratelimit@example.com', 'password': 'wrong-password-123'})
        self.assertEqual(blocked.status_code, 429)
        self.assertIn('retry-after', {k.lower() for k in blocked.headers.keys()})

    def test_locked_out_login_refuses_the_correct_password_too(self):
        self.register(self.c, 'lockout@example.com')
        for _ in range(10):
            self.c.post('/auth/login', json={'email': 'lockout@example.com', 'password': 'wrong-password-123'})
        right = self.c.post('/auth/login', json={'email': 'lockout@example.com', 'password': PASSWORD})
        self.assertEqual(right.status_code, 429)
        self.assertNotIn(api.COOKIE, right.cookies)

    def test_spoofed_forwarded_for_does_not_reset_the_lockout(self):
        self.register(self.c, 'spoof@example.com')
        codes = [
            self.c.post('/auth/login', json={'email': 'spoof@example.com', 'password': 'wrong-password-123'},
                        headers={'X-Forwarded-For': f'203.0.113.{i}'}).status_code
            for i in range(12)
        ]
        self.assertEqual(codes[:10], [401] * 10)
        self.assertEqual(codes[10:], [429, 429])

    def test_failures_spread_over_many_ips_lock_the_account(self):
        self.register(self.c, 'spread@example.com')
        for i in range(api.LOGIN_FAILURES_PER_ACCOUNT):
            peer = TestClient(api.app, client=(f'198.51.100.{i}', 40000))
            self.assertEqual(peer.post('/auth/login', json={'email': 'spread@example.com', 'password': 'wrong-password-123'}).status_code, 401)
        fresh = TestClient(api.app, client=('192.0.2.1', 40000))
        self.assertEqual(fresh.post('/auth/login', json={'email': 'spread@example.com', 'password': PASSWORD}).status_code, 429)

    def test_listed_admin_email_alone_grants_nothing_until_owner_grants_it(self):
        from clipper import admin_cli
        old = os.environ.get('CLIPPER_ADMIN_EMAILS')
        os.environ['CLIPPER_ADMIN_EMAILS'] = 'boss@example.com'
        try:
            self.register(self.c, 'boss@example.com')
            self.assertEqual(self.login(self.c, 'boss@example.com').json()['role'], 'user')
            self.assertEqual(self.c.get('/api/admin/users').status_code, 403)
        finally:
            if old is None:
                os.environ.pop('CLIPPER_ADMIN_EMAILS', None)
            else:
                os.environ['CLIPPER_ADMIN_EMAILS'] = old

        self.assertEqual(admin_cli.main(['promote', 'boss@example.com', '--data', str(self.root)]), 0)
        self.assertEqual(self.c.get('/api/admin/users').status_code, 200)
        self.assertEqual(admin_cli.main(['demote', 'boss@example.com', '--data', str(self.root)]), 0)
        self.assertEqual(self.c.get('/api/admin/users').status_code, 403)
        self.assertEqual(admin_cli.main(['grant', 'nobody@example.com', '--data', str(self.root)]), 1)

    def test_client_ip_only_believes_forwarded_for_from_trusted_proxies(self):
        from starlette.requests import Request

        def ip(peer, xff=None, trusted=None):
            headers = [(b'x-forwarded-for', xff.encode())] if xff else []
            req = Request({'type': 'http', 'method': 'GET', 'path': '/', 'headers': headers, 'client': (peer, 1234)})
            old = os.environ.pop('CLIPPER_TRUSTED_PROXIES', None)
            if trusted is not None:
                os.environ['CLIPPER_TRUSTED_PROXIES'] = trusted
            try:
                return api._client_ip(req)
            finally:
                os.environ.pop('CLIPPER_TRUSTED_PROXIES', None)
                if old is not None:
                    os.environ['CLIPPER_TRUSTED_PROXIES'] = old

        self.assertEqual(ip('203.0.113.9', '1.2.3.4'), '203.0.113.9')            # untrusted peer: header ignored
        self.assertEqual(ip('127.0.0.1', '1.2.3.4'), '1.2.3.4')                  # local Next.js proxy
        self.assertEqual(ip('127.0.0.1', 'spoofed, 1.2.3.4'), '1.2.3.4')         # proxy appended the real client
        self.assertEqual(ip('::ffff:127.0.0.1', '1.2.3.4'), '1.2.3.4')
        self.assertEqual(ip('127.0.0.1'), '127.0.0.1')
        self.assertEqual(ip('10.0.0.5', 'spoofed, 1.2.3.4, 10.0.0.7', trusted='10.0.0.0/8'), '1.2.3.4')
        self.assertEqual(ip('127.0.0.1', '1.2.3.4', trusted='10.0.0.0/8'), '127.0.0.1')

    def test_change_password_and_revoke_other_sessions(self):
        self.register(self.c, 'pw@example.com')
        c1 = TestClient(api.app)
        c2 = TestClient(api.app)
        self.login(c1, 'pw@example.com')
        self.login(c2, 'pw@example.com')
        self.assertEqual(c2.get('/auth/me').status_code, 200)

        # Wrong current password -> 401
        bad = c1.post('/auth/change-password', json={'current_password': 'wrong-password-123', 'new_password': 'brand-new-password-456'})
        self.assertEqual(bad.status_code, 401)

        # Valid password change -> keeps c1 signed in with fresh cookie, revokes c2
        ok = c1.post('/auth/change-password', json={'current_password': PASSWORD, 'new_password': 'brand-new-password-456'})
        self.assertEqual(ok.status_code, 200)
        self.assertIn('samesite=lax', ok.headers.get('set-cookie', '').lower())
        self.assertEqual(c1.get('/auth/me').status_code, 200)
        self.assertEqual(c2.get('/auth/me').status_code, 401)

        # Old password rejected, new password works
        c3 = TestClient(api.app)
        self.assertEqual(c3.post('/auth/login', json={'email': 'pw@example.com', 'password': PASSWORD}).status_code, 401)
        self.assertEqual(c3.post('/auth/login', json={'email': 'pw@example.com', 'password': 'brand-new-password-456'}).status_code, 200)

    def test_logout_all_revokes_all_sessions(self):
        self.register(self.c, 'all@example.com')
        c1 = TestClient(api.app)
        c2 = TestClient(api.app)
        self.login(c1, 'all@example.com')
        self.login(c2, 'all@example.com')
        r = c1.post('/auth/logout-all')
        self.assertEqual(r.status_code, 200)
        self.assertGreaterEqual(r.json()['revoked_sessions'], 2)
        self.assertEqual(c1.get('/auth/me').status_code, 401)
        self.assertEqual(c2.get('/auth/me').status_code, 401)

if __name__=='__main__':
    unittest.main()
