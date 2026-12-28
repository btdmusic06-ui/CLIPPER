"""Comprehensive real E2E test suite for CLIPPA / CLIPPER production backend."""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from fastapi.testclient import TestClient


def _make_speech_video(dest: Path, duration: int = 16) -> Path:
    """Create a real MP4 video with speech via FFmpeg (espeak-ng, else edge-tts, else tone)."""
    wav = dest.with_suffix('.wav')
    mp3 = dest.with_suffix('.mp3')
    text = (
        'Why do most creators miss their biggest moment? '
        'Because the hook is buried ten seconds deep. '
        'Here is the secret: start with the payoff right away and keep the pace tight.'
    )
    espeak = shutil.which('espeak-ng') or shutil.which('espeak')
    audio: Path | None = None
    if espeak:
        subprocess.run([espeak, '-w', str(wav), text], check=True, timeout=30)
        audio = wav
    else:
        try:
            subprocess.run(
                [sys.executable, '-m', 'edge_tts', '--voice', 'en-US-ChristopherNeural',
                 '--text', text, '--write-media', str(mp3)],
                check=True, timeout=90, capture_output=True,
            )
            if mp3.is_file() and mp3.stat().st_size > 0:
                audio = mp3
        except Exception:
            audio = None
    if audio is not None:
        subprocess.run(
            [
                'ffmpeg', '-v', 'error', '-y',
                '-f', 'lavfi', '-i', f'testsrc2=size=640x360:rate=24:duration={duration}',
                '-i', str(audio),
                '-af', 'apad',
                '-t', str(duration),
                '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
                '-c:a', 'aac', '-b:a', '128k',
                str(dest),
            ],
            check=True,
            timeout=60,
        )
        audio.unlink(missing_ok=True)
    else:
        subprocess.run(
            [
                'ffmpeg', '-v', 'error', '-y',
                '-f', 'lavfi', '-i', f'testsrc2=size=640x360:rate=24:duration={duration}',
                '-f', 'lavfi', '-i', f'sine=frequency=440:duration={duration}',
                '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
                '-c:a', 'aac', '-b:a', '128k',
                str(dest),
            ],
            check=True,
            timeout=60,
        )
    return dest


def _stripe_sig(payload: bytes, secret: str) -> str:
    ts = str(int(time.time()))
    signed = f'{ts}.'.encode('utf-8') + payload
    mac = hmac.new(secret.encode('utf-8'), signed, hashlib.sha256).hexdigest()
    return f't={ts},v1={mac}'


def _wait_project(client: TestClient, project_id: str, timeout_s: float = 90.0) -> dict:
    deadline = time.time() + timeout_s
    last = {}
    while time.time() < deadline:
        last = client.get(f'/projects/{project_id}').json()
        if last.get('status') in ('complete', 'failed', 'canceled'):
            return last
        time.sleep(0.5)
    return last


