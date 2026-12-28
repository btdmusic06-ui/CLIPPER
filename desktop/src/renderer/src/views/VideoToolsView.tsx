import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Eraser, Film, Loader2, Ratio, RefreshCw, Trash2, Turtle, Upload, Vibrate, X } from 'lucide-react';
import * as api from '../lib/api';
import { shareOrSaveMediaUrl } from '../lib/files';
import type { Capabilities, VideoToolId, VideoToolJob, VideoToolsStatus } from '../lib/types';
import { clearPendingVideoTool, formatBytes, formatSeconds, peekPendingVideoTool, VIDEO_TOOL_IDS } from '../lib/videoTools';

const ACCEPT = 'video/mp4,video/quicktime,video/webm,video/x-matroska,video/x-msvideo,.mp4,.mov,.m4v,.webm,.mkv,.avi';
const CHECKER = 'repeating-conic-gradient(#d4d4d8 0% 25%, #f4f4f5 0% 50%) 50% / 20px 20px';
const DEFAULT_LIMITS: Record<VideoToolId, number> = { stabilize: 300, slow_motion: 20, resize: 600, remove_background: 30 };

const TOOL_INFO: Record<VideoToolId, { title: string; blurb: string; icon: typeof Film }> = {
  stabilize: { title: 'Stabilize', blurb: 'Steady shaky handheld footage.', icon: Vibrate },
  slow_motion: { title: 'Slow motion', blurb: 'Slow a moment down 2x or 4x.', icon: Turtle },
  resize: { title: 'Resize', blurb: 'Change the shape for any platform.', icon: Ratio },
  remove_background: { title: 'Remove background', blurb: 'Cut the person out of a short clip.', icon: Eraser },
};

type Option<T> = { value: T; label: string; hint?: string; disabled?: boolean };

function Choice<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<Option<T>>;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="text-xs font-medium text-zinc-400">{label}</legend>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {options.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={String(option.value)}
              type="button"
              aria-pressed={active}
              disabled={option.disabled}
              onClick={() => onChange(option.value)}
              className={`rounded-xl border px-3 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                active ? 'border-sky-300/60 bg-sky-400/10 text-white' : 'border-white/[0.09] bg-layer-3 text-zinc-200 hover:border-white/25'
              }`}
            >
              <span className="block text-[13px] font-medium">{option.label}</span>
              {option.hint ? <span className="mt-0.5 block text-[11px] leading-snug text-zinc-400">{option.hint}</span> : null}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/[0.09] bg-layer-3 px-3 py-2.5">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="mt-0.5 h-4 w-4 accent-sky-400" />
      <span>
        <span className="block text-[13px] font-medium text-white">{label}</span>
        {hint ? <span className="mt-0.5 block text-[11px] leading-snug text-zinc-400">{hint}</span> : null}
      </span>
    </label>
  );
}

function isActive(job: VideoToolJob): boolean {
  return job.status === 'uploading' || job.status === 'queued' || job.status === 'working';
}

function describeOptions(job: VideoToolJob): string {
  const o = job.options;
  if (job.tool === 'stabilize') return o.strength === 'strong' ? 'Strong' : 'Gentle';
  if (job.tool === 'slow_motion') return `${o.factor}x slower${o.smooth ? ', smooth' : ''}`;
  if (job.tool === 'resize') return `${o.aspect}, ${o.fit === 'blur' ? 'blurred fill' : o.fit === 'crop' ? 'cropped' : 'black bars'}`;
  if (o.background === 'solid') return `Solid background ${o.colour}`;
  return `${o.background} background`;
}

