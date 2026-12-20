import { useMemo, useState } from 'react';
import * as api from '../lib/api';
import { shortId } from '../lib/format';
import type { ProjectSummary, PublishingPlan } from '../lib/types';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const PLATFORM_LABEL: Record<string, string> = {
  youtube: 'YouTube Shorts',
  tiktok: 'TikTok',
  instagram: 'Instagram Reels',
  linkedin: 'LinkedIn',
  x: 'X',
  facebook: 'Facebook',
};

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function mondayIndex(date: Date): number {
  return (date.getDay() + 6) % 7;
}

export function CalendarView({
  plans,
  projects,
  onRefresh,
  onOpen,
}: {
  plans: PublishingPlan[];
  projects: ProjectSummary[];
  onRefresh: () => Promise<void>;
  onOpen: (id: string) => void;
}) {
  const [cursor, setCursor] = useState(() => startOfMonth(new Date()));
  const [selected, setSelected] = useState<PublishingPlan | null>(null);
  const [projectId, setProjectId] = useState(projects.find((p) => p.status === 'complete')?.id || '');
  const [clip, setClip] = useState(1);
  const [platform, setPlatform] = useState('youtube');
  const [caption, setCaption] = useState('');
  const [when, setWhen] = useState('');
  const [error, setError] = useState('');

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

  function plansOn(date: Date): PublishingPlan[] {
    return plans.filter((plan) => {
      const whenDate = new Date(plan.scheduled_at);
      return whenDate.getFullYear() === date.getFullYear() && whenDate.getMonth() === date.getMonth() && whenDate.getDate() === date.getDate();
    });
  }

  async function schedule() {
    setError('');
    if (!projectId || !when) {
      setError('Choose a completed project and a future time');
      return;
    }
    try {
      await api.createPlan(projectId, clip, { platform, caption, scheduled_at: new Date(when).toISOString() });
      await onRefresh();
      setCaption('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save plan');
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold">{cursor.toLocaleString(undefined, { month: 'long', year: 'numeric' })}</h2>
          <p className="text-sm text-zinc-500">Plans are stored locally. CLIPPER does not post to social networks.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="rounded-full border border-white/10 px-3 py-1.5 text-sm" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}>Previous</button>
          <button type="button" className="rounded-full border border-white/10 px-3 py-1.5 text-sm" onClick={() => setCursor(startOfMonth(new Date()))}>Today</button>
          <button type="button" className="rounded-full border border-white/10 px-3 py-1.5 text-sm" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}>Next</button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-2 text-xs text-zinc-500">
        {DAYS.map((day) => <div key={day} className="px-2">{day}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-2">
        {cells.map((cell, index) => (
          <div key={index} className="min-h-[110px] rounded-2xl border border-white/[0.08] bg-[#141417] p-2">
            {cell.date ? <p className="text-xs text-zinc-400 mb-1">{cell.date.getDate()}</p> : null}
            <div className="space-y-1">
              {cell.date ? plansOn(cell.date).map((plan) => (
                <button key={plan.id} type="button" onClick={() => setSelected(plan)} className="w-full text-left rounded-lg bg-black/40 px-2 py-1">
                  <p className="text-[10px] text-lime-300">{PLATFORM_LABEL[plan.platform] || plan.platform}</p>
                  <p className="text-[10px] text-zinc-400">{plan.status === 'planned' ? 'Scheduled' : plan.status === 'ready_manual' ? 'Due for manual post' : plan.status}</p>
                </button>
              )) : null}
            </div>
          </div>
        ))}
      </div>

      <section className="rounded-2xl border border-white/[0.08] bg-[#141417] p-4 grid md:grid-cols-5 gap-3">
        <select className="rounded-xl bg-black border border-white/10 px-3 py-2 text-sm" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
          <option value="">Completed project</option>
          {projects.filter((p) => p.status === 'complete').map((project) => (
            <option key={project.id} value={project.id}>{project.title || shortId(project.id)}</option>
          ))}
        </select>
        <input className="rounded-xl bg-black border border-white/10 px-3 py-2 text-sm" type="number" min={1} value={clip} onChange={(e) => setClip(Number(e.target.value))} />
        <select className="rounded-xl bg-black border border-white/10 px-3 py-2 text-sm" value={platform} onChange={(e) => setPlatform(e.target.value)}>
          {Object.entries(PLATFORM_LABEL).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        <input className="rounded-xl bg-black border border-white/10 px-3 py-2 text-sm" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
        <button type="button" className="rounded-full bg-white text-black font-semibold" onClick={() => void schedule()}>Schedule</button>
        <input className="md:col-span-5 rounded-xl bg-black border border-white/10 px-3 py-2 text-sm" placeholder="Caption" value={caption} onChange={(e) => setCaption(e.target.value)} />
        {error ? <p className="md:col-span-5 text-sm text-rose-400">{error}</p> : null}
      </section>

      {selected ? (
        <div className="fixed inset-0 bg-black/60 grid place-items-center z-40" onClick={() => setSelected(null)}>
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#141417] p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
            <p className="font-semibold">{PLATFORM_LABEL[selected.platform] || selected.platform}</p>
            <p className="text-sm text-zinc-400">{selected.caption || 'No caption'}</p>
            <p className="text-xs font-mono text-zinc-500">{selected.scheduled_at} · {selected.status}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="rounded-full bg-white text-black px-4 py-2 text-sm font-semibold" onClick={() => { onOpen(selected.project); setSelected(null); }}>Open project</button>
              <button type="button" className="rounded-full border border-lime-400/40 bg-lime-400/10 text-lime-200 px-3.5 py-2 text-xs font-semibold" onClick={async () => { try { await api.dispatchPublishingNow(selected.id); await onRefresh(); setSelected(null); } catch (e) { setError(e instanceof Error ? e.message : 'Dispatch failed'); } }}>Dispatch Now</button>
              <a href={api.publishingBundleUrl(selected.id)} download className="rounded-full border border-white/15 px-3.5 py-2 text-xs text-zinc-200 hover:bg-white/10">Download Bundle (.zip)</a>
              {selected.status === 'planned' ? (
                <button type="button" className="rounded-full border border-white/15 px-4 py-2 text-sm" onClick={() => void api.cancelPlan(selected.id).then(onRefresh).then(() => setSelected(null))}>Cancel plan</button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
