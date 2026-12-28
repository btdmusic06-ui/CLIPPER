"""Legacy outbound webhooks are unconditionally offline; unrelated accounts/MCP kept."""
from __future__ import annotations

from contextlib import closing, ExitStack
from datetime import datetime, timezone, timedelta
from pathlib import Path
import tempfile
import sqlite3
import unittest
from unittest.mock import patch

from clipper import accounts, api_keys, publishing


def seed_legacy_webhook(path, owner, ident='fixture-old'):
    """Synthetic legacy record. Bypasses registration intentionally for migration/cleanup tests."""
    with closing(api_keys.connect(path)) as c, c:
        c.execute('INSERT INTO webhooks(id, owner, url, secret, events, enabled, created_at) VALUES (?,?,?,?,?,?,?)',
                  (ident, owner, 'https://fixture.invalid/private-path?token=redact-me', 'synthetic-legacy-secret',
                   '["*"]', 1, '2000-01-01T00:00:00Z'))
    return ident


class WebhookPauseTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db=Path(tmp.name)/'synthetic.sqlite'
        self.a=accounts.register(self.db,'fixture-a@example.invalid','synthetic-password-one!')
        self.b=accounts.register(self.db,'fixture-b@example.invalid','synthetic-password-two!')
        self.sa=accounts.create_session(self.db,self.a)
        self.sb=accounts.create_session(self.db,self.b)
        self.row=seed_legacy_webhook(self.db,self.a)
        seed_legacy_webhook(self.db,self.b,'fixture-other')
        stack=ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(patch.dict('os.environ',{'CLIPPER_ALLOW_LOCAL_WEBHOOKS':'1','CLIPEX_ENABLE_WEBHOOKS':'1','CLIPPER_FREE_MODE':'1'}))
        for target in ['socket.getaddrinfo','socket.create_connection','httpx.post','httpx.HTTPTransport.handle_request']:
            guard=stack.enter_context(patch(target, side_effect=AssertionError('Outbound transport invoked')))
            self.addCleanup(guard.assert_not_called)

    def test_direct_helpers_fail_before_database_or_signing(self):
        with patch.object(api_keys,'connect',side_effect=AssertionError('webhook database opened')) as connect, patch.object(api_keys,'sign_payload',side_effect=AssertionError('secret accessed')) as sign:
            with self.assertRaisesRegex(RuntimeError,'Webhooks paused'):
                api_keys.create_webhook(self.db,self.a,'https://fixture.invalid','fixture')
            with self.assertRaisesRegex(RuntimeError,'Webhooks paused'):
                api_keys.validate_webhook_url('https://fixture.invalid')
            with self.assertRaisesRegex(RuntimeError,'Webhooks paused'):
                api_keys.deliver_webhook(self.db,{},'fixture',{})
            self.assertEqual(api_keys.dispatch_event(self.db,self.a,'project.completed',{}),[])
            self.assertEqual(publishing._dispatch_webhooks_for_plan(self.db,{},('publishing.ready',)),[])
            connect.assert_not_called()
            sign.assert_not_called()

    def test_creation_test_and_cleanup_enforce_real_sessions(self):
        from fastapi.testclient import TestClient
        from clipper import api
        with patch.object(api,'db_path',return_value=self.db):
            anon=TestClient(api.app)
            for verb,endpoint in [('GET','/api/webhooks'),('POST','/api/webhooks'),('POST',f'/api/webhooks/{self.row}/test'),('DELETE',f'/api/webhooks/{self.row}')]:
                self.assertEqual(anon.request(verb,endpoint).status_code,401)
            a=TestClient(api.app,cookies={api.COOKIE:self.sa})
            b=TestClient(api.app,cookies={api.COOKIE:self.sb})
            with patch.object(api_keys,'connect',side_effect=AssertionError('webhook database opened')) as spy:
                for client in (a,b):
                    denied=client.post('/api/webhooks',json={'url':'https://fixture.invalid','secret':'never-retain'})
                    self.assertEqual(denied.status_code,403)
                    self.assertIn('Webhooks paused',denied.json()['detail'])
                    self.assertNotIn('never-retain',denied.text)
                    self.assertEqual(client.post(f'/api/webhooks/{self.row}/test').status_code,403)
                spy.assert_not_called()
            # Owner metadata cleanup remains usable and no secret column is read.
            orig=api_keys.connect
            def protected(*args,**kw):
                conn=orig(*args,**kw)
                conn.set_authorizer(lambda action,t,c,*_: sqlite3.SQLITE_DENY
                    if action==sqlite3.SQLITE_READ and t=='webhooks' and c=='secret' else sqlite3.SQLITE_OK)
                return conn
            with patch.object(api_keys,'connect',side_effect=protected):
                response=a.get('/api/webhooks')
                self.assertEqual(response.status_code,200)
                rows=response.json()['webhooks']
                self.assertEqual([r['id'] for r in rows],[self.row])
                self.assertNotIn('secret',rows[0]); self.assertFalse(rows[0]['enabled'])
                self.assertEqual(rows[0]['url'],'https://fixture.invalid')
                self.assertNotIn('redact-me',response.text)
                self.assertEqual(b.delete(f'/api/webhooks/{self.row}').status_code,404)
                self.assertEqual(a.delete(f'/api/webhooks/{self.row}').status_code,200)
                self.assertEqual(a.get('/api/webhooks').json()['webhooks'],[])
                self.assertEqual([r['id'] for r in b.get('/api/webhooks').json()['webhooks']],['fixture-other'])

    def test_existing_scheduler_and_completed_project_dispatch_are_offline(self):
        plan=publishing.Plan(platform='tiktok',caption='Synthetic clip',scheduled_at=datetime.now(timezone.utc)+timedelta(hours=1))
        pid=publishing.create(self.db,'fixture-project',1,plan,owner=self.a)
        with patch.object(api_keys,'connect',side_effect=AssertionError('webhook database opened')):
            result=publishing.dispatch_now(self.db,pid,self.a)
            self.assertEqual(result['dispatched_count'],0)
            self.assertEqual(result['webhook_deliveries'],[])
            pid2=publishing.create(self.db,'fixture-project',1,plan,owner=self.a)
            with closing(publishing.connect(self.db)) as c,c:
                c.execute('UPDATE publishing SET scheduled_at=? WHERE id=?',((datetime.now(timezone.utc)-timedelta(seconds=5)).isoformat(),pid2))
            due=publishing.sweep_due_plans(self.db)
            self.assertEqual(due,[{'plan_id':pid2,'deliveries':[]}])
            self.assertEqual(publishing.get_plan(self.db,pid2,self.a)['status'],'ready_manual')
            self.assertEqual(api_keys.dispatch_event(self.db,self.a,'project.completed',{}),[])
        # Old subscription deliberately survives pause and no deliveries are written.
        self.assertEqual(len(api_keys.list_webhooks(self.db,self.a)),1)
        self.assertEqual(api_keys.list_deliveries(self.db,self.a),[])


if __name__ == '__main__':
    unittest.main()
