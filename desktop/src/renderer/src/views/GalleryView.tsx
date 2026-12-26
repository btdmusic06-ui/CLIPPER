import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Download, LayoutGrid, Loader2, Pencil, Plus, Search, Sparkles, Wand2 } from 'lucide-react';
import { CaptionStylePreview } from '../components/CaptionStylePreview';
import * as api from '../lib/api';
import { shareOrSaveMediaUrl } from '../lib/files';
import { shortId } from '../lib/format';
import { frameShape, presetString, previewWords, templateStyle } from '../lib/templates';
import type { Clip, GalleryItem, ProjectSummary } from '../lib/types';

const CATEGORIES = ['all', 'short-form', 'educational', 'podcast', 'social', 'gaming', 'storytelling', 'business', 'workspace'] as const;
const SHAPES = ['all', '9:16', '4:5', '1:1', '16:9'] as const;

type Applied = { projectId: string; clipIndex: number; title: string; download: string };

function backdropGradient(category?: string): string {
  switch ((category || '').toLowerCase()) {
    case 'educational':
      return 'from-sky-900/60 via-[#151520] to-black';
    case 'podcast':
      return 'from-amber-900/55 via-[#17141b] to-black';
    case 'social':
      return 'from-fuchsia-900/55 via-[#1a1322] to-black';
    case 'gaming':
      return 'from-indigo-900/60 via-[#121326] to-black';
    case 'storytelling':
      return 'from-stone-800/70 via-[#17140f] to-black';
    case 'business':
      return 'from-emerald-900/55 via-[#111a17] to-black';
    default:
      return 'from-violet-900/60 via-[#151320] to-black';
  }
}

const POSITION_CLASS: Record<string, string> = {
  top: 'items-start pt-[12%]',
  middle: 'items-center',
  bottom: 'items-end pb-[14%]',
};

