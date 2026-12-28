import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Captions,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Clock,
  Eraser,
  MonitorPlay,
  Film,
  Languages,
  Link2,
  Mic,
  Play,
  Sparkles,
  SlidersHorizontal,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import { CaptionLayerControl } from '../components/CaptionLayerControl';
import { CreatorSourceGuide } from '../components/CreatorSourceGuide';
import { PhoneFrameCheck } from '../components/PhoneFrameCheck';
import type { CaptionMode } from '../lib/captionLayer';
import { CaptionStylePreview } from '../components/CaptionStylePreview';
import { DemoPreviewModal, type PreviewModalItem } from '../components/DemoPreviewModal';
import { directMediaImportError, DIRECT_MEDIA_NOTICE, RECORDING_EXPORT_GUIDES, recordingExportGuide } from '../lib/youtubeCompliance';
import type { ProducerTabId, StudioView } from '../components/StudioSidebar';
import {
  DESCRIBE_PLACEHOLDERS,
  IDEAS_PLACEHOLDER,
  readHomeMode,
  readMakeAs,
  routeHomePrompt,
  saveHomeMode,
  saveMakeAs,
  type HomeMode,
  type MakeAs,
} from '../lib/homeMode';
import { setPendingVideoTool } from '../lib/videoTools';
import * as api from '../lib/api';
import {
  DEMO_PROJECTS,
  MASTER_GUIDES,
  STUDIO_RECIPES,
  WHATS_NEW_ITEMS,
  type StudioRecipe,
} from '../lib/demoProjects';
import { isVideoFile, pickLocalFile } from '../lib/files';
import { CAPTION_PRESET_META, formatClock, shortId, type CaptionStyleId } from '../lib/format';
import { takePendingFile } from '../lib/pending';
import { LANGUAGES, type Capabilities, type ProjectSummary } from '../lib/types';

const QUICK_TOOLS: Array<{ label: string; icon: typeof Film; view: StudioView; tab?: ProducerTabId }> = [
  { label: 'Creative Studio', icon: Sparkles, view: 'creative' },
  { label: 'Auto captions', icon: Captions, view: 'producer', tab: 'captions' },
  { label: 'Voiceover', icon: Mic, view: 'voice' },
  { label: 'Remove background', icon: Eraser, view: 'cutout' },
  { label: 'Video tools', icon: MonitorPlay, view: 'videotools' },
  { label: 'AI video', icon: Sparkles, view: 'videogen' },
  { label: 'Video dubbing', icon: Languages, view: 'producer', tab: 'dubbing' },
];

const HOME_TABS: Array<{ id: HomeMode; label: string; icon: typeof Film; on: string }> = [
  { id: 'describe', label: 'Describe a video', icon: Sparkles, on: 'border-violet-400/45 bg-violet-500/15 text-violet-100' },
  { id: 'clip', label: 'Upload a video', icon: Film, on: 'border-sky-400/45 bg-sky-500/15 text-sky-100' },
  { id: 'link', label: 'Paste video link', icon: Link2, on: 'border-sky-400/45 bg-sky-500/15 text-sky-100' },
  { id: 'ideas', label: 'Find ideas', icon: TrendingUp, on: 'border-orange-400/45 bg-orange-500/15 text-orange-100' },
];

const MAKE_AS_OPTIONS: Array<{ id: MakeAs; label: string; hint: string }> = [
  { id: 'faceless', label: 'Faceless video', hint: 'voice, captions and visuals' },
  { id: 'videogen', label: 'AI video', hint: 'a short generated clip' },
];

const LENGTH_OPTIONS = [
  { id: 'auto', label: 'Auto 15–60s' },
  { id: 'short', label: 'Short 10–30s' },
  { id: 'medium', label: 'Medium 30–60s' },
  { id: 'long', label: 'Long 60–90s' },
] as const;

