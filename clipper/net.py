"""Safety rules for media fetched from the internet (ported from TwistClip).

* ``KeySafeRedirects`` prevents sensitive headers (Authorization, x-api-key,
  cookies) from travelling across origins on HTTP redirects.
* ``DownloadGuard`` runs a local loopback HTTP/CONNECT proxy that yt-dlp and
  ffmpeg download through. Every upstream TCP connection resolves DNS once,
  verifies every resolved IP is on the public internet (including IPv4-mapped
  IPv6, 6to4, and NAT64), and connects directly to that checked IP address so
  redirects and DNS rebinding cannot reach private or loopback services.
"""

from __future__ import annotations

import base64
import ipaddress
import select
import socket
import socketserver
import threading
import urllib.request
from urllib.parse import unquote, urlsplit

_NAT64 = ipaddress.ip_network("64:ff9b::/96")

# --------------------------------------------------------------------------- #
# addresses
# --------------------------------------------------------------------------- #


def is_public_address(raw: str) -> bool:
    """True only for addresses on the open internet."""
    try:
        addr = ipaddress.ip_address(str(raw).partition("%")[0])
    except ValueError:
        return False
    if isinstance(addr, ipaddress.IPv6Address):
        inner = addr.ipv4_mapped or addr.sixtofour
        if inner is None and addr in _NAT64:
            inner = ipaddress.IPv4Address(int(addr) & 0xFFFFFFFF)
        if inner is not None:
            addr = inner
    return addr.is_global and not addr.is_multicast and not addr.is_reserved


class PrivateAddress(OSError):
    """The host leads to this computer or to a private network."""


def public_addresses(host: str, port: int | None = None) -> list[tuple]:
    """Resolve a host. Raises PrivateAddress if any of its addresses is private."""
    found = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    if not found or any(not is_public_address(info[4][0]) for info in found):
        raise PrivateAddress(f"{host} is on a private network")
    return found


# --------------------------------------------------------------------------- #
# redirects
# --------------------------------------------------------------------------- #

_HEADERS_THAT_MAY_TRAVEL = {"user-agent", "accept", "accept-language", "accept-encoding", "range"}


def _origin(url: str) -> tuple[str, str, int | None]:
    parts = urlsplit(url)
    scheme = parts.scheme.lower()
    return scheme, (parts.hostname or "").lower(), parts.port or {"http": 80, "https": 443}.get(scheme)


class KeySafeRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: ANN001, ANN201
        new = super().redirect_request(req, fp, code, msg, headers, newurl)
        if new is not None and _origin(req.full_url) != _origin(newurl):
            new.headers = {k: v for k, v in new.headers.items() if k.lower() in _HEADERS_THAT_MAY_TRAVEL}
        return new


def install() -> None:
    """Make every ``urllib.request.urlopen`` in the process strip cross-origin secrets."""
    urllib.request.install_opener(urllib.request.build_opener(KeySafeRedirects()))


# --------------------------------------------------------------------------- #
# download guard proxy
# --------------------------------------------------------------------------- #

_CONNECT_TIMEOUT_S = 20
_IDLE_TIMEOUT_S = 180
_MAX_HEAD = 256 * 1024


