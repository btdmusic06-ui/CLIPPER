import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Link2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Unplug,
} from 'lucide-react';
import type { ProducerTabId, StudioView } from '../components/StudioSidebar';
import * as api from '../lib/api';
import { needsReconnect, socialStatusLabel } from '../lib/socialStatus';
import { isStudioSocialPlatform } from '../lib/studioSocialPlatforms';
import type {
  PublishingPlan,
  SocialAccount,
  SocialPlatformId,
  SocialPlatformsResponse,
  SocialPlatformStatus,
} from '../lib/types';

const PLATFORM_SUMMARY: Record<SocialPlatformId, string> = {
  youtube: 'Publish clips to your YouTube channel.',
  tiktok: 'Send clips to your TikTok account.',
  instagram: 'Publish clips as Reels on a Business or Creator account.',
  facebook: 'Publish clips to your Facebook Pages.',
  linkedin: 'Share clips on your LinkedIn profile.',
  x: 'Post clips to your X account.',
};

type PendingFlow = {
  flowId: string;
  pollToken: string;
  platform: SocialPlatformId;
  label: string;
  url: string;
  reconnectId?: string;
};

type Problem = { message: string; platform?: SocialPlatformId; reconnectId?: string };

const STATUS_BADGE: Record<string, string> = {
  connected: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200',
  token_expiring: 'border-amber-500/35 bg-amber-500/15 text-amber-200',
  reauth_required: 'border-rose-500/35 bg-rose-500/15 text-rose-200',
  error: 'border-rose-500/35 bg-rose-500/15 text-rose-200',
  disconnected: 'border-white/10 bg-white/[0.06] text-zinc-400',
};

async function openInBrowser(url: string): Promise<void> {
  if (window.clipper) await window.clipper.openExternal(url);
  else window.open(url, '_blank', 'noopener');
}

