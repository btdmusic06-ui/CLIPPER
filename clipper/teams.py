"""Team workspaces, role-based access control (RBAC), invites, and audit logs."""
from __future__ import annotations

import json
import sqlite3
import uuid
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

VALID_ROLES = ('owner', 'admin', 'editor', 'viewer')
WRITE_ROLES = frozenset({'owner', 'admin', 'editor'})
ADMIN_ROLES = frozenset({'owner', 'admin'})


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def connect(path: Path | str) -> sqlite3.Connection:
    c = sqlite3.connect(path)
    c.row_factory = sqlite3.Row
    c.execute(
        '''CREATE TABLE IF NOT EXISTS teams (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            owner_id TEXT NOT NULL,
            created_at TEXT NOT NULL
        )'''
    )
    c.execute(
        '''CREATE TABLE IF NOT EXISTS team_members (
            id TEXT PRIMARY KEY,
            team_id TEXT NOT NULL,
            account_id TEXT NOT NULL,
            role TEXT NOT NULL,
            created_at TEXT NOT NULL,
            UNIQUE(team_id, account_id)
        )'''
    )
    c.execute(
        '''CREATE TABLE IF NOT EXISTS team_invites (
            id TEXT PRIMARY KEY,
            team_id TEXT NOT NULL,
            email TEXT NOT NULL,
            role TEXT NOT NULL,
            invited_by TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending',
            created_at TEXT NOT NULL
        )'''
    )
    c.execute(
        '''CREATE TABLE IF NOT EXISTS audit_logs (
            id TEXT PRIMARY KEY,
            team_id TEXT,
            actor_id TEXT NOT NULL,
            action TEXT NOT NULL,
            resource_type TEXT NOT NULL,
            resource_id TEXT,
            details TEXT NOT NULL,
            created_at TEXT NOT NULL
        )'''
    )
    return c


def log_audit(
    path: Path | str,
    actor_id: str,
    action: str,
    resource_type: str,
    resource_id: str | None = None,
    details: dict[str, Any] | None = None,
    team_id: str | None = None,
) -> dict[str, Any]:
    lid = uuid.uuid4().hex
    now = _utc_now()
    det_json = json.dumps(details or {})
    with closing(connect(path)) as c, c:
        c.execute(
            '''INSERT INTO audit_logs (id, team_id, actor_id, action, resource_type, resource_id, details, created_at)
               VALUES (?,?,?,?,?,?,?,?)''',
            (lid, team_id, actor_id, action, resource_type, resource_id, det_json, now),
        )
    return {
        'id': lid,
        'team_id': team_id,
        'actor_id': actor_id,
        'action': action,
        'resource_type': resource_type,
        'resource_id': resource_id,
        'details': details or {},
        'created_at': now,
    }


def create_team(path: Path | str, owner_id: str, name: str) -> dict[str, Any]:
    clean_name = (name or '').strip()
    if not clean_name or len(clean_name) > 80:
        raise ValueError('Team name must be 1-80 characters')
    tid = uuid.uuid4().hex
    mid = uuid.uuid4().hex
    now = _utc_now()
    with closing(connect(path)) as c, c:
        c.execute('INSERT INTO teams (id, name, owner_id, created_at) VALUES (?,?,?,?)', (tid, clean_name, owner_id, now))
        c.execute(
            'INSERT INTO team_members (id, team_id, account_id, role, created_at) VALUES (?,?,?,?,?)',
            (mid, tid, owner_id, 'owner', now),
        )
    log_audit(path, owner_id, 'team.created', 'team', tid, {'name': clean_name}, team_id=tid)
    return {'id': tid, 'name': clean_name, 'owner_id': owner_id, 'role': 'owner', 'created_at': now}


def list_teams(path: Path | str, account_id: str) -> list[dict[str, Any]]:
    with closing(connect(path)) as c:
        rows = c.execute(
            '''SELECT t.id, t.name, t.owner_id, t.created_at, m.role
               FROM teams t
               JOIN team_members m ON m.team_id = t.id
               WHERE m.account_id = ?
               ORDER BY t.created_at DESC''',
            (account_id,),
        ).fetchall()
    return [dict(r) for r in rows]


