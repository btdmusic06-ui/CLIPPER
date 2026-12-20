import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Clock,
  Film,
  ImageIcon,
  Languages,
  LayoutGrid,
  Link2,
  Palette,
  Play,
  Plus,
  Search,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react';
import { CaptionStylePreview } from '../components/CaptionStylePreview';
import type { ProducerTabId, StudioView } from '../components/StudioSidebar';
import * as api from '../lib/api';
import { isVideoFile, pickLocalFile } from '../lib/files';
import { CAPTION_PRESET_META, formatClock, shortId, type CaptionStyleId } from '../lib/format';
import { takePendingFile } from '../lib/pending';
import { LANGUAGES, type Capabilities, type ProjectSummary } from '../lib/types';

const LENGTH_OPTIONS = [
  { id: 'auto', label: 'Auto 15–60s' },
  { id: 'short', label: 'Short 10–30s' },
  { id: 'medium', label: 'Medium 30–60s' },
  { id: 'long', label: 'Long 60–90s' },
] as const;

const QUICK_TOOLS: Array<{
  id: string;
  label: string;
  desc: string;
  icon: typeof Wand2;
  view: StudioView;
  producerTab?: ProducerTabId;
  accent: string;
}> = [
  {
    id: 'producer',
    label: 'AI Producer',
    desc: 'Multi-clip & reference style',
    icon: Wand2,
    view: 'producer',
    producerTab: 'produce',
    accent: 'text-violet-300 bg-violet-500/15 border-violet-500/30',
  },
  {
    id: 'search',
    label: 'ClipAnything',
    desc: 'Find visual & spoken moments',
    icon: Search,
    view: 'producer',
    producerTab: 'search',
    accent: 'text-lime-300 bg-lime-400/15 border-lime-400/30',
  },
  {
    id: 'dubbing',
    label: 'AI Dubbing',
    desc: 'Offline multilingual voice',
    icon: Languages,
    view: 'producer',
    producerTab: 'dubbing',
    accent: 'text-sky-300 bg-sky-500/15 border-sky-500/30',
  },
  {
    id: 'thumbnails',
    label: 'Thumbnails',
    desc: '16:9, 9:16 & 1:1 covers',
    icon: ImageIcon,
    view: 'producer',
    producerTab: 'thumbnails',
    accent: 'text-amber-300 bg-amber-500/15 border-amber-500/30',
  },
  {
    id: 'brand',
    label: 'Brand Templates',
    desc: 'Lock fonts, colors & logo',
    icon: Palette,
    view: 'brand',
    accent: 'text-fuchsia-300 bg-fuchsia-500/15 border-fuchsia-500/30',
  },
  {
    id: 'gallery',
    label: 'Inspiration',
    desc: 'Clone ready-made presets',
    icon: LayoutGrid,
    view: 'gallery',
    accent: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30',
  },
];

