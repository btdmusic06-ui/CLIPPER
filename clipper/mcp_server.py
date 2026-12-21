"""CLIPPER MCP Server — JSON-RPC 2.0 tools backed by the real CLIPPER API.

Runs over stdio for local clients; clipper.remote_mcp serves the same server over HTTP.
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from typing import Any

import httpx

PROTOCOL_VERSION = '2024-11-05'
SUPPORTED_PROTOCOLS = ('2025-11-25', '2025-06-18', '2025-03-26', PROTOCOL_VERSION)
SKILLS_DIR = Path(__file__).parent / 'skills'

INSTRUCTIONS = (
    'CLIPPER turns long videos into short captioned clips on the user\'s own computer. '
    'To clip a video: use search_videos or take the link the user gives, call import_video, '
    'then call get_project until status is "complete" (processing takes minutes), then get_clips. '
    'Change a clip with edit_clip (plain-language instruction) or render_edit (exact times). '
    'Give the user the download links returned; they open them while signed in to CLIPPER. '
    'Files on the user\'s disk cannot be sent through chat: ask them to upload those in CLIPPER Studio. '
    'Only clip videos the user has the right to use.'
)

READ_ONLY = {'list_projects', 'get_clips', 'get_project', 'search_catalog', 'search_videos', 'export_xml'}
ONLINE = {'search_videos', 'import_video'}
# Bulky per-word timing that an assistant has no use for.
DROPPED_FIELDS = {'words', 'tracking'}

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
    {
        'name': 'search_videos',
        'description': 'Search YouTube or Twitch for a video to clip. Returns titles, lengths and links.',
        'inputSchema': {
            'type': 'object',
            'properties': {
                'q': {'type': 'string'},
                'source': {'type': 'string', 'enum': ['youtube', 'twitch', 'twitch_clips']},
            },
            'required': ['q'],
        },
    },
    {
        'name': 'import_video',
        'description': 'Import a video link (YouTube, Twitch and others) and start finding its best moments. '
                       'Returns a project id at once; poll get_project until it is complete.',
        'inputSchema': {
            'type': 'object',
            'properties': {
                'url': {'type': 'string'},
                'query': {'type': 'string', 'description': "What to look for, in the user's words."},
                'target_length': {'type': 'string', 'enum': ['auto', 'short', 'medium', 'long']},
            },
            'required': ['url'],
        },
    },
    {
        'name': 'get_project',
        'description': 'Status and progress of one project.',
        'inputSchema': {'type': 'object', 'properties': {'project_id': {'type': 'string'}}, 'required': ['project_id']},
    },
    {
        'name': 'edit_clip',
        'description': 'Edit one clip from a plain-language instruction and render a new revision. Understands: '
                       'tight jump cuts (also removes pauses and filler words), captions (karaoke, bounce, '
                       'box highlight, or "no captions"), zoom, fade transitions, progress bar, title, '
                       "b-roll and music from the user's own brand kit, sound effects, colour grade, "
                       'vertical, square or landscape, and a target length such as "30 seconds".',
        'inputSchema': {
            'type': 'object',
            'properties': {
                'project_id': {'type': 'string'},
                'clip_index': {'type': 'integer', 'minimum': 1},
                'prompt': {'type': 'string'},
                'aspect_ratio': {'type': 'string', 'enum': ['9:16', '1:1', '16:9', '4:5']},
                'resolution': {'type': 'string', 'enum': ['720p', '1080p']},
            },
            'required': ['project_id', 'clip_index', 'prompt'],
        },
    },
]

for _tool in TOOLS:
    _tool['annotations'] = {
        'readOnlyHint': _tool['name'] in READ_ONLY,
        'destructiveHint': False,
        'openWorldHint': _tool['name'] in ONLINE,
    }


def load_skills(folder: Path = SKILLS_DIR) -> dict[str, dict[str, str]]:
    """Plain-text skills: offered as MCP prompts and as downloads on the website."""
    skills: dict[str, dict[str, str]] = {}
    for path in sorted(folder.glob('*/SKILL.md')):
        text = path.read_text(encoding='utf-8').replace('\r\n', '\n')
        if not text.startswith('---\n'):
            continue
        header, _, body = text[4:].partition('\n---\n')
        meta = dict(line.split(': ', 1) for line in header.splitlines() if ': ' in line)
        name = meta.get('name', path.parent.name)
        skills[name] = {'description': meta.get('description', ''), 'body': body.strip()}
    return skills


class ClipperMCPServer:
    """MCP JSON-RPC 2.0 server backed by CLIPPER's real HTTP API with Bearer API-key auth."""

    def __init__(
        self,
        *,
        api_url: str | None = None,
        api_key: str | None = None,
        http_client: Any = None,
        public_url: str | None = None,
    ) -> None:
        self.api_url = (api_url or os.environ.get('CLIPPER_API_URL', 'http://127.0.0.1:8000')).rstrip('/')
        self.api_key = api_key if api_key is not None else os.environ.get('CLIPPER_API_KEY', '')
        self._client = http_client
        # Turns the API's relative download paths into links a person can open.
        self.public_url = (public_url or os.environ.get('CLIPPER_PUBLIC_URL') or self.api_url).rstrip('/')

    def _tidy(self, value: Any) -> Any:
        if isinstance(value, list):
            return [self._tidy(item) for item in value]
        if not isinstance(value, dict):
            return value
        out = {k: self._tidy(v) for k, v in value.items() if k not in DROPPED_FIELDS}
        link = out.get('download')
        if isinstance(link, str) and link.startswith('/'):
            out['download'] = self.public_url + link
        return out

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
        elif name == 'search_videos':
            resp = self._request('GET', '/api/video-search',
                                 params={'q': args['q'], 'source': args.get('source', 'youtube')})
        elif name == 'import_video':
            body = {'url': args['url'], 'query': args.get('query', ''),
                    'target_length': args.get('target_length', 'auto')}
            resp = self._request('POST', '/projects/import-url', json_body=body)
        elif name == 'get_project':
            resp = self._request('GET', f"/projects/{args['project_id']}")
        elif name == 'edit_clip':
            body = {k: args[k] for k in ('prompt', 'clip_index', 'aspect_ratio', 'resolution') if args.get(k)}
            resp = self._request('POST', f"/projects/{args['project_id']}/auto-edit", json_body=body)
        else:
            return {'error': f'Unknown tool: {name}'}, True

        try:
            payload = resp.json()
        except Exception:
            payload = {'text': resp.text}
        if 200 <= resp.status_code < 300:
            if name == 'get_clips' and isinstance(payload, list):
                payload = [dict(clip, download=f"/projects/{args['project_id']}/clips/{i}/download")
                           if isinstance(clip, dict) else clip for i, clip in enumerate(payload, 1)]
            return self._tidy(payload), False
        return {'status_code': resp.status_code, 'error': payload}, True

    def handle_message(self, msg: dict[str, Any]) -> dict[str, Any] | None:
        method = msg.get('method')
        req_id = msg.get('id')
        params = msg.get('params') or {}

        # Notifications have no id and require no response
        if str(method or '').startswith('notifications/'):
            return None

        if method == 'initialize':
            asked = params.get('protocolVersion')
            return {
                'jsonrpc': '2.0',
                'id': req_id,
                'result': {
                    'protocolVersion': asked if asked in SUPPORTED_PROTOCOLS else PROTOCOL_VERSION,
                    'capabilities': {'tools': {}, 'prompts': {}},
                    'serverInfo': {'name': 'clipper-mcp', 'title': 'CLIPPER', 'version': '1.1.0'},
                    'instructions': INSTRUCTIONS,
                },
            }

        if method == 'ping':
            return {'jsonrpc': '2.0', 'id': req_id, 'result': {}}

        if method == 'tools/list':
            return {'jsonrpc': '2.0', 'id': req_id, 'result': {'tools': TOOLS}}

        if method == 'prompts/list':
            prompts = [{'name': name, 'description': skill['description'],
                        'arguments': [{'name': 'request', 'description': 'What you want done', 'required': False}]}
                       for name, skill in load_skills().items()]
            return {'jsonrpc': '2.0', 'id': req_id, 'result': {'prompts': prompts}}

        if method == 'prompts/get':
            skill = load_skills().get(str(params.get('name') or ''))
            if not skill:
                return {'jsonrpc': '2.0', 'id': req_id, 'error': {'code': -32602, 'message': 'Unknown prompt'}}
            text = skill['body']
            request = str((params.get('arguments') or {}).get('request') or '').strip()
            if request:
                text += f'\n\nWhat I want: {request}'
            return {'jsonrpc': '2.0', 'id': req_id, 'result': {
                'description': skill['description'],
                'messages': [{'role': 'user', 'content': {'type': 'text', 'text': text}}]}}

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