def team_exists(path: Path | str, team_id: str) -> bool:
    with closing(connect(path)) as c:
        return c.execute('SELECT 1 FROM teams WHERE id=?', (team_id,)).fetchone() is not None


def get_member_role(path: Path | str, team_id: str, account_id: str) -> str | None:
    with closing(connect(path)) as c:
        r = c.execute(
            'SELECT role FROM team_members WHERE team_id=? AND account_id=?',
            (team_id, account_id),
        ).fetchone()
    return str(r['role']) if r else None


def list_members(path: Path | str, team_id: str) -> dict[str, Any]:
    with closing(connect(path)) as c:
        m_rows = c.execute(
            '''SELECT m.id, m.team_id, m.account_id, m.role, m.created_at, a.email
               FROM team_members m
               LEFT JOIN accounts a ON a.id = m.account_id
               WHERE m.team_id = ?
               ORDER BY m.created_at ASC''',
            (team_id,),
        ).fetchall()
        i_rows = c.execute(
            "SELECT id, team_id, email, role, invited_by, status, created_at FROM team_invites WHERE team_id=? AND status='pending' ORDER BY created_at DESC",
            (team_id,),
        ).fetchall()
    return {
        'members': [dict(r) for r in m_rows],
        'invites': [dict(r) for r in i_rows],
    }


def add_or_invite_member(
    path: Path | str,
    team_id: str,
    actor_id: str,
    email: str,
    role: str = 'editor',
) -> dict[str, Any]:
    clean_email = (email or '').strip().lower()
    if '@' not in clean_email or len(clean_email) > 254:
        raise ValueError('Valid email required')
    if role not in VALID_ROLES or role == 'owner':
        raise ValueError('Role must be admin, editor, or viewer')
    now = _utc_now()
    with closing(connect(path)) as c, c:
        acct = c.execute('SELECT id, email FROM accounts WHERE email=?', (clean_email,)).fetchone()
        if acct:
            existing = c.execute(
                'SELECT id, role FROM team_members WHERE team_id=? AND account_id=?',
                (team_id, acct['id']),
            ).fetchone()
            if existing:
                if existing['role'] == 'owner':
                    raise ValueError('The team owner role cannot be changed')
                c.execute('UPDATE team_members SET role=? WHERE id=?', (role, existing['id']))
                mid = existing['id']
            else:
                mid = uuid.uuid4().hex
                c.execute(
                    'INSERT INTO team_members (id, team_id, account_id, role, created_at) VALUES (?,?,?,?,?)',
                    (mid, team_id, acct['id'], role, now),
                )
                # Adding directly fulfils any pending invite for this email.
                c.execute(
                    "UPDATE team_invites SET status='accepted' WHERE team_id=? AND email=? AND status='pending'",
                    (team_id, acct['email'].strip().lower()),
                )
            res = {
                'id': mid,
                'team_id': team_id,
                'account_id': acct['id'],
                'email': acct['email'],
                'role': role,
                'status': 'active',
                'created_at': now,
            }
            action = 'team.member_added'
        else:
            pending_invite = c.execute(
                "SELECT id FROM team_invites WHERE team_id=? AND email=? AND status='pending'",
                (team_id, clean_email),
            ).fetchone()
            if pending_invite:
                # Re-inviting someone already invited just updates their role.
                c.execute('UPDATE team_invites SET role=? WHERE id=?', (role, pending_invite['id']))
                iid = pending_invite['id']
            else:
                iid = uuid.uuid4().hex
                c.execute(
                    'INSERT INTO team_invites (id, team_id, email, role, invited_by, status, created_at) VALUES (?,?,?,?,?,?,?)',
                    (iid, team_id, clean_email, role, actor_id, 'pending', now),
                )
            res = {
                'id': iid,
                'team_id': team_id,
                'email': clean_email,
                'role': role,
                'status': 'invited',
                'created_at': now,
            }
            action = 'team.member_invited'
    log_audit(path, actor_id, action, 'team_member', res['id'], {'email': clean_email, 'role': role}, team_id=team_id)
    return res


