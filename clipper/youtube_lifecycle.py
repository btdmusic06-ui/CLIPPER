"""YouTube-only API data lifecycle. Never processes source media or other providers.

Google revocation applies to the actual OAuth grant, not merely a channel ID.
Do not confuse two authorized managers of one channel with one grant. Local
purge happens transactionally before attempting a remote revoke. The temporary
retry vault holds only an encrypted revocation token for at most seven days.
"""
from __future__ import annotations

from contextlib import closing
from datetime import timedelta
import hashlib
import hmac
import json
import logging
import sqlite3
import uuid

import httpx
from clipper import social_crypto, social_providers
from clipper.social_providers import SocialProviderError

LOG = logging.getLogger(__name__)
DATA_TTL = timedelta(days=30)
VALIDATION_INTERVAL = timedelta(days=1)
RETRY_INTERVAL = timedelta(hours=4)
REVOKE_TTL = timedelta(days=7)


def schema(c):
    fields = {r[1] for r in c.execute('PRAGMA table_info(social_accounts)')}
    for name in ('youtube_validated_at', 'youtube_next_check_at'):
        if name not in fields:
            try:
                c.execute(f'ALTER TABLE social_accounts ADD COLUMN {name} TEXT')
            except sqlite3.OperationalError as exc:
                if 'duplicate column' not in str(exc).lower():
                    raise
    fields = {r[1] for r in c.execute('PRAGMA table_info(social_posts)')}
    if 'youtube_api_fetched_at' not in fields:
        try:
            c.execute('ALTER TABLE social_posts ADD COLUMN youtube_api_fetched_at TEXT')
        except sqlite3.OperationalError as exc:
            if 'duplicate column' not in str(exc).lower():
                raise
    c.execute('''CREATE TABLE IF NOT EXISTS youtube_revoke_queue (
        id TEXT PRIMARY KEY, token_enc TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL, next_attempt_at TEXT NOT NULL, expires_at TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0)''')


def _hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def _credential(db_path, row):
    return social_crypto.decrypt_secret(row['refresh_token_enc'] or row['access_token_enc'], db_path) or ''


def valid_at(row):
    from clipper import social
    d = dict(row)
    # The original channel lookup occurred on initial connection. An ordinary
    # token refresh/update is NOT a fresh channel lookup; never use updated_at.
    return social._parse_dt(d.get('youtube_validated_at') or d.get('connected_at'))


def stale(row, now):
    at = valid_at(row)
    return at is None or at <= now - DATA_TTL


def due(row, now):
    at = valid_at(row)
    return at is None or at <= now - VALIDATION_INTERVAL


def _table(c, name):
    return bool(c.execute('SELECT 1 FROM sqlite_master WHERE type=\'table\' AND name=?', (name,)).fetchone())


def purge_post(c, owner, post_id):
    """Erase provider-returned data, never the source clip or user-written title."""
    c.execute('PRAGMA secure_delete=ON')
    c.execute('''UPDATE social_posts SET remote_post_id=NULL, remote_post_url=NULL,
                 remote_container_id=NULL, status_detail=NULL, analytics_json=NULL,
                 analytics_fetched_at=NULL, youtube_api_fetched_at=NULL, last_error=NULL
                 WHERE id=? AND owner=? AND platform='youtube' ''', (post_id, owner))
    c.execute('UPDATE social_publish_attempts SET remote_id=NULL,error=NULL WHERE owner=? AND post_id=?', (owner,post_id))
    if _table(c, 'webhook_deliveries'):
        c.execute("DELETE FROM webhook_deliveries WHERE owner=? AND event LIKE 'social.post.%' AND instr(payload, ?) > 0", (owner,post_id))
    if _table(c, 'audit_logs'):
        c.execute("DELETE FROM audit_logs WHERE actor_id=? AND resource_type='social_post' AND resource_id=? AND action LIKE 'social.%'", (owner,post_id))


