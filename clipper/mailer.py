"""Local SMTP delivery for account email (password resets).

Supabase Auth recovery is tried first by the API layer; this module is the
self-hosted fallback so a local install without Supabase can still deliver
reset links. Unconfigured (no CLIPPER_SMTP_HOST) it simply returns False.
"""
from __future__ import annotations

import logging
import os
import smtplib
from email.message import EmailMessage

LOG = logging.getLogger(__name__)


def smtp_configured() -> bool:
    return bool((os.environ.get('CLIPPER_SMTP_HOST') or '').strip())


def send_password_reset(email: str, token: str) -> bool:
    """Email a reset link containing ``token``. False when SMTP is not configured."""
    host = (os.environ.get('CLIPPER_SMTP_HOST') or '').strip()
    if not host:
        LOG.warning('Password reset requested but no email delivery is configured '
                    '(set CLIPPER_SMTP_HOST or Supabase Auth); token cannot be delivered.')
        return False
    try:
        port = int(os.environ.get('CLIPPER_SMTP_PORT') or 587)
    except ValueError:
        port = 587
    public = (os.environ.get('CLIPPER_PUBLIC_URL') or '').strip().rstrip('/')
    link = f'{public}/reset-password?token={token}' if public else token
    message = EmailMessage()
    message['Subject'] = 'Reset your CLIPPER password'
    message['From'] = (os.environ.get('CLIPPER_MAIL_FROM') or 'no-reply@clipper.local').strip()
    message['To'] = email.strip().lower()
    message.set_content(
        'A password reset was requested for your CLIPPER account.\n\n'
        f'Choose a new password here: {link}\n\n'
        'If you did not request this, ignore this email; your password is unchanged.\n'
    )
    try:
        with smtplib.SMTP(host, port, timeout=10) as server:
            if (os.environ.get('CLIPPER_SMTP_TLS') or '1').strip().lower() not in ('0', 'false', 'no', 'off'):
                server.starttls()
            user = (os.environ.get('CLIPPER_SMTP_USER') or '').strip()
            if user:
                server.login(user, os.environ.get('CLIPPER_SMTP_PASSWORD') or '')
            server.send_message(message)
        return True
    except Exception as exc:
        LOG.warning('Password reset email delivery failed (%s)', type(exc).__name__)
        return False