class _GuardHandler(socketserver.BaseRequestHandler):
    server: "_GuardServer"

    def handle(self) -> None:
        client: socket.socket = self.request
        try:
            client.settimeout(_IDLE_TIMEOUT_S)
            head, rest = self._read_head(client)
            if head is None:
                return
            lines = head.split(b"\r\n")
            method, target, version = lines[0].decode("latin-1").split(" ", 2)
            tunnel = method.upper() == "CONNECT"
            parts = urlsplit(f"//{target}" if tunnel else target)
            host, port = parts.hostname, parts.port or (443 if tunnel else 80)
            if not host or not (tunnel or parts.scheme.lower() == "http"):
                self._refuse(client, 400, "Bad Request")
                return
        except (OSError, ValueError):
            return

        guard = self.server.guard
        try:
            # Every destination is checked first, even when a system proxy will
            # carry the bytes: a configured proxy must never become a bypass.
            guard.check_public(host, port)
        except PrivateAddress:
            guard.blocked.append(host)
            self._refuse(client, 403, "Forbidden")
            return
        except OSError:
            self._refuse(client, 502, "Bad Gateway")
            return

        if guard.upstream is not None:
            self._via_upstream_proxy(client, guard, method, target, version, lines, rest, tunnel, host, port)
            return

        try:
            upstream = guard.connect(host, port)
        except PrivateAddress:
            guard.blocked.append(host)
            self._refuse(client, 403, "Forbidden")
            return
        except OSError:
            self._refuse(client, 502, "Bad Gateway")
            return

        with upstream:
            try:
                if tunnel:
                    client.sendall(b"HTTP/1.1 200 Connection established\r\n\r\n")
                    if rest:
                        upstream.sendall(rest)
                else:
                    path = parts._replace(scheme="", netloc="", fragment="").geturl() or "/"
                    if not path.startswith("/"):
                        path = f"/{path}"
                    kept = [
                        line
                        for line in lines[1:]
                        if line.split(b":", 1)[0].strip().lower()
                        not in {b"connection", b"proxy-connection", b"proxy-authorization", b"keep-alive"}
                    ]
                    first = f"{method} {path} {version}".encode("latin-1")
                    upstream.sendall(b"\r\n".join([first, *kept, b"Connection: close"]) + b"\r\n\r\n" + rest)
                self._relay(client, upstream)
            except OSError:
                return

    def _via_upstream_proxy(
        self, client, guard, method, target, version, lines, rest, tunnel, host, port
    ) -> None:
        """Forward through the operator-configured system proxy, after the check above."""
        try:
            upstream = guard.connect_upstream()
        except OSError:
            self._refuse(client, 502, "Bad Gateway")
            return
        with upstream:
            try:
                auth = guard.upstream_auth
                if tunnel:
                    authority = f"{host}:{port}"
                    request_lines = [f"CONNECT {authority} {version}", f"Host: {authority}"]
                    if auth:
                        request_lines.append(f"Proxy-Authorization: {auth}")
                    request_lines.append("Proxy-Connection: keep-alive")
                    upstream.sendall(("\r\n".join(request_lines) + "\r\n\r\n").encode("latin-1"))
                    head, pending = self._read_head(upstream)
                    status = head.split(b" ", 2)[1] if head and b" " in head else b""
                    if status != b"200":
                        self._refuse(client, 502, "Bad Gateway")
                        return
                    client.sendall(b"HTTP/1.1 200 Connection established\r\n\r\n")
                    if pending:
                        client.sendall(pending)
                    if rest:
                        upstream.sendall(rest)
                else:
                    kept = [
                        line
                        for line in lines[1:]
                        if line.split(b":", 1)[0].strip().lower()
                        not in {b"connection", b"proxy-connection", b"proxy-authorization", b"keep-alive"}
                    ]
                    if auth:
                        kept.append(f"Proxy-Authorization: {auth}".encode("latin-1"))
                    first = f"{method} {target} {version}".encode("latin-1")
                    upstream.sendall(b"\r\n".join([first, *kept, b"Connection: close"]) + b"\r\n\r\n" + rest)
                self._relay(client, upstream)
            except OSError:
                return

    @staticmethod
    def _read_head(client: socket.socket) -> tuple[bytes | None, bytes]:
        data = b""
        while b"\r\n\r\n" not in data:
            block = client.recv(65536)
            if not block or len(data) > _MAX_HEAD:
                return None, b""
            data += block
        head, _, rest = data.partition(b"\r\n\r\n")
        return head, rest

    @staticmethod
    def _refuse(client: socket.socket, code: int, reason: str) -> None:
        try:
            client.sendall(f"HTTP/1.1 {code} {reason}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".encode())
        except OSError:
            pass

    @staticmethod
    def _relay(client: socket.socket, upstream: socket.socket) -> None:
        upstream.settimeout(_IDLE_TIMEOUT_S)
        open_ends = [client, upstream]
        while True:
            ready, _, _ = select.select(open_ends, [], [], _IDLE_TIMEOUT_S)
            if not ready:
                return
            for end in ready:
                block = end.recv(65536)
                if end is upstream:
                    if not block:
                        return
                    client.sendall(block)
                elif block:
                    upstream.sendall(block)
                else:
                    open_ends = [upstream]
                    upstream.shutdown(socket.SHUT_WR)


