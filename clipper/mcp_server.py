"""CLIPPER MCP Server — JSON-RPC 2.0 over stdio exposing 8 real CLIPPER backend tools."""
from __future__ import annotations

import json
import os
import sys
from typing import Any

import httpx

PROTOCOL_VERSION = '2024-11-05'

TOOLS: list[dict[str, Any]] = [
    {
        'name': 'list_projects',
        'description': 'List CLIPPER video projects for the authenticated API key.',
        'inputSchema': {'type': 'object', 'properties': {}, 'additionalProperties': False},
    },
    {
        'name': 'get_clips',
        'description': 'Retrieve generated clips for a CLIPPER project.',
        'inputSchema': {
            'type': 'object',
            'properties': {'project_id': {'type': 'string'}},
            'required': ['project_id'],
        },
    },
    {
        'name': 'search_catalog',
        'description': 'Search across all projects and clips using SQLite FTS5 catalog search.',
        'inputSchema': {
            'type': 'object',
            'properties': {
                'q': {'type': 'string'},
                'project_id': {'type': 'string'},
                'has_face': {'type': 'boolean'},
                'limit': {'type': 'integer'},
            },
        },
    },
    {
        'name': 'produce_clips',
        'description': 'Run AI Producer multi-clip planning (and optional batch render) on a project.',
        'inputSchema': {
            'type': 'object',
            'properties': {
                'project_id': {'type': 'string'},
                'max_clips': {'type': 'integer'},
                'aspect_ratio': {'type': 'string'},
                'render': {'type': 'boolean'},
            },
            'required': ['project_id'],
        },
    },
    {
        'name': 'render_edit',
        'description': 'Render an edited clip revision with trim, aspect ratio, caption preset, or audio options.',
        'inputSchema': {
            'type': 'object',
            'properties': {
                'project_id': {'type': 'string'},
                'clip_index': {'type': 'integer'},
                'start': {'type': 'number'},
                'end': {'type': 'number'},
                'ratio': {'type': 'string'},
                'caption_style': {'type': 'string'},
            },
            'required': ['project_id', 'clip_index', 'start', 'end'],
        },
    },
    {
        'name': 'export_xml',
        'description': 'Export a clip as Final Cut Pro XML (FCPXML).',
        'inputSchema': {
            'type': 'object',
            'properties': {
                'project_id': {'type': 'string'},
                'clip_index': {'type': 'integer'},
                'ratio': {'type': 'string'},
            },
            'required': ['project_id', 'clip_index'],
        },
    },
    {
        'name': 'generate_thumbnail',
        'description': 'Generate PNG thumbnails for a clip using FFmpeg, OpenCV, and Pillow.',
        'inputSchema': {
            'type': 'object',
            'properties': {
                'project_id': {'type': 'string'},
                'clip_index': {'type': 'integer'},
                'headline': {'type': 'string'},
                'aspect_ratio': {'type': 'string'},
                'count': {'type': 'integer'},
            },
            'required': ['project_id', 'clip_index'],
        },
    },
    {
        'name': 'dub_clip',
        'description': 'Dub a clip using local speech synthesis and FFmpeg audio ducking/muxing.',
        'inputSchema': {
            'type': 'object',
            'properties': {
                'project_id': {'type': 'string'},
                'clip_index': {'type': 'integer'},
                'target_language': {'type': 'string'},
                'translated_text': {'type': 'string'},
                'voice': {'type': 'string'},
            },
            'required': ['project_id', 'clip_index', 'target_language'],
        },
    },
]


