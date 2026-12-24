'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  Cpu,
  Database,
  DollarSign,
  HardDrive,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Kicker, PageShell } from '../components/PageShell';
import { useAuth } from '../components/AuthProvider';
import { ApiError, adminFetch } from '../lib/authClient';

type Tab = 'overview' | 'users' | 'revenue' | 'queue' | 'plans' | 'audit';

interface AdminOverview {
  total_users: number;
  active_users_7d: number;
  total_projects: number;
  active_subscriptions: number;
  estimated_mrr_usd: number;
  paid_revenue_usd: number;
  open_support_tickets: number;
  queue: Record<string, number>;
  storage_used_bytes: number;
  system: {
    host: {
      cpu_percent: number;
      ram_used_gb: number;
      ram_total_gb: number;
      ram_percent: number;
      disk_free_gb: number;
      disk_total_gb: number;
      disk_used_pct: number;
    };
    gpu: {
      available: boolean;
      name?: string;
      utilization_pct?: number;
      memory_used_mb?: number;
      memory_total_mb?: number;
      temperature_c?: number;
      reason?: string;
    };
    storage: { backend: string; configured: boolean; data_dir_mb: number };
    queue: { backend: string; redis_connected: boolean; max_gpu_jobs: number };
    database: { backend: string; configured: boolean };
    ai_models: Record<string, { available?: boolean; models?: string[] } | undefined>;
  };
}

interface AdminUser {
  id: string;
  email: string;
  display_name: string;
  plan: string;
  role: string;
  used: number;
  extra_credits: number;
  allowance: number;
  remaining: number;
  storage_bytes: number;
}

interface AdminJob {
  id: string;
  project_id?: string | null;
  owner: string;
  job_type: string;
  priority: number;
  status: string;
  progress_pct: number;
  current_step: string;
  attempts: number;
  error?: string | null;
}

interface AdminPlan {
  plan_id: string;
  name: string;
  monthly_price_cents: number;
  annual_price_cents: number;
  minutes_allowance: number;
  storage_quota_gb: number;
  max_resolution: string;
}

interface FeatureFlag {
  flag_key: string;
  enabled: boolean;
  description: string;
}

interface AuditEntry {
  id: string;
  actor_id?: string | null;
  action: string;
  resource_type?: string | null;
  resource_id?: string | null;
  created_at: string;
}

interface SupportTicket {
  id: string;
  email: string;
  subject: string;
  message: string;
  status: string;
  admin_reply?: string | null;
  created_at: string;
}

