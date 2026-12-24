import { useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import * as api from '../lib/api';
import { shortId } from '../lib/format';
import type { ProjectSummary, PublishingPlan } from '../lib/types';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const PLATFORM_META: Record<string, { label: string; pill: string }> = {
  youtube: { label: 'YouTube Shorts', pill: 'bg-rose-500/20 text-rose-200 border-rose-500/35' },
  tiktok: { label: 'TikTok', pill: 'bg-cyan-400/15 text-cyan-200 border-cyan-400/35' },
  instagram: { label: 'Instagram Reels', pill: 'bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-500/35' },
  linkedin: { label: 'LinkedIn', pill: 'bg-sky-500/20 text-sky-200 border-sky-500/35' },
  x: { label: 'X', pill: 'bg-zinc-400/15 text-zinc-100 border-zinc-400/35' },
  facebook: { label: 'Facebook', pill: 'bg-blue-500/20 text-blue-200 border-blue-500/35' },
};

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
  const [selected, setSelected] = useState<PublishingPlan | null>(null);
  const [projectId, setProjectId] = useState(projects.find((p) => p.status === 'complete')?.id || '');
  const [clip, setClip] = useState(1);
  const [platform, setPlatform] = useState('youtube');
  const [caption, setCaption] = useState('');
  const [when, setWhen] = useState('');
  const [error, setError] = useState('');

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
      .slice(0, 8);
  }, [plans]);

  function plansOn(date: Date): PublishingPlan[] {
    return plans.filter((plan) => isSameDay(new Date(plan.scheduled_at), date));
  }

  async function schedule() {
    setError('');
    if (!projectId || !when) {
      setError('Choose a completed project and a future date/time.');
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
            Schedule clips across platforms, download ready-to-post ZIP bundles, or dispatch webhooks.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
            className="grid h-8 w-8 place-items-center rounded-xl border border-white/10 bg-[#111115] text-zinc-300 hover:bg-white/[0.06]"
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setCursor(startOfMonth(new Date()))}
            className="rounded-xl border border-white/10 bg-[#111115] px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/[0.06]"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
            className="grid h-8 w-8 place-items-center rounded-xl border border-white/10 bg-[#111115] text-zinc-300 hover:bg-white/[0.06]"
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
                        : 'border-white/[0.07] bg-[#111115]'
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
                          className={`w-full truncate rounded-lg border px-1.5 py-1 text-left text-[10px] font-medium ${meta.pill}`}
                        >
                          {meta.label}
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
          <div className="rounded-2xl border border-white/[0.08] bg-[#111115] p-4 space-y-3 text-xs">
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
                {Object.entries(PLATFORM_META).map(([id, meta]) => (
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

          <div className="rounded-2xl border border-white/[0.08] bg-[#111115] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Upcoming Queue</h3>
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

      {/* Plan Detail Modal */}
      {selected ? (
        <div
          className="studio-overlay fixed inset-0 z-50 grid place-items-center bg-black/70 px-4 backdrop-blur-sm"
          onClick={() => setSelected(null)}
        >
          <div
            className="studio-dialog w-full max-w-md rounded-2xl border border-white/12 bg-[#14141a] p-6 shadow-2xl space-y-4"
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
              <button
                type="button"
                onClick={async () => {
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
              {selected.status === 'planned' ? (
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
    </div>
  );
}
