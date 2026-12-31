"""Plan entitlements, feature gating, and auth brute-force rate limiting."""
from __future__ import annotations

import os
import threading
import time
from collections import deque
from typing import Any

from fastapi import HTTPException

from clipper import accounts, watermark

PLAN_ORDER = ('free', 'starter', 'pro', 'business')

STARTER_FEATURES = frozenset({
    'brand_kit',
    'enhance_speech',
    'thumbnails',
    'broll',
    'publishing',
})

PRO_FEATURES = STARTER_FEATURES | frozenset({
    'ai_producer',
    'catalog_search',
    'dubbing',
    'export_xml',
    'batch_zip',
    'gallery_publish',
    'api_keys',
})

BUSINESS_FEATURES = PRO_FEATURES | frozenset({
    'teams',
})

PLAN_ENTITLEMENTS: dict[str, dict[str, Any]] = {
    'free': {
        'minutes': 120,
        'allowance_period': 'day',
        'max_resolution': '720p',
        'watermark_free': False,
        'max_team_seats': 1,
        'api_rate_limit': 0,
        'features': frozenset(),
    },
    'starter': {
        'minutes': 150,
        'max_resolution': '1080p',
        'watermark_free': True,
        'max_team_seats': 1,
        'api_rate_limit': 0,
        'features': STARTER_FEATURES,
    },
    'pro': {
        'minutes': 500,
        'max_resolution': '4k',
        'watermark_free': True,
        'max_team_seats': 1,
        'api_rate_limit': 60,
        'features': PRO_FEATURES,
    },
    'business': {
        'minutes': 1500,
        'max_resolution': '4k',
        'watermark_free': True,
        'max_team_seats': 10,
        'api_rate_limit': 300,
        'features': BUSINESS_FEATURES,
    },
}

RESOLUTION_ORDER = {'720p': 1, '1080p': 2, '1440p': 3, '4k': 4}


def is_admin(account: dict[str, Any] | None) -> bool:
    """Administrator-level access: stored role admin or platform owner."""
    return accounts.is_admin_account(account)


def entitlements_for_plan(plan: str | None, *, is_admin: bool = False) -> dict[str, Any]:
    canonical = accounts.normalize_plan(plan)
    spec = PLAN_ENTITLEMENTS[accounts.entitlement_plan(plan)]
    if is_admin:
        biz = PLAN_ENTITLEMENTS['business']
        return {
            'plan': canonical,
            'minutes': spec['minutes'],
            'allowance_period': spec.get('allowance_period', 'month'),
            'unlimited': True,
            'max_resolution': '4k',
            'watermark_free': not watermark.enabled(),
            'max_team_seats': max(spec['max_team_seats'], biz['max_team_seats']),
            'api_rate_limit': max(spec['api_rate_limit'], biz['api_rate_limit']),
            'features': sorted(BUSINESS_FEATURES),
            'enforced': entitlements_enforced(),
            'free_mode': accounts.free_mode(),
        }
    return {
        'plan': canonical,
        'minutes': spec['minutes'],
        'allowance_period': spec.get('allowance_period', 'month'),
        'unlimited': False,
        'max_resolution': spec['max_resolution'],
        'watermark_free': spec['watermark_free'] and not watermark.enabled(),
        'max_team_seats': spec['max_team_seats'],
        'api_rate_limit': spec['api_rate_limit'],
        'features': sorted(spec['features']),
        'enforced': entitlements_enforced(),
        'free_mode': accounts.free_mode(),
    }


def has_feature(account: dict[str, Any], feature: str) -> bool:
    if is_admin(account):
        return True
    return feature in PLAN_ENTITLEMENTS[accounts.entitlement_plan(account.get('plan'))]['features']


def required_plan_for_feature(feature: str) -> str:
    for plan in PLAN_ORDER:
        if feature in PLAN_ENTITLEMENTS[plan]['features']:
            return plan
    return 'business'