export function GalleryView({
  projects,
  offline,
  onNotify,
  onOpenClip,
}: {
  projects: ProjectSummary[];
  offline: boolean;
  onNotify?: (message: string, tone?: 'info' | 'success' | 'error') => void;
  onOpenClip?: (projectId: string, clipIndex: number) => void;
}) {
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [shapeFilter, setShapeFilter] = useState<string>('all');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);

  const readyProjects = useMemo(() => projects.filter((p) => p.status === 'complete'), [projects]);
  const [clipProject, setClipProject] = useState(readyProjects[0]?.id || '');
  const [clips, setClips] = useState<Clip[]>([]);
  const [clipIndex, setClipIndex] = useState(1);
  const [applying, setApplying] = useState('');
  const [applied, setApplied] = useState<Applied | null>(null);

  const [publishOpen, setPublishOpen] = useState(false);
  const [projectId, setProjectId] = useState(projects[0]?.id || '');
  const [publishClip, setPublishClip] = useState(1);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('workspace');

  async function load() {
    if (offline) return;
    setLoading(true);
    try {
      setItems(
        await api.listGallery({
          search: search.trim() || undefined,
          category: categoryFilter === 'all' ? undefined : categoryFilter,
        }),
      );
      setStatus('');
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Could not load the templates');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [offline, categoryFilter]);

  useEffect(() => {
    if (!clipProject && readyProjects[0]) setClipProject(readyProjects[0].id);
  }, [readyProjects, clipProject]);

  useEffect(() => {
    if (!clipProject || offline) {
      setClips([]);
      return;
    }
    const controller = new AbortController();
    api
      .getClips(clipProject, controller.signal)
      .then((next) => {
        setClips(next);
        setClipIndex(1);
      })
      .catch(() => {
        if (!controller.signal.aborted) setClips([]);
      });
    return () => controller.abort();
  }, [clipProject, offline]);

  const clip = clips[clipIndex - 1];
  const words = previewWords(clip);
  const visible = items.filter((item) => shapeFilter === 'all' || (item.aspect_ratio || '9:16') === shapeFilter);

  async function onUseOnClip(item: GalleryItem) {
    if (!clipProject || !clip || applying) return;
    setApplying(item.id);
    setApplied(null);
    try {
      const result = await api.applyTemplateToClip(item.id, clipProject, clipIndex);
      setApplied({ projectId: clipProject, clipIndex, title: item.title, download: result.download });
      onNotify?.(`Clip ${clipIndex} now has the ${item.title} look.`, 'success');
    } catch (e) {
      onNotify?.(e instanceof Error ? e.message : 'Could not apply the template', 'error');
    } finally {
      setApplying('');
    }
  }

  async function onUseForNewClips(item: GalleryItem) {
    try {
      await api.applyGalleryTemplate(item.id);
      onNotify?.(`New clips will use ${item.title}. You can change it any time in Brand kit.`, 'success');
    } catch (e) {
      onNotify?.(e instanceof Error ? e.message : 'Could not save the template to your Brand kit', 'error');
    }
  }

  async function onPublish() {
    if (!projectId || !title.trim()) return;
    try {
      await api.publishToGallery({
        project_id: projectId,
        clip_index: publishClip,
        title: title.trim(),
        category,
        aspect_ratio: '9:16',
      });
      setTitle('');
      setPublishOpen(false);
      await load();
      onNotify?.('Saved your clip style as a template.', 'success');
    } catch (e) {
      onNotify?.(e instanceof Error ? e.message : 'Could not save the template', 'error');
    }
  }

  if (offline) {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 text-sm text-amber-200 space-y-2">
        <p className="font-semibold">The CLIPEX engine isn't running</p>
        <p className="text-xs text-amber-200/80">Start it from the sidebar to browse templates and use them on your clips.</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-bold text-white">
            <LayoutGrid className="h-5 w-5 text-violet-400" /> Clip templates
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            Pick a caption look and frame shape, then use it on one of your clips or for every new clip.
          </p>
          {status ? <p className="mt-1.5 text-[11px] text-orange-300">{status}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void load();
              }}
              placeholder="Search templates…"
              aria-label="Search templates"
              className="w-48 rounded-xl border border-white/10 bg-layer-1 py-2 pl-8 pr-3 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-violet-500/60"
            />
          </div>
          <button
            type="button"
            onClick={() => setPublishOpen((v) => !v)}
            className="inline-flex items-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs text-zinc-200 hover:bg-white/[0.08]"
          >
            <Plus className="h-3.5 w-3.5" /> Save my style
            {publishOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>
        </div>
      </div>

      {publishOpen ? (
        <section className="flex flex-wrap items-center gap-2 rounded-2xl border border-violet-500/30 bg-layer-1 p-4 text-xs">
          <p className="w-full text-zinc-400">Save the caption style of one of your clips as a template you can reuse.</p>
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            aria-label="Project"
            className="rounded-xl border border-white/10 bg-black/70 px-3 py-2 text-white"
          >
            <option value="">Choose a project…</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title || shortId(p.id)}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={1}
            max={50}
            value={publishClip}
            onChange={(e) => setPublishClip(Number(e.target.value) || 1)}
            className="w-20 rounded-xl border border-white/10 bg-black/70 px-2.5 py-2 text-white"
            aria-label="Clip number"
            title="Clip number"
          />
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Template name (e.g. Founder Hook)"
            className="min-w-[180px] flex-1 rounded-xl border border-white/10 bg-black/70 px-3 py-2 text-white"
          />
          <input
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Category"
            aria-label="Category"
            className="w-32 rounded-xl border border-white/10 bg-black/70 px-3 py-2 text-white"
          />
          <button
            type="button"
            onClick={() => void onPublish()}
            className="rounded-xl bg-white px-4 py-2 font-semibold text-black hover:bg-zinc-200"
          >
            Save template
          </button>
        </section>
      ) : null}

      {/* Which clip the templates preview on and apply to */}
      <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/[0.08] bg-layer-1 p-4 text-xs">
        <Wand2 className="h-4 w-4 text-violet-300" />
        <span className="font-medium text-zinc-200">Preview and use on</span>
        {readyProjects.length ? (
          <>
            <select
              value={clipProject}
              onChange={(e) => setClipProject(e.target.value)}
              aria-label="Project to use templates on"
              className="max-w-[16rem] rounded-xl border border-white/10 bg-black/70 px-3 py-2 text-white"
            >
              {readyProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title || shortId(p.id)}
                </option>
              ))}
            </select>
            <select
              value={clipIndex}
              onChange={(e) => setClipIndex(Number(e.target.value) || 1)}
              aria-label="Clip to use templates on"
              disabled={!clips.length}
              className="max-w-[18rem] rounded-xl border border-white/10 bg-black/70 px-3 py-2 text-white disabled:opacity-50"
            >
              {clips.length ? (
                clips.map((c, i) => (
                  <option key={i} value={i + 1}>
                    Clip {i + 1}
                    {c.title ? ` · ${c.title.slice(0, 48)}` : ''}
                  </option>
                ))
              ) : (
                <option value={1}>Loading clips…</option>
              )}
            </select>
          </>
        ) : (
          <span className="text-zinc-400">Make clips from a video first, then use a template on them here.</span>
        )}
      </section>

      {applied ? (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-400/30 bg-emerald-400/10 p-4 text-xs text-emerald-100">
          <p>
            Clip {applied.clipIndex} now has the <span className="font-semibold">{applied.title}</span> look. It's saved as a new version of the clip.
          </p>
          <div className="flex flex-wrap gap-2">
            {onOpenClip ? (
              <button
                type="button"
                onClick={() => onOpenClip(applied.projectId, applied.clipIndex)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-1.5 font-semibold hover:bg-white/[0.12]"
              >
                <Pencil className="h-3.5 w-3.5" /> Open in editor
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => void shareOrSaveMediaUrl(applied.download, `clip-${applied.clipIndex}-${applied.title.replace(/\W+/g, '-').toLowerCase()}.mp4`)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 font-semibold text-black hover:bg-zinc-200"
            >
              <Download className="h-3.5 w-3.5" /> Download
            </button>
          </div>
        </section>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            aria-pressed={categoryFilter === cat}
            className={`rounded-full border px-4 py-1.5 text-xs capitalize transition-colors ${
              categoryFilter === cat
                ? 'border-violet-400/60 bg-violet-500/20 text-white font-medium'
                : 'border-white/[0.08] bg-layer-1 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {cat === 'workspace' ? 'Mine' : cat.replace('-', ' ')}
          </button>
        ))}
        <span className="mx-1 h-5 w-px bg-white/10" aria-hidden />
        {SHAPES.map((shape) => (
          <button
            key={shape}
            type="button"
            onClick={() => setShapeFilter(shape)}
            aria-pressed={shapeFilter === shape}
            className={`rounded-full border px-3 py-1.5 font-mono text-[11px] transition-colors ${
              shapeFilter === shape
                ? 'border-violet-400/60 bg-violet-500/20 text-white'
                : 'border-white/[0.08] bg-layer-1 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {shape === 'all' ? 'Any shape' : shape}
          </button>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {visible.map((item) => {
          const ratio = item.aspect_ratio || '9:16';
          const shape = frameShape(ratio);
          const accent = presetString(item, 'accent') || '#ff5e1a';
          const highlight = presetString(item, 'highlight') || accent;
          const position = presetString(item, 'position') || 'bottom';
          const weight = presetString(item, 'weight') === 'regular' ? 'regular' : 'bold';
          const busy = applying === item.id;
          return (
            <article
              key={item.id}
              className="group flex flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-layer-1 transition-all hover:border-violet-500/45"
            >
              <div data-true-color className={`relative flex h-56 items-center justify-center bg-gradient-to-br ${backdropGradient(item.category)} p-3`}>
                <div className="absolute inset-x-3 top-3 z-10 flex items-center justify-between font-mono text-[10px]">
                  <span className="rounded-full border border-white/15 bg-black/55 px-2 py-0.5 capitalize text-orange-200">
                    {(item.category || 'template').replace('-', ' ')}
                  </span>
                  <span className="rounded-full bg-black/55 px-2 py-0.5 text-zinc-300">{ratio}</span>
                </div>
                <div
                  className={`relative flex max-h-full justify-center overflow-hidden rounded-lg border border-white/15 bg-gradient-to-b from-zinc-700/40 via-zinc-900/60 to-black/80 px-1.5 shadow-xl ${POSITION_CLASS[position] || POSITION_CLASS.bottom}`}
                  style={{ aspectRatio: shape.aspect, width: shape.width }}
                  aria-label={`${ratio} frame with ${position} captions`}
                >
                  <CaptionStylePreview
                    style={templateStyle(item)}
                    accent={accent}
                    highlight={highlight}
                    weight={weight}
                    words={ratio === '9:16' || ratio === '4:5' ? words.slice(0, 3) : words}
                    activeIndex={1}
                    fontSize={ratio === '16:9' ? 12 : ratio === '1:1' ? 10 : 8}
                    compact
                  />
                </div>
              </div>

              <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                <div>
                  <h3 className="text-sm font-semibold text-white">{item.title}</h3>
                  {item.description ? <p className="mt-1 line-clamp-2 text-xs text-zinc-400">{item.description}</p> : null}
                </div>
                <div className="grid gap-2">
                  <button
                    type="button"
                    onClick={() => void onUseOnClip(item)}
                    disabled={!clip || !!applying}
                    title={clip ? `Render clip ${clipIndex} again with this look` : 'Choose a clip above first'}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-violet-500 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
                    {busy ? 'Rendering…' : clip ? `Use on clip ${clipIndex}` : 'Use on a clip'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void onUseForNewClips(item)}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-orange-400/35 bg-orange-400/12 px-3 py-2 text-xs font-semibold text-orange-200 transition-colors hover:bg-orange-400/20"
                  >
                    <Sparkles className="h-3.5 w-3.5" /> Use for new clips
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {!loading && visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/12 bg-layer-1/60 py-12 text-center text-xs text-zinc-500">
          No templates match these filters.
        </div>
      ) : null}
    </div>
  );
}
