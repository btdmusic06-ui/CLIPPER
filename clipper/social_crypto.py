"""Authenticated encryption at rest for social OAuth access and refresh tokens.

Uses Fernet (AES-128-CBC + HMAC-SHA256) with MultiFernet support for zero-downtime
key rotation via ``CLIPPER_TOKEN_ENCRYPTION_KEY`` (comma-separated keys).
When the env var is unset, a persistent random key is generated under the data
directory with restricted file permissions so local desktop connections survive restarts.
"""
from __future__ import annotations

import base64
import hashlib
import os
import threading
from pathlib import Path
from typing import Any

from cryptography.fernet import Fernet, InvalidToken, MultiFernet
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

_KEY_LOCK = threading.Lock()
KEY_ENV_VAR = 'CLIPPER_TOKEN_ENCRYPTION_KEY'
KEY_FILENAME = '.social_token.key'


class TokenDecryptionError(RuntimeError):
    """Raised when an encrypted OAuth token cannot be decrypted or was tampered with."""


def _normalize_fernet_key(raw: str) -> bytes:
    candidate = raw.strip().encode('utf-8')
    try:
        decoded = base64.urlsafe_b64decode(candidate)
        if len(decoded) == 32 and base64.urlsafe_b64encode(decoded) == candidate:
            return candidate
    except Exception:
        pass
    # Derive a deterministic 32-byte Fernet key from an operator passphrase using HKDF-SHA256.
    kdf = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=b'clipex-social-token-encryption-v1',
        info=b'fernet-key',
    )
    return base64.urlsafe_b64encode(kdf.derive(candidate))


def _keyfile_path(db_path: Path | str) -> Path:
    p = Path(db_path)
    parent = p.parent if p.parent != Path('') else Path('.')
    return parent / KEY_FILENAME


def _load_or_create_keyfile(path: Path) -> bytes:
    with _KEY_LOCK:
        if path.is_file():
            raw = path.read_text(encoding='utf-8').strip()
            if raw:
                return _normalize_fernet_key(raw)
        path.parent.mkdir(parents=True, exist_ok=True)
        generated = Fernet.generate_key()
        tmp = path.with_suffix('.key.tmp')
        tmp.write_bytes(generated + b'\n')
        try:
            os.chmod(tmp, 0o600)
        except OSError:
            pass
        os.replace(tmp, path)
        try:
            os.chmod(path, 0o600)
        except OSError:
            pass
        return generated


def _resolve_fernet(db_path: Path | str) -> tuple[MultiFernet, str, int]:
    env_raw = (os.environ.get(KEY_ENV_VAR) or '').strip()
    if env_raw:
        parts = [p.strip() for p in env_raw.split(',') if p.strip()]
        keys = [_normalize_fernet_key(p) for p in parts]
        return MultiFernet([Fernet(k) for k in keys]), 'env', len(keys)
    # In-memory SQLite databases are used only by tests; derive a stable process key per test run if needed.
    if str(db_path) == ':memory:':
        digest = hashlib.sha256(b'clipex-memory-test-key').digest()
        key = base64.urlsafe_b64encode(digest)
        return MultiFernet([Fernet(key)]), 'ephemeral_memory', 1
    key = _load_or_create_keyfile(_keyfile_path(db_path))
    return MultiFernet([Fernet(key)]), 'local_keyfile', 1


def encrypt_secret(value: str | None, db_path: Path | str) -> str | None:
    if value is None:
        return None
    text = str(value)
    if not text:
        return None
    mf, _, _ = _resolve_fernet(db_path)
    return 'v1:' + mf.encrypt(text.encode('utf-8')).decode('ascii')


def decrypt_secret(ciphertext: str | None, db_path: Path | str) -> str | None:
    if not ciphertext:
        return None
    if not isinstance(ciphertext, str) or not ciphertext.startswith('v1:'):
        raise TokenDecryptionError('Unsupported token ciphertext format')
    token = ciphertext[3:].encode('ascii')
    mf, _, _ = _resolve_fernet(db_path)
    try:
        return mf.decrypt(token).decode('utf-8')
    except (InvalidToken, ValueError, UnicodeDecodeError) as exc:
        raise TokenDecryptionError('Stored social token could not be decrypted with the active key') from exc


def rotate_secret(ciphertext: str | None, db_path: Path | str) -> str | None:
    if not ciphertext:
        return None
    if not ciphertext.startswith('v1:'):
        raise TokenDecryptionError('Unsupported token ciphertext format')
    mf, _, _ = _resolve_fernet(db_path)
    try:
        return 'v1:' + mf.rotate(ciphertext[3:].encode('ascii')).decode('ascii')
    except InvalidToken as exc:
        raise TokenDecryptionError('Stored social token could not be rotated with the active key') from exc


def key_status(db_path: Path | str) -> dict[str, Any]:
    _, source, count = _resolve_fernet(db_path) if (os.environ.get(KEY_ENV_VAR) or '').strip() else (None, 'local_keyfile' if str(db_path) != ':memory:' else 'ephemeral_memory', 1)
    return {
        'env_var': KEY_ENV_VAR,
        'source': source,
        'key_count': count,
        'env_configured': source == 'env',
    }