class ClipperMCPServer:
    """MCP JSON-RPC 2.0 server backed by CLIPPER's real HTTP API with Bearer API-key auth."""

    def __init__(
        self,
        *,
        api_url: str | None = None,
        api_key: str | None = None,
        http_client: Any = None,
    ) -> None:
        self.api_url = (api_url or os.environ.get('CLIPPER_API_URL', 'http://127.0.0.1:8000')).rstrip('/')
        self.api_key = api_key if api_key is not None else os.environ.get('CLIPPER_API_KEY', '')
        self._client = http_client

    def _headers(self) -> dict[str, str]:
        h: dict[str, str] = {}
        if self.api_key:
            h['Authorization'] = f'Bearer {self.api_key}'
        return h

    def _request(self, method: str, path: str, *, params: dict[str, Any] | None = None, json_body: dict[str, Any] | None = None):
        if self._client is not None:
            return self._client.request(method, path, params=params, json=json_body, headers=self._headers())
        url = f'{self.api_url}{path}'
        return httpx.request(method, url, params=params, json=json_body, headers=self._headers(), timeout=120.0)

    def _call_tool(self, name: str, args: dict[str, Any]) -> tuple[Any, bool]:
        if name == 'list_projects':
            resp = self._request('GET', '/projects')
        elif name == 'get_clips':
            resp = self._request('GET', f"/projects/{args['project_id']}/clips")
        elif name == 'search_catalog':
            params: dict[str, Any] = {}
            for k in ('q', 'project_id', 'has_face', 'limit'):
                if k in args and args[k] is not None:
                    params[k] = args[k]
            resp = self._request('GET', '/api/catalog/search', params=params)
        elif name == 'produce_clips':
            body = {
                'max_clips': args.get('max_clips', 3),
                'aspect_ratio': args.get('aspect_ratio', '9:16'),
                'render': bool(args.get('render', False)),
            }
            resp = self._request('POST', f"/projects/{args['project_id']}/produce", json_body=body)
        elif name == 'render_edit':
            body = {
                'start': args['start'],
                'end': args['end'],
                'ratio': args.get('ratio', '9:16'),
                'resolution': '720p',
                'brand': {'style': args.get('caption_style', 'karaoke')},
            }
            resp = self._request('POST', f"/projects/{args['project_id']}/clips/{args['clip_index']}/edits", json_body=body)
        elif name == 'export_xml':
            resp = self._request(
                'GET',
                f"/projects/{args['project_id']}/clips/{args['clip_index']}/export-xml",
                params={'ratio': args.get('ratio', '9:16')},
            )
            if 200 <= resp.status_code < 300:
                return {'xml': resp.text}, False
            return {'status_code': resp.status_code, 'detail': resp.text}, True
        elif name == 'generate_thumbnail':
            body = {
                'headline': args.get('headline', ''),
                'aspect_ratio': args.get('aspect_ratio', '16:9'),
                'count': args.get('count', 1),
            }
            resp = self._request('POST', f"/projects/{args['project_id']}/clips/{args['clip_index']}/thumbnails", json_body=body)
        elif name == 'dub_clip':
            body = {
                'target_language': args['target_language'],
                'translated_text': args.get('translated_text'),
                'voice': args.get('voice', 'slt'),
            }
            resp = self._request('POST', f"/projects/{args['project_id']}/clips/{args['clip_index']}/dub", json_body=body)
        else:
            return {'error': f'Unknown tool: {name}'}, True

        try:
            payload = resp.json()
        except Exception:
            payload = {'text': resp.text}
        if 200 <= resp.status_code < 300:
            return payload, False
        return {'status_code': resp.status_code, 'error': payload}, True

    def handle_message(self, msg: dict[str, Any]) -> dict[str, Any] | None:
        method = msg.get('method')
        req_id = msg.get('id')
        params = msg.get('params') or {}

        # Notifications have no id and require no response
        if method == 'notifications/initialized':
            return None

        if method == 'initialize':
            return {
                'jsonrpc': '2.0',
                'id': req_id,
                'result': {
                    'protocolVersion': PROTOCOL_VERSION,
                    'capabilities': {'tools': {}},
                    'serverInfo': {'name': 'clipper-mcp', 'version': '1.0.0'},
                },
            }

        if method == 'ping':
            return {'jsonrpc': '2.0', 'id': req_id, 'result': {}}

        if method == 'tools/list':
            return {'jsonrpc': '2.0', 'id': req_id, 'result': {'tools': TOOLS}}

        if method == 'tools/call':
            name = str(params.get('name') or '')
            arguments = params.get('arguments') or {}
            try:
                data, is_error = self._call_tool(name, arguments)
            except Exception as exc:
                data, is_error = {'error': str(exc)}, True
            return {
                'jsonrpc': '2.0',
                'id': req_id,
                'result': {
                    'content': [{'type': 'text', 'text': json.dumps(data)}],
                    'isError': is_error,
                },
            }

        return {
            'jsonrpc': '2.0',
            'id': req_id,
            'error': {'code': -32601, 'message': f'Method not found: {method}'},
        }

    def serve_streams(self, stdin, stdout) -> None:
        for line in stdin:
            raw = line.strip()
            if not raw:
                continue
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError as exc:
                err = {'jsonrpc': '2.0', 'id': None, 'error': {'code': -32700, 'message': str(exc)}}
                stdout.write(json.dumps(err) + '\n')
                stdout.flush()
                continue
            resp = self.handle_message(msg)
            if resp is not None:
                stdout.write(json.dumps(resp) + '\n')
                stdout.flush()


def main() -> None:
    server = ClipperMCPServer()
    server.serve_streams(sys.stdin, sys.stdout)


if __name__ == '__main__':
    main()
