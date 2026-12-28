"""Synthetic local accounts, fixed job artifacts and mocked worker only."""
import json
from pathlib import Path
import threading
import time
import sqlite3

import pytest
from fastapi.testclient import TestClient

from clipper import accounts, api, native_stickman as s

BASE = "/api/native/stickman"
NONCE = "a" * 64
VOICE = "local:kokoro:am_michael"
PAYLOAD = {"mode": "story", "title": "Synthetic paper boat", "lane": "comedy",
           "characters": 2, "voice": VOICE,
           "beats": [{"text": t, "emotion": e} for t, e in zip(
               ("One sheet makes a boat.", "Fold the corners carefully.", "The wind catches it.", "It floats at last."),
               s.EMOTIONS)],
           "captions_enabled": True, "acknowledged_presets": True}


@pytest.fixture
def local(tmp_path, monkeypatch):
    root = tmp_path / "engine"
    root.mkdir()
    db = root / "jobs.db"
    first = accounts.register(db, "synthetic-a@example.invalid", "synthetic-password-one")
    second = accounts.register(db, "synthetic-b@example.invalid", "synthetic-password-two")
    alice = accounts.create_session(db, first)
    bob = accounts.create_session(db, second)
    monkeypatch.setattr(api, "ROOT", root)
    monkeypatch.setattr(api, "_NATIVE_CLOUD_TOKEN", NONCE)
    monkeypatch.setenv("CLIPEX_NATIVE_AI_SETTINGS", "1")
    monkeypatch.setenv("CLIPPER_REQUIRE_GATEWAY_HMAC", "0")
    ready = {"available": True, "story_available": True, "story_reason": None,
             "voices": [{"id": VOICE, "label": "Fixture", "locale": "en-US", "gender": "Local"}]}
    monkeypatch.setattr(s, "status", lambda _: ready)
    started, release = threading.Event(), threading.Event()

    def worker(dest, payload, timeout):
        assert payload["action"] == "render"
        assert timeout == s.MAX_RUNTIME
        assert payload["options"]["acknowledged_presets"] is True
        started.set()
        if not release.wait(5):
            return {"ok": False, "error": "runtime"}
        (dest / "story.mp4").write_bytes(b"synthetic-video-fixture")
        for i in range(1, 5):
            (dest / f"keyframe_{i}.png").write_bytes(b"synthetic-keyframe-fixture")
        return {"ok": True, "frames": 604, "caption_timing": "phrase-estimated"}

    monkeypatch.setattr(s, "_command", worker)

    def client(token=None, nonce=NONCE, origin="app://clipper", peer="127.0.0.1"):
        headers = {"Origin": origin}
        if nonce is not None:
            headers["X-CLIPEX-Native-AI-Token"] = nonce
        return TestClient(api.app, base_url="http://127.0.0.1:8000",
                          client=(peer, 43210), headers=headers,
                          cookies={api.COOKIE: token} if token else {})
    yield root, db, first, second, alice, bob, client, started, release
    release.set()
    if started.is_set():
        # Don't leave a fake worker holding the Python process semaphore.
        limit = time.monotonic() + 6
        while time.monotonic() < limit:
            if s.JOB_LANE.acquire(blocking=False):
                s.JOB_LANE.release()
                break
            time.sleep(.02)


