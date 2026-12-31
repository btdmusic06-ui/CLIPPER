"""Opt-in desktop-only text providers for one storyboard request at a time.

Keys are per local CLIPEX account, encrypted with Windows current-user DPAPI.
No environment/provider autodetection, remote model discovery, uploads, retries,
fallback, background generation or hosted CLIPEX credentials.
"""
from __future__ import annotations

import ctypes
from ctypes import wintypes
import hashlib
import http.client
import json
import os
import re
import sqlite3
import ssl
import time
import uuid
from contextlib import closing
from pathlib import Path
from typing import Any

PROVIDERS = {
    'gemini': {'label': 'Gemini (Google AI API)', 'host': 'generativelanguage.googleapis.com'},
    'claude': {'label': 'Claude (Anthropic API)', 'host': 'api.anthropic.com'},
    'openai': {'label': 'OpenAI API / text-capable Codex models', 'host': 'api.openai.com'},
    'grok': {'label': 'Grok (xAI API)', 'host': 'api.x.ai'},
    'groq': {'label': 'Groq API', 'host': 'api.groq.com'},
}
OUTPUT_TOKENS = 4096
MAX_REPLY_BYTES = 1024 * 1024
MAX_PROMPT_BYTES = 24 * 1024
TIMEOUT = 90
_MODEL = re.compile(r'^[A-Za-z0-9][A-Za-z0-9._/-]{0,119}$')
_NON_TEXT = re.compile(r'(image|imagen|imagine|veo|sora|audio|speech|whisper|embedding|embed|tts|realtime|compound|video|moderation)', re.I)


class CloudError(RuntimeError):
    """Only these curated safe messages may reach the UI."""


class SecretStoreError(CloudError):
    pass


def available() -> bool:
    return os.name == 'nt'


def provider_id(value: Any) -> str:
    if not isinstance(value, str) or value not in PROVIDERS:
        raise ValueError('Choose a supported provider.')
    return value


def model_id(provider: str, value: Any) -> str:
    provider_id(provider)
    if not isinstance(value, str):
        raise ValueError('Enter the exact text model ID from your provider dashboard.')
    model = value.strip()
    if provider == 'gemini':
        model = model.removeprefix('models/')
    if (not _MODEL.fullmatch(model) or '..' in model or '//' in model
            or model.endswith('/') or _NON_TEXT.search(model)
            or model.startswith(('AIza', 'sk-', 'xai-', 'gsk_', 'eyJ'))
            or (provider != 'groq' and '/' in model)):
        raise ValueError('Enter a text-generation model ID, not a URL, media model or tool-enabled model.')
    lower = model.lower()
    prefixes = {'gemini': ('gemini-',), 'claude': ('claude-',), 'openai': ('gpt-', 'o1', 'o3', 'o4', 'codex-'),
                'grok': ('grok-',)}
    if provider in prefixes and not lower.startswith(prefixes[provider]):
        raise ValueError('Choose a text model ID from this provider.')
    return model


def suggest_provider(value: str) -> str | None:
    for prefix, provider in (('AIza', 'gemini'), ('sk-ant-', 'claude'), ('sk-proj-', 'openai'),
                             ('sk-svcacct-', 'openai'), ('xai-', 'grok'), ('gsk_', 'groq')):
        if value.startswith(prefix):
            return provider
    return None


def key_value(provider: str, value: Any) -> str:
    provider_id(provider)
    if not isinstance(value, str):
        raise ValueError('Enter an API key from the selected provider.')
    key = value.strip()
    if not 16 <= len(key) <= 512 or any(not 33 <= ord(c) <= 126 for c in key):
        raise ValueError('Enter a single API key without spaces or line breaks.')
    hint = suggest_provider(key)
    if hint and hint != provider:
        raise ValueError('The key prefix belongs to a different provider. Confirm the provider before saving.')
    # Never accept account/session OAuth tokens, consumer subscription logins
    # (ChatGPT/Codex/Claude Pro/Max), or generic URLs.
    lower = key.lower()
    if (key.startswith(('eyJ', 'Bearer', 'Basic', 'Key', 'http:', 'https:', 'sk-ant-oat', 'sk-ant-ort',
                        'sk-ant-oauth', 'sk-ant-sid', 'ya29.', 'sess-', 'chatgpt-', 'codex-oauth', 'oa-sess'))
            or 'sessionkey' in lower
            or 'oauth' in lower
            or re.fullmatch(r'[^.]+\.[^.]+\.[^.]+', key)):
        raise ValueError('Use an official provider API key, not a ChatGPT/Codex/Claude subscription login token, OAuth token, or URL.')
    return key


