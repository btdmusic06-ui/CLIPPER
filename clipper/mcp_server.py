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
    'To clip a video: use a direct video file URL the user owns or has permission to edit, or ask them to upload it in Studio. Call import_video only for direct files; YouTube and webpage links are disabled. '
    'then call get_project until status is "complete" (processing takes minutes), then get_clips. '
    'Change a clip with edit_clip (plain-language instruction) or render_edit (exact times). '
    'Give the user the download links returned; they open them while signed in to CLIPPER. '
    'Files on the user\'s disk cannot be sent through chat: ask them to upload those in CLIPPER Studio. '
    'Only clip videos the user has the right to use.'
)
TWISTCLIP_INSTRUCTIONS = ' Tools starting with twistclip_ drive the local TwistClip engine on this computer: start with twistclip_status.'

READ_ONLY = {'list_projects', 'get_clips', 'get_project', 'search_catalog', 'export_xml'}
ONLINE = {'import_video'}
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
        'name': 'import_video',
        'description': 'Import a direct downloadable video file that the user is authorized to edit. YouTube and webpage links are not supported. '
                       'Returns a project id after the video file is checked; poll get_project until complete.',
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

# ---- TwistClip engine tools -------------------------------------------------
# TwistClip's MCP tools (twistclip/mcp/bridge.py), proxied to the local TwistClip
# engine HTTP API. Prefixed with twistclip_ so they never clash with CLIPEX tools.
_S = {'type': 'string'}
_PID = {'type': 'object', 'properties': {'project_id': _S}, 'required': ['project_id']}
_CID = {'type': 'object', 'properties': {'clip_id': _S}, 'required': ['clip_id']}
_JID = {'type': 'object', 'properties': {'job_id': _S}, 'required': ['job_id']}
def _local_video_path(value: Any) -> str | None:
    if not isinstance(value, str) or not value.strip() or '://' in value or value.startswith((chr(92) * 2, '//')):
        return None
    try:
        path = Path(value).expanduser().resolve(strict=True)
        if str(path).startswith((chr(92) * 2, '//')):
            return None
        if path.is_file() and path.suffix.lower() in ('.mp4', '.mov', '.mkv', '.webm', '.avi'):
            return str(path)
    except (OSError, RuntimeError, ValueError):
        return None
    return None


