import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clapperboard,
  Download,
  ExternalLink,
  Film,
  ImageIcon,
  Info,
  Loader2,
  RefreshCw,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import * as api from '../lib/api';
import { shortId } from '../lib/format';
import { PremiumVideoPanel } from './PremiumVideoPanel';
import type {
  VideoGenAspect,
  VideoGenJob,
  VideoGenMode,
  VideoGenQuality,
  VideoGenStatus,
} from '../lib/types';

const MODE_OPTIONS: Array<{
  id: VideoGenMode;
  label: string;
  short: string;
  hint: string;
  needsMedia: 'video' | 'image_or_video' | 'none';
}> = [
  {
    id: 'live_transition',
    label: 'Live → World → Live',
    short: 'Live Transition',
    hint: 'Upload live footage. Bridges your live intro and outro through an AI-generated stylized animated action beat (optionally anchored by a reference image).',
    needsMedia: 'video',
  },
  {
    id: 'image_to_video',
    label: 'Image → Video',
    short: 'Image to Video',
    hint: 'Animate a still portrait or scene into a short moving clip.',
    needsMedia: 'image_or_video',
  },
  {
    id: 'video_to_video',
    label: 'Video → Video',
    short: 'Video Restyle',
    hint: 'Use leading video frames as motion conditioning and transform into a stylized world.',
    needsMedia: 'video',
  },
  {
    id: 'text_to_video',
    label: 'Text → Video',
    short: 'Text to Video',
    hint: 'Generate a short animated action shot directly from a scene description.',
    needsMedia: 'none',
  },
];

const PROMPT_TEMPLATES: Array<{ label: string; style: string; mode?: VideoGenMode; prompt: string }> = [
  {
    label: 'Anime Ink-Wash Action',
    style: 'anime_ink_wash',
    mode: 'live_transition',
    prompt:
      'A person in a red hoodie and white sweatshirt bursts from a studio into a shallow mirror-like sea, sprinting forward across splashing black ink water as a flock of dark crows erupts around a towering masked shadow figure.',
  },
  {
    label: 'Cyberpunk Portal Leap',
    style: 'cyberpunk_neon',
    prompt:
      'A hooded creator leaps through a glowing neon portal into a rain-drenched futuristic alley filled with cyan holograms, electric sparks flying as the camera tracks closely around them.',
  },
  {
    label: 'Comic Book Showdown',
    style: 'comic_book',
    prompt:
      'A dynamic hero slides across a rooftop in dramatic slow motion, shockwave rings rippling out with crisp black ink outlines and halftone shadows as city lights streak past.',
  },
  {
    label: 'Watercolor Spirit Realm',
    style: 'watercolor_fantasy',
    prompt:
      'A traveler steps out of darkness into a luminous floating spirit realm of misty pink clouds, drifting lantern embers, and swirling painted ink wind ribbons.',
  },
];

const ASPECT_LABELS: Record<VideoGenAspect, string> = {
  '9:16': '9:16 Vertical',
  '16:9': '16:9 Landscape',
  '1:1': '1:1 Square',
};

const QUALITY_NOTES: Record<VideoGenQuality, string> = {
  fast: '30 steps · quickest',
  balanced: '40 steps · recommended',
  high: '50 steps · highest detail',
};

