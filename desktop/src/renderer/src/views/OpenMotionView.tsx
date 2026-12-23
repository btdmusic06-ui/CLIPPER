import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Download,
  Eye,
  FileCode2,
  Film,
  Loader2,
  Palette,
  RefreshCw,
  Sparkles,
  Square,
  Upload,
  Wand2,
} from 'lucide-react';
import * as api from '../lib/api';
import { shortId } from '../lib/format';
import type {
  Clip,
  OpenMotionJob,
  OpenMotionPlatform,
  OpenMotionReferenceProfile,
  OpenMotionStatus,
  OpenMotionStyle,
  OpenMotionStyleId,
  RenderEngineId,
  RenderEnginesStatus,
  ProjectSummary,
} from '../lib/types';

const FALLBACK_STYLES: OpenMotionStyle[] = [
  {
    id: 'podcast_captions',
    name: 'Podcast captions',
    tagline: 'Kinetic speech-synced captions + reactive waveform',
    description:
      'Crisp studio grade, bold pop captions synced to speech, a live brand-tinted audio waveform bar, and dissolve transitions.',
    default_ratio: '9:16',
    default_platform: 'tiktok',
    caption_style: 'pop',
    color_grade: 'clean',
    transition: 'dissolve',
    default_primary: '#111827',
    default_accent: '#38BDF8',
    intro_default: false,
    outro_default: true,
    waveform: true,
    progress_bar: true,
    dynamic_zoom: false,
    letterbox: false,
    music_default: false,
    badges: ['Kinetic captions', 'Live waveform', 'Loudness normalized'],
  },
  {
    id: 'social_highlights',
    name: 'Social media highlights',
    tagline: 'High-energy vertical hooks, punch-in zoom & pop text',
    description:
      'Built for TikTok, Instagram Reels, and YouTube Shorts with an animated hook banner, dynamic zoom, and wipe transitions.',
    default_ratio: '9:16',
    default_platform: 'tiktok',
    caption_style: 'pop',
    color_grade: 'vibrant',
    transition: 'wipeleft',
    default_primary: '#0F172A',
    default_accent: '#ff5e1a',
    intro_default: true,
    outro_default: false,
    waveform: false,
    progress_bar: true,
    dynamic_zoom: true,
    letterbox: false,
    music_default: true,
    badges: ['Hook banner', 'Dynamic zoom', '9:16 Shorts ready'],
  },
  {
    id: 'business_promo',
    name: 'Business and promotional videos',
    tagline: 'Branded intro slate, lower-third bar & CTA outro',
    description:
      'Polished corporate identity with an animated logo intro card, lower-third brand bar, corner bug, and branded CTA outro.',
    default_ratio: '9:16',
    default_platform: 'instagram_reels',
    caption_style: 'box-highlight',
    color_grade: 'clean',
    transition: 'slideleft',
    default_primary: '#0B1120',
    default_accent: '#6366F1',
    intro_default: true,
    outro_default: true,
    waveform: false,
    progress_bar: true,
    dynamic_zoom: false,
    letterbox: false,
    music_default: true,
    badges: ['Intro + CTA outro', 'Logo & lower-third', 'Brand colors'],
  },
  {
    id: 'cinematic_storytelling',
    name: 'Cinematic storytelling',
    tagline: 'Filmic grade, matte bars, title slate & crossfades',
    description:
      'Refined visual mood with cinematic color balance, vignette, editorial matte bars, serif title intro, and ambient score.',
    default_ratio: '9:16',
    default_platform: 'youtube_shorts',
    caption_style: 'clean',
    color_grade: 'cinematic',
    transition: 'fade',
    default_primary: '#09090B',
    default_accent: '#F59E0B',
    intro_default: true,
    outro_default: true,
    waveform: false,
    progress_bar: false,
    dynamic_zoom: true,
    letterbox: true,
    music_default: true,
    badges: ['Filmic grade', 'Matte bars', 'Ambient score'],
  },
];

