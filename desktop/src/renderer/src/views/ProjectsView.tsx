import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Crown,
  Download,
  Folder,
  Heart,
  Plus,
  Scissors,
  Trash2,
} from 'lucide-react';
import { DemoPreviewModal, type PreviewModalItem } from '../components/DemoPreviewModal';
import * as api from '../lib/api';
import { DEMO_PROJECTS } from '../lib/demoProjects';
import { shortId } from '../lib/format';
import type { Account, Capabilities, ProjectSummary } from '../lib/types';

interface LocalCollection {
  id: string;
  name: string;
}

const COLLECTIONS_KEY = 'clipper_collections_v1';
const FAVORITES_KEY = 'clipper_favorites_v1';
const AUTOSAVE_KEY = 'clipper_autosave_v1';

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function ProjectsView({
  projects,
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
  onOpenUpgrade?: () => void;
  onNotify?: (message: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [tab, setTab] = useState<'all' | 'collections' | 'projects'>('all');
  const [collections, setCollections] = useState<LocalCollection[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [autoSave, setAutoSave] = useState(true);
  const [creatingCollection, setCreatingCollection] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [zippingId, setZippingId] = useState<string | null>(null);
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const [previewItem, setPreviewItem] = useState<PreviewModalItem | null>(null);

  useEffect(() => {
    setCollections(readJsonStorage<LocalCollection[]>(COLLECTIONS_KEY, []));
    setFavorites(readJsonStorage<string[]>(FAVORITES_KEY, []));
    setAutoSave(readJsonStorage<boolean>(AUTOSAVE_KEY, true));
  }, []);

  const totalClips = useMemo(
    () => projects.reduce((sum, p) => sum + (p.meta?.clip_count ?? 0), 0),
    [projects],
  );

  const visibleProjects = useMemo(() => {
    const alive = projects.filter((p) => !deletedIds.includes(p.id));
    if (!favoritesOnly) return alive;
    return alive.filter((p) => favorites.includes(p.id));
  }, [projects, favorites, favoritesOnly, deletedIds]);

  const latestCompleted = useMemo(
    () => projects.find((p) => p.status === 'complete'),
    [projects],
  );

  function toggleFavorite(id: string) {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      try {
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      } catch {
        /* ignore quota errors */
      }
      return next;
    });
  }

  function addCollection() {
    const trimmed = newCollectionName.trim();
    if (!trimmed) return;
    const next = [...collections, { id: `${Date.now()}`, name: trimmed }];
    setCollections(next);
    setNewCollectionName('');
    setCreatingCollection(false);
    try {
      localStorage.setItem(COLLECTIONS_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota errors */
    }
    onNotify?.(`Collection "${trimmed}" created.`, 'success');
  }

  function removeCollection(id: string) {
    const next = collections.filter((c) => c.id !== id);
    setCollections(next);
    try {
      localStorage.setItem(COLLECTIONS_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota errors */
    }
  }

  function toggleAutoSave() {
    const next = !autoSave;
    setAutoSave(next);
    try {
      localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota errors */
    }
    onNotify?.(next ? 'Auto-save enabled.' : 'Auto-save paused.', 'info');
  }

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

  const totalCollectionsCount = 1 + collections.length; // Favorites + user collections

  return (
    <div className="mx-auto max-w-[1160px] space-y-6 pb-16">
      <div className="space-y-4">
        <h2 className="text-[22px] font-bold tracking-tight text-white">My projects</h2>

        {/* Underline Tabs */}
        <div className="flex items-center gap-6 border-b border-white/[0.06] text-[13px]">
          <button
            type="button"
            onClick={() => {
              setTab('all');
              setFavoritesOnly(false);
            }}
            className={`pb-2.5 font-medium transition-colors border-b-2 -mb-px ${
              tab === 'all' ? 'border-white text-white' : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => setTab('collections')}
            className={`pb-2.5 font-medium transition-colors border-b-2 -mb-px ${
              tab === 'collections' ? 'border-white text-white' : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Collections ({totalCollectionsCount})
          </button>
          <button
            type="button"
            onClick={() => setTab('projects')}
            className={`pb-2.5 font-medium transition-colors border-b-2 -mb-px ${
              tab === 'projects' ? 'border-white text-white' : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Projects ({projects.length})
          </button>
        </div>
      </div>

      {/* Collections Section */}
      {tab === 'all' || tab === 'collections' ? (
        <section className="space-y-3">
          <h3 className="text-[13px] font-medium text-zinc-400">Collections</h3>
          <div className="flex flex-wrap gap-2">
            {creatingCollection ? (
              <div className="flex h-[64px] w-[260px] items-center gap-2 rounded-xl border border-white/25 bg-layer-2 px-3">
                <input
                  autoFocus
                  value={newCollectionName}
                  onChange={(e) => setNewCollectionName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') addCollection();
                    if (e.key === 'Escape') setCreatingCollection(false);
                  }}
                  placeholder="Collection name…"
                  className="min-w-0 flex-1 bg-transparent text-xs text-white placeholder:text-zinc-500 outline-none"
                />
                <button
                  type="button"
                  onClick={addCollection}
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white text-canvas"
                  aria-label="Save collection"
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setCreatingCollection(true)}
                className="flex h-[64px] min-w-[228px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-dashed border-white/15 bg-layer-1 px-6 text-[13px] font-medium text-zinc-300 transition-colors hover:border-white/30 hover:text-white"
              >
                <Plus className="h-4 w-4 shrink-0 text-zinc-400" />
                <span>Add new collection</span>
                <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setFavoritesOnly((v) => !v);
                setTab('all');
              }}
              className={`flex h-[64px] w-[220px] items-center gap-2 rounded-xl border px-4 text-left transition-colors ${
                favoritesOnly
                  ? 'border-white/40 bg-layer-3'
                  : 'border-white/[0.08] bg-layer-2 hover:border-white/20'
              }`}
            >
              <Heart className="h-4 w-4 shrink-0 fill-white text-white" />
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold text-white">Favorites</p>
                <p className="text-[11px] text-zinc-500">
                  {favorites.length} clip{favorites.length === 1 ? '' : 's'}
                </p>
              </div>
            </button>

            {collections.map((collection) => (
              <div
                key={collection.id}
                className="group flex h-[64px] w-[220px] items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-layer-2 px-4"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <Folder className="h-4 w-4 shrink-0 text-zinc-300" />
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold text-white">{collection.name}</p>
                    <p className="text-[11px] text-zinc-500">Collection</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => removeCollection(collection.id)}
                  className="rounded p-1 text-zinc-500 opacity-0 transition-opacity hover:text-rose-400 group-hover:opacity-100"
                  title="Remove collection"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Projects Section */}
      {tab === 'all' || tab === 'projects' ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[13px] font-medium text-zinc-400">
              {favoritesOnly ? 'Favorite projects' : 'Projects'}
            </h3>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="mr-1 font-mono text-[11px] text-zinc-500">
                {projects.length} project{projects.length === 1 ? '' : 's'} · {totalClips} clip{totalClips === 1 ? '' : 's'}
              </span>

              <button
                type="button"
                onClick={toggleAutoSave}
                className="inline-flex items-center gap-2 rounded-lg border border-white/[0.08] bg-layer-2 px-3 py-1.5 font-medium text-zinc-200 hover:bg-layer-3"
              >
                <span className={`h-1.5 w-1.5 rounded-full ${autoSave ? 'bg-orange-400' : 'bg-zinc-500'}`} />
                Auto-save
              </button>

              <button
                type="button"
                onClick={onNewImport}
                className="relative inline-flex items-center gap-2 rounded-lg border border-white/[0.08] bg-layer-2 px-3 py-1.5 font-medium text-zinc-200 hover:bg-layer-3"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-zinc-400" />
                Auto-import
                <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-red-500" />
              </button>

              <button
                type="button"
                onClick={() => (latestCompleted ? onEdit(latestCompleted.id) : onNewImport())}
                className="inline-flex items-center gap-2 rounded-lg border border-white/[0.08] bg-layer-2 px-3 py-1.5 font-medium text-zinc-100 hover:bg-layer-3"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create in Editor</span>
                <Crown className="h-3.5 w-3.5 text-amber-400" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Start with a Recipe Dashed Tile */}
            <button
              type="button"
              onClick={onNewImport}
              className="flex aspect-video flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/15 bg-layer-1 text-[13px] font-medium text-zinc-300 transition-colors hover:border-white/30 hover:text-white"
            >
              <Plus className="h-5 w-5 text-zinc-400" />
              <span>Start with a Recipe</span>
            </button>

            {/* Real User Projects */}
            {visibleProjects.map((project) => {
              const isComplete = project.status === 'complete';
              const isFav = favorites.includes(project.id);
              return (
                <article key={project.id} className="group space-y-2">
                  <div className="relative aspect-video overflow-hidden rounded-2xl border border-white/[0.08] bg-black">
                    <button
                      type="button"
                      onClick={() => onOpenResults(project.id)}
                      className="block h-full w-full text-left"
                    >
                      {isComplete ? (
                        <img
                          src={`/projects/${project.id}/poster`}
                          alt=""
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="grid h-full w-full place-items-center bg-layer-2 text-xs capitalize text-zinc-400">
                          {project.status === 'needs_source' ? 'Needs video file' : project.status}
                        </div>
                      )}
                    </button>

                    <div className="absolute right-2 top-2 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={() => toggleFavorite(project.id)}
                        aria-label={isFav ? 'Remove from favorites' : 'Add to favorites'}
                        className="grid h-7 w-7 place-items-center rounded-lg bg-black/75 text-white backdrop-blur-sm hover:bg-black"
                      >
                        <Heart className={`h-3.5 w-3.5 ${isFav ? 'fill-white text-white' : 'text-zinc-200'}`} />
                      </button>
                      {isComplete ? (
                        <>
                          <button
                            type="button"
                            onClick={() => onEdit(project.id)}
                            aria-label="Edit project"
                            className="grid h-7 w-7 place-items-center rounded-lg bg-black/75 text-white backdrop-blur-sm hover:bg-black"
                          >
                            <Scissors className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={zippingId === project.id}
                            onClick={() => void downloadZip(project)}
                            aria-label="Download ZIP"
                            className="grid h-7 w-7 place-items-center rounded-lg bg-black/75 text-white backdrop-blur-sm hover:bg-black disabled:opacity-50"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                        </>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => {
                          if (!window.confirm('Delete this project and all generated clips?')) return;
                          void api
                            .deleteProject(project.id)
                            .then(() => {
                              setDeletedIds((prev) => [...prev, project.id]);
                              onNotify?.('Project deleted.', 'success');
                            })
                            .catch((err) => {
                              onNotify?.(err instanceof Error ? err.message : 'Delete failed', 'error');
                            });
                        }}
                        aria-label="Delete project"
                        className="grid h-7 w-7 place-items-center rounded-lg bg-black/75 text-rose-300 backdrop-blur-sm hover:bg-rose-600/80 hover:text-white"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenResults(project.id)}
                    className="block w-full text-left"
                  >
                    <p className="truncate text-[13px] font-semibold text-white">
                      {project.title || `Project ${shortId(project.id)}`}
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      {project.meta?.clip_count ?? 0} clip{(project.meta?.clip_count ?? 0) === 1 ? '' : 's'} · {project.status === 'needs_source' ? 'Needs video file' : project.status}
                    </p>
                  </button>
                </article>
              );
            })}

            {/* Demo Projects (shown in All tab or when user has 0 projects) */}
            {!favoritesOnly && (tab === 'all' || projects.length === 0)
              ? DEMO_PROJECTS.map((demo) => (
                  <button
                    key={demo.id}
                    type="button"
                    onClick={() =>
                      setPreviewItem({
                        id: demo.id,
                        title: demo.title,
                        video: demo.video,
                        poster: demo.poster,
                        summary: demo.summary,
                        clips: demo.clips,
                        score: demo.score,
                        captionPreset: demo.captionPreset,
                        ctaLabel: 'Start clipping now',
                      })
                    }
                    className="group space-y-2 text-left"
                  >
                    <div className="relative aspect-video overflow-hidden rounded-2xl border border-white/[0.08] bg-black">
                      <img
                        src={demo.poster}
                        alt={demo.title}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    </div>
                    <div>
                      <p className="truncate text-[13px] font-semibold text-white">{demo.title}</p>
                      <p className="mt-0.5 text-[11px] text-zinc-500">Demo project | {demo.clips} clips</p>
                    </div>
                  </button>
                ))
              : null}
          </div>
        </section>
      ) : null}

      <DemoPreviewModal
        item={previewItem}
        onClose={() => setPreviewItem(null)}
        onAction={onNewImport}
      />
    </div>
  );
}