def test_native_exact_preflight_and_auth(local, monkeypatch):
    root, db, first, second, alice, bob, client, started, release = local
    c = client(alice)
    assert c.get(BASE + "/status").status_code == 200
    assert client(alice, nonce=None).get(BASE + "/status").status_code == 403
    assert client(alice, nonce="b"*64).get(BASE + "/status").status_code == 403
    assert client(alice, origin="https://clipper.chaseros.eu").get(BASE + "/status").status_code == 403
    assert client(alice, origin="http://127.0.0.1:8000").get(BASE + "/status").status_code == 403
    assert client(alice, peer="198.51.100.10").get(BASE + "/status").status_code == 403
    assert client().get(BASE + "/status").status_code == 401
    for name in ("X-Forwarded-For", "X-Forwarded-Proto", "Forwarded", "Authorization",
                 "X-Clipper-Upload-Token", "X-Clipper-Signature"):
        assert c.get(BASE + "/status", headers={name: "fixture"}).status_code == 403
    assert c.post(BASE + "/jobs", content=b"x"*4097, headers={"Content-Type": "application/json"}).status_code == 413
    assert c.post(BASE + "/jobs", json={**PAYLOAD, "url": "https://example.invalid"}).status_code == 422
    assert not started.is_set()

    pre = client(nonce=None)
    headers = {"Access-Control-Request-Headers": "cache-control, pragma, x-clipex-native-ai-token"}
    for path, method in (("/status", "GET"), ("/jobs", "POST"), ("/jobs", "GET"),
                         ("/jobs/"+"a"*32, "DELETE"), ("/jobs/"+"a"*32+"/media", "GET"),
                         ("/jobs/"+"a"*32+"/keyframes/1", "GET")):
        r = pre.options(BASE + path, headers={**headers, "Access-Control-Request-Method": method})
        assert r.status_code == 200
        assert r.headers["Access-Control-Allow-Origin"] == "app://clipper"
        assert r.headers["Access-Control-Allow-Methods"] == method
        assert "no-store" in r.headers["Cache-Control"]
    assert pre.options(BASE + "/jobs", headers={**headers, "Access-Control-Request-Method": "DELETE"}).status_code == 403
    assert pre.options(BASE + "/jobs", headers={"Access-Control-Request-Method":"POST", "Access-Control-Request-Headers":"authorization,x-clipex-native-ai-token"}).status_code == 403
    assert pre.options(BASE + "/jobs").status_code == 403
    assert pre.options(BASE + "/jobs/"+"a"*32+"/keyframes/1/regenerate", headers={**headers,"Access-Control-Request-Method":"POST"}).status_code == 404
    assert client(alice, nonce=None).options(BASE + "/jobs", headers={**headers,"Access-Control-Request-Method":"POST"}).status_code == 403
    assert client(nonce=None, origin="http://127.0.0.1:8000").options(BASE+"/jobs", headers={**headers,"Access-Control-Request-Method":"POST"}).status_code == 403
    assert not started.is_set()
    # Preflight negotiation never authorizes the following request.
    assert pre.post(BASE+"/jobs", json=PAYLOAD).status_code == 403
    monkeypatch.setenv("CLIPPER_REQUIRE_GATEWAY_HMAC", "1")
    assert c.get(BASE+"/status").status_code == 404
    monkeypatch.setenv("CLIPPER_REQUIRE_GATEWAY_HMAC", "0")
    monkeypatch.setenv("CLIPEX_NATIVE_AI_SETTINGS", "0")
    assert c.get(BASE+"/status").status_code == 404


def test_running_and_ready_owner_isolation_ranges_revoke_and_delete(local):
    root, db, first, second, alice, bob, client, started, release = local
    c, other = client(alice), client(bob)
    response = c.post(BASE+"/jobs", json=PAYLOAD)
    assert response.status_code == 202, response.text
    job = response.json()
    assert job["status"] == "running" and job["media_url"] is None and not job["keyframes"]
    path = BASE + "/jobs/" + job["id"]
    assert started.wait(3)
    assert c.get(path).json()["status"] == "running"
    assert c.get(path+"/media").status_code == 404
    assert c.get(path+"/keyframes/1").status_code == 404
    assert c.delete(path).status_code == 409
    assert other.get(path).status_code == 404
    assert other.get(path+"/media").status_code == 404
    assert other.delete(path).status_code == 404
    assert other.get(BASE+"/jobs").json() == {"jobs": []}
    assert other.post(BASE+"/jobs", json=PAYLOAD).status_code == 429
    release.set()
    for _ in range(100):
        ready = c.get(path).json()
        if ready["status"] != "running":
            break
        time.sleep(.03)
    assert ready["status"] == "ready", ready
    assert ready["music"] is False and ready["audio"] == "offline_narration_only"
    assert len(ready["keyframes"]) == 4 and all(k["qa_ok"] for k in ready["keyframes"])
    assert c.get(BASE+"/jobs").json()["jobs"][0]["id"] == job["id"]
    media = c.get(path+"/media", headers={"Range":"bytes=0-8"})
    assert media.status_code == 206 and media.content == b"synthetic"
    assert "no-store" in media.headers["Cache-Control"]
    assert c.get(path+"/keyframes/1").status_code == 200
    assert client(alice, nonce=None).get(path+"/media").status_code == 403
    assert other.get(path+"/keyframes/1").status_code == 404
    dest = root/"native-stickman"/first/job["id"]
    (dest/"keyframe_1.png").write_bytes(b"tampered")
    assert c.get(path+"/keyframes/1").status_code == 404
    accounts.revoke_session(db, alice)
    assert c.get(path+"/media").status_code == 401
    assert c.get(path).status_code == 401
    renewed = client(accounts.create_session(db, first))
    assert renewed.delete(path).status_code == 200
    assert not dest.exists()
    assert renewed.get(path).status_code == 404
    assert not s.list_jobs(db, first)