const FALLBACK_PLATFORMS: OpenMotionPlatform[] = [
  { id: 'tiktok', label: 'TikTok (9:16)', ratio: '9:16', width: 1080, height: 1920, max_duration_s: 600 },
  { id: 'instagram_reels', label: 'Instagram Reels (9:16)', ratio: '9:16', width: 1080, height: 1920, max_duration_s: 90 },
  { id: 'youtube_shorts', label: 'YouTube Shorts (9:16)', ratio: '9:16', width: 1080, height: 1920, max_duration_s: 180 },
  { id: 'feed_portrait', label: 'Portrait Feed (4:5)', ratio: '4:5', width: 1080, height: 1350, max_duration_s: 300 },
  { id: 'linkedin', label: 'LinkedIn (1:1)', ratio: '1:1', width: 1080, height: 1080, max_duration_s: 600 },
  { id: 'youtube', label: 'YouTube (16:9)', ratio: '16:9', width: 1920, height: 1080, max_duration_s: 3600 },
];

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function OpenMotionView({
  projects,
  offline,
  initialProjectId = '',
  initialClipIndex = 0,
  onNotify,
}: {
  projects: ProjectSummary[];
  offline: boolean;
  initialProjectId?: string;
  initialClipIndex?: number;
  onNotify?: (message: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const completedProjects = useMemo(() => projects.filter((p) => p.status === 'complete'), [projects]);

  const [status, setStatus] = useState<OpenMotionStatus | null>(null);
  const [styles, setStyles] = useState<OpenMotionStyle[]>(FALLBACK_STYLES);
  const [platforms, setPlatforms] = useState<OpenMotionPlatform[]>(FALLBACK_PLATFORMS);

  // Source state
  const [sourceMode, setSourceMode] = useState<'project' | 'upload'>(
    initialProjectId || completedProjects.length > 0 ? 'project' : 'upload',
  );
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    initialProjectId || completedProjects[0]?.id || '',
  );
  const [projectClips, setProjectClips] = useState<Clip[]>([]);
  const [clipsProjectId, setClipsProjectId] = useState('');
  const [clipsLoadError, setClipsLoadError] = useState(false);
  const [clipsRetry, setClipsRetry] = useState(0);
  const [selectedClipIndex, setSelectedClipIndex] = useState<number>(initialClipIndex);
  const [videoFile, setVideoFile] = useState<File | null>(null);

  // Style & Brand state
  const [styleId, setStyleId] = useState<OpenMotionStyleId>('social_highlights');
  const [platformId, setPlatformId] = useState<string>('tiktok');
  const [resolution, setResolution] = useState<'720p' | '1080p'>('1080p');
  const [brandName, setBrandName] = useState('');
  const [primaryColor, setPrimaryColor] = useState('#0F172A');
  const [accentColor, setAccentColor] = useState('#ff5e1a');
  const [headline, setHeadline] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [outroCta, setOutroCta] = useState('');
  const [prompt, setPrompt] = useState('');
  const [includeIntro, setIncludeIntro] = useState(true);
  const [includeOutro, setIncludeOutro] = useState(false);
  const [captionsEnabled, setCaptionsEnabled] = useState(true);
  const [backgroundMusic, setBackgroundMusic] = useState(true);
  const [saveBrandKit, setSaveBrandKit] = useState(false);
  const [renderEnginesStatus, setRenderEnginesStatus] = useState<RenderEnginesStatus | null>(null);
  const [renderEngine, setRenderEngine] = useState<RenderEngineId>('ffmpeg');
  const [renderTemplate, setRenderTemplate] = useState<string>('');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoSavedName, setLogoSavedName] = useState<string | null>(null);
  const [colorsCustomized, setColorsCustomized] = useState(false);

  // Reference video state
  const [refOpen, setRefOpen] = useState(false);
  const [refFile, setRefFile] = useState<File | null>(null);
  const [refBusy, setRefBusy] = useState(false);
  const [refProfile, setRefProfile] = useState<OpenMotionReferenceProfile | null>(null);
  const [refError, setRefError] = useState('');

  // Jobs & preview stage
  const [jobs, setJobs] = useState<OpenMotionJob[]>([]);
  const [activeJob, setActiveJob] = useState<OpenMotionJob | null>(null);
  const [submittingMode, setSubmittingMode] = useState<'preview' | 'export' | null>(null);
  const [formError, setFormError] = useState('');
  const [showMotionMd, setShowMotionMd] = useState(false);
  const [showLogs, setShowLogs] = useState(false);

  const pollTimer = useRef<number | null>(null);
  const pollGeneration = useRef(0);
  const referenceGeneration = useRef(0);
  const colorWasChanged = useRef(false);

  const currentPlatform = useMemo(
    () => platforms.find((p) => p.id === platformId) || platforms[0]!,
    [platforms, platformId],
  );

  // Initial load: status, styles, brand kit, recent jobs
  useEffect(() => {
    if (offline) return;
    let cancelled = false;
    void api
      .getOpenMotionStatus()
      .then((s) => {
        if (!cancelled) setStatus(s);
      })
      .catch(() => undefined);
    void api
      .getRenderEngines()
      .then((res) => {
        if (!cancelled && res?.engines) setRenderEnginesStatus(res);
      })
      .catch(() => undefined);
    void api
      .getOpenMotionStyles()
      .then((res) => {
        if (!cancelled) {
          if (res.styles?.length) setStyles(res.styles);
          if (res.platforms?.length) setPlatforms(res.platforms);
        }
      })
      .catch(() => undefined);
    void api
      .getBrandKit()
      .then((kit) => {
        if (cancelled) return;
        if (kit.name && kit.name.toLowerCase() !== 'default') setBrandName((prev) => prev || kit.name);
        if (kit.accent && !colorWasChanged.current) {
          setAccentColor(kit.accent);
        }
        if (kit.assets?.logo) setLogoSavedName(kit.assets.logo);
      })
      .catch(() => undefined);
    void api
      .listOpenMotionJobs(15)
      .then((list) => {
        if (cancelled) return;
        setJobs((current) => [...current, ...list.filter((item) => !current.some((job) => job.id === item.id))]);
        setActiveJob((current) => current || list[0] || null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [offline]);

  // Apply handoff selections only when the handoff itself changes.
  useEffect(() => {
    if (initialProjectId) {
      setSelectedProjectId(initialProjectId);
      setSourceMode('project');
      setSelectedClipIndex(initialClipIndex);
    }
  }, [initialProjectId, initialClipIndex]);

  useEffect(() => {
    if (!selectedProjectId && completedProjects[0]) setSelectedProjectId(completedProjects[0].id);
  }, [completedProjects, selectedProjectId]);

  // Load clips for selected project
  useEffect(() => {
    setProjectClips([]);
    setClipsProjectId('');
    setClipsLoadError(false);
    if (offline || !selectedProjectId || sourceMode !== 'project') return;
    let cancelled = false;
    void api
      .getClips(selectedProjectId)
      .then((list) => {
        if (!cancelled) { setProjectClips(list); setClipsProjectId(selectedProjectId); }
      })
      .catch(() => {
        if (!cancelled) setClipsLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [offline, selectedProjectId, sourceMode, clipsRetry]);

  // Poll active running job
  useEffect(() => {
    if (pollTimer.current) {
      window.clearInterval(pollTimer.current);
      pollTimer.current = null;
    }
    if (!activeJob || (activeJob.status !== 'queued' && activeJob.status !== 'running')) {
      return;
    }
    const generation = ++pollGeneration.current;
    pollTimer.current = window.setInterval(() => {
      void api
        .getOpenMotionJob(activeJob.id)
        .then((fresh) => {
          if (generation !== pollGeneration.current) return;
          setActiveJob(fresh);
          setJobs((prev) => {
            const exists = prev.some((j) => j.id === fresh.id);
            return exists ? prev.map((j) => (j.id === fresh.id ? fresh : j)) : [fresh, ...prev];
          });
          if (fresh.status === 'complete') {
            onNotify?.(
              `OpenMotion ${fresh.result?.mode || 'render'} ready (${fresh.result?.width}×${fresh.result?.height}).`,
              'success',
            );
          } else if (fresh.status === 'failed') {
            onNotify?.(fresh.error || 'OpenMotion render failed.', 'error');
          }
        })
        .catch(() => undefined);
    }, 1200);
    return () => {
      pollGeneration.current += 1;
      if (pollTimer.current) {
        window.clearInterval(pollTimer.current);
        pollTimer.current = null;
      }
    };
  }, [activeJob?.id, activeJob?.status, onNotify]);

  const applyStylePreset = useCallback(
    (style: OpenMotionStyle) => {
      setStyleId(style.id);
      setIncludeIntro(style.intro_default);
      setIncludeOutro(style.outro_default);
      setBackgroundMusic(style.music_default);
      if (!colorsCustomized) {
        colorWasChanged.current = true;
        setPrimaryColor(style.default_primary);
        setAccentColor(style.default_accent);
      }
    },
    [colorsCustomized],
  );

  async function handleAnalyzeReference() {
    if (!refFile) return;
    const generation = ++referenceGeneration.current;
    setRefBusy(true);
    setRefError('');
    try {
      const profile = await api.analyzeOpenMotionReference(refFile);
      if (generation !== referenceGeneration.current) return;
      setRefProfile(profile);
      onNotify?.(`Reference analyzed: ${profile.pacing} pacing, recommended ${profile.recommended_style.replace('_', ' ')}.`, 'success');
    } catch (err) {
      if (generation === referenceGeneration.current) setRefError(err instanceof Error ? err.message : 'Reference analysis failed.');
    } finally {
      if (generation === referenceGeneration.current) setRefBusy(false);
    }
  }

  function applyReferenceProfile() {
    if (!refProfile) return;
    const matched = styles.find((s) => s.id === refProfile.recommended_style);
    if (matched) applyStylePreset(matched);
    if (refProfile.primary_color) setPrimaryColor(refProfile.primary_color);
    if (refProfile.accent_color) setAccentColor(refProfile.accent_color);
    colorWasChanged.current = true;
    setColorsCustomized(true);
    const matchingPlat = platforms.find((p) => p.ratio === refProfile.aspect_ratio);
    if (matchingPlat) setPlatformId(matchingPlat.id);
    onNotify?.('Applied reference style, palette, and aspect ratio.', 'success');
  }

  async function startRender(mode: 'preview' | 'export') {
    setFormError('');
    if (offline) {
      setFormError('Local CLIPEX backend is offline. Start it to render OpenMotion videos.');
      return;
    }
    if (sourceMode === 'upload' && !videoFile) {
      setFormError('Upload a video file first or switch to an existing project/clip.');
      return;
    }
    if (sourceMode === 'project' && !selectedProjectId) {
      setFormError('Select a completed project or upload a video file.');
      return;
    }
    if (sourceMode === 'project' && clipsProjectId !== selectedProjectId) {
      setFormError(clipsLoadError ? 'Could not load clips. Select Retry and try again.' : 'Wait for this project’s clips to load.');
      return;
    }

    setSubmittingMode(mode);
    try {
      const form = new FormData();
      form.append('style', styleId);
      form.append('mode', mode);
      form.append('platform', platformId);
      form.append('aspect_ratio', currentPlatform.ratio);
      form.append('resolution', resolution);
      form.append('brand_name', brandName.trim());
      form.append('primary_color', primaryColor);
      form.append('accent_color', accentColor);
      form.append('headline', headline.trim());
      form.append('subtitle', subtitle.trim());
      form.append('outro_cta', outroCta.trim());
      form.append('prompt', prompt.trim());
      form.append('include_intro', String(includeIntro));
      form.append('include_outro', String(includeOutro));
      form.append('captions_enabled', String(captionsEnabled));
      form.append('background_music', String(backgroundMusic));
      form.append('save_brand_kit', String(saveBrandKit));
      form.append('engine', renderEngine);
      if (renderEngine !== 'ffmpeg' && renderTemplate) {
        form.append('template', renderTemplate);
      }
      if (refProfile) {
        form.append('reference_profile_json', JSON.stringify(refProfile));
      }
      if (sourceMode === 'upload' && videoFile) {
        form.append('video', videoFile);
      } else {
        form.append('project_id', selectedProjectId);
        form.append('clip_index', String(selectedClipIndex));
      }
      if (logoFile) {
        form.append('logo', logoFile);
      }

      const queued = await api.createOpenMotionJob(form);
      pollGeneration.current += 1;
      setActiveJob(queued);
      setJobs((prev) => [queued, ...prev.filter((j) => j.id !== queued.id)]);
      onNotify?.(
        mode === 'preview' ? 'Queued fast OpenMotion preview render.' : 'Queued full-resolution OpenMotion export.',
        'info',
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not start OpenMotion render.');
    } finally {
      setSubmittingMode(null);
    }
  }

  async function handleCancelJob() {
    if (!activeJob) return;
    try {
      const updated = await api.cancelOpenMotionJob(activeJob.id);
      pollGeneration.current += 1;
      setActiveJob(updated);
      onNotify?.('Canceled OpenMotion job.', 'info');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not cancel job.', 'error');
    }
  }

  const isRunning = activeJob?.status === 'queued' || activeJob?.status === 'running';
  const result = activeJob?.result;

  return (
    <div className="mx-auto max-w-[1200px] space-y-6 pb-14">
      {/* Header */}
      <section className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#151518] p-5">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-[#1c1c21] px-2.5 py-0.5 text-[11px] text-zinc-300">
            <Wand2 className="h-3 w-3 text-orange-400" />
            <span>OpenMotion Auto-Edit</span>
            <span className="text-zinc-500">·</span>
            <span className="text-zinc-400">Motion Package v{status?.spec_version || '0.2'}</span>
            <span className="text-zinc-500">·</span>
            <span className="text-orange-400">$0 / render</span>
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-white">Branded Motion Graphics for Short-Form Video</h2>
          <p className="max-w-2xl text-xs leading-relaxed text-zinc-400">
            Apply animated intros, logos, lower-thirds, kinetic captions, waveforms, color grades, and transitions
            directly into real H.264 MP4s for TikTok, Instagram Reels, and YouTube Shorts — preview first, then export.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono ${
              status?.capabilities.nvenc
                ? 'border-orange-500/30 bg-orange-500/10 text-orange-300'
                : 'border-white/10 bg-[#1d1d22] text-zinc-300'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${offline ? 'bg-amber-400' : 'bg-orange-400'}`} />
            {offline ? 'Offline' : status?.capabilities.nvenc ? 'RTX NVENC' : 'FFmpeg CPU'}
          </span>
          <span className="rounded-lg border border-white/[0.08] bg-[#1d1d22] px-2.5 py-1.5 font-mono text-zinc-300">
            Storage: {status?.storage?.backend === 'r2' ? 'Cloudflare R2' : 'Private local'}
          </span>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left column: Controls */}
        <div className="lg:col-span-7 space-y-5">
          {/* 1. Video Source */}
          <section className="rounded-2xl border border-white/[0.08] bg-[#151518] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                <Film className="h-4 w-4 text-zinc-400" /> 1. Choose video source
              </h3>
              <div className="flex rounded-lg border border-white/[0.08] bg-[#0e0e10] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setSourceMode('project')}
                  className={`rounded-md px-3 py-1 font-medium transition-colors ${
                    sourceMode === 'project' ? 'bg-[#26262d] text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Existing project / clip
                </button>
                <button
                  type="button"
                  onClick={() => setSourceMode('upload')}
                  className={`rounded-md px-3 py-1 font-medium transition-colors ${
                    sourceMode === 'upload' ? 'bg-[#26262d] text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Upload new video
                </button>
              </div>
            </div>

            {sourceMode === 'project' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1.5">
                  <span className="text-[11px] font-medium text-zinc-400">Project</span>
                  <select
                    value={selectedProjectId}
                    onChange={(e) => {
                      setSelectedProjectId(e.target.value);
                      setSelectedClipIndex(0);
                    }}
                    className="w-full rounded-xl border border-white/10 bg-[#0e0e10] px-3 py-2 text-xs text-white outline-none focus:border-white/25"
                  >
                    {completedProjects.length === 0 ? (
                      <option value="">No completed projects — upload a video</option>
                    ) : (
                      completedProjects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title || `Project ${shortId(p.id)}`} ({p.meta?.clip_count || 0} clips)
                        </option>
                      ))
                    )}
                  </select>
                </label>

                <label className="space-y-1.5">
                  <span className="text-[11px] font-medium text-zinc-400">Clip or full video</span>
                  <select
                    value={selectedClipIndex}
                    disabled={clipsProjectId !== selectedProjectId}
                    onChange={(e) => setSelectedClipIndex(Number(e.target.value))}
                    className="w-full rounded-xl border border-white/10 bg-[#0e0e10] px-3 py-2 text-xs text-white outline-none focus:border-white/25"
                  >
                    <option value={0}>Full uploaded source video</option>
                    {projectClips.map((c, idx) => (
                      <option key={idx} value={idx + 1}>
                        Clip #{idx + 1} ({c.start.toFixed(1)}s – {c.end.toFixed(1)}s)
                      </option>
                    ))}
                  </select>
                  {clipsLoadError && (
                    <span role="alert" className="block text-xs text-rose-300">
                      Could not load clips. <button type="button" className="underline" onClick={() => setClipsRetry((value) => value + 1)}>Retry</button>
                    </span>
                  )}
                </label>
              </div>
            ) : (
              <label className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/15 bg-[#0e0e10]/70 px-4 py-6 text-center cursor-pointer hover:border-white/30 transition-colors">
                <Upload className="h-5 w-5 text-zinc-400" />
                <span className="text-xs font-medium text-white">
                  {videoFile ? videoFile.name : 'Click to select MP4, MOV, MKV, or WebM'}
                </span>
                <span className="text-[11px] text-zinc-500">
                  {videoFile ? formatBytes(videoFile.size) : 'Up to 500 MiB · processed asynchronously on backend'}
                </span>
                <input
                  type="file"
                  accept="video/mp4,video/quicktime,video/webm,video/x-matroska,.mp4,.mov,.mkv,.webm,.m4v"
                  className="sr-only focus:not-sr-only focus:outline focus:outline-2 focus:outline-orange-400"
                  onChange={(e) => setVideoFile(e.target.files?.[0] || null)}
                />
              </label>
            )}
          </section>

          {/* 2. Editing Styles */}
          <section className="rounded-2xl border border-white/[0.08] bg-[#151518] p-4 sm:p-5 space-y-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Sparkles className="h-4 w-4 text-zinc-400" /> 2. Select editing style
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {styles.map((st) => {
                const selected = styleId === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => applyStylePreset(st)}
                    className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                      selected
                        ? 'border-white/35 bg-[#1e1e24] ring-1 ring-white/15'
                        : 'border-white/[0.07] bg-[#0e0e10]/60 hover:border-white/18 hover:bg-[#18181d]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-semibold text-white">{st.name}</span>
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/20"
                          style={{ backgroundColor: st.default_accent }}
                        />
                      </div>
                      <p className="mt-1 text-[11px] text-zinc-400 leading-relaxed">{st.description}</p>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1">
                      {st.badges.map((badge) => (
                        <span
                          key={badge}
                          className="rounded-md border border-white/[0.07] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[9px] text-zinc-300"
                        >
                          {badge}
                        </span>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3. Brand Identity & Controls */}
          <section className="rounded-2xl border border-white/[0.08] bg-[#151518] p-4 sm:p-5 space-y-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Palette className="h-4 w-4 text-zinc-400" /> 3. Brand identity, format &amp; copy
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1.5">
                <span className="text-[11px] font-medium text-zinc-400">Brand name</span>
                <input
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  placeholder="e.g. Acme Studio"
                  className="w-full rounded-xl border border-white/10 bg-[#0e0e10] px-3 py-2 text-xs text-white placeholder:text-zinc-600 outline-none focus:border-white/25"
                />
              </label>

              <label className="space-y-1.5">
                <span className="text-[11px] font-medium text-zinc-400">Logo image (PNG / WebP / JPG)</span>
                <div className="flex items-center gap-2">
                  <label className="flex-1 truncate rounded-xl border border-white/10 bg-[#0e0e10] px-3 py-2 text-xs text-zinc-300 cursor-pointer hover:border-white/25">
                    {logoFile ? logoFile.name : logoSavedName ? `Saved kit logo (${logoSavedName})` : 'Upload brand logo…'}
                    <input
                      type="file"
                      accept="image/png,image/webp,image/jpeg,.png,.webp,.jpg,.jpeg"
                      className="sr-only focus:not-sr-only focus:outline focus:outline-2 focus:outline-orange-400"
                      onChange={(e) => setLogoFile(e.target.files?.[0] || null)}
                    />
                  </label>
                  {logoFile ? (
                    <button
                      type="button"
                      onClick={() => setLogoFile(null)}
                      className="rounded-lg border border-white/10 px-2.5 py-2 text-[11px] text-zinc-400 hover:text-white"
                    >
                      Clear
                    </button>
                  ) : null}
                </div>
              </label>

              <label className="space-y-1.5">
                <span className="text-[11px] font-medium text-zinc-400">Primary color</span>
                <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0e0e10] px-2 py-1.5">
                  <input
                    type="color"
                    value={primaryColor}
                    onChange={(e) => {
                      setPrimaryColor(e.target.value.toUpperCase());
                      setColorsCustomized(true);
                    }}
                    className="h-6 w-8 cursor-pointer rounded bg-transparent"
                  />
                  <input
                    value={primaryColor}
                    onChange={(e) => {
                      setPrimaryColor(e.target.value);
                      setColorsCustomized(true);
                    }}
                    className="flex-1 bg-transparent font-mono text-xs text-white outline-none"
                  />
                </div>
              </label>

              <label className="space-y-1.5">
                <span className="text-[11px] font-medium text-zinc-400">Accent color</span>
                <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0e0e10] px-2 py-1.5">
                  <input
                    type="color"
                    value={accentColor}
                    onChange={(e) => {
                      colorWasChanged.current = true;
                      setAccentColor(e.target.value.toUpperCase());
                      setColorsCustomized(true);
                    }}
                    className="h-6 w-8 cursor-pointer rounded bg-transparent"
                  />
                  <input
                    value={accentColor}
                    onChange={(e) => {
                      colorWasChanged.current = true;
                      setAccentColor(e.target.value);
                      setColorsCustomized(true);
                    }}
                    className="flex-1 bg-transparent font-mono text-xs text-white outline-none"
                  />
                </div>
              </label>

              <label className="space-y-1.5">
                <span className="text-[11px] font-medium text-zinc-400">Platform / aspect ratio</span>
                <select
                  value={platformId}
                  onChange={(e) => setPlatformId(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#0e0e10] px-3 py-2 text-xs text-white outline-none focus:border-white/25"
                >
                  {platforms.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1.5">
                <span className="text-[11px] font-medium text-zinc-400">Export resolution</span>
                <select
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value as '720p' | '1080p')}
                  className="w-full rounded-xl border border-white/10 bg-[#0e0e10] px-3 py-2 text-xs text-white outline-none focus:border-white/25"
                >
                  <option value="1080p">Full HD (1080p)</option>
                  <option value="720p">HD (720p)</option>
                </select>
              </label>

              <label className="space-y-1.5">
                <span className="text-[11px] font-medium text-zinc-400">Headline / intro title</span>
                <input
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  placeholder="Optional hook headline"
                  className="w-full rounded-xl border border-white/10 bg-[#0e0e10] px-3 py-2 text-xs text-white placeholder:text-zinc-600 outline-none focus:border-white/25"
                />
              </label>

              <label className="space-y-1.5">
                <span className="text-[11px] font-medium text-zinc-400">Subtitle / tagline</span>
                <input
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="Shown in intro & lower-third"
                  className="w-full rounded-xl border border-white/10 bg-[#0e0e10] px-3 py-2 text-xs text-white placeholder:text-zinc-600 outline-none focus:border-white/25"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1.5">
                <span className="text-[11px] font-medium text-zinc-400">Outro CTA text</span>
                <input
                  value={outroCta}
                  onChange={(e) => setOutroCta(e.target.value)}
                  placeholder="e.g. Follow for daily drops"
                  className="w-full rounded-xl border border-white/10 bg-[#0e0e10] px-3 py-2 text-xs text-white placeholder:text-zinc-600 outline-none focus:border-white/25"
                />
              </label>
              <label className="space-y-1.5">
                <span className="text-[11px] font-medium text-zinc-400">Optional direction notes</span>
                <input
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="e.g. crisp 15s cut, fade transitions"
                  className="w-full rounded-xl border border-white/10 bg-[#0e0e10] px-3 py-2 text-xs text-white placeholder:text-zinc-600 outline-none focus:border-white/25"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-x-5 gap-y-2 pt-1 text-xs text-zinc-300">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={includeIntro} onChange={(e) => setIncludeIntro(e.target.checked)} className="accent-white" />
                Branded intro card
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={includeOutro} onChange={(e) => setIncludeOutro(e.target.checked)} className="accent-white" />
                Branded outro CTA
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={captionsEnabled} onChange={(e) => setCaptionsEnabled(e.target.checked)} className="accent-white" />
                Animated captions
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={backgroundMusic} onChange={(e) => setBackgroundMusic(e.target.checked)} className="accent-white" />
                Background music bed
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={saveBrandKit} onChange={(e) => setSaveBrandKit(e.target.checked)} className="accent-white" />
                Save to Brand Kit
              </label>
            </div>

            {(() => {
              const engineMap = renderEnginesStatus?.engines;
              const availableEngines = engineMap
                ? (['ffmpeg', 'remotion', 'hyperframes'] as RenderEngineId[])
                    .map((id) => engineMap[id])
                    .filter((e): e is NonNullable<typeof e> => Boolean(e && e.available))
                : [
                    {
                      id: 'ffmpeg' as RenderEngineId,
                      label: 'FFmpeg (Default)',
                      available: true,
                      templates: [],
                    },
                  ];
              const activeMeta = availableEngines.find((e) => e.id === renderEngine) ?? availableEngines[0];
              const templates = (activeMeta?.templates || []).filter((t) => t.available !== false);

              return (
                <div className="space-y-2 border-t border-white/[0.06] pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-zinc-300">Motion Card Render Engine</span>
                    <span className="font-mono text-[10px] text-zinc-500">FFmpeg final muxer</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {availableEngines.map((eng) => {
                      const active = renderEngine === eng.id;
                      return (
                        <button
                          key={eng.id}
                          type="button"
                          onClick={() => {
                            setRenderEngine(eng.id);
                            const firstTpl = (eng.templates || []).find((t) => t.available !== false)?.id || '';
                            setRenderTemplate(eng.id === 'ffmpeg' ? '' : firstTpl);
                          }}
                          className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                            active
                              ? 'border-sky-400/70 bg-sky-500/15 text-white'
                              : 'border-white/[0.08] bg-[#0e0e10] text-zinc-300 hover:border-white/20'
                          }`}
                        >
                          {eng.label}
                        </button>
                      );
                    })}
                  </div>
                  {renderEngine !== 'ffmpeg' && templates.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {templates.map((tpl) => {
                        const active = (renderTemplate || templates[0]?.id) === tpl.id;
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => setRenderTemplate(tpl.id)}
                            title={tpl.description}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                              active
                                ? 'border-purple-400/70 bg-purple-500/15 text-white'
                                : 'border-white/[0.08] bg-[#0e0e10] text-zinc-300 hover:border-white/20'
                            }`}
                          >
                            {tpl.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}
          </section>

          {/* 4. Reference Video Style Inspiration */}
          <section className="rounded-2xl border border-white/[0.08] bg-[#151518] overflow-hidden">
            <button
              type="button"
              onClick={() => setRefOpen((v) => !v)}
              className="flex w-full items-center justify-between px-4 py-3.5 sm:px-5 text-left hover:bg-white/[0.02]"
            >
              <div>
                <h3 className="text-sm font-semibold text-white">4. Reference video for style inspiration (optional)</h3>
                <p className="text-[11px] text-zinc-500">
                  Extract real pacing, cuts/min, aspect ratio, and dominant color palette locally with OpenCV.
                </p>
              </div>
              <ChevronDown className={`h-4 w-4 text-zinc-400 transition-transform ${refOpen ? 'rotate-180' : ''}`} />
            </button>
            {refOpen ? (
              <div className="border-t border-white/[0.06] px-4 py-4 sm:px-5 space-y-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="flex-1 min-w-[200px] truncate rounded-xl border border-white/10 bg-[#0e0e10] px-3 py-2 text-xs text-zinc-300 cursor-pointer hover:border-white/25">
                    {refFile ? refFile.name : 'Choose reference video (MP4/MOV/WebM)…'}
                    <input
                      type="file"
                      accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm,.mkv"
                      className="sr-only focus:not-sr-only focus:outline focus:outline-2 focus:outline-orange-400"
                      onChange={(e) => {
                        referenceGeneration.current += 1;
                        setRefFile(e.target.files?.[0] || null);
                        setRefProfile(null);
                        setRefBusy(false);
                        setRefError('');
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    disabled={!refFile || refBusy || offline}
                    onClick={() => void handleAnalyzeReference()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.08] px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/[0.14] disabled:opacity-50"
                  >
                    {refBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                    Analyze reference
                  </button>
                </div>
                {refError ? <p className="text-xs text-rose-300">{refError}</p> : null}
                {refProfile ? (
                  <div className="rounded-xl border border-orange-500/25 bg-orange-500/10 p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-orange-200">
                        Recommended: {refProfile.recommended_style.replace(/_/g, ' ')} · {refProfile.pacing} pacing (
                        {refProfile.cuts_per_minute ?? 0} cuts/min) · {refProfile.aspect_ratio}
                      </span>
                      <button
                        type="button"
                        onClick={applyReferenceProfile}
                        className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-zinc-200"
                      >
                        Apply style &amp; colors
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-orange-100/80">Extracted palette:</span>
                      {(refProfile.palette || []).map((hex) => (
                        <span
                          key={hex}
                          title={hex}
                          className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-black/40 px-1.5 py-0.5 font-mono text-[10px] text-white"
                        >
                          <span className="h-2.5 w-2.5 rounded-sm border border-white/20" style={{ backgroundColor: hex }} />
                          {hex}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>
        </div>

        {/* Right column: Actions, Job Progress, Preview Player & Exports */}
        <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-20">
          <section className="rounded-2xl border border-white/[0.08] bg-[#151518] p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={isRunning || submittingMode !== null || offline}
                onClick={() => void startRender('preview')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#222228] px-3 py-2.5 text-xs font-semibold text-white hover:bg-[#2c2c34] disabled:opacity-50 cursor-pointer"
              >
                {submittingMode === 'preview' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />}
                Preview Edit
              </button>
              <button
                type="button"
                disabled={isRunning || submittingMode !== null || offline}
                onClick={() => void startRender('export')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white px-3 py-2.5 text-xs font-semibold text-[#111111] hover:bg-zinc-200 disabled:opacity-50 cursor-pointer"
              >
                {submittingMode === 'export' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                Export Final MP4
              </button>
            </div>

            {formError ? (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            ) : null}

            {/* Active Background Job Progress */}
            {activeJob && isRunning ? (
              <div className="rounded-xl border border-white/10 bg-[#0e0e10] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-2 font-medium text-white">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-orange-400" />
                    {activeJob.current_step.replace(/_/g, ' ')}
                  </span>
                  <span className="font-mono text-[11px] text-zinc-400">
                    {activeJob.progress_pct}%
                    {activeJob.eta_seconds != null ? ` · ~${activeJob.eta_seconds}s` : ''}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className="h-full rounded-full bg-orange-400 transition-all duration-300"
                    style={{ width: `${Math.max(4, activeJob.progress_pct)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setShowLogs((v) => !v)}
                    className="text-[11px] text-zinc-400 hover:text-white"
                  >
                    {showLogs ? 'Hide logs' : 'Show logs'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCancelJob()}
                    className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-white/[0.06]"
                  >
                    <Square className="h-2.5 w-2.5 fill-current" /> Cancel
                  </button>
                </div>
                {showLogs ? (
                  <div className="max-h-28 overflow-y-auto rounded-lg bg-black/50 p-2 font-mono text-[10px] text-zinc-400 space-y-1">
                    {activeJob.logs.map((l, i) => (
                      <div key={i}>
                        <span className="text-zinc-600">{l.step || 'log'}:</span> {l.message}
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            {activeJob?.status === 'failed' ? (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{activeJob.error || 'Render failed. Check source video and try again.'}</span>
              </div>
            ) : null}

            {/* Preview / Export Video Stage */}
            <div className="flex flex-col items-center justify-center rounded-xl border border-white/[0.07] bg-black/70 p-3">
              {result ? (
                <div className="w-full space-y-3">
                  <div className="flex justify-center">
                    <video
                      key={result.job_id}
                      src={result.preview_url}
                      controls
                      playsInline
                      className={`max-h-[460px] rounded-xl border border-white/10 bg-black ${
                        result.ratio === '9:16' ? 'aspect-[9/16] w-auto' : 'w-full'
                      }`}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-300">
                    <span className="inline-flex items-center gap-1.5 text-orange-300 font-medium">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {result.mode === 'preview' ? 'Preview ready' : 'Final export ready'}
                    </span>
                    <span className="font-mono text-zinc-400">
                      {result.width}×{result.height} · {result.duration}s · {formatBytes(result.size_bytes)} · {result.encoder}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {result.effects_applied.map((fx) => (
                      <span
                        key={fx}
                        className="rounded border border-white/[0.07] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[9px] text-zinc-300"
                      >
                        {fx}
                      </span>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <a
                      href={result.download_url}
                      download
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-black hover:bg-zinc-200"
                    >
                      <Download className="h-3.5 w-3.5" /> Download MP4
                    </a>
                    <a
                      href={result.package_url}
                      download
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2 text-xs font-semibold text-white hover:bg-white/[0.1]"
                    >
                      <FileCode2 className="h-3.5 w-3.5" /> Motion Package (.ZIP)
                    </a>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowMotionMd((v) => !v)}
                    className="w-full rounded-lg border border-white/[0.07] bg-[#141418] px-3 py-1.5 text-[11px] text-zinc-300 hover:bg-[#1b1b21]"
                  >
                    {showMotionMd ? 'Hide' : 'Inspect'} generated MOTION.md blueprint
                  </button>
                  {showMotionMd ? (
                    <pre className="max-h-56 overflow-auto rounded-lg border border-white/[0.07] bg-black/70 p-3 font-mono text-[10px] leading-relaxed text-zinc-300 whitespace-pre-wrap">
                      {result.motion_md}
                    </pre>
                  ) : null}
                </div>
              ) : (
                <div className="py-16 text-center space-y-2">
                  <div className="mx-auto grid h-11 w-11 place-items-center rounded-xl border border-white/10 bg-[#1a1a1f] text-zinc-400">
                    <Wand2 className="h-5 w-5" />
                  </div>
                  <p className="text-xs font-medium text-zinc-200">Preview your branded edit here</p>
                  <p className="mx-auto max-w-[260px] text-[11px] text-zinc-500">
                    Click <strong>Preview Edit</strong> to inspect timing, colors, logo, and captions before exporting full HD.
                  </p>
                </div>
              )}
            </div>
          </section>

          {/* Recent OpenMotion Jobs */}
          {jobs.length > 0 ? (
            <section className="rounded-2xl border border-white/[0.08] bg-[#151518] p-4 space-y-2.5">
              <h4 className="text-xs font-semibold text-white">Recent OpenMotion renders</h4>
              <div className="space-y-1.5 max-h-52 overflow-y-auto">
                {jobs.slice(0, 8).map((job) => (
                  <button
                    key={job.id}
                    type="button"
                    onClick={() => { if (job.id !== activeJob?.id) pollGeneration.current += 1; setActiveJob(job); }}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                      activeJob?.id === job.id
                        ? 'border-white/25 bg-[#1f1f26] text-white'
                        : 'border-white/[0.06] bg-[#0e0e10]/60 text-zinc-300 hover:bg-[#19191f]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {String(job.payload.style || job.result?.style_name || 'OpenMotion').replace(/_/g, ' ')}
                      </p>
                      <p className="font-mono text-[10px] text-zinc-500">
                        {String(job.payload.mode || job.result?.mode || 'render')} · {shortId(job.id)}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] capitalize text-zinc-400">
                      {job.status === 'running' ? `${job.progress_pct}%` : job.status}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