class _GuardServer(socketserver.ThreadingTCPServer):
    daemon_threads = True
    block_on_close = False
    allow_reuse_address = False
    guard: "DownloadGuard"

    def handle_error(self, request, client_address) -> None:  # noqa: ANN001
        """A dropped connection is normal here, not something to print."""


class DownloadGuard:
    """``with DownloadGuard() as guard:`` then pass ``guard.args`` and ``guard.env(...)`` to tools."""

    def __init__(self) -> None:
        self.blocked: list[str] = []
        self.url: str | None = None
        self._server: _GuardServer | None = None
        #: (host, port) of the operator-configured system proxy, if any. The
        #: guard still starts and checks every destination; it then forwards
        #: through this proxy instead of connecting directly, so networks that
        #: require a proxy keep working without losing the SSRF check.
        self.upstream: tuple[str, int] | None = None
        self.upstream_auth: str | None = None

    @staticmethod
    def check_public(host: str, port: int) -> None:
        """Raise PrivateAddress unless every address for ``host`` is public."""
        public_addresses(host, port)

    def connect(self, host: str, port: int) -> socket.socket:
        """Connect to the exact address that was checked, not to the name again."""
        last: OSError | None = None
        for family, kind, proto, _, address in public_addresses(host, port):
            sock = socket.socket(family, kind, proto)
            try:
                sock.settimeout(_CONNECT_TIMEOUT_S)
                sock.connect(address)
                return sock
            except OSError as exc:
                sock.close()
                last = exc
        raise last or OSError(f"could not reach {host}")

    def connect_upstream(self) -> socket.socket:
        """TCP connection to the configured system proxy (its own host is trusted config)."""
        assert self.upstream is not None
        host, port = self.upstream
        last: OSError | None = None
        for family, kind, proto, _, address in socket.getaddrinfo(host, port, type=socket.SOCK_STREAM):
            sock = socket.socket(family, kind, proto)
            try:
                sock.settimeout(_CONNECT_TIMEOUT_S)
                sock.connect(address)
                return sock
            except OSError as exc:
                sock.close()
                last = exc
        raise last or OSError(f"could not reach proxy {host}")

    @staticmethod
    def _system_upstream() -> tuple[tuple[str, int] | None, str | None]:
        """The configured HTTP proxy as (host, port) plus a Proxy-Authorization value."""
        proxies = urllib.request.getproxies()
        for kind in ("https", "http", "all"):
            raw = proxies.get(kind)
            if not raw:
                continue
            parts = urlsplit(raw if "://" in raw else f"http://{raw}")
            if parts.scheme.lower() != "http" or not parts.hostname:
                # An HTTPS-to-proxy endpoint cannot be spoken to in plain text;
                # fall back to checked direct connections, which stay SSRF-safe.
                return None, None
            auth = None
            if parts.username:
                credentials = f"{unquote(parts.username)}:{unquote(parts.password or '')}"
                auth = "Basic " + base64.b64encode(credentials.encode("utf-8")).decode("ascii")
            return (parts.hostname, parts.port or 8080), auth
        return None, None

    def start(self) -> "DownloadGuard":
        # Never skip the guard because a proxy is configured: doing so let
        # yt-dlp (and ffmpeg helpers) reach private addresses after redirects.
        self.upstream, self.upstream_auth = self._system_upstream()
        self._server = _GuardServer(("127.0.0.1", 0), _GuardHandler)
        self._server.guard = self
        self.url = f"http://127.0.0.1:{self._server.server_address[1]}"
        threading.Thread(target=self._server.serve_forever, name="download-guard", daemon=True).start()
        return self

    __enter__ = start

    def stop(self, *exc: object) -> None:
        if self._server is not None:
            self._server.shutdown()
            self._server.server_close()
            self._server = None

    __exit__ = stop

    @property
    def args(self) -> list[str]:
        """Extra yt-dlp arguments."""
        return ["--proxy", self.url] if self.url else []

    def env(self, base: dict[str, str]) -> dict[str, str]:
        """``base`` plus what makes ffmpeg (and helpers yt-dlp starts) use the guard."""
        if not self.url:
            return base
        extra = {**dict.fromkeys(("http_proxy", "https_proxy", "all_proxy"), self.url), "no_proxy": ""}
        return {**{k: v for k, v in base.items() if k.lower() not in extra}, **extra}
