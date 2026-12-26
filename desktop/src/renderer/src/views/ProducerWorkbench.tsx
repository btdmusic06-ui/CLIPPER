import { isFreeMode } from '../lib/freeMode';
import { useEffect, useState } from 'react';
import {
  AudioLines,
  Captions,
  ChevronDown,
  ChevronUp,
  Download,
  ImageIcon,
  Languages,
  MessageSquare,
  Search,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { UpgradeResolutionModal } from '../components/UpgradeResolutionModal';
import * as api from '../lib/api';
import { pickLocalFile } from '../lib/files';
import { isResolutionLocked, shortId } from '../lib/format';
import type {
  Account,
  BrollSuggestion,
  CaptionSegmentItem,
  CatalogHit,
  ClipComment,
  DubItem,
  EnhanceSpeechResult,
  ExportResolution,
  ProjectSummary,
  ThumbnailItem,
} from '../lib/types';

type Tab = 'produce' | 'comments' | 'thumbnails' | 'captions' | 'dubbing' | 'search';

const CAPTION_PRESETS = [
  'karaoke', 'clean', 'bold', 'pop', 'bounce', 'box-highlight',
  'neon-glow', 'cinema', 'viral-punch', 'glass-pill',
  'editorial-serif', 'retro-vhs', 'brutalist', 'underline-accent',
] as const;

function parseVttTime(raw: string): number {
  const parts = raw.trim().split(':');
  if (parts.length === 3) {
    return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
  }
  if (parts.length === 2) {
    return Number(parts[0]) * 60 + Number(parts[1]);
  }
  return 0;
}

function parseVttSegments(vtt: string): CaptionSegmentItem[] {
  const blocks = vtt.replace(/\r\n/g, '\n').split(/\n{2,}/);
  const out: CaptionSegmentItem[] = [];
  const timeRe = /^((?:\d{2}:)?\d{2}:\d{2}\.\d{3})\s*-->\s*((?:\d{2}:)?\d{2}:\d{2}\.\d{3})/;
  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const tIdx = lines.findIndex((l) => timeRe.test(l));
    if (tIdx < 0) continue;
    const match = lines[tIdx]?.match(timeRe);
    if (!match?.[1] || !match[2]) continue;
    const start = Number(parseVttTime(match[1]).toFixed(2));
    const end = Number(parseVttTime(match[2]).toFixed(2));
    const text = lines.slice(tIdx + 1).join(' ').trim();
    if (text && end > start) {
      out.push({ start, end, text });
    }
  }
  return out;
}