class _Blob(ctypes.Structure):
    _fields_ = [('cbData', wintypes.DWORD), ('pbData', ctypes.POINTER(ctypes.c_ubyte))]


def _blob(data: bytes):
    buffer = (ctypes.c_ubyte * len(data)).from_buffer_copy(data)
    return _Blob(len(data), buffer), buffer


def _dpapi_raw(payload: bytes, entropy_label: str, *, protect: bool) -> bytes:
    if not available():
        raise SecretStoreError('Windows protected storage is unavailable. No key was saved or sent.')
    entropy = hashlib.sha256(entropy_label.encode('utf-8')).digest()
    source, source_buffer = _blob(payload)
    extra, entropy_buffer = _blob(entropy)
    out = _Blob()
    try:
        # Windows current-user DPAPI, never CRYPTPROTECT_LOCAL_MACHINE and
        # never a plaintext fallback. UI forbidden prevents unattended popups.
        crypt = ctypes.WinDLL('crypt32.dll', use_last_error=True)
        local_free = ctypes.WinDLL('kernel32.dll', use_last_error=True).LocalFree
        local_free.argtypes = [ctypes.c_void_p]
        local_free.restype = ctypes.c_void_p
        function = crypt.CryptProtectData if protect else crypt.CryptUnprotectData
        function.argtypes = [ctypes.POINTER(_Blob), ctypes.c_void_p, ctypes.POINTER(_Blob),
                             ctypes.c_void_p, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(_Blob)]
        function.restype = wintypes.BOOL
        if not function(ctypes.byref(source), None, ctypes.byref(extra), None, None, 1, ctypes.byref(out)):
            raise SecretStoreError('Windows could not unlock this stored key. Replace it in AI settings.')
        return ctypes.string_at(out.pbData, out.cbData)
    except SecretStoreError:
        raise
    except Exception:
        raise SecretStoreError('Windows protected storage is unavailable. No key was saved or sent.') from None
    finally:
        ctypes.memset(source_buffer, 0, len(source_buffer))
        if out.pbData:
            ctypes.memset(out.pbData, 0, out.cbData)
            local_free(ctypes.cast(out.pbData, ctypes.c_void_p))


def _dpapi(payload: bytes, owner: str, provider: str, *, protect: bool) -> bytes:
    return _dpapi_raw(payload, f'CLIPEX cloud text key v1\0{owner}\0{provider}', protect=protect)


def dpapi_protect(payload: bytes, domain: str, owner: str, provider: str) -> bytes:
    return _dpapi_raw(payload, f'{domain}\0{owner}\0{provider}', protect=True)


def dpapi_unprotect(payload: bytes, domain: str, owner: str, provider: str) -> bytes:
    return _dpapi_raw(payload, f'{domain}\0{owner}\0{provider}', protect=False)


def _connect(db_path: Path | str) -> sqlite3.Connection:
    c = sqlite3.connect(db_path, timeout=10)
    c.execute('''CREATE TABLE IF NOT EXISTS native_cloud_text_keys (
        owner TEXT NOT NULL, provider TEXT NOT NULL, model TEXT NOT NULL,
        encrypted BLOB NOT NULL, revision TEXT NOT NULL,
        PRIMARY KEY(owner, provider)
    )''')
    return c


def owner_scope(owner: str) -> str:
    return hashlib.sha256(f'CLIPEX cloud key scope v1\0{owner}'.encode()).hexdigest()


MASKED_KEY = '••••••••••••'
PRIMARY_DIRECTOR_PROVIDERS = ('claude', 'openai', 'gemini')


def status(db_path, owner) -> dict[str, Any]:
    # No decryption, provider contacts, secret fingerprints, key suffixes or
    # active credentials in status. A saved key is not a verified working key.
    with closing(_connect(db_path)) as c:
        rows = dict(c.execute('SELECT provider, model FROM native_cloud_text_keys WHERE owner=?', (owner,)))
    return {'available': available(), 'owner_scope': owner_scope(owner), 'max_output_tokens': OUTPUT_TOKENS,
            'providers': [{'id': key, 'label': meta['label'], 'configured': key in rows,
                           'masked_key': MASKED_KEY if key in rows else '',
                           'role': 'director',
                           'tier': 'primary' if key in PRIMARY_DIRECTOR_PROVIDERS else 'additional',
                           'model': rows.get(key, ''), 'host': meta['host']}
                          for key, meta in PROVIDERS.items()]}


