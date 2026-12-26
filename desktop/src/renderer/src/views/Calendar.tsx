import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Globe,
  RefreshCw,
  RotateCcw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { SocialPublishModal } from '../components/SocialPublishModal';
import { hasYouTubeAudience } from '../lib/youtubeCompliance';
import { YouTubePublishNotice } from '../components/YouTubePublishNotice';
import * as api from '../lib/api';
import { isStudioSocialPlatform } from '../lib/studioSocialPlatforms';
import { shortId } from '../lib/format';
import type { ProjectSummary, PublishingPlan, SocialPost } from '../lib/types';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const PLATFORM_META: Record<string, { label: string; pill: string }> = {
  youtube: { label: 'YouTube Shorts', pill: 'bg-rose-500/20 text-rose-200 border-rose-500/35' },
  tiktok: { label: 'TikTok', pill: 'bg-cyan-400/15 text-cyan-200 border-cyan-400/35' },
  instagram: { label: 'Instagram Reels', pill: 'bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-500/35' },
  linkedin: { label: 'LinkedIn', pill: 'bg-sky-500/20 text-sky-200 border-sky-500/35' },
  x: { label: 'X', pill: 'bg-zinc-400/15 text-zinc-100 border-zinc-400/35' },
  facebook: { label: 'Facebook', pill: 'bg-blue-500/20 text-blue-200 border-blue-500/35' },
};

const POST_STATUS_BADGE: Record<string, string> = {
  draft: 'bg-zinc-500/20 text-zinc-200 border-zinc-500/35',
  needs_audience: 'bg-amber-500/20 text-amber-200 border-amber-500/35',
  scheduled: 'bg-sky-500/20 text-sky-200 border-sky-500/35',
  publishing: 'bg-amber-500/20 text-amber-200 border-amber-500/35',
  published: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/35',
  failed: 'bg-rose-500/20 text-rose-200 border-rose-500/35',
  cancelled: 'bg-zinc-700/30 text-zinc-400 border-white/10',
};

function defaultTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

const TIMEZONES: string[] = (() => {
  const local = defaultTimeZone();
  try {
    const list = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone');
    if (Array.isArray(list) && list.length) return Array.from(new Set([local, 'UTC', ...list]));
  } catch {
    /* ignore */
  }
  return Array.from(new Set([local, 'UTC', 'America/New_York', 'America/Los_Angeles', 'Europe/London', 'Europe/Madrid', 'Asia/Tokyo']));
})();

function dayKeyInTz(iso: string, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date(iso));
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    return `${map.year}-${map.month}-${map.day}`;
  } catch {
    return new Date(iso).toISOString().slice(0, 10);
  }
}

