import { useMemo, useState } from 'react';
import {
  Clock,
  Download,
  Film,
  Grid2x2,
  List,
  Play,
  Plus,
  Search,
  Scissors,
} from 'lucide-react';
import * as api from '../lib/api';
import { formatClock, shortId } from '../lib/format';
import type { Account, Capabilities, ProjectSummary } from '../lib/types';

export function ProjectsView({
  projects,
  account,
  caps,
  onOpenResults,
  onEdit,
  onNewImport,
  onNotify,
}: {
  projects: ProjectSummary[];
  account: Account | null;
  caps: Capabilities | null;
  onOpenResults: (id: string) => void;
  onEdit: (id: string) => void;
  onNewImport: () => void;
  onNotify?: (message: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'complete' | 'processing' | 'failed'>('all');
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  const [zippingId, setZippingId] = useState<string | null>(null);

  const totalClips = useMemo(
    () => projects.reduce((sum, p) => sum + (p.meta?.clip_count ?? 0), 0),
    [projects],
  );
  const completedCount = useMemo(
    () => projects.filter((p) => p.status === 'complete').length,
    [projects],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (statusFilter === 'complete' && p.status !== 'complete') return false;
      if (statusFilter === 'failed' && p.status !== 'failed') return false;
      if (statusFilter === 'processing' && (p.status === 'complete' || p.status === 'failed')) return false;
      if (!q) return true;
      return (p.title || '').toLowerCase().includes(q) || p.id.toLowerCase().includes(q);
    });
  }, [projects, search, statusFilter]);

  async function downloadZip(project: ProjectSummary) {
    const count = project.meta?.clip_count ?? 0;
    if (!count) return;
    setZippingId(project.id);
    try {
      const clips = Array.from({ length: count }, (_, idx) => idx + 1);
      const blob = await api.exportZip(project.id, clips);
      api.downloadBlob(blob, `clipper-${shortId(project.id)}.zip`);
      onNotify?.(`Exported ${count} clips as ZIP.`, 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'ZIP export failed', 'error');
    } finally {
      setZippingId(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-8">
      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-white/[0.08] bg-[#111115] p-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-500">Total Projects</p>
          <p className="mt-1.5 text-2xl font-bold text-white">{projects.length}</p>
          <p className="mt-0.5 text-[11px] text-zinc-500">{completedCount} completed</p>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#111115] p-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-500">Generated Clips</p>
          <p className="mt-1.5 text-2xl font-bold text-violet-300">{totalClips}</p>
          <p className="mt-0.5 text-[11px] text-zinc-500">Ready to edit &amp; export</p>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#111115] p-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-500">Minutes Left</p>
          <p className="mt-1.5 text-2xl font-bold text-lime-300">{account ? account.remaining : '—'}</p>
          <p className="mt-0.5 text-[11px] text-zinc-500">{account ? `${account.plan} plan` : 'Sign in to track'}</p>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#111115] p-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-500">Render Engine</p>
          <p className="mt-1.5 text-xl font-bold text-white">
            {caps?.nvenc.available ? 'NVENC GPU' : caps?.ffmpeg.available ? 'FFmpeg CPU' : 'Offline'}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-zinc-500">
            {caps?.cuda.gpu_name || (caps?.faster_whisper.available ? 'Whisper ready' : 'Local processing')}
          </p>
        </div>
      </section>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search projects…"
              className="w-56 rounded-xl border border-white/10 bg-[#111115] py-2 pl-8 pr-3 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-violet-500/60"
            />
          </div>
          <div className="flex rounded-xl border border-white/[0.08] bg-[#111115] p-0.5 text-xs">
            {(['all', 'complete', 'processing', 'failed'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-lg px-3 py-1.5 capitalize transition-colors ${
                  statusFilter === st ? 'bg-violet-500/20 text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-white/[0.08] bg-[#111115] p-0.5">
            <button
              type="button"
              onClick={() => setLayout('grid')}
              aria-label="Grid view"
              className={`rounded-lg p-1.5 ${layout === 'grid' ? 'bg-white/12 text-white' : 'text-zinc-500 hover:text-zinc-200'}`}
            >
              <Grid2x2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setLayout('list')}
              aria-label="List view"
              className={`rounded-lg p-1.5 ${layout === 'list' ? 'bg-white/12 text-white' : 'text-zinc-500 hover:text-zinc-200'}`}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={onNewImport}
            className="inline-flex items-center gap-1.5 rounded-xl bg-violet-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-400"
          >
            <Plus className="h-3.5 w-3.5" /> New Project
          </button>
        </div>
      </div>

      {/* Content */}
      {!filtered.length ? (
        <div className="rounded-2xl border border-dashed border-white/12 bg-[#111115]/60 py-14 text-center space-y-3">
          <Film className="mx-auto h-7 w-7 text-zinc-500" />
          <p className="text-sm font-semibold text-white">No projects found</p>
          <p className="text-xs text-zinc-500">Import a video link or file to start generating ranked clips.</p>
          <button
            type="button"
            onClick={onNewImport}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-zinc-200"
          >
            <Plus className="h-3.5 w-3.5" /> Import first video
          </button>
        </div>
      ) : layout === 'grid' ? (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((project) => {
            const isComplete = project.status === 'complete';
            const isFailed = project.status === 'failed';
            return (
              <article
                key={project.id}
                className="group overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111115] transition-all hover:border-violet-500/40"
              >
                <button
                  type="button"
                  onClick={() => onOpenResults(project.id)}
                  className="relative block aspect-video w-full overflow-hidden bg-black text-left"
                >
                  {isComplete ? (
                    <img
                      src={`/projects/${project.id}/poster`}
                      alt=""
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="grid h-full w-full place-items-center bg-gradient-to-br from-[#191624] to-black text-xs text-zinc-400">
                      <span className="capitalize">{project.status}</span>
                    </div>
                  )}
                  <span
                    className={`absolute left-2.5 top-2.5 rounded-full px-2 py-0.5 font-mono text-[10px] uppercase backdrop-blur-md ${
                      isComplete
                        ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                        : isFailed
                          ? 'bg-rose-500/20 text-rose-200 border border-rose-400/30'
                          : 'bg-amber-500/20 text-amber-200 border border-amber-400/30'
                    }`}
                  >
                    {project.status}
                  </span>
                  {project.meta?.source?.duration ? (
                    <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 font-mono text-[10px] text-zinc-200">
                      <Clock className="h-2.5 w-2.5" /> {formatClock(project.meta.source.duration)}
                    </span>
                  ) : null}
                </button>
                <div className="p-4 space-y-3">
                  <div>
                    <p className="truncate text-sm font-semibold text-white">
                      {project.title || `Project ${shortId(project.id)}`}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-zinc-500">
                      {shortId(project.id)} · {project.meta?.clip_count ?? 0} clip{(project.meta?.clip_count ?? 0) === 1 ? '' : 's'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenResults(project.id)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-violet-500/20 border border-violet-500/35 px-3 py-1.5 text-xs font-medium text-violet-100 hover:bg-violet-500/30"
                    >
                      <Play className="h-3 w-3" /> View Clips
                    </button>
                    {isComplete ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onEdit(project.id)}
                          className="inline-flex items-center gap-1 rounded-xl border border-white/12 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/[0.06]"
                        >
                          <Scissors className="h-3 w-3" /> Edit
                        </button>
                        <button
                          type="button"
                          disabled={zippingId === project.id}
                          onClick={() => void downloadZip(project)}
                          className="inline-flex items-center justify-center rounded-xl border border-white/12 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/[0.06] disabled:opacity-50"
                          title="Export all clips as ZIP"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111115] divide-y divide-white/[0.06]">
          {filtered.map((project) => {
            const isComplete = project.status === 'complete';
            return (
              <div
                key={project.id}
                className="flex flex-wrap items-center justify-between gap-4 p-3.5 hover:bg-white/[0.03]"
              >
                <button
                  type="button"
                  onClick={() => onOpenResults(project.id)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <div className="h-12 w-20 shrink-0 overflow-hidden rounded-lg bg-black border border-white/10">
                    {isComplete ? (
                      <img src={`/projects/${project.id}/poster`} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div className="grid h-full w-full place-items-center text-[10px] text-zinc-500">
                        {project.status}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">
                      {project.title || `Project ${shortId(project.id)}`}
                    </p>
                    <p className="font-mono text-[11px] text-zinc-500">
                      {shortId(project.id)} · {project.meta?.clip_count ?? 0} clip{(project.meta?.clip_count ?? 0) === 1 ? '' : 's'}
                      {project.meta?.source?.duration ? ` · ${formatClock(project.meta.source.duration)}` : ''}
                    </p>
                  </div>
                </button>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[10px] uppercase ${
                      isComplete
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : project.status === 'failed'
                          ? 'bg-rose-500/15 text-rose-300'
                          : 'bg-amber-500/15 text-amber-200'
                    }`}
                  >
                    {project.status}
                  </span>
                  {isComplete ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onOpenResults(project.id)}
                        className="rounded-lg bg-violet-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-400"
                      >
                        Clips
                      </button>
                      <button
                        type="button"
                        onClick={() => onEdit(project.id)}
                        className="rounded-lg border border-white/12 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/[0.06]"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={zippingId === project.id}
                        onClick={() => void downloadZip(project)}
                        className="rounded-lg border border-white/12 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/[0.06]"
                        title="Export ZIP"
                      >
                        ZIP
                      </button>
                    </>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