def save(db_path, owner, provider, model, key) -> dict[str, Any]:
    provider = provider_id(provider)
    model = model_id(provider, model)
    key = key_value(provider, key)
    ciphertext = _dpapi(key.encode('utf-8'), owner, provider, protect=True)
    with closing(_connect(db_path)) as c, c:
        c.execute('INSERT INTO native_cloud_text_keys(owner,provider,model,encrypted,revision) VALUES(?,?,?,?,?) '
                  'ON CONFLICT(owner,provider) DO UPDATE SET model=excluded.model,encrypted=excluded.encrypted,revision=excluded.revision',
                  (owner, provider, model, ciphertext, uuid.uuid4().hex))
    return status(db_path, owner)


def remove(db_path, owner, provider) -> dict[str, Any]:
    provider = provider_id(provider)
    with closing(_connect(db_path)) as c, c:
        c.execute('DELETE FROM native_cloud_text_keys WHERE owner=? AND provider=?', (owner, provider))
    return status(db_path, owner)


def erase_owner(db_path, owner) -> None:
    with closing(sqlite3.connect(db_path, timeout=10)) as c, c:
        if c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='native_cloud_text_keys'").fetchone():
            c.execute('DELETE FROM native_cloud_text_keys WHERE owner=?', (owner,))
        if c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='native_cloud_video_keys'").fetchone():
            c.execute('DELETE FROM native_cloud_video_keys WHERE owner=?', (owner,))
        if c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='native_cloud_video_jobs'").fetchone():
            c.execute('DELETE FROM native_cloud_video_jobs WHERE owner=?', (owner,))


def revision_for(db_path, owner, provider, model) -> str:
    provider = provider_id(provider)
    model = model_id(provider, model)
    if not available():
        raise SecretStoreError('Windows protected storage is unavailable.')
    with closing(_connect(db_path)) as c:
        row = c.execute('SELECT model, revision FROM native_cloud_text_keys WHERE owner=? AND provider=?', (owner, provider)).fetchone()
    if not row or row[0] != model:
        raise CloudError('The saved provider or model changed. Refresh AI settings and confirm the request again.')
    return str(row[1])


def _credential(db_path, owner, provider, model, revision) -> str:
    with closing(_connect(db_path)) as c:
        row = c.execute('SELECT encrypted FROM native_cloud_text_keys WHERE owner=? AND provider=? AND model=? AND revision=?',
                        (owner, provider, model, revision)).fetchone()
    if not row:
        raise CloudError('The saved key changed before generation. Add the key and confirm again.')
    try:
        return key_value(provider, _dpapi(bytes(row[0]), owner, provider, protect=False).decode('utf-8'))
    except (ValueError, UnicodeError):
        raise SecretStoreError('The saved key is not usable. Replace it in AI settings.') from None


