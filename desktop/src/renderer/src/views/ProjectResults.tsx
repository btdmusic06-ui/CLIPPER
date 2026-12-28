import { isFreeMode } from '../lib/freeMode';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  Check,
  ChevronDown,
  Copy,
  Download,
  FileCode2,
  Grid2x2,
  ImageIcon,
  Languages,
  List,
  Loader2,
  Lock,
  Pause,
  Play,
  Scissors,
  Search,
  Send,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { QuickScheduleModal } from '../components/QuickScheduleModal';
import { SocialPublishModal } from '../components/SocialPublishModal';
import type { ProducerTabId } from '../components/StudioSidebar';
import { UpgradeResolutionModal } from '../components/UpgradeResolutionModal';
import * as api from '../lib/api';
import { releaseVideoElement } from '../lib/mediaCleanup';
import { shareOrSaveVideoBlob } from '../lib/files';
import {
  clipHookTitle,
  computeScoreBreakdown,
  formatClock,
  formatDuration,
  isResolutionLocked,
  loadClipReactions,
  RESOLUTION_OPTIONS,
  saveClipReaction,
  shortId,
  type ClipReaction,
} from '../lib/format';
import type { Account, Clip, ExportResolution, ProjectSummary } from '../lib/types';

const STOP_WORDS = new Set(['the', 'and', 'for', 'that', 'with', 'this', 'from', 'your', 'have', 'are', 'was', 'just', 'like', 'about']);

function scoreTone(score: number): { badge: string; bar: string } {
  if (score >= 88) {
    return {
      badge: 'border-orange-400/40 bg-orange-400/15 text-orange-200',
      bar: 'bg-orange-400',
    };
  }
  if (score >= 76) {
    return {
      badge: 'border-violet-400/40 bg-violet-500/20 text-violet-100',
      bar: 'bg-violet-400',
    };
  }
  return {
    badge: 'border-amber-400/40 bg-amber-500/15 text-amber-200',
    bar: 'bg-amber-400',
  };
}