function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function formatInTz(iso: string | null, timeZone: string): string {
  if (!iso) return 'Unscheduled draft';
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone,
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function mondayIndex(date: Date): number {
  return (date.getDay() + 6) % 7;
}

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function CalendarView({
  plans,
  projects,
  onRefresh,
  onOpen,
  onNotify,
}: {
  plans: PublishingPlan[];
  projects: ProjectSummary[];
  onRefresh: () => Promise<void>;
  onOpen: (id: string) => void;
  onNotify?: (message: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [cursor, setCursor] = useState(() => startOfMonth(new Date()));
  const [timeZone, setTimeZone] = useState<string>(defaultTimeZone);
  const [socialPosts, setSocialPosts] = useState<SocialPost[]>([]);
  const [selected, setSelected] = useState<PublishingPlan | null>(null);
  const [selectedPost, setSelectedPost] = useState<SocialPost | null>(null);
  const [repairAudience, setRepairAudience] = useState<boolean | null>(null);
  const [reviewedYouTubePost, setReviewedYouTubePost] = useState(false);
  useEffect(() => {
    setRepairAudience(null);
    setReviewedYouTubePost(false);
  }, [selectedPost?.id, selectedPost?.status]);
  const [projectId, setProjectId] = useState(projects.find((p) => p.status === 'complete')?.id || '');
  const [clip, setClip] = useState(1);
  const [platform, setPlatform] = useState('youtube');
  const [caption, setCaption] = useState('');
  const [when, setWhen] = useState('');
  const [error, setError] = useState('');
  const [youtubeSchedule, setYoutubeSchedule] = useState(false);
  const [postBusy, setPostBusy] = useState('');

  const loadSocialPosts = useCallback(async () => {
    try {
      setSocialPosts(await api.listSocialPosts());
    } catch {
      /* offline or signed out */
    }
  }, []);

  useEffect(() => {
    void loadSocialPosts();
  }, [loadSocialPosts]);

  const today = useMemo(() => new Date(), []);

  const cells = useMemo(() => {
    const first = startOfMonth(cursor);
    const pad = mondayIndex(first);
    const days = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
    const items: Array<{ date: Date | null }> = [];
    for (let i = 0; i < pad; i += 1) items.push({ date: null });
    for (let day = 1; day <= days; day += 1) items.push({ date: new Date(cursor.getFullYear(), cursor.getMonth(), day) });
    while (items.length % 7) items.push({ date: null });
    return items;
  }, [cursor]);

  const upcomingPlans = useMemo(() => {
    return plans
      .slice()
      .sort((a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime())
      .slice(0, 6);
  }, [plans]);

  function plansOn(date: Date): PublishingPlan[] {
    const key = localDateKey(date);
    return plans.filter((plan) => dayKeyInTz(plan.scheduled_at, timeZone) === key);
  }

  function postsOn(date: Date): SocialPost[] {
    const key = localDateKey(date);
    return socialPosts.filter((post) => {
      const ref = post.published_at || post.scheduled_at;
      return ref ? dayKeyInTz(ref, timeZone) === key : false;
    });
  }

  async function refreshAll() {
    await Promise.all([onRefresh(), loadSocialPosts()]);
  }

  async function schedule() {
    setError('');
    if (!projectId || !when) {
      setError('Choose a completed project and a future date/time.');
      return;
    }
    if (platform === 'youtube') {
      setYoutubeSchedule(true);
      return;
    }
    try {
      await api.createPlan(projectId, clip, {
        platform,
        caption: caption.trim(),
        scheduled_at: new Date(when).toISOString(),
      });
      await onRefresh();
      setCaption('');
      onNotify?.('Post added to Content Calendar.', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save plan');
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-bold text-white">
            <CalendarDays className="h-5 w-5 text-violet-400" />
            {cursor.toLocaleString(undefined, { month: 'long', year: 'numeric' })}
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            Track direct social publishes, scheduled queues, retries, and legacy export bundles in any timezone.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-layer-1 px-2.5 py-1.5 text-xs text-zinc-300">
            <Globe className="h-3.5 w-3.5 text-zinc-400" />
            <select
              value={timeZone}
              onChange={(e) => setTimeZone(e.target.value)}
              className="bg-transparent text-xs text-zinc-200 outline-none"
              aria-label="Calendar timezone"
            >
              {TIMEZONES.map((tz) => (
                <option key={tz} value={tz} className="bg-layer-1">{tz}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => void refreshAll()}
            className="grid h-8 w-8 place-items-center rounded-xl border border-white/10 bg-layer-1 text-zinc-300 hover:bg-white/[0.06]"
            aria-label="Refresh calendar"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
            className="grid h-8 w-8 place-items-center rounded-xl border border-white/10 bg-layer-1 text-zinc-300 hover:bg-white/[0.06]"
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setCursor(startOfMonth(new Date()))}
            className="rounded-xl border border-white/10 bg-layer-1 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/[0.06]"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
            className="grid h-8 w-8 place-items-center rounded-xl border border-white/10 bg-layer-1 text-zinc-300 hover:bg-white/[0.06]"
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Monthly Calendar */}
        <section className="xl:col-span-8 space-y-2">
          <div className="grid grid-cols-7 gap-2 px-1 font-mono text-[10px] uppercase tracking-[0.12em] text-zinc-500">
            {DAYS.map((day) => (
              <div key={day}>{day}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-2">
            {cells.map((cell, index) => {
              const isToday = cell.date ? isSameDay(cell.date, today) : false;
              const dayPlans = cell.date ? plansOn(cell.date) : [];
              return (
                <div
                  key={index}
                  className={`min-h-[96px] rounded-2xl border p-2 transition-colors ${
                    !cell.date
                      ? 'border-transparent bg-transparent'
                      : isToday
                        ? 'border-violet-400/50 bg-violet-500/[0.08]'
                        : 'border-white/[0.07] bg-layer-1'
                  }`}
                >
                  {cell.date ? (
                    <span
                      className={`inline-flex h-5 w-5 items-center justify-center rounded-full font-mono text-[10px] ${
                        isToday ? 'bg-violet-500 font-bold text-white' : 'text-zinc-400'
                      }`}
                    >
                      {cell.date.getDate()}
                    </span>
                  ) : null}
                  <div className="mt-1.5 space-y-1">
                    {cell.date
                      ? postsOn(cell.date).map((post) => {
                          const meta = PLATFORM_META[post.platform] || {
                            label: post.platform,
                            pill: 'bg-white/10 text-zinc-200 border-white/15',
                          };
                          return (
                            <button
                              key={`sp-${post.id}`}
                              type="button"
                              onClick={() => {
                                setSelectedPost(post);
                                void api.getSocialPost(post.id).then(setSelectedPost).catch(() => undefined);
                              }}
                              className={`flex w-full items-center justify-between gap-1 truncate rounded-lg border px-1.5 py-1 text-left text-[10px] font-medium ${meta.pill}`}
                            >
                              <span className="truncate">{meta.label}</span>
                              <span className="shrink-0 font-mono text-[8px] opacity-80">{post.status}</span>
                            </button>
                          );
                        })
                      : null}
                    {dayPlans.map((plan) => {
                      const meta = PLATFORM_META[plan.platform] || {
                        label: plan.platform,
                        pill: 'bg-white/10 text-zinc-200 border-white/15',
                      };
                      return (
                        <button
                          key={plan.id}
                          type="button"
                          onClick={() => setSelected(plan)}
                          className={`w-full truncate rounded-lg border border-dashed px-1.5 py-1 text-left text-[10px] font-medium ${meta.pill}`}
                        >
                          {meta.label} · zip
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right Queue & Quick Schedule Sidebar */}
        <aside className="xl:col-span-4 space-y-4">
          <div className="rounded-2xl border border-white/[0.08] bg-layer-1 p-4 space-y-3 text-xs">
            <h3 className="text-sm font-semibold text-white">Quick Schedule</h3>
            <select
              className="w-full rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-white"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
            >
              <option value="">Completed project…</option>
              {projects
                .filter((p) => p.status === 'complete')
                .map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.title || shortId(project.id)}
                  </option>
                ))}
            </select>
            <div className="grid grid-cols-3 gap-2">
              <input
                className="rounded-xl border border-white/10 bg-black/60 px-2.5 py-2 text-white"
                type="number"
                min={1}
                value={clip}
                onChange={(e) => setClip(Number(e.target.value))}
                placeholder="Clip #"
              />
              <select
                className="col-span-2 rounded-xl border border-white/10 bg-black/60 px-2.5 py-2 text-white"
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
              >
                {Object.entries(PLATFORM_META).filter(([id]) => isStudioSocialPlatform(id)).map(([id, meta]) => (
                  <option key={id} value={id}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </div>
            <input
              className="w-full rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-white"
              type="datetime-local"
              value={when}
              onChange={(e) => setWhen(e.target.value)}
            />
            <textarea
              rows={2}
              className="w-full rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-white placeholder:text-zinc-500"
              placeholder="Caption & hashtags…"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
            />
            {error ? <p className="text-[11px] text-rose-400">{error}</p> : null}
            <button
              type="button"
              onClick={() => void schedule()}
              className="studio-cta w-full rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 py-2 font-semibold text-white hover:opacity-95"
            >
              Add to Queue
            </button>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-layer-1 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Direct Publishing Queue</h3>
              <span className="font-mono text-[10px] text-zinc-500">{socialPosts.length} posts</span>
            </div>
            {socialPosts.length === 0 ? (
              <p className="py-3 text-center text-xs text-zinc-500">No direct social posts yet. Use Publish inside the Editor.</p>
            ) : (
              <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                {socialPosts.slice(0, 12).map((post) => {
                  const meta = PLATFORM_META[post.platform] || {
                    label: post.platform,
                    pill: 'bg-white/10 text-zinc-200 border-white/15',
                  };
                  return (
                    <button
                      key={post.id}
                      type="button"
                      onClick={() => {
                        setSelectedPost(post);
                        void api.getSocialPost(post.id).then(setSelectedPost).catch(() => undefined);
                      }}
                      className="w-full rounded-xl border border-white/[0.06] bg-black/40 p-2.5 text-left hover:border-violet-400/40"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${meta.pill}`}>
                          {meta.label}
                        </span>
                        <span className={`rounded-full border px-2 py-0.5 font-mono text-[9px] ${POST_STATUS_BADGE[post.status] || POST_STATUS_BADGE.draft}`}>
                          {post.status}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-1 text-xs text-zinc-200">
                        {post.title || post.caption || `Clip #${post.clip_index}`}
                      </p>
                      <p className="mt-0.5 font-mono text-[9px] text-zinc-500">
                        {formatInTz(post.published_at || post.scheduled_at, timeZone)}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-layer-1 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Export Bundle Queue</h3>
              <span className="font-mono text-[10px] text-zinc-500">{plans.length} total</span>
            </div>
            {upcomingPlans.length === 0 ? (
              <p className="py-4 text-center text-xs text-zinc-500">No posts scheduled yet.</p>
            ) : (
              <div className="space-y-2">
                {upcomingPlans.map((plan) => {
                  const meta = PLATFORM_META[plan.platform] || {
                    label: plan.platform,
                    pill: 'bg-white/10 text-zinc-200 border-white/15',
                  };
                  return (
                    <button
                      key={plan.id}
                      type="button"
                      onClick={() => setSelected(plan)}
                      className="w-full rounded-xl border border-white/[0.06] bg-black/40 p-3 text-left hover:border-violet-400/40"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${meta.pill}`}>
                          {meta.label}
                        </span>
                        <span className="font-mono text-[10px] text-zinc-500">{plan.status}</span>
                      </div>
                      <p className="mt-1.5 line-clamp-1 text-xs text-zinc-200">
                        {plan.caption || `Clip #${plan.clip} · ${shortId(plan.project)}`}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Direct Social Post Detail Modal */}
      {selectedPost ? (
        <div
          className="studio-overlay fixed inset-0 z-50 grid place-items-center bg-black/70 px-4 backdrop-blur-sm"
          onClick={() => setSelectedPost(null)}
        >
          <div
            className="studio-dialog w-full max-w-lg rounded-2xl border border-white/12 bg-layer-1 p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono text-[10px] uppercase text-violet-300">
                  Clip #{selectedPost.clip_index} · {selectedPost.status} · attempts {selectedPost.attempts}/{selectedPost.max_attempts}
                </p>
                <h3 className="mt-0.5 text-lg font-semibold text-white">
                  {PLATFORM_META[selectedPost.platform]?.label || selectedPost.platform}
                  {selectedPost.account?.display_name ? ` · ${selectedPost.account.display_name}` : ''}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPost(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-white/[0.06] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {selectedPost.title ? (
              <p className="text-sm font-semibold text-white">{selectedPost.title}</p>
            ) : null}
            <p className="rounded-xl border border-white/[0.07] bg-black/45 p-3 text-xs text-zinc-200 leading-relaxed whitespace-pre-wrap">
              {selectedPost.caption || 'No caption saved.'}
              {selectedPost.hashtags?.length ? `\n\n${selectedPost.hashtags.join(' ')}` : ''}
            </p>
            <p className="font-mono text-[11px] text-zinc-500">
              {formatInTz(selectedPost.published_at || selectedPost.scheduled_at, timeZone)} ({timeZone})
            </p>

            {selectedPost.last_error ? (
              <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                {selectedPost.last_error}
              </p>
            ) : null}

            {selectedPost.analytics?.supported ? (
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 rounded-xl border border-white/[0.08] bg-black/40 p-3 text-center font-mono text-[10px]">
                <div><p className="text-zinc-500">Views</p><p className="text-sm text-white">{selectedPost.analytics.views ?? (selectedPost.platform==='youtube' ? 'N/A' : 0)}</p></div>
                <div><p className="text-zinc-500">Likes</p><p className="text-sm text-white">{selectedPost.analytics.likes ?? (selectedPost.platform==='youtube' ? 'N/A' : 0)}</p></div>
                <div><p className="text-zinc-500">Comments</p><p className="text-sm text-white">{selectedPost.analytics.comments ?? (selectedPost.platform==='youtube' ? 'N/A' : 0)}</p></div>
                {selectedPost.platform==='youtube' ? <p className="col-span-3 text-zinc-400">Source: YouTube · {selectedPost.analytics_fetched_at ? new Date(selectedPost.analytics_fetched_at).toLocaleString() : 'Last retrieval unknown'}</p> : <><div><p className="text-zinc-500">Shares</p><p className="text-sm text-white">{selectedPost.analytics.shares ?? 0}</p></div><div><p className="text-zinc-500">Saves</p><p className="text-sm text-white">{selectedPost.analytics.saves ?? 0}</p></div></>}
              </div>
            ) : null}

            {selectedPost.attempt_history?.length ? (
              <div className="space-y-1 max-h-28 overflow-y-auto text-[10px] font-mono text-zinc-400">
                {selectedPost.attempt_history.map((a) => (
                  <div key={a.id} className="flex justify-between gap-2 rounded-lg bg-black/35 px-2.5 py-1">
                    <span>#{a.attempt_number} · {a.status}</span>
                    <span className="truncate">{a.error || a.remote_id || a.finished_at}</span>
                  </div>
                ))}
              </div>
            ) : null}

            {selectedPost.platform === 'youtube' && selectedPost.status === 'needs_audience' && (
              <div className="space-y-2 rounded-xl border border-amber-400/25 p-3 text-xs">
                <p className="text-amber-200">Audience is required for this paused post. Saving an audience returns it to a draft; it won't publish or resume its old schedule automatically.</p>
                <label className="block space-y-1">
                  <span className="font-medium text-zinc-200">Audience for {selectedPost.account?.display_name || 'this YouTube channel'}</span>
                  <select aria-label="Audience for paused YouTube post" value={repairAudience === null ? '' : repairAudience ? 'yes' : 'no'}
                    onChange={(e) => setRepairAudience(e.target.value === 'yes' ? true : e.target.value === 'no' ? false : null)}
                    className="block w-full min-w-0 rounded-lg border border-white/10 bg-black/60 px-3 py-2 text-white">
                    <option value="">Choose audience</option>
                    <option value="yes">Yes, made for kids</option>
                    <option value="no">No, not made for kids</option>
                  </select>
                </label>
                <button type="button" disabled={repairAudience === null || !!postBusy} onClick={async () => {
                  if (repairAudience === null) return;
                  setPostBusy('audience');
                  try {
                    const updated = await api.saveYouTubePostAudience(selectedPost.id, repairAudience);
                    setSelectedPost(updated);
                    await loadSocialPosts();
                    onNotify?.('Audience saved to draft. Nothing was published.', 'success');
                  } catch (e) {
                    onNotify?.(e instanceof Error ? e.message : 'Could not save audience.', 'error');
                  } finally { setPostBusy(''); }
                }} className="rounded-lg border border-white/15 px-3 py-2 text-zinc-200 disabled:opacity-40">Save audience to draft</button>
              </div>
            )}
            {selectedPost.platform === 'youtube' && ['draft','scheduled','failed','cancelled'].includes(selectedPost.status) && (
              <div className="space-y-2">
                <YouTubePublishNotice />
                <label className="flex items-start gap-2 text-xs text-zinc-200">
                  <input type="checkbox" checked={reviewedYouTubePost} onChange={(e) => setReviewedYouTubePost(e.target.checked)} className="mt-0.5 shrink-0" />
                  I have reviewed and agree to the linked YouTube data policy and upload terms.
                </label>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {selectedPost.remote_post_url ? (
                <a
                  href={selectedPost.remote_post_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-black hover:bg-zinc-200"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> View post
                </a>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  onOpen(selectedPost.project_id);
                  setSelectedPost(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3 py-2 text-xs text-zinc-200 hover:bg-white/[0.08]"
              >
                Open Project
              </button>
              {selectedPost.status === 'published' && (selectedPost.platform!=='youtube' || selectedPost.remote_post_id) ? (
                <button
                  type="button"
                  disabled={postBusy === 'sync'}
                  onClick={async () => {
                    setPostBusy('sync');
                    try {
                      const updated = await api.syncSocialPostAnalytics(selectedPost.id);
                      setSelectedPost(updated);
                      await loadSocialPosts();
                      onNotify?.('Synced post metrics.', 'success');
                    } catch (e) {
                      onNotify?.(e instanceof Error ? e.message : 'Analytics sync failed', 'error');
                    } finally {
                      setPostBusy('');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3 py-2 text-xs text-zinc-200 hover:bg-white/[0.08]"
                >
                  <BarChart2 className="h-3.5 w-3.5" /> Sync Analytics
                </button>
              ) : null}
              {(selectedPost.status === 'draft' || selectedPost.status === 'scheduled') ? (
                <button
                  type="button"
                  disabled={postBusy === 'publish' || !hasYouTubeAudience(selectedPost.platform, selectedPost.platform_options?.made_for_kids) || (selectedPost.platform === 'youtube' && !reviewedYouTubePost)}
                  onClick={async () => {
                    if (!hasYouTubeAudience(selectedPost.platform, selectedPost.platform_options?.made_for_kids) || (selectedPost.platform === 'youtube' && !reviewedYouTubePost)) return;
                    setPostBusy('publish');
                    try {
                      const updated = await api.publishSocialPostNow(selectedPost.id);
                      setSelectedPost(updated);
                      await loadSocialPosts();
                      onNotify?.(
                        updated.status === 'published'
                          ? 'Published post!'
                          : updated.status === 'publishing' || updated.status === 'scheduled'
                            ? 'Publishing started in the background.'
                            : updated.last_error || updated.status,
                        updated.status === 'published'
                          ? 'success'
                          : updated.status === 'publishing' || updated.status === 'scheduled'
                            ? 'info'
                            : 'error',
                      );
                    } catch (e) {
                      onNotify?.(e instanceof Error ? e.message : 'Publish failed', 'error');
                    } finally {
                      setPostBusy('');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200"
                >
                  <Send className="h-3.5 w-3.5" /> Publish Now
                </button>
              ) : null}
              {!hasYouTubeAudience(selectedPost.platform, selectedPost.platform_options?.made_for_kids) && selectedPost.status !== 'published' && selectedPost.status !== 'needs_audience' && (
                <p role="status" className="w-full rounded-lg border border-amber-400/25 p-2 text-xs text-amber-200">This older YouTube post has no audience selection. Cancel it if queued, then open its project and create a new post with a selected audience before publishing.</p>
              )}
              {(selectedPost.status === 'failed' || selectedPost.status === 'cancelled') ? (
                <button
                  type="button"
                  disabled={postBusy === 'retry' || !hasYouTubeAudience(selectedPost.platform, selectedPost.platform_options?.made_for_kids) || (selectedPost.platform === 'youtube' && !reviewedYouTubePost)}
                  onClick={async () => {
                    if (!hasYouTubeAudience(selectedPost.platform, selectedPost.platform_options?.made_for_kids) || (selectedPost.platform === 'youtube' && !reviewedYouTubePost)) return;
                    setPostBusy('retry');
                    try {
                      const updated = await api.retrySocialPost(selectedPost.id);
                      setSelectedPost(updated);
                      await loadSocialPosts();
                      onNotify?.('Re-queued post for retry.', 'info');
                    } catch (e) {
                      onNotify?.(e instanceof Error ? e.message : 'Retry failed', 'error');
                    } finally {
                      setPostBusy('');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/15 px-3 py-2 text-xs font-semibold text-sky-200"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Retry
                </button>
              ) : null}
              {(selectedPost.status === 'draft' || selectedPost.status === 'scheduled' || selectedPost.status === 'failed' || selectedPost.status === 'needs_audience') ? (
                <button
                  type="button"
                  onClick={() =>
                    void api
                      .cancelSocialPost(selectedPost.id)
                      .then(loadSocialPosts)
                      .then(() => {
                        setSelectedPost(null);
                        onNotify?.('Social post cancelled.', 'info');
                      })
                  }
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Cancel
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* Plan Detail Modal */}
      {selected ? (
        <div
          className="studio-overlay fixed inset-0 z-50 grid place-items-center bg-black/70 px-4 backdrop-blur-sm"
          onClick={() => setSelected(null)}
        >
          <div
            className="studio-dialog w-full max-w-md rounded-2xl border border-white/12 bg-layer-1 p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono text-[10px] uppercase text-violet-300">
                  Clip #{selected.clip} · {selected.status}
                </p>
                <h3 className="mt-0.5 text-lg font-semibold text-white">
                  {PLATFORM_META[selected.platform]?.label || selected.platform}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-white/[0.06] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="rounded-xl border border-white/[0.07] bg-black/45 p-3 text-xs text-zinc-200 leading-relaxed">
              {selected.caption || 'No caption saved.'}
            </p>
            <p className="font-mono text-[11px] text-zinc-500">{new Date(selected.scheduled_at).toLocaleString()}</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  onOpen(selected.project);
                  setSelected(null);
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-zinc-200"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Open Project
              </button>
              {selected.platform === 'youtube' && !hasYouTubeAudience(selected.platform, selected.made_for_kids) && <p className="w-full text-xs text-amber-200">Older YouTube plan: audience not selected. Download the bundle for manual use, or create a new compliant scheduled post.</p>}
              <button
                type="button"
                disabled={!hasYouTubeAudience(selected.platform, selected.made_for_kids)}
                onClick={async () => {
                  if (!hasYouTubeAudience(selected.platform, selected.made_for_kids)) return;
                  try {
                    await api.dispatchPublishingNow(selected.id);
                    await onRefresh();
                    setSelected(null);
                    onNotify?.('Dispatched post via webhook.', 'success');
                  } catch (e) {
                    setError(e instanceof Error ? e.message : 'Dispatch failed');
                    onNotify?.(e instanceof Error ? e.message : 'Dispatch failed', 'error');
                  }
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-orange-400/40 bg-orange-400/12 px-4 py-2 text-xs font-semibold text-orange-200"
              >
                <Send className="h-3.5 w-3.5" /> Dispatch Now
              </button>
              <a
                href={api.publishingBundleUrl(selected.id)}
                download
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-4 py-2 text-xs text-zinc-200 hover:bg-white/[0.08]"
              >
                <Download className="h-3.5 w-3.5" /> Bundle .zip
              </a>
              {(selected.status === 'planned' || selected.status === 'needs_audience') ? (
                <button
                  type="button"
                  onClick={() =>
                    void api
                      .cancelPlan(selected.id)
                      .then(onRefresh)
                      .then(() => {
                        setSelected(null);
                        onNotify?.('Schedule canceled.', 'info');
                      })
                  }
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Cancel
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
      <SocialPublishModal open={youtubeSchedule} projectId={projectId} clipIndex={clip} initialMode="scheduled" initialPlatform="youtube"
        initialCaption={caption} initialScheduledAt={when} onClose={() => setYoutubeSchedule(false)} onDone={refreshAll} onNotify={onNotify} />
    </div>
  );
}