TWISTCLIP_TOOLS: list[dict[str, Any]] = [
    {'name': 'twistclip_status', 'description': 'TwistClip: check the local TwistClip engine is running (version, health).',
     'inputSchema': {'type': 'object', 'properties': {}}},
    {'name': 'twistclip_list_projects', 'description': 'TwistClip: list projects in the local TwistClip engine.',
     'inputSchema': {'type': 'object', 'properties': {'limit': {'type': 'integer', 'default': 50}}}},
    {'name': 'twistclip_get_project', 'description': 'TwistClip: get a project with its clips.', 'inputSchema': _PID},
    {'name': 'twistclip_create_project', 'description': 'TwistClip: create a project from an existing authorized local video file and optionally analyse it.',
     'inputSchema': {'type': 'object', 'properties': {'title': _S, 'path': _S,
                                                      'analyse': {'type': 'boolean', 'default': True}}}},
    {'name': 'twistclip_delete_project', 'description': 'TwistClip: delete a project and its rendered files.', 'inputSchema': _PID},
    {'name': 'twistclip_patch_project', 'description': 'TwistClip: update a project title.',
     'inputSchema': {'type': 'object', 'properties': {'project_id': _S, 'title': _S}, 'required': ['project_id']}},
    {'name': 'twistclip_reanalyse', 'description': 'TwistClip: re-run analysis only for a project with a verified local video source.', 'inputSchema': _PID},
    {'name': 'twistclip_list_clips', 'description': 'TwistClip: list clips for a project.', 'inputSchema': _PID},
    {'name': 'twistclip_get_clip', 'description': 'TwistClip: get one clip.', 'inputSchema': _CID},
    {'name': 'twistclip_update_clip', 'description': 'TwistClip: update a clip title, headline, or state (headline is drawn only when state.show_headline is true).',
     'inputSchema': {'type': 'object', 'properties': {'clip_id': _S, 'title': _S, 'headline': _S, 'state': _S}, 'required': ['clip_id']}},
    {'name': 'twistclip_render_project', 'description': 'TwistClip: render all or selected clips of a project.',
     'inputSchema': {'type': 'object', 'properties': {'project_id': _S, 'clip_ids': {'type': 'array', 'items': _S},
                                                      'short_side': {'type': 'integer'}, 'preview': {'type': 'boolean'}},
                     'required': ['project_id']}},
    {'name': 'twistclip_render_clip', 'description': 'TwistClip: render one clip.',
     'inputSchema': {'type': 'object', 'properties': {'clip_id': _S, 'short_side': {'type': 'integer'}, 'preview': {'type': 'boolean'}},
                     'required': ['clip_id']}},
    {'name': 'twistclip_auto_edit', 'description': "TwistClip: run auto-edit (silence, fillers, audio clean-up, headline, captions) on a project's talking video.",
     'inputSchema': {'type': 'object', 'properties': {
         'project_id': _S, 'silence': {'type': 'boolean', 'default': True}, 'fillers': {'type': 'boolean', 'default': True},
         'clean_audio': {'type': 'boolean', 'default': True}, 'headline': {'type': 'boolean', 'default': True},
         'caption_template': {'type': 'string', 'default': 'word-cut'}}, 'required': ['project_id']}},
    {'name': 'twistclip_package_project', 'description': 'TwistClip: package rendered clips as a zip or one joined video.',
     'inputSchema': {'type': 'object', 'properties': {
         'project_id': _S, 'mode': {'type': 'string', 'enum': ['zip', 'join'], 'default': 'zip'},
         'clip_ids': {'type': 'array', 'items': _S}, 'short_side': {'type': 'integer'}, 'name': _S}, 'required': ['project_id']}},
    {'name': 'twistclip_get_job', 'description': 'TwistClip: get a job status and result.', 'inputSchema': _JID},
    {'name': 'twistclip_cancel_job', 'description': 'TwistClip: cancel a job.', 'inputSchema': _JID},
]
TWISTCLIP_TOOL_NAMES = {t['name'] for t in TWISTCLIP_TOOLS}

