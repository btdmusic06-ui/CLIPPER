import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  BarChart2,
  Box,
  CalendarDays,
  Clapperboard,
  FlaskConical,
  FolderOpen,
  Home,
  KeyRound,
  Languages,
  LayoutGrid,
  Library,
  Link2,
  Palette,
  PersonStanding,
  Scissors,
  Search,
  SlidersHorizontal,
  Sparkles,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import * as api from '../lib/api';
import { shortId } from '../lib/format';
import type { CatalogHit, ProjectSummary } from '../lib/types';

export interface CommandSearchModalProps {
  open: boolean;
  projects: ProjectSummary[];
  offline: boolean;
  isAdmin?: boolean;
  onClose: () => void;
  onOpenProject: (projectId: string) => void;
  onNavigate: (view: string, producerTab?: 'produce' | 'comments' | 'thumbnails' | 'captions' | 'dubbing' | 'search') => void;
}

const QUICK_COMMANDS: Array<{
  id: string;
  label: string;
  hint: string;
  view: string;
  producerTab?: 'produce' | 'comments' | 'thumbnails' | 'captions' | 'dubbing' | 'search';
  icon: typeof Home;
}> = [
  { id: 'home', label: 'Go to Home', hint: 'Import URL or file', view: 'home', icon: Home },
  { id: 'edit', label: 'Edit', hint: 'Import to the timeline or resume an edit', view: 'edit', icon: Scissors },
  { id: 'projects', label: 'My Projects', hint: 'Collections, favorites & clips', view: 'projects', icon: FolderOpen },
  { id: 'brand', label: 'Brand Kit', hint: 'Caption presets & colors', view: 'brand', icon: Palette },
  { id: 'assets', label: 'Asset library', hint: 'Logos, intros, B-roll & music', view: 'assets', icon: Library },
  { id: 'effects', label: 'Effects in editor', hint: 'Choose a project to apply timeline effects', view: 'effects', icon: Wand2 },
  { id: 'calendar', label: 'Calendar', hint: 'Schedule social queue', view: 'calendar', icon: CalendarDays },
  { id: 'analytics', label: 'Analytics', hint: 'Project & clip output metrics', view: 'analytics', icon: BarChart2 },
  { id: 'socials', label: 'Social accounts', hint: 'Channel bundles & webhooks', view: 'socials', icon: Link2 },
  { id: 'labs', label: 'CLIPEX Labs', hint: 'All experimental AI tools', view: 'labs', icon: FlaskConical },
  { id: 'tools', label: 'All Tools', hint: 'Everything CLIPEX can make', view: 'tools', icon: LayoutGrid },
  { id: 'creative', label: 'Creative Studio', hint: 'Posts, stories and carousels', view: 'creative', icon: Palette },
  { id: 'faceless', label: 'AI Video Studio: Faceless', hint: 'Script to narrated video', view: 'faceless', icon: Clapperboard },
  { id: 'scene3d', label: 'AI Video Studio: 3D Scenes', hint: 'Rendered 3D scene with your camera', view: 'scene3d', icon: Box },
  { id: 'aiSettings', label: 'Settings', hint: 'AI connections and your own API keys', view: 'aiSettings', icon: SlidersHorizontal },
  { id: 'videogen', label: 'AI Video Studio: Cinematic', hint: 'Live → animated world & text/image-to-video', view: 'videogen', icon: Sparkles },
  { id: 'film3d', label: 'AI Video Studio: 3D films (Stickman & Freestyle)', hint: 'Animated 3D Stickman & Freestyle films with local voices', view: 'film3d', icon: PersonStanding },
  { id: 'producer', label: 'AI Producer', hint: 'Multi-clip & reference style', view: 'producer', producerTab: 'produce', icon: Wand2 },
  { id: 'search', label: 'ClipAnything Search', hint: 'Find moments across footage', view: 'producer', producerTab: 'search', icon: Sparkles },
  { id: 'dubbing', label: 'AI Dubbing', hint: 'Offline voice dubbing', view: 'producer', producerTab: 'dubbing', icon: Languages },
  { id: 'gallery', label: 'Clip templates', hint: 'Caption and layout looks for your clips', view: 'gallery', icon: LayoutGrid },
  { id: 'teams', label: 'Teams & RBAC', hint: 'Members & audit logs', view: 'teams', icon: Users },
  { id: 'assistant-review', label: 'Connect an AI assistant', hint: 'Local review · Claude, Codex, Cursor, OpenCode & Freebuff', view: 'api', icon: KeyRound },
  { id: 'api', label: 'API & Webhooks', hint: 'Keys & event webhooks', view: 'api', icon: KeyRound },
  { id: 'engines', label: 'Local Engines', hint: 'GPU, Whisper & FFmpeg status', view: 'engines', icon: Activity },
];