function detectSourceLabel(raw: string, hasFile: boolean): string | null {
  if (hasFile) return 'Local file';
  const v = raw.trim().toLowerCase();
  if (!/^https?:\/\//.test(v)) return null;
  if (v.includes('youtube.com') || v.includes('youtu.be')) return 'YouTube';
  if (v.includes('vimeo.com')) return 'Vimeo';
  if (v.includes('twitch.tv')) return 'Twitch';
  if (v.includes('loom.com')) return 'Loom';
  if (v.includes('drive.google.com')) return 'Google Drive';
  return 'Public link';
}

export function Dashboard({
  projects,
  caps,
  onOpen,
  onEdit,
  onCreated,
  onNavigate,
  initialUrl = '',
  initialAutoEdit = false,
  initialQuery = '',
}: {
  projects: ProjectSummary[];
  caps: Capabilities | null;
  onOpen: (id: string) => void;
  onEdit: (id: string) => void;
  onCreated: (id: string) => Promise<void>;
  onNavigate: (view: StudioView, producerTab?: ProducerTabId) => void;
  initialUrl?: string;
  initialAutoEdit?: boolean;
  initialQuery?: string;
}) {
  const [value, setValue] = useState(initialUrl);
  const [file, setFile] = useState<File | null>(null);
  const [query, setQuery] = useState(initialQuery);
  const [target, setTarget] = useState('auto');
  const [language, setLanguage] = useState('');
  const [captionStyle, setCaptionStyle] = useState<CaptionStyleId>('karaoke');
  const [transcript, setTranscript] = useState('');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [autoEdit, setAutoEdit] = useState(initialAutoEdit);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [projectSearch, setProjectSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'complete' | 'processing' | 'failed'>('all');

  useEffect(() => {
    if (initialUrl) setValue(initialUrl);
    if (initialAutoEdit) setAutoEdit(true);
    if (initialQuery) setQuery(initialQuery);
  }, [initialUrl, initialAutoEdit, initialQuery]);

  useEffect(() => {
    if (caps && !caps.features.auto_transcription) {
      setAdvancedOpen(true);
    }
  }, [caps]);

  useEffect(() => {
    let cancelled = false;
    void takePendingFile()
      .then((pending) => {
        if (!cancelled && pending) {
          setFile(pending);
          setValue(pending.name);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const looksLikeUrl = useMemo(() => /^https?:\/\//i.test(value.trim()), [value]);
  const sourceBadge = useMemo(() => detectSourceLabel(value, Boolean(file)), [value, file]);

  const filteredProjects = useMemo(() => {
    const q = projectSearch.trim().toLowerCase();
    return projects.filter((p) => {
      if (statusFilter === 'complete' && p.status !== 'complete') return false;
      if (statusFilter === 'failed' && p.status !== 'failed') return false;
      if (statusFilter === 'processing' && (p.status === 'complete' || p.status === 'failed')) return false;
      if (!q) return true;
      return (p.title || '').toLowerCase().includes(q) || p.id.toLowerCase().includes(q);
    });
  }, [projects, projectSearch, statusFilter]);

  async function chooseFile() {
    const next = await pickLocalFile('video');
    if (next) {
      setFile(next);
      setValue(next.name);
      setError('');
    }
  }

  async function selectQuickStyle(styleId: CaptionStyleId) {
    setCaptionStyle(styleId);
    try {
      await api.saveBrandKit({ caption_style: styleId });
    } catch {
      /* offline or signed out; local selection still updates */
    }
  }

  async function submit(event?: FormEvent, forceAuto = false) {
    event?.preventDefault();
    setBusy(true);
    setError('');
    try {
      const runAuto = forceAuto || autoEdit;
      if (file) {
        const form = new FormData();
        form.set('video', file);
        form.set('query', query);
        form.set('language', language);
        form.set('target_length', target);
        if (transcript.trim()) form.set('transcript', transcript.trim());
        if (runAuto) form.set('auto_edit', 'true');
        const result = await api.uploadProject(form);
        await onCreated(result.id);
      } else if (looksLikeUrl) {
        if (!caps?.features.url_import) {
          throw new Error('URL import is unavailable until yt-dlp is installed on this PC.');
        }
        const result = await api.importUrl({
          url: value.trim(),
          query,
          language: language || null,
          target_length: target,
          auto_edit: runAuto,
        });
        await onCreated(result.id);
      } else {
        throw new Error('Drop a video link or upload a local video file.');
      }
      setFile(null);
      setValue('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-8">
      {/* Hero Intake Card */}
      <section
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragOver(false);
          const dropped = event.dataTransfer.files[0];
          if (dropped && isVideoFile(dropped)) {
            setFile(dropped);
            setValue(dropped.name);
            setError('');
          } else {
            setError('Drop an MP4, MOV, MKV, or WebM video file.');
          }
        }}
        className={`studio-hero-glow relative overflow-hidden rounded-3xl border p-6 sm:p-8 shadow-[0_24px_80px_rgba(0,0,0,0.45)] transition-colors ${
          dragOver ? 'border-violet-400/70' : 'border-white/[0.09]'
        }`}
      >
        <div className="mx-auto max-w-3xl text-center space-y-2.5">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-violet-500/30 bg-violet-500/10 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.18em] text-violet-200">
            <Sparkles className="h-3 w-3 text-lime-300" /> 1 long video → 10 viral clips
          </div>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
            Drop a video. Get ready-to-post shorts.
          </h2>
          <p className="text-sm text-zinc-400">
            AI finds the strongest hooks, tracks the active speaker, and renders animated captions locally on your GPU.
          </p>
        </div>

        {/* Main Intake Bar */}
        <form onSubmit={(e) => void submit(e)} className="mx-auto mt-6 max-w-3xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-2xl border border-white/12 bg-black/65 p-2 shadow-inner backdrop-blur-md focus-within:border-violet-500/60">
            <div className="flex flex-1 items-center gap-2 min-w-0 px-1.5">
              <button
                type="button"
                onClick={() => void chooseFile()}
                title="Upload a video file"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-zinc-200 transition-colors hover:bg-white/[0.1]"
              >
                <Plus className="h-4 w-4" />
              </button>
              {looksLikeUrl ? (
                <Link2 className="h-4 w-4 shrink-0 text-violet-300" />
              ) : (
                <Upload className="h-4 w-4 shrink-0 text-zinc-500" />
              )}
              <input
                value={value}
                onChange={(e) => {
                  setValue(e.target.value);
                  if (file && e.target.value !== file.name) setFile(null);
                }}
                placeholder="Paste a video link or drop a file…"
                className="min-w-0 flex-1 bg-transparent py-2 text-sm text-white placeholder:text-zinc-500 outline-none"
              />
              {sourceBadge ? (
                <span className="hidden md:inline-flex shrink-0 rounded-full border border-lime-400/30 bg-lime-400/10 px-2.5 py-0.5 font-mono text-[10px] text-lime-200">
                  {sourceBadge}
                </span>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={busy}
                className="flex-1 sm:flex-none whitespace-nowrap rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-950/50 transition-opacity hover:opacity-95 disabled:opacity-60"
              >
                {busy ? 'Queuing…' : 'Get clips in 1 click'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setAutoEdit(true);
                  void submit(undefined, true);
                }}
                className={`whitespace-nowrap rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                  autoEdit
                    ? 'border-lime-400/50 bg-lime-400/15 text-lime-200'
                    : 'border-white/15 bg-white/[0.03] text-zinc-200 hover:bg-white/[0.08]'
                }`}
              >
                Auto-edit
              </button>
            </div>
          </div>

          {/* Processing Preferences */}
          <div className="rounded-2xl border border-white/[0.08] bg-black/45 p-4 space-y-4">
            <div className="grid gap-3 md:grid-cols-12">
              <div className="md:col-span-6 space-y-1.5">
                <span className="text-[11px] font-medium text-zinc-400">Target clip length</span>
                <div className="flex flex-wrap gap-1.5">
                  {LENGTH_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTarget(opt.id)}
                      className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                        target === opt.id
                          ? 'border-violet-400/60 bg-violet-500/20 text-white'
                          : 'border-white/[0.08] bg-white/[0.02] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="md:col-span-3 space-y-1.5 block">
                <span className="text-[11px] font-medium text-zinc-400">Language</span>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#111115] px-3 py-1.5 text-xs text-white outline-none focus:border-violet-500/60"
                >
                  {LANGUAGES.map(([code, label]) => (
                    <option key={label} value={code}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="md:col-span-3 space-y-1.5 block">
                <span className="text-[11px] font-medium text-zinc-400">ClipAnything focus</span>
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="e.g. pricing hook"
                  className="w-full rounded-xl border border-white/10 bg-[#111115] px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-violet-500/60"
                />
              </label>
            </div>

            {/* Quick Caption Template Strip */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-zinc-400">Default caption template</span>
                <button
                  type="button"
                  onClick={() => onNavigate('brand')}
                  className="text-violet-300 hover:text-violet-200 hover:underline"
                >
                  Customize in Brand Kit
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                {CAPTION_PRESET_META.map((preset) => {
                  const active = captionStyle === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => void selectQuickStyle(preset.id)}
                      className={`group rounded-xl border p-2 text-center transition-all ${
                        active
                          ? 'border-violet-400/70 bg-violet-500/15 shadow-[0_0_0_1px_rgba(139,92,246,0.3)]'
                          : 'border-white/[0.08] bg-[#111115] hover:border-white/20'
                      }`}
                    >
                      <div className="grid h-10 place-items-center overflow-hidden rounded-lg bg-black/70 px-1">
                        <CaptionStylePreview
                          style={preset.id}
                          accent={preset.defaultAccent}
                          words={preset.sampleWords.slice(0, 2)}
                          activeIndex={1}
                          fontSize={10}
                          compact
                        />
                      </div>
                      <span className="mt-1.5 block truncate text-[11px] font-medium text-zinc-200">
                        {preset.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Collapsible Advanced Transcript JSON */}
            <div className="border-t border-white/[0.06] pt-2.5">
              <button
                type="button"
                onClick={() => setAdvancedOpen((v) => !v)}
                className="flex items-center gap-1.5 text-[11px] text-zinc-400 hover:text-zinc-200"
              >
                {advancedOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                <span>
                  Advanced: Custom transcript JSON{' '}
                  {caps?.features.auto_transcription
                    ? '(optional — Whisper transcribes automatically)'
                    : '(required until Faster-Whisper is installed)'}
                </span>
              </button>
              {advancedOpen ? (
                <textarea
                  rows={3}
                  value={transcript}
                  onChange={(e) => setTranscript(e.target.value)}
                  placeholder='[{"start":0,"end":1.5,"text":"Hello world"}]'
                  className="mt-2 w-full rounded-xl border border-white/10 bg-[#111115] px-3 py-2 font-mono text-xs text-white placeholder:text-zinc-600 outline-none focus:border-violet-500/60"
                />
              ) : null}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
              <span>Supported: YouTube, Vimeo, Twitch, Loom, Drive, MP4/MOV/MKV/WebM (up to 4 GiB)</span>
              {error ? <span className="font-medium text-rose-400">{error}</span> : null}
            </div>
          </div>
        </form>
      </section>

      {/* Quick AI Tools Strip */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-mono uppercase tracking-[0.16em] text-zinc-500">Quick AI Tools</h3>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {QUICK_TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => onNavigate(tool.view, tool.producerTab)}
                className="group flex flex-col items-start gap-2.5 rounded-2xl border border-white/[0.08] bg-[#111115] p-3.5 text-left transition-all hover:border-white/20 hover:bg-[#16161c]"
              >
                <span className={`grid h-8 w-8 place-items-center rounded-xl border ${tool.accent}`}>
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-white group-hover:text-violet-200">{tool.label}</p>
                  <p className="mt-0.5 line-clamp-1 text-[11px] text-zinc-500">{tool.desc}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Recent Projects */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-white">Recent Projects</h3>
            <p className="text-xs text-zinc-500">
              {projects.length} local project{projects.length === 1 ? '' : 's'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                value={projectSearch}
                onChange={(e) => setProjectSearch(e.target.value)}
                placeholder="Filter projects…"
                className="w-44 rounded-xl border border-white/10 bg-[#111115] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-violet-500/50"
              />
            </div>
            <div className="flex rounded-xl border border-white/[0.08] bg-[#111115] p-0.5 text-[11px]">
              {(['all', 'complete', 'processing', 'failed'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-lg px-2.5 py-1 capitalize transition-colors ${
                    statusFilter === st ? 'bg-white/12 text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredProjects.length > 0 ? (
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredProjects.map((project) => {
              const isComplete = project.status === 'complete';
              const isFailed = project.status === 'failed';
              return (
                <article
                  key={project.id}
                  className="group overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111115] transition-all hover:border-violet-500/40 hover:bg-[#15151c]"
                >
                  <button
                    type="button"
                    onClick={() => onOpen(project.id)}
                    className="relative block aspect-video w-full overflow-hidden bg-black text-left"
                  >
                    {isComplete ? (
                      <img
                        src={`/projects/${project.id}/poster`}
                        alt={project.title || 'Project poster'}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="grid h-full w-full place-items-center bg-gradient-to-br from-[#191624] to-black">
                        <div className="flex flex-col items-center gap-2 text-xs text-zinc-400">
                          <Film className={`h-6 w-6 ${isFailed ? 'text-rose-400' : 'text-violet-400 animate-pulse'}`} />
                          <span className="capitalize">{project.status}</span>
                        </div>
                      </div>
                    )}
                    <div className="absolute inset-x-0 top-0 flex items-center justify-between p-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[10px] uppercase backdrop-blur-md ${
                          isComplete
                            ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                            : isFailed
                              ? 'bg-rose-500/20 text-rose-200 border border-rose-400/30'
                              : 'bg-amber-500/20 text-amber-200 border border-amber-400/30 animate-pulse'
                        }`}
                      >
                        {project.status}
                      </span>
                      {project.meta?.source?.duration ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 font-mono text-[10px] text-zinc-200 backdrop-blur-md">
                          <Clock className="h-2.5 w-2.5" /> {formatClock(project.meta.source.duration)}
                        </span>
                      ) : null}
                    </div>
                    {isComplete ? (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity group-hover:opacity-100">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-black shadow-lg">
                          <Play className="h-3 w-3 fill-current" /> View clips
                        </span>
                      </div>
                    ) : null}
                  </button>

                  <div className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onOpen(project.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate text-sm font-semibold text-white">
                          {project.title || `Project ${shortId(project.id)}`}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-zinc-500">
                          {project.meta?.clip_count ?? 0} clip{(project.meta?.clip_count ?? 0) === 1 ? '' : 's'}
                          {project.target_length ? ` · ${project.target_length}` : ''}
                        </p>
                      </button>
                      {isComplete ? (
                        <button
                          type="button"
                          onClick={() => onEdit(project.id)}
                          className="shrink-0 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-violet-500 hover:border-violet-500 hover:text-white"
                        >
                          Edit
                        </button>
                      ) : null}
                    </div>
                    {project.error ? (
                      <p className="line-clamp-2 rounded-lg bg-rose-500/10 px-2 py-1 text-[11px] text-rose-300">
                        {project.error}
                      </p>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-white/12 bg-[#111115]/60 px-6 py-12 text-center space-y-2">
            <div className="mx-auto grid h-11 w-11 place-items-center rounded-2xl border border-violet-500/25 bg-violet-500/10 text-violet-300">
              <Film className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold text-white">
              {projects.length ? 'No matching projects' : 'Your studio queue is ready'}
            </p>
            <p className="mx-auto max-w-md text-xs text-zinc-500">
              {projects.length
                ? 'Try clearing your search or status filter.'
                : 'Paste a video link or drop a local MP4 above to generate ranked clips with active-speaker framing and animated captions.'}
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
