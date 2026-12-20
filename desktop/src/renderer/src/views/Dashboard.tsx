import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Link2, Plus, Upload } from 'lucide-react';
import * as api from '../lib/api';
import { pickLocalFile, isVideoFile } from '../lib/files';
import { formatClock, shortId } from '../lib/format';
import { takePendingFile } from '../lib/pending';
import { LANGUAGES, type Capabilities, type ProjectSummary } from '../lib/types';

export function Dashboard({
  projects,
  caps,
  onOpen,
  onCreated,
  initialUrl = '',
  initialAutoEdit = false,
  initialQuery = '',
}: {
  projects: ProjectSummary[];
  caps: Capabilities | null;
  onOpen: (id: string) => void;
  onCreated: (id: string) => Promise<void>;
  initialUrl?: string;
  initialAutoEdit?: boolean;
  initialQuery?: string;
}) {
  const [value, setValue] = useState(initialUrl);
  const [file, setFile] = useState<File | null>(null);
  const [query, setQuery] = useState(initialQuery);
  const [target, setTarget] = useState('auto');
  const [language, setLanguage] = useState('');
  const [transcript, setTranscript] = useState('');
  const [autoEdit, setAutoEdit] = useState(initialAutoEdit);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    if (initialUrl) setValue(initialUrl);
    if (initialAutoEdit) setAutoEdit(true);
    if (initialQuery) setQuery(initialQuery);
  }, [initialUrl, initialAutoEdit, initialQuery]);

  useEffect(() => {
    let cancelled = false;
    void takePendingFile().then((pending) => {
      if (!cancelled && pending) {
        setFile(pending);
        setValue(pending.name);
      }
    }).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const looksLikeUrl = useMemo(() => /^https?:\/\//i.test(value.trim()), [value]);

  async function chooseFile() {
    const next = await pickLocalFile('video');
    if (next) {
      setFile(next);
      setValue(next.name);
    }
  }

  async function submit(event?: FormEvent, forceAuto = false) {
    event?.preventDefault();
    setBusy(true);
    setError('');
    try {
      const runAuto = forceAuto || autoEdit;
      if (file || (!looksLikeUrl && file)) {
        if (!file) throw new Error('Choose a video file or paste a public URL');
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
        if (!caps?.features.url_import) throw new Error('URL import is unavailable until yt-dlp is installed');
        const result = await api.importUrl({
          url: value.trim(),
          query,
          language: language || null,
          target_length: target,
          auto_edit: runAuto,
        });
        await onCreated(result.id);
      } else {
        throw new Error('Drop a video link or upload a file');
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
    <div className="max-w-6xl mx-auto space-y-10">
      <div className="text-center pt-6">
        <p className="text-[11px] font-mono tracking-[0.22em] uppercase text-zinc-500">CLIPPER Studio</p>
        <h2 className="mt-3 text-4xl sm:text-5xl font-extrabold tracking-tight">Turn any footage into captioned short clips</h2>
        <p className="mt-3 text-zinc-400 max-w-2xl mx-auto">Paste a public link or drop a local file. CLIPPER scores moments, writes timed captions, and reframes the speaker on this PC.</p>
      </div>

      <form
        onSubmit={(event) => void submit(event)}
        onDragOver={(event) => { event.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragOver(false);
          const dropped = event.dataTransfer.files[0];
          if (dropped && isVideoFile(dropped)) {
            setFile(dropped);
            setValue(dropped.name);
          } else {
            setError('Drop an MP4, MOV, MKV, or WebM file');
          }
        }}
        className={`mx-auto max-w-3xl rounded-full border px-2 py-2 flex items-center gap-2 bg-[#141417] ${dragOver ? 'border-white/40' : 'border-white/[0.08]'}`}
      >
        <button type="button" onClick={() => void chooseFile()} className="w-10 h-10 rounded-full border border-white/10 grid place-items-center text-zinc-300 hover:bg-white/5" title="Upload a file">
          <Plus className="w-4 h-4" />
        </button>
        <div className="flex-1 flex items-center gap-2 min-w-0">
          {looksLikeUrl ? <Link2 className="w-4 h-4 text-zinc-500 shrink-0" /> : <Upload className="w-4 h-4 text-zinc-500 shrink-0" />}
          <input
            className="w-full bg-transparent outline-none text-sm placeholder:text-zinc-500"
            placeholder="Drop a video link or upload a file"
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              if (file && event.target.value !== file.name) setFile(null);
            }}
          />
        </div>
        <button disabled={busy} className="rounded-full bg-white text-black text-sm font-semibold px-4 py-2.5" type="submit">
          {busy ? 'Working…' : 'Get clips'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => { setAutoEdit(true); void submit(undefined, true); }}
          className={`rounded-full border text-sm font-semibold px-4 py-2.5 ${autoEdit ? 'border-white text-white' : 'border-white/20 text-zinc-200'}`}
        >
          Auto-edit
        </button>
      </form>

      <div className="mx-auto max-w-3xl rounded-2xl border border-white/[0.08] bg-[#141417] p-4 grid sm:grid-cols-2 gap-3">
        <label className="text-xs text-zinc-400 space-y-1">
          <span>Focus topic</span>
          <input className="w-full rounded-xl bg-black border border-white/[0.08] px-3 py-2 text-sm text-white" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Optional query" />
        </label>
        <label className="text-xs text-zinc-400 space-y-1">
          <span>Target length</span>
          <select className="w-full rounded-xl bg-black border border-white/[0.08] px-3 py-2 text-sm text-white" value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="auto">Auto 15–60s</option>
            <option value="short">Short 10–30s</option>
            <option value="medium">Medium 30–60s</option>
            <option value="long">Long 60–90s</option>
          </select>
        </label>
        <label className="text-xs text-zinc-400 space-y-1">
          <span>Language</span>
          <select className="w-full rounded-xl bg-black border border-white/[0.08] px-3 py-2 text-sm text-white" value={language} onChange={(e) => setLanguage(e.target.value)}>
            {LANGUAGES.map(([code, label]) => <option key={label} value={code}>{label}</option>)}
          </select>
        </label>
        <label className="text-xs text-zinc-400 space-y-1 sm:col-span-2">
          <span>Optional transcript JSON {caps?.features.auto_transcription ? '(Faster-Whisper can transcribe automatically)' : '(required until Faster-Whisper is installed)'}</span>
          <textarea className="w-full rounded-xl bg-black border border-white/[0.08] px-3 py-2 font-mono text-xs text-white" rows={3} value={transcript} onChange={(e) => setTranscript(e.target.value)} placeholder='[{"start":0,"end":1,"text":"Hello"}]' />
        </label>
        <p className="sm:col-span-2 text-[11px] text-zinc-500">Supported sources: YouTube, Vimeo, Twitch, Loom, Drive, and local MP4/MOV/MKV/WebM. Uploads are capped at 4 GiB unless CLIPPER_MAX_UPLOAD_MB is set.</p>
        {error ? <p className="sm:col-span-2 text-sm text-rose-400">{error}</p> : null}
      </div>

      <section>
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold">Projects</h3>
          <p className="text-xs text-zinc-500">{projects.length} local job{projects.length === 1 ? '' : 's'}</p>
        </div>
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {projects.map((project) => (
            <button key={project.id} type="button" onClick={() => onOpen(project.id)} className="text-left rounded-2xl border border-white/[0.08] bg-[#141417] overflow-hidden hover:border-white/20">
              <div className="aspect-video bg-black relative">
                {project.status === 'complete' ? (
                  <img src={`/projects/${project.id}/poster`} alt="" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full grid place-items-center text-xs text-zinc-500">{project.status}</div>
                )}
                <span className={`absolute top-2 right-2 rounded-full px-2 py-0.5 text-[10px] font-mono uppercase ${project.status === 'complete' ? 'bg-emerald-500/20 text-emerald-300' : project.status === 'failed' ? 'bg-rose-500/20 text-rose-300' : 'bg-amber-500/20 text-amber-200'}`}>
                  {project.status}
                </span>
              </div>
              <div className="p-3">
                <p className="font-medium truncate">{project.title || `Project ${shortId(project.id)}`}</p>
                <p className="text-xs text-zinc-500 mt-1">
                  {project.meta?.clip_count ?? 0} clips
                  {project.meta?.source?.duration ? ` · ${formatClock(project.meta.source.duration)}` : ''}
                </p>
                {project.error ? <p className="text-xs text-rose-400 mt-1 line-clamp-2">{project.error}</p> : null}
              </div>
            </button>
          ))}
        </div>
        {!projects.length ? <p className="text-sm text-zinc-500">No projects yet. Import a video to generate clips.</p> : null}
      </section>
    </div>
  );
}
