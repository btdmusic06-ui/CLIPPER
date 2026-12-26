import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  Check,
  ImagePlus,
  Loader2,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import * as api from '../lib/api';
import { socialStatusLabel } from '../lib/socialStatus';
import { hasYouTubeAudience, youtubeAudienceOptions } from '../lib/youtubeCompliance';
import { YouTubePublishNotice } from './YouTubePublishNotice';
import type { SocialAccount, SocialPlatformStatus } from '../lib/types';

interface TargetDraft {
  title: string;
  caption: string;
  hashtags: string;
  privacy: string;
  tiktokMode: 'inbox_draft' | 'direct_post';
  facebookFormat: 'reel' | 'video';
  madeForKids: boolean | null;
}

function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function defaultFutureLocal(): string {
  const d = new Date(Date.now() + 2 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toUtcIsoInTimeZone(localDateTime: string, timeZone: string): string {
  // Interpret YYYY-MM-DDTHH:mm wall time in the chosen IANA timezone without browser-local drift.
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(localDateTime);
  if (!match) return new Date(localDateTime).toISOString();
  const [, y, mo, d, h, mi] = match;
  const wallAsUtc = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), 0);
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    const parts = Object.fromEntries(formatter.formatToParts(new Date(wallAsUtc)).map((p) => [p.type, p.value]));
    const formattedUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour === '24' ? '0' : parts.hour),
      Number(parts.minute),
      Number(parts.second),
    );
    const offsetMs = formattedUtc - wallAsUtc;
    return new Date(wallAsUtc - offsetMs).toISOString();
  } catch {
    return new Date(localDateTime).toISOString();
  }
}

const TIMEZONE_OPTIONS: string[] = (() => {
  const local = browserTimeZone();
  try {
    const supported = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone');
    if (Array.isArray(supported) && supported.length) {
      return Array.from(new Set([local, 'UTC', ...supported]));
    }
  } catch {
    /* ignore */
  }
  return Array.from(new Set([local, 'UTC', 'America/New_York', 'America/Los_Angeles', 'Europe/London', 'Europe/Madrid', 'Asia/Tokyo']));
})();

function makeIdempotencyKey(projectId: string, clipIndex: number): string {
  const rand = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `clip-${projectId}-${clipIndex}-${rand}`;
}

