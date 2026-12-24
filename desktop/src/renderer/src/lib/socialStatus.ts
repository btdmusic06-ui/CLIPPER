import type { SocialAccount } from './types';

type AccountState = Pick<SocialAccount, 'status' | 'has_refresh_token'>;

const LABELS: Record<SocialAccount['status'], string> = {
  connected: 'Connected',
  token_expiring: 'Expiring soon',
  reauth_required: 'Reconnect needed',
  error: 'Reconnect needed',
  disconnected: 'Disconnected',
};

/** Lapsed access that renews itself is not something the customer has to act on. */
function renewsItself(account: AccountState): boolean {
  return account.status === 'token_expiring' && account.has_refresh_token;
}

export function socialStatusLabel(account: AccountState): string {
  return renewsItself(account) ? LABELS.connected : LABELS[account.status] || LABELS.error;
}

export function needsReconnect(account: AccountState): boolean {
  return account.status !== 'connected' && !renewsItself(account);
}
