import { useEffect, useState } from 'react';
import { LayoutGrid, Plus, Sparkles } from 'lucide-react';
import * as api from '../lib/api';
import { shortId } from '../lib/format';
import type { GalleryItem, ProjectSummary } from '../lib/types';

export function GalleryView({ projects, offline }: { projects: ProjectSummary[]; offline: boolean }) {
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [search, setSearch] = useState('');
  const [projectId, setProjectId] = useState(projects[0]?.id || '');
  const [clipIndex, setClipIndex] = useState(1);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('workspace');
  const [status, setStatus] = useState('');

  async function load() {
    if (offline) return;
    try {
      setItems(await api.listGallery({ search: search.trim() || undefined }));
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Could not load gallery');
    }
  }

  useEffect(() => {
    void load();
  }, [offline]);

  async function onPublish() {
    if (!projectId || !title.trim()) return;
    try {
      await api.publishToGallery({ project_id: projectId, clip_index: clipIndex, title: title.trim(), category, aspect_ratio: '9:16' });
      setTitle('');
      await load();
      setStatus('Published to local gallery');
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Publish failed');
    }
  }

  async function onApply(id: string) {
    try {
      await api.applyGalleryTemplate(id);
      setStatus('Template cloned straight into your Brand Kit!');
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Apply template failed');
    }
  }

  if (offline) {
    return (
      <div className="max-w-3xl rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 text-sm text-amber-200 space-y-2">
        <p className="font-semibold">Local CLIPPER backend offline</p>
        <p className="text-xs text-amber-200/80">Start <code>python -m clipper.serve</code> to browse /api/gallery, publish clips, and clone templates to Brand Kit.</p>
      </div>
    );
  }

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white flex items-center gap-2">
            <LayoutGrid className="w-5 h-5 text-lime-400" /> Inspiration Gallery
          </h2>
          <p className="text-sm text-zinc-400">Browse 4 seeded presets + published workspace clips, and clone any style directly into your Brand Kit.</p>
          {status ? <p className="mt-2 text-xs font-mono text-lime-300">{status}</p> : null}
        </div>
        <div className="flex gap-2">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search templates..." className="rounded-xl bg-[#111114] border border-white/10 px-3 py-2 text-xs text-white" />
          <button type="button" onClick={load} className="rounded-xl border border-white/15 px-3 py-2 text-xs text-white hover:bg-white/10">Filter</button>
        </div>
      </div>

      {/* Publish a clip */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#111114] p-4 flex flex-wrap items-center gap-2 text-xs">
        <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className="rounded-xl bg-black border border-white/10 px-3 py-2 text-white">
          <option value="">Select project…</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{shortId(p.id)} · {p.status}</option>
          ))}
        </select>
        <input type="number" min={1} max={50} value={clipIndex} onChange={(e) => setClipIndex(Number(e.target.value) || 1)} className="w-20 rounded-xl bg-black border border-white/10 px-2.5 py-2 text-white" />
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Template title" className="flex-1 min-w-[160px] rounded-xl bg-black border border-white/10 px-3 py-2 text-white" />
        <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Category" className="w-32 rounded-xl bg-black border border-white/10 px-3 py-2 text-white" />
        <button type="button" onClick={onPublish} className="inline-flex items-center gap-1 rounded-xl bg-white text-black px-4 py-2 font-semibold">
          <Plus className="w-3.5 h-3.5" /> Publish
        </button>
      </section>

      <div className="grid md:grid-cols-2 gap-4">
        {items.map((item) => (
          <div key={item.id} className="rounded-2xl border border-white/[0.08] bg-[#111114] p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between text-[11px] font-mono text-zinc-500">
                <span className="text-lime-400">{item.category || 'preset'}</span>
                <span>{item.aspect_ratio || '9:16'}</span>
              </div>
              <h3 className="mt-1 text-base font-semibold text-white">{item.title}</h3>
              {item.description ? <p className="mt-1 text-xs text-zinc-400">{item.description}</p> : null}
            </div>
            <button type="button" onClick={() => onApply(item.id)} className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-lime-400/30 bg-lime-400/10 px-4 py-2 text-xs font-semibold text-lime-200 hover:bg-lime-400/20">
              <Sparkles className="w-3.5 h-3.5" /> Clone preset to Brand Kit
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