export interface SocialPublishModalProps {
  open: boolean;
  projectId: string;
  clipIndex: number;
  editRevision?: string | null;
  initialMode?: 'immediate' | 'scheduled';
  initialPlatform?: 'youtube' | 'tiktok';
  initialScheduledAt?: string;
  initialCaption?: string;
  onClose: () => void;
  onDone?: () => Promise<void> | void;
  onOpenSocials?: () => void;
  onNotify?: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

export function SocialPublishModal({
  open,
  projectId,
  clipIndex,
  editRevision = null,
  initialMode = 'immediate',
  initialPlatform,
  initialScheduledAt,
  initialCaption = '',
  onClose,
  onDone,
  onOpenSocials,
  onNotify,
}: SocialPublishModalProps) {
  const [accounts, setAccounts] = useState<SocialAccount[]>([]);
  const [platforms, setPlatforms] = useState<SocialPlatformStatus[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<Record<string, TargetDraft>>({});
  const [mode, setMode] = useState<'immediate' | 'scheduled' | 'draft'>('immediate');
  const [scheduledAt, setScheduledAt] = useState<string>(defaultFutureLocal);
  const [timeZone, setTimeZone] = useState<string>(browserTimeZone);
  const [thumbnailPath, setThumbnailPath] = useState<string | null>(null);
  const [thumbnailName, setThumbnailName] = useState<string>('');
  const [uploadingThumb, setUploadingThumb] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copyLoaded, setCopyLoaded] = useState(false);
  const [youtubePolicyAcknowledged, setYoutubePolicyAcknowledged] = useState(false);
  const submittingRef = useRef(false);
  const attemptRef = useRef<{ fingerprint: string; key: string }>({ fingerprint: '', key: '' });

  const platformMap = useMemo(() => {
    const map: Record<string, SocialPlatformStatus> = {};
    for (const p of platforms) map[p.id] = p;
    return map;
  }, [platforms]);

  const activeAccounts = useMemo(
    () => accounts.filter((a) => a.status !== 'disconnected'),
    [accounts],
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError('');
    setLoading(true);
    setCopyLoaded(false);
    setYoutubePolicyAcknowledged(false);
    setMode(initialMode);
    setScheduledAt(initialScheduledAt || defaultFutureLocal());
    setThumbnailPath(null);
    setThumbnailName('');
    submittingRef.current = false;
    attemptRef.current = { fingerprint: '', key: '' };

    void Promise.all([
      api.listSocialAccounts(),
      api.getSocialPlatforms(),
      projectId ? api.socialCopy(projectId, clipIndex).catch(() => null) : Promise.resolve(null),
    ])
      .then(([accts, meta, copy]) => {
        if (cancelled) return;
        setAccounts(accts);
        setPlatforms(meta.platforms || []);
        const usable = accts.filter((a) => a.status !== 'disconnected');
        const suggestedCap = (initialCaption || copy?.caption || '').trim();
        const suggestedTags = (copy?.hashtags || []).join(' ');
        if (copy?.caption || copy?.hashtags?.length) setCopyLoaded(true);

        const nextDrafts: Record<string, TargetDraft> = {};
        for (const a of usable) {
          const spec = meta.platforms.find((p) => p.id === a.platform);
          const ttPrivs = Array.isArray(a.metadata?.privacy_level_options)
            ? (a.metadata.privacy_level_options as string[])
            : [];
          nextDrafts[a.id] = {
            title: suggestedCap.slice(0, spec?.max_title_length || 90),
            caption: suggestedCap,
            hashtags: suggestedTags,
            privacy: ttPrivs[0] || spec?.default_privacy || 'private',
            tiktokMode: 'inbox_draft',
            facebookFormat: 'reel',
            madeForKids: null,
          };
        }
        setDrafts(nextDrafts);
        const first = initialPlatform ? usable.find((account) => account.platform === initialPlatform) : usable[0];
        setSelectedIds(first ? [first.id] : []);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load connected accounts.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, projectId, clipIndex, initialCaption, initialMode, initialPlatform, initialScheduledAt]);

  const hasYouTubeTargets = selectedIds.some((id) => activeAccounts.some((account) => account.id === id && account.platform === 'youtube'));
  const audienceMissing = selectedIds.some((id) => !hasYouTubeAudience(activeAccounts.find((account) => account.id === id)?.platform || '', drafts[id]?.madeForKids));

  if (!open) return null;

  function toggleAccount(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function patchDraft(id: string, patch: Partial<TargetDraft>) {
    setDrafts((prev) => {
      const cur = prev[id];
      if (!cur) return prev;
      return {
        ...prev,
        [id]: { ...cur, ...patch },
      };
    });
  }

  async function handleThumbnailPick(file: File | null) {
    if (!file) return;
    setUploadingThumb(true);
    setError('');
    try {
      const uploaded = await api.uploadSocialThumbnail(file);
      setThumbnailPath(uploaded.thumbnail_path);
      setThumbnailName(uploaded.filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Thumbnail upload failed');
    } finally {
      setUploadingThumb(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submittingRef.current) return;
    setError('');
    if (!selectedIds.length) {
      setError('Select at least one connected social account.');
      return;
    }
    if (selectedIds.some((id) => !activeAccounts.some((account) => account.id === id))) {
      setError('Your selected accounts have changed. Select YouTube Shorts or TikTok again.');
      return;
    }
    if (audienceMissing) { setError('Choose an audience for every selected YouTube channel.'); return; }
    if (hasYouTubeTargets && !youtubePolicyAcknowledged) { setError('Please acknowledge the YouTube data and upload terms.'); return; }
    let schedIso: string | null = null;
    if (mode === 'scheduled') {
      if (!scheduledAt) {
        setError('Choose a future publish date and time.');
        return;
      }
      schedIso = toUtcIsoInTimeZone(scheduledAt, timeZone);
      if (new Date(schedIso).getTime() <= Date.now()) {
        setError('Scheduled publish time must be in the future.');
        return;
      }
    }

    const targets = selectedIds.map((id) => {
      const acct = activeAccounts.find((a) => a.id === id)!;
      const d = drafts[id];
      const hashtags = (d?.hashtags || '')
        .split(/[\s,]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      const platform_options: Record<string, unknown> = {};
      if (acct.platform === 'youtube') Object.assign(platform_options, youtubeAudienceOptions(d?.madeForKids));
      if (acct.platform === 'tiktok') platform_options.tiktok_mode = d?.tiktokMode || 'inbox_draft';
      if (acct.platform === 'facebook') platform_options.facebook_format = d?.facebookFormat || 'reel';
      return {
        social_account_id: id,
        title: d?.title?.trim() || '',
        caption: d?.caption?.trim() || '',
        hashtags,
        privacy: d?.privacy || undefined,
        thumbnail_path: thumbnailPath,
        thumbnail_source: thumbnailPath ? 'custom_upload' : null,
        platform_options,
      };
    });

    const fingerprint = JSON.stringify({
      projectId,
      clipIndex,
      editRevision,
      mode,
      scheduledAt: mode === 'scheduled' ? scheduledAt : null,
      timeZone,
      targets,
    });
    if (!attemptRef.current.key || attemptRef.current.fingerprint !== fingerprint) {
      attemptRef.current = { fingerprint, key: makeIdempotencyKey(projectId, clipIndex) };
    }
    const idempotencyKey = attemptRef.current.key;

    submittingRef.current = true;
    setBusy(true);
    try {
      const res = await api.createSocialPosts({
        project_id: projectId,
        clip_index: clipIndex,
        edit_revision: editRevision,
        mode,
        scheduled_at: schedIso,
        timezone: timeZone,
        idempotency_key: idempotencyKey,
        targets,
      });
      await onDone?.();
      const failed = res.posts.filter((p) => p.status === 'failed');
      const published = res.posts.filter((p) => p.status === 'published');
      if (mode === 'immediate') {
        const firstFailed = failed[0];
        if (firstFailed && !published.length && res.posts.length === failed.length) {
          setError(firstFailed.last_error || 'Publishing failed.');
          onNotify?.(firstFailed.last_error || 'Publishing failed.', 'error');
          return;
        }
        onNotify?.(
          published.length === res.posts.length
            ? `Published to ${published.length} account${published.length === 1 ? '' : 's'}.`
            : `Queued ${res.posts.length} post${res.posts.length === 1 ? '' : 's'} for publishing — check Calendar for status.`,
          failed.length ? 'info' : 'success',
        );
      } else if (mode === 'scheduled') {
        onNotify?.(`Scheduled ${res.posts.length} post${res.posts.length === 1 ? '' : 's'} (${timeZone}).`, 'success');
      } else {
        onNotify?.(`Saved ${res.posts.length} draft${res.posts.length === 1 ? '' : 's'}.`, 'info');
      }
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Publishing request failed.';
      setError(msg);
      onNotify?.(msg, 'error');
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="studio-overlay fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm" onClick={onClose}>
      <form
        onSubmit={(e) => void submit(e)}
        onClick={(e) => e.stopPropagation()}
        className="studio-dialog flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/12 bg-layer-1 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] px-6 py-4">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-violet-300">
              Direct Publish · Clip #{clipIndex}
            </p>
            <h3 className="mt-1 flex items-center gap-2 text-lg font-semibold text-white">
              <Send className="h-4 w-4 text-orange-300" /> Publish to Social Accounts
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-white/[0.06] hover:text-white"
            aria-label="Close publish dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5 text-xs">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-zinc-400">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading connected accounts…
            </div>
          ) : activeAccounts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 bg-black/30 p-6 text-center space-y-3">
              <AlertCircle className="mx-auto h-6 w-6 text-zinc-400" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-white">No connected social accounts yet</p>
                <p className="text-xs text-zinc-400">
                  Connect YouTube Shorts or TikTok using official OAuth before publishing directly.
                </p>
              </div>
              {onOpenSocials ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSocials();
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-zinc-200"
                >
                  Open Social Accounts
                </button>
              ) : null}
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-zinc-300">Destination accounts</span>
                  {copyLoaded ? (
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] text-violet-300">
                      <Sparkles className="h-3 w-3" /> Transcript copy prefilled
                    </span>
                  ) : null}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {activeAccounts.map((acct) => {
                    const selected = selectedIds.includes(acct.id);
                    const spec = platformMap[acct.platform];
                    return (
                      <button
                        key={acct.id}
                        type="button"
                        onClick={() => toggleAccount(acct.id)}
                        className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition-colors ${
                          selected
                            ? 'border-violet-400/60 bg-violet-500/15 text-white'
                            : 'border-white/[0.08] bg-black/40 text-zinc-300 hover:border-white/20'
                        }`}
                      >
                        {acct.avatar_url ? (
                          <img src={acct.avatar_url} alt="" className="h-8 w-8 rounded-full object-cover border border-white/10" />
                        ) : (
                          <span className="grid h-8 w-8 place-items-center rounded-full bg-white/[0.08] font-mono text-[10px] uppercase">
                            {acct.platform.slice(0, 2)}
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">{acct.display_name || acct.username}</p>
                          <p className="truncate font-mono text-[10px] text-zinc-400">
                            {spec?.label || acct.platform} · {socialStatusLabel(acct)}
                          </p>
                        </div>
                        {selected ? <Check className="h-4 w-4 shrink-0 text-violet-300" /> : null}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Publish Mode & Timezone */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {([
                  ['immediate', 'Publish now', Send],
                  ['scheduled', 'Schedule', CalendarDays],
                  ['draft', 'Save draft', Sparkles],
                ] as const).map(([id, label, Icon]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setMode(id)}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 font-medium transition-colors ${
                      mode === id
                        ? 'border-white bg-white text-black'
                        : 'border-white/10 bg-black/40 text-zinc-300 hover:bg-white/[0.05]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" /> {label}
                  </button>
                ))}
              </div>

              {mode === 'scheduled' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="text-zinc-400">Publish date &amp; time</span>
                    <input
                      type="datetime-local"
                      value={scheduledAt}
                      onChange={(e) => setScheduledAt(e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-white outline-none focus:border-violet-500/60"
                      required
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-zinc-400">Timezone</span>
                    <select
                      value={timeZone}
                      onChange={(e) => setTimeZone(e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-white outline-none focus:border-violet-500/60"
                    >
                      {TIMEZONE_OPTIONS.map((tz) => (
                        <option key={tz} value={tz}>{tz}</option>
                      ))}
                    </select>
                  </label>
                </div>
              ) : null}

              {/* Optional Custom Thumbnail */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-black/35 px-3 py-2.5">
                <div className="flex items-center gap-2 text-zinc-300">
                  <ImagePlus className="h-4 w-4 text-zinc-400" />
                  <span>{thumbnailName ? `Thumbnail: ${thumbnailName}` : 'Optional custom YouTube thumbnail'}</span>
                </div>
                <div className="flex items-center gap-2">
                  {thumbnailPath ? (
                    <button
                      type="button"
                      onClick={() => {
                        setThumbnailPath(null);
                        setThumbnailName('');
                      }}
                      className="text-rose-300 hover:underline"
                    >
                      Remove
                    </button>
                  ) : null}
                  <label className="cursor-pointer rounded-lg border border-white/12 bg-white/[0.06] px-2.5 py-1 text-[11px] text-white hover:bg-white/[0.12]">
                    {uploadingThumb ? 'Uploading…' : 'Upload image'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => void handleThumbnailPick(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>
              </div>

              {/* Per-account Metadata */}
              <div className="space-y-3">
                {selectedIds.map((id) => {
                  const acct = activeAccounts.find((a) => a.id === id);
                  const spec = acct ? platformMap[acct.platform] : undefined;
                  const draft = drafts[id];
                  if (!acct || !draft) return null;
                  const privOptions = acct.platform === 'tiktok' && Array.isArray(acct.metadata?.privacy_level_options)
                    ? (acct.metadata.privacy_level_options as string[])
                    : spec?.privacy_options || ['public'];
                  return (
                    <div key={id} className="rounded-xl border border-white/[0.08] bg-black/40 p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white">
                          {spec?.label || acct.platform} · {acct.display_name || acct.username}
                        </span>
                        <span className="font-mono text-[10px] text-zinc-500">
                          {draft.caption.length}/{spec?.max_caption_length || 2200} chars
                        </span>
                      </div>

                      {spec?.requires_public_media_url && !spec.public_media_ready ? (
                        <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
                          Instagram Reels requires a publicly reachable HTTPS video URL (configure Cloudflare R2 or an HTTPS CLIPPER_PUBLIC_URL).
                        </p>
                      ) : null}

                      {spec?.supports_title ? (
                        <input
                          type="text"
                          value={draft.title}
                          maxLength={spec.max_title_length || 150}
                          onChange={(e) => patchDraft(id, { title: e.target.value })}
                          placeholder={`Title (max ${spec.max_title_length} chars)`}
                          className="w-full rounded-lg border border-white/10 bg-black/60 px-3 py-1.5 text-white placeholder:text-zinc-500 outline-none focus:border-violet-500/60"
                        />
                      ) : null}

                      <textarea
                        rows={3}
                        value={draft.caption}
                        maxLength={spec?.max_caption_length || 2200}
                        onChange={(e) => patchDraft(id, { caption: e.target.value })}
                        placeholder="Caption…"
                        className="w-full rounded-lg border border-white/10 bg-black/60 px-3 py-1.5 text-white placeholder:text-zinc-500 outline-none focus:border-violet-500/60"
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={draft.hashtags}
                          onChange={(e) => patchDraft(id, { hashtags: e.target.value })}
                          placeholder="#shorts #clipex"
                          className="rounded-lg border border-white/10 bg-black/60 px-3 py-1.5 text-white placeholder:text-zinc-500 outline-none focus:border-violet-500/60"
                        />
                        <select
                          value={draft.privacy}
                          onChange={(e) => patchDraft(id, { privacy: e.target.value })}
                          className="rounded-lg border border-white/10 bg-black/60 px-3 py-1.5 text-white outline-none focus:border-violet-500/60"
                        >
                          {privOptions.map((opt) => (
                            <option key={opt} value={opt}>Visibility: {opt}</option>
                          ))}
                        </select>
                      </div>

                      {acct.platform === 'youtube' && (
                        <label className="block space-y-1.5">
                          <span className="font-medium text-zinc-200">Audience for {acct.display_name || acct.username} (required)</span>
                          <select required aria-label={`YouTube audience for ${acct.display_name || acct.username}`}
                            value={draft.madeForKids === null ? '' : draft.madeForKids ? 'yes' : 'no'}
                            onChange={(e) => patchDraft(id, { madeForKids: e.target.value === 'yes' ? true : e.target.value === 'no' ? false : null })}
                            className="block w-full min-w-0 rounded-lg border border-white/10 bg-black/60 px-3 py-2 text-white">
                            <option value="">Choose audience</option>
                            <option value="yes">Yes, made for kids</option>
                            <option value="no">No, not made for kids</option>
                          </select>
                          <span className="block text-[11px] text-zinc-400">Choose based on your video's intended audience. <a href="https://support.google.com/youtube/answer/9528076" target="_blank" rel="noopener noreferrer" className="underline text-sky-300">Audience guidance</a>.</span>
                        </label>
                      )}
                      {acct.platform === 'tiktok' ? (
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                          <span>TikTok mode:</span>
                          <button
                            type="button"
                            onClick={() => patchDraft(id, { tiktokMode: 'inbox_draft' })}
                            className={`rounded-md border px-2 py-0.5 ${draft.tiktokMode === 'inbox_draft' ? 'border-cyan-400/50 bg-cyan-400/15 text-cyan-200' : 'border-white/10'}`}
                          >
                            Inbox draft
                          </button>
                          {acct.scopes.includes('video.publish') ? <button
                            type="button"
                            onClick={() => patchDraft(id, { tiktokMode: 'direct_post' })}
                            className={`rounded-md border px-2 py-0.5 ${draft.tiktokMode === 'direct_post' ? 'border-cyan-400/50 bg-cyan-400/15 text-cyan-200' : 'border-white/10'}`}
                          >
                            Direct post
                          </button> : <span>Finish and post it in the TikTok app.</span>}
                        </div>
                      ) : null}

                      {acct.platform === 'facebook' ? (
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                          <span>Format:</span>
                          <button
                            type="button"
                            onClick={() => patchDraft(id, { facebookFormat: 'reel' })}
                            className={`rounded-md border px-2 py-0.5 ${draft.facebookFormat === 'reel' ? 'border-blue-400/50 bg-blue-400/15 text-blue-200' : 'border-white/10'}`}
                          >
                            Reel
                          </button>
                          <button
                            type="button"
                            onClick={() => patchDraft(id, { facebookFormat: 'video' })}
                            className={`rounded-md border px-2 py-0.5 ${draft.facebookFormat === 'video' ? 'border-blue-400/50 bg-blue-400/15 text-blue-200' : 'border-white/10'}`}
                          >
                            Feed video (supports thumbnail)
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {hasYouTubeTargets && <>
            <YouTubePublishNotice />
            <label className="flex items-start gap-2 text-xs leading-relaxed text-zinc-200">
              <input type="checkbox" checked={youtubePolicyAcknowledged} onChange={(event) => setYoutubePolicyAcknowledged(event.target.checked)} className="mt-0.5 shrink-0" />
              I have reviewed and agree to the linked YouTube data policy and upload terms.
            </label>
          </>}
          {audienceMissing && <p role="status" className="text-xs text-amber-200">Select an audience for every YouTube channel before continuing.</p>}
          {error ? (
            <p className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </p>
          ) : null}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-white/[0.08] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/12 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-white/[0.06]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || loading || activeAccounts.length === 0 || selectedIds.length === 0 || audienceMissing || (hasYouTubeTargets && !youtubePolicyAcknowledged)}
            className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-zinc-200 disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            {busy
              ? 'Submitting…'
              : mode === 'immediate'
                ? 'Publish now'
                : mode === 'scheduled'
                  ? 'Schedule post'
                  : 'Save draft'}
          </button>
        </div>
      </form>
    </div>
  );
}