export function VideoGenView({
  offline,
  hostedGpu = false,
  nativeCloud = false,
  initialPrompt = '',
  onOpenAiSettings,
  onOpenInEditor,
  onNotify,
}: {
  offline: boolean;
  /** A scene described on Home: opens Text to Video with it. */
  initialPrompt?: string;
  // Reached through the /gpu queue gateway: slower polling and a 4 MB upload cap.
  hostedGpu?: boolean;
  nativeCloud?: boolean;
  onOpenAiSettings?: () => void;
  onOpenInEditor: (projectId: string) => void;
  onNotify: (message: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [engineTab, setEngineTab] = useState<'local' | 'higgsfield'>('local');
  const [status, setStatus] = useState<VideoGenStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [jobs, setJobs] = useState<VideoGenJob[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);

  const [mode, setMode] = useState<VideoGenMode>(initialPrompt.trim() ? 'text_to_video' : 'live_transition');
  const [prompt, setPrompt] = useState(initialPrompt.trim() || PROMPT_TEMPLATES[0]!.prompt);
  const [negativePrompt, setNegativePrompt] = useState('');
  const [style, setStyle] = useState('anime_ink_wash');
  const [aspectRatio, setAspectRatio] = useState<VideoGenAspect>('9:16');
  const [durationS, setDurationS] = useState<number>(3);
  const [quality, setQuality] = useState<VideoGenQuality>('balanced');
  const [strength, setStrength] = useState<number>(1.0);
  const [seed, setSeed] = useState<string>('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showLimits, setShowLimits] = useState(false);

  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState<string | null>(null);
  const [refFile, setRefFile] = useState<File | null>(null);
  const [refPreviewUrl, setRefPreviewUrl] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string>('');

  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const refInputRef = useRef<HTMLInputElement | null>(null);

  const refreshStatus = useCallback(
    async (force = false) => {
      if (offline) {
        setLoadingStatus(false);
        return;
      }
      try {
        const next = await api.getVideoGenStatus(force);
        setStatus(next);
        setFormError('');
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Could not check video-gen engine status.');
      } finally {
        setLoadingStatus(false);
      }
    },
    [offline],
  );

  const refreshJobs = useCallback(async () => {
    if (offline) return;
    try {
      const next = await api.listVideoGenJobs(30);
      setJobs(next);
      setSelectedJobId((prev) => {
        if (prev && next.some((j) => j.id === prev)) return prev;
        return next[0]?.id ?? null;
      });
    } catch {
      /* ignore transient errors */
    }
  }, [offline]);

  useEffect(() => {
    void refreshStatus(false);
    void refreshJobs();
  }, [refreshStatus, refreshJobs]);

  // Manage object URLs cleanly
  useEffect(() => {
    if (!mediaFile) {
      setMediaPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(mediaFile);
    setMediaPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [mediaFile]);

  useEffect(() => {
    if (!refFile) {
      setRefPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(refFile);
    setRefPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [refFile]);

  const activeJobs = useMemo(
    () => jobs.filter((j) => j.status === 'queued' || j.status === 'running'),
    [jobs],
  );

  // Poll active jobs every 1200ms
  useEffect(() => {
    if (offline || activeJobs.length === 0) return;
    let polling = false;
    const timer = window.setInterval(async () => {
      if (polling) return;
      polling = true;
      try {
        const updates = await Promise.all(activeJobs.map((j) => api.getVideoGenJob(j.id).catch(() => null)));
        setJobs((prev) => {
          const map = new Map(prev.map((item) => [item.id, item]));
          for (const u of updates) {
            if (u) map.set(u.id, u);
          }
          return Array.from(map.values()).sort((a, b) => b.created_at - a.created_at);
        });
      } catch {
        /* ignore poll glitch */
      } finally { polling = false; }
    }, hostedGpu ? 4000 : 1200);
    return () => window.clearInterval(timer);
  }, [offline, activeJobs, hostedGpu]);

  const selectedJob = useMemo(
    () => jobs.find((j) => j.id === selectedJobId) || jobs[0] || null,
    [jobs, selectedJobId],
  );

  const currentModeDef = MODE_OPTIONS.find((m) => m.id === mode) || MODE_OPTIONS[0]!;
  const aspectSpec = status?.aspect_ratios.find((a) => a.id === aspectRatio);
  const canGenerate = Boolean(!offline && status?.ready && !submitting);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError('');

    if (offline) {
      setFormError('Local CLIPEX backend is offline. Start the server and refresh.');
      return;
    }
    if (!status?.ready) {
      setFormError(status?.reason || 'Local video generation model is not ready yet.');
      return;
    }
    if (!prompt.trim()) {
      setFormError('Describe the scene and visual action before generating.');
      return;
    }
    if (currentModeDef.needsMedia === 'video') {
      const looksVideo =
        Boolean(mediaFile) &&
        (mediaFile!.type.startsWith('video/') || /\.(mp4|mov|webm|mkv)$/i.test(mediaFile!.name));
      if (!looksVideo) {
        setFormError(`${currentModeDef.label} requires uploading a source video file.`);
        return;
      }
    } else if (currentModeDef.needsMedia === 'image_or_video' && !mediaFile) {
      setFormError('Image → Video requires uploading a source image or video file.');
      return;
    }

    if (hostedGpu && (mediaFile?.size || 0) + (refFile?.size || 0) > 4000000) {
      setFormError('Web uploads support 4 MB total. Trim or compress your input, or use local Studio for larger files.');
      return;
    }
    const form = new FormData();
    form.append('mode', mode);
    form.append('prompt', prompt.trim());
    form.append('negative_prompt', negativePrompt.trim());
    form.append('style', style);
    form.append('aspect_ratio', aspectRatio);
    form.append('duration_s', String(durationS));
    form.append('quality', quality);
    form.append('strength', String(strength));
    if (seed.trim()) form.append('seed', seed.trim());
    if (mediaFile) form.append('media', mediaFile);
    if (refFile) form.append('reference_image', refFile);

    setSubmitting(true);
    try {
      const created = await api.createVideoGenJob(form);
      setJobs((prev) => [created, ...prev.filter((j) => j.id !== created.id)]);
      setSelectedJobId(created.id);
      onNotify(`Generation ${shortId(created.id)} queued on local GPU.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to start generation.';
      setFormError(msg);
      onNotify(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancel(jobId: string) {
    setCancellingId(jobId);
    try {
      const updated = await api.cancelVideoGenJob(jobId);
      setJobs((prev) => prev.map((j) => (j.id === jobId ? updated : j)));
      onNotify('Generation cancelled.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not cancel job.', 'error');
    } finally {
      setCancellingId(null);
    }
  }

  async function handleOpenInEditor(jobId: string) {
    setOpeningId(jobId);
    try {
      const res = await api.openVideoGenInEditor(jobId);
      onNotify('Imported generated clip into CLIPEX Editor.', 'success');
      onOpenInEditor(res.project_id);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not open clip in Editor.', 'error');
    } finally {
      setOpeningId(null);
    }
  }

  async function handleDelete(jobId: string) {
    try {
      await api.deleteVideoGenJob(jobId);
      setJobs((prev) => {
        const next = prev.filter((j) => j.id !== jobId);
        if (selectedJobId === jobId) setSelectedJobId(next[0]?.id ?? null);
        return next;
      });
      onNotify('Removed generation job.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete job.', 'error');
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      {/* Engine Switcher: Local Free Default vs Opt-in Higgsfield BYOK */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/[0.08] bg-layer-1 p-2" role="tablist" aria-label="Video engine mode">
        <button
          type="button"
          role="tab"
          aria-selected={engineTab === 'local'}
          onClick={() => setEngineTab('local')}
          className={`flex-1 min-w-[200px] rounded-xl px-4 py-2.5 text-left text-xs font-semibold transition-colors ${
            engineTab === 'local' ? 'bg-layer-3 text-white' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          {hostedGpu ? 'Hosted AI Video (Owner PC)' : 'Local AI Video (Free · On-device)'}
          <span className="mt-0.5 block font-normal text-[11px] text-zinc-400">{hostedGpu ? 'LTX-Video runs on the owner’s hosted GPU — uploads go to that PC' : 'Default local LTX-Video GPU engine — no API key required'}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={engineTab === 'higgsfield'}
          onClick={() => setEngineTab('higgsfield')}
          className={`flex-1 min-w-[200px] rounded-xl px-4 py-2.5 text-left text-xs font-semibold transition-colors ${
            engineTab === 'higgsfield' ? 'bg-orange-400/15 text-orange-200 border border-orange-400/35' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Premium Video (Higgsfield API · BYOK)
          <span className="mt-0.5 block font-normal text-[11px] text-zinc-400">
            {nativeCloud ? 'Optional · Uses your own Higgsfield API key & prepaid balance' : 'Blocked in Hosted Studio — Windows Desktop only'}
          </span>
        </button>
      </div>

      {engineTab === 'higgsfield' ? (
        <PremiumVideoPanel
          offline={offline}
          nativeCloud={nativeCloud}
          initialPrompt={initialPrompt}
          onOpenAiSettings={onOpenAiSettings}
          onOpenInEditor={onOpenInEditor}
          onNotify={onNotify}
        />
      ) : (
        <>
      {/* Header + Honest Hardware & License Card */}
      <div className="studio-hero-glow rounded-2xl border border-white/[0.08] p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-2xl font-bold text-white">
              <Sparkles className="h-5 w-5 text-violet-400" /> AI Video Generation
            </h2>
            <p className="text-sm text-zinc-400 max-w-2xl">
              {hostedGpu ? 'Approved accounts can generate while LILCHASER is online. Uploads and results are stored on that PC. Maximum combined upload size is 4 MB.' : 'Transform live footage into stylized animated worlds and bring the generated clip straight into CLIPEX Editor — running locally on your GPU.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {loadingStatus ? (
              <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 font-mono text-[11px] text-zinc-300">
                <Loader2 className="h-3 w-3 animate-spin" /> Checking GPU…
              </span>
            ) : status?.ready ? (
              <span className="inline-flex items-center gap-2 rounded-full border border-orange-400/35 bg-orange-400/12 px-3 py-1 font-mono text-[11px] text-orange-200">
                <span className="h-1.5 w-1.5 rounded-full bg-orange-400" />
                Model Ready
              </span>
            ) : (
              <span className="inline-flex items-center gap-2 rounded-full border border-amber-400/35 bg-amber-400/12 px-3 py-1 font-mono text-[11px] text-amber-200">
                <AlertTriangle className="h-3 w-3" /> Not Ready
              </span>
            )}
            <button
              type="button"
              onClick={() => void refreshStatus(true)}
              className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]"
              title="Refresh model & GPU status"
              aria-label="Refresh video-gen status"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div className="rounded-xl border border-white/[0.07] bg-black/35 p-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500">Model</p>
            <p className="mt-1 font-semibold text-white truncate">{status?.model_name || 'LTX-Video 2B v0.9.5'}</p>
            <p className="text-[11px] text-zinc-500 truncate">{status?.model_id || 'Lightricks/LTX-Video-0.9.5'}</p>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-black/35 p-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500">Hardware</p>
            <p className="mt-1 font-semibold text-white truncate">{status?.gpu_name || 'Unknown GPU'}</p>
            <p className="text-[11px] font-mono text-zinc-400">
              {status?.vram_total_mb
                ? `${Math.round(status.vram_total_mb / 1024)} GB VRAM · ${Math.round((status.vram_free_mb || 0) / 1024 * 10) / 10} GB free`
                : 'CPU offload fallback'}
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-black/35 p-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500">Runtime</p>
            <p className="mt-1 font-mono text-zinc-200 truncate">
              {status?.cuda_version ? `CUDA ${status.cuda_version}` : 'Unavailable'}
              {status?.diffusers_version ? ` · diffusers ${status.diffusers_version}` : ''}
            </p>
            <p className="text-[11px] text-zinc-500 truncate" title={status?.hf_cache || undefined}>
              {status?.model_cached ? `Weights cached (${status.hf_cache || 'local'})` : 'Weights missing'}
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-black/35 p-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500">License</p>
            <p className="mt-1 font-semibold text-white">Open RAIL-M</p>
            <p className="text-[11px] text-zinc-400 line-clamp-1">Commercial OK w/ AI disclosure</p>
          </div>
        </div>

        {!offline && status && !status.ready && status.reason ? (
          <div className="flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{status.reason}</span>
          </div>
        ) : null}

        <div>
          <button
            type="button"
            onClick={() => setShowLimits((v) => !v)}
            className="inline-flex items-center gap-2 text-[11px] font-mono text-zinc-400 hover:text-zinc-200"
          >
            <Info className="h-3.5 w-3.5" />
            {showLimits ? 'Hide model limits & license notes' : 'Show honest model limits & license notes'}
          </button>
          {showLimits && status ? (
            <div className="mt-2 rounded-xl border border-white/[0.08] bg-black/40 p-4 space-y-2 text-xs text-zinc-300">
              <p className="font-medium text-zinc-200">{status.license}</p>
              <ul className="list-disc pl-5 space-y-1 text-zinc-400">
                {status.limitations.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>

      {/* Main 2-column Workspace */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Generator Form */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="lg:col-span-6 space-y-4 rounded-2xl border border-white/[0.08] bg-layer-1 p-6"
        >
          {/* Mode Tabs */}
          <div className="space-y-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-500">Workflow Mode</p>
            <div className="grid grid-cols-2 gap-2">
              {MODE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setMode(opt.id);
                    setFormError('');
                  }}
                  className={`rounded-xl border px-3 py-2 text-left text-xs font-medium transition-all ${
                    mode === opt.id
                      ? 'border-violet-500/60 bg-violet-500/18 text-white'
                      : 'border-white/[0.08] bg-black/35 text-zinc-400 hover:border-white/20 hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-zinc-400">{currentModeDef.hint}</p>
          </div>

          {/* Primary Upload (Video or Image depending on mode) */}
          {currentModeDef.needsMedia !== 'none' ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-500">
                  {currentModeDef.needsMedia === 'video' ? 'Source Video (required)' : 'Source Image or Video (required)'}
                </label>
                {mediaFile ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMediaFile(null);
                      if (mediaInputRef.current) mediaInputRef.current.value = '';
                    }}
                    className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white"
                  >
                    <X className="h-3 w-3" /> Remove
                  </button>
                ) : null}
              </div>

              <input
                ref={mediaInputRef}
                type="file"
                accept={currentModeDef.needsMedia === 'video' ? 'video/mp4,video/quicktime,video/webm,video/x-matroska,.mp4,.mov,.webm,.mkv' : 'image/*,video/*'}
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  setMediaFile(f);
                  setFormError('');
                }}
                className="hidden"
              />

              {mediaFile && mediaPreviewUrl ? (
                <div className="relative overflow-hidden rounded-xl border border-white/12 bg-black">
                  {mediaFile.type.startsWith('video/') ? (
                    <video src={mediaPreviewUrl} controls muted playsInline className="max-h-48 w-full object-contain" />
                  ) : (
                    <img src={mediaPreviewUrl} alt="Source preview" className="max-h-48 w-full object-contain" />
                  )}
                  <p className="border-t border-white/[0.08] px-3 py-1.5 font-mono text-[10px] text-zinc-400 truncate">
                    {mediaFile.name} · {(mediaFile.size / (1024 * 1024)).toFixed(1)} MB
                  </p>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => mediaInputRef.current?.click()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/18 bg-black/35 px-4 py-6 text-xs text-zinc-300 transition-colors hover:border-violet-400/55 hover:bg-violet-500/8"
                >
                  {currentModeDef.needsMedia === 'video' ? (
                    <Film className="h-4 w-4 text-violet-400" />
                  ) : (
                    <Upload className="h-4 w-4 text-violet-400" />
                  )}
                  <span>
                    {currentModeDef.needsMedia === 'video'
                      ? (hostedGpu ? 'Click to upload MP4 / MOV / WebM (max 4 MB)' : 'Click to upload MP4 / MOV / WebM (max 250 MB)')
                      : 'Click to upload image (PNG/JPG/WebP) or short video'}
                  </span>
                </button>
              )}
            </div>
          ) : null}

          {/* Reference Image (optional) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-500">
                Reference Image (optional keyframe)
              </label>
              {refFile ? (
                <button
                  type="button"
                  onClick={() => {
                    setRefFile(null);
                    if (refInputRef.current) refInputRef.current.value = '';
                  }}
                  className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white"
                >
                  <X className="h-3 w-3" /> Remove
                </button>
              ) : null}
            </div>
            <input
              ref={refInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
              onChange={(e) => setRefFile(e.target.files?.[0] || null)}
              className="hidden"
            />
            {refFile && refPreviewUrl ? (
              <div className="flex items-center gap-2 rounded-2xl border border-white/12 bg-black/45 p-2">
                <img src={refPreviewUrl} alt="Reference preview" className="h-12 w-12 rounded-lg object-cover border border-white/10" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs text-white">{refFile.name}</p>
                  <p className="text-[10px] text-zinc-500">Anchored as a keyframe reference inside LTX-Video 0.9.5</p>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => refInputRef.current?.click()}
                className="flex w-full items-center gap-2 rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-left text-xs text-zinc-400 hover:border-white/20 hover:text-zinc-200"
              >
                <ImageIcon className="h-4 w-4 text-zinc-500" />
                <span>Add optional style/character reference image (PNG/JPG/WebP)</span>
              </button>
            )}
          </div>

          {/* Prompt + Quick Inspiration Templates */}
          <div className="space-y-2">
            <label htmlFor="vg-prompt" className="font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-500">
              Scene &amp; Action Prompt
            </label>
            <textarea
              id="vg-prompt"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={4}
              maxLength={1500}
              placeholder="Describe the transformation, action, camera movement, and atmosphere…"
              className="w-full rounded-xl border border-white/12 bg-black/65 px-4 py-2.5 text-xs leading-relaxed text-white placeholder:text-zinc-500 outline-none focus:border-violet-500/70"
            />
            <div className="flex flex-wrap gap-2">
              {PROMPT_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() => {
                    setPrompt(tpl.prompt);
                    setStyle(tpl.style);
                    if (tpl.mode) setMode(tpl.mode);
                  }}
                  className="rounded-full border border-white/[0.1] bg-white/[0.03] px-2.5 py-1 text-[10px] text-zinc-300 hover:border-violet-400/50 hover:text-white"
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>

          {/* Visual Style */}
          <div className="space-y-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-500">Visual Style</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {(status?.styles || [
                { id: 'anime_ink_wash', label: 'Anime Ink Wash', prompt_suffix: '' },
                { id: 'cinematic_action', label: 'Cinematic Action', prompt_suffix: '' },
                { id: 'cyberpunk_neon', label: 'Cyberpunk Neon', prompt_suffix: '' },
                { id: 'comic_book', label: 'Comic Book', prompt_suffix: '' },
                { id: 'stylized_3d', label: '3D Stylized', prompt_suffix: '' },
                { id: 'watercolor_fantasy', label: 'Watercolor Fantasy', prompt_suffix: '' },
                { id: 'custom', label: 'Custom', prompt_suffix: '' },
              ]).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStyle(s.id)}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                    style === s.id
                      ? 'border-orange-400/50 bg-orange-400/12 text-orange-200'
                      : 'border-white/[0.08] bg-black/35 text-zinc-400 hover:border-white/20 hover:text-zinc-200'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {/* Aspect Ratio & Duration */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-500">
                Aspect Ratio {aspectSpec ? `(${aspectSpec.width}×${aspectSpec.height})` : ''}
              </p>
              <div className="flex gap-2">
                {(['9:16', '16:9', '1:1'] as VideoGenAspect[]).map((ar) => (
                  <button
                    key={ar}
                    type="button"
                    onClick={() => setAspectRatio(ar)}
                    className={`flex-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium ${
                      aspectRatio === ar
                        ? 'border-violet-500/60 bg-violet-500/20 text-white'
                        : 'border-white/[0.08] bg-black/35 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {ar}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-zinc-500">{ASPECT_LABELS[aspectRatio]}</p>
            </div>

            <div className="space-y-2">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-500">AI Segment Duration</p>
              <div className="flex gap-2">
                {[2, 3, 4, 5].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setDurationS(sec)}
                    className={`flex-1 rounded-lg border px-2 py-1.5 text-[11px] font-mono ${
                      durationS === sec
                        ? 'border-violet-500/60 bg-violet-500/20 text-white'
                        : 'border-white/[0.08] bg-black/35 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-zinc-500">
                24 fps · {durationS * 24 + 1} frames{mode === 'live_transition' ? ' (+ live intro/outro)' : ''}
              </p>
            </div>
          </div>

          {/* Quality */}
          <div className="space-y-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-500">Quality &amp; Steps</p>
            <div className="grid grid-cols-3 gap-2">
              {(['fast', 'balanced', 'high'] as VideoGenQuality[]).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setQuality(q)}
                  className={`rounded-lg border px-2 py-1.5 text-center ${
                    quality === q
                      ? 'border-violet-500/60 bg-violet-500/20 text-white'
                      : 'border-white/[0.08] bg-black/35 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span className="block text-[11px] font-medium capitalize">{q}</span>
                  <span className="block text-[9px] font-mono text-zinc-400">{QUALITY_NOTES[q]}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Advanced Controls */}
          <div className="border-t border-white/[0.06] pt-3">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="text-[11px] font-mono text-zinc-400 hover:text-zinc-200"
            >
              {showAdvanced ? '▾ Hide advanced controls' : '▸ Advanced controls (strength, seed, negative prompt)'}
            </button>
            {showAdvanced ? (
              <div className="mt-3 space-y-3 rounded-xl border border-white/[0.07] bg-black/35 p-3">
                <label className="block space-y-1 text-xs">
                  <span className="flex justify-between text-zinc-300">
                    <span>Conditioning strength</span>
                    <span className="font-mono text-violet-300">{strength.toFixed(2)}</span>
                  </span>
                  <input
                    type="range"
                    min={0.2}
                    max={1.0}
                    step={0.05}
                    value={strength}
                    onChange={(e) => setStrength(Number(e.target.value))}
                    className="w-full accent-violet-500"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="text-zinc-300">Seed (optional, blank = random)</span>
                  <input
                    type="number"
                    min={0}
                    max={2147483647}
                    value={seed}
                    onChange={(e) => setSeed(e.target.value)}
                    placeholder="Random"
                    className="w-full rounded-lg border border-white/10 bg-black/70 px-3 py-1.5 font-mono text-xs text-white outline-none focus:border-violet-500/60"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="text-zinc-300">Negative prompt</span>
                  <input
                    type="text"
                    value={negativePrompt}
                    onChange={(e) => setNegativePrompt(e.target.value)}
                    placeholder="blurry, distorted, watermark, flickering…"
                    className="w-full rounded-lg border border-white/10 bg-black/70 px-3 py-1.5 text-xs text-white outline-none focus:border-violet-500/60"
                  />
                </label>
              </div>
            ) : null}
          </div>

          {formError ? (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/12 p-3 text-xs text-rose-200">
              {formError}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={!canGenerate}
            className="studio-cta flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 py-3 text-sm font-semibold text-white shadow-lg transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
            {submitting ? 'Queuing local GPU job…' : status?.ready ? 'Generate Video Clip' : 'Model Not Ready'}
          </button>
        </form>

        {/* Right: Active Job Progress, Preview & History */}
        <div className="lg:col-span-6 space-y-4">
          <div className="rounded-2xl border border-white/[0.08] bg-layer-1 p-6 space-y-4 min-h-[380px] flex flex-col">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">Preview &amp; Live Progress</h3>
              {selectedJob ? (
                <span className="font-mono text-[10px] text-zinc-500">Job {shortId(selectedJob.id)}</span>
              ) : null}
            </div>

            {!selectedJob ? (
              <div className="flex-1 grid place-items-center rounded-xl border border-dashed border-white/[0.08] bg-black/30 p-8 text-center">
                <div className="space-y-2 max-w-xs">
                  <Clapperboard className="mx-auto h-8 w-8 text-zinc-600" />
                  <p className="text-sm font-medium text-zinc-300">No generation selected yet</p>
                  <p className="text-xs text-zinc-500">
                    Upload a source video or image on the left, describe the animated world, and generate your first local clip.
                  </p>
                </div>
              </div>
            ) : selectedJob.status === 'queued' || selectedJob.status === 'running' ? (
              <div className="flex-1 flex flex-col justify-center space-y-6 rounded-xl border border-violet-500/25 bg-black/45 p-6">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Loader2 className="h-5 w-5 animate-spin text-violet-400" />
                    <div>
                      <p className="text-sm font-semibold text-white capitalize">
                        {selectedJob.stage.replace(/_/g, ' ')}
                      </p>
                      <p className="text-xs text-zinc-400">{selectedJob.message || 'Working on GPU…'}</p>
                    </div>
                  </div>
                  <span className="font-mono text-lg font-bold text-orange-300">{selectedJob.progress}%</span>
                </div>

                <div className="h-2.5 overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-orange-400 transition-all duration-300"
                    style={{ width: `${Math.max(3, selectedJob.progress)}%` }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-zinc-400">
                  <span>
                    {selectedJob.total_steps > 0
                      ? `Step ${selectedJob.step}/${selectedJob.total_steps}`
                      : 'Preparing…'}
                  </span>
                  <span>Elapsed: {selectedJob.elapsed_s.toFixed(1)}s</span>
                  <span>{selectedJob.aspect_ratio} · {selectedJob.duration_s}s</span>
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    disabled={cancellingId === selectedJob.id}
                    onClick={() => void handleCancel(selectedJob.id)}
                    className="inline-flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 disabled:opacity-50"
                  >
                    {cancellingId === selectedJob.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Square className="h-3.5 w-3.5 fill-current" />
                    )}
                    Cancel Generation
                  </button>
                </div>
              </div>
            ) : selectedJob.status === 'complete' && selectedJob.output_url ? (
              <div className="space-y-4">
                <div className="overflow-hidden rounded-xl border border-white/12 bg-black">
                  <video
                    key={selectedJob.output_url}
                    src={selectedJob.output_url}
                    poster={selectedJob.poster_url || undefined}
                    controls
                    playsInline
                    className="max-h-[420px] w-full object-contain bg-black"
                  />
                </div>

                <div className="flex flex-wrap gap-2 text-[10px] font-mono text-zinc-300">
                  <span className="inline-flex items-center gap-1 rounded-full border border-orange-400/35 bg-orange-400/12 px-2.5 py-0.5 text-orange-200">
                    <CheckCircle2 className="h-3 w-3" /> Complete
                  </span>
                  <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5">
                    {selectedJob.width}×{selectedJob.height}
                  </span>
                  <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5">
                    {selectedJob.actual_duration ? `${selectedJob.actual_duration.toFixed(2)}s` : `${selectedJob.duration_s}s`}
                  </span>
                  <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5">
                    seed {selectedJob.seed}
                  </span>
                  {selectedJob.peak_vram_mb ? (
                    <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5">
                      {(selectedJob.peak_vram_mb / 1024).toFixed(1)} GB peak VRAM
                    </span>
                  ) : null}
                  <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5">
                    {selectedJob.elapsed_s.toFixed(1)}s render
                  </span>
                </div>

                <p className="text-xs text-zinc-400 line-clamp-2">{selectedJob.prompt}</p>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={openingId === selectedJob.id}
                    onClick={() => void handleOpenInEditor(selectedJob.id)}
                    className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-zinc-200 disabled:opacity-50"
                  >
                    {openingId === selectedJob.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ExternalLink className="h-3.5 w-3.5" />
                    )}
                    {selectedJob.editor_project_id ? 'Reopen in Editor' : 'Open in Editor'}
                  </button>
                  <a
                    href={selectedJob.output_url}
                    download={`clipper-${selectedJob.id.slice(0, 8)}.mp4`}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2 text-xs font-medium text-zinc-100 hover:bg-white/[0.08]"
                  >
                    <Download className="h-3.5 w-3.5" /> Download MP4
                  </a>
                  {selectedJob.ai_segment_url ? (
                    <a
                      href={selectedJob.ai_segment_url}
                      download={`clipper-${selectedJob.id.slice(0, 8)}-ai.mp4`}
                      className="inline-flex items-center gap-2 rounded-xl border border-white/12 bg-black/40 px-3 py-2 text-xs text-zinc-300 hover:bg-white/[0.06]"
                    >
                      <Film className="h-3.5 w-3.5" /> AI Segment Only
                    </a>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col justify-center space-y-3 rounded-xl border border-rose-500/25 bg-rose-500/8 p-6">
                <p className="text-sm font-semibold text-rose-200">
                  {selectedJob.status === 'cancelled' ? 'Generation Cancelled' : 'Generation Failed'}
                </p>
                <p className="text-xs text-zinc-300">
                  {selectedJob.error || selectedJob.message || 'No output video was produced.'}
                </p>
                <p className="font-mono text-[10px] text-zinc-500">
                  Mode: {selectedJob.mode} · Elapsed: {selectedJob.elapsed_s.toFixed(1)}s
                </p>
              </div>
            )}
          </div>

          {/* History List */}
          <div className="rounded-2xl border border-white/[0.08] bg-layer-1 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-zinc-200">Recent Generations ({jobs.length})</h3>
              <button
                type="button"
                onClick={() => void refreshJobs()}
                className="text-[11px] font-mono text-zinc-400 hover:text-white"
              >
                Refresh
              </button>
            </div>
            {jobs.length === 0 ? (
              <p className="py-4 text-center text-xs text-zinc-500">Your generated clips will appear here.</p>
            ) : (
              <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                {jobs.map((item) => {
                  const selected = selectedJob?.id === item.id;
                  const canDelete = item.status !== 'queued' && item.status !== 'running';
                  return (
                    <div
                      key={item.id}
                      onClick={() => setSelectedJobId(item.id)}
                      className={`flex items-center gap-2 rounded-xl border p-3 cursor-pointer transition-colors ${
                        selected
                          ? 'border-violet-500/50 bg-violet-500/12'
                          : 'border-white/[0.07] bg-black/35 hover:border-white/18'
                      }`}
                    >
                      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-zinc-900 grid place-items-center">
                        {item.poster_url ? (
                          <img src={item.poster_url} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <Film className="h-4 w-4 text-zinc-600" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-white">{item.prompt}</p>
                        <p className="font-mono text-[10px] text-zinc-400">
                          {item.mode} · {item.aspect_ratio} · {item.duration_s}s ·{' '}
                          <span
                            className={
                              item.status === 'complete'
                                ? 'text-orange-300'
                                : item.status === 'failed'
                                  ? 'text-rose-300'
                                  : item.status === 'cancelled'
                                    ? 'text-amber-300'
                                    : 'text-violet-300'
                            }
                          >
                            {item.status}
                          </span>
                        </p>
                      </div>
                      {canDelete ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDelete(item.id);
                          }}
                          className="rounded-lg p-1.5 text-zinc-500 hover:bg-white/[0.08] hover:text-rose-300"
                          aria-label={`Delete generation ${shortId(item.id)}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
        </>
      )}
    </div>
  );
}
