"""Exercise the actual packaged server startup and local auth on loopback."""
import http.cookiejar
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request


def _env(root: Path) -> dict:
    env = {k: v for k, v in os.environ.items()
           if not k.startswith(("CLIPPER_", "SUPABASE_", "R2_", "STRIPE_"))}
    env.update(CLIPPER_DATA=str(root / "data"), CLIPPER_COOKIE_SECURE="0",
               CLIPPER_ORIGIN="app://clipper", PYTHONUTF8="1")
    if os.environ.get("CLIPPER_BIN"):
        env["CLIPPER_BIN"] = os.environ["CLIPPER_BIN"]
    return env


def _stop(proc: subprocess.Popen) -> None:
    if proc.poll() is not None:
        return
    if os.name == "nt":
        subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            pass
    else:
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()


class DesktopServeTests(unittest.TestCase):
    def _ready(self, proc: subprocess.Popen, log: Path, seconds: int = 120):
        client = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        deadline = time.monotonic() + seconds
        base = None
        while time.monotonic() < deadline:
            self.assertIsNone(proc.poll(), "Desktop server exited: " + log.read_text(errors="replace")[-2000:])
            for line in log.read_text(errors="replace").splitlines():
                if line.startswith("CLIPEX_ENGINE_PORT="):
                    port = int(line.split("=", 1)[1])
                    self.assertGreater(port, 0)
                    base = f"http://127.0.0.1:{port}"
            if base:
                try:
                    with client.open(base + "/health", timeout=2) as res:
                        if json.load(res)["status"] == "ok":
                            return base, client
                except (OSError, urllib.error.URLError):
                    pass
            time.sleep(0.25)
        self.fail("Desktop health never became ready: " + log.read_text(errors="replace")[-2000:])

    def test_dynamic_port_health_and_auth_survive_restart(self):
        repo = Path(__file__).resolve().parents[1]
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            env = _env(root)
            email = "desktop-smoke@example.invalid"
            password = secrets.token_urlsafe(24)
            for run in range(2):
                log = root / f"server-{run}.log"
                with log.open("wb") as output:
                    proc = subprocess.Popen([sys.executable, "-m", "clipper.desktop_serve"],
                                            cwd=repo, env=env, stdout=output,
                                            stderr=subprocess.STDOUT)
                    try:
                        base, client = self._ready(proc, log)
                        def request(path, data=None):
                            body = json.dumps(data).encode() if data is not None else None
                            req = urllib.request.Request(base + path, data=body,
                                headers={"Content-Type": "application/json", "Origin": "app://clipper"})
                            with client.open(req, timeout=15) as result:
                                return result.status, json.load(result)
                        if run == 0:
                            self.assertEqual(request("/auth/register", {"email": email, "password": password})[0], 201)
                        self.assertEqual(request("/auth/login", {"email": email, "password": password})[0], 200)
                        self.assertEqual(request("/auth/me")[1]["email"], email)
                    finally:
                        _stop(proc)

    def test_watch_pid_stops_server_when_owner_exits(self):
        repo = Path(__file__).resolve().parents[1]
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            log = root / "server.log"
            owner = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(4)"])
            proc = None
            try:
                with log.open("wb") as output:
                    proc = subprocess.Popen(
                        [sys.executable, "-m", "clipper.desktop_serve", "--watch-pid", str(owner.pid)],
                        cwd=repo, env=_env(root), stdout=output, stderr=subprocess.STDOUT)
                    self._ready(proc, log)
                    self.assertIsNone(proc.poll(), "Server exited while the owner was still running")
                    owner.wait(timeout=30)
                    self.assertIsNotNone(proc.wait(timeout=15), "Server did not stop after its owner exited")
            finally:
                if owner.poll() is None:
                    _stop(owner)
                if proc is not None:
                    _stop(proc)

    @staticmethod
    def _set_role(data_dir, email, role):
        import sqlite3
        from contextlib import closing
        with closing(sqlite3.connect(data_dir / "jobs.db", timeout=15)) as db, db:
            assert db.execute("UPDATE accounts SET role=? WHERE email=?", (role, email)).rowcount == 1

    def test_stable_port_fallback_and_allowlisted_env_loading(self):
        import socket
        repo = Path(__file__).resolve().parents[1]
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            data_dir = root / "data"
            data_dir.mkdir(parents=True, exist_ok=True)
            # Pick a free preferred port for isolation from any running desktop app.
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
                probe.bind(("127.0.0.1", 0))
                preferred = probe.getsockname()[1]

            (data_dir / ".env").write_text(
                "\n".join([
                    f"CLIPPER_DESKTOP_PORT={preferred}",
                    "CLIPPER_SOCIAL_REDIRECT_BASE=https://oauth.clipex.test",
                    "YOUTUBE_CLIENT_ID=yt-desktop-cid",
                    "YOUTUBE_CLIENT_SECRET=yt-desktop-secret",
                    # Disallowed security overrides must be ignored.
                    "CLIPPER_ENFORCE_ENTITLEMENTS=0",
                    "CLIPPER_FREE_MODE=0",
                    "PYTHONPATH=C:\\bad-path",
                ]) + "\n",
                encoding="utf-8",
            )
            env = _env(root)
            env["CLIPPER_ENFORCE_ENTITLEMENTS"] = "1"
            log1 = root / "stable-1.log"
            with log1.open("wb") as out:
                proc = subprocess.Popen(
                    [sys.executable, "-m", "clipper.desktop_serve"],
                    cwd=repo, env=env, stdout=out, stderr=subprocess.STDOUT,
                )
                try:
                    base, client = self._ready(proc, log1)
                    self.assertEqual(base, f"http://127.0.0.1:{preferred}")
                    self.assertIn("CLIPEX_ENGINE_PORT_FALLBACK=0", log1.read_text(errors="replace"))
                    # Register, log in, and inspect /api/social/platforms from the live engine.
                    email = "envtest@example.invalid"
                    password = secrets.token_urlsafe(24)
                    for path in ("/auth/register", "/auth/login"):
                        req = urllib.request.Request(
                            base + path,
                            data=json.dumps({"email": email, "password": password}).encode(),
                            headers={"Content-Type": "application/json", "Origin": "app://clipper"},
                        )
                        with client.open(req, timeout=15) as r:
                            self.assertEqual(r.status, 201 if path == "/auth/register" else 200)
                    # Customers only learn whether a platform is available; setup details are for operators.
                    with client.open(base + "/api/social/platforms", timeout=15) as r:
                        payload = json.load(r)
                    self.assertTrue(payload["platforms"][0].keys().isdisjoint({"redirect_uri", "missing_env"}))
                    self.assertTrue(payload.keys().isdisjoint({"redirect_base_source", "desktop_env_path", "desktop_env_loaded"}))
                    self._set_role(data_dir, email, "admin")
                    with client.open(base + "/api/social/platforms", timeout=15) as r:
                        payload = json.load(r)
                    self._set_role(data_dir, email, "user")
                    yt = next(p for p in payload["platforms"] if p["id"] == "youtube")
                    self.assertTrue(yt["configured"])
                    self.assertEqual(yt["redirect_uri"], "https://oauth.clipex.test/api/social/oauth/youtube/callback")
                    self.assertEqual(payload["redirect_base_source"], "env")
                    self.assertFalse(payload["redirect_uri_ephemeral"])
                    self.assertEqual(payload["desktop_env_loaded"], [str((data_dir / ".env").resolve())])
                    # Free native startup is deliberate; security enforcement and roles stay intact.
                    with client.open(base + "/auth/me", timeout=15) as r:
                        me = json.load(r)
                    self.assertTrue(me["free_mode"])
                    self.assertTrue(me["entitlements"]["enforced"])
                    self.assertEqual(me["entitlements"]["max_resolution"], "4k")
                    self.assertEqual(me["role"], "user")
                    checkout_req = urllib.request.Request(
                        base + "/api/billing/checkout",
                        data=json.dumps({"plan":"pro","interval":"month"}).encode(),
                        headers={"Content-Type":"application/json", "Origin":"app://clipper"},
                    )
                    with self.assertRaises(urllib.error.HTTPError) as ctx:
                        client.open(checkout_req, timeout=15)
                    self.assertEqual(ctx.exception.code, 403)
                finally:
                    _stop(proc)

            # Second restart with the preferred port occupied must fall back cleanly to another port.
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as blocker:
                # A closed prior listener may remain in TIME_WAIT on Unix. Use a fresh occupied port.
                blocker.bind(("127.0.0.1", 0))
                preferred = blocker.getsockname()[1]
                blocker.listen(1)
                (data_dir / ".env").write_text(f"CLIPPER_DESKTOP_PORT={preferred}\n", encoding="utf-8")
                log2 = root / "fallback.log"
                with log2.open("wb") as out:
                    proc2 = subprocess.Popen(
                        [sys.executable, "-m", "clipper.desktop_serve"],
                        cwd=repo, env=env, stdout=out, stderr=subprocess.STDOUT,
                    )
                    try:
                        base2, _ = self._ready(proc2, log2)
                        self.assertNotEqual(base2, f"http://127.0.0.1:{preferred}")
                        self.assertIn("CLIPEX_ENGINE_PORT_FALLBACK=1", log2.read_text(errors="replace"))
                    finally:
                        _stop(proc2)


if __name__ == "__main__":
    unittest.main()
