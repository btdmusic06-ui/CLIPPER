"""Local CLIPEX review adapter. Standard library only. Never receives engine credentials or opens media."""
from __future__ import annotations

import argparse
import json
import socket
import sys
import uuid

VERSIONS = ("2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05")
LIMIT = 32768
EMPTY = {"type": "object", "properties": {}, "additionalProperties": False}
CLIPS = {"type": "object", "properties": {"clips": {"type": "array", "uniqueItems": True,
         "minItems": 1, "maxItems": 60, "items": {"type": "integer", "minimum": 1, "maximum": 60}}},
         "required": ["clips"], "additionalProperties": False}
TOOLS = [
    ("review_status", "Show the pairing code to the user, or check if this review is connected.", EMPTY),
    ("shared_project", "Describe the single timeline the user is sharing. No account-wide access.", EMPTY),
    ("list_clips", "Read clip numbers, start/end seconds and existing scores. No titles or transcripts.", EMPTY),
    ("export_cut_list", "Return the shared timeline as a JSON edit decision list, in source seconds.", EMPTY),
    ("request_clip_export", "Ask the user to save selected existing clips locally. Requires separate approval in CLIPEX; never uploads or posts.", CLIPS),
]


class Peer:
    def __init__(self, port, session):
        self.port, self.session, self.conn, self.reader = port, session, None, None

    def close(self):
        if self.reader:
            self.reader.close()
        if self.conn:
            self.conn.close()
        self.reader = self.conn = None

    def _exchange(self, q):
        self.conn.sendall(json.dumps(q).encode("ascii") + b"\n")
        data = self.reader.readline(LIMIT + 1)
        if not data or len(data) > LIMIT or not data.endswith(b"\n"):
            raise ValueError("Invalid local reply")
        return json.loads(data)

    def call(self, q):
        try:
            if self.conn is None:
                self.conn = socket.create_connection(("127.0.0.1", self.port), timeout=2)
                self.reader = self.conn.makefile("rb")
                if self._exchange({"op": "hello", "session": self.session}) != {"ok": True}:
                    raise ValueError("Not a CLIPEX review")
            return self._exchange(q)
        except (OSError, ValueError):
            self.close()
            return {"error": "Local review is unavailable. Open a new share in CLIPEX and refresh this connection."}


def tool(name, args, peer):
    if not isinstance(args, dict):
        return {"error": "Expected named arguments."}
    if name == "request_clip_export":
        clips = args.get("clips")
        if (set(args) != {"clips"} or not isinstance(clips, list) or not 1 <= len(clips) <= 60 or
                not all(type(n) is int and 1 <= n <= 60 for n in clips) or len(set(clips)) != len(clips)):
            return {"error": "Choose unique clip numbers from the shared timeline."}
        return peer.call({"op": "export", "clips": clips})
    ops = {"review_status": "status", "shared_project": "project", "list_clips": "clips", "export_cut_list": "clips"}
    if args or name not in ops:
        return {"error": "Unsupported tool or arguments."}
    result = peer.call({"op": ops[name]})
    if name == "export_cut_list" and isinstance(result, list):
        return {"format": "clipex.cut-list.v1", "unit": "source_seconds",
                "cuts": [{"clip": c["clip"], "in": c["start"], "out": c["end"]} for c in result]}
    return result


def serve(peer, source, output):
    initialized = False
    while raw := source.readline(LIMIT + 1):
        if len(raw) > LIMIT:
            break
        try:
            msg = json.loads(raw)
        except (UnicodeError, ValueError):
            msg = None
        if not isinstance(msg, dict) or msg.get("jsonrpc") != "2.0":
            reply = {"jsonrpc": "2.0", "id": None, "error": {"code": -32600, "message": "Invalid request"}}
        elif "id" not in msg:
            continue
        else:
            reply = {"jsonrpc": "2.0", "id": msg["id"]}
            method, params = msg.get("method"), msg.get("params", {})
            if not isinstance(params, dict):
                reply["error"] = {"code": -32602, "message": "Invalid parameters"}
            elif method == "initialize":
                v = params.get("protocolVersion")
                reply["result"] = {"protocolVersion": v if v in VERSIONS else VERSIONS[0],
                                   "capabilities": {"tools": {}},
                                   "serverInfo": {"name": "clipex-local-review", "version": "1.0.0"},
                                   "instructions": "First call review_status. Ask the user to compare its code in CLIPEX and approve. No media or account credentials are exposed."}
                initialized = True
            elif method == "ping":
                reply["result"] = {}
            elif not initialized:
                reply["error"] = {"code": -32002, "message": "Initialize first"}
            elif method == "tools/list":
                reply["result"] = {"tools": [{"name": n, "description": d, "inputSchema": schema,
                    "annotations": {"readOnlyHint": n != "request_clip_export", "destructiveHint": False,
                                    "openWorldHint": False}} for n, d, schema in TOOLS]}
            elif method == "tools/call" and isinstance(params.get("name"), str):
                r = tool(params["name"], params.get("arguments", {}), peer)
                reply["result"] = {"isError": isinstance(r, dict) and "error" in r,
                                   "content": [{"type": "text", "text": json.dumps(r, ensure_ascii=True)}]}
            else:
                reply["error"] = {"code": -32601, "message": "Unsupported method"}
        output.write((json.dumps(reply) + "\n").encode("utf-8"))
        output.flush()


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--port", type=int, required=True)
    p.add_argument("--session", type=uuid.UUID, required=True)
    opts = p.parse_args()
    if not 1 <= opts.port <= 65535:
        p.error("Invalid port")
    peer = Peer(opts.port, str(opts.session))
    try:
        serve(peer, sys.stdin.buffer, sys.stdout.buffer)
    finally:
        peer.close()