export function SocialAccountsView({
  plans,
  onNavigate,
  onNotify,
}: {
  plans: PublishingPlan[];
  onNavigate: (view: StudioView, producerTab?: ProducerTabId) => void;
  onNotify?: (message: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [meta, setMeta] = useState<SocialPlatformsResponse | null>(null);
  const [accounts, setAccounts] = useState<SocialAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string>('');
  const [youtubePolicyAcknowledged, setYoutubePolicyAcknowledged] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [problem, setProblem] = useState<Problem | null>(null);
  const [pendingFlow, setPendingFlow] = useState<PendingFlow | null>(null);
  const checked = useRef(new Set<string>());

  const isDesktop = typeof window !== 'undefined' && Boolean(window.clipper);

  const load = useCallback(async () => {
    try {
      const [pRes, aRes] = await Promise.all([
        api.getSocialPlatforms(),
        api.listSocialAccounts(),
      ]);
      setMeta(pRes);
      setAccounts(aRes);
      setProblem((prev) => (prev && !prev.platform ? null : prev));
      // Access lasts about an hour and renews itself. Renew lapsed ones now, so an account whose
      // permission was withdrawn asks to be reconnected here and not when a post fails.
      const lapsed = aRes.filter(
        (a) => a.status === 'token_expiring' && a.has_refresh_token && !checked.current.has(a.id),
      );
      if (lapsed.length) {
        for (const a of lapsed) checked.current.add(a.id);
        await Promise.allSettled(lapsed.map((a) => api.refreshSocialAccount(a.id)));
        setAccounts(await api.listSocialAccounts());
      }
    } catch (err) {
      setProblem({ message: err instanceof Error ? err.message : 'Your social accounts could not be loaded.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    // Surface web OAuth redirect result if returning from provider callback.
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const oauth = params.get('social_oauth');
      const platform = params.get('platform');
      if (oauth === 'ok' && (!platform || isStudioSocialPlatform(platform))) {
        onNotify?.(`Connected ${platform || 'social'} account.`, 'success');
      } else if (oauth === 'error' && (!platform || isStudioSocialPlatform(platform))) {
        const message = params.get('error') || 'The account could not be connected. Please try again.';
        setProblem({ message, platform: (platform as SocialPlatformId) || undefined });
        onNotify?.(message, 'error');
      }
      if (oauth) {
        params.delete('social_oauth');
        params.delete('platform');
        params.delete('count');
        params.delete('error');
        const nextQs = params.toString();
        window.history.replaceState({}, '', `${window.location.pathname}${nextQs ? `?${nextQs}` : ''}`);
      }
    }
  }, [load, onNotify]);

  // People come back from the browser to this window: show what changed there.
  useEffect(() => {
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [load]);

  // Poll desktop-to-browser OAuth flow until completion/expiry.
  useEffect(() => {
    if (!pendingFlow) return;
    let cancelled = false;
    let asking = false;
    const { platform, label, reconnectId } = pendingFlow;
    const timer = window.setInterval(() => {
      if (asking) return;
      asking = true;
      void api
        .pollSocialOAuthFlow(pendingFlow.flowId, pendingFlow.pollToken)
        .then((res) => {
          if (cancelled || res.status === 'pending') return;
          setPendingFlow(null);
          void load();
          if (res.status === 'connected') {
            const names = res.connections.map((c) => c.display_name || c.username).join(', ');
            setProblem(null);
            onNotify?.(names ? `Connected ${names} on ${label}.` : `${label} connected.`, 'success');
          } else {
            const message = res.error || (res.status === 'expired'
              ? 'The sign-in took too long. Please try again.'
              : `${label} was not connected. Please try again.`);
            setProblem({ message, platform, reconnectId });
            onNotify?.(message, res.status === 'cancelled' ? 'info' : 'error');
          }
        })
        .catch((err) => {
          // A dropped request is not the end of the sign-in: only stop when the request is gone.
          if (cancelled || !(err instanceof api.ApiError) || err.status !== 404) return;
          setPendingFlow(null);
          setProblem({ message: `The ${label} sign-in has ended. Please try again.`, platform, reconnectId });
        })
        .finally(() => {
          asking = false;
        });
    }, 2000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [pendingFlow, load, onNotify]);

  const byPlatform = useMemo(() => {
    const map: Record<string, SocialAccount[]> = {};
    for (const a of accounts) {
      (map[a.platform] ||= []).push(a);
    }
    return map;
  }, [accounts]);

  const planCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of plans) map[p.platform] = (map[p.platform] || 0) + 1;
    return map;
  }, [plans]);

  async function handleConnect(platform: SocialPlatformStatus, reconnectId?: string) {
    if (platform.id === 'youtube' && !youtubePolicyAcknowledged) {
      setProblem({ message: 'Please review and acknowledge the YouTube data policy before connecting.', platform: platform.id, reconnectId });
      return;
    }
    setProblem(null);
    setBusyId(reconnectId ? `reconnect:${reconnectId}` : `connect:${platform.id}`);
    try {
      const res = await api.startSocialOAuth(platform.id, {
        desktop: isDesktop,
        return_to: '/studio?tool=socials',
        reconnect_connection_id: reconnectId,
      });
      if (res.flow_id && res.poll_token) {
        setPendingFlow({
          flowId: res.flow_id, pollToken: res.poll_token, platform: platform.id,
          label: platform.label, url: res.authorize_url, reconnectId,
        });
        await openInBrowser(res.authorize_url);
      } else {
        window.location.assign(res.authorize_url);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : `${platform.label} sign-in could not be opened.`;
      setProblem({ message: msg, platform: platform.id, reconnectId });
      onNotify?.(msg, 'error');
    } finally {
      setBusyId('');
    }
  }

  function retry() {
    const spec = meta?.platforms.find((p) => p.id === problem?.platform);
    const reconnectId = problem?.reconnectId;
    if (spec) void handleConnect(spec, reconnectId);
    else {
      setProblem(null);
      void load();
    }
  }

  async function handleRefresh(acct: SocialAccount) {
    setProblem(null);
    setBusyId(`refresh:${acct.id}`);
    try {
      await api.refreshSocialAccount(acct.id);
      await load();
      onNotify?.(`${acct.display_name || acct.username} is up to date.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'The account could not be refreshed.';
      setProblem({ message: msg });
      onNotify?.(msg, 'error');
      await load();
    } finally {
      setBusyId('');
    }
  }

  async function handleDisconnect(acct: SocialAccount) {
    setProblem(null);
    setBusyId(`disconnect:${acct.id}`);
    try {
      const res = await api.disconnectSocialAccount(acct.id);
      await load();
      onNotify?.(res.note || `Disconnected ${acct.display_name || acct.username}.`, 'info');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'The account could not be disconnected.';
      setProblem({ message: msg });
      onNotify?.(msg, 'error');
    } finally {
      setBusyId('');
    }
  }

  const latestPlan = plans[0];

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-white">
            <Link2 className="h-5 w-5 text-zinc-300" /> Social accounts
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            Sign in on the platform's own page to connect an account. You can connect more than one per platform.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-layer-2 px-3 py-2 text-xs text-zinc-200 hover:bg-layer-3"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
          <button
            type="button"
            onClick={() => onNavigate('calendar')}
            className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-canvas hover:bg-zinc-200"
          >
            <CalendarDays className="h-3.5 w-3.5" /> Open Calendar
          </button>
        </div>
      </div>

      {/* Encryption & Legacy Export Strip */}
      <div className="rounded-2xl border border-white/[0.08] bg-layer-1 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-300">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-emerald-300">
            <ShieldCheck className="h-4 w-4" />
            Your account access is stored encrypted
            {meta?.encryption ? ` (${meta.encryption.source === 'env' ? 'env key' : 'local keyfile'})` : ''}
          </span>
        </div>
        {latestPlan ? (
          <a
            href={api.publishingBundleUrl(latestPlan.id)}
            download
            className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-layer-3 px-3 py-1.5 font-medium text-white hover:bg-layer-4"
          >
            <Download className="h-3.5 w-3.5" /> Latest bundle
          </a>
        ) : null}
      </div>

      {pendingFlow ? (
        <div role="status" className="flex items-center justify-between gap-3 rounded-2xl border border-violet-500/35 bg-violet-500/10 px-4 py-3 text-xs text-violet-100">
          <span className="inline-flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Finish connecting {pendingFlow.label} in your browser. This page updates by itself.
          </span>
          <span className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={() => void openInBrowser(pendingFlow.url)}
              className="rounded-lg border border-white/15 px-2.5 py-1 text-[11px] hover:bg-white/[0.08]"
            >
              Open browser again
            </button>
            <button
              type="button"
              onClick={() => setPendingFlow(null)}
              className="rounded-lg border border-white/15 px-2.5 py-1 text-[11px] hover:bg-white/[0.08]"
            >
              Cancel
            </button>
          </span>
        </div>
      ) : null}

      {problem ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
        >
          <span>{problem.message}</span>
          <button
            type="button"
            disabled={Boolean(busyId)}
            onClick={retry}
            className="shrink-0 rounded-lg border border-rose-300/30 px-2.5 py-1 text-[11px] font-medium text-rose-50 hover:bg-white/[0.08] disabled:opacity-40"
          >
            Try again
          </button>
        </div>
      ) : null}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-xs text-zinc-400">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading platform integrations…
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {(meta?.platforms || []).map((platform) => {
            const list = byPlatform[platform.id] || [];
            const activeList = list.filter((a) => a.status !== 'disconnected');
            const isOpen = Boolean(expanded[platform.id]);
            const queuedCount = planCounts[platform.id] || 0;

            return (
              <div
                key={platform.id}
                className="flex flex-col rounded-2xl border border-white/[0.08] bg-layer-1 p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[15px] font-semibold text-white">{platform.label}</h3>
                      {platform.configured ? null : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] text-amber-200">
                          <AlertTriangle className="h-3 w-3" /> Connection unavailable
                        </span>
                      )}
                      {queuedCount > 0 ? (
                        <span className="rounded-full bg-white/[0.07] px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                          {queuedCount} legacy queued
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-zinc-400">{platform.notes || PLATFORM_SUMMARY[platform.id]}</p>
                  </div>

                  <button
                    type="button"
                    disabled={!platform.configured || Boolean(busyId) || pendingFlow?.platform === platform.id || (platform.id === 'youtube' && !youtubePolicyAcknowledged)}
                    onClick={() => void handleConnect(platform)}
                    className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-black hover:bg-zinc-200 disabled:opacity-40"
                    title={platform.configured ? `Connect ${platform.label} account` : 'Connection unavailable'}
                  >
                    {busyId === `connect:${platform.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
                    {activeList.length > 0 ? 'Add account' : 'Connect Account'}
                  </button>
                </div>

                {platform.id === 'youtube' && <label className="flex items-start gap-2 rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-xs leading-relaxed text-zinc-300">
                  <input type="checkbox" checked={youtubePolicyAcknowledged} onChange={(event) => setYoutubePolicyAcknowledged(event.target.checked)} className="mt-0.5 shrink-0" />
                  <span>I agree to the <a href="https://clipper.chaseros.eu/privacy#youtube" target="_blank" rel="noopener noreferrer" className="underline text-sky-300">CLIPEX YouTube data and privacy policy</a> and the <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener noreferrer" className="underline text-sky-300">YouTube Terms of Service</a> for this account connection. You can disconnect and remove stored YouTube data at any time.</span>
                </label>}
                {/* Connected Accounts List */}
                {list.length > 0 ? (
                  <div className="space-y-2">
                    {list.map((acct) => (
                      <div
                        key={acct.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-black/40 p-3"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          {acct.avatar_url ? (
                            <img src={acct.avatar_url} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover border border-white/10" />
                          ) : (
                            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/[0.08] font-mono text-[11px] uppercase text-zinc-200">
                              {platform.id.slice(0, 2)}
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-white">
                              {acct.display_name || acct.username}
                            </p>
                            <p className="truncate font-mono text-[10px] text-zinc-400">
                              {acct.username && acct.username !== acct.display_name ? `@${acct.username.replace(/^@/, '')} · ` : ''}{acct.account_type}
                            </p>
                            {acct.last_error ? (
                              <p className="mt-0.5 truncate text-[10px] text-rose-300">{acct.last_error}</p>
                            ) : null}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${STATUS_BADGE[acct.status === 'token_expiring' && acct.has_refresh_token ? 'connected' : acct.status] || STATUS_BADGE.disconnected}`}>
                            {socialStatusLabel(acct)}
                          </span>
                          {meta?.operator && acct.status !== 'disconnected' && platform.supports_refresh ? (
                            <button
                              type="button"
                              disabled={busyId === `refresh:${acct.id}`}
                              onClick={() => void handleRefresh(acct)}
                              className="rounded-lg border border-white/10 px-2 py-1 text-[11px] text-zinc-300 hover:bg-white/[0.06]"
                              title="Refresh OAuth token"
                            >
                              {busyId === `refresh:${acct.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Refresh'}
                            </button>
                          ) : null}
                          {needsReconnect(acct) ? (
                            <button
                              type="button"
                              disabled={!platform.configured || Boolean(busyId) || (platform.id === 'youtube' && !youtubePolicyAcknowledged)}
                              onClick={() => void handleConnect(platform, acct.id)}
                              className="rounded-lg border border-white/10 px-2 py-1 text-[11px] text-zinc-200 hover:bg-white/[0.06] disabled:opacity-40"
                            >
                              Reconnect
                            </button>
                          ) : null}
                          {acct.status !== 'disconnected' ? (
                            <button
                              type="button"
                              disabled={busyId === `disconnect:${acct.id}`}
                              onClick={() => void handleDisconnect(acct)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[11px] text-rose-200 hover:bg-rose-500/20"
                            >
                              <Unplug className="h-3 w-3" /> Disconnect
                            </button>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-xl border border-dashed border-white/10 px-3 py-3 text-xs text-zinc-500">
                    No {platform.label} accounts connected.
                  </p>
                )}

                {/* Setup details: operators only */}
                {meta?.operator ? (
                <div className="border-t border-white/[0.06] pt-2.5 flex items-center justify-between gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setExpanded((prev) => ({ ...prev, [platform.id]: !isOpen }))}
                    className="inline-flex items-center gap-1 text-zinc-400 hover:text-zinc-200"
                  >
                    {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    API setup &amp; review requirements
                  </button>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => onNavigate('api')}
                      className="text-zinc-400 hover:text-white"
                    >
                      Webhook
                    </button>
                    <a
                      href={platform.docs_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-zinc-300 hover:text-white"
                    >
                      Docs <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
                ) : null}

                {meta?.operator && isOpen ? (
                  <div className="rounded-xl border border-white/[0.06] bg-black/50 p-3 space-y-2 text-[11px] text-zinc-300">
                    <div>
                      <span className="text-zinc-500">Required env vars: </span>
                      <code className="font-mono text-zinc-200">{(platform.required_env || []).join(', ')}</code>
                    </div>
                    {platform.missing_env?.length ? (
                      <div className="text-amber-300">
                        Missing: <code className="font-mono">{platform.missing_env.join(', ')}</code>
                      </div>
                    ) : null}
                    <div>
                      <span className="text-zinc-500">Redirect URI: </span>
                      <code className="font-mono text-zinc-200 break-all">{platform.redirect_uri}</code>
                      {meta?.redirect_uri_ephemeral ? (
                        <span className="ml-2 text-amber-300">
                          (temporary fallback port — set <code className="font-mono">CLIPPER_SOCIAL_REDIRECT_BASE</code>)
                        </span>
                      ) : meta?.redirect_base_source === 'stable_desktop_port' ? (
                        <span className="ml-2 text-emerald-300">(stable desktop port)</span>
                      ) : meta?.redirect_base_source === 'env' ? (
                        <span className="ml-2 text-emerald-300">(fixed via CLIPPER_SOCIAL_REDIRECT_BASE)</span>
                      ) : null}
                    </div>
                    {meta?.desktop_env_path ? (
                      <div>
                        <span className="text-zinc-500">Desktop config file: </span>
                        <code className="font-mono text-zinc-300 break-all">{meta.desktop_env_path}</code>
                        {meta.desktop_env_loaded?.length ? (
                          <span className="ml-2 text-emerald-300">(loaded)</span>
                        ) : null}
                      </div>
                    ) : null}
                    <div>
                      <span className="text-zinc-500">Scopes: </span>
                      <span className="font-mono text-zinc-300">{(platform.scopes || []).join(', ')}</span>
                    </div>
                    <div>
                      <span className="text-zinc-500">Access / pricing: </span>
                      <span>{platform.api_tier}</span>
                    </div>
                    <div>
                      <span className="text-zinc-500">Review / audit: </span>
                      <span>{platform.review_requirements}</span>
                    </div>
                    {platform.requires_public_media_url && !platform.public_media_ready ? (
                      <div className="text-amber-200">
                        Requires public HTTPS video hosting (configure R2 or HTTPS <code className="font-mono">CLIPPER_PUBLIC_URL</code>).
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