def remove_member(path: Path | str, team_id: str, actor_id: str, member_id: str) -> bool:
    audit_event: tuple[str, str, dict[str, Any]] | None = None
    with closing(connect(path)) as c, c:
        m = c.execute(
            'SELECT id, account_id, role FROM team_members WHERE id=? AND team_id=?',
            (member_id, team_id),
        ).fetchone()
        if m:
            if m['role'] == 'owner':
                actor = c.execute(
                    'SELECT role FROM team_members WHERE team_id=? AND account_id=?',
                    (team_id, actor_id),
                ).fetchone()
                if not actor or actor['role'] != 'owner':
                    raise ValueError('Only the team owner can remove an owner')
                owners = c.execute("SELECT COUNT(*) FROM team_members WHERE team_id=? AND role='owner'", (team_id,)).fetchone()[0]
                if owners <= 1:
                    raise ValueError('Cannot remove the sole team owner')
            c.execute('DELETE FROM team_members WHERE id=?', (member_id,))
            audit_event = ('team.member_removed', 'team_member', {'account_id': m['account_id']})
        else:
            inv = c.execute('SELECT id, email FROM team_invites WHERE id=? AND team_id=?', (member_id, team_id)).fetchone()
            if inv:
                c.execute("UPDATE team_invites SET status='revoked' WHERE id=?", (member_id,))
                audit_event = ('team.invite_revoked', 'team_invite', {'email': inv['email']})
    if audit_event is not None:
        log_audit(path, actor_id, audit_event[0], audit_event[1], member_id, audit_event[2], team_id=team_id)
        return True
    return False


def accept_pending_invites(path: Path | str, account_id: str, email: str) -> list[str]:
    """Turn every pending invite for ``email`` into a membership for ``account_id``.

    Called on sign-in/registration (and via POST /api/teams/invites/accept) so
    invites actually join the team instead of sitting pending forever.
    """
    clean_email = (email or '').strip().lower()
    if not clean_email or '@' not in clean_email:
        raise ValueError('Valid email required')
    accepted: list[str] = []
    audit: list[tuple[str, str]] = []
    now = _utc_now()
    with closing(connect(path)) as c, c:
        rows = c.execute(
            "SELECT id, team_id, role FROM team_invites WHERE email=? AND status='pending'",
            (clean_email,),
        ).fetchall()
        for inv in rows:
            existing = c.execute(
                'SELECT id FROM team_members WHERE team_id=? AND account_id=?',
                (inv['team_id'], account_id),
            ).fetchone()
            if not existing:
                mid = uuid.uuid4().hex
                c.execute(
                    'INSERT INTO team_members (id, team_id, account_id, role, created_at) VALUES (?,?,?,?,?)',
                    (mid, inv['team_id'], account_id, inv['role'], now),
                )
                audit.append((inv['team_id'], mid))
            c.execute("UPDATE team_invites SET status='accepted' WHERE id=?", (inv['id'],))
            accepted.append(inv['team_id'])
    for team_id, mid in audit:
        log_audit(path, account_id, 'team.member_accepted', 'team_member', mid,
                  {'email': clean_email}, team_id=team_id)
    return accepted


def list_audit_logs(path: Path | str, team_id: str, limit: int = 100) -> list[dict[str, Any]]:
    limit = max(1, min(500, int(limit)))
    with closing(connect(path)) as c:
        rows = c.execute(
            'SELECT * FROM audit_logs WHERE team_id=? ORDER BY created_at DESC LIMIT ?',
            (team_id, limit),
        ).fetchall()
    out = []
    for r in rows:
        item = dict(r)
        try:
            item['details'] = json.loads(item['details'])
        except Exception:
            pass
        out.append(item)
    return out
