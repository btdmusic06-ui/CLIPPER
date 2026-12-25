import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, LayoutGrid, Plus, Search, Sparkles } from 'lucide-react';
import { CaptionStylePreview } from '../components/CaptionStylePreview';
import * as api from '../lib/api';
import { shortId, type CaptionStyleId } from '../lib/format';
import type { GalleryItem, ProjectSummary } from '../lib/types';

const CATEGORIES = ['all', 'short-form', 'educational', 'podcast', 'social', 'workspace'] as const;

function resolveStyleFromItem(item: GalleryItem): { style: CaptionStyleId; accent: string; words: string[] } {
  const title = item.title.toLowerCase();
  const presetStyle = typeof item.preset?.caption_style === 'string' ? item.preset.caption_style : '';
  const presetAccent = typeof item.preset?.accent === 'string' ? item.preset.accent : '';
  if (presetStyle === 'pop' || title.includes('pop')) {
    return { style: 'pop', accent: presetAccent || '#ff5e1a', words: ['MAKE', 'IT', 'POP'] };
  }
  if (presetStyle === 'box-highlight' || title.includes('box')) {
    return { style: 'box-highlight', accent: presetAccent || '#A855F7', words: ['KEY', 'IDEA', 'HERE'] };
  }
  if (presetStyle === 'bold' || title.includes('bold')) {
    return { style: 'bold', accent: presetAccent || '#F59E0B', words: ['BOLD', 'HOOK', 'NOW'] };
  }
  if (presetStyle === 'bounce' || title.includes('bounce')) {
    return { style: 'bounce', accent: presetAccent || '#38BDF8', words: ['HOLD', 'WATCH', 'TIME'] };
  }
  if (presetStyle === 'clean' || title.includes('clean')) {
    return { style: 'clean', accent: presetAccent || '#E4E4E7', words: ['Clean', 'minimal', 'line'] };
  }
  return { style: 'karaoke', accent: presetAccent || '#ff5e1a', words: ['VIRAL', 'CLIP', 'READY'] };
}

function backdropGradient(category?: string): string {
  switch ((category || '').toLowerCase()) {
    case 'educational':
      return 'from-sky-900/50 via-[#151520] to-black';
    case 'podcast':
      return 'from-amber-900/45 via-[#17141b] to-black';
    case 'social':
      return 'from-fuchsia-900/50 via-[#1a1322] to-black';
    default:
      return 'from-violet-900/55 via-[#151320] to-black';
  }
}

