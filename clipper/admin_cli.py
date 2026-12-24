"""CLI helper to grant or remove CLIPEX administrator and platform-owner roles.

This is the only way to make an account admin or owner: an email address alone never
grants it, since addresses are not verified. Register the account in CLIPEX first, then
run on the machine that runs the engine:

    clipper-admin owner you@example.com     # platform owner: every premium feature, no subscription needed
    clipper-admin promote staff@example.com # administrator
    clipper-admin demote you@example.com    # back to a normal customer account
    clipper-admin list

(`python -m clipper.admin_cli ...` works too; `grant`/`revoke` are accepted as aliases.)
Owner and admin rights are stored server-side in the accounts table and are never accepted
from registration, profile updates, the HTTP admin API, or environment email lists.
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
    parser = argparse.ArgumentParser(prog='clipper-admin', description='Manage CLIPEX admin and owner roles.')
    parser.add_argument('action', choices=['promote', 'demote', 'owner', 'list', 'grant', 'revoke'])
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
            parser.error('Email is required for promote/owner/demote')
        email = args.email.strip().lower()
        target_role = {'promote': 'admin', 'owner': 'owner'}.get(action, 'user')
        updated = accounts.set_role_by_email(db, email, target_role)
        if updated is None:
            print(f'No account found for {email}. Register it in CLIPEX first.', file=sys.stderr)
            return 1
        admin.log_admin_action(db, None, f'cli.role.{target_role}', target_user_id=updated['id'], metadata={'email': email})
        print(f"{updated['email']} -> role={updated['role']}")

    owners = accounts.list_owner_emails(db)
    print(f'Owner accounts: {len(owners)}')
    for email in owners:
        print(email)
    admins = accounts.list_admin_emails(db)
    print(f'Admin accounts: {len(admins)}')
    for email in admins:
        print(email)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
