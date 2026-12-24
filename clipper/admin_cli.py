"""CLI helper to promote, demote, or list CLIPPER administrator accounts.

This is the only way to make an account admin: an email address alone never grants it,
since addresses are not verified. Register the account in CLIPEX first, then run on the
machine that runs the engine:

    clipper-admin promote you@example.com
    clipper-admin demote you@example.com
    clipper-admin list

(`python -m clipper.admin_cli ...` works too; `grant`/`revoke` are accepted as aliases.)
It uses the same data folder as the engine: CLIPPER_DATA when set, otherwise the default,
or --data to name one. Every change is written to the admin audit log.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from clipper import accounts, admin, media_env

_ALIASES = {'grant': 'promote', 'revoke': 'demote'}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog='clipper-admin', description='Manage CLIPPER admin roles.')
    parser.add_argument('action', choices=['promote', 'demote', 'list', 'grant', 'revoke'])
    parser.add_argument('email', nargs='?', default='')
    parser.add_argument('--data', help='CLIPEX data folder (default: CLIPPER_DATA or the standard folder)')
    args = parser.parse_args(argv)
    action = _ALIASES.get(args.action, args.action)

    root = Path(args.data).resolve() if args.data else media_env.default_data_dir()
    db = root / 'jobs.db'
    if not db.is_file():
        print(f'No CLIPEX database at {db}. Start CLIPEX once and register the account first.', file=sys.stderr)
        return 1

    if action != 'list':
        if not args.email.strip():
            parser.error('Email is required for promote/demote')
        email = args.email.strip().lower()
        target_role = 'admin' if action == 'promote' else 'user'
        updated = accounts.set_role_by_email(db, email, target_role)
        if updated is None:
            print(f'No account found for {email}. Register it in CLIPEX first.', file=sys.stderr)
            return 1
        admin.log_admin_action(db, None, f'cli.role.{target_role}', target_user_id=updated['id'], metadata={'email': email})
        print(f"{updated['email']} -> role={updated['role']}")

    admins = accounts.list_admin_emails(db)
    print(f'Admin accounts: {len(admins)}')
    for email in admins:
        print(email)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