def _request_json(provider: str, path: str, headers: dict[str, str], payload: dict[str, Any]) -> dict[str, Any]:
    """One direct HTTPS request, fixed service hosts, no redirects/proxies."""
    host = PROVIDERS[provider]['host']
    # The caller selects from constant path templates. The only possible
    # interpolated identifier (Gemini model) was validated, never a URL.
    expected = ('/v1beta/models/' if provider == 'gemini' else
                '/v1/messages' if provider == 'claude' else
                '/openai/v1/chat/completions' if provider == 'groq' else '/v1/responses')
    if not (re.fullmatch(r'/v1beta/models/gemini-[A-Za-z0-9._-]+:generateContent', path)
            if provider == 'gemini' else path == expected):
        raise CloudError('Unsupported provider request.')
    data = json.dumps(payload, ensure_ascii=False).encode('utf-8')
    if len(data) > MAX_PROMPT_BYTES:
        raise CloudError('The script request is too large. Shorten it before sending.')
    deadline = time.monotonic() + TIMEOUT
    conn = http.client.HTTPSConnection(host, 443, timeout=15, context=ssl.create_default_context())
    conn.set_debuglevel(0)
    try:
        conn.request('POST', path, body=data, headers={'Content-Type': 'application/json',
                                                      'Accept': 'application/json', **headers})
        response = conn.getresponse()
        status_code = response.status
        if status_code != 200:
            if status_code in (401, 403):
                raise CloudError('The provider rejected the API key or access. Check AI settings and provider permissions.')
            if status_code == 429:
                raise CloudError('Provider quota or rate limit reached. Check the provider account; no retry was sent.')
            if status_code in (400, 404, 422):
                raise CloudError('The provider rejected this text model or request. Check the model ID in AI settings.')
            raise CloudError('The provider did not complete the request. Check its status and usage; no retry was sent.')
        chunks, size = [], 0
        while time.monotonic() < deadline:
            chunk = response.read1(min(65536, MAX_REPLY_BYTES + 1 - size))
            if not chunk:
                break
            chunks.append(chunk)
            size += len(chunk)
            if size > MAX_REPLY_BYTES:
                raise CloudError('The provider response was too large. No script was applied.')
        else:
            raise CloudError('The request timed out. Check provider usage; no retry was sent.')
        value = json.loads(b''.join(chunks))
        if not isinstance(value, dict):
            raise CloudError('The provider returned an unsupported reply.')
        return value
    except CloudError:
        raise
    except (OSError, ValueError, http.client.HTTPException):
        # Do not expose response bodies, network exception details, account
        # identifiers, request URL parameters, prompt or key to clients/logs.
        raise CloudError('Could not complete the provider request. Check connection and usage; no retry was sent.') from None
    finally:
        conn.close()


def _extract(provider: str, reply: dict[str, Any]) -> str:
    try:
        if reply.get('error'):
            raise ValueError()
        if provider == 'gemini':
            candidate = reply['candidates'][0]
            if candidate.get('finishReason') != 'STOP':
                raise ValueError()
            parts = candidate['content']['parts']
            text = '\n'.join(p['text'] for p in parts if isinstance(p.get('text'), str) and not p.get('thought'))
        elif provider == 'claude':
            if reply.get('stop_reason') != 'end_turn':
                raise ValueError()
            text = '\n'.join(p['text'] for p in reply['content'] if p.get('type') == 'text')
        elif provider == 'groq':
            choice = reply['choices'][0]
            if choice.get('finish_reason') != 'stop':
                raise ValueError()
            text = choice['message']['content']
        else:
            if reply.get('status') != 'completed':
                raise ValueError()
            text = '\n'.join(part['text'] for item in reply['output'] if item.get('type') == 'message'
                             for part in item['content'] if part.get('type') == 'output_text')
        if not isinstance(text, str) or not text.strip():
            raise ValueError()
        return text.strip()
    except (KeyError, IndexError, TypeError, AttributeError, ValueError):
        raise CloudError('The provider did not return a complete text response. No script was applied.') from None


def generate(db_path, owner, provider, model, revision, prompt) -> str:
    provider = provider_id(provider)
    model = model_id(provider, model)
    key = _credential(db_path, owner, provider, model, revision)
    if provider == 'gemini':
        path, headers = f'/v1beta/models/{model}:generateContent', {'x-goog-api-key': key}
        payload = {'contents': [{'role': 'user', 'parts': [{'text': prompt}]}],
                   'generationConfig': {'maxOutputTokens': OUTPUT_TOKENS}}
    elif provider == 'claude':
        path, headers = '/v1/messages', {'x-api-key': key, 'anthropic-version': '2026-10-21'}
        payload = {'model': model, 'max_tokens': OUTPUT_TOKENS, 'messages': [{'role': 'user', 'content': prompt}]}
    elif provider == 'groq':
        path, headers = '/openai/v1/chat/completions', {'Authorization': f'Bearer {key}'}
        payload = {'model': model, 'max_completion_tokens': OUTPUT_TOKENS, 'messages': [{'role': 'user', 'content': prompt}]}
    else:
        path, headers = '/v1/responses', {'Authorization': f'Bearer {key}'}
        payload = {'model': model, 'input': prompt, 'max_output_tokens': OUTPUT_TOKENS, 'store': False}
    reply = _request_json(provider, path, headers, payload)
    text = _extract(provider, reply)
    # A provider must never reflect our credential back into the script/UI.
    # A JSON-encoded key should not be reflected even if escaped as Unicode.
    normalized_text = text
    try:
        normalized_text = json.dumps(json.loads(text), ensure_ascii=False)
    except (TypeError, ValueError):
        pass
    if key in text or key in normalized_text:
        raise CloudError('The provider response could not be safely displayed.')
    return text