function RawJsonDisclosure({ label = 'View raw JSON', data }: { label?: string; data: string }) {
  const [open, setOpen] = useState(false);
  if (!data) return null;
  return (
    <div className="rounded-xl border border-white/[0.08] bg-black/50">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-3 py-2 font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-400 hover:text-zinc-200"
      >
        <span>{label}</span>
        {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
      </button>
      {open ? (
        <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-all border-t border-white/[0.06] p-3 font-mono text-[11px] text-orange-300">
          {data}
        </pre>
      ) : null}
    </div>
  );
}

export function ProducerWorkbench({
  projects,
  account = null,
  offline,
  initialTab = 'produce',
  initialProjectId = '',
  onOpenProject,
  handoff = null,
}: {
  projects: ProjectSummary[];
  account?: Account | null;
  offline: boolean;
  initialTab?: Tab;
  initialProjectId?: string;
  onOpenProject: (id: string) => void;
  handoff?: Record<string, unknown> | null;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [projectId, setProjectId] = useState(
    initialProjectId || projects.find((p) => p.status === 'complete')?.id || projects[0]?.id || '',
  );
  const [clipIndex, setClipIndex] = useState(1);
  const [status, setStatus] = useState('');

  // Produce + Reference Style
  const [maxClips, setMaxClips] = useState(3);
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '16:9' | '1:1' | '4:5'>('9:16');
  const [resolution, setResolution] = useState<ExportResolution>(
    account?.entitlements?.max_resolution === '720p' ? '720p' : '1080p',
  );
  const [upgradePrompt, setUpgradePrompt] = useState<{
    resolution: ExportResolution;
    requiredPlan: 'starter' | 'pro';
    upgradeUrl?: string;
  } | null>(null);
  const [captionStyle, setCaptionStyle] = useState<string>('pop');
  const [renderNow, setRenderNow] = useState(false);
  const [produceData, setProduceData] = useState<Record<string, unknown> | null>(null);
  const [refStyleData, setRefStyleData] = useState<Record<string, unknown> | null>(null);

  // Comments
  const [comments, setComments] = useState<ClipComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [commentSec, setCommentSec] = useState(5);

  // Thumbnails
  const [thumbs, setThumbs] = useState<ThumbnailItem[]>([]);
  const [thumbHeadline, setThumbHeadline] = useState('');
  const [thumbRatio, setThumbRatio] = useState<'16:9' | '9:16' | '1:1'>('16:9');

  // Captions + Enhance Speech + B-Roll suggestions
  const [capSegments, setCapSegments] = useState<CaptionSegmentItem[]>([{ start: 0, end: 3.5, text: 'Edit caption line here' }]);
  const [speechRes, setSpeechRes] = useState<EnhanceSpeechResult | null>(null);
  const [brollSugs, setBrollSugs] = useState<BrollSuggestion[]>([]);

  // Dubbing
  const [dubLang, setDubLang] = useState('es');
  const [dubText, setDubText] = useState('');
  const [dubBurn, setDubBurn] = useState(true);
  const [dubs, setDubs] = useState<DubItem[]>([]);

  // Search
  const [projQuery, setProjQuery] = useState('');
  const [projSearchData, setProjSearchData] = useState<Record<string, unknown> | null>(null);
  const [catQuery, setCatQuery] = useState('');
  const [catHasFace, setCatHasFace] = useState(false);
  const [catHits, setCatHits] = useState<CatalogHit[]>([]);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (initialProjectId) setProjectId(initialProjectId);
  }, [initialProjectId]);

  useEffect(() => {
    if (!handoff) return;
    const r = handoff.ratio;
    if (r === '9:16' || r === '16:9' || r === '1:1' || r === '4:5') setAspectRatio(r);
    const cs = handoff.caption_style;
    if (typeof cs === 'string' && (CAPTION_PRESETS as readonly string[]).includes(cs)) setCaptionStyle(cs);
    setTab('produce');
  }, [handoff]);

  useEffect(() => {
    if (!projectId && projects.length) {
      const fallback = projects.find((p) => p.status === 'complete')?.id || projects[0]?.id || '';
      if (fallback) setProjectId(fallback);
    }
  }, [projects, projectId]);

  useEffect(() => {
    setStatus('');
  }, [tab]);

  useEffect(() => {
    if (offline || !projectId) return;
    if (tab === 'comments') void api.listClipComments(projectId, clipIndex).then(setComments).catch(() => undefined);
    if (tab === 'thumbnails') void api.listThumbnails(projectId, clipIndex).then(setThumbs).catch(() => undefined);
    if (tab === 'dubbing') void api.listClipDubs(projectId, clipIndex).then(setDubs).catch(() => undefined);
    if (tab === 'captions') {
      let cancelled = false;
      fetch(api.captionsVttUrl(projectId, clipIndex), { credentials: 'include' })
        .then((res) => (res.ok ? res.text() : ''))
        .then((text) => {
          if (cancelled || !text) return;
          const parsed = parseVttSegments(text);
          if (parsed.length) setCapSegments(parsed);
        })
        .catch(() => undefined);
      return () => {
        cancelled = true;
      };
    }
  }, [tab, projectId, clipIndex, offline]);

  const handoffCard = handoff ? (
    <div className="rounded-2xl border border-orange-400/30 bg-orange-400/[0.06] p-4 text-xs space-y-1">
      <p className="font-semibold text-orange-200">AI Producer preset handoff loaded</p>
      <p className="text-zinc-300 break-words">
        {typeof handoff.url === 'string' && handoff.url ? `URL: ${handoff.url} · ` : ''}
        {typeof handoff.query === 'string' && handoff.query ? `Query: ${handoff.query} · ` : ''}
        {typeof handoff.preset === 'string' ? `Preset: ${handoff.preset} · ` : ''}
        {typeof handoff.ratio === 'string' ? `Ratio: ${handoff.ratio} · ` : ''}
        {typeof handoff.target_length === 'number' ? `Target: ${handoff.target_length}s` : ''}
      </p>
      <p className="text-zinc-500">URL and focus topic are also prefilled on Home.</p>
    </div>
  ) : null;

  if (offline) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        {handoffCard}
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 text-sm text-amber-200 space-y-2">
          <p className="font-semibold">Local CLIPEX engine unavailable</p>
          <p className="text-xs text-amber-200/80">
            Restart the local engine from the sidebar to run AI Producer, Thumbnails, Captions, Enhance Speech, Dubbing, and Catalog Search.
          </p>
        </div>
      </div>
    );
  }

  const TABS: Array<{ id: Tab; label: string; icon: typeof Wand2 }> = [
    { id: 'produce', label: 'Produce & Style', icon: Wand2 },
    { id: 'comments', label: 'Pinned Notes', icon: MessageSquare },
    { id: 'thumbnails', label: 'Thumbnails', icon: ImageIcon },
    { id: 'captions', label: 'Captions & Speech', icon: Captions },
    { id: 'dubbing', label: 'AI Dubbing', icon: Languages },
    { id: 'search', label: 'ClipAnything', icon: Search },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10 min-w-0">
      {handoffCard}

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white">AI Producer Workbench</h2>
          <p className="mt-1 text-sm text-zinc-400">
            Automate multi-clip batches, reference style matching, pinned revisions, covers, dubs, and visual search.
          </p>
          {status ? <p className="mt-1.5 font-mono text-[11px] text-orange-300">{status}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="rounded-xl border border-white/10 bg-layer-1 px-3 py-2 text-white"
          >
            <option value="">Select project…</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title || shortId(p.id)} · {p.status}
              </option>
            ))}
          </select>
          <label className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-layer-1 px-3 py-1.5 text-zinc-300">
            Clip #
            <input
              type="number"
              min={1}
              max={50}
              value={clipIndex}
              onChange={(e) => setClipIndex(Number(e.target.value) || 1)}
              className="w-12 rounded bg-black px-1.5 py-0.5 text-white"
            />
          </label>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium transition-colors ${
                active
                  ? 'border-violet-400/60 bg-violet-500/20 text-white'
                  : 'border-white/[0.08] bg-layer-1 text-zinc-400 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {/* PRODUCE & REFERENCE STYLE */}
      {tab === 'produce' ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-white/[0.08] bg-layer-1 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Multi-Clip Producer</h3>
              <span className="rounded-full bg-violet-500/15 px-2.5 py-0.5 font-mono text-[10px] text-violet-200">
                Batch
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <label className="space-y-1">
                <span className="text-zinc-400">Max clips</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={maxClips}
                  onChange={(e) => setMaxClips(Number(e.target.value) || 3)}
                  className="w-full rounded-xl border border-white/10 bg-black/60 px-2.5 py-2 text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">Aspect</span>
                <select
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value as '9:16' | '16:9' | '1:1' | '4:5')}
                  className="w-full rounded-xl border border-white/10 bg-black/60 px-2.5 py-2 text-white"
                >
                  <option value="9:16">9:16</option>
                  <option value="16:9">16:9</option>
                  <option value="1:1">1:1</option>
                  <option value="4:5">4:5</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">Resolution</span>
                <select
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value as ExportResolution)}
                  className="w-full rounded-xl border border-white/10 bg-black/60 px-2.5 py-2 text-white"
                >
                  <option value="720p">720p</option>
                  <option value="1080p">{isResolutionLocked('1080p', account).locked ? (isFreeMode(account) ? '1080p · unavailable' : '1080p · Starter') : '1080p'}</option>
                  <option value="1440p">{isResolutionLocked('1440p', account).locked ? (isFreeMode(account) ? '1440p · unavailable' : '1440p · Pro') : '1440p (2K)'}</option>
                  <option value="4k">{isResolutionLocked('4k', account).locked ? (isFreeMode(account) ? '4K · unavailable' : '4K · Pro') : '4K UHD'}</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">Captions</span>
                <select
                  value={captionStyle}
                  onChange={(e) => setCaptionStyle(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/60 px-2.5 py-2 text-white"
                >
                  {CAPTION_PRESETS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-zinc-300">
              <input type="checkbox" checked={renderNow} onChange={(e) => setRenderNow(e.target.checked)} />
              Render clips immediately
            </label>
            <button
              type="button"
              onClick={async () => {
                if (!projectId) return;
                const gate = isResolutionLocked(resolution, account);
                if (renderNow && gate.locked && gate.requiredPlan) {
                  if (isFreeMode(account)) { setStatus('This export resolution is unavailable on the current engine.'); return; }
                  setUpgradePrompt({ resolution, requiredPlan: gate.requiredPlan });
                  return;
                }
                setStatus('Running producer plan…');
                try {
                  const res = await api.produceProjectClips(projectId, {
                    max_clips: maxClips,
                    aspect_ratio: aspectRatio,
                    resolution,
                    caption_style: captionStyle,
                    render: renderNow,
                  });
                  setProduceData(res);
                  setStatus('Producer plan complete');
                } catch (e) {
                  if (e instanceof api.ApiError && e.code === 'upgrade_required' && !isFreeMode(account)) {
                    setUpgradePrompt({
                      resolution,
                      requiredPlan: e.requiredPlan === 'starter' ? 'starter' : 'pro',
                      upgradeUrl: e.upgradeUrl,
                    });
                    setStatus(`Upgrade required for ${resolution}`);
                  } else {
                    setStatus(e instanceof Error ? e.message : 'Produce failed');
                  }
                }
              }}
              className="studio-cta w-full rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 py-2.5 text-xs font-semibold text-white hover:opacity-95"
            >
              Run Multi-Clip Produce
            </button>
            {produceData ? (
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-xl border border-white/[0.06] bg-black/45 p-3">
                    <p className="text-[10px] text-zinc-500">Aspect</p>
                    <p className="font-mono text-white">{String(produceData.aspect_ratio ?? aspectRatio)}</p>
                  </div>
                  <div className="rounded-xl border border-white/[0.06] bg-black/45 p-3">
                    <p className="text-[10px] text-zinc-500">Style</p>
                    <p className="font-mono text-orange-300">{String(produceData.caption_style ?? captionStyle)}</p>
                  </div>
                  <div className="rounded-xl border border-white/[0.06] bg-black/45 p-3">
                    <p className="text-[10px] text-zinc-500">Planned</p>
                    <p className="font-mono text-white">
                      {Array.isArray(produceData.items)
                        ? produceData.items.length
                        : Array.isArray(produceData.clips)
                          ? produceData.clips.length
                          : maxClips}
                    </p>
                  </div>
                </div>
                {Array.isArray(produceData.rendered_revisions) && produceData.rendered_revisions.length > 0 ? (
                  <div className="space-y-1.5 rounded-xl border border-orange-400/25 bg-orange-400/[0.06] p-3 text-xs">
                    <p className="font-mono text-[10px] uppercase text-orange-200">
                      Rendered MP4s ({produceData.rendered_revisions.length})
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {(produceData.rendered_revisions as Array<{ clip_index?: number; download?: string; revision?: string; resolution?: string }>).map((rev, i) => (
                        rev.download ? (
                          <a
                            key={rev.revision || String(i)}
                            href={rev.download}
                            download
                            className="inline-flex items-center gap-1 rounded-lg border border-orange-400/35 bg-black/60 px-2.5 py-1 font-mono text-[11px] text-orange-200 hover:bg-black"
                          >
                            <Download className="h-3 w-3" /> Clip #{rev.clip_index ?? i + 1} MP4{rev.resolution ? ` · ${rev.resolution === '4k' ? '4K' : rev.resolution}` : ''}
                          </a>
                        ) : null
                      ))}
                    </div>
                  </div>
                ) : null}
                <RawJsonDisclosure data={JSON.stringify(produceData, null, 2)} />
              </div>
            ) : null}
          </section>

          <section className="rounded-2xl border border-white/[0.08] bg-layer-1 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Reference Style Matcher</h3>
              <span className="rounded-full bg-orange-400/15 px-2.5 py-0.5 font-mono text-[10px] text-orange-200">
                Cadence
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              Analyze cut rhythm, framing aspect ratio, and target loudness from any clip or uploaded reference MP4.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  if (!projectId) return;
                  try {
                    const res = await api.extractReferenceStyle(projectId, { clip_index: clipIndex });
                    setRefStyleData(res);
                    setStatus(`Extracted style from clip #${clipIndex}`);
                  } catch (e) {
                    setStatus(e instanceof Error ? e.message : 'Extract failed');
                  }
                }}
                className="rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-zinc-200"
              >
                Extract from Clip #{clipIndex}
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!projectId) return;
                  const f = await pickLocalFile('video');
                  if (!f) return;
                  try {
                    const res = await api.extractReferenceStyle(projectId, { file: f });
                    setRefStyleData(res);
                    setStatus(`Extracted style from ${f.name}`);
                  } catch (e) {
                    setStatus(e instanceof Error ? e.message : 'Extract failed');
                  }
                }}
                className="rounded-xl border border-white/15 px-4 py-2 text-xs text-white hover:bg-white/[0.08]"
              >
                Upload Reference MP4…
              </button>
            </div>
            {refStyleData ? <RawJsonDisclosure data={JSON.stringify(refStyleData, null, 2)} /> : null}
          </section>
        </div>
      ) : null}

      {/* PINNED COMMENTS */}
      {tab === 'comments' ? (
        <section className="rounded-2xl border border-white/[0.08] bg-layer-1 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white">Pinned Frame &amp; Timeline Notes</h3>
              <p className="text-xs text-zinc-400">Pin edit instructions to exact timestamps and apply them as a revision.</p>
            </div>
            <button
              type="button"
              onClick={async () => {
                if (!projectId) return;
                try {
                  await api.applyClipComments(
                    projectId,
                    clipIndex,
                    comments.filter((c) => c.status === 'open').map((c) => c.id),
                  );
                  setStatus('Applied open notes into a new revision');
                  setComments(await api.listClipComments(projectId, clipIndex));
                } catch (e) {
                  setStatus(e instanceof Error ? e.message : 'Apply notes failed');
                }
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-orange-400 px-4 py-2 text-xs font-semibold text-black hover:bg-orange-300"
            >
              <Sparkles className="h-3.5 w-3.5" /> Apply Open Notes → Revision
            </button>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <input
              type="number"
              min={0}
              step={0.5}
              value={commentSec}
              onChange={(e) => setCommentSec(Number(e.target.value) || 0)}
              className="w-24 rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-white"
              placeholder="Sec"
            />
            <input
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Instruction (e.g. switch captions to bold, trim 2s)"
              className="min-w-[220px] flex-1 rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-white"
            />
            <button
              type="button"
              onClick={async () => {
                if (!projectId || !commentText.trim()) return;
                try {
                  await api.createClipComment(projectId, clipIndex, {
                    timestamp_sec: commentSec,
                    x: 0.5,
                    y: 0.5,
                    instruction: commentText.trim(),
                  });
                  setCommentText('');
                  setComments(await api.listClipComments(projectId, clipIndex));
                  setStatus('Note pinned');
                } catch (e) {
                  setStatus(e instanceof Error ? e.message : 'Pin failed');
                }
              }}
              className="rounded-xl bg-violet-500 px-4 py-2 font-semibold text-white"
            >
              Pin Note
            </button>
          </div>
          <div className="divide-y divide-white/[0.06] text-xs">
            {comments.length === 0 ? (
              <p className="py-6 text-center text-zinc-500">No pinned notes on this clip yet.</p>
            ) : (
              comments.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-2 py-2.5">
                  <div>
                    <span className="font-mono text-orange-300">@{c.timestamp_sec}s</span> ·{' '}
                    <span className="text-white">{c.instruction}</span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.patchClipComment(projectId, clipIndex, c.id, {
                        status: c.status === 'open' ? 'resolved' : 'open',
                      });
                      setComments(await api.listClipComments(projectId, clipIndex));
                    }}
                    className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] ${
                      c.status === 'open'
                        ? 'border-violet-400/40 bg-violet-500/15 text-violet-200'
                        : 'border-white/15 text-zinc-400'
                    }`}
                  >
                    {c.status}
                  </button>
                </div>
              ))
            )}
          </div>
        </section>
      ) : null}

      {/* THUMBNAILS */}
      {tab === 'thumbnails' ? (
        <section className="rounded-2xl border border-white/[0.08] bg-layer-1 p-6 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-white">AI Thumbnail Maker</h3>
            <p className="text-xs text-zinc-400">Generate branded PNG covers in 16:9, 9:16, or 1:1.</p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <input
              value={thumbHeadline}
              onChange={(e) => setThumbHeadline(e.target.value)}
              placeholder="Optional headline overlay"
              className="min-w-[200px] flex-1 rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-white"
            />
            <select
              value={thumbRatio}
              onChange={(e) => setThumbRatio(e.target.value as '16:9' | '9:16' | '1:1')}
              className="rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-white"
            >
              <option value="16:9">16:9</option>
              <option value="9:16">9:16</option>
              <option value="1:1">1:1</option>
            </select>
            <button
              type="button"
              onClick={async () => {
                if (!projectId) return;
                setStatus('Generating thumbnails…');
                try {
                  const created = await api.generateThumbnails(projectId, clipIndex, {
                    headline: thumbHeadline,
                    aspect_ratio: thumbRatio,
                    count: 3,
                    use_brand_kit: true,
                  });
                  setThumbs(created);
                  setStatus(`Generated ${created.length} thumbnails`);
                } catch (e) {
                  setStatus(e instanceof Error ? e.message : 'Thumbnail generation failed');
                }
              }}
              className="rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 px-4 py-2 font-semibold text-white"
            >
              Generate PNGs
            </button>
          </div>
          <div className="grid sm:grid-cols-3 gap-4">
            {thumbs.map((th) => {
              const url = api.thumbnailUrl(projectId, th.id);
              return (
                <div key={th.id} className="overflow-hidden rounded-2xl border border-white/10 bg-black">
                  <img src={url} alt={th.headline || 'Thumbnail'} className="aspect-video w-full object-cover" />
                  <div className="flex items-center justify-between p-3 text-[11px]">
                    <span className="font-mono text-zinc-400">{th.aspect_ratio || thumbRatio}</span>
                    <a
                      href={url}
                      download={`thumb-${th.id}.png`}
                      className="inline-flex items-center gap-1 text-orange-300 hover:underline"
                    >
                      <Download className="h-3 w-3" /> PNG
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* CAPTIONS & ENHANCE SPEECH */}
      {tab === 'captions' ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-white/[0.08] bg-layer-1 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Captions Editor &amp; Exports</h3>
              {projectId ? (
                <div className="flex gap-2 text-xs">
                  <a
                    href={api.captionsSrtUrl(projectId, clipIndex)}
                    download
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 text-zinc-200 hover:bg-white/10"
                  >
                    <Download className="h-3 w-3" /> SRT
                  </a>
                  <a
                    href={api.captionsVttUrl(projectId, clipIndex)}
                    download
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 text-zinc-200 hover:bg-white/10"
                  >
                    <Download className="h-3 w-3" /> VTT
                  </a>
                </div>
              ) : null}
            </div>
            <div className="space-y-2 text-xs">
              {capSegments.map((seg, i) => (
                <div key={i} className="grid grid-cols-12 gap-2">
                  <input
                    type="number"
                    step={0.1}
                    value={seg.start}
                    onChange={(e) =>
                      setCapSegments(capSegments.map((s, j) => (j === i ? { ...s, start: Number(e.target.value) } : s)))
                    }
                    className="col-span-2 rounded-lg border border-white/10 bg-black/60 px-2 py-1.5 text-white"
                  />
                  <input
                    type="number"
                    step={0.1}
                    value={seg.end}
                    onChange={(e) =>
                      setCapSegments(capSegments.map((s, j) => (j === i ? { ...s, end: Number(e.target.value) } : s)))
                    }
                    className="col-span-2 rounded-lg border border-white/10 bg-black/60 px-2 py-1.5 text-white"
                  />
                  <input
                    value={seg.text}
                    onChange={(e) =>
                      setCapSegments(capSegments.map((s, j) => (j === i ? { ...s, text: e.target.value } : s)))
                    }
                    className="col-span-8 rounded-lg border border-white/10 bg-black/60 px-2.5 py-1.5 text-white"
                  />
                </div>
              ))}
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    setCapSegments([...capSegments, { start: capSegments.length * 3, end: capSegments.length * 3 + 3, text: '' }])
                  }
                  className="rounded-xl border border-white/15 px-3 py-1.5 text-zinc-300 hover:bg-white/[0.06]"
                >
                  + Add line
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!projectId) return;
                    try {
                      await api.updateClipCaptions(projectId, clipIndex, capSegments.filter((s) => s.text.trim()));
                      setStatus('Captions saved');
                    } catch (e) {
                      setStatus(e instanceof Error ? e.message : 'Save captions failed');
                    }
                  }}
                  className="rounded-xl bg-violet-500 px-4 py-1.5 font-semibold text-white"
                >
                  Save Captions
                </button>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-white/[0.08] bg-layer-1 p-6 space-y-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <AudioLines className="h-4 w-4 text-orange-400" /> Enhance Speech &amp; B-Roll Cues
            </h3>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  if (!projectId) return;
                  setStatus('Enhancing speech…');
                  try {
                    setSpeechRes(await api.enhanceClipSpeech(projectId, clipIndex));
                    setStatus('Enhance speech complete');
                  } catch (e) {
                    setStatus(e instanceof Error ? e.message : 'Enhance speech failed');
                  }
                }}
                className="rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-zinc-200"
              >
                Run Enhance Speech
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!projectId) return;
                  try {
                    setBrollSugs(await api.getBrollSuggestions(projectId, clipIndex));
                    setStatus('Loaded B-Roll suggestions');
                  } catch (e) {
                    setStatus(e instanceof Error ? e.message : 'B-roll suggestions failed');
                  }
                }}
                className="rounded-xl border border-white/15 px-4 py-2 text-xs text-white hover:bg-white/[0.06]"
              >
                Suggest B-Roll Cues
              </button>
            </div>
            {speechRes ? (
              <div className="rounded-xl border border-orange-400/25 bg-orange-400/[0.06] p-3 text-xs space-y-2">
                <div className="flex justify-between font-mono">
                  <span className="text-zinc-300">Before: {speechRes.before?.integrated_lufs ?? speechRes.before?.lufs ?? '—'} LUFS</span>
                  <span className="text-orange-300">After: {speechRes.after?.integrated_lufs ?? speechRes.after?.lufs ?? '—'} LUFS</span>
                </div>
                <a
                  href={api.enhancedSpeechDownloadUrl(projectId, clipIndex)}
                  download
                  className="inline-flex items-center gap-1 text-orange-300 hover:underline"
                >
                  <Download className="h-3.5 w-3.5" /> Download enhanced output
                </a>
                <RawJsonDisclosure data={JSON.stringify(speechRes, null, 2)} />
              </div>
            ) : null}
            {brollSugs.length > 0 ? (
              <div className="space-y-1.5 text-xs">
                <p className="font-mono text-[10px] uppercase text-zinc-500">Suggested cutaways</p>
                {brollSugs.map((s, idx) => (
                  <div key={idx} className="rounded-xl border border-white/[0.07] bg-black/45 p-3 font-mono text-[11px] text-zinc-200">
                    <span className="text-orange-300">
                      {s.start}s–{s.end}s
                    </span>
                    {s.reason ? ` · ${s.reason}` : ''}
                  </div>
                ))}
              </div>
            ) : null}
          </section>
        </div>
      ) : null}

      {/* AI DUBBING */}
      {tab === 'dubbing' ? (
        <section className="rounded-2xl border border-white/[0.08] bg-layer-1 p-6 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-white">Offline AI Video Dubbing</h3>
            <p className="text-xs text-zinc-400">Synthesize localized voice tracks locally with espeak-ng and duck original audio.</p>
          </div>
          <div className="grid gap-2 sm:grid-cols-3 text-xs">
            <select
              value={dubLang}
              onChange={(e) => setDubLang(e.target.value)}
              className="rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-white"
            >
              <option value="es">Spanish (es)</option>
              <option value="fr">French (fr)</option>
              <option value="de">German (de)</option>
              <option value="pt">Portuguese (pt)</option>
              <option value="it">Italian (it)</option>
            </select>
            <input
              value={dubText}
              onChange={(e) => setDubText(e.target.value)}
              placeholder="Optional custom translated script"
              className="rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-white sm:col-span-2"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs text-zinc-300">
              <input type="checkbox" checked={dubBurn} onChange={(e) => setDubBurn(e.target.checked)} />
              Burn translated captions
            </label>
            <button
              type="button"
              onClick={async () => {
                if (!projectId) return;
                setStatus('Generating offline dub…');
                try {
                  await api.dubClip(projectId, clipIndex, {
                    target_language: dubLang,
                    translated_text: dubText.trim() || null,
                    burn_captions: dubBurn,
                  });
                  setDubs(await api.listClipDubs(projectId, clipIndex));
                  setStatus('Dubbing complete');
                } catch (e) {
                  setStatus(e instanceof Error ? e.message : 'Dubbing failed');
                }
              }}
              className="studio-cta rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 px-6 py-2 text-xs font-semibold text-white"
            >
              Generate Dub MP4
            </button>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            {dubs.map((d) => {
              const dl = api.dubDownloadUrl(projectId, d.id);
              return (
                <div key={d.id} className="space-y-2 rounded-xl border border-white/10 bg-black p-3 text-xs">
                  <div className="flex items-center justify-between font-mono">
                    <span className="uppercase text-orange-300">{d.target_language}</span>
                    <a href={dl} download className="inline-flex items-center gap-1 text-white hover:underline">
                      <Download className="h-3 w-3" /> MP4
                    </a>
                  </div>
                  <video src={dl} controls playsInline className="max-h-48 w-full rounded-lg" />
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* CLIPANYTHING SEARCH */}
      {tab === 'search' ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-white/[0.08] bg-layer-1 p-6 space-y-3">
            <h3 className="text-sm font-semibold text-white">In-Project Visual Re-Search</h3>
            <p className="text-xs text-zinc-400">Query spoken lines or visual scenes.</p>
            <div className="flex gap-2 text-xs">
              <input
                value={projQuery}
                onChange={(e) => setProjQuery(e.target.value)}
                placeholder="Query transcript or scene…"
                className="flex-1 rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-white"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!projectId) return;
                  try {
                    const res = await api.searchProjectClips(projectId, { query: projQuery });
                    setProjSearchData(res);
                    setStatus('Re-searched project');
                  } catch (e) {
                    setStatus(e instanceof Error ? e.message : 'Search failed');
                  }
                }}
                className="rounded-xl bg-violet-500 px-4 py-2 font-semibold text-white"
              >
                Search
              </button>
            </div>
            {projSearchData ? <RawJsonDisclosure label="View search results JSON" data={JSON.stringify(projSearchData, null, 2)} /> : null}
          </section>

          <section className="rounded-2xl border border-white/[0.08] bg-layer-1 p-6 space-y-3">
            <h3 className="text-sm font-semibold text-white">Cross-Project Catalog Search</h3>
            <p className="text-xs text-zinc-400">Instant FTS5 search across every indexed project on this PC.</p>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input
                value={catQuery}
                onChange={(e) => setCatQuery(e.target.value)}
                placeholder="Search across all projects…"
                className="flex-1 rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-white"
              />
              <label className="inline-flex items-center gap-1 text-zinc-300">
                <input type="checkbox" checked={catHasFace} onChange={(e) => setCatHasFace(e.target.checked)} /> Face
              </label>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await api.searchCatalog({
                      q: catQuery,
                      has_face: catHasFace ? true : undefined,
                      limit: 25,
                    });
                    setCatHits(res.results || []);
                    setStatus(`Found ${res.count ?? 0} catalog hits`);
                  } catch (e) {
                    setStatus(e instanceof Error ? e.message : 'Catalog search failed');
                  }
                }}
                className="rounded-xl bg-white px-4 py-2 font-semibold text-black hover:bg-zinc-200"
              >
                Search All
              </button>
            </div>
            <div className="max-h-60 divide-y divide-white/[0.06] overflow-y-auto text-xs">
              {catHits.length === 0 ? (
                <p className="py-5 text-center text-zinc-500">Enter a query to search your local clip archive.</p>
              ) : (
                catHits.map((h, i) => (
                  <button
                    key={`${h.project_id}-${h.clip_index}-${i}`}
                    type="button"
                    onClick={() => onOpenProject(h.project_id)}
                    className="w-full rounded px-2 py-2 text-left hover:bg-white/[0.04]"
                  >
                    <p className="font-mono text-orange-300">
                      {shortId(h.project_id)}{h.clip_index ? ` · Clip #${h.clip_index}` : ''}
                    </p>
                    <p className="line-clamp-2 text-zinc-300">{h.text}</p>
                  </button>
                ))
              )}
            </div>
          </section>
        </div>
      ) : null}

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