def entitlements_enforced() -> bool:
    return os.environ.get('CLIPPER_ENFORCE_ENTITLEMENTS', '1').strip().lower() not in ('0', 'false', 'no', 'off')


def enforce_feature(account: dict[str, Any], feature: str) -> None:
    if not entitlements_enforced():
        return
    if has_feature(account, feature):
        return
    current = accounts.normalize_plan(account.get('plan'))
    required = required_plan_for_feature(feature)
    raise HTTPException(
        status_code=403,
        detail={
            'code': 'upgrade_required',
            'message': f"Feature '{feature}' requires the {required.title()} plan or higher.",
            'feature': feature,
            'current_plan': current,
            'required_plan': required,
            'upgrade_url': '/pricing',
        },
    )


def enforce_resolution(account: dict[str, Any], resolution: str | None) -> None:
    if not entitlements_enforced() or not resolution or is_admin(account):
        return
    current = accounts.normalize_plan(account.get('plan'))
    max_res = PLAN_ENTITLEMENTS[accounts.entitlement_plan(current)]['max_resolution']
    if RESOLUTION_ORDER.get(resolution, 1) > RESOLUTION_ORDER.get(max_res, 1):
        required = 'starter' if resolution == '1080p' else 'pro'
        raise HTTPException(
            status_code=403,
            detail={
                'code': 'upgrade_required',
                'message': f'Export resolution {resolution} requires the {required.title()} plan or higher.',
                'feature': f'resolution_{resolution}',
                'current_plan': current,
                'required_plan': required,
                'upgrade_url': '/pricing',
            },
        )


def api_rate_limit_for_plan(plan: str | None) -> int | None:
    """Return plan-specific Bearer API rate limit if no explicit CLIPPER_RATE_LIMIT env override is set."""
    if os.environ.get('CLIPPER_RATE_LIMIT'):
        return None
    limit = PLAN_ENTITLEMENTS[accounts.entitlement_plan(plan)]['api_rate_limit']
    return limit if limit > 0 else 60


class AuthRateLimiter:
    """Thread-safe sliding-window rate limiter for /auth/login and /auth/register."""

    MAX_KEYS = 10_000  # tidy up beyond this many callers
    MAX_AGE = 3600.0  # longer than every window in use

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._hits: dict[str, deque[float]] = {}
        self._tidied = float('-inf')

    def _tidy(self, now: float) -> None:
        """Forget idle callers, so made-up emails or addresses cannot fill the memory."""
        if len(self._hits) <= self.MAX_KEYS or now - self._tidied < 60:
            return
        self._tidied = now
        self._hits = {k: q for k, q in self._hits.items() if q and q[-1] > now - self.MAX_AGE}

    def check(self, key: str, *, limit: int = 10, window: float = 900.0) -> tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - window
        with self._lock:
            self._tidy(now)
            q = self._hits.setdefault(key, deque())
            while q and q[0] <= cutoff:
                q.popleft()
            if len(q) >= limit:
                retry_after = max(1, int(window - (now - q[0])))
                return False, retry_after
            q.append(now)
            return True, 0

    def retry_after(self, key: str, *, limit: int = 10, window: float = 900.0) -> int:
        """Seconds until `key` may try again (0 = allowed). Records nothing."""
        now = time.monotonic()
        cutoff = now - window
        with self._lock:
            q = self._hits.get(key)
            if not q:
                return 0
            while q and q[0] <= cutoff:
                q.popleft()
            if not q:
                self._hits.pop(key, None)
                return 0
            if len(q) >= limit:
                return max(1, int(window - (now - q[0])))
            return 0

    def record(self, key: str) -> None:
        """Count one attempt against `key` (e.g. a failed login)."""
        now = time.monotonic()
        with self._lock:
            self._tidy(now)
            self._hits.setdefault(key, deque()).append(now)

    def clear_key(self, key: str) -> None:
        with self._lock:
            self._hits.pop(key, None)

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


auth_rate_limiter = AuthRateLimiter()