@pytest.mark.parametrize("bad", [
    {"provider_mode":"cloud"}, {"mode":"silent_preset"}, {"characters":True},
    {"voice":"https://example.invalid"}, {"voice":"windows:Microsoft David Desktop"}, {"voice":"local:kokoro:af_heart"}, {"acknowledged_presets":False},
    {"beats":[{"text":"x","emotion":"shock"}]*3}, {"title":"{\\pos(1,2)}"},
    {"beats":[{"text":"long "*14,"emotion":"shock"}]*4},
])
def test_validate_refuses_arbitrary_options(bad):
    with pytest.raises(s.Invalid):
        s.validate({**PAYLOAD, **bad})


def test_recover_stale_job_no_reuse(local):
    root, db, first, second, alice, bob, client, started, release = local
    job = "e"*32
    dest = s._job_dir(root, first, job, create=True)
    (dest/"story.mp4").write_bytes(b"partial")
    with s._connect(db) as c:
        c.execute("INSERT INTO native_stickman_jobs VALUES (?,?,?,?,?,?,NULL,NULL)",
                  (job, first, "stale", "running", json.dumps(PAYLOAD), time.time()))
    s.recover(db, root)
    item = s.read(db, first, job, root)
    assert item["status"] == "failed" and item["media_url"] is None
    assert not dest.exists()
    assert s.file(db, root, first, job) is None
    assert s.read(db, second, job) is None


def test_runtime_failure_and_space_cap(local, monkeypatch):
    root, db, first, second, alice, bob, client, started, release = local
    monkeypatch.setattr(s, "_command", lambda *args: {"ok":False,"error":"beat_3_too_long"})
    c = client(alice)
    resp = c.post(BASE+"/jobs", json=PAYLOAD)
    assert resp.status_code == 202
    path = BASE + "/jobs/" + resp.json()["id"]
    for _ in range(100):
        job = c.get(path).json()
        if job["status"] != "running": break
        time.sleep(.02)
    assert job["status"] == "failed" and "Scene 3" in job["error"] and job["media_url"] is None
    assert c.get(path+"/keyframes/1").status_code == 404
    assert not (root/"native-stickman"/first/job["id"]).exists()
    monkeypatch.setattr(s, "MIN_FREE", 100*1024**4)
    assert c.post(BASE+"/jobs", json=PAYLOAD).status_code == 503


def test_account_delete_clears_native_jobs(local):
    root, db, first, second, alice, bob, client, started, release = local
    job = "f"*32
    dest = s._job_dir(root, first, job, create=True)
    (dest/"story.mp4").write_bytes(b"fixture")
    with s._connect(db) as c:
        c.execute("INSERT INTO native_stickman_jobs VALUES (?,?,?,?,?,?,?,NULL)",
                  (job, first, s.RUN_ID, "failed", json.dumps(PAYLOAD), time.time(),"fixture"))
    with s.account_deletion(db, root, first, enabled=True):
        assert not dest.exists()
        assert s.read(db, first, job) is None
        accounts.delete_account(db, first)
    assert client(alice).get(BASE+"/status").status_code == 401



def test_retired_public_generator_paths_and_openapi(local):
    root, db, first, second, alice, bob, client, started, release = local
    c = client(alice)
    for path in ("/api/generator", "/api/generator/presets", "/api/generator/status",
                 "/api/generator/storyboards", "/api/generator/shorts", "/api/generator/batches",
                 "/api/generator/jobs/"+"a"*32, "/api/generator/jobs/"+"a"*32+"/keyframes/1",
                 "/api/generator/jobs/"+"a"*32+"/keyframes/1/regenerate",
                 "/api/generator/quote", "/api/generator/youtube"):
        assert c.get(path).status_code == 404
        assert c.post(path, json={"manifest_path": "forbidden"}).status_code == 404
    assert not any(path.startswith(("/api/generator","/api/native/stickman")) for path in api.app.openapi()["paths"])
    assert not started.is_set()