export function VideoToolsView({
  caps,
  offline,
  website = false,
  onOpenCutout,
  onNotify,
}: {
  caps: Capabilities | null;
  offline: boolean;
  /** Opened on the website, so the work happens on the CLIPEX PC, not the visitor's computer. */
  website?: boolean;
  /** Opens Remove background, where the one-time model download lives. */
  onOpenCutout?: () => void;
  onNotify: (message: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const supported = caps?.features?.video_tools === true;
  const where = website ? 'the CLIPEX PC' : 'this computer';
  const [tool, setTool] = useState<VideoToolId>(() => peekPendingVideoTool() ?? 'stabilize');
  const [status, setStatus] = useState<VideoToolsStatus | null>(null);
  const [statusError, setStatusError] = useState('');
  const [source, setSource] = useState<{ file: File; url: string; duration: number | null } | null>(null);
  const [jobs, setJobs] = useState<VideoToolJob[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [upload, setUpload] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [strength, setStrength] = useState<'gentle' | 'strong'>('gentle');
  const [factor, setFactor] = useState<2 | 4>(2);
  const [smooth, setSmooth] = useState(true);
  const [keepAudio, setKeepAudio] = useState(true);
  const [aspect, setAspect] = useState<'9:16' | '1:1' | '4:5' | '16:9'>('9:16');
  const [fit, setFit] = useState<'blur' | 'crop' | 'bars'>('blur');
  const [background, setBackground] = useState<'transparent' | 'green' | 'white' | 'blur' | 'solid'>('transparent');
  const [colour, setColour] = useState('#365A78');

  useEffect(() => clearPendingVideoTool(), []);

  async function refreshStatus() {
    try {
      setStatus(await api.getVideoToolsStatus());
      setStatusError('');
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Could not reach the video tools.');
    }
  }

  useEffect(() => {
    if (!supported || offline) return;
    void refreshStatus();
    api
      .listVideoToolJobs()
      .then((list) => {
        setJobs(list);
        setActiveId((current) => current ?? list[0]?.id ?? null);
      })
      .catch(() => undefined);
  }, [supported, offline]);

  const sourceUrl = source?.url;
  useEffect(() => () => {
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
  }, [sourceUrl]);

  const anyActive = jobs.some(isActive);
  useEffect(() => {
    if (!anyActive) return;
    const timer = window.setInterval(() => {
      const running = jobs.filter(isActive);
      void Promise.all(
        running.map((job) =>
          api.getVideoToolJob(job.id).then(
            (fresh) => fresh,
            (err) => (err instanceof api.ApiError && err.status === 404 ? null : job),
          ),
        ),
      ).then((updates) => {
        setJobs((current) =>
          current.flatMap((job) => {
            const index = running.findIndex((item) => item.id === job.id);
            if (index < 0) return [job];
            const fresh = updates[index];
            if (fresh === null) return [];
            if (fresh && fresh.status === 'done' && job.status !== 'done') onNotify(`${fresh.label} finished: ${fresh.source_name}`, 'success');
            return [fresh ?? job];
          }),
        );
      });
    }, 1500);
    return () => window.clearInterval(timer);
  }, [anyActive, jobs, onNotify]);

  const limit = status?.tools?.[tool]?.max_seconds ?? DEFAULT_LIMITS[tool];
  const maxMb = status?.max_upload_mb ?? 500;
  const modelReady = status?.background_model?.ready === true;
  const tooLong = source?.duration != null && source.duration > limit + 0.5;
  const needsModel = tool === 'remove_background' && status !== null && !modelReady;
  const unavailableOutput = tool === 'remove_background' && background === 'transparent' && status?.transparent_video === false;
  const active = useMemo(() => jobs.find((job) => job.id === activeId) ?? null, [jobs, activeId]);
  const others = jobs.filter((job) => job.id !== activeId);

  function pick(file: File) {
    if (!/\.(mp4|mov|m4v|webm|mkv|avi)$/i.test(file.name)) {
      setError('Use an MP4, MOV, WebM, MKV or AVI video.');
      return;
    }
    if (file.size > maxMb * 1024 * 1024) {
      setError(`Videos must be ${maxMb} MB or smaller.`);
      return;
    }
    setError('');
    setSource({ file, url: URL.createObjectURL(file), duration: null });
  }

  function options(): Record<string, string | number | boolean> {
    if (tool === 'stabilize') return { strength };
    if (tool === 'slow_motion') return { factor, smooth, keep_audio: keepAudio };
    if (tool === 'resize') return { aspect, fit };
    return background === 'solid' ? { background, colour } : { background };
  }

  async function start() {
    if (!source) return;
    setError('');
    setUpload(0);
    try {
      const job = await api.createVideoToolJob(source.file, tool, options(), (fraction) => setUpload(fraction));
      setJobs((current) => [job, ...current.filter((item) => item.id !== job.id)]);
      setActiveId(job.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The video could not be sent.');
    } finally {
      setUpload(null);
    }
  }

  async function remove(job: VideoToolJob) {
    try {
      await api.removeVideoToolJob(job.id);
    } catch (err) {
      if (!(err instanceof api.ApiError && err.status === 404)) {
        onNotify(err instanceof Error ? err.message : 'Could not remove that video.', 'error');
        return;
      }
    }
    setJobs((current) => current.filter((item) => item.id !== job.id));
    if (activeId === job.id) setActiveId(null);
  }

  async function save(job: VideoToolJob) {
    if (!job.output) return;
    const outcome = await shareOrSaveMediaUrl(api.videoToolMediaUrl(job.id, true), job.output.filename, 'CLIPEX video');
    if (outcome === 'downloaded') onNotify(`Downloading ${job.output.filename}…`, 'success');
  }

  if (!supported || offline) {
    return (
      <div className="mx-auto max-w-3xl pb-10">
        <h2 className="text-2xl font-bold tracking-tight text-white">Video tools</h2>
        <div className="mt-6 rounded-2xl border border-white/[0.08] bg-layer-1 p-8 text-center">
          <Film className="mx-auto h-8 w-8 text-zinc-500" />
          <p className="mt-3 text-sm font-medium text-white">
            {offline ? 'Video tools need the video engine to be running.' : 'Video tools are not on this server yet.'}
          </p>
          <p className="mt-1 text-xs text-zinc-400">
            {offline ? 'Restart the engine and try again.' : 'Use them in the CLIPEX desktop app, which runs them on your own computer.'}
          </p>
        </div>
      </div>
    );
  }

  const info = TOOL_INFO[tool];

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-white">Video tools</h2>
        <p className="mt-1 text-sm text-zinc-400">
          Quick fixes for a clip: steady shaky footage, slow a moment down, change its shape or remove the background. It runs on {where}.
        </p>
      </div>

      {statusError ? (
        <div className="flex items-center gap-3 rounded-2xl border border-rose-400/30 bg-rose-500/10 p-4 text-xs text-rose-200">
          {statusError}
          <button type="button" onClick={() => void refreshStatus()} className="inline-flex items-center gap-1 font-medium text-white">
            <RefreshCw className="h-3.5 w-3.5" /> Try again
          </button>
        </div>
      ) : null}

      <div role="tablist" aria-label="Video tools" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {VIDEO_TOOL_IDS.map((id) => {
          const item = TOOL_INFO[id];
          const Icon = item.icon;
          const selected = id === tool;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setTool(id)}
              className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition-colors ${
                selected ? 'border-sky-300/60 bg-sky-400/10' : 'border-white/[0.08] bg-layer-1 hover:border-white/20'
              }`}
            >
              <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${selected ? 'text-sky-300' : 'text-zinc-400'}`} />
              <span>
                <span className="block text-sm font-semibold text-white">{item.title}</span>
                <span className="mt-0.5 block text-xs text-zinc-400">{item.blurb}</span>
                <span className="mt-1 block font-mono text-[10.5px] text-zinc-500">
                  Up to {formatSeconds(status?.tools?.[id]?.max_seconds ?? DEFAULT_LIMITS[id])}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="space-y-3">
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            className="hidden"
            onChange={(event) => {
              const picked = event.target.files?.[0];
              event.target.value = '';
              if (picked) pick(picked);
            }}
          />
          {!source ? (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              onDragOver={(event) => {
                event.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragOver(false);
                const dropped = event.dataTransfer.files[0];
                if (dropped) pick(dropped);
              }}
              className={`flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-2xl border border-dashed p-10 text-center transition-colors ${
                dragOver ? 'border-white/40 bg-layer-2' : 'border-white/[0.14] bg-layer-1 hover:border-white/25'
              }`}
            >
              <Upload className="h-7 w-7 text-sky-300" />
              <span className="text-sm font-medium text-white">Choose a video or drop it here</span>
              <span className="text-xs text-zinc-400">
                MP4, MOV, WebM, MKV or AVI, up to {maxMb} MB. {info.title} takes videos up to {formatSeconds(limit)} long.
              </span>
            </button>
          ) : (
            <div className="space-y-2">
              <div data-true-color className="overflow-hidden rounded-2xl border border-white/[0.08] bg-black">
                <video
                  src={source.url}
                  controls
                  playsInline
                  className="mx-auto max-h-[420px] w-full object-contain"
                  onLoadedMetadata={(event) => {
                    const duration = event.currentTarget.duration;
                    setSource((current) => (current?.url === source.url ? { ...current, duration: Number.isFinite(duration) ? duration : null } : current));
                  }}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
                <span className="truncate">
                  {source.file.name} · {formatBytes(source.file.size)}
                  {source.duration != null ? ` · ${formatSeconds(source.duration)}` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => setSource(null)}
                  disabled={upload !== null}
                  className="inline-flex items-center gap-1 font-medium text-zinc-200 hover:text-white disabled:opacity-50"
                >
                  <X className="h-3.5 w-3.5" /> Choose another video
                </button>
              </div>
              {tooLong ? (
                <p className="text-xs text-amber-300">
                  {info.title} takes videos up to {formatSeconds(limit)} long. Trim this one first, or pick another tool.
                </p>
              ) : null}
            </div>
          )}
          {error ? <p className="text-xs text-rose-300">{error}</p> : null}
        </section>

        <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-layer-1 p-5">
          <h3 className="text-sm font-semibold text-white">{info.title} settings</h3>
          {tool === 'stabilize' ? (
            <Choice
              label="Strength"
              value={strength}
              onChange={setStrength}
              options={[
                { value: 'gentle', label: 'Gentle', hint: 'Keeps natural camera moves.' },
                { value: 'strong', label: 'Strong', hint: 'Locks the shot; zooms in a little more.' },
              ]}
            />
          ) : null}
          {tool === 'slow_motion' ? (
            <>
              <Choice
                label="Speed"
                value={factor}
                onChange={setFactor}
                options={[
                  { value: 2, label: '2x slower' },
                  { value: 4, label: '4x slower' },
                ]}
              />
              <Toggle label="Smooth motion" hint="Creates in-between frames. Slower to make." checked={smooth} onChange={setSmooth} />
              <Toggle label="Keep the sound" hint="Slowed down to match, at the same pitch." checked={keepAudio} onChange={setKeepAudio} />
            </>
          ) : null}
          {tool === 'resize' ? (
            <>
              <Choice
                label="Shape"
                value={aspect}
                onChange={setAspect}
                options={[
                  { value: '9:16', label: '9:16 vertical', hint: 'TikTok, Reels, Shorts' },
                  { value: '1:1', label: '1:1 square', hint: 'Feed posts' },
                  { value: '4:5', label: '4:5 portrait', hint: 'Instagram feed' },
                  { value: '16:9', label: '16:9 wide', hint: 'YouTube' },
                ]}
              />
              <Choice
                label="Fill the space with"
                value={fit}
                onChange={setFit}
                options={[
                  { value: 'blur', label: 'Blurred background', hint: 'Shows the whole video.' },
                  { value: 'crop', label: 'Crop to fill', hint: 'Cuts off the edges.' },
                  { value: 'bars', label: 'Black bars', hint: 'Shows the whole video.' },
                ]}
              />
            </>
          ) : null}
          {tool === 'remove_background' ? (
            <>
              <Choice
                label="New background"
                value={background}
                onChange={setBackground}
                options={[
                  {
                    value: 'transparent',
                    label: 'Transparent',
                    hint: status && !status.transparent_video ? 'Not available on this computer.' : 'Saved as a WebM video with transparency.',
                    disabled: status !== null && !status.transparent_video,
                  },
                  { value: 'green', label: 'Green screen', hint: 'Key it out in any editor.' },
                  { value: 'white', label: 'White' },
                  { value: 'solid', label: 'Custom colour', hint: 'Use your own solid background in the MP4.' },
                  { value: 'blur', label: 'Blurred', hint: 'Portrait-style background.' },
                ]}
              />
              {background === 'solid' ? (
                <label className="flex items-center gap-3 text-xs text-zinc-300">
                  <input type="color" aria-label="Replacement background colour" value={colour} onChange={(event) => setColour(event.target.value)} />
                  Background colour <span className="font-mono">{colour.toUpperCase()}</span>
                </label>
              ) : null}
              {unavailableOutput ? <p className="text-xs text-amber-200">Choose a non-transparent background on this computer.</p> : null}
              <p className="text-[11px] leading-relaxed text-zinc-500">Works best on one person or object that stands out from the background.</p>
              {needsModel ? (
                <div className="rounded-xl border border-amber-300/30 bg-amber-400/10 p-3 text-xs text-amber-100">
                  {website
                    ? 'Background removal is not set up on the CLIPEX PC yet. The owner can set it up from the desktop app.'
                    : 'Background removal needs a one-time model download first.'}
                  {!website && onOpenCutout ? (
                    <button type="button" onClick={onOpenCutout} className="mt-2 block font-semibold text-white underline-offset-2 hover:underline">
                      Set it up in Remove background
                    </button>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : null}

          {upload !== null ? (
            <div className="space-y-1.5">
              <div className="h-2 overflow-hidden rounded-full bg-layer-3">
                <div className="h-full rounded-full bg-sky-400 transition-all" style={{ width: `${Math.round(upload * 100)}%` }} />
              </div>
              <p className="font-mono text-[11px] text-zinc-400">Sending the video… {Math.round(upload * 100)}%</p>
            </div>
          ) : null}
          <button
            type="button"
            disabled={!source || tooLong || needsModel || (tool === 'remove_background' && !status) || unavailableOutput || upload !== null}
            onClick={() => void start()}
            className="studio-cta inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-[13px] font-semibold text-canvas hover:bg-zinc-200 disabled:opacity-50"
          >
            {upload !== null ? <Loader2 className="h-4 w-4 animate-spin" /> : <info.icon className="h-4 w-4" />}
            {source ? `${info.title} this video` : 'Choose a video first'}
          </button>
        </section>
      </div>

      {active ? (
        <section className="space-y-3 rounded-2xl border border-white/[0.08] bg-layer-1 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-white">
                {active.label} · <span className="font-normal text-zinc-300">{active.source_name}</span>
              </h3>
              <p className="mt-0.5 text-xs text-zinc-400">{describeOptions(active)}</p>
            </div>
            <button
              type="button"
              onClick={() => void remove(active)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-layer-2 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-white/25"
            >
              {isActive(active) ? <X className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" />} {isActive(active) ? 'Cancel' : 'Delete'}
            </button>
          </div>
          {isActive(active) ? (
            <div className="space-y-1.5">
              <div className="h-2 overflow-hidden rounded-full bg-layer-3">
                <div
                  className={`h-full rounded-full bg-sky-400 transition-all ${active.status === 'queued' ? 'animate-pulse' : ''}`}
                  style={{ width: `${Math.max(3, Math.round(active.progress * 100))}%` }}
                />
              </div>
              <p className="font-mono text-[11px] text-zinc-400">
                {active.status === 'queued'
                  ? active.jobs_ahead > 0
                    ? `Waiting: ${active.jobs_ahead} video${active.jobs_ahead === 1 ? '' : 's'} ahead`
                    : 'Starting…'
                  : `${active.message} ${Math.round(active.progress * 100)}%`}
              </p>
            </div>
          ) : null}
          {active.status === 'error' ? <p className="text-xs text-rose-300">{active.error || 'This video could not be fixed.'}</p> : null}
          {active.status === 'done' && active.output ? (
            <div className="space-y-3">
              <div
                data-true-color
                className="overflow-hidden rounded-2xl border border-white/[0.08]"
                style={{ background: active.output.media_type === 'video/webm' ? CHECKER : '#000' }}
              >
                <video src={api.videoToolMediaUrl(active.id)} controls playsInline className="mx-auto max-h-[480px] w-full object-contain" />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void save(active)}
                  className="studio-cta inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-[13px] font-semibold text-canvas hover:bg-zinc-200"
                >
                  <Download className="h-4 w-4" /> Download {active.output.media_type === 'video/webm' ? 'WebM' : 'MP4'}
                </button>
                <span className="text-xs text-zinc-500">
                  {formatBytes(active.output.size_bytes)} · deleted from {where} an hour after it was made
                </span>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {others.length ? (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-white">Recent videos</h3>
          <ul className="divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.08] bg-layer-1">
            {others.map((job) => (
              <li key={job.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <button type="button" onClick={() => setActiveId(job.id)} className="min-w-0 text-left">
                  <span className="block truncate text-[13px] font-medium text-white">
                    {job.label} · {job.source_name}
                  </span>
                  <span className="block text-[11px] text-zinc-400">
                    {job.status === 'done' ? 'Ready' : job.status === 'error' ? 'Failed' : `${Math.round(job.progress * 100)}%`} · {describeOptions(job)}
                  </span>
                </button>
                <span className="flex items-center gap-2">
                  {job.status === 'done' && job.output ? (
                    <button
                      type="button"
                      onClick={() => void save(job)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-layer-2 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:border-white/25"
                    >
                      <Download className="h-3.5 w-3.5" /> Download
                    </button>
                  ) : null}
                  <button
                    type="button"
                    aria-label={isActive(job) ? 'Cancel' : 'Delete'}
                    onClick={() => void remove(job)}
                    className="rounded-lg p-1.5 text-zinc-400 hover:bg-layer-2 hover:text-white"
                  >
                    {isActive(job) ? <X className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