export function Dashboard({
  projects,
  caps,
  onOpen,
  onEdit,
  onCreated,
  onNavigate,
  onStartTool,
  initialUrl = '',
  initialAutoEdit = false,
  initialQuery = '',
}: {
  projects: ProjectSummary[];
  caps: Capabilities | null;
  onOpen: (id: string) => void;
  onEdit: (id: string) => void;
  onCreated: (id: string) => Promise<void>;
  onNavigate: (view: StudioView, producerTab?: ProducerTabId) => void;
  /** Opens a tool with text typed on Home (a script for a voiceover or faceless video). */
  onStartTool?: (view: StudioView, text: string, kind?: 'brief') => void;
  onOpenUpgrade?: () => void;
  initialUrl?: string;
  initialAutoEdit?: boolean;
  initialQuery?: string;
}) {
  const [value, setValue] = useState(initialUrl);
  const [file, setFile] = useState<File | null>(null);
  const [query, setQuery] = useState(initialQuery);
  const [target, setTarget] = useState('auto');
  const [language, setLanguage] = useState('');
  const [captionMode, setCaptionMode] = useState<CaptionMode>('auto');
  const [captionStyle, setCaptionStyle] = useState<CaptionStyleId>('karaoke');
  const [transcript, setTranscript] = useState('');
  const [activeRecipeLabel, setActiveRecipeLabel] = useState('Default Recipe');
  const [recipeOpen, setRecipeOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [autoEdit, setAutoEdit] = useState(initialAutoEdit);
  const [gamingMode, setGamingMode] = useState(false);
  const [gamingFacecam, setGamingFacecam] = useState('none');
  const [gamingSeconds, setGamingSeconds] = useState(30);
  const [gamingEvents, setGamingEvents] = useState(false);
  const gamingAvailable = Boolean(caps?.features.gaming_highlights && typeof window !== 'undefined' &&
    window.location.protocol === 'app:' && window.location.host === 'clipper');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  const [previewItem, setPreviewItem] = useState<PreviewModalItem | null>(null);
  const [previewAction, setPreviewAction] = useState<(() => void) | null>(null);
  const [recipeScrolled, setRecipeScrolled] = useState(false);
  const [mode, setMode] = useState<HomeMode>(() => (initialUrl ? 'link' : readHomeMode()));
  const useGaming = gamingAvailable && gamingMode && mode === 'clip' && !!file;
  const [makeAs, setMakeAs] = useState<MakeAs>(() => readMakeAs());
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const recipesRef = useRef<HTMLDivElement | null>(null);
  const masterRef = useRef<HTMLDivElement | null>(null);
  const whatsNewRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialUrl) {
      setValue(initialUrl);
      setMode('link');
    }
    if (initialAutoEdit) setAutoEdit(true);
    if (initialQuery) setQuery(initialQuery);
  }, [initialUrl, initialAutoEdit, initialQuery]);

  useEffect(() => {
    if (mode === 'ideas' && !caps?.features.trend_research) setMode('describe');
    if (caps && !caps.features.auto_transcription) {
      setAdvancedOpen(true);
    }
  }, [caps, mode]);

  useEffect(() => {
    if (value || file) return;
    const timer = window.setInterval(() => {
      setPlaceholderIndex((i) => (i + 1) % DESCRIBE_PLACEHOLDERS.length);
    }, 2800);
    return () => window.clearInterval(timer);
  }, [value, file]);

  useEffect(() => {
    let cancelled = false;
    void takePendingFile()
      .then((pending) => {
        if (!cancelled && pending) {
          setFile(pending);
          setValue(pending.name);
          setMode('clip');
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const looksLikeUrl = useMemo(() => /^https?:\/\//i.test(value.trim()), [value]);
  const clipMode = mode === 'clip' || mode === 'link';
  const linkError = mode === 'link' && value.trim() ? directMediaImportError(value.trim()) : null;
  const guide = mode === 'link' ? recordingExportGuide(value.trim()) : null;
  const maxHours = (caps?.features.source_import_max_seconds ?? 14400) / 3600;
  const maxGiB = ((caps?.features.source_import_max_bytes ?? 4294967296) / 1073741824).toFixed(2).replace(/\.?0+$/, '');
  const preview = useMemo(() => routeHomePrompt({ mode, makeAs, text: value, hasFile: Boolean(file) }), [mode, makeAs, value, file]);

  /** Recipes and the sample project are for clipping: switch the box to clip mode and focus it. */
  function focusClipInput() {
    setMode(looksLikeUrl ? 'link' : 'clip');
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }

  function chooseMode(next: HomeMode) {
    if (busy) return;
    if (next === 'link' && file) { setFile(null); setValue(''); }
    if (next === 'clip' && looksLikeUrl) setValue('');
    setMode(next);
    if (next !== 'clip') setGamingMode(false);
    saveHomeMode(next);
    setError('');
  }

  function onValueChange(next: string) {
    setValue(next);
    if (file && next !== file.name) setFile(null);
    if (mode !== 'link' && /^https?:\/\//i.test(next.trim())) { setMode('link'); setGamingMode(false); }
  }

  function scrollTrack(ref: React.RefObject<HTMLDivElement | null>, delta: number) {
    ref.current?.scrollBy({ left: delta, behavior: 'smooth' });
  }

  function openDemo(demoIndex = 0) {
    const demo = DEMO_PROJECTS[demoIndex] ?? DEMO_PROJECTS[0]!;
    setPreviewAction(() => () => {
      setRecipeOpen(true);
      focusClipInput();
    });
    setPreviewItem({
      id: demo.id,
      title: demo.title,
      video: demo.video,
      poster: demo.poster,
      summary: demo.summary,
      clips: demo.clips,
      score: demo.score,
      captionPreset: demo.captionPreset,
      ctaLabel: 'Start clipping now',
    });
  }

  function handleRecipeClick(recipe: StudioRecipe) {
    if (recipe.navigateView) {
      onNavigate(recipe.navigateView, recipe.producerTab);
      return;
    }
    setGamingMode(false);
    setActiveRecipeLabel(recipe.label);
    if (recipe.target) setTarget(recipe.target);
    if (recipe.query !== undefined) setQuery(recipe.query);
    setAutoEdit(Boolean(recipe.autoEdit));
    setRecipeOpen(true);
    focusClipInput();
  }

  async function chooseFile() {
    const next = await pickLocalFile('video');
    if (next) {
      setFile(next);
      setValue(next.name);
      setMode('clip');
      setError('');
    }
  }

  async function selectQuickStyle(styleId: CaptionStyleId) {
    setCaptionStyle(styleId);
    try {
      await api.saveBrandKit({ caption_style: styleId });
    } catch {
      /* offline or signed out; local selection still updates */
    }
  }

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    if (busy) return;
    if (gamingMode && mode === 'clip' && !useGaming) {
      setError('Gaming highlights requires a local video file and available desktop engine.');
      return;
    }
    const action = routeHomePrompt({ mode, makeAs, text: value, hasFile: Boolean(file) });
    if (action.kind === 'error') {
      setError(action.message);
      return;
    }
    if (action.kind === 'intent') {
      const { intent } = action;
      if (intent.videoTool) setPendingVideoTool(intent.videoTool);
      if (intent.text && onStartTool) onStartTool(intent.view, intent.text);
      else onNavigate(intent.view, intent.tab);
      return;
    }
    if (action.kind === 'tool') {
      if (onStartTool) onStartTool(action.view, action.text, action.brief ? 'brief' : undefined);
      else onNavigate(action.view);
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (file && useGaming) {
        const result = await api.uploadGamingProject(file, {
          facecam: gamingFacecam, seconds: gamingSeconds,
          audio_events: gamingEvents && Boolean(caps?.features.gaming_audio_events),
        }, transcript, captionMode);
        await onCreated(result.id);
      } else if (file) {
        const form = new FormData();
        form.set('video', file);
        if (caps?.features.source_caption_policy) form.set('caption_mode', captionMode);
        form.set('query', query);
        form.set('language', language);
        form.set('target_length', target);
        if (transcript.trim()) form.set('transcript', transcript.trim());
        if (autoEdit) form.set('auto_edit', 'true');
        const result = await api.uploadProject(form);
        await onCreated(result.id);
      } else {
        const importError = directMediaImportError(value.trim());
        if (importError) throw new Error(importError);
        if (!caps?.features.url_import) {
          throw new Error('Direct video-file URL import is not available on this engine. Upload a local video instead.');
        }
        const result = await api.importUrl({
          url: value.trim(),
          query,
          language: language || null,
          target_length: target,
          auto_edit: autoEdit,
          ...(caps.features.source_caption_policy ? { caption_mode: captionMode } : {}),
        });
        await onCreated(result.id);
      }
      setFile(null);
      setValue('');
      setCaptionMode('auto');
      setGamingMode(false);
      setGamingEvents(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1160px] space-y-10 pb-16">
      {/* Hero Intake Box */}
      <section
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragOver(false);
          const dropped = event.dataTransfer.files[0];
          if (dropped && isVideoFile(dropped)) {
            setFile(dropped);
            setValue(dropped.name);
            setMode('clip');
            setError('');
          } else {
            setError('Drop an MP4, MOV, MKV, or WebM video file.');
          }
        }}
        className={`relative mx-auto max-w-[920px] rounded-2xl sm:rounded-[28px] border bg-layer-1 p-4 sm:p-8 transition-colors ${
          dragOver ? 'border-white/35 bg-layer-2' : 'border-white/[0.07]'
        }`}
      >
        <form onSubmit={(e) => void submit(e)} className="mx-auto max-w-[660px] space-y-3">
          {/* What the box is for: describe a new video, clip one, or find ideas */}
          <div role="tablist" aria-label="What do you want to do?" className="flex flex-wrap items-center justify-center gap-2 pb-1">
            {HOME_TABS.filter((tab) => tab.id !== 'ideas' || caps?.features.trend_research).map((tab) => {
              const Icon = tab.icon;
              const on = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  disabled={busy}
                  onClick={() => chooseMode(tab.id)}
                  className={`inline-flex items-center gap-2 rounded-full border px-4 py-1 text-[11.5px] font-semibold transition-colors max-md:min-h-12 pointer-coarse:min-h-12 ${
                    on ? tab.on : 'border-white/[0.09] bg-layer-2 text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Subtle Hover/Focus Tooltip */}
          <div className="flex h-5 items-center justify-center">
            {dragOver ? (
              <span className="rounded-md bg-layer-3 px-2.5 py-0.5 text-[11px] text-zinc-300">Drop your MP4, MOV, MKV, or WebM file to start</span>
            ) : preview.kind === 'intent' ? (
              <span className="inline-flex items-center gap-1 rounded-md bg-sky-500/15 px-2.5 py-0.5 text-[11px] text-sky-200">
                Start opens {preview.intent.label}
                {preview.intent.text ? ' with your text' : ''} <ArrowRight className="h-3 w-3" />
              </span>
            ) : preview.kind === 'tool' && value.trim() ? (
              <span className="inline-flex items-center gap-1 rounded-md bg-violet-500/15 px-2.5 py-0.5 text-[11px] text-violet-100">
                {preview.view === 'faceless'
                  ? caps?.features.script_writer
                    ? 'The AI model writes a script, then Faceless video opens for you to review it'
                    : 'Opens Faceless video with your description in the script box'
                  : preview.view === 'videogen'
                    ? 'Opens AI video with your description'
                    : 'Opens trend research when a compatible source is available'}
                <ArrowRight className="h-3 w-3" />
              </span>
            ) : inputFocused && clipMode ? (
              <span className="rounded-md bg-layer-3 px-2.5 py-0.5 text-[11px] text-zinc-300">
                Direct video files up to {maxGiB} GiB
              </span>
            ) : null}
          </div>

          {/* Main Input Pill */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-2xl border border-white/[0.09] bg-layer-3 p-1.5 sm:pl-3.5 transition-colors focus-within:border-white/25">
            <div className="flex min-w-0 flex-1 items-center gap-2 px-2 sm:px-0">
              <button
                type="button"
                onClick={() => void chooseFile()}
                disabled={busy}
                className="inline-flex min-h-[44px] sm:min-h-0 shrink-0 items-center gap-2 rounded-xl px-2 py-2 sm:px-0 sm:py-1.5 text-[13.5px] sm:text-[13px] font-medium text-zinc-100 transition-colors hover:text-white active:bg-white/10"
              >
                <Upload className="h-4 w-4 sm:h-3.5 sm:w-3.5 text-sky-300" />
                <span>Upload</span>
              </button>
              <span className="h-5 w-px shrink-0 bg-white/12" aria-hidden="true" />
              {mode === 'describe' ? (
                <textarea
                  ref={textareaRef}
                  rows={2}
                  value={value}
                  onFocus={() => setInputFocused(true)}
                  onBlur={() => setInputFocused(false)}
                  onChange={(e) => onValueChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void submit();
                    }
                  }}
                  maxLength={600}
                  aria-label="Describe the video you want"
                  placeholder={DESCRIBE_PLACEHOLDERS[placeholderIndex % DESCRIBE_PLACEHOLDERS.length]}
                  className="min-w-0 flex-1 resize-none bg-transparent py-2 text-[13.5px] leading-snug text-white placeholder:text-zinc-400 outline-none"
                />
              ) : (
                <input
                  ref={inputRef}
                  value={value}
                  onFocus={() => setInputFocused(true)}
                  onBlur={() => setInputFocused(false)}
                  onChange={(e) => onValueChange(e.target.value)}
                  aria-label={mode === 'ideas' ? 'Topic to research' : mode === 'link' ? 'Video link' : 'Selected video file or clipping command'}
                  disabled={busy}
                  inputMode={mode === 'link' ? 'url' : 'text'}
                  placeholder={mode === 'ideas' ? IDEAS_PLACEHOLDER : (mode === 'link' ? 'Paste direct video URL' : 'Choose or drop a video recording')}
                  className="min-w-0 flex-1 bg-transparent py-2 text-[13.5px] text-white placeholder:text-zinc-400 outline-none"
                />
              )}
              {file ? (
                <button
                  type="button"
                  onClick={() => {
                    setFile(null);
                    setValue('');
                  }}
                  title="Clear file"
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-white/10 text-zinc-300 hover:bg-white/20 hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              ) : null}
            </div>

            <button
              type="submit"
              disabled={busy || Boolean(linkError) || (mode === 'link' && !caps?.features.url_import)}
              className="studio-cta whitespace-nowrap rounded-xl bg-white px-6 py-2.5 text-[14px] sm:text-[13.5px] font-semibold text-canvas transition-colors hover:bg-zinc-200 disabled:opacity-60"
            >
              {busy ? (file ? 'Uploading and verifying...' : 'Downloading and verifying...') : mode === 'describe' ? 'Make video' : mode === 'ideas' ? 'Find ideas' : gamingMode && mode === 'clip' ? 'Find gaming highlights' : 'Find AI clips'}
            </button>
          </div>

          {mode === 'describe' ? (
            <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
              <span className="text-zinc-500">Make it as</span>
              {MAKE_AS_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={makeAs === option.id}
                  onClick={() => {
                    setMakeAs(option.id);
                    saveMakeAs(option.id);
                  }}
                  className={`rounded-lg border px-2.5 py-1.5 transition-colors ${
                    makeAs === option.id
                      ? 'border-white/25 bg-layer-4 text-white'
                      : 'border-white/[0.08] bg-layer-2 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span className="font-semibold">{option.label}</span>
                  <span className="hidden text-zinc-500 sm:inline"> · {option.hint}</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => chooseMode('clip')}
                className="ml-auto text-xs font-medium text-zinc-400 transition-colors hover:text-white"
              >
                Have a video? Clip it instead
              </button>
            </div>
          ) : null}

          {clipMode ? (
            <>
          {mode === 'link' && linkError && (guide
            ? <CreatorSourceGuide guide={guide} onUpload={() => void chooseFile()} disabled={busy} />
            : <div role="status" className="rounded-xl border border-amber-400/25 bg-amber-400/10 px-3 py-2.5 text-xs leading-relaxed text-amber-100">{linkError}</div>)}
          {mode === 'link' && !caps?.features.url_import && <p role="status" className="text-xs text-amber-100">Direct link import is unavailable on this engine. Upload your original file instead.</p>}
          {caps?.features.source_caption_policy && <CaptionLayerControl mode={captionMode} onChange={setCaptionMode} disabled={busy} />}
          {mode === 'clip' && gamingAvailable && (
            <section className="space-y-2 rounded-xl border border-white/10 bg-layer-2/50 p-3 text-xs" aria-label="Highlight analysis mode">
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={!gamingMode} disabled={busy} onClick={() => setGamingMode(false)}
                  className={'rounded-lg border px-3 py-2 ' + (!gamingMode ? 'bg-white text-canvas' : 'border-white/10 text-zinc-300')}>Standard clips</button>
                <button type="button" aria-pressed={gamingMode} disabled={busy} onClick={() => {setGamingMode(true);setAutoEdit(false);setRecipeOpen(false);}}
                  className={'rounded-lg border px-3 py-2 ' + (gamingMode ? 'bg-white text-canvas' : 'border-white/10 text-zinc-300')}>Gaming highlights</button>
              </div>
              {gamingMode && <>
                <p className="text-zinc-300">Find up to five review clips using sustained gameplay motion, facecam motion and source audio energy. No speech required. The activity score is not a prediction of views. Local original video only, up to 60 minutes and 2 GiB.</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="space-y-1 text-zinc-300">Facecam corner (approx. 30% width and height)
                    <select aria-label="Gaming facecam corner" disabled={busy} value={gamingFacecam} onChange={e => setGamingFacecam(e.target.value)}
                      className="block w-full rounded-lg border border-white/15 bg-layer-1 p-2 text-white">
                      <option value="none">No facecam / full frame</option>
                      <option value="top-left">Top left</option><option value="top-right">Top right</option>
                      <option value="bottom-left">Bottom left</option><option value="bottom-right">Bottom right</option>
                    </select>
                  </label>
                  <label className="space-y-1 text-zinc-300">Suggested clip length
                    <select aria-label="Gaming highlight length" disabled={busy} value={gamingSeconds} onChange={e => setGamingSeconds(Number(e.target.value))}
                      className="block w-full rounded-lg border border-white/15 bg-layer-1 p-2 text-white">
                      {[15,30,45,60].map(sec=><option key={sec} value={sec}>{sec} seconds</option>)}
                    </select>
                  </label>
                </div>
                {caps?.features.gaming_audio_events ? <label className="flex items-start gap-2 text-zinc-300">
                  <input type="checkbox" checked={gamingEvents} disabled={busy} onChange={e=>setGamingEvents(e.target.checked)} />
                  Try the configured local sound classifier (experimental). Exact assets are checked on use; labels are suggestions, not confirmed gameplay events.
                </label> : <p className="text-zinc-400">Sound classification not configured; motion and measured audio energy still work.</p>}
                <details className="text-zinc-300">
                  <summary className="cursor-pointer">Optional existing transcript (JSON word timings)</summary>
                  <textarea rows={3} value={transcript} onChange={e=>setTranscript(e.target.value)} disabled={busy}
                    placeholder='[{"start":0,"end":1.5,"text":"Hello"}]' aria-label="Existing gaming transcript"
                    className="mt-2 w-full rounded-lg border border-white/15 bg-layer-1 p-2 font-mono text-white" />
                  <p>No transcription or caption generation is requested. Existing pauses are used only if provided.</p>
                </details>
                <p className="text-zinc-400">Review clips preserve the whole original frame and original audio. Open Editor for vertical cropping, layout and captions.</p>
              </>}
            </section>
          )}
          {mode === 'clip' && file && !gamingMode && <PhoneFrameCheck file={file} captionStyle={captionStyle} captionMode={caps?.features.source_caption_policy ? captionMode : 'auto'} />}
          <div className="space-y-2 rounded-xl border border-white/[0.08] bg-layer-2/50 px-3 py-2.5 text-xs leading-relaxed text-zinc-300">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-white">Find highlights in a recording</span>
              <span className="rounded-full bg-sky-400/10 px-2 py-0.5 text-[11px] text-sky-200">Up to {maxHours} hours / {maxGiB} GiB</span>
            </div>
            <p>{mode === 'link' ? DIRECT_MEDIA_NOTICE : 'Upload an original MP4, MOV, MKV or WebM file that you own or have permission to edit.'} Only import footage and audio you own or have rights to edit. Large high-quality recordings may exceed the file-size limit.</p>
            {mode === 'link' && <>
              <p>For YouTube, TikTok, Twitch or KICK, save an original recording from official creator tools first. Connected YouTube and TikTok publishing is unchanged.</p>
              {!guide && <div className="flex flex-wrap gap-2" aria-label="Official creator export guides">
                {RECORDING_EXPORT_GUIDES.map(g => <a key={g.provider} href={g.href} target="_blank" rel="noopener noreferrer" className="rounded-full border border-white/10 px-2.5 py-1 text-sky-200 hover:bg-white/10">{g.provider} export guide <span aria-hidden="true">&#8599;</span></a>)}
              </div>}
            </>}
          </div>
          {/* Recipe + Sample Row */}
            <div className="flex flex-wrap items-center gap-4 pt-0.5 text-xs">
              <button
                type="button"
                onClick={() => setRecipeOpen((v) => !v)}
                className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 transition-colors ${
                  recipeOpen
                    ? 'border-white/20 bg-layer-4 text-white'
                    : 'border-white/[0.08] bg-layer-2 text-zinc-400 hover:border-white/15 hover:text-zinc-200'
                }`}
              >
                <span>Recipe</span>
                <span className="font-semibold text-white">{activeRecipeLabel}</span>
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${recipeOpen ? 'rotate-180' : ''}`} />
              </button>
  

  
              <button
                type="button"
                onClick={() => openDemo(0)}
                className="text-xs font-medium text-zinc-400 transition-colors hover:text-white"
              >
                Try a sample project
              </button>
  
              {autoEdit ? (
                <span className="rounded-md bg-orange-400/15 px-2 py-0.5 text-[11px] font-medium text-orange-400">
                  Auto-edit on
                </span>
              ) : null}
            </div>
            </>
          ) : null}

          {error ? (
            <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </p>
          ) : null}



          {/* Expandable Recipe Configuration Panel */}
          {recipeOpen && !gamingMode ? (
            <div className="mt-2 space-y-4 rounded-2xl border border-white/[0.09] bg-layer-2 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-white">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-zinc-400" />
                  Recipe settings
                </span>
                <div className="flex items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
                    <input
                      type="checkbox"
                      checked={autoEdit}
                      onChange={(e) => setAutoEdit(e.target.checked)}
                      className="rounded border-white/20 bg-black accent-white"
                    />
                    Auto-edit
                  </label>
                  <button
                    type="button"
                    onClick={() => setRecipeOpen(false)}
                    className="rounded-md p-1 text-zinc-400 hover:bg-white/[0.06] hover:text-white"
                    aria-label="Close recipe settings"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-12">
                <div className="md:col-span-6 space-y-1.5">
                  <span className="text-[11px] font-medium text-zinc-400">Target clip length</span>
                  <div className="flex flex-wrap gap-2">
                    {LENGTH_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTarget(opt.id)}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                          target === opt.id
                            ? 'border-white/40 bg-white text-canvas'
                            : 'border-white/[0.08] bg-layer-3 text-zinc-300 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="md:col-span-3 block space-y-1.5">
                  <span className="text-[11px] font-medium text-zinc-400">Language</span>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-layer-1 px-3 py-1.5 text-xs text-white outline-none focus:border-white/30"
                  >
                    {LANGUAGES.map(([code, label]) => (
                      <option key={label} value={code}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="md:col-span-3 block space-y-1.5">
                  <span className="text-[11px] font-medium text-zinc-400">ClipAnything focus</span>
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="e.g. pricing hook"
                    className="w-full rounded-xl border border-white/10 bg-layer-1 px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-white/30"
                  />
                </label>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-zinc-400">Caption template</span>
                  <button
                    type="button"
                    onClick={() => onNavigate('brand')}
                    className="text-zinc-300 hover:text-white hover:underline"
                  >
                    Customize in Brand kit
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2">
                  {CAPTION_PRESET_META.map((preset) => {
                    const active = captionStyle === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => void selectQuickStyle(preset.id)}
                        className={`rounded-2xl border p-2 text-center transition-colors ${
                          active
                            ? 'border-white/50 bg-layer-3'
                            : 'border-white/[0.08] bg-layer-1 hover:border-white/20'
                        }`}
                      >
                        <div data-true-color className="grid h-9 place-items-center overflow-hidden rounded-lg bg-black/80 px-1">
                          <CaptionStylePreview
                            style={preset.id}
                            accent={preset.defaultAccent}
                            words={preset.sampleWords.slice(0, 2)}
                            activeIndex={1}
                            fontSize={10}
                            compact
                          />
                        </div>
                        <span className="mt-1 block truncate text-[11px] font-medium text-zinc-200">
                          {preset.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-white/[0.06] pt-2.5">
                <button
                  type="button"
                  onClick={() => setAdvancedOpen((v) => !v)}
                  className="flex items-center gap-2 text-[11px] text-zinc-400 hover:text-zinc-200"
                >
                  <ChevronRight className={`h-3.5 w-3.5 transition-transform ${advancedOpen ? 'rotate-90' : ''}`} />
                  <span>
                    Custom transcript JSON{' '}
                    {caps?.features.auto_transcription
                      ? '(optional — Whisper transcribes automatically)'
                      : '(required until Faster-Whisper is installed)'}
                  </span>
                </button>
                {advancedOpen ? (
                  <textarea
                    rows={3}
                    value={transcript}
                    onChange={(e) => setTranscript(e.target.value)}
                    placeholder='[{"start":0,"end":1.5,"text":"Hello world"}]'
                    className="mt-2 w-full rounded-xl border border-white/10 bg-layer-1 px-3 py-2 font-mono text-xs text-white placeholder:text-zinc-600 outline-none focus:border-white/30"
                  />
                ) : null}
              </div>
            </div>
          ) : null}
        </form>

        {/* Quick tools */}
        <div className="mx-auto mt-6 flex max-w-[760px] flex-wrap items-center justify-center gap-2">
          {QUICK_TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.label}
                type="button"
                onClick={() => onNavigate(tool.view, tool.tab)}
                className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-layer-2 px-3.5 py-1.5 text-[12px] font-medium text-zinc-200 transition-colors hover:border-white/20 hover:text-white"
              >
                <Icon className="h-3.5 w-3.5 text-zinc-400" />
                {tool.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => onNavigate('tools')}
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium text-sky-300 transition-colors hover:text-sky-200"
          >
            All tools <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Start with a Recipe Carousel */}
        <div className="mt-8">
          <p className="mb-3 text-xs font-medium text-zinc-400">Start with a Recipe</p>
          <div className="relative">
            <div
              ref={recipesRef}
              onScroll={(e) => setRecipeScrolled(e.currentTarget.scrollLeft > 12)}
              className="scrollbar-none flex gap-2 overflow-x-auto scroll-smooth pr-10"
            >
              {STUDIO_RECIPES.map((recipe) => (
                <button
                  key={recipe.id}
                  type="button"
                  onClick={() => handleRecipeClick(recipe)}
                  className="group relative flex w-[212px] shrink-0 items-center gap-2 rounded-[20px] border border-white/[0.07] bg-layer-2 p-2 text-left transition-colors hover:border-white/18 hover:bg-layer-3"
                >
                  <img
                    src={recipe.poster}
                    alt=""
                    className="h-14 w-14 shrink-0 rounded-xl object-cover"
                  />
                  <span className="line-clamp-2 pr-2 text-[12.5px] font-semibold leading-snug text-zinc-100 group-hover:text-white">
                    {recipe.label}
                  </span>
                  {recipe.isNew ? (
                    <span className="absolute right-2.5 top-2 text-[10px] font-semibold text-orange-400">
                      New
                    </span>
                  ) : null}
                </button>
              ))}
            </div>

            {recipeScrolled ? (
              <button
                type="button"
                aria-label="Scroll recipes left"
                onClick={() => scrollTrack(recipesRef, -440)}
                className="hidden sm:grid absolute left-1 top-1/2 h-8 w-8 -translate-y-1/2 place-items-center rounded-full bg-white text-canvas shadow-lg transition-transform hover:scale-105"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            ) : null}

            <button
              type="button"
              aria-label="Scroll recipes right"
              onClick={() => scrollTrack(recipesRef, 440)}
              className="hidden sm:grid absolute right-1 top-1/2 h-8 w-8 -translate-y-1/2 place-items-center rounded-full bg-white text-canvas shadow-lg transition-transform hover:scale-105"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      {/* Recent Real Projects (shown when user has projects) */}
      {projects.length > 0 ? (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[15px] font-semibold text-white">Recent projects</h3>
            <button
              type="button"
              onClick={() => onNavigate('projects')}
              className="text-xs font-medium text-zinc-400 hover:text-white"
            >
              View all →
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {projects.slice(0, 6).map((project) => {
              const isComplete = project.status === 'complete';
              const isFailed = project.status === 'failed';
              return (
                <article
                  key={project.id}
                  className="group overflow-hidden rounded-2xl border border-white/[0.08] bg-layer-1 transition-colors hover:border-white/20"
                >
                  <button
                    type="button"
                    onClick={() => onOpen(project.id)}
                    className="relative block aspect-video w-full overflow-hidden bg-black text-left"
                  >
                    {isComplete ? (
                      <img
                        src={`/projects/${project.id}/poster`}
                        alt={project.title || 'Project poster'}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="grid h-full w-full place-items-center bg-layer-2 text-xs text-zinc-400">
                        <div className="flex flex-col items-center gap-2">
                          <Film className={`h-5 w-5 ${isFailed ? 'text-rose-400' : 'text-zinc-300 animate-pulse'}`} />
                          <span className="capitalize">{project.status}</span>
                        </div>
                      </div>
                    )}
                    {project.meta?.source?.duration ? (
                      <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-black/75 px-2 py-0.5 font-mono text-[10px] text-zinc-200">
                        <Clock className="h-2.5 w-2.5" /> {formatClock(project.meta.source.duration)}
                      </span>
                    ) : null}
                  </button>
                  <div className="flex items-center justify-between gap-2 p-4">
                    <button
                      type="button"
                      onClick={() => onOpen(project.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate text-[13px] font-semibold text-white">
                        {project.title || `Project ${shortId(project.id)}`}
                      </p>
                      <p className="mt-0.5 text-[11px] text-zinc-500">
                        {project.meta?.clip_count ?? 0} clip{(project.meta?.clip_count ?? 0) === 1 ? '' : 's'} · {project.status}
                      </p>
                    </button>
                    {isComplete ? (
                      <button
                        type="button"
                        onClick={() => onEdit(project.id)}
                        className="shrink-0 rounded-lg bg-layer-3 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-white hover:text-canvas"
                      >
                        Edit
                      </button>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Start from a demo project */}
      <section className="space-y-4">
        <h3 className="text-[15px] font-semibold text-white">Start from a demo project</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {DEMO_PROJECTS.map((demo, index) => (
            <div
              key={demo.id}
              onClick={() => openDemo(index)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openDemo(index);
                }
              }}
              className="group relative aspect-video cursor-pointer overflow-hidden rounded-2xl border border-white/[0.08] bg-layer-1"
            >
              <img
                src={demo.poster}
                alt={demo.title}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
              <div className={`absolute inset-0 bg-gradient-to-t ${demo.gradient}`} />
              <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-4">
                <div className="min-w-0">
                  <p className="truncate text-[13.5px] font-semibold text-white">{demo.title}</p>
                  <p className="mt-0.5 text-[11px] text-zinc-200/85">{demo.clips} clips</p>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openDemo(index);
                  }}
                  className="shrink-0 rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-canvas transition-colors hover:bg-zinc-200"
                >
                  Try it
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Master CLIPEX */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[15px] font-semibold text-white">Master CLIPEX</h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Scroll guides left"
              onClick={() => scrollTrack(masterRef, -320)}
              className="grid h-7 w-7 place-items-center rounded-full border border-white/[0.08] bg-layer-2 text-zinc-300 hover:bg-layer-3 hover:text-white"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Scroll guides right"
              onClick={() => scrollTrack(masterRef, 320)}
              className="grid h-7 w-7 place-items-center rounded-full border border-white/[0.08] bg-layer-2 text-zinc-300 hover:bg-layer-3 hover:text-white"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div ref={masterRef} className="scrollbar-none flex gap-4 overflow-x-auto scroll-smooth pb-1">
          {MASTER_GUIDES.map((guide) => (
            <button
              key={guide.id}
              type="button"
              onClick={() => {
                setPreviewAction(() => () => onNavigate(guide.targetView, guide.producerTab));
                setPreviewItem({
                  id: guide.id,
                  title: guide.title,
                  video: guide.video,
                  poster: guide.poster,
                  summary: guide.summary,
                  ctaLabel: guide.ctaLabel,
                });
              }}
              className="group relative aspect-[16/10] w-[275px] shrink-0 overflow-hidden rounded-2xl border border-white/[0.08] bg-layer-1 text-left transition-colors hover:border-white/20"
            >
              <img
                src={guide.poster}
                alt=""
                className="absolute inset-0 h-full w-full object-cover object-right opacity-80 transition-transform duration-300 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-canvas via-canvas/82 to-transparent" />
              <div className="relative flex h-full flex-col justify-between p-4">
                <p className="max-w-[66%] text-[15px] font-bold leading-snug text-white">
                  {guide.title}
                </p>
                <span className="grid h-8 w-8 place-items-center rounded-full bg-white text-canvas shadow-md transition-transform group-hover:scale-105">
                  <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* What's new */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[15px] font-semibold text-white">What&apos;s new</h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Scroll updates left"
              onClick={() => scrollTrack(whatsNewRef, -320)}
              className="grid h-7 w-7 place-items-center rounded-full border border-white/[0.08] bg-layer-2 text-zinc-300 hover:bg-layer-3 hover:text-white"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Scroll updates right"
              onClick={() => scrollTrack(whatsNewRef, 320)}
              className="grid h-7 w-7 place-items-center rounded-full border border-white/[0.08] bg-layer-2 text-zinc-300 hover:bg-layer-3 hover:text-white"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div ref={whatsNewRef} className="scrollbar-none flex gap-4 overflow-x-auto scroll-smooth pb-1">
          {WHATS_NEW_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.targetView, item.producerTab)}
              className="group relative aspect-[16/10] w-[265px] shrink-0 overflow-hidden rounded-2xl border border-white/[0.08] bg-layer-1 text-left transition-colors hover:border-white/20"
            >
              <img
                src={item.poster}
                alt=""
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-black/25" />
              <span className="absolute right-3 top-3 rounded-md bg-black/75 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">
                {item.tag}
              </span>
              <div className="relative flex h-full flex-col justify-end p-4">
                <p className="text-[14px] font-semibold text-white">{item.title}</p>
                <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-zinc-300">
                  {item.description}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      <DemoPreviewModal
        item={previewItem}
        onClose={() => setPreviewItem(null)}
        onAction={() => {
          previewAction?.();
        }}
      />
    </div>
  );
}
