import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Film, Loader2, Scissors, Upload } from 'lucide-react';
import * as api from '../lib/api';
import { draftClips, titleFromFile, waitUntilEditable } from '../lib/editImport';
import { shortId } from '../lib/format';
import type { ProjectSummary } from '../lib/types';
import { draftKeys } from '../workspace/drafts';

const nameOf = (project: ProjectSummary): string => project.title || project.query || `Project ${shortId(project.id)}`;

/** Edit: import a video straight to the timeline, or carry on with an existing one. */
export function EditHubView({
  projects,
  owner,
  offline,
  canImport,
  onOpenEditor,
  onImported,
  onClipLongVideo,
  onNotify,
}: {
  projects: ProjectSummary[];
  owner?: string;
  offline: boolean;
  /** Whether this engine can prepare a video without clipping it. */
  canImport: boolean;
  onOpenEditor: (projectId: string, clipIndex: number) => void;
  /** Called once the import is accepted, so the project list can refresh. */
  onImported: () => void;
  onClipLongVideo: () => void;
  onNotify: (message: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [phase, setPhase] = useState<'idle' | 'uploading' | 'preparing'>('idle');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [drafts, setDrafts] = useState<Map<string, number[]>>(new Map());
  const picker = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  const busy = phase !== 'idle';

  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);
  useEffect(() => {
    let current = true;
    setDrafts(new Map());
    draftKeys().then((keys) => current && setDrafts(draftClips(keys, owner))).catch(() => undefined);
    return () => void (current = false);
  }, [owner]);

  async function importVideo(file: File | undefined): Promise<void> {
    if (!file || busy || !canImport || offline) return;
    setError('');
    setName(file.name);
    setPhase('uploading');
    try {
      const video = document.createElement('video');
      const url = URL.createObjectURL(file);
      try {
        await new Promise<void>((resolve, reject) => {
          video.preload = 'metadata';
          video.onloadedmetadata = () => resolve();
          video.onerror = () => reject(new Error('Could not read this video’s duration. Choose another file.'));
          video.src = url;
        });
        if (!Number.isFinite(video.duration) || video.duration <= 0 || video.duration > 120) {
          throw new Error('Choose a video up to 120 seconds long, or use Clip a long video.');
        }
      } finally {
        URL.revokeObjectURL(url);
      }
      if (!alive.current) return;
      let limited = false;
      const { id } = await api.importForEditing(file, titleFromFile(file.name));
      onImported();
      if (!alive.current) return onNotify(`${file.name} is being prepared. Find it in My Projects.`, 'info');
      setPhase('preparing');
      if (await waitUntilEditable(id, { getProject: async (projectId) => {
        const project = await api.getProject(projectId);
        limited = Boolean(project.meta?.manual_import?.limited);
        return project;
      }, isAlive: () => alive.current })) {
        onImported();
        if (limited && !window.confirm('Only the first 120 seconds are editable. The full original is saved. Open the shortened timeline?')) return;
        onOpenEditor(id, 1);
      }
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'This video could not be imported.';
      if (alive.current) setError(message);
      else onNotify(message, 'error');
    } finally {
      if (alive.current) setPhase('idle');
    }
  }

  const ready = projects.filter((project) => project.status === 'complete');
  // Projects with a saved draft come first; both groups stay newest first.
  const resumable = [...ready.filter((p) => drafts.has(p.id)), ...ready.filter((p) => !drafts.has(p.id))];

  return (
    <div className="mx-auto max-w-[1160px] space-y-8 pb-16">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-white">Edit</h2>
        <p className="mt-1 text-sm text-zinc-400">Bring in a video and start cutting, or carry on where you left off.</p>
      </div>

      <section
        aria-label="Import to the timeline"
        onDragOver={(event) => {
          event.preventDefault();
          if (canImport && !offline && !busy) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          void importVideo(event.dataTransfer.files[0]);
        }}
        className={`flex flex-wrap items-center justify-between gap-5 rounded-2xl border border-dashed p-6 transition-colors ${
          dragging ? 'border-orange-400 bg-orange-400/10' : 'border-white/15 bg-layer-1'
        }`}
      >
        <div className="min-w-0 max-w-xl">
          <h3 className="text-base font-semibold text-white">Import a video to the timeline</h3>
          <p role="status" className="mt-1 break-words text-sm text-zinc-400">
            {phase === 'uploading'
              ? `Importing ${name}…`
              : phase === 'preparing'
                ? `Preparing ${name}. The editor opens when it is ready.`
                : offline
                  ? 'Reconnect the local engine to import a video.'
                  : canImport
                    ? 'Drop or choose a video up to 120 seconds long. No automatic clipping or captions.'
                    : 'Straight-to-timeline import is not available on this engine. Import from Home instead, then open the result here.'}
          </p>
          {error ? <p role="alert" className="mt-2 text-sm text-rose-200">{error}</p> : null}
        </div>
        <input
          ref={picker}
          type="file"
          accept="video/*,.mkv,.mov,.mp4,.webm"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            void importVideo(file);
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          {canImport ? (
            <button
              type="button"
              disabled={busy || offline}
              onClick={() => picker.current?.click()}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-canvas transition-colors hover:bg-zinc-200 disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              {busy ? 'Importing' : 'Import video'}
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClipLongVideo}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/10 bg-layer-2 px-4 text-sm font-medium text-zinc-200 hover:bg-layer-3"
          >
            <Scissors className="h-4 w-4" /> Clip a long video
          </button>
        </div>
      </section>

      <section aria-labelledby="edit-resume">
        <h3 id="edit-resume" className="text-base font-semibold text-white">Resume a timeline</h3>
        {resumable.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-white/[0.08] bg-layer-1 p-6 text-sm text-zinc-400">
            Nothing to resume yet. Finished projects appear here.
          </p>
        ) : (
          <ul className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {resumable.map((project) => {
              const clips = drafts.get(project.id);
              const count = project.meta?.clip_count ?? 0;
              return (
                <li key={project.id} className="overflow-hidden rounded-2xl border border-white/[0.08] bg-layer-1">
                  <button type="button" onClick={() => onOpenEditor(project.id, clips?.[0] ?? 1)} className="group block w-full text-left">
                    <span className="relative grid aspect-video place-items-center overflow-hidden bg-black">
                      <Film className="h-6 w-6 text-zinc-600" aria-hidden="true" />
                      <img src={`/projects/${project.id}/poster`} alt="" loading="lazy" onError={(event) => { event.currentTarget.hidden = true; }}
                        className="absolute inset-0 h-full w-full object-cover" />
                    </span>
                    <span className="block p-3">
                      <span className="block truncate text-[13px] font-semibold text-white">{nameOf(project)}</span>
                      <span className="mt-1 flex items-center justify-between gap-2 text-[11px] text-zinc-400">
                        {clips ? `Saved draft${count > 1 ? ` · clip ${clips[0]}` : ''}` : `${count} clip${count === 1 ? '' : 's'}`}
                        <ArrowRight className="h-3.5 w-3.5 group-hover:text-white" aria-hidden="true" />
                      </span>
                    </span>
                  </button>
                  {clips && clips.length > 1 ? (
                    <div className="flex flex-wrap gap-1.5 px-3 pb-3">
                      {clips.slice(1).map((clip) => (
                        <button key={clip} type="button" onClick={() => onOpenEditor(project.id, clip)}
                          className="rounded-lg border border-white/10 bg-layer-2 px-2 py-1 text-[11px] text-zinc-300 hover:text-white">
                          Draft · clip {clip}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
