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
  createSupportTicket,
  deleteAccount,
  exportAccountData,
  fetchBillingMe,
  fetchInvoices,
  fetchNotifications,
  listSupportTickets,
  logoutAll,
  markAllNotificationsRead,
  normalizePlan,
  planLabel,
  updateProfile,
  type BillingMe,
} from '../../lib/authClient';
import { CLIPEX_FREE } from '../../lib/freeMode';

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
    return 'border-violet-400/30 bg-violet-400/10 text-violet-300';
  }
  if (status === 'past_due' || status === 'unpaid' || status === 'incomplete') {
    return 'border-violet-400/35 bg-violet-500/15 text-amber-200';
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
  const free = CLIPEX_FREE || data?.account.free_mode === true;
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
  const [displayName, setDisplayName] = useState('');
  const [retentionDays, setRetentionDays] = useState(90);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [invoices, setInvoices] = useState<Array<{ id: string; amount_cents: number; currency: string; status: string; description?: string; created_at: string }>>([]);
  const [notifications, setNotifications] = useState<Array<{ id: string; kind: string; title: string; body: string; read_at?: string | null; created_at: string }>>([]);
  const [tickets, setTickets] = useState<Array<{ id: string; subject: string; status: string; admin_reply?: string | null; created_at: string }>>([]);
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketMessage, setTicketMessage] = useState('');
  const [ticketNotice, setTicketNotice] = useState<string | null>(null);
  const [deletePw, setDeletePw] = useState('');
  const [deleteErr, setDeleteErr] = useState<string | null>(null);
  const pollStarted = useRef(false);

  const loadBilling = useCallback(async () => {
    setFetchError(null);
    try {
      const res = await fetchBillingMe();
      setData(res);
      setDisplayName(res.account.display_name || '');
      setRetentionDays(res.account.retention_days || 90);
      void Promise.all([
        fetchInvoices().then(setInvoices).catch(() => undefined),
        fetchNotifications().then((n) => setNotifications((CLIPEX_FREE || res.account.free_mode) ? (n.items || []).filter(item => item.kind !== 'credits') : (n.items || []))).catch(() => undefined),
        listSupportTickets().then(setTickets).catch(() => undefined),
      ]);
      return res;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace('/login?next=/account/billing');
        return null;
      }
      setFetchError(
        err instanceof ApiError
          ? err.message
          : 'Could not load billing details. Check that the CLIPEX backend is running.'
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
        <Loader2 className="w-4 h-4 animate-spin text-cyan-300" />
        Loading account &amp; billing...
      </section>
    );
  }

  if (backendOffline) {
    return (
      <section className="py-16 px-4 max-w-3xl mx-auto">
        <div className="rounded-[24px] border border-amber-400/30 bg-[#0B0B0F] p-6 sm:p-8">
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 shrink-0 rounded-xl bg-amber-400/10 border border-amber-400/30 flex items-center justify-center text-violet-300">
              <WifiOff className="w-5 h-5" />
            </span>
            <div className="min-w-0 flex-1">
              <Kicker>{free ? 'Account' : 'Account & Billing'}</Kicker>
              <h1 className="mt-1.5 text-2xl font-semibold text-white">{free ? 'Account service is temporarily unreachable' : 'Billing service is temporarily unreachable'}</h1>
              <p className="mt-2 text-[14px] text-zinc-400 leading-relaxed">
                {free ? 'Account information could not be loaded right now.' : 'Account sessions, processing minute quotas, and Stripe billing could not be loaded right now.'}
                Please retry in a moment or refresh this page.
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
        <div className="rounded-[24px] border border-rose-500/30 bg-[#0B0B0F] p-6 sm:p-8">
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
          <Kicker>{free ? 'Account' : 'Account & Billing'}</Kicker>
          <h1 className="mt-2 text-3xl sm:text-4xl font-semibold tracking-[-0.03em] text-white">
            {free ? 'Account & security' : 'Plan, usage & security'}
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

      {(!free || sub) && checkoutResult === 'success' ? (
        <div className="rounded-2xl border border-cyan-400/30 bg-cyan-400/10 p-4 flex items-start gap-3 text-[13px] text-violet-100">
          <CheckCircle2 className="w-5 h-5 shrink-0 text-cyan-300 mt-0.5" />
          <div>
            <p className="font-semibold text-white">Checkout completed</p>
            <p className="mt-0.5 text-violet-200/90">
              {polling
                ? 'Syncing your updated subscription from Stripe webhooks...'
                : `Your account is currently on the ${planLabel(data.account.plan)} plan.`}
            </p>
          </div>
        </div>
      ) : null}

      {subStatus === 'past_due' ? (
        <div className="rounded-2xl border border-violet-400/35 bg-amber-400/10 p-4 flex flex-wrap items-center justify-between gap-3 text-[13px] text-amber-100">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 shrink-0 text-violet-300 mt-0.5" />
            <div>
              <p className="font-semibold text-white">Payment past due</p>
              <p className="mt-0.5 text-amber-200/90">
                {free ? 'An existing subscription has an unpaid invoice. Review it in the Customer Portal; free Studio access is unaffected.' : 'Your latest Stripe invoice failed. Update your payment method in the Customer Portal to avoid losing paid entitlements.'}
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
              {free ? 'Manage existing billing' : 'Update payment method'}
            </button>
          ) : null}
        </div>
      ) : null}

      {!free && !billingConfigured ? (
        <div className="rounded-2xl border border-white/[0.1] bg-[#0B0B0F] p-4 flex items-start gap-3 text-[13px] text-zinc-300">
          <CreditCard className="w-4 h-4 shrink-0 text-violet-300 mt-0.5" />
          <p>
            Stripe billing is not configured on this instance (<code className="font-mono text-zinc-200">configured: false</code>).
            Free local accounts and quotas are active; set <code className="font-mono text-zinc-200">STRIPE_SECRET_KEY</code> and{' '}
            <code className="font-mono text-zinc-200">STRIPE_PRICE_*</code> on the backend to enable live Checkout and Customer Portal.
          </p>
        </div>
      ) : null}

      {/* Free operation does not require an entitlement purchase. Prior billing is solely historical. */}
      {free ? <div className="rounded-[24px] border border-white/[0.13] bg-[#0B0B0F] p-6 space-y-3">
        <p className="text-xl font-semibold text-white">Free Studio</p>
        <p className="text-sm text-zinc-400">No payment is required to use available editing features. File, engine and storage capacity limits still apply.</p>
        {sub ? <p className="text-sm text-zinc-400">Existing subscription: {sub.status}{periodEndLabel ? ` · ${periodEndLabel}` : ''}. Manage or cancel it separately; free access is unaffected.</p> : null}
        {data.portal_available && billingConfigured ? <button type="button" onClick={handleOpenPortal} disabled={portalLoading} className="rounded-full border border-white/15 px-4 py-2 text-sm text-white">Manage existing billing</button> : null}
        {portalError ? <p className="text-sm text-rose-300">{portalError}</p> : null}
      </div> : <div className="grid md:grid-cols-2 gap-5">
        <div className="rounded-[24px] border border-white/[0.13] bg-[#0B0B0F] p-6 flex flex-col justify-between">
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
            {CLIPEX_FREE ? null : (
            <Link
              href="/pricing"
              className={
                'inline-flex items-center gap-1.5 rounded-full text-[13px] font-semibold px-4 py-2 ' +
                (normalizePlan(data.account.plan) === 'business'
                  ? 'border border-white/15 text-white hover:bg-white/[0.06]'
                  : 'bg-cyan-300 text-black hover:bg-violet-200')
              }
            >
              {normalizePlan(data.account.plan) === 'business' ? 'View plans' : 'Upgrade Plan'}
            </Link>
            )}
          </div>
        </div>

        <div className="rounded-[24px] border border-white/[0.13] bg-[#0B0B0F] p-6">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-400">
              Processing minutes
            </p>
            <span className="text-[12px] font-mono text-cyan-300">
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
              className={'h-full rounded-full transition-all ' + (pct >= 90 ? 'bg-amber-400' : 'bg-cyan-300')}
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
      </div>}

      {/* Included Entitlements */}
      <div className="rounded-[24px] border border-white/[0.13] bg-[#0B0B0F] p-6">
        <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-400">
          {free ? 'Included in Free Studio' : `Included on ${planLabel(data.account.plan)}`}
        </p>
        <div className="mt-4 grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          <div className="flex items-center gap-2 text-[13px] text-zinc-200">
            <Check className="w-4 h-4 text-cyan-300 shrink-0" />
            <span>Core clipping, captions &amp; active-speaker reframe</span>
          </div>
          <div className="flex items-center gap-2 text-[13px] text-zinc-200">
            <Check className="w-4 h-4 text-cyan-300 shrink-0" />
            <span>
              {data.entitlements.watermark_free ? 'Watermark-free exports' : 'Exports include CLIPEX badge'}
            </span>
          </div>
          {data.entitlements.features.map((feat) => (
            <div key={feat} className="flex items-center gap-2 text-[13px] text-zinc-200">
              <Check className="w-4 h-4 text-cyan-300 shrink-0" />
              <span>{FEATURE_LABELS[feat] || feat}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Historical usage remains available in exported account data; no counter in free mode. */}
      {!free ? <div className="rounded-[24px] border border-white/[0.13] bg-[#0B0B0F] p-6">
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
                <tr className="border-b border-white/[0.13] text-[11px] font-mono uppercase tracking-[0.12em] text-zinc-500">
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
                          ? 'text-violet-300'
                          : row.delta_minutes < 0
                            ? 'text-cyan-300'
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
      </div> : null}

      {/* Security Section */}
      <div className="rounded-[24px] border border-white/[0.13] bg-[#0B0B0F] p-6">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-cyan-300" />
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
              className="w-full rounded-xl border border-white/[0.1] bg-black/70 px-3.5 py-2 text-[13px] text-white placeholder:text-zinc-500 focus:outline-none focus:border-cyan-400/60"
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
              className="w-full rounded-xl border border-white/[0.1] bg-black/70 px-3.5 py-2 text-[13px] text-white placeholder:text-zinc-500 focus:outline-none focus:border-cyan-400/60"
            />
            {pwMessage ? (
              <p className={'text-[12px] ' + (pwMessage.kind === 'ok' ? 'text-cyan-300' : 'text-rose-300')}>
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
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleLogoutAll}
                disabled={logoutAllLoading}
                className="inline-flex items-center gap-2 rounded-full border border-rose-400/35 bg-rose-500/10 text-rose-200 text-[13px] font-medium px-4 py-2 hover:bg-rose-500/20 disabled:opacity-60 cursor-pointer"
              >
                {logoutAllLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogOut className="w-3.5 h-3.5" />}
                Sign out all devices
              </button>
              {data.account.role === 'admin' || data.account.role === 'owner' ? (
                <Link
                  href="/admin"
                  className="inline-flex items-center gap-2 rounded-full bg-cyan-300 text-black text-[13px] font-semibold px-4 py-2 hover:bg-violet-200"
                >
                  Open Admin Panel
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {/* Profile, Notifications, Invoices & Support */}
      <div className="grid md:grid-cols-2 gap-6">
        <div className="rounded-[24px] border border-white/[0.13] bg-[#0B0B0F] p-6 space-y-3">
          <h2 className="text-[16px] font-semibold text-white">Profile &amp; data retention</h2>
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Display name"
            className="w-full rounded-xl border border-white/[0.1] bg-black/70 px-3.5 py-2 text-[13px] text-white"
          />
          <label className="block text-[12px] text-zinc-400">
            Data retention (days)
            <input
              type="number"
              min={1}
              max={3650}
              value={retentionDays}
              onChange={(e) => setRetentionDays(Number(e.target.value) || 90)}
              className="mt-1 w-full rounded-xl border border-white/[0.1] bg-black/70 px-3.5 py-2 text-[13px] text-white"
            />
          </label>
          {profileMsg ? <p className="text-[12px] text-cyan-300">{profileMsg}</p> : null}
          <button
            type="button"
            onClick={() => {
              void updateProfile({ display_name: displayName, retention_days: retentionDays })
                .then(() => { setProfileMsg('Profile saved.'); void refresh(); })
                .catch(() => setProfileMsg('Could not save profile.'));
            }}
            className="rounded-full bg-white text-black text-[13px] font-semibold px-4 py-2 hover:bg-zinc-200 cursor-pointer"
          >
            Save preferences
          </button>
        </div>

        <div className="rounded-[24px] border border-white/[0.13] bg-[#0B0B0F] p-6 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-semibold text-white">Notifications</h2>
            {notifications.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  void markAllNotificationsRead().then(() =>
                    setNotifications((prev) => prev.map((n) => ({ ...n, read_at: n.read_at || new Date().toISOString() })))
                  );
                }}
                className="text-[11px] text-cyan-300 hover:underline cursor-pointer"
              >
                Mark all read
              </button>
            ) : null}
          </div>
          <div className="space-y-2 max-h-48 overflow-y-auto text-[12px]">
            {notifications.length === 0 ? <p className="text-zinc-500">No notifications yet.</p> : null}
            {notifications.map((n) => (
              <div key={n.id} className="rounded-xl border border-white/[0.06] bg-black/40 p-3">
                <p className="font-medium text-white">{n.title}</p>
                <p className="text-zinc-400 mt-0.5">{n.body}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Invoices & Support */}
      <div className={`grid ${!free || invoices.length || sub ? 'md:grid-cols-2' : ''} gap-6`}>
        {!free || invoices.length || sub ? <div className="rounded-[24px] border border-white/[0.13] bg-[#0B0B0F] p-6 space-y-3">
          <h2 className="text-[16px] font-semibold text-white">Invoices</h2>
          {invoices.length === 0 ? (
            <p className="text-[12px] text-zinc-500">No invoices yet.</p>
          ) : (
            <div className="space-y-2 text-[12px]">
              {invoices.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-black/40 px-3 py-2">
                  <span>{inv.description || 'Invoice'}</span>
                  <span className="text-white font-medium">€{(inv.amount_cents / 100).toFixed(2)} · {inv.status}</span>
                </div>
              ))}
            </div>
          )}
        </div> : null}

        <div className="rounded-[24px] border border-white/[0.13] bg-[#0B0B0F] p-6 space-y-3">
          <h2 className="text-[16px] font-semibold text-white">Help &amp; Support</h2>
          <input
            type="text"
            value={ticketSubject}
            onChange={(e) => setTicketSubject(e.target.value)}
            placeholder="Subject"
            className="w-full rounded-xl border border-white/[0.1] bg-black/70 px-3.5 py-2 text-[13px] text-white"
          />
          <textarea
            value={ticketMessage}
            onChange={(e) => setTicketMessage(e.target.value)}
            placeholder="Describe your question or issue..."
            rows={2}
            className="w-full rounded-xl border border-white/[0.1] bg-black/70 px-3.5 py-2 text-[13px] text-white"
          />
          {ticketNotice ? <p className="text-[12px] text-cyan-300">{ticketNotice}</p> : null}
          <button
            type="button"
            onClick={() => {
              if (ticketSubject.trim().length < 3 || ticketMessage.trim().length < 10) {
                setTicketNotice('Please enter a subject and message (10+ characters).');
                return;
              }
              void createSupportTicket(ticketSubject, ticketMessage)
                .then(() => {
                  setTicketSubject('');
                  setTicketMessage('');
                  setTicketNotice('Support ticket submitted.');
                  void listSupportTickets().then(setTickets);
                })
                .catch(() => setTicketNotice('Could not submit ticket.'));
            }}
            className="rounded-full border border-white/15 px-4 py-1.5 text-[12px] font-medium text-white hover:bg-white/[0.06] cursor-pointer"
          >
            Submit ticket
          </button>
          {tickets.length > 0 ? (
            <div className="pt-2 space-y-1.5 text-[11px] text-zinc-400">
              {tickets.slice(0, 3).map((t) => (
                <p key={t.id}>• {t.subject} — <span className="text-zinc-200">{t.status}</span>{t.admin_reply ? ` (${t.admin_reply})` : ''}</p>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {/* GDPR Data Export & Account Deletion */}
      <div className="rounded-[24px] border border-white/[0.13] bg-[#0B0B0F] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-[16px] font-semibold text-white">GDPR Privacy &amp; Data Controls</h2>
            <p className="text-[12px] text-zinc-400 mt-0.5">Export all account metadata as JSON or permanently delete your account and media.</p>
          </div>
          <button
            type="button"
            onClick={() => {
              void exportAccountData().then((payload) => {
                const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'clipper-data-export.json';
                a.click();
                URL.revokeObjectURL(url);
              });
            }}
            className="rounded-full border border-white/15 px-4 py-2 text-[12px] font-medium text-white hover:bg-white/[0.08] cursor-pointer"
          >
            Export my data (JSON)
          </button>
        </div>
        <div className="pt-3 border-t border-white/[0.07] flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
          <input
            type="password"
            value={deletePw}
            onChange={(e) => setDeletePw(e.target.value)}
            placeholder="Confirm password to permanently delete account"
            className="flex-1 rounded-xl border border-rose-500/25 bg-black/70 px-3.5 py-2 text-[13px] text-white"
          />
          <button
            type="button"
            onClick={() => {
              setDeleteErr(null);
              if (!deletePw) { setDeleteErr('Enter your password to confirm deletion.'); return; }
              if (!window.confirm('Permanently delete your account and all projects? This cannot be undone.')) return;
              void deleteAccount(deletePw)
                .then(() => { void refresh(); router.push('/'); })
                .catch((err) => setDeleteErr(err instanceof ApiError ? err.message : 'Account deletion failed.'));
            }}
            className="rounded-full border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-[12px] font-medium text-rose-200 hover:bg-rose-500/20 cursor-pointer"
          >
            Delete account
          </button>
        </div>
        {deleteErr ? <p className="text-[12px] text-rose-300">{deleteErr}</p> : null}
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