def test_clippa_full_e2e_workflows():
    with tempfile.TemporaryDirectory() as d:
        tmp = Path(d)
        prev_env = {
            k: os.environ.get(k)
            for k in (
                'CLIPPER_DATA', 'CLIPPER_MODELS', 'CLIPPER_ADMIN_EMAILS', 'CLIPPER_EXPOSE_RESET_TOKEN',
                'STRIPE_WEBHOOK_SECRET', 'CLIPPER_AUTH_RATELIMIT', 'CLIPPER_ENFORCE_ENTITLEMENTS',
            )
        }
        os.environ['CLIPPER_DATA'] = d
        # Keep model downloads inside the test temp dir (the F: models volume may be full).
        os.environ['CLIPPER_MODELS'] = str(tmp / 'models')
        os.environ['CLIPPER_EXPOSE_RESET_TOKEN'] = '1'
        os.environ['STRIPE_WEBHOOK_SECRET'] = 'whsec_test_clippa_123'
        os.environ['CLIPPER_AUTH_RATELIMIT'] = '0'
        os.environ['CLIPPER_ENFORCE_ENTITLEMENTS'] = '1'

        try:
            from clipper import api, storage, queue_worker
            api.ROOT = tmp

            # Separate clients simulate two isolated tenants + an admin
            user_a = TestClient(api.app)
            user_b = TestClient(api.app)
            admin_c = TestClient(api.app)

            # 1. Health & honest unconfigured statuses
            assert user_a.get('/health').status_code == 200
            assert user_a.get('/api/storage/status').json()['backend'] == 'local-private'
            assert len(user_a.get('/api/social-formats').json()) == 5

            # 2. Register, login, profile update, forgot/reset password
            r = user_a.post('/auth/register', json={'email': 'alice@clippa.test', 'password': 'StrongPassword123!', 'display_name': 'Alice'})
            assert r.status_code == 201, r.text
            assert user_a.post('/auth/login', json={'email': 'alice@clippa.test', 'password': 'StrongPassword123!'}).status_code == 200

            fp = user_a.post('/auth/forgot-password', json={'email': 'alice@clippa.test'})
            assert fp.status_code == 200 and fp.json().get('reset_token')
            rp = user_a.post('/auth/reset-password', json={'token': fp.json()['reset_token'], 'new_password': 'NewStrongPassword456!'})
            assert rp.status_code == 200
            assert user_a.post('/auth/login', json={'email': 'alice@clippa.test', 'password': 'NewStrongPassword456!'}).status_code == 200
            prof = user_a.patch('/auth/profile', json={'display_name': 'Alice Pro', 'retention_days': 60})
            assert prof.status_code == 200 and prof.json()['display_name'] == 'Alice Pro' and prof.json()['retention_days'] == 60

            # Register User B & Admin
            assert user_b.post('/auth/register', json={'email': 'bob@clippa.test', 'password': 'BobPassword123!'}).status_code == 201
            assert user_b.post('/auth/login', json={'email': 'bob@clippa.test', 'password': 'BobPassword123!'}).status_code == 200
            assert admin_c.post('/auth/register', json={'email': 'admin@clippa.test', 'password': 'AdminPassword123!'}).status_code == 201
            from clipper import admin_cli
            assert admin_cli.main(['promote', 'admin@clippa.test', '--data', d]) == 0
            assert admin_c.post('/auth/login', json={'email': 'admin@clippa.test', 'password': 'AdminPassword123!'}).json()['role'] == 'admin'

            # 3. Malicious upload rejection & SSRF protection
            bad_html = user_a.post('/projects', files={'video': ('evil.mp4', b'<html><script>alert(1)</script></html>')})
            assert bad_html.status_code == 422, bad_html.text
            bad_exe = user_a.post('/projects', files={'video': ('drop.mp4', b'MZ\x90\x00\x03\x00\x00\x00fakepe')})
            assert bad_exe.status_code == 422, bad_exe.text
            ssrf = user_a.post('/projects/import-url', json={'url': 'http://127.0.0.1:8000/health'})
            assert ssrf.status_code == 422, ssrf.text

            # 4. Private storage: multipart resumable upload, signed URL, tenant isolation, TTL cleanup
            init_r = user_a.post('/api/storage/uploads/init', json={'filename': 'sample.mp4', 'content_type': 'video/mp4', 'total_size': 1024})
            assert init_r.status_code == 200, init_r.text
            up_id = init_r.json()['upload_id']
            obj_key = init_r.json()['key']
            assert user_a.put(f'/api/storage/uploads/{up_id}/parts/1', content=b'0123456789' * 20).status_code == 200
            assert user_b.put(f'/api/storage/uploads/{up_id}/parts/2', content=b'nope').status_code == 403
            comp_r = user_a.post(f'/api/storage/uploads/{up_id}/complete')
            assert comp_r.status_code == 200 and comp_r.json()['size_bytes'] == 200
            dl_sig = user_a.get('/api/storage/signed-download', params={'key': obj_key})
            assert dl_sig.status_code == 200
            assert user_a.get(dl_sig.json()['download_url']).content == b'0123456789' * 20
            assert user_b.get('/api/storage/signed-download', params={'key': obj_key}).status_code == 403
            assert user_a.get('/api/storage/usage').json()['used_bytes'] >= 200

            # TTL cleanup test
            storage.record_object(
                api.db_path(), key=f"users/test-ttl/temp.tmp", owner_id='test-ttl',
                size_bytes=5, expires_at=int(time.time()) - 10,
            )
            cleaned = storage.cleanup_expired_temp_files(api.db_path(), tmp)
            assert cleaned['removed_objects'] >= 1

            # 5. Real upload, multi-clip processing, AI estimate labeling, credit deduction
            vid = _make_speech_video(tmp / 'source_test.mp4', duration=16)
            words = [
                {'start': 0.0, 'end': 3.5, 'text': 'Why do most creators miss their biggest moment?'},
                {'start': 3.6, 'end': 7.5, 'text': 'Because the hook is buried too deep.'},
                {'start': 7.6, 'end': 11.8, 'text': 'Here is the secret: start fast with proof.'},
                {'start': 12.0, 'end': 15.2, 'text': 'That is how you keep viewers watching.'},
            ]
            before_used = user_a.get('/auth/me').json()['used']
            with vid.open('rb') as f:
                up = user_a.post('/projects', files={'video': ('source_test.mp4', f)}, data={'transcript': json.dumps(words), 'query': 'hook'})
            assert up.status_code == 202, up.text
            pid = up.json()['id']
            st = _wait_project(user_a, pid)
            assert st['status'] == 'complete', st
            assert st.get('progress_pct') == 100
            assert user_a.get('/auth/me').json()['used'] > before_used

            clips = user_a.get(f'/projects/{pid}/clips').json()
            assert len(clips) >= 1
            c1 = clips[0]
            assert c1['score_is_estimate'] is True
            assert 'AI' in c1['score_label']
            assert 'estimate' in c1['score_disclaimer'].lower()

            # 6. Cross-user tenant isolation
            assert user_b.get(f'/projects/{pid}').status_code == 404
            assert user_b.get(f'/projects/{pid}/clips').status_code == 404
            assert user_b.delete(f'/projects/{pid}').status_code == 404

            # 7. Natural-language AI Auto-Edit -> real FFmpeg render -> ffprobe verification
            ae = user_a.post(
                f'/projects/{pid}/auto-edit',
                json={
                    'prompt': 'Turn this video into a cinematic 10-second TikTok with animated captions, smooth transitions, dynamic zoom, background music and engaging visual effects.',
                    'clip_index': 1,
                },
            )
            assert ae.status_code == 200, ae.text
            ae_json = ae.json()
            assert ae_json['size_bytes'] > 5000
            assert ae_json['width'] == 1080 and ae_json['height'] == 1920
            assert any('animated_captions' in e for e in ae_json['effects_applied'])
            assert any('color_grade(cinematic)' in e for e in ae_json['effects_applied'])
            assert any('background_music' in e for e in ae_json['effects_applied'])
            assert any('dynamic_zoom' in e for e in ae_json['effects_applied'])
            dl_ae = user_a.get(ae_json['download'])
            assert dl_ae.status_code == 200 and len(dl_ae.content) == ae_json['size_bytes']
            rev_path = tmp / pid / f"edit-{ae_json['revision']}.mp4"
            probe_out = subprocess.check_output(
                ['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type,width,height', '-of', 'json', str(rev_path)],
                text=True,
            )
            streams = json.loads(probe_out)['streams']
            types = {s['codec_type'] for s in streams}
            assert 'video' in types and 'audio' in types

            # Exports history populated
            assert len(user_a.get('/api/exports').json()) >= 1

            # Notifications populated
            notifs = user_a.get('/api/notifications').json()
            assert notifs['unread_count'] >= 1

            # Templates CRUD
            tpl = user_a.post('/api/templates', json={'name': 'Cinematic TikTok', 'aspect_ratio': '9:16', 'prompt_preset': 'cinematic 30s tiktok'})
            assert tpl.status_code == 201
            tid = tpl.json()['id']
            assert any(t['id'] == tid for t in user_a.get('/api/templates').json())
            assert user_a.delete(f'/api/templates/{tid}').status_code == 200

            # 8. Stripe signed webhooks: subscription activation, credit pack, invoice paid/failed, cancel
            alice_acct_id = None
            with __import__('contextlib').closing(__import__('clipper.accounts', fromlist=['connect']).connect(api.db_path())) as conn:
                alice_acct_id = conn.execute("SELECT id FROM accounts WHERE email='alice@clippa.test'").fetchone()['id']

            def send_wh(evt: dict) -> None:
                raw = json.dumps(evt).encode('utf-8')
                res = user_a.post('/api/billing/webhook', content=raw, headers={'stripe-signature': _stripe_sig(raw, 'whsec_test_clippa_123')})
                assert res.status_code == 200, res.text

            send_wh({
                'id': 'evt_sub_1',
                'type': 'checkout.session.completed',
                'data': {'object': {
                    'id': 'cs_1', 'mode': 'subscription', 'customer': 'cus_alice_1', 'subscription': 'sub_1',
                    'metadata': {'account_id': alice_acct_id, 'plan': 'pro', 'interval': 'month'},
                }},
            })
            assert user_a.get('/auth/me').json()['plan'] == 'pro'

            send_wh({
                'id': 'evt_pack_1',
                'type': 'checkout.session.completed',
                'data': {'object': {
                    'id': 'cs_pack_1', 'mode': 'payment', 'customer': 'cus_alice_1', 'payment_intent': 'pi_1',
                    'amount_total': 1200, 'currency': 'eur', 'payment_status': 'paid',
                    'metadata': {'account_id': alice_acct_id, 'kind': 'credit_pack', 'pack_id': 'pack_100', 'minutes': '100'},
                }},
            })
            assert user_a.get('/auth/me').json()['extra_credits'] == 100
            assert len(user_a.get('/api/billing/invoices').json()) >= 1
            assert len(user_a.get('/api/billing/credit-transactions').json()) >= 1

            send_wh({
                'id': 'evt_inv_fail',
                'type': 'invoice.payment_failed',
                'data': {'object': {'id': 'in_fail_1', 'customer': 'cus_alice_1', 'amount_due': 4900, 'currency': 'usd'}},
            })
            assert user_a.get('/api/billing/me').json()['subscription']['status'] == 'past_due'

            send_wh({
                'id': 'evt_sub_del',
                'type': 'customer.subscription.deleted',
                'data': {'object': {'id': 'sub_1', 'customer': 'cus_alice_1'}},
            })
            assert user_a.get('/auth/me').json()['plan'] == 'free'

            # 9. Admin RBAC: ordinary users get 403; admin gets 200 & real telemetry
            for route in ('/api/admin/overview', '/api/admin/users', '/api/admin/revenue', '/api/admin/queue', '/api/admin/system', '/api/admin/plans', '/api/admin/features', '/api/admin/audit-logs', '/api/admin/support'):
                assert user_a.get(route).status_code == 403, route
                assert admin_c.get(route).status_code == 200, route

            sys_tel = admin_c.get('/api/admin/system').json()
            assert sys_tel['host']['ram_total_gb'] > 0
            assert sys_tel['queue']['backend'] == 'sqlite-wal'
            assert sys_tel['database']['backend'] == 'sqlite-local'

            # Admin edits plan config & grants credits & checks audit log
            up_plan = admin_c.put('/api/admin/plans/starter', json={'monthly_price_cents': 2500, 'minutes_allowance': 200})
            assert up_plan.status_code == 200 and up_plan.json()['monthly_price_cents'] == 2500
            assert admin_c.post(f'/api/admin/users/{alice_acct_id}/credits', json={'delta': 50, 'reason': 'Support grant'}).status_code == 200
            assert user_a.get('/auth/me').json()['extra_credits'] == 150
            assert len(admin_c.get('/api/admin/audit-logs').json()) >= 2

            # Support ticket flow
            tk = user_a.post('/api/support/tickets', json={'subject': 'Help with captions', 'message': 'Testing support ticket flow end to end.'})
            assert tk.status_code == 201
            tk_id = tk.json()['id']
            assert admin_c.patch(f'/api/admin/support/{tk_id}', json={'status': 'resolved', 'admin_reply': 'Fixed!'}).status_code == 200

            # 10. Service restart job recovery test
            fake_job = queue_worker.enqueue_job(api.db_path(), owner=alice_acct_id, project_id=pid, job_type='clip_project', plan='pro')
            queue_worker.mark_running(api.db_path(), fake_job['id'], 'Simulated pre-crash run')
            recovered_ids = queue_worker.recover_interrupted_jobs(api.db_path(), lambda item: queue_worker.mark_complete(api.db_path(), item['id'], 'Recovered done'))
            assert fake_job['id'] in recovered_ids
            after_rec = queue_worker.get_job(api.db_path(), fake_job['id'])
            assert after_rec['status'] == 'complete'
            assert any('Recovered after server restart' in l['message'] for l in after_rec['logs'])

            # 11. Authorized URL import + real Faster-Whisper transcription + SRT/VTT + tracking + 16:9/1:1 reframing
            import functools
            import http.server
            import threading
            from clipper import ingestion

            class _QuietHandler(http.server.SimpleHTTPRequestHandler):
                def log_message(self, format, *args):
                    pass

            handler = functools.partial(_QuietHandler, directory=str(tmp))
            httpd = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
            port = httpd.server_address[1]
            srv_thread = threading.Thread(target=httpd.serve_forever, daemon=True)
            srv_thread.start()
            orig_validate = ingestion.validate_public_url
            orig_download = ingestion.download_remote_media
            orig_inspect = ingestion.inspect_remote_media
            test_url = f'http://127.0.0.1:{port}/source_test.mp4'
            try:
                ingestion.validate_public_url = lambda url, resolve_dns=True: url if url == test_url else orig_validate(url, resolve_dns=resolve_dns)
                def _local_dl(url, dest_dir, **_kwargs):
                    if url == test_url:
                        dest = Path(dest_dir) / 'remote_src.mp4'
                        shutil.copy2(vid, dest)
                        return dest, {'source_url': url, 'title': 'Authorized Local Speech Video'}
                    return orig_download(url, dest_dir)
                ingestion.download_remote_media = _local_dl
                ingestion.inspect_remote_media = lambda url: (
                    {'url': url, 'title': 'Authorized Local Speech Video', 'duration': 20.0}
                    if url == test_url else orig_inspect(url))

                imp = user_a.post('/projects/import-url', json={'url': test_url, 'query': 'hook'})
                assert imp.status_code == 202, imp.text
                imp_pid = imp.json()['id']
                imp_st = _wait_project(user_a, imp_pid, timeout_s=120.0)
                assert imp_st['status'] == 'complete', imp_st
                tr = user_a.get(f'/projects/{imp_pid}/transcript')
                assert tr.status_code == 200 and len(tr.json().get('words') or []) >= 3, tr.text
                srt = user_a.get(f'/projects/{imp_pid}/clips/1/captions.srt')
                vtt = user_a.get(f'/projects/{imp_pid}/clips/1/captions.vtt')
                assert srt.status_code == 200 and '-->' in srt.text, srt.text
                assert vtt.status_code == 200 and vtt.text.startswith('WEBVTT'), vtt.text
                trk = user_a.get(f'/projects/{imp_pid}/clips/1/tracking')
                assert trk.status_code == 200 and isinstance(trk.json(), dict)

                # Multi-ratio reframing: 16:9 (1920x1080) and 1:1 (1080x1080)
                for ratio, expected_dims in (('16:9', (1920, 1080)), ('1:1', (1080, 1080))):
                    ae_r = user_a.post(
                        f'/projects/{imp_pid}/auto-edit',
                        json={'prompt': f'Clean {ratio} edit with captions', 'clip_index': 1, 'aspect_ratio': ratio},
                    )
                    assert ae_r.status_code == 200, ae_r.text
                    rev_file = tmp / imp_pid / f"edit-{ae_r.json()['revision']}.mp4"
                    dims_out = subprocess.check_output(
                        ['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', str(rev_file)],
                        text=True,
                    ).strip()
                    assert dims_out == f'{expected_dims[0]},{expected_dims[1]}', dims_out
            finally:
                ingestion.validate_public_url = orig_validate
                ingestion.download_remote_media = orig_download
                ingestion.inspect_remote_media = orig_inspect
                httpd.shutdown()
                httpd.server_close()

            # 12. HMAC gateway auth check
            os.environ['CLIPPER_GATEWAY_SECRET'] = 'gw_test_secret_987'
            os.environ['CLIPPER_REQUIRE_GATEWAY_HMAC'] = '1'
            try:
                assert user_a.get('/api/social-formats').status_code == 401
                ts = str(int(time.time()))
                msg = f'{ts}.GET./api/social-formats?.'.encode('utf-8')
                sig = hmac.new(b'gw_test_secret_987', msg, hashlib.sha256).hexdigest()
                ok_gw = user_a.get('/api/social-formats', headers={'X-Clipper-Timestamp': ts, 'X-Clipper-Signature': sig})
                assert ok_gw.status_code == 200, ok_gw.text
            finally:
                os.environ.pop('CLIPPER_REQUIRE_GATEWAY_HMAC', None)
                os.environ.pop('CLIPPER_GATEWAY_SECRET', None)

            # 13. GDPR retention cleanup deletes backdated project while preserving current project
            old_dir = tmp / imp_pid
            old_ts = time.time() - (61 * 86400)  # Alice retention_days=60
            os.utime(old_dir, (old_ts, old_ts))
            removed_count = api.cleanup_expired_projects(api.db_path(), tmp)
            assert removed_count == 1
            assert not old_dir.exists()
            assert (tmp / pid).exists()

            # 14. GDPR data export, project delete, and account erasure
            exp = user_a.get('/api/account/export')
            assert exp.status_code == 200 and exp.json()['account']['email'] == 'alice@clippa.test'
            assert user_a.delete(f'/projects/{pid}').status_code == 200
            assert not (tmp / pid).exists()
            del_acct = user_a.request('DELETE', '/api/account', json={'password': 'NewStrongPassword456!'})
            assert del_acct.status_code == 200
            assert user_a.get('/auth/me').status_code == 401
        finally:
            for k, v in prev_env.items():
                if v is None:
                    os.environ.pop(k, None)
                else:
                    os.environ[k] = v