def purge_connection(c, owner, connection_id):
    """Target only this YouTube grant. Keep local drafts/history but cancel writes."""
    from clipper import social
    c.execute('PRAGMA secure_delete=ON')
    row = c.execute("SELECT 1 FROM social_accounts WHERE owner=? AND id=? AND platform='youtube'", (owner,connection_id)).fetchone()
    if not row:
        return
    posts = c.execute("SELECT id FROM social_posts WHERE owner=? AND social_account_id=? AND platform='youtube'", (owner,connection_id)).fetchall()
    for post in posts:
        purge_post(c, owner,post['id'])
    # Already running requests cannot be recalled. Prevent a queued publish or
    # late retry from executing/reintroducing provider data after deletion.
    c.execute("""UPDATE social_posts SET status='cancelled', last_error='YouTube authorization was removed.',
                 next_retry_at=NULL, locked_by=NULL, locked_at=NULL, updated_at=? WHERE owner=?
                 AND social_account_id=? AND platform='youtube' AND status IN ('draft','scheduled','failed','needs_audience','publishing')""",
              (social._utc_iso(),owner,connection_id))
    if _table(c,'audit_logs'):
        c.execute("DELETE FROM audit_logs WHERE actor_id=? AND resource_type='social_account' AND resource_id=? AND action LIKE 'social.%'", (owner,connection_id))
    c.execute("DELETE FROM social_oauth_states WHERE owner=? AND platform='youtube' AND reconnect_connection_id=?",(owner,connection_id))
    c.execute("DELETE FROM social_accounts WHERE owner=? AND id=? AND platform='youtube'",(owner,connection_id))


def purge_if_same_credential(db_path, row):
    """CAS guard: a late old request must not erase a newly connected grant."""
    from clipper import social
    with closing(social.connect(db_path)) as c,c:
        c.execute('BEGIN IMMEDIATE')
        current=c.execute("SELECT * FROM social_accounts WHERE owner=? AND id=? AND platform='youtube'",(row['owner'],row['id'])).fetchone()
        if current and all(current[k] == row[k] for k in ('access_token_enc','refresh_token_enc','hub_connection_id','youtube_validated_at','updated_at')):
            purge_connection(c,row['owner'],row['id'])
            return True
    return False


def disconnect(db_path, row, http_client=None):
    """Revoke exact credential, not every record with the same channel ID.

    If the exact same token is stored under multiple records, those records
    share that grant: stop all such use. Distinct tokens are independently
    validated, not deleted by channel ID. Google may itself invalidate related
    tokens for the same Google user/project; validation catches that.
    """
    from clipper import social
    token = ''
    shared_channel = False
    now = social._utc_now()
    qid = uuid.uuid4().hex
    with closing(social.connect(db_path)) as c,c:
        c.execute('BEGIN IMMEDIATE')
        current=c.execute("SELECT * FROM social_accounts WHERE owner=? AND id=? AND platform='youtube'",(row['owner'],row['id'])).fetchone()
        if not current:
            return None
        # Re-read after lock; do not revoke a superseded credential accidentally.
        try:
            token=_credential(db_path,current)
        except social_crypto.TokenDecryptionError:
            token=''
        if token:
            c.execute('INSERT OR IGNORE INTO youtube_revoke_queue(id,token_enc,token_hash,created_at,next_attempt_at,expires_at) VALUES (?,?,?,?,?,?)',
                      (qid,social_crypto.encrypt_secret(token,db_path),_hash(token),social._utc_iso(now),social._utc_iso(now),social._utc_iso(now+REVOKE_TTL)))
            qid=c.execute('SELECT id FROM youtube_revoke_queue WHERE token_hash=?',(_hash(token),)).fetchone()['id']
            # Another CLIPPER account managing the same channel must not lose
            # its access when this user disconnects: skip the upstream revoke.
            if current['platform_account_id']:
                shared_channel = bool(c.execute(
                    "SELECT 1 FROM social_accounts WHERE platform='youtube' AND platform_account_id=? AND id<>? AND owner<>? AND (access_token_enc IS NOT NULL OR refresh_token_enc IS NOT NULL)",
                    (current['platform_account_id'],current['id'],current['owner'])).fetchone())
            # Exact shared refresh/access token under the same owner is not an
            # independent authorization; other owners' rows are never purged here.
            for other in c.execute("SELECT * FROM social_accounts WHERE platform='youtube' AND owner=? AND id<>? AND hub_connection_id IS NULL AND (refresh_token_enc IS NOT NULL OR access_token_enc IS NOT NULL)",(current['owner'],current['id'])).fetchall():
                try:
                    other_token=_credential(db_path,other)
                except social_crypto.TokenDecryptionError:
                    continue
                if other_token and hmac.compare_digest(token,other_token):
                    purge_connection(c,other['owner'],other['id'])
        purge_connection(c,current['owner'],current['id'])
    if token and shared_channel:
        with closing(social.connect(db_path)) as c,c:
            c.execute('DELETE FROM youtube_revoke_queue WHERE id=?',(qid,))
        return {'id':row['id'],'platform':'youtube','status':'disconnected','revoked_upstream':False,
                'revocation_pending':False,'note': 'Local YouTube data removed for this account. Another CLIPPER account also uses this channel, so upstream access was left unchanged; revoke it in Google security settings to withdraw it fully.'}
    revoked = attempt_revoke(db_path,qid,http_client=http_client) if token else False
    return {'id':row['id'],'platform':'youtube','status':'disconnected','revoked_upstream':revoked,
            'revocation_pending':bool(token and not revoked),'note': '' if revoked else 'Local YouTube data removed. Provider revocation will be retried if possible; you can also revoke access in Google security settings.'}


