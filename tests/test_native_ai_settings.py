"""Offline: isolated sqlite, mocked session and zero model loads / provider calls."""
from contextlib import closing
import os
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

from clipper import provider_routes as routes, moments


class Routes(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.db = Path(self.temp.name) / 'fixture.sqlite'

    def test_isolation_validation(self):
        self.assertEqual(routes.read(self.db, 'a'), routes.DEFAULT)
        other = {'highlights': 'ollama', 'captions': 'manual'}
        routes.save(self.db, 'a', other)
        self.assertEqual(routes.read(self.db, 'a'), other)
        self.assertEqual(routes.read(self.db, 'b'), routes.DEFAULT)
        for value in [None, {'highlights':'ollama'}, {**other,'other':'unexpected'}, {**other,'highlights':'remote'}, {**other,'captions':['bad']}]:
            with self.assertRaises(ValueError): routes.save(self.db, 'a', value)
        self.assertEqual(routes.read(self.db, 'a'), other)

    def test_social_never_queries_identity_or_credentials(self):
        with closing(sqlite3.connect(self.db)) as c, c:
            c.execute('CREATE TABLE social_accounts(owner, platform, status)')
            c.executemany('INSERT INTO social_accounts VALUES(?,?,?)', [
                ('a','tiktok','connected'),('a','youtube','reauth_required'),('b','youtube','connected'),('a','instagram','connected')])
        self.assertEqual(routes.social_summary(self.db, 'a'), {'tiktok':'linked', 'youtube':'attention'})
        self.assertEqual(routes.social_summary(self.db, 'b'), {'tiktok':'none', 'youtube':'linked'})
        self.assertEqual(routes.social_summary(self.db, 'z'), {'tiktok':'none', 'youtube':'none'})

    def test_ollama_rejects_remote_alias_missing_or_unproven_weights(self):
        called=[]
        def fixture(path, body=None):
            if path == '/api/tags':
                return {'models':[{'name':'m:cloud'}, {'name':'secretalias'}, {'name':'unproven'}, {'name':'ondevice'}]}
            called.append(body['model'])
            result={'details':{'quantization_level':'Q4_K'}, 'model_info':{'general.architecture':'example'}}
            return {**result, 'remote_host':'example.invalid'} if body['model']=='secretalias' else {} if body['model']=='unproven' else result
        self.assertEqual(routes.verified_model(fixture), 'ondevice')
        self.assertEqual(called, ['secretalias','unproven','ondevice'])
        self.assertEqual(routes.verified_model(lambda *_: {'models':[{'name':'m:cloud'}]}), '')
        with patch.dict(os.environ, {'CLIPEX_NATIVE_AI_SETTINGS':'1'}), patch.object(routes,'verified_model',return_value=''), patch.object(routes,'local_open') as op:
            with self.assertRaises(RuntimeError): moments._ask_ollama('fixture')
            op.assert_not_called()

    def test_native_session_and_endpoints(self):
        from fastapi.testclient import TestClient
        from clipper import api
        settings={'highlights':'rules','captions':'manual'}
        cookies={api.COOKIE: 'fixture-session'}
        origin={'Origin': 'app://clipper'}
        def session(_db, value):
            return {'id':'a' if value=='fixture-session' else 'b'} if value in ('fixture-session','other-session') else None
        with patch.object(api,'db_path',return_value=self.db), patch.object(api.accounts,'session_account',side_effect=session), patch.dict(os.environ,{'CLIPEX_NATIVE_AI_SETTINGS':'1'}):
            client=TestClient(api.app)
            get=lambda **kw: client.get('/api/native/ai-settings',**kw)
            self.assertEqual(get(headers=origin).status_code,401)
            self.assertEqual(get(headers={'Origin':'https://example.invalid'},cookies=cookies).status_code,403)
            self.assertEqual(get(headers={**origin,'Authorization':'unsupported'},cookies=cookies).status_code,403)
            first=get(headers=origin,cookies=cookies)
            self.assertEqual(first.status_code,200); self.assertEqual(first.json()['routes'], routes.DEFAULT)
            self.assertIn('no-store',first.headers['Cache-Control'])
            self.assertEqual(client.put('/api/native/ai-settings',json={**settings,'unexpected':1},headers=origin,cookies=cookies).status_code,422)
            saved=client.put('/api/native/ai-settings',json=settings,headers=origin,cookies=cookies)
            self.assertEqual(saved.status_code,200); self.assertEqual(saved.json(), settings)
            self.assertEqual(get(headers=origin,cookies={api.COOKIE:'other-session'}).json()['routes'], routes.DEFAULT)
            with patch.dict(os.environ,{'CLIPEX_NATIVE_AI_SETTINGS':'0'}):
                self.assertEqual(get(headers=origin,cookies=cookies).status_code,404)

    def test_highlight_choice_routes_both_selection_and_titles(self):
        from clipper import api
        from clipper.analysis import diarization
        from contextlib import ExitStack
        class AtRender(BaseException): pass
        for mode, expected_calls in [('rules', 0), ('ollama', 1)]:
            routes.save(self.db, 'owner', {'highlights': mode, 'captions': 'whisper'})
            base=Path(self.temp.name); project=base/mode; project.mkdir()
            (project/'source.mp4').write_bytes(b'synthetic fixture')
            with ExitStack() as stack:
                stack.enter_context(patch.dict(os.environ, {'CLIPEX_NATIVE_AI_SETTINGS':'1','CLIPPER_OLLAMA':'1','CLIPPER_SEMANTIC':'1'}))
                for obj,k,v in [(api,'ROOT',base),(api,'db_path',lambda:self.db),(api,'_owner_of',lambda _:'owner'),
                                (api.queue_worker,'is_canceled',lambda *_:False),(api.queue_worker,'mark_running',lambda *_:None),
                                (api.queue_worker,'update_progress',lambda *_,**kw:None),(api,'state',lambda *_:None),
                                (api.manual_import,'valid_source',lambda _:{'has_audio':True}),
                                (api.ingestion,'validate_saved_source',lambda _:None),
                                (diarization,'diarize_speakers',lambda _:{'available':False}),
                                (api,'rank',lambda clips,_:clips)]:
                    stack.enter_context(patch.object(obj,k,v))
                picks=stack.enter_context(patch.object(api,'pick_moments',return_value=[]))
                titles=stack.enter_context(patch.object(api,'suggest_titles'))
                candidates=stack.enter_context(patch.object(api,'candidates',return_value=[{'start':0,'end':4}]))
                stack.enter_context(patch.object(api.media_env,'capabilities',side_effect=AtRender))
                with self.assertRaises(AtRender):
                    api.process(mode,[{'start':0.0,'end':4.0,'text':'test sentence.'}],'fixture query')
                self.assertEqual(picks.call_count,expected_calls)
                self.assertEqual(titles.call_count,expected_calls)
                self.assertIsNone(candidates.call_args.kwargs['embed'])

    def test_manual_choice_affects_real_process_entrypoint(self):
        from clipper import api
        from contextlib import ExitStack
        base=Path(self.temp.name); project=base/'sample'; project.mkdir()
        (project/'source.mp4').write_bytes(b'synthetic fixture')
        routes.save(self.db,'owner',{'highlights':'rules','captions':'manual'})
        with ExitStack() as stack:
            stack.enter_context(patch.dict(os.environ,{'CLIPEX_NATIVE_AI_SETTINGS':'1'}))
            for obj,k,v in [(api,'ROOT',base),(api,'db_path',lambda:self.db),(api,'_owner_of',lambda _:'owner'),
                            (api.queue_worker,'is_canceled',lambda *_:False),(api.queue_worker,'mark_running',lambda *_:None),
                            (api,'state',lambda *_:None),(api.manual_import,'valid_source',lambda _:{'has_audio':True}),
                            (api.ingestion,'validate_saved_source',lambda _:None)]:
                stack.enter_context(patch.object(obj,k,v))
            transcribe=stack.enter_context(patch.object(api.ingestion,'transcribe_video'))
            manual=stack.enter_context(patch.object(api,'_complete_manual_import'))
            api.process('sample',None,'')
            transcribe.assert_not_called(); manual.assert_called_once()
            self.assertEqual(manual.call_args.args[3]['engine'], 'manual_by_choice')


if __name__ == '__main__':
    unittest.main()