export default function AdminPage() {
  const { account, authenticated, loading: authLoading, backendOffline } = useAuth();
  const [tab, setTab] = useState<Tab>('overview');
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [jobs, setJobs] = useState<AdminJob[]>([]);
  const [plans, setPlans] = useState<AdminPlan[]>([]);
  const [flags, setFlags] = useState<FeatureFlag[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [revenue, setRevenue] = useState<{ paid_revenue_usd: number; active_subscriptions: number; failed_invoice_count: number; invoices: Array<{ id: string; email?: string; amount_cents: number; status: string; created_at: string }> } | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    setDenied(false);
    try {
      const [ov, us, rev, q, pl, fl, al, tk] = await Promise.all([
        adminFetch<AdminOverview>('/api/admin/overview'),
        adminFetch<AdminUser[]>('/api/admin/users'),
        adminFetch<typeof revenue>('/api/admin/revenue'),
        adminFetch<{ jobs: AdminJob[] }>('/api/admin/queue'),
        adminFetch<AdminPlan[]>('/api/admin/plans'),
        adminFetch<FeatureFlag[]>('/api/admin/features'),
        adminFetch<AuditEntry[]>('/api/admin/audit-logs'),
        adminFetch<SupportTicket[]>('/api/admin/support'),
      ]);
      setOverview(ov);
      setUsers(us);
      setRevenue(rev);
      setJobs(q.jobs || []);
      setPlans(pl);
      setFlags(fl);
      setAuditLogs(al);
      setTickets(tk);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setDenied(true);
      } else {
        setError(err instanceof ApiError ? err.message : 'Could not load admin dashboard.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (backendOffline) {
      setLoading(false);
      return;
    }
    if (!authenticated || (account?.role !== 'admin' && account?.role !== 'owner')) {
      setDenied(true);
      setLoading(false);
      return;
    }
    void loadAll();
  }, [account?.role, authLoading, authenticated, backendOffline, loadAll]);

  async function adjustCredits(userId: string, delta: number) {
    setNotice(null);
    try {
      await adminFetch(`/api/admin/users/${userId}/credits`, {
        method: 'POST',
        body: JSON.stringify({ delta, reason: `Admin panel adjustment (${delta > 0 ? '+' : ''}${delta} min)` }),
      });
      setNotice(`Adjusted credits by ${delta > 0 ? '+' : ''}${delta} min.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Credit adjustment failed.');
    }
  }

  async function jobAction(jobId: string, action: 'retry' | 'cancel') {
    setNotice(null);
    try {
      await adminFetch(`/api/admin/jobs/${jobId}/${action}`, { method: 'POST' });
      setNotice(`Job ${action} succeeded.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : `Job ${action} failed.`);
    }
  }

  async function savePlan(plan: AdminPlan) {
    setNotice(null);
    try {
      await adminFetch(`/api/admin/plans/${plan.plan_id}`, {
        method: 'PUT',
        body: JSON.stringify({
          monthly_price_cents: plan.monthly_price_cents,
          annual_price_cents: plan.annual_price_cents,
          minutes_allowance: plan.minutes_allowance,
          storage_quota_gb: plan.storage_quota_gb,
        }),
      });
      setNotice(`Saved plan configuration for ${plan.name}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update plan.');
    }
  }

  async function toggleFlag(flag: FeatureFlag) {
    setNotice(null);
    try {
      await adminFetch(`/api/admin/features/${flag.flag_key}`, {
        method: 'PUT',
        body: JSON.stringify({ enabled: !flag.enabled }),
      });
      setNotice(`Updated flag ${flag.flag_key}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update feature flag.');
    }
  }

  async function resolveTicket(ticketId: string) {
    const reply = window.prompt('Enter admin reply (optional):') ?? '';
    try {
      await adminFetch(`/api/admin/support/${ticketId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'resolved', admin_reply: reply || 'Resolved by admin.' }),
      });
      setNotice('Support ticket marked resolved.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update ticket.');
    }
  }

  if (authLoading || loading) {
    return (
      <PageShell>
        <section className="py-20 px-4 flex items-center justify-center gap-2 text-zinc-400 text-sm">
          <Loader2 className="w-4 h-4 animate-spin text-cyan-300" />
          Loading admin console...
        </section>
      </PageShell>
    );
  }

  if (backendOffline) {
    return (
      <PageShell>
        <section className="py-16 px-4 max-w-2xl mx-auto">
          <div className="rounded-[24px] border border-amber-400/30 bg-[#0B0B0F] p-8 text-center">
            <Kicker>Admin Console</Kicker>
            <h1 className="mt-2 text-2xl font-semibold text-white">Backend offline</h1>
            <p className="mt-2 text-sm text-zinc-400">
              Start the CLIPEX backend to view live hardware telemetry, queue state, and administrative controls.
            </p>
          </div>
        </section>
      </PageShell>
    );
  }

  if (denied) {
    return (
      <PageShell>
        <section className="py-20 px-4 max-w-xl mx-auto">
          <div className="rounded-[24px] border border-rose-500/30 bg-[#0B0B0F] p-8 text-center">
            <ShieldAlert className="w-8 h-8 mx-auto text-rose-400" />
            <h1 className="mt-3 text-2xl font-semibold text-white">Administrator Access Required</h1>
            <p className="mt-2 text-sm text-zinc-400">
              This console is restricted to authorized CLIPEX administrators.
            </p>
            <Link
              href={authenticated ? '/studio' : '/login?next=/admin'}
              className="mt-6 inline-flex rounded-full bg-white text-black text-sm font-semibold px-5 py-2 hover:bg-zinc-200"
            >
              {authenticated ? 'Return to Studio' : 'Sign in'}
            </Link>
          </div>
        </section>
      </PageShell>
    );
  }

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'overview', label: 'Overview & System' },
    { id: 'users', label: `Users (${users.length})` },
    { id: 'revenue', label: 'Revenue & Invoices' },
    { id: 'queue', label: `Queue (${jobs.length})` },
    { id: 'plans', label: 'Plans & Flags' },
    { id: 'audit', label: `Audit & Support (${tickets.length})` },
  ];

  return (
    <PageShell>
      <section className="py-12 px-4 sm:px-6 max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Kicker>Administration</Kicker>
            <h1 className="mt-2 text-3xl font-semibold tracking-[-0.03em] text-white flex items-center gap-2.5">
              <ShieldCheck className="w-7 h-7 text-cyan-300" />
              CLIPEX Control Plane
            </h1>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-2 rounded-full border border-white/15 px-4 py-2 text-xs font-medium text-white hover:bg-white/[0.06] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>

        {error ? <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">{error}</p> : null}
        {notice ? <p className="rounded-xl border border-violet-400/30 bg-violet-400/10 p-3 text-sm text-violet-200">{notice}</p> : null}

        <div className="flex flex-wrap gap-2 border-b border-white/[0.13] pb-3">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-full px-4 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                tab === t.id ? 'bg-white text-black' : 'bg-white/[0.05] text-zinc-300 hover:bg-white/[0.1]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'overview' && overview ? (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'Total Users', value: String(overview.total_users), sub: `${overview.active_users_7d} active (7d)`, icon: Users },
                { label: 'Active Subscriptions', value: String(overview.active_subscriptions), sub: `€${overview.estimated_mrr_usd} est. MRR`, icon: DollarSign },
                { label: 'Processing Queue', value: `${overview.queue.running} run / ${overview.queue.queued} queued`, sub: `${overview.queue.failed} failed`, icon: Activity },
                { label: 'Storage Used', value: `${(overview.storage_used_bytes / (1024 ** 2)).toFixed(1)} MB`, sub: overview.system.storage.backend, icon: HardDrive },
              ].map((card) => (
                <div key={card.label} className="rounded-2xl border border-white/[0.13] bg-[#111113] p-5">
                  <div className="flex items-center justify-between text-zinc-400 text-xs">
                    <span>{card.label}</span>
                    <card.icon className="w-4 h-4 text-cyan-300" />
                  </div>
                  <p className="mt-2 text-2xl font-semibold text-white">{card.value}</p>
                  <p className="mt-1 text-xs text-zinc-500">{card.sub}</p>
                </div>
              ))}
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-white/[0.13] bg-[#111113] p-5 space-y-3">
                <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-cyan-300" /> Host &amp; GPU Telemetry
                </h2>
                <div className="text-xs text-zinc-300 space-y-1.5">
                  <p>CPU: <strong className="text-white">{overview.system.host.cpu_percent}%</strong></p>
                  <p>RAM: <strong className="text-white">{overview.system.host.ram_used_gb} / {overview.system.host.ram_total_gb} GB</strong> ({overview.system.host.ram_percent}%)</p>
                  <p>Disk Free: <strong className="text-white">{overview.system.host.disk_free_gb} / {overview.system.host.disk_total_gb} GB</strong></p>
                  {overview.system.gpu.available ? (
                    <p>GPU: <strong className="text-white">{overview.system.gpu.name}</strong> — {overview.system.gpu.utilization_pct}% util, {overview.system.gpu.memory_used_mb}/{overview.system.gpu.memory_total_mb} MB VRAM, {overview.system.gpu.temperature_c}°C</p>
                  ) : (
                    <p className="text-violet-300">GPU: unavailable ({overview.system.gpu.reason})</p>
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-white/[0.13] bg-[#111113] p-5 space-y-3">
                <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Database className="w-4 h-4 text-cyan-300" /> Infrastructure &amp; AI Models
                </h2>
                <div className="text-xs text-zinc-300 space-y-1.5">
                  <p>Database: <strong className="text-white">{overview.system.database.backend}</strong></p>
                  <p>Storage: <strong className="text-white">{overview.system.storage.backend}</strong> ({overview.system.storage.data_dir_mb} MB local data)</p>
                  <p>Queue: <strong className="text-white">{overview.system.queue.backend}</strong> (max GPU jobs: {overview.system.queue.max_gpu_jobs})</p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {Object.entries(overview.system.ai_models).map(([name, info]) => (
                      <span
                        key={name}
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] ${
                          info?.available ? 'border-violet-400/30 bg-violet-400/10 text-violet-300' : 'border-white/10 bg-white/[0.04] text-zinc-400'
                        }`}
                      >
                        {name}: {info?.available ? 'ready' : 'off'}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {tab === 'users' ? (
          <div className="overflow-x-auto rounded-2xl border border-white/[0.13] bg-[#111113]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/[0.13] text-zinc-400">
                <tr>
                  <th className="p-3">Email</th>
                  <th className="p-3">Role</th>
                  <th className="p-3">Plan</th>
                  <th className="p-3">Usage / Allowance</th>
                  <th className="p-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-zinc-200">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="p-3 font-medium text-white">{u.email}</td>
                    <td className="p-3">{u.role}</td>
                    <td className="p-3 uppercase">{u.plan}</td>
                    <td className="p-3">{u.used} / {u.allowance} min (+{u.extra_credits} extra)</td>
                    <td className="p-3 space-x-2">
                      <button type="button" onClick={() => void adjustCredits(u.id, 60)} className="rounded-full border border-white/15 px-2.5 py-1 hover:bg-white/[0.08] cursor-pointer">+60m</button>
                      <button type="button" onClick={() => void adjustCredits(u.id, -30)} className="rounded-full border border-white/15 px-2.5 py-1 hover:bg-white/[0.08] cursor-pointer">-30m</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {tab === 'revenue' && revenue ? (
          <div className="space-y-4">
            <div className="grid sm:grid-cols-3 gap-4">
              <div className="rounded-2xl border border-white/[0.13] bg-[#111113] p-5">
                <p className="text-xs text-zinc-400">Paid Revenue</p>
                <p className="mt-1 text-2xl font-semibold text-white">€{revenue.paid_revenue_usd}</p>
              </div>
              <div className="rounded-2xl border border-white/[0.13] bg-[#111113] p-5">
                <p className="text-xs text-zinc-400">Active Subscriptions</p>
                <p className="mt-1 text-2xl font-semibold text-white">{revenue.active_subscriptions}</p>
              </div>
              <div className="rounded-2xl border border-white/[0.13] bg-[#111113] p-5">
                <p className="text-xs text-zinc-400">Failed Invoices</p>
                <p className="mt-1 text-2xl font-semibold text-white">{revenue.failed_invoice_count}</p>
              </div>
            </div>
            <div className="overflow-x-auto rounded-2xl border border-white/[0.13] bg-[#111113]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/[0.13] text-zinc-400">
                  <tr><th className="p-3">Customer</th><th className="p-3">Amount</th><th className="p-3">Status</th><th className="p-3">Date</th></tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-zinc-200">
                  {revenue.invoices.map((inv) => (
                    <tr key={inv.id}>
                      <td className="p-3">{inv.email || '—'}</td>
                      <td className="p-3">€{(inv.amount_cents / 100).toFixed(2)}</td>
                      <td className="p-3">{inv.status}</td>
                      <td className="p-3">{inv.created_at.slice(0, 16).replace('T', ' ')}</td>
                    </tr>
                  ))}
                  {revenue.invoices.length === 0 ? <tr><td className="p-4 text-zinc-500" colSpan={4}>No invoices recorded yet.</td></tr> : null}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {tab === 'queue' ? (
          <div className="overflow-x-auto rounded-2xl border border-white/[0.13] bg-[#111113]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/[0.13] text-zinc-400">
                <tr><th className="p-3">Job</th><th className="p-3">Status</th><th className="p-3">Progress</th><th className="p-3">Priority</th><th className="p-3">Actions</th></tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-zinc-200">
                {jobs.map((j) => (
                  <tr key={j.id}>
                    <td className="p-3 font-mono">{j.id.slice(0, 10)} ({j.job_type})</td>
                    <td className="p-3">{j.status}</td>
                    <td className="p-3">{j.progress_pct}% ({j.current_step})</td>
                    <td className="p-3">{j.priority}</td>
                    <td className="p-3 space-x-2">
                      {(j.status === 'failed' || j.status === 'canceled') ? (
                        <button type="button" onClick={() => void jobAction(j.id, 'retry')} className="rounded-full border border-white/15 px-2.5 py-1 hover:bg-white/[0.08] cursor-pointer">Retry</button>
                      ) : null}
                      {(j.status === 'queued' || j.status === 'running') ? (
                        <button type="button" onClick={() => void jobAction(j.id, 'cancel')} className="rounded-full border border-rose-500/30 px-2.5 py-1 text-rose-200 hover:bg-rose-500/10 cursor-pointer">Cancel</button>
                      ) : null}
                    </td>
                  </tr>
                ))}
                {jobs.length === 0 ? <tr><td className="p-4 text-zinc-500" colSpan={5}>Queue is empty.</td></tr> : null}
              </tbody>
            </table>
          </div>
        ) : null}

        {tab === 'plans' ? (
          <div className="space-y-6">
            <div className="grid md:grid-cols-2 gap-4">
              {plans.map((p, idx) => (
                <div key={p.plan_id} className="rounded-2xl border border-white/[0.13] bg-[#111113] p-5 space-y-3 text-xs">
                  <h3 className="text-sm font-semibold text-white">{p.name} ({p.plan_id})</h3>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="text-zinc-400">Monthly (cents)</span>
                      <input
                        type="number"
                        value={p.monthly_price_cents}
                        onChange={(e) => {
                          const next = [...plans];
                          next[idx] = { ...p, monthly_price_cents: Number(e.target.value) };
                          setPlans(next);
                        }}
                        className="w-full rounded-lg border border-white/10 bg-black px-2.5 py-1.5 text-white"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-zinc-400">Annual (cents)</span>
                      <input
                        type="number"
                        value={p.annual_price_cents}
                        onChange={(e) => {
                          const next = [...plans];
                          next[idx] = { ...p, annual_price_cents: Number(e.target.value) };
                          setPlans(next);
                        }}
                        className="w-full rounded-lg border border-white/10 bg-black px-2.5 py-1.5 text-white"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-zinc-400">Minutes / month</span>
                      <input
                        type="number"
                        value={p.minutes_allowance}
                        onChange={(e) => {
                          const next = [...plans];
                          next[idx] = { ...p, minutes_allowance: Number(e.target.value) };
                          setPlans(next);
                        }}
                        className="w-full rounded-lg border border-white/10 bg-black px-2.5 py-1.5 text-white"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-zinc-400">Storage (GB)</span>
                      <input
                        type="number"
                        value={p.storage_quota_gb}
                        onChange={(e) => {
                          const next = [...plans];
                          next[idx] = { ...p, storage_quota_gb: Number(e.target.value) };
                          setPlans(next);
                        }}
                        className="w-full rounded-lg border border-white/10 bg-black px-2.5 py-1.5 text-white"
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={() => void savePlan(p)}
                    className="rounded-full bg-white text-black font-semibold px-4 py-1.5 hover:bg-zinc-200 cursor-pointer"
                  >
                    Save plan
                  </button>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-white/[0.13] bg-[#111113] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-white">Feature Flags</h2>
              <div className="divide-y divide-white/[0.06]">
                {flags.map((f) => (
                  <div key={f.flag_key} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                    <div>
                      <p className="font-mono text-white">{f.flag_key}</p>
                      <p className="text-zinc-500">{f.description}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void toggleFlag(f)}
                      className={`rounded-full px-3.5 py-1 font-medium cursor-pointer ${
                        f.enabled ? 'bg-cyan-300 text-black' : 'border border-white/15 text-zinc-300'
                      }`}
                    >
                      {f.enabled ? 'Enabled' : 'Disabled'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {tab === 'audit' ? (
          <div className="grid lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-white/[0.13] bg-[#111113] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-white">Security &amp; Audit Logs</h2>
              <div className="divide-y divide-white/[0.06] text-xs max-h-96 overflow-y-auto">
                {auditLogs.map((l) => (
                  <div key={l.id} className="py-2">
                    <p className="text-white font-mono">{l.action}</p>
                    <p className="text-zinc-500">{l.created_at.slice(0, 19).replace('T', ' ')} · {l.resource_type || 'system'}</p>
                  </div>
                ))}
                {auditLogs.length === 0 ? <p className="text-zinc-500 py-2">No audit events recorded yet.</p> : null}
              </div>
            </div>
            <div className="rounded-2xl border border-white/[0.13] bg-[#111113] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-white">Support Tickets</h2>
              <div className="divide-y divide-white/[0.06] text-xs max-h-96 overflow-y-auto">
                {tickets.map((t) => (
                  <div key={t.id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-white font-medium">{t.subject}</p>
                      <span className="rounded-full border border-white/15 px-2 py-0.5 text-[10px]">{t.status}</span>
                    </div>
                    <p className="text-zinc-400">{t.email}: {t.message}</p>
                    {t.status !== 'resolved' ? (
                      <button type="button" onClick={() => void resolveTicket(t.id)} className="text-cyan-300 underline cursor-pointer">
                        Reply &amp; resolve
                      </button>
                    ) : null}
                  </div>
                ))}
                {tickets.length === 0 ? <p className="text-zinc-500 py-2">No support tickets submitted.</p> : null}
              </div>
            </div>
          </div>
        ) : null}
      </section>
    </PageShell>
  );
}