export function GalleryView({
  projects,
  offline,
  onNotify,
}: {
  projects: ProjectSummary[];
  offline: boolean;
  onNotify?: (message: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [publishOpen, setPublishOpen] = useState(false);
  const [projectId, setProjectId] = useState(projects[0]?.id || '');
  const [clipIndex, setClipIndex] = useState(1);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('workspace');
  const [status, setStatus] = useState('');

  async function load() {
    if (offline) return;
    try {
      setItems(
        await api.listGallery({
          search: search.trim() || undefined,
          category: categoryFilter === 'all' ? undefined : categoryFilter,
        }),
      );
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Could not load gallery');
    }
  }

  useEffect(() => {
    void load();
  }, [offline, categoryFilter]);

  async function onPublish() {
    if (!projectId || !title.trim()) return;
    try {
      await api.publishToGallery({
        project_id: projectId,
        clip_index: clipIndex,
        title: title.trim(),
        category,
        aspect_ratio: '9:16',
      });
      setTitle('');
      setPublishOpen(false);
      await load();
      onNotify?.('Published clip style to Inspiration Gallery.', 'success');
    } catch (e) {
      onNotify?.(e instanceof Error ? e.message : 'Publish failed', 'error');
    }
  }

  async function onApply(item: GalleryItem) {
    try {
      await api.applyGalleryTemplate(item.id);
      setStatus(`Cloned "${item.title}" to Brand Kit`);
      onNotify?.(`Cloned "${item.title}" into your Brand Kit.`, 'success');
    } catch (e) {
      onNotify?.(e instanceof Error ? e.message : 'Apply template failed', 'error');
    }
  }

  if (offline) {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 text-sm text-amber-200 space-y-2">
        <p className="font-semibold">Local CLIPEX engine unavailable</p>
        <p className="text-xs text-amber-200/80">
          Restart the local engine from the sidebar to browse presets, publish workspace clips, and clone templates directly into your Brand Kit.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-bold text-white">
            <LayoutGrid className="h-5 w-5 text-violet-400" /> Inspiration Gallery
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            Preview curated creator presets and clone any look into your Brand Kit in one click.
          </p>
          {status ? <p className="mt-1.5 font-mono text-[11px] text-orange-300">{status}</p> : null}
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
              placeholder="Search styles…"
              className="w-48 rounded-xl border border-white/10 bg-layer-1 py-2 pl-8 pr-3 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-violet-500/60"
            />
          </div>
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs text-zinc-200 hover:bg-white/[0.08]"
          >
            Filter
          </button>
          <button
            type="button"
            onClick={() => setPublishOpen((v) => !v)}
            className="inline-flex items-center gap-2 rounded-xl bg-violet-500 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-400"
          >
            <Plus className="h-3.5 w-3.5" /> Publish Style
            {publishOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>
        </div>
      </div>

      {/* Collapsible Publish Bar */}
      {publishOpen ? (
        <section className="flex flex-wrap items-center gap-2 rounded-2xl border border-violet-500/30 bg-[#14131c] p-4 text-xs">
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="rounded-xl border border-white/10 bg-black/70 px-3 py-2 text-white"
          >
            <option value="">Select project…</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title || shortId(p.id)} · {p.status}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={1}
            max={50}
            value={clipIndex}
            onChange={(e) => setClipIndex(Number(e.target.value) || 1)}
            className="w-20 rounded-xl border border-white/10 bg-black/70 px-2.5 py-2 text-white"
            title="Clip index"
          />
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Preset title (e.g. Founder Hook)"
            className="min-w-[180px] flex-1 rounded-xl border border-white/10 bg-black/70 px-3 py-2 text-white"
          />
          <input
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Category"
            className="w-32 rounded-xl border border-white/10 bg-black/70 px-3 py-2 text-white"
          />
          <button
            type="button"
            onClick={() => void onPublish()}
            className="rounded-xl bg-white px-4 py-2 font-semibold text-black hover:bg-zinc-200"
          >
            Save to Gallery
          </button>
        </section>
      ) : null}

      {/* Category Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`rounded-full border px-4 py-1.5 text-xs capitalize transition-colors ${
              categoryFilter === cat
                ? 'border-violet-400/60 bg-violet-500/20 text-white font-medium'
                : 'border-white/[0.08] bg-layer-1 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Template Grid */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {items.map((item) => {
          const preview = resolveStyleFromItem(item);
          const ratio = item.aspect_ratio || '9:16';
          return (
            <article
              key={item.id}
              className="group flex flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-layer-1 transition-all hover:border-violet-500/45"
            >
              {/* Visual Frame Mock */}
              <div
                data-true-color
                className={`relative flex h-52 items-center justify-center bg-gradient-to-br ${backdropGradient(item.category)} p-4`}
              >
                <div className="absolute inset-x-3 top-3 flex items-center justify-between font-mono text-[10px]">
                  <span className="rounded-full border border-white/15 bg-black/55 px-2 py-0.5 capitalize text-orange-200 backdrop-blur-sm">
                    {item.category || 'preset'}
                  </span>
                  <span className="rounded-full bg-black/55 px-2 py-0.5 text-zinc-300 backdrop-blur-sm">
                    {ratio}
                  </span>
                </div>
                <div className="rounded-xl border border-white/10 bg-black/40 p-4 backdrop-blur-xs shadow-xl">
                  <CaptionStylePreview
                    style={preview.style}
                    accent={preview.accent}
                    words={preview.words}
                    activeIndex={1}
                    fontSize={16}
                  />
                </div>
              </div>

              <div className="flex flex-1 flex-col justify-between gap-4 p-4">
                <div>
                  <h3 className="text-sm font-semibold text-white">{item.title}</h3>
                  {item.description ? (
                    <p className="mt-1 line-clamp-2 text-xs text-zinc-400">{item.description}</p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => void onApply(item)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-orange-400/35 bg-orange-400/12 px-3 py-2 text-xs font-semibold text-orange-200 transition-colors hover:bg-orange-400/20"
                >
                  <Sparkles className="h-3.5 w-3.5" /> Clone to Brand Kit
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/12 bg-layer-1/60 py-12 text-center text-xs text-zinc-500">
          No presets match this filter.
        </div>
      ) : null}
    </div>
  );
}