def attempt_revoke(db_path, qid, http_client=None):
    from clipper import social
    now=social._utc_now()
    with closing(social.connect(db_path)) as c,c:
        c.execute('BEGIN IMMEDIATE')
        item=c.execute('SELECT * FROM youtube_revoke_queue WHERE id=?',(qid,)).fetchone()
        if not item:
            return False
        end=social._parse_dt(item['expires_at'])
        if end is None or end <= now:
            c.execute('DELETE FROM youtube_revoke_queue WHERE id=?',(qid,))
            LOG.warning('YouTube revoke retry expired; encrypted token discarded; Google revocation not confirmed.')
            return False
        next_at=social._parse_dt(item['next_attempt_at'])
        if next_at and next_at > now:
            return False
        # Durable lease/retry time: a process crash cannot lose the request.
        c.execute('UPDATE youtube_revoke_queue SET attempts=attempts+1,next_attempt_at=? WHERE id=?',
                  (social._utc_iso(min(end,now+RETRY_INTERVAL)),qid))
    try:
        token=social_crypto.decrypt_secret(item['token_enc'],db_path)
        ok=bool(token and social_providers.revoke_token('youtube',access_token=token,http_client=http_client))
    except (httpx.HTTPError,SocialProviderError,social_crypto.TokenDecryptionError):
        ok=False
    if ok:
        with closing(social.connect(db_path)) as c,c:
            c.execute('PRAGMA secure_delete=ON')
            c.execute('DELETE FROM youtube_revoke_queue WHERE id=?',(qid,))
    return ok


def pending_token(c, token):
    return bool(token and c.execute('SELECT 1 FROM youtube_revoke_queue WHERE token_hash=?',(_hash(token),)).fetchone())


def mark_valid(c, owner, connection_id, profile, now):
    from clipper import social
    stamp=social._utc_iso(now)
    c.execute('''UPDATE social_accounts SET username=?,display_name=?,avatar_url=?,metadata_json=?,
                 youtube_validated_at=?,youtube_next_check_at=?,updated_at=? WHERE owner=? AND id=? AND platform='youtube' ''',
              (profile['username'],profile['display_name'],profile['avatar_url'],json.dumps(profile['metadata']),stamp,
               social._utc_iso(now+VALIDATION_INTERVAL),stamp,owner,connection_id))


def validate(db_path, row, *, http_client=None):
    """Refresh actual grant; confirm currently authorized channel. No scope expansion."""
    from clipper import social, social_relay
    owner, cid = row['owner'],row['id']
    now=social._utc_now()
    try:
        if row['hub_connection_id']:
            # Host alone owns OAuth. Refresh/reconcile this desktop copy using
            # the owner-scoped link; a success at the hub carries actual validation timestamp.
            social_relay.sync(db_path,owner)
            row2=social._get_connection_row(db_path,owner,cid)
            if not row2:
                return False
            if stale(row2,now):
                purge_if_same_credential(db_path,row2)
                return False
            return True
        if row['refresh_token_enc']:
            social.refresh_connection_token(db_path,owner,cid,http_client=http_client)
            row=social._get_connection_row(db_path,owner,cid)
            if not row:
                return False
        else:
            expires=social._parse_dt(row['token_expires_at'])
            if expires is None or expires <= now or not row['access_token_enc']:
                purge_if_same_credential(db_path,row)
                return False
        token=social_crypto.decrypt_secret(row['access_token_enc'],db_path) or ''
        if not token:
            purge_if_same_credential(db_path,row)
            return False
        profile=social_providers.youtube_channel_profile(token,row['platform_account_id'],http_client=http_client)
        with closing(social.connect(db_path)) as c,c:
            c.execute('BEGIN IMMEDIATE')
            current=c.execute("SELECT * FROM social_accounts WHERE owner=? AND id=? AND platform='youtube'",(owner,cid)).fetchone()
            if not current or current['access_token_enc'] != row['access_token_enc']:
                return False
            mark_valid(c,owner,cid,profile,now)
        return True
    except (SocialProviderError,httpx.HTTPError,social_crypto.TokenDecryptionError) as exc:
        # invalid_client is an operator configuration failure, not proof the
        # user revoked. Never destroy a current grant just for transient outage.
        revoked=(isinstance(exc,SocialProviderError) and exc.auth_required and exc.error_code != 'invalid_client' and not exc.transient)
        if revoked or stale(row,now):
            purge_if_same_credential(db_path,row)
        else:
            with closing(social.connect(db_path)) as c,c:
                c.execute("UPDATE social_accounts SET youtube_next_check_at=? WHERE owner=? AND id=? AND platform='youtube'",(social._utc_iso(now+RETRY_INTERVAL),owner,cid))
        return False


