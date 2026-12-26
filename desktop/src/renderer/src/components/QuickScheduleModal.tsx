import { FormEvent, useEffect, useState } from 'react';
import { CalendarDays, Sparkles, X } from 'lucide-react';
import { SocialPublishModal } from './SocialPublishModal';
import * as api from '../lib/api';
import { isStudioSocialPlatform, onlyStudioPlatforms } from '../lib/studioSocialPlatforms';

const PLATFORMS = [
  { id: 'youtube', label: 'YouTube Shorts', accent: 'border-rose-500/40 bg-rose-500/15 text-rose-200' },
  { id: 'tiktok', label: 'TikTok', accent: 'border-cyan-400/40 bg-cyan-400/15 text-cyan-200' },
  { id: 'instagram', label: 'Instagram Reels', accent: 'border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-200' },
  { id: 'linkedin', label: 'LinkedIn', accent: 'border-sky-500/40 bg-sky-500/15 text-sky-200' },
  { id: 'x', label: 'X', accent: 'border-zinc-400/40 bg-zinc-400/15 text-zinc-100' },
  { id: 'facebook', label: 'Facebook', accent: 'border-blue-500/40 bg-blue-500/15 text-blue-200' },
] as const;

function defaultFutureLocal(): string {
  const d = new Date(Date.now() + 2 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export interface QuickScheduleModalProps {
  open: boolean;
  projectId: string;
  clipIndex: number;
  initialCaption?: string;
  onClose: () => void;
  onScheduled?: () => Promise<void> | void;
  onNotify?: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

export function QuickScheduleModal({
  open,
  projectId,
  clipIndex,
  initialCaption = '',
  onClose,
  onScheduled,
  onNotify,
}: QuickScheduleModalProps) {
  const [youtubeSchedule, setYoutubeSchedule] = useState(false);
  const [platform, setPlatform] = useState<string>('youtube');
  const [scheduledAt, setScheduledAt] = useState<string>(defaultFutureLocal);
  const [caption, setCaption] = useState<string>(initialCaption);
  const [hashtags, setHashtags] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [loadingCopy, setLoadingCopy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setYoutubeSchedule(false);
    setPlatform('youtube');
    setScheduledAt(defaultFutureLocal());
    setCaption(initialCaption);
    setHashtags([]);
    if (!projectId) return;
    let cancelled = false;
    setLoadingCopy(true);
    void api
      .socialCopy(projectId, clipIndex)
      .then((copy) => {
        if (cancelled) return;
        const combined = [copy.caption, (copy.hashtags || []).join(' ')].filter(Boolean).join('\n\n');
        if (combined) setCaption(combined);
        setHashtags(copy.hashtags || []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoadingCopy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, projectId, clipIndex, initialCaption]);

  if (!open) return null;
  if (youtubeSchedule) return (
    <SocialPublishModal open={open} projectId={projectId} clipIndex={clipIndex} initialMode="scheduled" initialPlatform="youtube"
      initialCaption={caption} initialScheduledAt={scheduledAt} onClose={onClose} onDone={onScheduled} onNotify={onNotify} />
  );

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (!isStudioSocialPlatform(platform)) { setError('Select YouTube Shorts or TikTok.'); return; }
    if (!scheduledAt) {
      setError('Choose a future date and time.');
      return;
    }
    if (platform === 'youtube') {
      setYoutubeSchedule(true);
      return;
    }
    setBusy(true);
    try {
      await api.createPlan(projectId, clipIndex, {
        platform,
        caption: caption.trim(),
        scheduled_at: new Date(scheduledAt).toISOString(),
      });
      await onScheduled?.();
      onNotify?.(`Scheduled clip #${clipIndex} for ${platform}.`, 'success');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not schedule clip.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="studio-overlay fixed inset-0 z-50 grid place-items-center bg-black/70 px-4 backdrop-blur-sm" onClick={onClose}>
      <form
        onSubmit={(e) => void submit(e)}
        onClick={(e) => e.stopPropagation()}
        className="studio-dialog w-full max-w-lg rounded-2xl border border-white/12 bg-layer-1 p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-violet-300">
              Social Queue · Clip #{clipIndex}
            </p>
            <h3 className="mt-1 flex items-center gap-2 text-lg font-semibold text-white">
              <CalendarDays className="h-4 w-4 text-orange-300" /> Schedule Post
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-white/[0.06] hover:text-white"
            aria-label="Close scheduler"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2">
          <span className="text-xs font-medium text-zinc-400">Platform</span>
          <div className="grid grid-cols-2 gap-2">
            {onlyStudioPlatforms(PLATFORMS, (item) => item.id).map((item) => {
              const active = platform === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPlatform(item.id)}
                  className={`rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                    active ? item.accent : 'border-white/[0.08] bg-black/40 text-zinc-300 hover:border-white/20'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <label className="block space-y-1.5 text-xs">
          <span className="font-medium text-zinc-400">Publish time</span>
          <input
            type="datetime-local"
            value={scheduledAt}
            onChange={(e) => setScheduledAt(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-sm text-white outline-none focus:border-violet-500/60"
            required
          />
        </label>

        <label className="block space-y-1.5 text-xs">
          <span className="flex items-center justify-between text-zinc-400">
            <span className="font-medium">Caption &amp; Hashtags</span>
            {loadingCopy ? (
              <span className="inline-flex items-center gap-1 font-mono text-[10px] text-violet-300">
                <Sparkles className="h-3 w-3" /> Generating copy…
              </span>
            ) : hashtags.length ? (
              <span className="font-mono text-[10px] text-orange-300">{hashtags.length} tags loaded</span>
            ) : null}
          </span>
          <textarea
            rows={4}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Write a hook caption and hashtags…"
            className="w-full rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-sm text-white placeholder:text-zinc-500 outline-none focus:border-violet-500/60"
          />
        </label>

        <p className="text-[11px] text-zinc-500">
          {platform === 'youtube' ? 'Continue to choose your connected YouTube channel and its required audience setting.'
            : 'Saved locally in your CLIPEX Content Calendar. Export a ready-to-post ZIP bundle or dispatch via webhook anytime.'}
        </p>

        {error ? <p className="text-xs text-rose-400">{error}</p> : null}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/12 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-white/[0.06]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-violet-500 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-400 disabled:opacity-60"
          >
            {busy ? 'Scheduling…' : 'Save to Calendar'}
          </button>
        </div>
      </form>
    </div>
  );
}
