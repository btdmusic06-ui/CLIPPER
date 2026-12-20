"""CLI helper to promote, demote, or list CLIPPER administrator accounts."""
from __future__ import annotations

import argparse
from contextlib import closing

from clipper import accounts, admin, media_env


def main() -> None:
    parser = argparse.ArgumentParser(description='Manage CLIPPER admin roles.')
    parser.add_argument('action', choices=['promote', 'demote', 'list'])
    parser.add_argument('email', nargs='?', default='')
    args = parser.parse_args()

    db = media_env.default_data_dir() / 'jobs.db'
    accounts.connect(db).close()

    if args.action == 'list':
        users = [u for u in accounts.overview(db) if u.get('role') == 'admin']
        print(f'Admin accounts: {len(users)}')
        for u in users:
            print(u['email'])
        return

    if not args.email:
        parser.error('Email is required for promote/demote')
    email = args.email.strip().lower()
    with closing(accounts.connect(db)) as c:
        row = c.execute('SELECT id FROM accounts WHERE email=?', (email,)).fetchone()
    if not row:
        parser.error(f'No account found for {email}')
    target_role = 'admin' if args.action == 'promote' else 'user'
    updated = accounts.set_role(db, row['id'], target_role)
    admin.log_admin_action(db, None, f'cli.role.{target_role}', target_user_id=row['id'], metadata={'email': email})
    print(f"{updated['email']} -> role={updated['role']}")


if __name__ == '__main__':
    main()