def test_actual_full_native_route_if_explicitly_requested(tmp_path, monkeypatch):
    # Optional actual configured local Kokoro integration, not
    # run by CI. Uses only synthetic account + original plain narration lines.
    import os
    if os.environ.get("CLIPEX_STICKMAN_REAL_TEST") != "1":
        pytest.skip("Explicit local render QA only")
    root = tmp_path / "engine"
    root.mkdir()
    db = root / "jobs.db"
    first = accounts.register(db, "fixture-render@example.invalid", "synthetic-password-one")
    second = accounts.register(db, "fixture-other@example.invalid", "synthetic-password-two")
    cookie = accounts.create_session(db, first)
    other_cookie = accounts.create_session(db, second)
    monkeypatch.setattr(api, "ROOT", root)
    monkeypatch.setattr(api, "_NATIVE_CLOUD_TOKEN", NONCE)
    monkeypatch.setenv("CLIPEX_NATIVE_AI_SETTINGS", "1")
    monkeypatch.setenv("CLIPPER_REQUIRE_GATEWAY_HMAC", "0")
    headers={"Origin":"app://clipper","X-CLIPEX-Native-AI-Token":NONCE}
    c=TestClient(api.app, base_url="http://127.0.0.1:8000",client=("127.0.0.1",43210),
                 cookies={api.COOKIE:cookie},headers=headers)
    other=TestClient(api.app,base_url="http://127.0.0.1:8000", client=("127.0.0.1",43210),
                     cookies={api.COOKIE:other_cookie},headers=headers)
    status=c.get(BASE+"/status").json()
    assert status["story_available"],status
    requested=os.environ.get("CLIPEX_STICKMAN_TEST_VOICE","local:kokoro:am_michael")
    assert requested in {v["id"] for v in status["voices"]}, status
    voice=requested
    payload={**PAYLOAD,"voice":voice}
    r=c.post(BASE+"/jobs",json=payload)
    assert r.status_code==202,r.text
    job_id=r.json()["id"]
    path=BASE+"/jobs/"+job_id
    limit=time.monotonic()+240
    while time.monotonic()<limit:
        ready=c.get(path).json()
        if ready["status"]!="running":break
        time.sleep(1)
    assert ready["status"]=="ready",ready
    mp4=s.file(db,root,first,job_id)
    assert mp4 and mp4.stat().st_size>10000
    assert c.get(path+"/media",headers={"Range":"bytes=0-63"}).status_code==206
    assert other.get(path+"/media").status_code==404
    assert all(c.get(path+f"/keyframes/{i}").status_code==200 for i in range(1,5))
    assert other.get(path+"/keyframes/1").status_code==404
    assert not ready["music"] and ready["audio"]=="offline_narration_only" and ready["duration_s"]==20.13
    # Worker decoded every frame and measured audio; additionally verify frame
    # count and codec again from the exact published, digest-checked output.
    import subprocess
    from clipper import media_env
    result=json.loads(subprocess.run([media_env.ffprobe_bin(),"-v","error","-count_frames",
                  "-show_streams","-show_format","-of","json",str(mp4)],check=True,
                  capture_output=True,text=True,timeout=40,env=s._env(mp4.parent)).stdout)
    video=next(x for x in result["streams"] if x["codec_type"]=="video")
    audio=next(x for x in result["streams"] if x["codec_type"]=="audio")
    assert video["nb_read_frames"]=="604" and video["width"]==1080 and video["height"]==1920
    assert video["codec_name"]=="h264" and audio["codec_name"]=="aac"
    assert abs(float(result["format"]["duration"])-20.1333)<.08
    print("ACTUAL_SYNTHETIC_PROOF",json.dumps({"frames":604,"bytes":mp4.stat().st_size,
              "duration":result["format"]["duration"],"voice":voice,"sha256":s._digest(mp4)}))



def test_no_local_kokoro_config_is_explicitly_unavailable(tmp_path, monkeypatch):
    for name in ("CLIPPER_KOKORO_MODEL","CLIPPER_KOKORO_VOICES","CLIPPER_KOKORO_PYTHON",
                 "CLIPPER_KOKORO_EXTRA_SITE_PACKAGES","CLIPPER_KOKORO_WHISPER_MODEL"):
        monkeypatch.delenv(name,raising=False)
    monkeypatch.setattr(s,"_command",lambda *a: pytest.fail("unconfigured voice attempted worker"))
    status=s.status(tmp_path)
    assert status["story_available"] is False and status["voices"]==[]
    assert "Kokoro" in status["story_reason"]

def test_native_voice_contract_projects_expanded_faceless_metadata(tmp_path, monkeypatch):
    from clipper import faceless_kokoro, native_stickman_worker
    choices = list(faceless_kokoro.VOICE_CHOICES.values())
    michael = next(v for v in choices if v["id"] == VOICE)
    assert len(choices) == 28 and "style" in michael
    monkeypatch.setattr(faceless_kokoro, "status", lambda: {
        "choices": [*choices, {"id": VOICE, "label": None, "locale": "en-US", "gender": "Malformed"}]
    })
    projected = native_stickman_worker._voices()
    expected = {key: michael[key] for key in ("id", "label", "locale", "gender")}
    assert projected == [expected]
    monkeypatch.setattr(faceless_kokoro, "config", lambda: {"model": "fixture-local"})
    monkeypatch.setattr(s, "_probe_cached", lambda *_: {"ok": True, "voices": projected})
    state = s.status(tmp_path)
    assert state["story_available"] is True and state["voices"] == [expected]
