"""Native Studio's per-account, non-secret processing preferences (no cloud adapters)."""
from __future__ import annotations

from contextlib import closing
import json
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


def verified_model(lookup=None):
    """Metadata only. Reject hosted aliases even when listed by the local Ollama daemon."""
    lookup = lookup or _local_json
    try:
        tags = lookup('/api/tags').get('models', [])
        candidates = [m['name'] for m in tags if isinstance(m, dict) and isinstance(m.get('name'), str)
            and not any(w in m['name'].lower() for w in ('cloud', 'embed', '://'))
            and not m.get('remote_model') and not m.get('remote_host')]
        priority = ['qwen3.5:4b', 'lfm3:1.7b', 'qwen3.5:9b']
        candidates.sort(key=lambda name: priority.index(name) if name in priority else len(priority))
        for name in candidates[:4]:
            info = lookup('/api/show', {'model': name})
            if (not info.get('remote_model') and not info.get('remote_host')
                    and (info.get('details') or {}).get('quantization_level')
                    and (info.get('model_info') or {}).get('general.architecture')):
                return name
    except (OSError, ValueError, TypeError, KeyError, AttributeError):
        pass
    return ''
