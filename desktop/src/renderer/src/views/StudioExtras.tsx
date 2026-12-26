import { isFreeMode } from '../lib/freeMode';
import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BarChart2,
  Film,
  FlaskConical,
  ImageIcon,
  Languages,
  LayoutGrid,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type { ProducerTabId, StudioView } from '../components/StudioSidebar';
import * as api from '../lib/api';
import { formatClock, shortId } from '../lib/format';
import type { Account, Capabilities, ProjectSummary, PublishingPlan, SocialAnalyticsSummary } from '../lib/types';

export function LabsHubView({
  caps,
  isAdmin = false,
  onNavigate,
}: {
  caps: Capabilities | null;
  isAdmin?: boolean;
  onNavigate: (view: StudioView, producerTab?: ProducerTabId) => void;
}) {
  const videoGenReady = Boolean(caps?.video_gen?.ready || caps?.features?.ai_video_gen);
  const nvencReady = Boolean(caps?.nvenc?.available);
  const whisperReady = Boolean(caps?.faster_whisper?.available);

  const tools: Array<{
    id: string;
    title: string;
    desc: string;
    badge?: string;
    icon: typeof Sparkles;
    view: StudioView;
    tab?: ProducerTabId;
    meta: string;
  }> = [
    {
      id: 'openmotion',
      title: 'OpenMotion Auto-Edit',
      desc: 'Apply branded intros, lower-thirds, kinetic captions, waveforms, and 9:16 motion graphics with reference-video styling.',
      badge: 'New',
      icon: Wand2,
      view: 'openmotion',
      meta: 'Apache-2.0 · $0/render',
    },
    {
      id: 'videogen',
      title: 'AI Video Gen',
      desc: 'Generate stylized 2–5 second transitions, text-to-video, and image-to-video beats using LTX-Video 2B.',
      badge: 'New',
      icon: Sparkles,
      view: 'videogen',
      meta: videoGenReady ? 'Ready' : 'On-demand',
    },
    {
      id: 'producer',
      title: 'AI Producer',
      desc: 'Direct multi-clip cuts, apply reference styles, and pin revisions in one structured workspace.',
      icon: Wand2,
      view: 'producer',
      tab: 'produce',
      meta: 'Multi-clip workflow',
    },
    {
      id: 'clipanything',
      title: 'ClipAnything Search',
      desc: 'Search spoken transcript moments and visual cues across every project using FTS5 catalog indexing.',
      icon: Search,
      view: 'producer',
      tab: 'search',
      meta: 'Visual + speech',
    },
    {
      id: 'dubbing',
      title: 'AI Video Dubbing',
      desc: 'Create multilingual dubbed voice tracks offline with automatic original audio ducking.',
      badge: 'Beta',
      icon: Languages,
      view: 'producer',
      tab: 'dubbing',
      meta: 'Offline TTS engine',
    },
    {
      id: 'thumbnails',
      title: 'AI Thumbnails & Captions',
      desc: 'Generate 16:9, 9:16, and 1:1 covers plus animated SRT/VTT captions and speech enhancement.',
      icon: ImageIcon,
      view: 'producer',
      tab: 'thumbnails',
      meta: 'Covers & subtitles',
    },
    {
      id: 'gallery',
      title: 'Clip templates',
      desc: 'Caption and layout looks you can use on a clip in one click, or for every new clip.',
      icon: LayoutGrid,
      view: 'gallery',
      meta: 'Reusable templates',
    },
    {
      id: 'engines',
      title: 'Local AI Engines',
      desc: 'Inspect CUDA, NVENC hardware encoding, Faster-Whisper, InsightFace, and FFmpeg readiness.',
      icon: Activity,
      view: 'engines',
      meta: `${nvencReady ? 'NVENC' : 'CPU'} · ${whisperReady ? 'Whisper ready' : 'Whisper check'}`,
    },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-layer-2 px-2.5 py-0.5 text-[11px] text-zinc-300">
            <FlaskConical className="h-3 w-3 text-orange-400" /> Experimental &amp; local AI suite
          </div>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-white">CLIPEX Labs</h2>
          <p className="mt-1 text-sm text-zinc-400">
            {isAdmin ? 'Launch specialized AI video tools, manage templates, and inspect local GPU engines.' : 'Launch specialized AI video tools and manage workspace templates.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('videogen')}
          className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-canvas hover:bg-zinc-200"
        >
          <Sparkles className="h-3.5 w-3.5" /> Open AI Video Gen
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {tools.filter((tool) => isAdmin || tool.id !== 'engines').map((tool) => {
          const Icon = tool.icon;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => onNavigate(tool.view, tool.tab)}
              className="group flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-layer-1 p-6 text-left transition-colors hover:border-white/20 hover:bg-layer-2"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="grid h-10 w-10 place-items-center rounded-xl border border-white/[0.08] bg-layer-3 text-white">
                    <Icon className="h-4.5 w-4.5" />
                  </span>
                  {tool.badge ? (
                    <span className="text-[11px] font-semibold text-orange-400">{tool.badge}</span>
                  ) : null}
                </div>
                <h3 className="mt-4 text-[15px] font-semibold text-white">{tool.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">{tool.desc}</p>
              </div>
              <div className="mt-6 flex items-center justify-between border-t border-white/[0.06] pt-3 text-[11px]">
                <span className="font-mono text-zinc-500">{tool.meta}</span>
                <span className="inline-flex items-center gap-1 font-medium text-zinc-200 group-hover:text-white">
                  Launch <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function AnalyticsView({
  projects,
  plans,
  account,
  onOpenResults,
  onEdit,
  onNewImport,
}: {
  projects: ProjectSummary[];
  plans: PublishingPlan[];
  account: Account | null;
  onOpenResults: (id: string) => void;
  onEdit: (id: string) => void;
  onNewImport: () => void;
}) {
  const [socialStats, setSocialStats] = useState<SocialAnalyticsSummary | null>(null);
  const tiktokStats = socialStats?.by_platform.tiktok;
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    void api.getSocialAnalytics().then(setSocialStats).catch(() => undefined);
  }, []);

  async function refreshSocialMetrics() {
    setSyncing(true);
    try {
      const current = await api.getSocialAnalytics();
      await Promise.all(
        (current.recent_published || []).slice(0, 10).map((post) =>
          api.syncSocialPostAnalytics(post.id).catch(() => null),
        ),
      );
      setSocialStats(await api.getSocialAnalytics());
    } finally {
      setSyncing(false);
    }
  }

  const stats = useMemo(() => {
    const completed = projects.filter((p) => p.status === 'complete');
    const totalClips = projects.reduce((sum, p) => sum + (p.meta?.clip_count ?? 0), 0);
    const totalSeconds = projects.reduce((sum, p) => sum + (p.meta?.source?.duration ?? 0), 0);
    const byPlatform = new Map<string, number>();
    for (const plan of plans) {
      byPlatform.set(plan.platform, (byPlatform.get(plan.platform) || 0) + 1);
    }
    const platformRows = Array.from(byPlatform.entries()).sort((a, b) => b[1] - a[1]);
    return {
      completed,
      totalClips,
      totalMinutes: Math.round(totalSeconds / 60),
      platformRows,
    };
  }, [projects, plans]);

  const maxPlatformCount = stats.platformRows[0]?.[1] || 1;

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-white">
            <BarChart2 className="h-5 w-5 text-zinc-300" /> Analytics
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            Live output metrics calculated from your local projects and publishing queue.
          </p>
        </div>
        <button
          type="button"
          onClick={onNewImport}
          className="rounded-lg bg-white px-4 py-2 text-xs font-semibold text-canvas hover:bg-zinc-200"
        >
          New project
        </button>
      </div>

      {/* KPI Cards */}
      <div className={`grid grid-cols-2 ${isFreeMode(account) ? 'lg:grid-cols-3' : 'lg:grid-cols-4'} gap-4`}>
        <div className="rounded-2xl border border-white/[0.08] bg-layer-1 p-6">
          <p className="text-xs text-zinc-500">Total projects</p>
          <p className="mt-2 text-2xl font-bold text-white">{projects.length}</p>
          <p className="mt-1 text-[11px] text-zinc-500">{stats.completed.length} completed</p>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-layer-1 p-6">
          <p className="text-xs text-zinc-500">Clips generated</p>
          <p className="mt-2 text-2xl font-bold text-white">{stats.totalClips}</p>
          <p className="mt-1 text-[11px] text-zinc-500">
            {stats.totalMinutes > 0 ? `${stats.totalMinutes}m source video` : 'Ready to clip'}
          </p>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-layer-1 p-6">
          <p className="text-xs text-zinc-500">Scheduled posts</p>
          <p className="mt-2 text-2xl font-bold text-white">{plans.length}</p>
          <p className="mt-1 text-[11px] text-zinc-500">
            {plans.filter((p) => p.status === 'planned').length} queued
          </p>
        </div>
        {!isFreeMode(account) ? <div className="rounded-2xl border border-white/[0.08] bg-layer-1 p-6">
          <p className="text-xs text-zinc-500">Credits remaining</p>
          <p className="mt-2 text-2xl font-bold text-orange-400">{account ? account.remaining.toLocaleString() : '—'}</p>
          <p className="mt-1 text-[11px] text-zinc-500 capitalize">
            {account ? `${account.plan} plan` : 'Sign in to track'}
          </p>
        </div> : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Platform Breakdown */}
        <section className="lg:col-span-5 rounded-2xl border border-white/[0.08] bg-layer-1 p-6 space-y-4">
          <h3 className="text-sm font-semibold text-white">Scheduled by platform</h3>
          {stats.platformRows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 py-10 text-center text-xs text-zinc-500">
              No scheduled posts yet. Queue a clip from Calendar to see distribution.
            </div>
          ) : (
            <div className="space-y-3">
              {stats.platformRows.map(([platform, count]) => (
                <div key={platform} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="capitalize text-zinc-200">{platform}</span>
                    <span className="font-mono text-zinc-400">{count}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/[0.06]">
                    <div
                      className="h-full rounded-full bg-white transition-all"
                      style={{ width: `${Math.round((count / maxPlatformCount) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recent Completed Projects */}
        <section className="lg:col-span-7 rounded-2xl border border-white/[0.08] bg-layer-1 p-6 space-y-4">
          <h3 className="text-sm font-semibold text-white">Completed projects</h3>
          {stats.completed.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 py-10 text-center space-y-2">
              <Film className="mx-auto h-6 w-6 text-zinc-500" />
              <p className="text-xs text-zinc-500">Process a video to start tracking clips and duration.</p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {stats.completed.slice(0, 6).map((project) => (
                <div key={project.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                  <button
                    type="button"
                    onClick={() => onOpenResults(project.id)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <img
                      src={`/projects/${project.id}/poster`}
                      alt=""
                      className="h-10 w-16 shrink-0 rounded-lg border border-white/10 bg-black object-cover"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-white">
                        {project.title || `Project ${shortId(project.id)}`}
                      </p>
                      <p className="font-mono text-[11px] text-zinc-500">
                        {project.meta?.clip_count ?? 0} clips
                        {project.meta?.source?.duration ? ` · ${formatClock(project.meta.source.duration)}` : ''}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenResults(project.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-layer-3 px-3 py-1.5 text-xs font-medium text-white hover:bg-layer-4"
                    >
                      <Play className="h-3 w-3" /> Clips
                    </button>
                    <button
                      type="button"
                      onClick={() => onEdit(project.id)}
                      className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/[0.05] hover:text-white"
                    >
                      Edit
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Live Social Post Analytics */}
      <section className="rounded-2xl border border-white/[0.08] bg-layer-1 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white">Published Social Performance</h3>
            <p className="text-[11px] text-zinc-500">
              YouTube counts are shown per video as reported by YouTube. CLIPEX does not combine them with other platforms or predict performance.
            </p>
          </div>
          <button
            type="button"
            disabled={syncing}
            onClick={() => void refreshSocialMetrics()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-layer-3 px-3 py-1.5 text-xs text-white hover:bg-layer-4 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing…' : 'Sync metrics'}
          </button>
        </div>
        <div className="rounded-xl border border-white/[0.07] bg-black/35 p-3 text-xs">
          <span className="text-zinc-400">CLIPEX publishing history: </span><strong className="text-white">{socialStats?.totals.published ?? 0} completed posts</strong>
        </div>
        {tiktokStats ? <div className="rounded-xl border border-white/[0.07] bg-black/35 p-3 text-xs space-y-2"><p className="font-semibold text-white">TikTok performance</p><p className="text-zinc-400">Analytics depend on provider access.</p><div className="flex flex-wrap gap-4">{(['views','likes','comments','shares'] as const).map(key=><span key={key} className="capitalize">{key}: <strong className="text-white">{tiktokStats[key].toLocaleString()}</strong></span>)}</div></div> : null}
        {socialStats?.recent_published.filter(post=>post.platform==='youtube').map(post=>(
          <div key={post.id} className="rounded-xl border border-white/[0.07] bg-black/35 p-3 space-y-2 text-xs">
            <p className="text-white font-semibold">YouTube · {post.title || 'Published clip'}</p>
            {post.analytics?.supported && post.remote_post_id ? (
              <><p className="text-zinc-400">Source: YouTube · Last retrieved {post.analytics_fetched_at ? new Date(post.analytics_fetched_at).toLocaleString() : 'unknown'}</p>
              <div className="flex flex-wrap gap-4">{(['views','likes','comments'] as const).map(key=><span key={key} className="capitalize">{key}: <strong className="text-white">{post.analytics?.[key]?.toLocaleString() ?? 'Not available'}</strong></span>)}</div></>
            ):<p className="text-zinc-400">YouTube counts unavailable. {post.remote_post_id ? 'Sync metrics to retrieve current counts.' : 'The stored YouTube link has been removed; your original project is unaffected.'}</p>}
          </div>
        ))}
      </section>
    </div>
  );
}

export { SocialAccountsView } from './SocialAccountsView';
