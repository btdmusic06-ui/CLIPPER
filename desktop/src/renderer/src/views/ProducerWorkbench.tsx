import { useEffect, useState } from 'react';
import {
  AudioLines,
  Captions,
  Download,
  ImageIcon,
  Languages,
  MessageSquare,
  Search,
  Sparkles,
  Wand2,
} from 'lucide-react';
import * as api from '../lib/api';
import { pickLocalFile } from '../lib/files';
import { shortId } from '../lib/format';
import type {
  BrollSuggestion,
  CaptionSegmentItem,
  CatalogHit,
  ClipComment,
  DubItem,
  EnhanceSpeechResult,
  ProjectSummary,
  ThumbnailItem,
} from '../lib/types';

type Tab = 'produce' | 'comments' | 'thumbnails' | 'captions' | 'dubbing' | 'search';

const CAPTION_PRESETS = ['karaoke', 'clean', 'bold', 'pop', 'bounce', 'box-highlight'] as const;

export function ProducerWorkbench({
  projects,
  offline,
  initialTab = 'produce',
  onOpenProject,
  handoff = null,
}: {
  projects: ProjectSummary[];
  offline: boolean;
  initialTab?: Tab;
  onOpenProject: (id: string) => void;
  handoff?: Record<string, unknown> | null;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [projectId, setProjectId] = useState(projects.find((p) => p.status === 'complete')?.id || projects[0]?.id || '');
  const [clipIndex, setClipIndex] = useState(1);
  const [status, setStatus] = useState('');

  // Produce + Reference Style
  const [maxClips, setMaxClips] = useState(3);
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '16:9' | '1:1' | '4:5'>('9:16');
  const [captionStyle, setCaptionStyle] = useState<string>('pop');
  const [renderNow, setRenderNow] = useState(false);
  const [produceOut, setProduceOut] = useState<string>('');
  const [refStyleOut, setRefStyleOut] = useState<string>('');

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

  // Search (in-project + cross-project catalog)
  const [projQuery, setProjQuery] = useState('');
  const [projSearchOut, setProjSearchOut] = useState('');
  const [catQuery, setCatQuery] = useState('');
  const [catHasFace, setCatHasFace] = useState(false);
  const [catHits, setCatHits] = useState<CatalogHit[]>([]);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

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
      setProjectId(projects.find((p) => p.status === 'complete')?.id || projects[0].id);
    }
  }, [projects, projectId]);

  useEffect(() => {
    if (offline || !projectId) return;
    if (tab === 'comments') void api.listClipComments(projectId, clipIndex).then(setComments).catch(() => undefined);
    if (tab === 'thumbnails') void api.listThumbnails(projectId, clipIndex).then(setThumbs).catch(() => undefined);
    if (tab === 'dubbing') void api.listClipDubs(projectId, clipIndex).then(setDubs).catch(() => undefined);
  }, [tab, projectId, clipIndex, offline]);

  if (offline) {
    return (
      <div className="max-w-3xl space-y-4">
      {handoff ? (
        <div className="rounded-2xl border border-lime-400/30 bg-lime-400/[0.06] p-4 text-xs space-y-1 min-w-0">
          <p className="font-semibold text-lime-200">AI Producer handoff received</p>
          <p className="text-zinc-300 break-words">
            {typeof handoff.url === 'string' && handoff.url ? 'URL: ' + handoff.url + ' · ' : ''}
            {typeof handoff.query === 'string' && handoff.query ? 'Query: ' + handoff.query + ' · ' : ''}
            {typeof handoff.preset === 'string' ? 'Preset: ' + handoff.preset + ' · ' : ''}
            {typeof handoff.ratio === 'string' ? 'Ratio: ' + handoff.ratio + ' · ' : ''}
            {typeof handoff.target_length === 'number' ? 'Target: ' + handoff.target_length + 's' : ''}
          </p>
          <p className="text-zinc-500">The URL and query are prefilled on Home → Import. Ratio and caption style are prefilled below.</p>
        </div>
      ) : null}
      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 text-sm text-amber-200 space-y-2">
        <p className="font-semibold">Local CLIPPER backend offline</p>
        <p className="text-xs text-amber-200/80">
          Start the local FastAPI engine with <code>python -m clipper.serve</code> on <code>127.0.0.1:8000</code> to run AI Producer, Thumbnails, Captions, Enhance Speech, Dubbing, and Catalog Search.
        </p>
      </div>
      </div>
    );
  }

  const TABS: Array<{ id: Tab; label: string; icon: typeof Wand2 }> = [
    { id: 'produce', label: 'Produce & Style', icon: Wand2 },
    { id: 'comments', label: 'Pinned Comments', icon: MessageSquare },
    { id: 'thumbnails', label: 'Thumbnails', icon: ImageIcon },
    { id: 'captions', label: 'Captions & Speech', icon: Captions },
    { id: 'dubbing', label: 'AI Dubbing', icon: Languages },
    { id: 'search', label: 'Visual & Catalog Search', icon: Search },
  ];

  return (
    <div className="max-w-6xl space-y-6 min-w-0">
      {handoff ? (
        <div className="rounded-2xl border border-lime-400/30 bg-lime-400/[0.06] p-4 text-xs space-y-1 min-w-0">
          <p className="font-semibold text-lime-200">AI Producer handoff received</p>
          <p className="text-zinc-300 break-words">
            {typeof handoff.url === 'string' && handoff.url ? 'URL: ' + handoff.url + ' · ' : ''}
            {typeof handoff.query === 'string' && handoff.query ? 'Query: ' + handoff.query + ' · ' : ''}
            {typeof handoff.preset === 'string' ? 'Preset: ' + handoff.preset + ' · ' : ''}
            {typeof handoff.ratio === 'string' ? 'Ratio: ' + handoff.ratio + ' · ' : ''}
            {typeof handoff.target_length === 'number' ? 'Target: ' + handoff.target_length + 's' : ''}
          </p>
          <p className="text-zinc-500">The URL and query are prefilled on Home → Import. Ratio and caption style are prefilled below.</p>
        </div>
      ) : null}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white">AI Producer &amp; Local Studio Workbench</h2>
          <p className="text-sm text-zinc-400">Direct controls wired to live Wave A + Wave B FastAPI endpoints.</p>
          {status ? <p className="mt-1.5 text-xs font-mono text-lime-300">{status}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className="rounded-xl bg-[#111114] border border-white/10 px-3 py-2 text-white">
            <option value="">Select project…</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{shortId(p.id)} · {p.status}</option>
            ))}
          </select>
          <label className="inline-flex items-center gap-1.5 rounded-xl bg-[#111114] border border-white/10 px-3 py-1.5 text-zinc-300">
            Clip #
            <input type="number" min={1} max={50} value={clipIndex} onChange={(e) => setClipIndex(Number(e.target.value) || 1)} className="w-12 bg-black rounded px-1.5 py-0.5 text-white" />
          </label>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium border ' + (tab === t.id ? 'bg-white text-black border-white' : 'bg-[#111114] text-zinc-300 border-white/10 hover:text-white')}
            >
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: PRODUCE & REFERENCE STYLE */}
      {tab === 'produce' ? (
        <div className="grid lg:grid-cols-2 gap-6">
          <section className="rounded-2xl border border-white/[0.08] bg-[#111114] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white">Multi-Clip Producer (POST /projects/{'{id}'}/produce)</h3>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <label className="space-y-1">
                <span className="text-zinc-400">Max clips</span>
                <input type="number" min={1} max={10} value={maxClips} onChange={(e) => setMaxClips(Number(e.target.value) || 3)} className="w-full rounded-xl bg-black border border-white/10 px-2.5 py-2 text-white" />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">Aspect</span>
                <select value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value as '9:16' | '16:9' | '1:1' | '4:5')} className="w-full rounded-xl bg-black border border-white/10 px-2.5 py-2 text-white">
                  <option value="9:16">9:16</option><option value="16:9">16:9</option><option value="1:1">1:1</option><option value="4:5">4:5</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">Captions</span>
                <select value={captionStyle} onChange={(e) => setCaptionStyle(e.target.value)} className="w-full rounded-xl bg-black border border-white/10 px-2.5 py-2 text-white">
                  {CAPTION_PRESETS.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </label>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-zinc-300">
              <input type="checkbox" checked={renderNow} onChange={(e) => setRenderNow(e.target.checked)} /> Render clips immediately
            </label>
            <button
              type="button"
              onClick={async () => {
                if (!projectId) return;
                setStatus('Running producer plan…');
                try {
                  const res = await api.produceProjectClips(projectId, { max_clips: maxClips, aspect_ratio: aspectRatio, caption_style: captionStyle, render: renderNow });
                  setProduceOut(JSON.stringify(res, null, 2));
                  setStatus('Producer plan complete');
                } catch (e) { setStatus(e instanceof Error ? e.message : 'Produce failed'); }
              }}
              className="w-full rounded-xl bg-white text-black py-2.5 text-xs font-semibold hover:bg-zinc-200"
            >
              Run Multi-Clip Produce
            </button>
            {produceOut ? <pre className="max-w-full max-h-56 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-black p-3 text-[11px] font-mono text-lime-300">{produceOut}</pre> : null}
          </section>

          <section className="rounded-2xl border border-white/[0.08] bg-[#111114] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white">Reference Style Extractor (POST .../reference-style)</h3>
            <p className="text-xs text-zinc-400">Extract cut cadence, aspect ratio, and loudness from a reference clip or current project clip.</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  if (!projectId) return;
                  try {
                    const res = await api.extractReferenceStyle(projectId, { clip_index: clipIndex });
                    setRefStyleOut(JSON.stringify(res, null, 2));
                    setStatus('Extracted style from clip #' + clipIndex);
                  } catch (e) { setStatus(e instanceof Error ? e.message : 'Extract failed'); }
                }}
                className="rounded-xl bg-white text-black px-4 py-2 text-xs font-semibold"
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
                    setRefStyleOut(JSON.stringify(res, null, 2));
                    setStatus('Extracted style from ' + f.name);
                  } catch (e) { setStatus(e instanceof Error ? e.message : 'Extract failed'); }
                }}
                className="rounded-xl border border-white/15 px-4 py-2 text-xs text-white hover:bg-white/10"
              >
                Upload Reference Video…
              </button>
            </div>
            {refStyleOut ? <pre className="max-w-full max-h-56 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-black p-3 text-[11px] font-mono text-lime-300">{refStyleOut}</pre> : null}
          </section>
        </div>
      ) : null}

      {/* TAB 2: PINNED COMMENTS & APPLY REVISION */}
      {tab === 'comments' ? (
        <section className="rounded-2xl border border-white/[0.08] bg-[#111114] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">Pinned Frame &amp; Timeline Comments (POST .../comments/apply)</h3>
            <button
              type="button"
              onClick={async () => {
                if (!projectId) return;
                try {
                  const res = await api.applyClipComments(projectId, clipIndex, comments.filter((c) => c.status === 'open').map((c) => c.id));
                  setStatus('Applied comments into revision: ' + JSON.stringify(res));
                  setComments(await api.listClipComments(projectId, clipIndex));
                } catch (e) { setStatus(e instanceof Error ? e.message : 'Apply comments failed'); }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-lime-400 text-black px-4 py-2 text-xs font-semibold"
            >
              <Sparkles className="w-3.5 h-3.5" /> Apply Open Comments → Revision
            </button>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <input type="number" min={0} step={0.5} value={commentSec} onChange={(e) => setCommentSec(Number(e.target.value) || 0)} className="w-24 rounded-xl bg-black border border-white/10 px-3 py-2 text-white" placeholder="Sec" />
            <input value={commentText} onChange={(e) => setCommentText(e.target.value)} placeholder="Instruction (e.g. switch captions to bold, trim 2s)" className="flex-1 min-w-[220px] rounded-xl bg-black border border-white/10 px-3 py-2 text-white" />
            <button
              type="button"
              onClick={async () => {
                if (!projectId || !commentText.trim()) return;
                try {
                  await api.createClipComment(projectId, clipIndex, { timestamp_sec: commentSec, x: 0.5, y: 0.5, instruction: commentText.trim() });
                  setCommentText('');
                  setComments(await api.listClipComments(projectId, clipIndex));
                  setStatus('Comment pinned');
                } catch (e) { setStatus(e instanceof Error ? e.message : 'Pin failed'); }
              }}
              className="rounded-xl bg-white text-black px-4 py-2 font-semibold"
            >
              Pin Note
            </button>
          </div>
          <div className="divide-y divide-white/[0.06] text-xs">
            {comments.map((c) => (
              <div key={c.id} className="py-2.5 flex items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-lime-300">{c.timestamp_sec}s</span> · <span className="text-white">{c.instruction}</span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await api.patchClipComment(projectId, clipIndex, c.id, { status: c.status === 'open' ? 'resolved' : 'open' });
                    setComments(await api.listClipComments(projectId, clipIndex));
                  }}
                  className="rounded-full border border-white/15 px-2.5 py-0.5 font-mono text-[10px] text-zinc-300"
                >
                  {c.status}
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* TAB 3: AI THUMBNAIL MAKER */}
      {tab === 'thumbnails' ? (
        <section className="rounded-2xl border border-white/[0.08] bg-[#111114] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-white">AI Thumbnail Maker (POST .../thumbnails)</h3>
          <div className="flex flex-wrap gap-2 text-xs">
            <input value={thumbHeadline} onChange={(e) => setThumbHeadline(e.target.value)} placeholder="Optional headline overlay" className="flex-1 min-w-[200px] rounded-xl bg-black border border-white/10 px-3 py-2 text-white" />
            <select value={thumbRatio} onChange={(e) => setThumbRatio(e.target.value as '16:9' | '9:16' | '1:1')} className="rounded-xl bg-black border border-white/10 px-3 py-2 text-white">
              <option value="16:9">16:9</option><option value="9:16">9:16</option><option value="1:1">1:1</option>
            </select>
            <button
              type="button"
              onClick={async () => {
                if (!projectId) return;
                setStatus('Generating thumbnails…');
                try {
                  const created = await api.generateThumbnails(projectId, clipIndex, { headline: thumbHeadline, aspect_ratio: thumbRatio, count: 3, use_brand_kit: true });
                  setThumbs(created);
                  setStatus('Generated ' + created.length + ' thumbnails');
                } catch (e) { setStatus(e instanceof Error ? e.message : 'Thumbnail generation failed'); }
              }}
              className="rounded-xl bg-white text-black px-4 py-2 font-semibold"
            >
              Generate PNGs
            </button>
          </div>
          <div className="grid sm:grid-cols-3 gap-4">
            {thumbs.map((th) => {
              const url = api.thumbnailUrl(projectId, th.id);
              return (
                <div key={th.id} className="rounded-xl border border-white/10 bg-black overflow-hidden">
                  <img src={url} alt={th.headline || 'Thumbnail'} className="w-full aspect-video object-cover" />
                  <div className="p-2.5 flex items-center justify-between text-[11px]">
                    <span className="text-zinc-400 font-mono">{th.aspect_ratio || thumbRatio}</span>
                    <a href={url} download={'thumb-' + th.id + '.png'} className="inline-flex items-center gap-1 text-lime-300 hover:underline">
                      <Download className="w-3 h-3" /> PNG
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* TAB 4: CAPTIONS (6 PRESETS + SRT/VTT + INLINE EDITOR) & STANDALONE ENHANCE SPEECH & B-ROLL SUGGESTIONS */}
      {tab === 'captions' ? (
        <div className="grid lg:grid-cols-2 gap-6">
          <section className="rounded-2xl border border-white/[0.08] bg-[#111114] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white">Captions (SRT/VTT &amp; PUT .../captions)</h3>
            <div className="flex flex-wrap gap-2 text-xs">
              {projectId ? (
                <>
                  <a href={api.captionsSrtUrl(projectId, clipIndex)} download className="inline-flex items-center gap-1 rounded-xl border border-white/15 px-3 py-1.5 text-zinc-200 hover:bg-white/10">
                    <Download className="w-3.5 h-3.5" /> captions.srt
                  </a>
                  <a href={api.captionsVttUrl(projectId, clipIndex)} download className="inline-flex items-center gap-1 rounded-xl border border-white/15 px-3 py-1.5 text-zinc-200 hover:bg-white/10">
                    <Download className="w-3.5 h-3.5" /> captions.vtt
                  </a>
                </>
              ) : null}
            </div>
            <div className="space-y-2 text-xs">
              {capSegments.map((seg, i) => (
                <div key={i} className="grid grid-cols-12 gap-1.5">
                  <input type="number" step={0.1} value={seg.start} onChange={(e) => setCapSegments(capSegments.map((s, j) => j === i ? { ...s, start: Number(e.target.value) } : s))} className="col-span-2 rounded-lg bg-black border border-white/10 px-2 py-1.5 text-white" />
                  <input type="number" step={0.1} value={seg.end} onChange={(e) => setCapSegments(capSegments.map((s, j) => j === i ? { ...s, end: Number(e.target.value) } : s))} className="col-span-2 rounded-lg bg-black border border-white/10 px-2 py-1.5 text-white" />
                  <input value={seg.text} onChange={(e) => setCapSegments(capSegments.map((s, j) => j === i ? { ...s, text: e.target.value } : s))} className="col-span-8 rounded-lg bg-black border border-white/10 px-2.5 py-1.5 text-white" />
                </div>
              ))}
              <div className="flex gap-2 pt-1">
                <button type="button" onClick={() => setCapSegments([...capSegments, { start: capSegments.length * 3, end: capSegments.length * 3 + 3, text: '' }])} className="rounded-xl border border-white/15 px-3 py-1.5 text-zinc-300">+ Add line</button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!projectId) return;
                    try {
                      await api.updateClipCaptions(projectId, clipIndex, capSegments.filter((s) => s.text.trim()));
                      setStatus('Captions saved via PUT .../captions');
                    } catch (e) { setStatus(e instanceof Error ? e.message : 'Save captions failed'); }
                  }}
                  className="rounded-xl bg-white text-black px-4 py-1.5 font-semibold"
                >
                  Save Captions
                </button>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-white/[0.08] bg-[#111114] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <AudioLines className="w-4 h-4 text-lime-400" /> Standalone Enhance Speech &amp; B-Roll Suggestions
            </h3>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  if (!projectId) return;
                  setStatus('Enhancing speech…');
                  try {
                    const res = await api.enhanceClipSpeech(projectId, clipIndex);
                    setSpeechRes(res);
                    setStatus('Enhance speech complete');
                  } catch (e) { setStatus(e instanceof Error ? e.message : 'Enhance speech failed'); }
                }}
                className="rounded-xl bg-white text-black px-4 py-2 text-xs font-semibold"
              >
                Run Enhance Speech
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!projectId) return;
                  try {
                    setBrollSugs(await api.getBrollSuggestions(projectId, clipIndex));
                    setStatus('Loaded B-roll suggestions');
                  } catch (e) { setStatus(e instanceof Error ? e.message : 'B-roll suggestions failed'); }
                }}
                className="rounded-xl border border-white/15 px-4 py-2 text-xs text-white"
              >
                Fetch B-Roll Suggestions
              </button>
            </div>
            {speechRes ? (
              <div className="rounded-xl bg-black border border-white/10 p-3 text-xs space-y-2">
                <pre className="font-mono text-[11px] text-lime-300 overflow-x-auto">{JSON.stringify(speechRes, null, 2)}</pre>
                <a href={api.enhancedSpeechDownloadUrl(projectId, clipIndex)} download className="inline-flex items-center gap-1 text-lime-300 hover:underline">
                  <Download className="w-3.5 h-3.5" /> Download Enhanced Audio/Video
                </a>
              </div>
            ) : null}
            {brollSugs.length > 0 ? (
              <div className="rounded-xl bg-black border border-white/10 p-3 text-xs space-y-1">
                <p className="font-mono text-zinc-400">B-Roll Suggestions:</p>
                {brollSugs.map((s, idx) => (
                  <p key={idx} className="text-zinc-200 font-mono">{s.start}s–{s.end}s {s.reason ? '· ' + s.reason : ''}</p>
                ))}
              </div>
            ) : null}
          </section>
        </div>
      ) : null}

      {/* TAB 5: AI VIDEO DUBBING */}
      {tab === 'dubbing' ? (
        <section className="rounded-2xl border border-white/[0.08] bg-[#111114] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-white">Offline AI Video Dubbing (POST .../dub)</h3>
          <div className="grid sm:grid-cols-3 gap-2 text-xs">
            <select value={dubLang} onChange={(e) => setDubLang(e.target.value)} className="rounded-xl bg-black border border-white/10 px-3 py-2 text-white">
              <option value="es">Spanish (es)</option><option value="fr">French (fr)</option><option value="de">German (de)</option><option value="pt">Portuguese (pt)</option><option value="it">Italian (it)</option>
            </select>
            <input value={dubText} onChange={(e) => setDubText(e.target.value)} placeholder="Optional custom translated script" className="sm:col-span-2 rounded-xl bg-black border border-white/10 px-3 py-2 text-white" />
          </div>
          <div className="flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs text-zinc-300">
              <input type="checkbox" checked={dubBurn} onChange={(e) => setDubBurn(e.target.checked)} /> Burn translated captions
            </label>
            <button
              type="button"
              onClick={async () => {
                if (!projectId) return;
                setStatus('Generating offline dub…');
                try {
                  await api.dubClip(projectId, clipIndex, { target_language: dubLang, translated_text: dubText.trim() || null, burn_captions: dubBurn });
                  setDubs(await api.listClipDubs(projectId, clipIndex));
                  setStatus('Dubbing complete');
                } catch (e) { setStatus(e instanceof Error ? e.message : 'Dubbing failed'); }
              }}
              className="rounded-xl bg-white text-black px-5 py-2 text-xs font-semibold"
            >
              Generate Dub MP4
            </button>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            {dubs.map((d) => {
              const dl = api.dubDownloadUrl(projectId, d.id);
              return (
                <div key={d.id} className="rounded-xl border border-white/10 bg-black p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between font-mono">
                    <span className="text-lime-300">{d.target_language}</span>
                    <a href={dl} download className="text-white hover:underline inline-flex items-center gap-1"><Download className="w-3 h-3" /> MP4</a>
                  </div>
                  <video src={dl} controls className="w-full rounded-lg max-h-48" />
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* TAB 6: VISUAL RE-SEARCH & CROSS-PROJECT FTS5 CATALOG SEARCH */}
      {tab === 'search' ? (
        <div className="grid lg:grid-cols-2 gap-6">
          <section className="rounded-2xl border border-white/[0.08] bg-[#111114] p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">In-Project Visual Re-Search (POST /projects/{'{id}'}/search)</h3>
            <div className="flex gap-2 text-xs">
              <input value={projQuery} onChange={(e) => setProjQuery(e.target.value)} placeholder="Query transcript or visual frame..." className="flex-1 rounded-xl bg-black border border-white/10 px-3 py-2 text-white" />
              <button
                type="button"
                onClick={async () => {
                  if (!projectId) return;
                  try {
                    const res = await api.searchProjectClips(projectId, { query: projQuery });
                    setProjSearchOut(JSON.stringify(res, null, 2));
                    setStatus('Project re-searched without re-billing');
                  } catch (e) { setStatus(e instanceof Error ? e.message : 'Search failed'); }
                }}
                className="rounded-xl bg-white text-black px-4 py-2 font-semibold"
              >
                Search
              </button>
            </div>
            {projSearchOut ? <pre className="max-w-full max-h-56 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-black p-3 text-[11px] font-mono text-lime-300">{projSearchOut}</pre> : null}
          </section>

          <section className="rounded-2xl border border-white/[0.08] bg-[#111114] p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">Cross-Project Catalog Search (GET /api/catalog/search)</h3>
            <div className="flex flex-wrap gap-2 text-xs items-center">
              <input value={catQuery} onChange={(e) => setCatQuery(e.target.value)} placeholder="FTS5 query across all projects..." className="flex-1 rounded-xl bg-black border border-white/10 px-3 py-2 text-white" />
              <label className="inline-flex items-center gap-1 text-zinc-300">
                <input type="checkbox" checked={catHasFace} onChange={(e) => setCatHasFace(e.target.checked)} /> Face
              </label>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await api.searchCatalog({ q: catQuery, has_face: catHasFace ? true : undefined, limit: 25 });
                    setCatHits(res.results || []);
                    setStatus('Found ' + (res.count ?? 0) + ' catalog hits');
                  } catch (e) { setStatus(e instanceof Error ? e.message : 'Catalog search failed'); }
                }}
                className="rounded-xl bg-white text-black px-4 py-2 font-semibold"
              >
                Search All
              </button>
            </div>
            <div className="max-h-60 overflow-y-auto divide-y divide-white/[0.06] text-xs">
              {catHits.map((h, i) => (
                <button
                  key={h.project_id + '-' + h.clip_index + '-' + i}
                  type="button"
                  onClick={() => onOpenProject(h.project_id)}
                  className="w-full text-left py-2 hover:bg-white/[0.04] px-2 rounded"
                >
                  <p className="font-mono text-lime-300">{shortId(h.project_id)} · Clip #{h.clip_index}</p>
                  <p className="text-zinc-300 line-clamp-2">{h.text}</p>
                </button>
              ))}
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