GENERATOR_TOOLS: list[dict[str, Any]] = [
    {
        'name': 'list_generation_presets',
        'description': 'List Shorts style presets, including ricks_clips_stickman, local and cloud providers, cloud_revana status, and GPU/engine readiness. The default tier is $0 free local.',
        'inputSchema': {'type': 'object', 'properties': {}, 'additionalProperties': False},
    },
    {
        'name': 'create_storyboard',
        'description': 'Plan a 4-shot stickman storyboard and voice timing preview before any render.',
        'inputSchema': {
            'type': 'object',
            'properties': {
                'title': {'type': 'string'},
                'lane': {'type': 'string', 'enum': ['comedy', 'lessons', 'games']},
                'hook': {'type': 'string'},
                'premise': {'type': 'string'},
                'takeaway': {'type': 'string'},
                'style_preset': {'type': 'string', 'default': 'ricks_clips_stickman'},
                'target_duration_s': {'type': 'number'},
            },
            'required': ['title', 'lane', 'hook', 'premise', 'takeaway'],
        },
    },
    {
        'name': 'generate_short',
        'description': 'Start a job that generates, QA-checks, and renders one vertical Short. Returns job_id and project_id. Default provider_mode is free ($0 local).',
        'inputSchema': {
            'type': 'object',
            'properties': {
                'storyboard_id': {'type': 'string'},
                'prompt': {'type': 'string'},
                'title': {'type': 'string'},
                'lane': {'type': 'string'},
                'hook': {'type': 'string'},
                'premise': {'type': 'string'},
                'takeaway': {'type': 'string'},
                'style_preset': {'type': 'string', 'default': 'ricks_clips_stickman'},
                'provider_mode': {'type': 'string', 'default': 'free'},
                'voice': {'type': 'string'},
                'qa_strict': {'type': 'boolean', 'default': True},
            },
        },
    },
    {
        'name': 'generate_batch',
        'description': 'Run a resumable Shorts batch with per-video checkpoints. Pass concepts or a manifest_path inside the data directory.',
        'inputSchema': {
            'type': 'object',
            'properties': {
                'manifest_path': {'type': 'string'},
                'concepts': {'type': 'array', 'items': {'type': 'object'}},
                'style_preset': {'type': 'string', 'default': 'ricks_clips_stickman'},
                'concurrency': {'type': 'integer', 'default': 2},
                'limit': {'type': 'integer'},
                'provider_mode': {'type': 'string', 'default': 'free'},
                'export_dir': {'type': 'string'},
                'auto_schedule_youtube': {'type': 'boolean', 'default': False},
                'made_for_kids': {
                    'type': 'boolean',
                    'default': False,
                    'description': 'Defaults to false (general audience) so comments and subscriber notifications stay enabled.',
                },
            },
        },
    },
    {
        'name': 'get_generation_job',
        'description': 'Live progress for a generation job: stage, shot_index, qa_retries, mp4_path, qa_report, and project_id.',
        'inputSchema': {'type': 'object', 'properties': {'job_id': {'type': 'string'}}, 'required': ['job_id']},
    },
    {
        'name': 'schedule_youtube_short',
        'description': 'Upload a Short with native publishAt scheduling. Enforces the 6 uploads/day free quota and writes youtube_video_id plus youtube_url back to the manifest. made_for_kids defaults to false.',
        'inputSchema': {
            'type': 'object',
            'properties': {
                'project_id': {'type': 'string'},
                'mp4_path': {'type': 'string'},
                'manifest_path': {'type': 'string'},
                'concept_id': {'type': 'string'},
                'title': {'type': 'string'},
                'description': {'type': 'string'},
                'tags': {'type': 'array', 'items': {'type': 'string'}},
                'publish_at': {'type': 'string', 'description': 'RFC 3339 timestamp with a timezone offset.'},
                'made_for_kids': {
                    'type': 'boolean',
                    'default': False,
                    'description': 'Defaults to false. Set true only when the Short is made for kids.',
                },
            },
            'required': ['publish_at'],
        },
    },
]
GENERATOR_TOOL_NAMES = {tool['name'] for tool in GENERATOR_TOOLS}
TOOLS.extend(GENERATOR_TOOLS)
TOOLS.extend(TWISTCLIP_TOOLS)
READ_ONLY |= {
    'twistclip_status', 'twistclip_list_projects', 'twistclip_get_project', 'twistclip_list_clips',
    'twistclip_get_clip', 'twistclip_get_job', 'list_generation_presets', 'get_generation_job',
}
ONLINE |= {'schedule_youtube_short'}
DESTRUCTIVE = {'twistclip_delete_project'}


