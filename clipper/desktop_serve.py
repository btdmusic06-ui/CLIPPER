"""Launch the packaged desktop engine on a stable loopback port (falling back to port 0)."""
import asyncio
import os
from pathlib import Path
import re
import socket
import sys
import threading

import uvicorn

DEFAULT_DESKTOP_PORT = 17845
_ALLOWED_ENV_PREFIXES = (
    "CLIPPER_SOCIAL_",
    "YOUTUBE_",
    "TIKTOK_",
    "INSTAGRAM_",
    "FACEBOOK_",
    "LINKEDIN_",
    "X_",
    "R2_",
)
_ALLOWED_ENV_KEYS = frozenset({
    "CLIPPER_PUBLIC_URL",
    "CLIPPER_DESKTOP_PORT",
    "CLIPPER_TOKEN_ENCRYPTION_KEY",
})


def _is_allowed_desktop_env_key(key: str) -> bool:
    return key in _ALLOWED_ENV_KEYS or key.startswith(_ALLOWED_ENV_PREFIXES)


def _read_env_file(path: Path) -> dict[str, str]:
    try:
        from dotenv import dotenv_values
        return {str(k): str(v) for k, v in dotenv_values(path).items() if k and v is not None}
    except ImportError:
        values: dict[str, str] = {}
        for raw_line in path.read_text(encoding="utf-8", errors="ignore").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key:
                values[key] = val
        return values


def load_desktop_env() -> list[str]:
    """Load allowlisted OAuth/storage config from user data .env files without overriding process env."""
    candidates: list[Path] = []
    data_dir = (os.environ.get("CLIPPER_DATA") or "").strip()
    if data_dir:
        d = Path(data_dir)
        candidates.extend([d / ".env", d.parent / ".env"])
    home_dir = (os.environ.get("CLIPPER_HOME") or "").strip()
    if home_dir:
        candidates.append(Path(home_dir).parent / ".env")

    seen: set[str] = set()
    loaded: list[str] = []
    for path in candidates:
        try:
            resolved = str(path.resolve())
        except OSError:
            resolved = str(path)
        if resolved in seen or not path.is_file():
            continue
        seen.add(resolved)
        for key, value in _read_env_file(path).items():
            if _is_allowed_desktop_env_key(key) and key not in os.environ and value != "":
                os.environ[key] = value
        loaded.append(resolved)
    os.environ["CLIPEX_LOADED_ENV_FILES"] = os.pathsep.join(loaded)
    return loaded


def preferred_desktop_port() -> int:
    raw = (os.environ.get("CLIPPER_DESKTOP_PORT") or "").strip()
    if raw:
        try:
            parsed = int(raw)
            if 1 <= parsed <= 65535:
                return parsed
        except ValueError:
            pass
    return DEFAULT_DESKTOP_PORT


def bind_desktop_listener(preferred_port: int | None = None) -> tuple[socket.socket, int, bool]:
    """Bind loopback listener on preferred_port, falling back to OS-assigned port 0 if unavailable."""
    target = preferred_desktop_port() if preferred_port is None else preferred_port
    listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
        listener.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
    used_fallback = False
    try:
        listener.bind(("127.0.0.1", target))
    except OSError:
        used_fallback = True
        listener.close()
        listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            listener.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        listener.bind(("127.0.0.1", 0))
    listener.listen(socket.SOMAXCONN)
    port = int(listener.getsockname()[1])
    return listener, port, used_fallback


def _pid_alive(pid: int) -> bool:
    if pid <= 0:
        return False
    if os.name == "nt":
        import ctypes

        PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
        STILL_ACTIVE = 259
        kernel32 = ctypes.windll.kernel32
        handle = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
        if not handle:
            return False
        try:
            code = ctypes.c_ulong()
            if not kernel32.GetExitCodeProcess(handle, ctypes.byref(code)):
                return False
            return code.value == STILL_ACTIVE
        finally:
            kernel32.CloseHandle(handle)
    try:
        os.kill(pid, 0)
    except OSError:
        return False
    return True


