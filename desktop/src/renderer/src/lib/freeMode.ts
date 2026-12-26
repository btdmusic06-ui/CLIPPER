/** Hide commercial UI unless the server explicitly reports paid mode. */
export function isFreeMode(account?: { free_mode?: boolean; entitlements?: { free_mode?: boolean } } | null): boolean {
  if (account?.free_mode === true || account?.entitlements?.free_mode === true) return true;
  return account?.free_mode !== false && account?.entitlements?.free_mode !== false;
}