export function CommandSearchModal({
  open,
  projects,
  offline,
  isAdmin = false,
  onClose,
  onOpenProject,
  onNavigate,
}: CommandSearchModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [catalogHits, setCatalogHits] = useState<CatalogHit[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setCatalogHits([]);
    window.setTimeout(() => inputRef.current?.focus(), 20);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || offline) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setCatalogHits([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await api.searchCatalog({ q: trimmed, limit: 8 });
        if (!cancelled) setCatalogHits(res.results || []);
      } catch {
        if (!cancelled) setCatalogHits([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, open, offline]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const matchedProjects = projects.filter((p) => {
    if (!q) return true;
    return p.id.toLowerCase().includes(q) || (p.title || '').toLowerCase().includes(q) || p.status.toLowerCase().includes(q);
  }).slice(0, 6);

  const matchedCommands = QUICK_COMMANDS.filter((item) => isAdmin || item.id !== 'engines').filter((cmd) => {
    if (!q) return true;
    return cmd.label.toLowerCase().includes(q) || cmd.hint.toLowerCase().includes(q);
  });

  return (
    <div
      className="studio-overlay fixed inset-0 z-50 flex items-start justify-center bg-black/70 px-4 pt-20 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="studio-dialog w-full max-w-2xl overflow-hidden rounded-2xl border border-white/12 bg-layer-1 shadow-[0_24px_80px_rgba(4,7,24,0.32)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-white/[0.08] px-4 py-3.5">
          <Search className="h-4 w-4 shrink-0 text-zinc-400" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search projects, spoken transcript lines, or jump to a tool…"
            className="min-w-0 flex-1 bg-transparent text-sm text-white placeholder:text-zinc-500 outline-none"
          />
          <kbd className="hidden sm:inline-flex rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
            ESC
          </kbd>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-white/[0.06] hover:text-white"
            aria-label="Close search"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[440px] overflow-y-auto p-2 space-y-3">
          {matchedProjects.length > 0 ? (
            <div>
              <p className="px-2.5 pb-1 text-[10px] font-mono uppercase tracking-[0.16em] text-zinc-500">
                Projects
              </p>
              <div className="space-y-0.5">
                {matchedProjects.map((project) => (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => {
                      onOpenProject(project.id);
                      onClose();
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-white/[0.06]"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <FolderOpen className="h-4 w-4 shrink-0 text-zinc-300" />
                      <span className="truncate text-zinc-100">{project.title || `Project ${shortId(project.id)}`}</span>
                    </div>
                    <span className="shrink-0 rounded-full border border-white/10 px-2 py-0.5 font-mono text-[10px] text-zinc-400">
                      {project.meta?.clip_count ? `${project.meta.clip_count} clip${project.meta.clip_count === 1 ? '' : 's'} · ` : ''}
                      {project.status}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {searching || catalogHits.length > 0 ? (
            <div>
              <p className="px-2.5 pb-1 text-[10px] font-mono uppercase tracking-[0.16em] text-zinc-500">
                Transcript &amp; Visual Catalog {searching ? '· Searching…' : ''}
              </p>
              <div className="space-y-0.5">
                {catalogHits.map((hit, idx) => (
                  <button
                    key={`${hit.project_id}-${hit.clip_index}-${idx}`}
                    type="button"
                    onClick={() => {
                      onOpenProject(hit.project_id);
                      onClose();
                    }}
                    className="flex w-full flex-col gap-0.5 rounded-xl px-3 py-2 text-left transition-colors hover:bg-white/[0.06]"
                  >
                    <span className="font-mono text-[11px] text-orange-400">
                      {shortId(hit.project_id)}{hit.clip_index ? ` · Clip #${hit.clip_index}` : ''}
                    </span>
                    <span className="line-clamp-1 text-xs text-zinc-300">{hit.text}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {matchedCommands.length > 0 ? (
            <div>
              <p className="px-2.5 pb-1 text-[10px] font-mono uppercase tracking-[0.16em] text-zinc-500">
                Quick Jump
              </p>
              <div className="grid sm:grid-cols-2 gap-1">
                {matchedCommands.map((cmd) => {
                  const Icon = cmd.icon;
                  return (
                    <button
                      key={cmd.id}
                      type="button"
                      onClick={() => {
                        onNavigate(cmd.view, cmd.producerTab);
                        onClose();
                      }}
                      className="flex items-center gap-2 rounded-2xl p-2 text-left transition-colors hover:bg-white/[0.06]"
                    >
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-white/[0.08] bg-white/[0.04] text-zinc-300">
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-medium text-zinc-100">{cmd.label}</span>
                        <span className="block truncate text-[11px] text-zinc-500">{cmd.hint}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {!matchedProjects.length && !catalogHits.length && !matchedCommands.length && !searching ? (
            <p className="py-8 text-center text-xs text-zinc-500">No matches found for &ldquo;{query}&rdquo;.</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
