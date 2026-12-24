import { useMemo } from 'react';
import {
  Activity,
  ArrowRight,
  BarChart2,
  CalendarDays,
  Download,
  Film,
  FlaskConical,
  ImageIcon,
  Languages,
  LayoutGrid,
  Link2,
  Play,
  Plug,
  Search,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type { ProducerTabId, StudioView } from '../components/StudioSidebar';
import * as api from '../lib/api';
import { formatClock, shortId } from '../lib/format';
import type { Account, Capabilities, ProjectSummary, PublishingPlan } from '../lib/types';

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
      title: 'Inspiration Gallery',
      desc: 'Browse workspace presets and clone winning caption and aspect-ratio setups to your Brand Kit.',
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
          <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-[#1a1a1e] px-2.5 py-0.5 text-[11px] text-zinc-300">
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
          className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-[#10121a] hover:bg-zinc-200"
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
              className="group flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#151518] p-6 text-left transition-colors hover:border-white/20 hover:bg-[#1b1b1f]"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="grid h-10 w-10 place-items-center rounded-xl border border-white/[0.08] bg-[#222226] text-white">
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
          className="rounded-lg bg-white px-4 py-2 text-xs font-semibold text-[#10121a] hover:bg-zinc-200"
        >
          New project
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-white/[0.08] bg-[#151518] p-6">
          <p className="text-xs text-zinc-500">Total projects</p>
          <p className="mt-2 text-2xl font-bold text-white">{projects.length}</p>
          <p className="mt-1 text-[11px] text-zinc-500">{stats.completed.length} completed</p>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#151518] p-6">
          <p className="text-xs text-zinc-500">Clips generated</p>
          <p className="mt-2 text-2xl font-bold text-white">{stats.totalClips}</p>
          <p className="mt-1 text-[11px] text-zinc-500">
            {stats.totalMinutes > 0 ? `${stats.totalMinutes}m source video` : 'Ready to clip'}
          </p>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#151518] p-6">
          <p className="text-xs text-zinc-500">Scheduled posts</p>
          <p className="mt-2 text-2xl font-bold text-white">{plans.length}</p>
          <p className="mt-1 text-[11px] text-zinc-500">
            {plans.filter((p) => p.status === 'planned').length} queued
          </p>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#151518] p-6">
          <p className="text-xs text-zinc-500">Credits remaining</p>
          <p className="mt-2 text-2xl font-bold text-orange-400">{account ? account.remaining.toLocaleString() : '—'}</p>
          <p className="mt-1 text-[11px] text-zinc-500 capitalize">
            {account ? `${account.plan} plan` : 'Sign in to track'}
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Platform Breakdown */}
        <section className="lg:col-span-5 rounded-2xl border border-white/[0.08] bg-[#151518] p-6 space-y-4">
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
        <section className="lg:col-span-7 rounded-2xl border border-white/[0.08] bg-[#151518] p-6 space-y-4">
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
                      className="inline-flex items-center gap-1 rounded-lg bg-[#232328] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#2f2f36]"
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
    </div>
  );
}

const SOCIAL_PLATFORMS = [
  { id: 'youtube', label: 'YouTube Shorts', detail: '9:16 vertical up to 4K + FCPXML & SRT export' },
  { id: 'tiktok', label: 'TikTok', detail: 'Animated captions + safe-zone overlay check' },
  { id: 'instagram', label: 'Instagram Reels', detail: '9:16 & 4:5 exports with Brand Kit logo' },
  { id: 'linkedin', label: 'LinkedIn', detail: '1:1 & 16:9 speaker-framed business clips' },
  { id: 'x', label: 'X', detail: 'Punchy hook cuts with downloadable .zip bundles' },
  { id: 'facebook', label: 'Facebook Reels', detail: 'Scheduled publishing bundles & webhook dispatch' },
] as const;

export function SocialAccountsView({
  plans,
  onNavigate,
}: {
  plans: PublishingPlan[];
  onNavigate: (view: StudioView, producerTab?: ProducerTabId) => void;
}) {
  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of plans) {
      map[p.platform] = (map[p.platform] || 0) + 1;
    }
    return map;
  }, [plans]);

  const latestPlan = plans[0];

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-white">
            <Link2 className="h-5 w-5 text-zinc-300" /> Social accounts
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            Prepare ready-to-post bundles for every channel or automate delivery through HMAC webhooks.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigate('api')}
            className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#232328] px-4 py-2 text-xs font-medium text-white hover:bg-[#2e2e35]"
          >
            <Plug className="h-3.5 w-3.5" /> Webhook setup
          </button>
          <button
            type="button"
            onClick={() => onNavigate('calendar')}
            className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-[#10121a] hover:bg-zinc-200"
          >
            <CalendarDays className="h-3.5 w-3.5" /> Open Calendar
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-white/[0.08] bg-[#151518] p-4 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-300">
        <span>
          Direct social OAuth is optional in local mode. Every scheduled post exports a ready-to-post <strong>.zip bundle</strong> (MP4, SRT, caption JSON) and supports webhook dispatch.
        </span>
        {latestPlan ? (
          <a
            href={api.publishingBundleUrl(latestPlan.id)}
            download
            className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-[#232328] px-3 py-1.5 font-medium text-white hover:bg-[#2f2f36]"
          >
            <Download className="h-3.5 w-3.5" /> Latest bundle
          </a>
        ) : null}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {SOCIAL_PLATFORMS.map((platform) => {
          const scheduled = counts[platform.id] || 0;
          return (
            <div
              key={platform.id}
              className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#151518] p-6 space-y-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[15px] font-semibold text-white">{platform.label}</h3>
                  <span className="rounded-full bg-white/[0.07] px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                    {scheduled} queued
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">{platform.detail}</p>
              </div>
              <div className="flex items-center gap-2 border-t border-white/[0.06] pt-3">
                <button
                  type="button"
                  onClick={() => onNavigate('calendar')}
                  className="flex-1 rounded-lg bg-[#232328] py-2 text-xs font-medium text-white hover:bg-[#2f2f36]"
                >
                  Schedule post
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('api')}
                  className="rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-300 hover:bg-white/[0.05] hover:text-white"
                >
                  Webhook
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
