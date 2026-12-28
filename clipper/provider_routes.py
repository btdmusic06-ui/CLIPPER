"""Native Studio's per-account, non-secret processing preferences (no cloud adapters)."""
from __future__ import annotations

from contextlib import closing
import json
import http.client
import re
import os
import sqlite3
import urllib.request

DEFAULT = {'highlights': 'rules', 'captions': 'whisper'}
CHOICES = {'highlights': ('rules', 'ollama'), 'captions': ('whisper', 'manual')}
LOCAL_BASE = 'http://127.0.0.1:11434'


def native_enabled():
    return os.environ.get('CLIPEX_NATIVE_AI_SETTINGS') == '1'


def validated(settings):
    if not isinstance(settings, dict) or set(settings) != set(CHOICES) or any(
        not isinstance(settings[k], str) or settings[k] not in choices for k, choices in CHOICES.items()
    ):
        raise ValueError('Choose a supported local provider for each task.')
    return {k: settings[k] for k in CHOICES}


def _table(c):
    c.execute('CREATE TABLE IF NOT EXISTS native_ai_routes (owner TEXT PRIMARY KEY, highlights TEXT NOT NULL, captions TEXT NOT NULL)')


def read(db, owner):
    if not owner:
        return DEFAULT.copy()
    with closing(sqlite3.connect(db)) as c:
        _table(c)
        row = c.execute('SELECT highlights, captions FROM native_ai_routes WHERE owner=?', (owner,)).fetchone()
    if row:
        try:
            return validated(dict(zip(CHOICES, row)))
        except ValueError:
            pass
    return DEFAULT.copy()


def save(db, owner, settings):
    if not owner:
        raise ValueError('Missing signed-in account')
    safe = validated(settings)
    with closing(sqlite3.connect(db)) as c, c:
        _table(c)
        c.execute('INSERT INTO native_ai_routes(owner,highlights,captions) VALUES (?,?,?) '
                  'ON CONFLICT(owner) DO UPDATE SET highlights=excluded.highlights, captions=excluded.captions',
                  (owner, safe['highlights'], safe['captions']))
    return safe


def social_summary(db, owner):
    # No relay sync, token columns, user identifiers or upstream requests.
    result = {'youtube': 'none', 'tiktok': 'none'}
    with closing(sqlite3.connect(db)) as conn:
        if not conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='social_accounts'").fetchone():
            return result
        rows = conn.execute("SELECT platform, status FROM social_accounts WHERE owner=? AND platform IN ('youtube','tiktok')", (owner,))
        for platform, status in rows:
            if status == 'connected':
                result[platform] = 'linked'
            elif status != 'disconnected' and result[platform] != 'linked':
                result[platform] = 'attention'
    return result


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def local_open(request, *, timeout):
    return urllib.request.build_opener(urllib.request.ProxyHandler({}), _NoRedirect()).open(request, timeout=timeout)


def _local_json(endpoint, body=None):
    req = urllib.request.Request(LOCAL_BASE + endpoint,
        data=json.dumps(body).encode() if body is not None else None,
        headers={'Content-Type': 'application/json'})
    with local_open(req, timeout=1.5) as response:
        return json.loads(response.read(4 * 1024 * 1024 + 1))


LOCAL_TEXT_MODEL_PRIORITY = ('qwen3.5:4b', 'lfm3:1.7b', 'qwen3.5:9b')


def _local_model_name(value):
    return (isinstance(value, str) and len(value) <= 160
            and re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._/-]*(?::[A-Za-z0-9._-]+)?', value)
            and '..' not in value and not any(word in value.lower() for word in ('cloud', 'embed', '://')))


def _smallest_model_key(row):
    size = row.get('size')
    return size if isinstance(size, int) and not isinstance(size, bool) and size > 0 else float('inf')


def verified_model(lookup=None, *, preferred=None, tags=None):
    """Select a verified on-device text model; only return its safe identifier.

    A valid explicitly configured local preference outranks the established
    lightweight defaults; other candidates are tried smallest-first. A listing
    alone never authorizes inference: /api/show must corroborate local weights.
    """
    lookup = lookup or _local_json
    if preferred is None:
        preferred = os.environ.get('CLIPPER_OLLAMA_MODEL', '').strip()
    try:
        tags = lookup('/api/tags') if tags is None else tags
        rows = tags.get('models') if isinstance(tags, dict) else None
        if not isinstance(rows, list):
            return ''
        candidates = [m for m in rows if isinstance(m, dict) and _local_model_name(m.get('name'))
                      and not m.get('remote_model') and not m.get('remote_host')]
        def rank(row):
            name = row['name']
            return (-1 if name == preferred else LOCAL_TEXT_MODEL_PRIORITY.index(name)
                    if name in LOCAL_TEXT_MODEL_PRIORITY else len(LOCAL_TEXT_MODEL_PRIORITY), _smallest_model_key(row))
        candidates.sort(key=rank)
        unique_names = list(dict.fromkeys(m['name'] for m in candidates))
        for name in unique_names[:4]:
            try:
                info = lookup('/api/show', {'model': name})
                if not isinstance(info, dict) or info.get('remote_model') or info.get('remote_host'):
                    continue
                details, model_info = info.get('details'), info.get('model_info')
                caps = info.get('capabilities')
                if caps is not None and (not isinstance(caps, list) or 'completion' not in caps):
                    continue
                if (isinstance(details, dict) and isinstance(details.get('quantization_level'), str)
                        and details['quantization_level'].strip()
                        and isinstance(model_info, dict) and isinstance(model_info.get('general.architecture'), str)
                        and model_info['general.architecture'].strip()):
                    return name
            except (OSError, ValueError, TypeError, KeyError, AttributeError, http.client.HTTPException):
                continue
    except (OSError, ValueError, TypeError, KeyError, AttributeError, http.client.HTTPException):
        pass
    return ''