def expire_data(db_path, *, owner=None):
    """Hard TTL, applied on reads as well as worker, even with no network."""
    from clipper import social
    now=social._utc_iso()
    scope=' AND owner=?' if owner else ''
    args=(owner,) if owner else ()
    with closing(social.connect(db_path)) as c,c:
        c.execute('BEGIN IMMEDIATE')
        # Treat missing/invalid timestamps as stale rather than keeping forever.
        for row in c.execute("SELECT * FROM social_accounts WHERE platform='youtube'"+scope,args).fetchall():
            if stale(row,social._utc_now()):
                purge_connection(c,row['owner'],row['id'])
        for p in c.execute("SELECT id,owner,remote_post_id,remote_post_url,remote_container_id,status_detail,analytics_json,analytics_fetched_at,youtube_api_fetched_at,published_at FROM social_posts WHERE platform='youtube'"+scope,args).fetchall():
            stamp=social._parse_dt(p['youtube_api_fetched_at'] or p['published_at'])
            if any(p[k] for k in ('remote_post_id','remote_post_url','remote_container_id','status_detail')) and (stamp is None or stamp <= social._utc_now()-DATA_TTL):
                purge_post(c,p['owner'],p['id'])
            elif p['analytics_json']:
                stamp=social._parse_dt(p['analytics_fetched_at'])
                if stamp is None or stamp<=social._utc_now()-DATA_TTL:
                    c.execute("UPDATE social_posts SET analytics_json=NULL,analytics_fetched_at=NULL WHERE id=? AND owner=?",(p['id'],p['owner']))
        # Old provider error bodies (including legacy API error responses) are
        # bounded too, even if a failed post never acquired a remote video id.
        c.execute('PRAGMA secure_delete=ON')
        c.execute("UPDATE social_publish_attempts SET error=NULL WHERE error IS NOT NULL AND finished_at<=? AND EXISTS(SELECT 1 FROM social_posts p WHERE p.id=social_publish_attempts.post_id AND p.owner=social_publish_attempts.owner AND p.platform='youtube')" + (" AND owner=?" if owner else ''),(social._utc_iso(social._utc_now()-DATA_TTL),*args))
        c.execute("UPDATE social_posts SET last_error=NULL WHERE platform='youtube' AND last_error IS NOT NULL AND updated_at<=?"+scope,(social._utc_iso(social._utc_now()-DATA_TTL),*args))
        expired=c.execute('DELETE FROM youtube_revoke_queue WHERE expires_at<=?',(now,)).rowcount
        if expired:
            LOG.warning('Expired %s pending YouTube revocation token(s); Google revocation not confirmed.',expired)


def sweep(db_path, *, http_client=None, limit=4):
    """Validate at least daily while online; bounded work, retries on outage."""
    from clipper import social
    now=social._utc_now()
    with closing(social.connect(db_path)) as c:
        # Validate before the hard TTL purge, so still-valid old connections can
        # refresh by the official API. Limit network calls; remaining rows are
        # checked on later sweeps. Worker runs once every minute.
        rows=c.execute("SELECT * FROM social_accounts WHERE platform='youtube' AND (youtube_next_check_at IS NULL OR youtube_next_check_at<=?) ORDER BY COALESCE(youtube_next_check_at,connected_at) LIMIT ?",(social._utc_iso(now),limit)).fetchall()
        queue_ids=[r['id'] for r in c.execute('SELECT id FROM youtube_revoke_queue WHERE next_attempt_at<=? ORDER BY next_attempt_at LIMIT ?', (social._utc_iso(now),limit)).fetchall()]
    for qid in queue_ids:
        attempt_revoke(db_path,qid,http_client=http_client)
    for row in rows:
        validate(db_path,row,http_client=http_client)
    expire_data(db_path)
