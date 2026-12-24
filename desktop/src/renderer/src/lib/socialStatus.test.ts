import { describe, expect, it } from 'vitest';
import { needsReconnect, socialStatusLabel } from './socialStatus';

describe('social account status', () => {
  it('treats access that renews itself as connected', () => {
    const account = { status: 'token_expiring', has_refresh_token: true } as const;
    expect(socialStatusLabel(account)).toBe('Connected');
    expect(needsReconnect(account)).toBe(false);
  });

  it('asks to reconnect when access is ending for good', () => {
    expect(needsReconnect({ status: 'token_expiring', has_refresh_token: false })).toBe(true);
    expect(needsReconnect({ status: 'reauth_required', has_refresh_token: true })).toBe(true);
    expect(socialStatusLabel({ status: 'reauth_required', has_refresh_token: true })).toBe('Reconnect needed');
  });

  it('offers no reconnect on a healthy account', () => {
    expect(needsReconnect({ status: 'connected', has_refresh_token: true })).toBe(false);
  });
});