class LoopbackHostOnly:
    """Serve only requests addressed to this computer by its loopback name.

    A website can point its own domain at 127.0.0.1 (DNS rebinding) and then call the engine as
    "same origin". The browser still sends that domain as Host, so it is refused here.
    """

    _HOST = re.compile(r'(?:127\.0\.0\.1|localhost)(?::\d{1,5})?')

    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] in ("http", "websocket"):
            hosts = [value.decode("latin-1") for name, value in scope.get("headers", []) if name.lower() == b"host"]
            if len(hosts) != 1 or not self._HOST.fullmatch(hosts[0].lower()):
                if scope["type"] == "websocket":
                    await send({"type": "websocket.close", "code": 1008})
                    return
                body = b'{"detail":"Use the CLIPEX app on this computer."}'
                await send({"type": "http.response.start", "status": 403, "headers": [
                    (b"content-type", b"application/json"), (b"content-length", str(len(body)).encode()),
                    (b"cache-control", b"no-store"),
                ]})
                await send({"type": "http.response.body", "body": body})
                return
        await self.app(scope, receive, send)


class DesktopServer(uvicorn.Server):
    def __init__(self, config: uvicorn.Config, watch_pid: int | None) -> None:
        super().__init__(config)
        self.watch_pid = watch_pid

    async def serve(self, sockets=None) -> None:  # type: ignore[override]
        watcher = asyncio.create_task(self._watch_parent()) if self.watch_pid else None
        # Pre-warm hardware/software capability probes in the background so the
        # first /api/capabilities request does not stall editor startup on Windows.
        def _warm_capabilities() -> None:
            try:
                from clipper import media_env
                media_env.capabilities()
            except Exception:
                pass
        threading.Thread(target=_warm_capabilities, daemon=True, name="capabilities-warmup").start()
        try:
            await super().serve(sockets=sockets)
        finally:
            if watcher:
                watcher.cancel()

    async def _watch_parent(self) -> None:
        # The Windows venv launcher can stay alive after Electron closes. Stop
        # the engine when the desktop process that owns it is gone.
        while True:
            await asyncio.sleep(1.5)
            if not _pid_alive(self.watch_pid or 0):
                self.should_exit = True
                return


def _watch_pid() -> int | None:
    if "--watch-pid" in sys.argv:
        index = sys.argv.index("--watch-pid")
        try:
            return int(sys.argv[index + 1])
        except (IndexError, ValueError):
            return None
    return None


def main() -> None:
    # The distributed native Studio is free; no inherited paid-mode override.
    os.environ["CLIPPER_FREE_MODE"] = "1"
    load_desktop_env()
    preferred = preferred_desktop_port()
    # Binding in the actual serving process avoids a check-then-bind race and
    # falls back to port 0 if the preferred port is occupied or Windows-reserved.
    listener, port, used_fallback = bind_desktop_listener(preferred)
    os.environ["CLIPEX_ENGINE_PORT_PREFERRED"] = str(preferred)
    os.environ["CLIPEX_ENGINE_PORT_FALLBACK"] = "1" if used_fallback else "0"
    with listener:
        print(f"CLIPEX_ENGINE_PORT={port}", flush=True)
        print(f"CLIPEX_ENGINE_PORT_FALLBACK={'1' if used_fallback else '0'}", flush=True)
        if "--browser-studio" in sys.argv:
            from clipper import media_env
            import tempfile
            directory = Path(sys.argv[sys.argv.index("--browser-studio") + 1])
            work = media_env.default_data_dir() / '.browser-temp'
            work.mkdir(parents=True, exist_ok=True)
            tempfile.tempdir = str(work)
            os.environ["CLIPPER_COOKIE_SECURE"] = "0"
            from clipper import api
            from clipper.local_browser import LoopbackBrowserStudio
            api_app = LoopbackBrowserStudio(api.app, directory, port)
            print(f"CLIPEX_BROWSER_STUDIO=http://127.0.0.1:{port}/local-studio/", flush=True)
        else:
            from clipper import api
            api_app = LoopbackHostOnly(api.app)
        config = uvicorn.Config(api_app, host="127.0.0.1", port=port, workers=1, proxy_headers=False)
        DesktopServer(config, _watch_pid()).run(sockets=[listener])


if __name__ == "__main__":
    main()
