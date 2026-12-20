'use client';

import { Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  CreditCard,
  KeyRound,
  Loader2,
  LogOut,
  RefreshCw,
  Shield,
  WifiOff,
} from 'lucide-react';
import { Kicker, PageShell } from '../../components/PageShell';
import { useAuth } from '../../components/AuthProvider';
import {
  ApiError,
  changePassword,
  createPortal,
  fetchBillingMe,
  logoutAll,
  normalizePlan,
  planLabel,
  type BillingMe,
} from '../../lib/authClient';

const FEATURE_LABELS: Record<string, string> = {
  brand_kit: 'Full Brand Kit & custom assets',
  enhance_speech: 'AI Speech Enhancement',
  thumbnails: 'AI Thumbnail Generator',
  broll: 'B-Roll Library & suggestions',
  publishing: 'Social Copy & Publishing Scheduler',
  ai_producer: 'AI Producer & Reference Style',
  catalog_search: 'ClipAnything & FTS5 Catalog Search',
  dubbing: 'AI Video Dubbing',
  export_xml: 'FCPXML 1.9 Export',
  batch_zip: 'Batch ZIP Export',
  gallery_publish: 'Inspiration Gallery publish & apply',
  api_keys: 'REST API Keys, Webhooks & MCP',
  teams: 'Team Workspaces, RBAC & Audit Logs',
};

function formatEpoch(sec?: number | null): string | null {
  if (!sec || !Number.isFinite(sec)) return null;
  try {
    return new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(sec * 1000));
  } catch {
    return null;
  }
}

