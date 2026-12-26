'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import {
  fetchBillingStatus,
  fetchSession,
  logout as apiLogout,
  OFFLINE_BILLING_STATUS,
  QuotaExceededError,
  UpgradeRequiredError,
  type Account,
  type BillingStatus,
  type SessionResponse,
} from '../lib/authClient';
import { UpgradeModal } from './UpgradeGate';
import { CLIPEX_FREE } from '../lib/freeMode';

const SESSION_CACHE_KEY = 'clipper_session_cache_v1';
const SESSION_CACHE_TTL_MS = 30_000;

function needsBillingStatus(pathname: string | null): boolean {
  if (!pathname) return false;
  return (
    pathname === '/pricing' ||
    pathname === '/signup' ||
    pathname.startsWith('/account') ||
    pathname.startsWith('/admin')
  );
}

function readCachedSession(): SessionResponse | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { ts: number; data: SessionResponse };
    if (Date.now() - parsed.ts > SESSION_CACHE_TTL_MS) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

function writeCachedSession(data: SessionResponse | null): void {
  try {
    if (!data) {
      window.sessionStorage.removeItem(SESSION_CACHE_KEY);
      return;
    }
    window.sessionStorage.setItem(SESSION_CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
  } catch {
    // ignore storage errors
  }
}

export type UpgradePrompt = {
  kind: 'feature' | 'quota';
  message: string;
  feature?: string;
  currentPlan?: string;
  requiredPlan?: string;
  remaining?: number;
  requiredMinutes?: number;
  upgradeUrl?: string;
};

type AuthContextValue = {
  authenticated: boolean;
  account: Account | null;
  billingStatus: BillingStatus;
  backendOffline: boolean;
  loading: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
  upgradePrompt: UpgradePrompt | null;
  openUpgradePrompt: (prompt: UpgradePrompt | UpgradeRequiredError | QuotaExceededError) => void;
  closeUpgradePrompt: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isStudio = pathname === '/studio' || pathname?.startsWith('/studio/');
  const shouldFetchBilling = needsBillingStatus(pathname);

  const [authenticated, setAuthenticated] = useState(false);
  const [account, setAccount] = useState<Account | null>(null);
  const [billingStatus, setBillingStatus] = useState<BillingStatus>(OFFLINE_BILLING_STATUS);
  const [backendOffline, setBackendOffline] = useState(false);
  const [loading, setLoading] = useState(!isStudio);
  const [upgradePrompt, setUpgradePrompt] = useState<UpgradePrompt | null>(null);

  const refresh = useCallback(async () => {
    const [session, billing] = await Promise.all([
      fetchSession(),
      shouldFetchBilling ? fetchBillingStatus() : Promise.resolve(OFFLINE_BILLING_STATUS),
    ]);
    writeCachedSession(session);
    setAuthenticated(Boolean(session.authenticated && session.account));
    setAccount(session.authenticated ? session.account : null);
    if (shouldFetchBilling) {
      setBillingStatus(billing);
    }
    setBackendOffline(Boolean(session.offline && (!shouldFetchBilling || billing.offline)));
    setLoading(false);
  }, [shouldFetchBilling]);

  useEffect(() => {
    // Studio owns its own session and workspace loading to prevent duplicate startup requests.
    if (isStudio) {
      setLoading(false);
      return;
    }
    const cached = readCachedSession();
    if (cached) {
      setAuthenticated(Boolean(cached.authenticated && cached.account));
      setAccount(cached.authenticated ? cached.account : null);
      setBackendOffline(Boolean(cached.offline));
      setLoading(false);
    }
    void refresh();
  }, [isStudio, refresh]);

  const logout = useCallback(async () => {
    await apiLogout();
    writeCachedSession(null);
    setAuthenticated(false);
    setAccount(null);
  }, []);

  const openUpgradePrompt = useCallback(
    (input: UpgradePrompt | UpgradeRequiredError | QuotaExceededError) => {
      if (CLIPEX_FREE || account?.free_mode) return;
      if (input instanceof UpgradeRequiredError) {
        setUpgradePrompt({
          kind: 'feature',
          message: input.message,
          feature: input.feature,
          currentPlan: input.currentPlan,
          requiredPlan: input.requiredPlan,
          upgradeUrl: input.upgradeUrl,
        });
        return;
      }
      if (input instanceof QuotaExceededError) {
        setUpgradePrompt({
          kind: 'quota',
          message: input.message,
          currentPlan: input.currentPlan,
          remaining: input.remaining,
          requiredMinutes: input.requiredMinutes,
          upgradeUrl: input.upgradeUrl,
        });
        return;
      }
      setUpgradePrompt(input);
    },
    [account?.free_mode],
  );

  const closeUpgradePrompt = useCallback(() => {
    setUpgradePrompt(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        authenticated,
        account,
        billingStatus,
        backendOffline,
        loading,
        refresh,
        logout,
        upgradePrompt,
        openUpgradePrompt,
        closeUpgradePrompt,
      }}
    >
      {children}
      {!CLIPEX_FREE && !account?.free_mode && upgradePrompt ? <UpgradeModal prompt={upgradePrompt} onClose={closeUpgradePrompt} /> : null}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
