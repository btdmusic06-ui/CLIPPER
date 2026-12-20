'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  fetchBillingStatus,
  fetchSession,
  logout as apiLogout,
  OFFLINE_BILLING_STATUS,
  QuotaExceededError,
  UpgradeRequiredError,
  type Account,
  type BillingStatus,
} from '../lib/authClient';
import { UpgradeModal } from './UpgradeGate';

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
  const [authenticated, setAuthenticated] = useState(false);
  const [account, setAccount] = useState<Account | null>(null);
  const [billingStatus, setBillingStatus] = useState<BillingStatus>(OFFLINE_BILLING_STATUS);
  const [backendOffline, setBackendOffline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [upgradePrompt, setUpgradePrompt] = useState<UpgradePrompt | null>(null);

  const refresh = useCallback(async () => {
    const [session, billing] = await Promise.all([fetchSession(), fetchBillingStatus()]);
    setAuthenticated(Boolean(session.authenticated && session.account));
    setAccount(session.authenticated ? session.account : null);
    setBillingStatus(billing);
    setBackendOffline(Boolean(session.offline && billing.offline));
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const logout = useCallback(async () => {
    await apiLogout();
    setAuthenticated(false);
    setAccount(null);
  }, []);

  const openUpgradePrompt = useCallback(
    (input: UpgradePrompt | UpgradeRequiredError | QuotaExceededError) => {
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
    []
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
      {upgradePrompt ? <UpgradeModal prompt={upgradePrompt} onClose={closeUpgradePrompt} /> : null}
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