function formatIso(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function statusBadgeStyle(status: string): string {
  if (status === 'active' || status === 'trialing') {
    return 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300';
  }
  if (status === 'past_due' || status === 'unpaid' || status === 'incomplete') {
    return 'border-amber-400/35 bg-amber-400/15 text-amber-200';
  }
  if (status === 'canceled') {
    return 'border-rose-400/30 bg-rose-400/10 text-rose-300';
  }
  return 'border-white/15 bg-white/[0.06] text-zinc-300';
}

function BillingDashboard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { authenticated, loading: authLoading, backendOffline, refresh } = useAuth();

  const checkoutResult = searchParams.get('checkout');

  const [data, setData] = useState<BillingMe | null>(null);
  const [fetching, setFetching] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [polling, setPolling] = useState(false);

  const [portalLoading, setPortalLoading] = useState(false);
  const [portalError, setPortalError] = useState<string | null>(null);

  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMessage, setPwMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [logoutAllLoading, setLogoutAllLoading] = useState(false);
  const pollStarted = useRef(false);

  const loadBilling = useCallback(async () => {
    setFetchError(null);
    try {
      const res = await fetchBillingMe();
      setData(res);
      return res;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace('/login?next=/account/billing');
        return null;
      }
      setFetchError(
        err instanceof ApiError
          ? err.message
          : 'Could not load billing details. Check that the CLIPPER backend is running.'
      );
      return null;
    } finally {
      setFetching(false);
    }
  }, [router]);

  useEffect(() => {
    if (authLoading) return;
    if (backendOffline) {
      setFetching(false);
      return;
    }
    if (!authenticated) {
      router.replace('/login?next=/account/billing');
      return;
    }
    void loadBilling();
  }, [authLoading, authenticated, backendOffline, loadBilling, router]);

  useEffect(() => {
    if (checkoutResult !== 'success' || !authenticated || backendOffline || pollStarted.current) return;
    pollStarted.current = true;
    let cancelled = false;
    setPolling(true);

    (async () => {
      for (let attempt = 0; attempt < 5; attempt++) {
        if (cancelled) return;
        const latest = await loadBilling();
        if (latest && normalizePlan(latest.account.plan) !== 'free' && latest.subscription?.status === 'active') {
          await refresh();
          break;
        }
        await new Promise((r) => setTimeout(r, 1500));
      }
      if (!cancelled) {
        await refresh();
        setPolling(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authenticated, backendOffline, checkoutResult, loadBilling, refresh]);

  async function handleOpenPortal() {
    setPortalError(null);
    setPortalLoading(true);
    try {
      const res = await createPortal();
      window.location.assign(res.url);
    } catch (err) {
      setPortalError(err instanceof ApiError ? err.message : 'Could not open Stripe Customer Portal.');
      setPortalLoading(false);
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setPwMessage(null);
    if (newPw.length < 12 || newPw.length > 128) {
      setPwMessage({ kind: 'err', text: 'New password must be between 12 and 128 characters.' });
      return;
    }
    setPwSaving(true);
    try {
      await changePassword(currentPw, newPw);
      setCurrentPw('');
      setNewPw('');
      setPwMessage({ kind: 'ok', text: 'Password updated. All other sessions were signed out.' });
    } catch (err) {
      setPwMessage({
        kind: 'err',
        text: err instanceof ApiError ? err.message : 'Could not update password.',
      });
    } finally {
      setPwSaving(false);
    }
  }

  async function handleLogoutAll() {
    setLogoutAllLoading(true);
    try {
      await logoutAll();
      await refresh();
      router.push('/login');
      router.refresh();
    } catch {
      setLogoutAllLoading(false);
    }
  }

  if (authLoading || fetching) {
    return (
      <section className="py-20 px-4 max-w-5xl mx-auto flex items-center justify-center gap-2.5 text-[14px] text-zinc-400">
        <Loader2 className="w-4 h-4 animate-spin text-lime-300" />
        Loading account &amp; billing...
      </section>
    );
  }

  if (backendOffline) {
    return (
      <section className="py-16 px-4 max-w-3xl mx-auto">
        <div className="rounded-[24px] border border-amber-400/30 bg-[#0e0e10] p-6 sm:p-8">
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 shrink-0 rounded-xl bg-amber-400/10 border border-amber-400/30 flex items-center justify-center text-amber-300">
              <WifiOff className="w-5 h-5" />
            </span>
            <div className="min-w-0 flex-1">
              <Kicker>Account &amp; Billing</Kicker>
              <h1 className="mt-1.5 text-2xl font-semibold text-white">Local CLIPPER backend is offline</h1>
              <p className="mt-2 text-[14px] text-zinc-400 leading-relaxed">
                Account sessions, processing minute quotas, and Stripe billing run against the local FastAPI engine.
                Start it with <code className="font-mono text-amber-200">python -m clipper.serve</code>, then refresh this page.
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => void refresh()}
                  className="inline-flex items-center gap-2 rounded-full bg-white text-black text-[13px] font-semibold px-4 py-2 hover:bg-zinc-200 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry connection
                </button>
                <Link
                  href="/pricing"
                  className="inline-flex items-center gap-2 rounded-full border border-white/15 text-white text-[13px] font-medium px-4 py-2 hover:bg-white/[0.06]"
                >
                  View pricing
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (fetchError || !data) {
    return (
      <section className="py-16 px-4 max-w-3xl mx-auto">
        <div className="rounded-[24px] border border-rose-500/30 bg-[#0e0e10] p-6 sm:p-8">
          <h1 className="text-xl font-semibold text-white">Could not load billing</h1>
          <p className="mt-2 text-[13px] text-rose-200">{fetchError || 'Unexpected response from backend.'}</p>
          <button
            type="button"
            onClick={() => void loadBilling()}
            className="mt-4 inline-flex items-center gap-2 rounded-full bg-white text-black text-[13px] font-semibold px-4 py-2 hover:bg-zinc-200 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Try again
          </button>
        </div>
      </section>
    );
  }

  const billingConfigured = Boolean(data.billing_configured ?? data.configured ?? false);
  const sub = data.subscription;
  const subStatus = sub?.status || (normalizePlan(data.account.plan) === 'free' ? 'free' : 'active');
  const periodEndLabel = formatEpoch(sub?.current_period_end);
  const used = data.account.used;
  const allowance = Math.max(1, data.account.allowance);
  const pct = Math.min(100, Math.round((used / allowance) * 100));

  return (
    <section className="py-12 sm:py-16 px-4 max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Kicker>Account &amp; Billing</Kicker>
          <h1 className="mt-2 text-3xl sm:text-4xl font-semibold tracking-[-0.03em] text-white">
            Plan, usage &amp; security
          </h1>
          <p className="mt-1.5 text-[14px] text-zinc-400">
            {data.account.display_name ? `${data.account.display_name} · ` : ''}
            {data.account.email}
          </p>
        </div>
        <Link
          href="/studio"
          className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-4 py-2 text-[13px] font-medium text-white hover:bg-white/[0.06]"
        >
          Open Studio
          <ArrowUpRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {checkoutResult === 'success' ? (
        <div className="rounded-2xl border border-lime-400/30 bg-lime-400/10 p-4 flex items-start gap-3 text-[13px] text-lime-100">
          <CheckCircle2 className="w-5 h-5 shrink-0 text-lime-300 mt-0.5" />
          <div>
            <p className="font-semibold text-white">Checkout completed</p>
            <p className="mt-0.5 text-lime-200/90">
              {polling
                ? 'Syncing your updated subscription from Stripe webhooks...'
                : `Your account is currently on the ${planLabel(data.account.plan)} plan.`}
            </p>
          </div>
        </div>
      ) : null}

      {subStatus === 'past_due' ? (
        <div className="rounded-2xl border border-amber-400/35 bg-amber-400/10 p-4 flex flex-wrap items-center justify-between gap-3 text-[13px] text-amber-100">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 shrink-0 text-amber-300 mt-0.5" />
            <div>
              <p className="font-semibold text-white">Payment past due</p>
              <p className="mt-0.5 text-amber-200/90">
                Your latest Stripe invoice failed. Update your payment method in the Customer Portal to avoid losing paid entitlements.
              </p>
            </div>
          </div>
          {data.portal_available && billingConfigured ? (
            <button
              type="button"
              onClick={handleOpenPortal}
              disabled={portalLoading}
              className="rounded-full bg-amber-300 text-black text-[12px] font-semibold px-4 py-2 hover:bg-amber-200 cursor-pointer"
            >
              Update payment method
            </button>
          ) : null}
        </div>
      ) : null}

      {!billingConfigured ? (
        <div className="rounded-2xl border border-white/[0.1] bg-[#0e0e10] p-4 flex items-start gap-3 text-[13px] text-zinc-300">
          <CreditCard className="w-4 h-4 shrink-0 text-amber-300 mt-0.5" />
          <p>
            Stripe billing is not configured on this instance (<code className="font-mono text-zinc-200">configured: false</code>).
            Free local accounts and quotas are active; set <code className="font-mono text-zinc-200">STRIPE_SECRET_KEY</code> and{' '}
            <code className="font-mono text-zinc-200">STRIPE_PRICE_*</code> on the backend to enable live Checkout and Customer Portal.
          </p>
        </div>
      ) : null}

      {/* Plan & Usage Row */}
      <div className="grid md:grid-cols-2 gap-5">
        <div className="rounded-[24px] border border-white/[0.08] bg-[#0e0e10] p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-400">Current plan</p>
              <span
                className={
                  'rounded-full border px-2.5 py-0.5 text-[11px] font-mono uppercase ' +
                  statusBadgeStyle(subStatus)
                }
              >
                {subStatus}
              </span>
            </div>
            <h2 className="mt-2 text-3xl font-semibold text-white">{planLabel(data.account.plan)}</h2>
            <p className="mt-1.5 text-[13px] text-zinc-400">
              {sub && periodEndLabel
                ? sub.cancel_at_period_end
                  ? `Cancels on ${periodEndLabel}`
                  : `Renews on ${periodEndLabel} (${sub.billing_interval === 'year' ? 'Annual' : 'Monthly'})`
                : `${data.entitlements.minutes.toLocaleString()} processing minutes / month · Up to ${data.entitlements.max_resolution.toUpperCase()} export`}
            </p>
            {portalError ? <p className="mt-3 text-[12px] text-rose-300">{portalError}</p> : null}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            {data.portal_available && billingConfigured ? (
              <button
                type="button"
                onClick={handleOpenPortal}
                disabled={portalLoading}
                className="inline-flex items-center gap-2 rounded-full bg-white text-black text-[13px] font-semibold px-4 py-2 hover:bg-zinc-200 disabled:opacity-60 cursor-pointer"
              >
                {portalLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CreditCard className="w-3.5 h-3.5" />}
                Manage Billing
              </button>
            ) : null}
            <Link
              href="/pricing"
              className={
                'inline-flex items-center gap-1.5 rounded-full text-[13px] font-semibold px-4 py-2 ' +
                (normalizePlan(data.account.plan) === 'business'
                  ? 'border border-white/15 text-white hover:bg-white/[0.06]'
                  : 'bg-lime-300 text-black hover:bg-lime-200')
              }
            >
              {normalizePlan(data.account.plan) === 'business' ? 'View plans' : 'Upgrade Plan'}
            </Link>
          </div>
        </div>

        <div className="rounded-[24px] border border-white/[0.08] bg-[#0e0e10] p-6">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-400">
              Processing minutes
            </p>
            <span className="text-[12px] font-mono text-lime-300">
              {data.account.remaining.toLocaleString()} min remaining
            </span>
          </div>
          <p className="mt-2 text-3xl font-semibold text-white">
            {used.toLocaleString()}{' '}
            <span className="text-[15px] font-normal text-zinc-400">
              / {data.account.allowance.toLocaleString()} min
            </span>
          </p>
          <div className="mt-4 h-2.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
            <div
              className={'h-full rounded-full transition-all ' + (pct >= 90 ? 'bg-amber-400' : 'bg-lime-300')}
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 text-[12px]">
            <div className="rounded-xl border border-white/[0.06] bg-black/50 p-2.5">
              <p className="text-zinc-500">Max export</p>
              <p className="mt-0.5 font-mono text-white">{data.entitlements.max_resolution.toUpperCase()}</p>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-black/50 p-2.5">
              <p className="text-zinc-500">Team seats</p>
              <p className="mt-0.5 font-mono text-white">{data.entitlements.max_team_seats}</p>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-black/50 p-2.5">
              <p className="text-zinc-500">API rate</p>
              <p className="mt-0.5 font-mono text-white">
                {data.entitlements.api_rate_limit > 0 ? `${data.entitlements.api_rate_limit}/m` : '—'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Included Entitlements */}
      <div className="rounded-[24px] border border-white/[0.08] bg-[#0e0e10] p-6">
        <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-400">
          Included on {planLabel(data.account.plan)}
        </p>
        <div className="mt-4 grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          <div className="flex items-center gap-2 text-[13px] text-zinc-200">
            <Check className="w-4 h-4 text-lime-300 shrink-0" />
            <span>Core clipping, captions &amp; active-speaker reframe</span>
          </div>
          <div className="flex items-center gap-2 text-[13px] text-zinc-200">
            <Check className="w-4 h-4 text-lime-300 shrink-0" />
            <span>
              {data.entitlements.watermark_free ? 'Watermark-free exports' : 'Exports include CLIPPER badge'}
            </span>
          </div>
          {data.entitlements.features.map((feat) => (
            <div key={feat} className="flex items-center gap-2 text-[13px] text-zinc-200">
              <Check className="w-4 h-4 text-lime-300 shrink-0" />
              <span>{FEATURE_LABELS[feat] || feat}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Usage Ledger */}
      <div className="rounded-[24px] border border-white/[0.08] bg-[#0e0e10] p-6">
        <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-400">
          Recent usage ledger
        </p>
        {data.usage_ledger.length === 0 ? (
          <p className="mt-3 text-[13px] text-zinc-500">
            No processing minute charges recorded yet. Import a video in Studio to see usage activity here.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b border-white/[0.08] text-[11px] font-mono uppercase tracking-[0.12em] text-zinc-500">
                  <th className="py-2 pr-4">Date</th>
                  <th className="py-2 pr-4">Reason</th>
                  <th className="py-2 pr-4">Project</th>
                  <th className="py-2 text-right">Minutes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {data.usage_ledger.map((row) => (
                  <tr key={row.id} className="text-zinc-300">
                    <td className="py-2.5 pr-4 whitespace-nowrap text-zinc-400">{formatIso(row.created_at)}</td>
                    <td className="py-2.5 pr-4 font-mono text-[12px]">{row.reason}</td>
                    <td className="py-2.5 pr-4 font-mono text-[12px] text-zinc-400">
                      {row.project_id ? row.project_id.slice(0, 10) : '—'}
                    </td>
                    <td
                      className={
                        'py-2.5 text-right font-mono ' +
                        (row.delta_minutes > 0
                          ? 'text-amber-300'
                          : row.delta_minutes < 0
                            ? 'text-lime-300'
                            : 'text-zinc-400')
                      }
                    >
                      {row.delta_minutes > 0 ? `+${row.delta_minutes}` : row.delta_minutes} min
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Security Section */}
      <div className="rounded-[24px] border border-white/[0.08] bg-[#0e0e10] p-6">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-lime-300" />
          <h2 className="text-[16px] font-semibold text-white">Security &amp; sessions</h2>
        </div>

        <div className="mt-5 grid md:grid-cols-2 gap-6">
          <form onSubmit={handleChangePassword} className="space-y-3">
            <p className="text-[13px] font-medium text-zinc-200 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-zinc-400" />
              Change password
            </p>
            <input
              type="password"
              autoComplete="current-password"
              required
              value={currentPw}
              onChange={(e) => setCurrentPw(e.target.value)}
              placeholder="Current password"
              className="w-full rounded-xl border border-white/[0.1] bg-black/70 px-3.5 py-2 text-[13px] text-white placeholder:text-zinc-500 focus:outline-none focus:border-lime-400/60"
            />
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={12}
              maxLength={128}
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              placeholder="New password (12–128 characters)"
              className="w-full rounded-xl border border-white/[0.1] bg-black/70 px-3.5 py-2 text-[13px] text-white placeholder:text-zinc-500 focus:outline-none focus:border-lime-400/60"
            />
            {pwMessage ? (
              <p className={'text-[12px] ' + (pwMessage.kind === 'ok' ? 'text-lime-300' : 'text-rose-300')}>
                {pwMessage.text}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={pwSaving}
              className="inline-flex items-center gap-2 rounded-full bg-white text-black text-[13px] font-semibold px-4 py-2 hover:bg-zinc-200 disabled:opacity-60 cursor-pointer"
            >
              {pwSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              Update password
            </button>
          </form>

          <div className="rounded-2xl border border-white/[0.07] bg-black/50 p-4 flex flex-col justify-between">
            <div>
              <p className="text-[13px] font-medium text-white">Active sessions</p>
              <p className="mt-1 text-[12px] text-zinc-400 leading-relaxed">
                Sign out of every browser and desktop session associated with this account. You will need to sign in again.
              </p>
            </div>
            <div className="mt-4">
              <button
                type="button"
                onClick={handleLogoutAll}
                disabled={logoutAllLoading}
                className="inline-flex items-center gap-2 rounded-full border border-rose-400/35 bg-rose-500/10 text-rose-200 text-[13px] font-medium px-4 py-2 hover:bg-rose-500/20 disabled:opacity-60 cursor-pointer"
              >
                {logoutAllLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogOut className="w-3.5 h-3.5" />}
                Sign out all devices
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function AccountBillingPage() {
  return (
    <PageShell>
      <Suspense
        fallback={
          <section className="py-20 px-4 text-center text-[13px] text-zinc-400">
            Loading billing...
          </section>
        }
      >
        <BillingDashboard />
      </Suspense>
    </PageShell>
  );
}
