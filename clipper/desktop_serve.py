"""Launch the packaged desktop engine on an OS-assigned, private loopback port."""
import asyncio
import os
import socket
import sys

import uvicorn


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


class DesktopServer(uvicorn.Server):
    def __init__(self, config: uvicorn.Config, watch_pid: int | None) -> None:
        super().__init__(config)
        self.watch_pid = watch_pid

    async def serve(self, sockets=None) -> None:  # type: ignore[override]
        watcher = asyncio.create_task(self._watch_parent()) if self.watch_pid else None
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
    # Binding in the actual serving process avoids a check-then-bind race and
    # works around reserved Windows ports (e.g. WinError 10013 on port 8765).
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            listener.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        listener.bind(("127.0.0.1", 0))
        listener.listen(socket.SOMAXCONN)
        port = listener.getsockname()[1]
        print(f"CLIPEX_ENGINE_PORT={port}", flush=True)
        config = uvicorn.Config("clipper.api:app", host="127.0.0.1", port=port, workers=1)
        DesktopServer(config, _watch_pid()).run(sockets=[listener])


if __name__ == "__main__":
    main()
