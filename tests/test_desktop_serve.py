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


if __name__ == "__main__":
    unittest.main()