for _tool in TOOLS:
    _tool['annotations'] = {
        'readOnlyHint': _tool['name'] in READ_ONLY,
        'destructiveHint': _tool['name'] in DESTRUCTIVE,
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
        twistclip_url: str | None = None,
        twistclip_client: Any = None,
        allow_twistclip: bool = True,
    ) -> None:
        # TwistClip tools act on this computer's TwistClip engine with the operator's own token, outside
        # CLIPEX's per-account checks. Only the local (stdio) server may offer them; the remote /mcp
        # server, reachable by any account with an API key, is built with allow_twistclip=False.
        self.allow_twistclip = allow_twistclip
        self.tools = TOOLS if allow_twistclip else [t for t in TOOLS if t['name'] not in TWISTCLIP_TOOL_NAMES]
        self.api_url = (api_url or os.environ.get('CLIPPER_API_URL', 'http://127.0.0.1:8000')).rstrip('/')
        self.api_key = api_key if api_key is not None else os.environ.get('CLIPPER_API_KEY', '')
        self._client = http_client
        # Turns the API's relative download paths into links a person can open.
        self.public_url = (public_url or os.environ.get('CLIPPER_PUBLIC_URL') or self.api_url).rstrip('/')
        self.twistclip_url = (twistclip_url or os.environ.get('TWISTCLIP_BASE_URL') or os.environ.get('TWISTCLIP_URL')
                              or 'http://127.0.0.1:8080').strip().rstrip('/')
        self._twistclip_client = twistclip_client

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

    def _twistclip(self, method: str, path: str, body: Any = None) -> tuple[Any, bool]:
        """Call the local TwistClip engine's /api/v1 HTTP API (same calls as TwistClip's own MCP bridge)."""
        headers = {'x-twistclip': '1'}
        token = os.environ.get('TWISTCLIP_TOKEN', '').strip()
        if token:
            headers['Authorization'] = f'Bearer {token}'
        url = f'/api/v1{path}' if self._twistclip_client is not None else f'{self.twistclip_url}/api/v1{path}'
        try:
            if self._twistclip_client is not None:
                resp = self._twistclip_client.request(method, url, json=body, headers=headers)
            else:
                resp = httpx.request(method, url, json=body, headers=headers, timeout=60.0)
        except httpx.TransportError:
            return {'error': f'The TwistClip engine is not running at {self.twistclip_url}. '
                             'Start TwistClip on this computer (or set TWISTCLIP_BASE_URL), then try again.'}, True
        try:
            payload = resp.json() if resp.content else {}
        except Exception:
            payload = {'text': resp.text}
        if 200 <= resp.status_code < 300:
            return payload, False
        message = payload.get('message') or payload.get('error') or payload.get('detail') if isinstance(payload, dict) else payload
        return {'status_code': resp.status_code, 'error': f'TwistClip said: {message}'}, True

    def _call_twistclip(self, name: str, args: dict[str, Any]) -> tuple[Any, bool]:
        a = args
        if name == 'twistclip_status':
            return self._twistclip('GET', '/health')
        if name == 'twistclip_list_projects':
            return self._twistclip('GET', f"/projects?limit={int(a.get('limit', 50))}")
        if name == 'twistclip_get_project':
            return self._twistclip('GET', f"/projects/{a['project_id']}")
        if name == 'twistclip_create_project':
            # The delegated engine has its own downloader. Never pass it URLs
            # or URL-as-path strings, since we cannot verify redirect policy.
            path = _local_video_path(a.get('path'))
            if a.get('url') is not None or not path:
                return {'error': 'Remote links are disabled for the delegated engine. Select a local video file you own or are authorized to edit.'}, True
            return self._twistclip('POST', '/projects', {'title': a.get('title'), 'path': path,
                                                         'analyse': a.get('analyse', True), 'options': {}})
        if name == 'twistclip_delete_project':
            return self._twistclip('DELETE', f"/projects/{a['project_id']}")
        if name == 'twistclip_patch_project':
            return self._twistclip('PATCH', f"/projects/{a['project_id']}", {'title': a['title']} if 'title' in a else {})
        if name == 'twistclip_reanalyse':
            data, err = self._twistclip('GET', f"/projects/{a['project_id']}")
            if err:
                return data, err
            project = data.get('project', data) if isinstance(data, dict) else {}
            path = next((_local_video_path(project.get(k)) for k in ('source_path', 'file_path', 'video_path', 'path', 'source_file') if _local_video_path(project.get(k))), None) if isinstance(project, dict) else None
            if not path or any(project.get(k) for k in ('source_url', 'url', 'original_url')):
                return {'error': 'The delegated project does not have a verified local-only source. Create a project using an authorized local video file instead.'}, True
            return self._twistclip('POST', f"/projects/{a['project_id']}/analyse", {})
        if name == 'twistclip_list_clips':
            data, err = self._twistclip('GET', f"/projects/{a['project_id']}")
            return (data, err) if err else ({'clips': data.get('clips', []) if isinstance(data, dict) else []}, False)
        if name == 'twistclip_get_clip':
            return self._twistclip('GET', f"/clips/{a['clip_id']}")
        if name == 'twistclip_update_clip':
            return self._twistclip('PATCH', f"/clips/{a['clip_id']}", {k: a[k] for k in ('title', 'headline', 'state') if k in a})
        if name == 'twistclip_render_project':
            return self._twistclip('POST', f"/projects/{a['project_id']}/render",
                                   {'clip_ids': a.get('clip_ids'), 'short_side': a.get('short_side'), 'preview': a.get('preview')})
        if name == 'twistclip_render_clip':
            return self._twistclip('POST', f"/clips/{a['clip_id']}/render", {'short_side': a.get('short_side'), 'preview': a.get('preview')})
        if name == 'twistclip_auto_edit':
            return self._twistclip('POST', f"/projects/{a['project_id']}/auto-edit", {
                'silence': a.get('silence', True), 'fillers': a.get('fillers', True), 'clean_audio': a.get('clean_audio', True),
                'headline': a.get('headline', True), 'caption_template': a.get('caption_template', 'word-cut')})
        if name == 'twistclip_package_project':
            return self._twistclip('POST', f"/projects/{a['project_id']}/package", {
                'mode': a.get('mode', 'zip'), 'clip_ids': a.get('clip_ids') or [], 'short_side': a.get('short_side'), 'name': a.get('name')})
        if name == 'twistclip_get_job':
            return self._twistclip('GET', f"/jobs/{a['job_id']}")
        if name == 'twistclip_cancel_job':
            return self._twistclip('POST', f"/jobs/{a['job_id']}/cancel", {})
        return {'error': f'Unknown tool: {name}'}, True

    def _generator_response(self, resp) -> tuple[Any, bool]:
        try:
            payload = resp.json()
        except Exception:
            payload = {'text': resp.text}
        if isinstance(payload, dict) and payload.get('status') == 'engine_offline':
            return payload, False
        if 200 <= resp.status_code < 300:
            return self._tidy(payload), False
        return {'status_code': resp.status_code, 'error': payload}, True

    def _call_generator(self, name: str, args: dict[str, Any]) -> tuple[Any, bool]:
        try:
            if name == 'list_generation_presets':
                resp = self._request('GET', '/api/generator/presets')
            elif name == 'create_storyboard':
                resp = self._request('POST', '/api/generator/storyboards', json_body=args)
            elif name == 'generate_short':
                resp = self._request('POST', '/api/generator/shorts', json_body=args)
            elif name == 'generate_batch':
                body = dict(args)
                body['made_for_kids'] = args.get('made_for_kids') is True
                resp = self._request('POST', '/api/generator/batches', json_body=body)
            elif name == 'get_generation_job':
                resp = self._request('GET', f"/api/generator/jobs/{args['job_id']}")
            elif name == 'schedule_youtube_short':
                body = dict(args)
                # Missing means a general audience. Comments and notifications stay on.
                body['made_for_kids'] = args.get('made_for_kids') is True
                resp = self._request('POST', '/api/generator/youtube', json_body=body)
            else:
                return {'error': f'Unknown tool: {name}'}, True
        except httpx.TransportError:
            return {'status': 'engine_offline', 'queued': True}, False
        return self._generator_response(resp)

    def _call_tool(self, name: str, args: dict[str, Any]) -> tuple[Any, bool]:
        if name in TWISTCLIP_TOOL_NAMES:
            if not self.allow_twistclip:
                return {'error': f'Unknown tool: {name}'}, True
            return self._call_twistclip(name, args)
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
            return {'error': 'Scraped video search is disabled; upload a video file you own or are authorized to edit.'}, True
        elif name == 'import_video':
            body = {'url': args['url'], 'query': args.get('query', ''),
                    'target_length': args.get('target_length', 'auto')}
            resp = self._request('POST', '/projects/import-url', json_body=body)
        elif name == 'get_project':
            resp = self._request('GET', f"/projects/{args['project_id']}")
        elif name == 'edit_clip':
            body = {k: args[k] for k in ('prompt', 'clip_index', 'aspect_ratio', 'resolution') if args.get(k)}
            resp = self._request('POST', f"/projects/{args['project_id']}/auto-edit", json_body=body)
        elif name in GENERATOR_TOOL_NAMES:
            return self._call_generator(name, args)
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
                    'serverInfo': {'name': 'clipper-mcp', 'title': 'CLIPPER', 'version': '1.2.0'},
                    'instructions': INSTRUCTIONS + (TWISTCLIP_INSTRUCTIONS if self.allow_twistclip else ''),
                },
            }

        if method == 'ping':
            return {'jsonrpc': '2.0', 'id': req_id, 'result': {}}

        if method == 'tools/list':
            return {'jsonrpc': '2.0', 'id': req_id, 'result': {'tools': self.tools}}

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