function ClipVideoStage({
  src,
  clip,
  clipNumber,
  compact,
  onTimeUpdate,
  videoRef,
}: {
  src: string;
  clip: Clip;
  clipNumber: number;
  compact?: boolean;
  onTimeUpdate: (t: number) => void;
  videoRef: (el: HTMLVideoElement | null) => void;
}) {
  const localRef = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    const element = localRef.current;
    return () => { if (element) releaseVideoElement(element); };
  }, []);

  function togglePlay() {
    const el = localRef.current;
    if (!el) return;
    if (el.paused) void el.play().catch(() => undefined);
    else el.pause();
  }

  return (
    <div
      className={`group relative overflow-hidden rounded-2xl border border-white/10 bg-black ${compact ? 'mx-auto' : 'shrink-0'}`}
      style={{
        width: '100%',
        maxWidth: clip.scoring_mode === 'manual_import' ? (compact ? 240 : 320) : (compact ? 150 : 160),
        aspectRatio: clip.scoring_mode === 'manual_import' && clip.recommended_ratio
          ? clip.recommended_ratio.replace(':', ' / ') : '9 / 16',
        flexShrink: 0,
      }}
    >
      <video
        ref={(el) => {
          localRef.current = el;
          videoRef(el);
        }}
        src={src}
        muted={muted}
        playsInline
        preload="none"
        onTimeUpdate={(e) => onTimeUpdate(e.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onClick={togglePlay}
        className="absolute inset-0 h-full w-full cursor-pointer object-contain"
        style={{ position: 'absolute', inset: 0, display: 'block', width: '100%', height: '100%', objectFit: 'contain' }}
      />

      {/* Top badges */}
      <div className="pointer-events-none absolute inset-x-2 top-2 flex items-center justify-between">
        <span className="rounded-full bg-black/75 px-2 py-0.5 font-mono text-[10px] font-semibold text-white backdrop-blur-md">
          #{clipNumber}
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setMuted((m) => !m);
          }}
          className="pointer-events-auto grid h-6 w-6 place-items-center rounded-full bg-black/70 text-white backdrop-blur-md hover:bg-black"
          aria-label={muted ? 'Unmute' : 'Mute'}
        >
          {muted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
        </button>
      </div>

      {/* Play button overlay */}
      <button
        type="button"
        onClick={togglePlay}
        className={`absolute inset-0 flex items-center justify-center transition-opacity ${
          playing ? 'opacity-0 group-hover:opacity-100' : 'opacity-100'
        }`}
        aria-label={playing ? 'Pause clip' : 'Play clip'}
      >
        <span className="grid h-11 w-11 place-items-center rounded-full border border-white/25 bg-black/60 text-white shadow-xl backdrop-blur-md transition-transform hover:scale-105">
          {playing ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4 fill-current" />}
        </span>
      </button>

      {/* Duration pill */}
      <span className="pointer-events-none absolute bottom-2 right-2 rounded-full bg-black/75 px-2 py-0.5 font-mono text-[10px] text-zinc-200 backdrop-blur-md">
        {formatDuration(clip.start, clip.end)}
      </span>
    </div>
  );
}

export function ProjectResults({
  projectId,
  account = null,
  onBack,
  onEditClip,
  onOpenMotion,
  onOpenTool,
  onRefreshPlans,
  onOpenSocials,
  onNotify,
}: {
  projectId: string;
  account?: Account | null;
  onBack: () => void;
  onEditClip: (clipIndex: number) => void;
  onOpenMotion?: (projectId: string, clipIndex: number) => void;
  onOpenTool: (tab: ProducerTabId) => void;
  onRefreshPlans?: () => Promise<void>;
  onOpenSocials?: () => void;
  onNotify?: (message: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [clips, setClips] = useState<Clip[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryError, setRecoveryError] = useState('');
  const recoverToEditor = useRef<string | null>(null);
  const [layout, setLayout] = useState<'list' | 'grid'>('grid');
  const [sortBy, setSortBy] = useState<'score' | 'time' | 'duration'>('score');
  const [filterMode, setFilterMode] = useState<'all' | 'liked'>('all');
  const [showDisliked, setShowDisliked] = useState(false);
  const [autoEditPrompt, setAutoEditPrompt] = useState('');
  const [autoEditBusy, setAutoEditBusy] = useState(false);
  const [autoEditResult, setAutoEditResult] = useState<{ download: string; effects_applied: string[]; duration: number; encoder: string } | null>(null);
  const [reactions, setReactions] = useState<Record<number, ClipReaction>>({});
  const [playTimes, setPlayTimes] = useState<Record<number, number>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState<Set<number> | null>(null);
  const [searchSignals, setSearchSignals] = useState<Record<number, string[]>>({});
  const [searching, setSearching] = useState(false);
  const [socialMap, setSocialMap] = useState<Record<number, { caption: string; hashtags: string[] }>>({});
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [scheduleClip, setScheduleClip] = useState<number | null>(null);
  const [publishClip, setPublishClip] = useState<number | null>(null);
  const [zipping, setZipping] = useState(false);
  const [downloadMenuClip, setDownloadMenuClip] = useState<number | null>(null);
  const [downloadMenuFromLeft, setDownloadMenuFromLeft] = useState(false);
  const [downloadingClip, setDownloadingClip] = useState<{ clipNumber: number; resolution: ExportResolution } | null>(null);
  const [upgradePrompt, setUpgradePrompt] = useState<{
    resolution: ExportResolution;
    requiredPlan: 'starter' | 'pro';
    upgradeUrl?: string;
  } | null>(null);

  async function handleDownloadResolution(clipNumber: number, res: ExportResolution) {
    setDownloadMenuClip(null);
    const gate = isResolutionLocked(res, account);
    if (gate.locked && gate.requiredPlan) {
      if (isFreeMode(account)) { onNotify?.('This export resolution is unavailable on the current engine.', 'error'); return; }
      setUpgradePrompt({ resolution: res, requiredPlan: gate.requiredPlan });
      return;
    }
    const meta = RESOLUTION_OPTIONS.find((o) => o.id === res);
    setDownloadingClip({ clipNumber, resolution: res });
    if (res === '1440p' || res === '4k') {
      onNotify?.(`Rendering Clip #${clipNumber} in ${meta?.label || res}…`, 'info');
    }
    try {
      const blob = await api.downloadClipAtResolution(projectId, clipNumber, res);
      const outcome = await shareOrSaveVideoBlob(
        blob,
        `clipper-${shortId(projectId)}-clip-${clipNumber}-${res}.mp4`,
        `CLIPEX Clip #${clipNumber}`,
      );
      if (outcome !== 'cancelled') {
        onNotify?.(
          outcome === 'shared'
            ? `Ready to save Clip #${clipNumber} (${meta?.label || res}).`
            : `Downloaded Clip #${clipNumber} in ${meta?.label || res}.`,
          'success',
        );
      }
    } catch (err) {
      if (err instanceof api.ApiError && err.code === 'upgrade_required' && !isFreeMode(account)) {
        const reqPlan = err.requiredPlan === 'starter' ? 'starter' : 'pro';
        setUpgradePrompt({ resolution: res, requiredPlan: reqPlan, upgradeUrl: err.upgradeUrl });
      } else {
        onNotify?.(err instanceof Error ? err.message : 'Download failed.', 'error');
      }
    } finally {
      setDownloadingClip(null);
    }
  }

  const videoRefs = useRef<Record<number, HTMLVideoElement | null>>({});
  function openClipEditor(index: number) {
    // Release every Range request synchronously before opening a new editor fetch.
    for (const element of Object.values(videoRefs.current)) {
      if (element) releaseVideoElement(element);
    }
    onEditClip(index);
  }

  const load = useCallback(async (background = false) => {
    if (!background) setLoading(true);
    setError('');
    try {
      const info = await api.getProject(projectId);
      setProject(info);
      setReactions(loadClipReactions(projectId));
      if (info.status === 'complete') {
        const nextClips = await api.getClips(projectId);
        setClips(nextClips);
      } else {
        setClips([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load project.');
    } finally {
      if (!background) setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    recoverToEditor.current = null;
    setRecoveryError('');
    void load(false);
  }, [load]);

  useEffect(() => {
    if (recoverToEditor.current !== projectId || project?.status !== 'complete' || !clips.length) return;
    recoverToEditor.current = null;
    openClipEditor(1);
  }, [projectId, project?.status, clips.length]);

  async function recoverSavedVideo() {
    if (!project?.manual_recovery_available || !project.job_id || recoveryBusy) return;
    setRecoveryBusy(true);
    setRecoveryError('');
    recoverToEditor.current = projectId;
    try {
      await api.retryJob(project.job_id);
      await load(true);
    } catch (err) {
      recoverToEditor.current = null;
      setRecoveryError(err instanceof Error ? err.message : 'Could not open the saved video.');
    } finally {
      setRecoveryBusy(false);
    }
  }

  // Poll while processing with faster refresh and clean stop on terminal states
  useEffect(() => {
    if (
      !project ||
      project.status === 'complete' ||
      project.status === 'failed' ||
      project.status === 'needs_source' ||
      project.status === 'canceled'
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      void load(true);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [project, load]);

  const orderedEntries = useMemo(() => {
    const rows = clips.map((clip, index) => ({ clip, clipNumber: index + 1 }));
    const filtered = rows.filter(({ clipNumber }) => {
      const reaction = reactions[clipNumber] ?? null;
      if (filterMode === 'liked' && reaction !== 'like') return false;
      if (!showDisliked && reaction === 'dislike') return false;
      if (searchMatches && !searchMatches.has(clipNumber)) return false;
      return true;
    });
    filtered.sort((a, b) => {
      if (sortBy === 'time') return a.clip.start - b.clip.start;
      if (sortBy === 'duration') return (b.clip.end - b.clip.start) - (a.clip.end - a.clip.start);
      return (b.clip.activity_score ?? b.clip.score ?? b.clip.rank ?? 0) - (a.clip.activity_score ?? a.clip.score ?? a.clip.rank ?? 0);
    });
    return filtered;
  }, [clips, reactions, filterMode, showDisliked, searchMatches, sortBy]);

  async function runReSearch() {
    const q = searchQuery.trim();
    if (!q) {
      setSearchMatches(null);
      setSearchSignals({});
      return;
    }
    setSearching(true);
    try {
      const res = await api.searchProjectClips(projectId, { query: q, limit: 25 });
      const hits = Array.isArray(res.clips)
        ? res.clips
        : Array.isArray(res.results)
          ? res.results
          : [];
      const indices = new Set<number>();
      const sigMap: Record<number, string[]> = {};
      for (const item of hits as Array<Record<string, unknown>>) {
        const directIdx = Number(item.clip_index ?? item.index);
        const itemSignals = Array.isArray(item.matched_signals)
          ? item.matched_signals.map((s) => String(s))
          : [];
        if (Number.isInteger(directIdx) && directIdx > 0) {
          indices.add(directIdx);
          if (itemSignals.length) sigMap[directIdx] = Array.from(new Set([...(sigMap[directIdx] || []), ...itemSignals]));
          continue;
        }
        const rs = Number(item.start);
        const re = Number(item.end);
        if (Number.isFinite(rs) && Number.isFinite(re)) {
          clips.forEach((c, i) => {
            const overlap = Math.min(c.end, re) - Math.max(c.start, rs);
            if (overlap > 0.4) {
              const cn = i + 1;
              indices.add(cn);
              if (itemSignals.length) sigMap[cn] = Array.from(new Set([...(sigMap[cn] || []), ...itemSignals]));
            }
          });
        }
      }
      if (indices.size === 0) {
        const ql = q.toLowerCase();
        clips.forEach((c, i) => {
          if (c.words.some((w) => w.text.toLowerCase().includes(ql))) indices.add(i + 1);
        });
      }
      setSearchMatches(indices);
      setSearchSignals(sigMap);
      onNotify?.(`Matched ${indices.size} clip${indices.size === 1 ? '' : 's'} for "${q}".`, 'info');
    } catch {
      const ql = q.toLowerCase();
      const indices = new Set<number>();
      clips.forEach((c, i) => {
        if (c.words.some((w) => w.text.toLowerCase().includes(ql))) indices.add(i + 1);
      });
      setSearchMatches(indices);
      setSearchSignals({});
    } finally {
      setSearching(false);
    }
  }

  function react(clipNumber: number, next: 'like' | 'dislike') {
    const current = reactions[clipNumber] ?? null;
    const updated = saveClipReaction(projectId, clipNumber, current === next ? null : next);
    setReactions(updated);
  }

  async function loadSocial(clipNumber: number) {
    if (socialMap[clipNumber]) {
      setSocialMap((prev) => {
        const next = { ...prev };
        delete next[clipNumber];
        return next;
      });
      return;
    }
    try {
      const copy = await api.socialCopy(projectId, clipNumber);
      setSocialMap((prev) => ({ ...prev, [clipNumber]: copy }));
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not load social copy.', 'error');
    }
  }

  async function copySocial(clipNumber: number) {
    const copy = socialMap[clipNumber];
    if (!copy) return;
    const text = [copy.caption, copy.hashtags.join(' ')].filter(Boolean).join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(clipNumber);
      window.setTimeout(() => setCopiedIdx(null), 1800);
    } catch {
      onNotify?.('Clipboard permission unavailable.', 'error');
    }
  }

  async function exportAllZip() {
    if (!clips.length) return;
    setZipping(true);
    try {
      const blob = await api.exportZip(projectId, clips.map((_, i) => i + 1));
      api.downloadBlob(blob, `clipper-${shortId(projectId)}.zip`);
      onNotify?.(`Downloaded ${clips.length} clips as ZIP.`, 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'ZIP export failed', 'error');
    } finally {
      setZipping(false);
    }
  }

  if (loading && !project) {
    return (
      <div className="mx-auto max-w-6xl space-y-4">
        <div className="h-10 w-64 animate-pulse rounded-xl bg-white/[0.06]" />
        <div className="h-72 animate-pulse rounded-2xl bg-white/[0.04]" />
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-2 text-xs text-zinc-300 hover:text-white">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to projects
        </button>
        <p className="text-sm font-semibold text-rose-200">{error || 'Project not found.'}</p>
      </div>
    );
  }

  if (project.status !== 'complete') {
    const isFailed = project.status === 'failed';
    const isCanceled = project.status === 'canceled';
    const needsSource = project.status === 'needs_source';
    const step = (project.current_step || '').toLowerCase();
    const isManualStep = step === 'manual_editing';
    const stages = isManualStep
      ? ['Ingest footage', 'Check for speech', 'Prepare manual editor']
      : ['Ingest footage', 'Transcribe speech', 'Score & rank hooks', 'Render vertical clips'];
    const pct = Math.max(0, Math.min(100, Number(project.progress_pct ?? 0)));
    let activeStage = 0;
    if (isManualStep) {
      activeStage = 2;
    } else if (step === 'rendering_clips' || step === 'auto_editing' || step === 'saving' || pct >= 55) {
      activeStage = 3;
    } else if (step === 'analyzing_highlights' || step === 'picking_moments' || pct >= 35) {
      activeStage = 2;
    } else if (step === 'transcribing' || step === 'diarizing' || pct >= 12) {
      activeStage = 1;
    } else {
      activeStage = 0;
    }
    const statusLabel = needsSource ? 'A video file is required' : isFailed
      ? 'Processing failed'
      : isCanceled
        ? 'Processing canceled'
        : project.status_message || `Status: ${project.status} — auto-refreshing`;
    return (
      <div className="mx-auto max-w-3xl space-y-6 py-10">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs text-zinc-400 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> All Projects
        </button>
        <div className="studio-hero-glow rounded-3xl border border-white/10 p-8 space-y-6 text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-violet-500/35 bg-violet-500/15">
            <Sparkles className={`h-6 w-6 ${isFailed || isCanceled || needsSource ? 'text-amber-400' : 'text-sky-300 animate-pulse'}`} />
          </div>
          <div>
            <h2 className="text-2xl font-bold text-white">
              {project.title || `Project ${shortId(project.id)}`}
            </h2>
            <p className="mt-1 text-sm text-zinc-300">{statusLabel}</p>
          </div>
          {needsSource ? (
            <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-left text-xs leading-relaxed text-amber-200">This older URL-import project is paused. Your project history is kept. Start a new project with the original video file you own or have permission to edit, or an authorized direct video-file URL.</p>
          ) : isFailed || isCanceled ? (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-left text-xs text-rose-200">
              {project.error || (isCanceled ? 'This project was canceled before completion.' : 'An error occurred while processing this video.')}
              {isFailed && project.manual_recovery_available && project.job_id ? (
                <div className="mt-4 space-y-3">
                  <p>Your original video is still saved. Open it for manual editing without automatic speech captions or an AI score. No additional processing minutes are needed.</p>
                  <button type="button" disabled={recoveryBusy} onClick={() => void recoverSavedVideo()}
                    className="inline-flex items-center gap-2 rounded-xl bg-violet-500 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-400 disabled:opacity-50">
                    {recoveryBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Scissors className="h-3.5 w-3.5" />}
                    {recoveryBusy ? 'Preparing saved video...' : 'Open saved video in Editor'}
                  </button>
                  {recoveryError ? <p role="alert" className="text-rose-100">{recoveryError}</p> : null}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5 text-left">
                <div className="flex items-center justify-between font-mono text-[11px] text-zinc-400">
                  <span>{step ? step.replace(/_/g, ' ') : project.status}</span>
                  <span>{pct}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.max(4, pct)}%`,
                      background: 'linear-gradient(90deg, #38bdf8 0%, #a855f7 55%, #ff6b2b 100%)',
                    }}
                  />
                </div>
              </div>
              <div className="grid sm:grid-cols-4 gap-2 text-left">
                {stages.map((stage, i) => {
                  const done = i < activeStage;
                  const active = i === activeStage;
                  return (
                    <div
                      key={stage}
                      className={`rounded-xl border p-3 text-xs transition-colors ${
                        active
                          ? 'border-orange-400/50 bg-orange-500/15 text-orange-100'
                          : done
                            ? 'border-sky-400/40 bg-sky-500/10 text-sky-100'
                            : 'border-white/[0.08] bg-black/40 text-zinc-400'
                      }`}
                    >
                      <p className="flex items-center justify-between font-mono text-[10px]">
                        <span className={done ? 'text-sky-300' : active ? 'text-orange-300' : 'text-zinc-500'}>
                          0{i + 1}
                        </span>
                        {done ? <Check className="h-3.5 w-3.5 text-sky-300" /> : null}
                        {active ? <Loader2 className="h-3 w-3 animate-spin text-orange-300" /> : null}
                      </p>
                      <p className="mt-1 font-medium">{stage}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const likedCount = Object.values(reactions).filter((v) => v === 'like').length;
  const dislikedCount = Object.values(reactions).filter((v) => v === 'dislike').length;

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      {/* Header Bar */}
      <section className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-white/[0.08] bg-layer-1 p-4">
        <div className="min-w-0 space-y-1">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-xs text-zinc-400 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> All Projects
          </button>
          <h2 className="truncate text-xl font-bold text-white">
            {project.title || `Project ${shortId(project.id)}`}
          </h2>
          <p className="font-mono text-[11px] text-zinc-500">
            {clips.length} clip{clips.length === 1 ? '' : 's'}
            {project.meta?.source?.duration ? ` · ${formatClock(project.meta.source.duration)} source` : ''}
            {project.meta?.source?.width && project.meta?.source?.height
              ? ` · ${project.meta.source.width}×${project.meta.source.height}`
              : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void exportAllZip()}
            disabled={zipping}
            className="inline-flex items-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-4 py-2 text-xs font-medium text-white hover:bg-white/[0.1] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" /> {zipping ? 'Bundling…' : 'Export All (.ZIP)'}
          </button>
          <button
            type="button"
            onClick={() => openClipEditor(1)}
            className="inline-flex items-center gap-2 rounded-xl bg-violet-500 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-400"
          >
            <Scissors className="h-3.5 w-3.5" /> Open Editor
          </button>
        </div>
      </section>

      {project.meta?.manual_import ? (
        <div className="rounded-xl border border-sky-400/25 bg-sky-400/10 px-4 py-3 text-xs leading-relaxed text-sky-100">
          <p className="font-semibold">{project.meta.manual_import.message}</p>
          <p className="mt-1 text-sky-200/85">No automatic captions or AI engagement score were generated. Add your own text, trim, or edit the original footage in Editor.</p>
          {project.meta.manual_import.auto_edit_skipped ? <p className="mt-1">Auto-edit was skipped so the original audio and visuals stay intact.</p> : null}
        </div>
      ) : null}
      {project.meta?.gaming_highlights ? <div className="rounded-xl border border-sky-400/25 bg-sky-400/10 px-4 py-3 text-xs leading-relaxed text-sky-100">
        <p className="font-semibold">Gaming highlights · {project.meta.gaming_highlights.suggestions} local activity suggestions</p>
        <p>{project.meta.gaming_highlights.suggestions ? 'Review each cut before editing. The score measures relative media activity, not engagement or virality.' : 'No sustained gameplay motion met the threshold. Your source is preserved and a manual review is available.'}</p>
        <p>Original framing and audio preserved; no automatic transcription or publishing.</p>
        {project.meta.gaming_highlights.audio_events === 'unavailable' ? <p>Optional sound classifier was unavailable; ranking used motion and measured audio energy only.</p> : null}
        {project.meta.gaming_highlights.audio_events === 'completed' ? <p>Optional local sound model labels are suggestions only, not verified events.</p> : null}
      </div> : null}
      {/* Filter / Re-Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runReSearch();
            }}
            className="flex items-center gap-2 rounded-xl border border-white/10 bg-layer-1 p-2"
          >
            <Search className="h-3.5 w-3.5 text-violet-400" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ClipAnything re-search…"
              className="w-44 sm:w-56 bg-transparent text-xs text-white placeholder:text-zinc-500 outline-none"
            />
            {searchMatches ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSearchMatches(null);
                  setSearchSignals({});
                }}
                className="font-mono text-[10px] text-zinc-400 hover:text-white"
              >
                Clear
              </button>
            ) : null}
            <button
              type="submit"
              disabled={searching}
              className="rounded-lg bg-white/10 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-white/20"
            >
              {searching ? '…' : 'Find'}
            </button>
          </form>

          <div className="flex rounded-xl border border-white/[0.08] bg-layer-1 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`rounded-lg px-2.5 py-1 ${filterMode === 'all' ? 'bg-violet-500/20 text-white' : 'text-zinc-400'}`}
            >
              All ({clips.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('liked')}
              className={`rounded-lg px-2.5 py-1 ${filterMode === 'liked' ? 'bg-orange-400/20 text-orange-200' : 'text-zinc-400'}`}
            >
              Liked ({likedCount})
            </button>
          </div>

          {dislikedCount > 0 ? (
            <button
              type="button"
              onClick={() => setShowDisliked((v) => !v)}
              className={`rounded-xl border px-2.5 py-1.5 text-[11px] ${
                showDisliked ? 'border-rose-400/40 bg-rose-500/15 text-rose-200' : 'border-white/[0.08] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {showDisliked ? 'Hide' : 'Show'} disliked ({dislikedCount})
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <select
            value={project.meta?.manual_import && sortBy === 'score' ? 'time' : sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="rounded-xl border border-white/10 bg-layer-1 px-3 py-1.5 text-xs text-white outline-none"
          >
            {!project.meta?.manual_import && <option value="score">{project.meta?.gaming_highlights ? "Sort: Activity" : "Sort: AI Engagement Estimate"}</option>}
            <option value="time">Sort: Chronological</option>
            <option value="duration">Sort: Duration</option>
          </select>
          <div className="flex rounded-xl border border-white/[0.08] bg-layer-1 p-0.5">
            <button
              type="button"
              onClick={() => setLayout('list')}
              aria-label="List view"
              className={`rounded-lg p-1.5 ${layout === 'list' ? 'bg-white/12 text-white' : 'text-zinc-500'}`}
            >
              <List className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setLayout('grid')}
              aria-label="Grid view"
              className={`rounded-lg p-1.5 ${layout === 'grid' ? 'bg-white/12 text-white' : 'text-zinc-500'}`}
            >
              <Grid2x2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* AI Auto-Edit Prompt Bar */}
      <div className="rounded-2xl border border-white/[0.08] bg-layer-1 p-4 flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
        <input
          type="text"
          value={autoEditPrompt}
          onChange={(e) => setAutoEditPrompt(e.target.value)}
          placeholder="AI Auto-Edit prompt, e.g. Turn this into a cinematic 30s TikTok with animated captions, smooth transitions & background music"
          className="flex-1 rounded-xl border border-white/10 bg-black/60 px-4 py-2 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-orange-400/50"
        />
        <button
          type="button"
          disabled={autoEditBusy || autoEditPrompt.trim().length < 3}
          onClick={() => {
            setAutoEditBusy(true);
            setAutoEditResult(null);
            void api
              .autoEditProject(projectId, { prompt: autoEditPrompt.trim(), clip_index: 1 })
              .then((res) => {
                setAutoEditResult({
                  download: res.download,
                  effects_applied: res.effects_applied,
                  duration: res.duration,
                  encoder: res.encoder,
                });
                onNotify?.(`Auto-Edit rendered (${res.duration}s via ${res.encoder}).`, 'success');
              })
              .catch((err) => {
                onNotify?.(err instanceof Error ? err.message : 'Auto-Edit failed', 'error');
              })
              .finally(() => setAutoEditBusy(false));
          }}
          className="shrink-0 rounded-xl bg-white text-black text-xs font-semibold px-4 py-2 hover:bg-zinc-200 disabled:opacity-50 cursor-pointer"
        >
          {autoEditBusy ? 'Rendering…' : 'Run Auto-Edit'}
        </button>
        {onOpenMotion ? (
          <button
            type="button"
            onClick={() => onOpenMotion(projectId, 1)}
            className="shrink-0 inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2 text-xs font-semibold text-white hover:bg-white/[0.12] cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5 text-orange-400" /> OpenMotion Studio
          </button>
        ) : null}
      </div>
      {autoEditResult ? (
        <div className="rounded-xl border border-orange-400/25 bg-orange-400/10 p-4 text-xs text-orange-200 flex flex-wrap items-center justify-between gap-2">
          <span>
            Rendered {autoEditResult.duration}s MP4 ({autoEditResult.encoder}) · {autoEditResult.effects_applied.join(', ')}
          </span>
          <a href={autoEditResult.download} download className="font-semibold text-white underline underline-offset-4">
            Download MP4
          </a>
        </div>
      ) : null}

      {/* Clips */}
      {!orderedEntries.length ? (
        <div className="rounded-2xl border border-dashed border-white/12 bg-layer-1/60 py-12 text-center text-xs text-zinc-500">
          No clips match your current filter.
        </div>
      ) : layout === 'list' ? (
        <div className="space-y-4">
          {orderedEntries.map(({ clip, clipNumber }) => {
            const breakdown = computeScoreBreakdown(clip);
            const tone = breakdown ? scoreTone(breakdown.overall) : null;
            const reaction = reactions[clipNumber] ?? null;
            const currentTime = playTimes[clipNumber] ?? 0;
            const absTime = clip.start + currentTime;
            const activeWordIdx = Math.max(
              0,
              clip.words.findIndex((w) => absTime >= w.start && absTime <= w.end),
            );
            const social = socialMap[clipNumber];
            const dlUrl = `/projects/${projectId}/clips/${clipNumber}/download`;

            return (
              <article
                key={clipNumber}
                className={`flex flex-col sm:flex-row gap-6 rounded-2xl sm:rounded-3xl border border-white/[0.08] bg-layer-1 p-4 sm:p-6 transition-colors hover:border-white/18 ${
                  reaction === 'dislike' ? 'opacity-60' : ''
                }`}
              >
                <ClipVideoStage
                  src={dlUrl}
                  clip={clip}
                  clipNumber={clipNumber}
                  onTimeUpdate={(t) => setPlayTimes((prev) => ({ ...prev, [clipNumber]: t }))}
                  videoRef={(el) => {
                    videoRefs.current[clipNumber] = el;
                  }}
                />

                <div className="min-w-0 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-4">
                    {/* Title + Virality Score */}
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-500">
                          Clip #{clipNumber} · {formatClock(clip.start)} – {formatClock(clip.end)}
                        </p>
                        <h3 className="mt-1 text-lg font-bold leading-snug text-white">
                          {clipHookTitle(clip)}
                        </h3>
                      </div>
                      {breakdown && tone ? <div className={`shrink-0 rounded-2xl border px-4 py-2 text-center ${tone.badge}`} title="AI estimate only — not a guaranteed performance prediction.">
                        <p className="font-mono text-2xl font-extrabold leading-none">{breakdown.overall}</p>
                        <p className="mt-0.5 font-mono text-[9px] uppercase tracking-[0.14em] opacity-80">
                          AI Estimate
                        </p>
                      </div> : <span className="text-[11px] text-zinc-400">{clip.activity_score != null ? "Activity "+clip.activity_score+"/100" : "Not scored"}</span>}
                    </div>

                    {clip.analysis_mode === 'gaming_activity' && clip.activity?.audio_events?.length ? <p className="text-xs text-zinc-400">Sound model suggestions (not confirmed events): {clip.activity.audio_events.map(e=>e.label).join(', ')}</p> : null}
                    {/* 4-Pillar Virality Breakdown */}
                    {breakdown && tone ? <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {([
                        ['Hook', breakdown.hook],
                        ['Flow', breakdown.flow],
                        ['Engagement', breakdown.engagement],
                        ['Trend', breakdown.trend],
                      ] as const).map(([label, val]) => (
                        <div key={label} className="rounded-xl border border-white/[0.06] bg-black/45 p-3">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-zinc-400">{label}</span>
                            <span className="font-mono font-semibold text-white">{val}</span>
                          </div>
                          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/[0.08]">
                            <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${val}%` }} />
                          </div>
                        </div>
                      ))}
                    </div> : null}

                    {/* AI Rationale pills & Search signal pills */}
                    {(clip.reasons && clip.reasons.length > 0) || (searchSignals[clipNumber]?.length ?? 0) > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {(searchSignals[clipNumber] || []).slice(0, 4).map((sig, i) => (
                          <span
                            key={`sig-${i}`}
                            className="inline-flex items-center gap-1 rounded-full border border-orange-400/35 bg-orange-400/12 px-2.5 py-0.5 font-mono text-[10px] text-orange-200"
                          >
                            {sig}
                          </span>
                        ))}
                        {(clip.reasons || []).slice(0, 4).map((reason, i) => (
                          <span
                            key={i}
                            className="inline-flex items-center gap-1 rounded-full border border-violet-500/25 bg-violet-500/10 px-2.5 py-0.5 text-[11px] text-violet-200"
                          >
                            <Sparkles className="h-2.5 w-2.5 text-orange-300" /> {reason}
                          </span>
                        ))}
                      </div>
                    ) : null}

                    {/* Interactive Transcript */}
                    <div className="rounded-2xl border border-white/[0.06] bg-black/40 p-3">
                      <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500">
                        Transcript — click any word to seek
                      </p>
                      <div className="max-h-28 overflow-y-auto text-[13px] leading-relaxed text-zinc-300">
                        {clip.words.slice(0, 120).map((word, wi) => {
                          const isCurrent = wi === activeWordIdx && currentTime > 0;
                          const isKeyword =
                            word.text.replace(/[^A-Za-z]/g, '').length >= 5 &&
                            !STOP_WORDS.has(word.text.toLowerCase());
                          return (
                            <button
                              key={`${word.start}-${wi}`}
                              type="button"
                              onClick={() => {
                                const vid = videoRefs.current[clipNumber];
                                if (vid) {
                                  vid.currentTime = Math.max(0, word.start - clip.start);
                                  void vid.play().catch(() => undefined);
                                }
                              }}
                              className={`mr-1 inline rounded px-0.5 transition-colors hover:bg-white/10 ${
                                isCurrent
                                  ? 'bg-orange-400 text-black font-semibold'
                                  : isKeyword
                                    ? 'text-orange-200'
                                    : 'text-zinc-300'
                              }`}
                            >
                              {word.text}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Expandable Social Copy */}
                    {social ? (
                      <div className="rounded-xl border border-white/10 bg-layer-1 p-3 text-xs space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-violet-300">
                            Social Copy
                          </span>
                          <button
                            type="button"
                            onClick={() => void copySocial(clipNumber)}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/12 px-2 py-0.5 text-[11px] text-zinc-200 hover:bg-white/10"
                          >
                            {copiedIdx === clipNumber ? (
                              <>
                                <Check className="h-3 w-3 text-orange-300" /> Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" /> Copy
                              </>
                            )}
                          </button>
                        </div>
                        <p className="text-zinc-200 leading-relaxed">{social.caption}</p>
                        {social.hashtags.length ? (
                          <p className="font-mono text-[11px] text-orange-300">{social.hashtags.join(' ')}</p>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  {/* Action Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openClipEditor(clipNumber)}
                        className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 px-4 py-2 text-xs font-semibold text-white shadow-md hover:opacity-95"
                      >
                        <Scissors className="h-3.5 w-3.5" /> Edit clip
                      </button>
                      <div className="relative">
                        <button
                          type="button"
                          disabled={downloadingClip?.clipNumber === clipNumber}
                          onClick={() => setDownloadMenuClip((prev) => (prev === clipNumber ? null : clipNumber))}
                          className="inline-flex items-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs font-medium text-white hover:bg-white/[0.1] disabled:opacity-60"
                        >
                          {downloadingClip?.clipNumber === clipNumber ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-orange-300" />
                              Rendering {downloadingClip.resolution === '4k' ? '4K' : downloadingClip.resolution}…
                            </>
                          ) : (
                            <>
                              <Download className="h-3.5 w-3.5" />
                              Download
                              <ChevronDown className="h-3 w-3 opacity-70" />
                            </>
                          )}
                        </button>
                        {downloadMenuClip === clipNumber ? (
                          <div
                            className="studio-menu absolute left-0 bottom-full mb-2 z-40 w-60 max-w-[calc(100vw-2.5rem)] origin-[60px_100%] rounded-[20px] border border-white/12 bg-layer-1 p-2 shadow-2xl text-xs"
                            onMouseLeave={() => setDownloadMenuClip(null)}
                          >
                            <p className="px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500">
                              Export Resolution
                            </p>
                            {RESOLUTION_OPTIONS.map((opt) => {
                              const gate = isResolutionLocked(opt.id, account);
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => void handleDownloadResolution(clipNumber, opt.id)}
                                  className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-zinc-100 hover:bg-white/[0.07]"
                                >
                                  <div>
                                    <p className="font-medium leading-tight">{opt.label}</p>
                                    <p className="font-mono text-[10px] text-zinc-500">{opt.dims}</p>
                                  </div>
                                  {gate.locked ? (
                                    <span className="inline-flex items-center gap-1 rounded-full border border-orange-400/35 bg-orange-400/10 px-2 py-0.5 font-mono text-[10px] text-orange-300">
                                      <Lock className="h-2.5 w-2.5" /> {isFreeMode(account) ? 'Unavailable' : opt.badge}
                                    </span>
                                  ) : (
                                    <span className="rounded-full bg-white/[0.06] px-2 py-0.5 font-mono text-[10px] text-zinc-400">
                                      MP4
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => setPublishClip(clipNumber)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-black hover:bg-zinc-200"
                      >
                        <Send className="h-3.5 w-3.5" /> Publish
                      </button>
                      <button
                        type="button"
                        onClick={() => setScheduleClip(clipNumber)}
                        className="inline-flex items-center gap-2 rounded-xl border border-white/12 px-3 py-2 text-xs text-zinc-200 hover:bg-white/[0.06]"
                      >
                        <CalendarDays className="h-3.5 w-3.5" /> Schedule
                      </button>
                      <button
                        type="button"
                        onClick={() => void loadSocial(clipNumber)}
                        className="inline-flex items-center gap-2 rounded-xl border border-white/12 px-3 py-2 text-xs text-zinc-200 hover:bg-white/[0.06]"
                      >
                        <Sparkles className="h-3.5 w-3.5" /> Social copy
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenTool('thumbnails')}
                        className="inline-flex items-center gap-1 rounded-xl border border-white/[0.08] px-2.5 py-2 text-xs text-zinc-300 hover:bg-white/[0.06]"
                        title="Generate thumbnails"
                      >
                        <ImageIcon className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenTool('dubbing')}
                        className="inline-flex items-center gap-1 rounded-xl border border-white/[0.08] px-2.5 py-2 text-xs text-zinc-300 hover:bg-white/[0.06]"
                        title="AI Dubbing"
                      >
                        <Languages className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void api
                            .exportXml(projectId, clipNumber)
                            .then((blob) => api.downloadBlob(blob, `clipper-${shortId(projectId)}-clip-${clipNumber}.xml`))
                        }
                        className="inline-flex items-center gap-1 rounded-xl border border-white/[0.08] px-2.5 py-2 text-xs text-zinc-300 hover:bg-white/[0.06]"
                        title="Export Premiere / DaVinci XML"
                      >
                        <FileCode2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => react(clipNumber, 'like')}
                        aria-label="Like clip"
                        className={`grid h-8 w-8 place-items-center rounded-xl border transition-colors ${
                          reaction === 'like'
                            ? 'border-orange-400/50 bg-orange-400/20 text-orange-200'
                            : 'border-white/10 text-zinc-400 hover:text-white'
                        }`}
                      >
                        <ThumbsUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => react(clipNumber, 'dislike')}
                        aria-label="Dislike clip"
                        className={`grid h-8 w-8 place-items-center rounded-xl border transition-colors ${
                          reaction === 'dislike'
                            ? 'border-rose-400/50 bg-rose-500/20 text-rose-200'
                            : 'border-white/10 text-zinc-400 hover:text-white'
                        }`}
                      >
                        <ThumbsDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {orderedEntries.map(({ clip, clipNumber }) => {
            const breakdown = computeScoreBreakdown(clip);
            const tone = breakdown ? scoreTone(breakdown.overall) : null;
            const reaction = reactions[clipNumber] ?? null;
            const currentTime = playTimes[clipNumber] ?? 0;
            const absTime = clip.start + currentTime;
            const activeWordIdx = Math.max(
              0,
              clip.words.findIndex((w) => absTime >= w.start && absTime <= w.end),
            );
            const dlUrl = `/projects/${projectId}/clips/${clipNumber}/download`;

            return (
              <article
                key={clipNumber}
                className={`flex flex-col gap-4 rounded-2xl border border-white/[0.08] bg-layer-1 p-4 hover:border-violet-500/40 ${
                  reaction === 'dislike' ? 'opacity-60' : ''
                }`}
              >
                <div className="relative">
                  <ClipVideoStage
                    src={dlUrl}
                    clip={clip}
                    clipNumber={clipNumber}
                    compact
                    onTimeUpdate={(t) => setPlayTimes((prev) => ({ ...prev, [clipNumber]: t }))}
                    videoRef={(el) => {
                      videoRefs.current[clipNumber] = el;
                    }}
                  />
                  {breakdown && tone ? <span
                    className={`absolute right-2 bottom-9 rounded-full border px-2 py-0.5 font-mono text-[11px] font-bold backdrop-blur-md ${tone.badge}`}
                  >
                    {breakdown.overall}
                  </span> : <span className="absolute right-2 bottom-9 rounded-full bg-black/70 px-2 py-0.5 text-[11px] text-zinc-300">{clip.activity_score != null ? "Activity "+clip.activity_score+"/100" : "Not scored"}</span>}
                </div>
                <p className="line-clamp-2 text-xs font-semibold text-white">{clipHookTitle(clip)}</p>
                {clip.analysis_mode === 'gaming_activity' && <div className="text-[10px] text-zinc-300 space-y-1">
                  <p>{formatClock(clip.start)} - {formatClock(clip.end)}</p>
                  <p>{clip.reasons?.join(' · ')}</p>
                  {clip.activity?.audio_events?.length ? <p>Sound model suggestions: {clip.activity.audio_events.map(e=>e.label).join(', ')}</p> : null}
                </div>}
                <div className="mt-auto flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openClipEditor(clipNumber)}
                    className="flex-1 rounded-xl bg-violet-500 py-1.5 text-xs font-semibold text-white hover:bg-violet-400"
                  >
                    Edit clip
                  </button>
                  <div className="relative">
                    <button
                      type="button"
                      disabled={downloadingClip?.clipNumber === clipNumber}
                      onClick={(event) => {
                        // The menu is 224px wide: open it rightwards when it would run under the sidebar.
                        const button = event.currentTarget;
                        const edge = button.closest('main')?.getBoundingClientRect().left ?? 0;
                        setDownloadMenuFromLeft(button.getBoundingClientRect().right - 224 < edge + 8);
                        setDownloadMenuClip((prev) => (prev === clipNumber ? null : clipNumber));
                      }}
                      className="grid h-8 w-8 place-items-center rounded-xl border border-white/12 text-zinc-200 hover:bg-white/[0.08] disabled:opacity-60"
                      title="Download resolution"
                      aria-label="Download clip"
                    >
                      {downloadingClip?.clipNumber === clipNumber ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-orange-300" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                    </button>
                    {downloadMenuClip === clipNumber ? (
                      <div
                        className={`studio-menu absolute bottom-full mb-2 z-40 w-56 ${downloadMenuFromLeft ? 'left-0 origin-[16px_100%]' : 'right-0 origin-[calc(100%-16px)_100%]'} rounded-[20px] border border-white/12 bg-layer-1 p-2 shadow-2xl text-xs`}
                        onMouseLeave={() => setDownloadMenuClip(null)}
                      >
                        <p className="px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500">
                          Export Resolution
                        </p>
                        {RESOLUTION_OPTIONS.map((opt) => {
                          const gate = isResolutionLocked(opt.id, account);
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => void handleDownloadResolution(clipNumber, opt.id)}
                              className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-zinc-100 hover:bg-white/[0.07]"
                            >
                              <div>
                                <p className="font-medium leading-tight">{opt.label}</p>
                                <p className="font-mono text-[10px] text-zinc-500">{opt.dims}</p>
                              </div>
                              {gate.locked ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-orange-400/35 bg-orange-400/10 px-1.5 py-0.5 font-mono text-[10px] text-orange-300">
                                  <Lock className="h-2.5 w-2.5" /> {isFreeMode(account) ? 'Unavailable' : opt.badge}
                                </span>
                              ) : (
                                <span className="font-mono text-[10px] text-zinc-400">MP4</span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => react(clipNumber, 'like')}
                    className={`grid h-8 w-8 place-items-center rounded-xl border ${
                      reaction === 'like' ? 'border-orange-400/50 bg-orange-400/20 text-orange-200' : 'border-white/10 text-zinc-400'
                    }`}
                  >
                    <ThumbsUp className="h-3 w-3" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <QuickScheduleModal
        open={scheduleClip !== null}
        projectId={projectId}
        clipIndex={scheduleClip ?? 1}
        onClose={() => setScheduleClip(null)}
        onScheduled={onRefreshPlans}
        onNotify={onNotify}
      />

      <SocialPublishModal
        open={publishClip !== null}
        projectId={projectId}
        clipIndex={publishClip ?? 1}
        onClose={() => setPublishClip(null)}
        onDone={onRefreshPlans}
        onOpenSocials={onOpenSocials}
        onNotify={onNotify}
      />

      <UpgradeResolutionModal
        open={upgradePrompt !== null && !isFreeMode(account)}
        freeMode={isFreeMode(account)}
        resolution={upgradePrompt?.resolution ?? '4k'}
        currentPlan={account?.plan}
        requiredPlan={upgradePrompt?.requiredPlan ?? 'pro'}
        upgradeUrl={upgradePrompt?.upgradeUrl}
        onClose={() => setUpgradePrompt(null)}
      />
    </div>
  );
}
