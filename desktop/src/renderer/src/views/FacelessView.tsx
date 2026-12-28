import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clapperboard,
  Download,
  Loader2,
  Music2,
  Sparkles,
  Trash2,
  Volume2,
  Wand2,
} from 'lucide-react';
import * as api from '../lib/api';
import { shareOrSaveMediaUrl } from '../lib/files';
import type { FacelessJob, FacelessOptions, FacelessVisualModeId, RenderEngineId, ScriptDraft } from '../lib/types';

const STARTER_SCRIPTS: Array<{ label: string; hook: string; script: string; theme: string }> = [
  {
    label: 'AI Productivity Hook',
    hook: 'Most people waste three hours a day on work AI handles in ten seconds.',
    script:
      'Pick one repetitive task you did yesterday. Automate the draft, keep the final taste check, and protect your deep work block. Small daily leverage compounds faster than working longer nights.',
    theme: 'electric_cyber',
  },
  {
    label: 'Creator Growth Story',
    hook: 'Stop waiting for viral luck when your first three seconds are invisible.',
    script:
      'Open with tension before introducing yourself. Cut every half-second pause that kills momentum. When viewers feel the payoff is close, watch time climbs on its own.',
    theme: 'fiery_pulse',
  },
  {
    label: 'Midnight Discipline',
    hook: 'Your habits after nine PM quietly decide who you become next year.',
    script:
      'Clear tomorrow’s top priority before closing your laptop. Put your phone in another room and give your mind quiet recovery. Consistency wins quietly while everyone else chases motivation.',
    theme: 'iridescent_nebula',
  },
];

const THEME_GRADIENTS: Record<string, string> = {
  electric_cyber: 'linear-gradient(135deg, #060a1a 0%, #1d4ed8 48%, #7c3aed 100%)',
  fiery_pulse: 'linear-gradient(135deg, #160711 0%, #ea580c 46%, #7c3aed 100%)',
  iridescent_nebula: 'linear-gradient(135deg, #0f0722 0%, #7c3aed 48%, #0284c7 100%)',
  midnight_noir: 'linear-gradient(135deg, #090a0f 0%, #2563eb 52%, #ea580c 100%)',
};

const FALLBACK_OPTIONS: FacelessOptions = {
  available: true,
  tts_primary: 'edge-tts',
  tts_fallback: 'espeak-ng',
  nvenc: true,
  default_visual_mode: 'ai_scenes',
  visual_modes: [
    {
      id: 'ai_scenes',
      label: 'AI Scenes (Fast)',
      engine: 'sdxl-turbo',
      description: 'Local SDXL-Turbo scene artwork with smooth Ken Burns camera motion & crossfades.',
      speed_badge: '~35s · SDXL-Turbo',
      available: true,
    },
    {
      id: 'ai_motion',
      label: 'AI Motion Video (LTX)',
      engine: 'ltx-video-0.9.5',
      description: 'Local LTX-Video 2B animated video clips per scene stitched with crossfades.',
      speed_badge: '~4m · LTX-Video 2B',
      available: true,
    },
  ],
  themes: [
    {
      id: 'electric_cyber',
      label: 'Electric Horizon',
      description: 'Electric blue plasma waves, kinetic grid, and violet bloom.',
      accent_hex: '#38BDF8',
      orb_a: [56, 189, 248],
      orb_b: [168, 85, 247],
    },
    {
      id: 'fiery_pulse',
      label: 'Fiery Pulse',
      description: 'Fiery orange light streaks, violet halo, and rising embers.',
      accent_hex: '#FF6B2B',
      orb_a: [255, 107, 43],
      orb_b: [168, 85, 247],
    },
    {
      id: 'iridescent_nebula',
      label: 'Iridescent Nebula',
      description: 'Iridescent violet nebula with electric blue starlight.',
      accent_hex: '#A855F7',
      orb_a: [168, 85, 247],
      orb_b: [56, 189, 248],
    },
    {
      id: 'midnight_noir',
      label: 'Midnight Editorial',
      description: 'Obsidian slate with crisp blue-orange rim lighting.',
      accent_hex: '#38BDF8',
      orb_a: [59, 130, 246],
      orb_b: [255, 107, 43],
    },
  ],
  voices: [
    { id: 'en-US-AndrewNeural', label: 'Andrew (US · Warm Narrator)', gender: 'Male', locale: 'en-US' },
    { id: 'en-US-AvaNeural', label: 'Ava (US · Crisp Modern)', gender: 'Female', locale: 'en-US' },
    { id: 'en-US-ChristopherNeural', label: 'Christopher (US · Documentary)', gender: 'Male', locale: 'en-US' },
    { id: 'en-US-EmmaNeural', label: 'Emma (US · Conversational)', gender: 'Female', locale: 'en-US' },
    { id: 'en-US-BrianNeural', label: 'Brian (US · Confident Tech)', gender: 'Male', locale: 'en-US' },
    { id: 'en-GB-OliverNeural', label: 'Oliver (UK · Editorial)', gender: 'Male', locale: 'en-GB' },
    { id: 'en-GB-HollieNeural', label: 'Hollie (UK · Studio)', gender: 'Female', locale: 'en-GB' },
  ],
  caption_styles: [
    'karaoke', 'pop', 'bounce', 'box-highlight', 'bold', 'clean',
    'neon-glow', 'cinema', 'viral-punch', 'glass-pill',
    'editorial-serif', 'retro-vhs', 'brutalist', 'underline-accent',
  ],
  highlight_colors: [
    { id: '#38BDF8', label: 'Electric Blue' },
    { id: '#FF6B2B', label: 'Fiery Orange' },
    { id: '#A855F7', label: 'Iridescent Violet' },
  ],
  aspect_ratios: [
    { id: '9:16', width: 1080, height: 1920 },
    { id: '16:9', width: 1920, height: 1080 },
    { id: '1:1', width: 1080, height: 1080 },
  ],
};

function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function FacelessView({
  offline,
  initialScript = '',
  initialBrief = '',
  onNotify,
}: {
  offline: boolean;
  initialScript?: string;
  /** A plain description from Home; the local AI model turns it into a hook and script to review. */
  initialBrief?: string;
  onNotify: (message: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [options, setOptions] = useState<FacelessOptions>(FALLBACK_OPTIONS);
  const [jobs, setJobs] = useState<FacelessJob[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hook, setHook] = useState('');
  const [script, setScript] = useState(initialScript);
  const [theme, setTheme] = useState('electric_cyber');
  const [voice, setVoice] = useState('en-US-AndrewNeural');
  const [captionStyle, setCaptionStyle] = useState('karaoke');
  const [captionsEnabled, setCaptionsEnabled] = useState(true);
  const [highlightColor, setHighlightColor] = useState('#38BDF8');
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '16:9' | '1:1'>('9:16');
  const [ambientMusic, setAmbientMusic] = useState(true);
  const [visualMode, setVisualMode] = useState<FacelessVisualModeId>('ai_scenes');
  const [renderEngine, setRenderEngine] = useState<RenderEngineId>('ffmpeg');
  const [renderTemplate, setRenderTemplate] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [savingVideo, setSavingVideo] = useState(false);
  const [error, setError] = useState('');
  const pollRef = useRef<number | null>(null);
  const [drafting, setDrafting] = useState('');
  const [draftNote, setDraftNote] = useState('');
  const [draftId, setDraftId] = useState<string | null>(null);
  const briefStarted = useRef(false);

  const selectedJob = useMemo(
    () => jobs.find((j) => j.id === selectedId) ?? jobs[0] ?? null,
    [jobs, selectedId],
  );

  const wordCount = useMemo(() => {
    const combined = `${hook} ${script}`.trim();
    return combined ? combined.split(/\s+/).length : 0;
  }, [hook, script]);

  const estSeconds = useMemo(() => Math.max(2, Math.round(wordCount / 2.6)), [wordCount]);

  const loadJobs = useCallback(async () => {
    if (offline) return;
    try {
      const list = await api.listFacelessJobs();
      setJobs(list);
      setSelectedId((prev) => prev || (list[0]?.id ?? null));
    } catch {
      // Keep UI usable when backend isn't reachable yet
    }
  }, [offline]);

  useEffect(() => {
    if (offline) return;
    void api.getFacelessOptions().then((opts) => {
      if (opts?.themes?.length) setOptions(opts);
    }).catch(() => {});
    void loadJobs();
  }, [offline, loadJobs]);

  const showDraft = useCallback(
    (draft: ScriptDraft | null, failure?: string) => {
      setDrafting('');
      setDraftId(null);
      if (draft?.status === 'done' && draft.result) {
        setHook(draft.result.hook.slice(0, 180));
        setScript(draft.result.script);
        setDraftNote(`Written by ${draft.model || 'the local AI model'} from your description. Read it through and change anything before you make the video.`);
        onNotify('Your script is ready to review.', 'success');
        return;
      }
      const brief = initialBrief.trim();
      setScript((current) => current || brief);
      setDraftNote(`${draft?.error || failure || 'The script could not be written.'} Your description is in the script box: edit it into the words you want spoken.`);
    },
    [initialBrief, onNotify],
  );
  // The poller reads the latest showDraft without restarting when the parent re-renders.
  const showDraftRef = useRef(showDraft);
  showDraftRef.current = showDraft;

  // Start writing a script once for a description handed over from Home or Trend research.
  useEffect(() => {
    const brief = initialBrief.trim();
    if (!brief || offline || briefStarted.current) return;
    briefStarted.current = true;
    setDrafting(brief);
    setDraftNote('');
    api
      .startScriptDraft(brief)
      .then((draft) => (draft.status === 'working' ? setDraftId(draft.id) : showDraft(draft)))
      .catch((e) => showDraft(null, e instanceof Error ? e.message : undefined));
  }, [initialBrief, offline, showDraft]);

  // Follow the draft until the model answers; safe to stop and start again.
  useEffect(() => {
    if (!draftId) return;
    let stopped = false;
    let timer = 0;
    const tick = async () => {
      try {
        const draft = await api.getScriptDraft(draftId);
        if (stopped) return;
        if (draft.status === 'working') timer = window.setTimeout(tick, 2000);
        else showDraftRef.current(draft);
      } catch (e) {
        if (!stopped) showDraftRef.current(null, e instanceof Error ? e.message : undefined);
      }
    };
    timer = window.setTimeout(tick, 2000);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [draftId]);

  useEffect(() => {
    const hasActive = jobs.some((j) => j.status === 'queued' || j.status === 'processing');
    if (!hasActive || offline) {
      if (pollRef.current !== null) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }
      return;
    }
    if (pollRef.current !== null) return;
    pollRef.current = window.setInterval(() => {
      void loadJobs();
    }, 1200);
    return () => {
      if (pollRef.current !== null) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
  }, [jobs, offline, loadJobs]);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (offline) {
      setError('Local CLIPEX backend is offline. Start the server and try again.');
      return;
    }
    const cleanScript = script.trim();
    const cleanHook = hook.trim();
    if ((cleanScript || cleanHook).length < 8) {
      setError('Type a hook or short script (at least 8 characters) to generate your video.');
      return;
    }
    setSubmitting(true);
    try {
      const created = await api.createFacelessJob({
        hook: cleanHook,
        script: cleanScript || cleanHook,
        theme,
        voice,
        caption_style: captionsEnabled ? captionStyle : 'none',
        captions_enabled: captionsEnabled,
        highlight_color: highlightColor,
        aspect_ratio: aspectRatio,
        ambient_music: ambientMusic,
        visual_mode: visualMode,
        engine: renderEngine,
        template: renderEngine === 'ffmpeg' ? '' : renderTemplate,
      });
      setJobs((prev) => [created, ...prev.filter((j) => j.id !== created.id)]);
      setSelectedId(created.id);
      onNotify(visualMode === 'ai_motion' ? 'Faceless video queued — generating neural voiceover & LTX-Video motion scenes.' : 'Faceless video queued — generating neural voiceover & AI scene visuals.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not start faceless video generation.';
      setError(msg);
      onNotify(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      await api.deleteFacelessJob(id);
      setJobs((prev) => prev.filter((j) => j.id !== id));
      if (selectedId === id) setSelectedId(null);
      onNotify('Faceless video deleted.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  }

  function applyStarter(starter: (typeof STARTER_SCRIPTS)[number]) {
    setHook(starter.hook);
    setScript(starter.script);
    setTheme(starter.theme);
    const match = options.themes.find((t) => t.id === starter.theme);
    if (match) setHighlightColor(match.accent_hex);
    setError('');
  }

  const isRendering = selectedJob?.status === 'queued' || selectedJob?.status === 'processing';

  return (
    <div className="mx-auto max-w-[1220px] space-y-6 pb-12">
      {/* Header Banner */}
      <div className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-layer-1 p-6 sm:p-6">
        <div
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            background:
              'radial-gradient(600px circle at 12% 10%, rgba(56,189,248,0.28), transparent 60%), radial-gradient(520px circle at 88% 20%, rgba(168,85,247,0.28), transparent 60%), radial-gradient(480px circle at 58% 100%, rgba(255,107,43,0.22), transparent 65%)',
          }}
        />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-sky-400/35 bg-gradient-to-br from-sky-500/20 via-violet-500/20 to-orange-500/20 text-sky-300">
              <Clapperboard className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
                  Generate Faceless Video
                </h1>
                <span className="rounded-full border border-violet-400/35 bg-violet-500/15 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-violet-200">
                  No link needed
                </span>
              </div>
              <p className="mt-1 text-sm text-zinc-300">
                Paste a script or structured prompt to render a faceless MP4 with neural voiceover, local AI scene visuals (SDXL-Turbo or LTX-Video), and word-synced captions.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)]">
        {/* Left: Script & Style Controls */}
        <form
          onSubmit={(e) => void handleGenerate(e)}
          className="space-y-6 rounded-[24px] border border-white/[0.08] bg-layer-1 p-6 sm:p-6"
        >
          {/* Starter Scripts */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              Quick scripts
            </span>
            {STARTER_SCRIPTS.map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => applyStarter(s)}
                className="rounded-full border border-white/[0.1] bg-layer-2 px-3 py-1 text-[11.5px] font-medium text-zinc-200 transition-colors hover:border-sky-400/50 hover:text-sky-200"
              >
                <Wand2 className="mr-1 inline h-3 w-3 text-violet-300" />
                {s.label}
              </button>
            ))}
          </div>

          {drafting ? (
            <div role="status" className="flex items-start gap-3 rounded-xl border border-violet-400/30 bg-violet-500/10 px-4 py-3 text-xs text-violet-100">
              <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" />
              <div>
                <p className="font-semibold">Writing a script from your description…</p>
                <p className="mt-0.5 text-violet-200/80">“{drafting.slice(0, 140)}” · The first run after the PC starts can take a few minutes while the AI model loads.</p>
              </div>
            </div>
          ) : draftNote ? (
            <p className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-[11px] text-zinc-300">{draftNote}</p>
          ) : null}

          {/* Hook Input */}
          <div className="space-y-1.5">
            <label className="flex items-center justify-between text-xs font-medium text-zinc-200">
              <span>Opening Hook <span className="text-zinc-500">(optional badge + first spoken line)</span></span>
              <span className="font-mono text-[10px] text-zinc-500">{hook.length}/180</span>
            </label>
            <input
              type="text"
              maxLength={180}
              value={hook}
              onChange={(e) => setHook(e.target.value)}
              placeholder="e.g. Most creators lose 70% of viewers in the first two seconds."
              className="w-full rounded-xl border border-white/[0.09] bg-layer-2 px-4 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none transition-colors focus:border-sky-400/60"
            />
          </div>

          {/* Script Textarea */}
          <div className="space-y-1.5">
            <label className="flex items-center justify-between text-xs font-medium text-zinc-200">
              <span>Script</span>
              <span className="font-mono text-[10px] text-zinc-400">
                {wordCount} words · ~{estSeconds}s · {script.length}/2400
              </span>
            </label>
            <textarea
              rows={5}
              maxLength={4000}
              value={script}
              onChange={(e) => setScript(e.target.value)}
              placeholder="Write what the narrator should say. Each sentence becomes a synced visual beat with dynamic captions — no face on screen."
              className="w-full resize-y rounded-xl border border-white/[0.09] bg-layer-2 px-4 py-3 text-sm leading-relaxed text-white placeholder:text-zinc-500 outline-none transition-colors focus:border-violet-400/60"
            />
          </div>

          {/* Visual Themes */}
          <div className="space-y-2">
            <span className="text-xs font-medium text-zinc-200">Visual Theme</span>
            <div className="grid grid-cols-2 gap-2">
              {options.themes.map((t) => {
                const active = theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setTheme(t.id);
                      setHighlightColor(t.accent_hex);
                    }}
                    className={`group flex items-center gap-2 rounded-xl border p-3 text-left transition-all ${
                      active
                        ? 'border-sky-400/65 bg-sky-500/10'
                        : 'border-white/[0.08] bg-layer-2 hover:border-white/20'
                    }`}
                  >
                    <span
                      className="h-10 w-10 shrink-0 rounded-lg border border-white/15 shadow-inner"
                      style={{ background: THEME_GRADIENTS[t.id] || THEME_GRADIENTS.electric_cyber }}
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-semibold text-white">{t.label}</span>
                      <span className="block truncate text-[10.5px] text-zinc-400">{t.description}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Voice + Aspect Ratio */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="flex items-center gap-2 text-xs font-medium text-zinc-200">
                <Volume2 className="h-3.5 w-3.5 text-sky-300" />
                Voiceover
              </label>
              <select
                value={voice}
                onChange={(e) => setVoice(e.target.value)}
                className="w-full rounded-xl border border-white/[0.09] bg-layer-2 px-3 py-2.5 text-xs font-medium text-white outline-none focus:border-sky-400/60"
              >
                {options.voices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-zinc-200">Aspect Ratio</span>
              <div className="grid grid-cols-3 gap-2">
                {options.aspect_ratios.map((ar) => {
                  const active = aspectRatio === ar.id;
                  return (
                    <button
                      key={ar.id}
                      type="button"
                      onClick={() => setAspectRatio(ar.id)}
                      className={`rounded-xl border py-2 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-orange-400/65 bg-orange-500/15 text-orange-100'
                          : 'border-white/[0.08] bg-layer-2 text-zinc-300 hover:border-white/20'
                      }`}
                    >
                      {ar.id}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Visual Mode Toggle */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="block text-xs font-medium text-zinc-200">Visual Engine</span>
              <span className="font-mono text-[10px] text-zinc-400">100% Local CUDA GPU</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {(options.visual_modes && options.visual_modes.length > 0
                ? options.visual_modes
                : FALLBACK_OPTIONS.visual_modes!
              ).map((vm) => {
                const active = visualMode === vm.id;
                const disabled = !vm.available;
                return (
                  <button
                    key={vm.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => setVisualMode(vm.id)}
                    className={`rounded-xl border px-4 py-2.5 text-left transition-colors ${
                      active
                        ? 'border-sky-400/70 bg-sky-500/15 text-white'
                        : 'border-white/[0.08] bg-layer-2 text-zinc-300 hover:border-white/20'
                    } ${disabled ? 'cursor-not-allowed opacity-45' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">{vm.label}</span>
                      <span className="rounded-md border border-white/10 bg-black/30 px-1.5 py-0.5 font-mono text-[10px] text-sky-200">
                        {vm.speed_badge}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-zinc-400">{vm.description}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Pluggable Render Engine (FFmpeg / Remotion / HyperFrames) */}
          {(() => {
            const engineMap = options.render_engines?.engines;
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
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="block text-xs font-medium text-zinc-200">Render Engine</span>
                  <span className="font-mono text-[10px] text-zinc-400">FFmpeg default &amp; final muxer</span>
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
                            : 'border-white/[0.08] bg-layer-2 text-zinc-300 hover:border-white/20'
                        }`}
                      >
                        {eng.label}
                      </button>
                    );
                  })}
                </div>
                {renderEngine !== 'ffmpeg' && templates.length > 0 && (
                  <div className="space-y-1">
                    <span className="block text-[11px] font-medium text-zinc-400">Motion Template</span>
                    <div className="flex flex-wrap gap-2">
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
                                : 'border-white/[0.08] bg-layer-2 text-zinc-300 hover:border-white/20'
                            }`}
                          >
                            {tpl.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Captions Toggle */}
          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/[0.08] bg-layer-2 px-4 py-2.5">
            <span className="flex items-center gap-2 text-xs font-medium text-zinc-200">
              Burn word-by-word captions onto video
            </span>
            <input
              type="checkbox"
              checked={captionsEnabled}
              onChange={(e) => setCaptionsEnabled(e.target.checked)}
              className="h-4 w-4 accent-sky-400"
            />
          </label>

          {/* Caption Style + Highlight Color */}
          <div className={`grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] ${captionsEnabled ? '' : 'pointer-events-none opacity-45'}`}>
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-zinc-200">Caption Style</span>
              <div className="flex flex-wrap gap-2">
                {options.caption_styles.filter((style) => style !== 'none').map((style) => {
                  const active = captionStyle === style;
                  return (
                    <button
                      key={style}
                      type="button"
                      onClick={() => setCaptionStyle(style)}
                      className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium capitalize transition-colors ${
                        active
                          ? 'border-violet-400/70 bg-violet-500/20 text-violet-100'
                          : 'border-white/[0.08] bg-layer-2 text-zinc-300 hover:border-white/20'
                      }`}
                    >
                      {style}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-zinc-200">Accent Color</span>
              <div className="flex items-center gap-2">
                {options.highlight_colors.map((c) => {
                  const active = highlightColor.toUpperCase() === c.id.toUpperCase();
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setHighlightColor(c.id)}
                      title={c.label}
                      className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-all ${
                        active
                          ? 'border-white/50 bg-white/10 text-white'
                          : 'border-white/[0.08] bg-layer-2 text-zinc-400 hover:border-white/20'
                      }`}
                    >
                      <span
                        className="h-3.5 w-3.5 rounded-full"
                        style={{ backgroundColor: c.id }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Ambient Music Toggle */}
          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/[0.08] bg-layer-2 px-4 py-2.5">
            <span className="flex items-center gap-2 text-xs font-medium text-zinc-200">
              <Music2 className="h-4 w-4 text-violet-300" />
              Include subtle ambient synth bed underneath voiceover
            </span>
            <input
              type="checkbox"
              checked={ambientMusic}
              onChange={(e) => setAmbientMusic(e.target.checked)}
              className="h-4 w-4 accent-sky-400"
            />
          </label>

          {error ? (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 text-xs text-rose-200">
              {error}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={submitting || offline}
            className="studio-cta flex w-full items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-bold text-white shadow-lg transition-transform active:scale-[0.99] disabled:opacity-55"
            style={{
              background: 'linear-gradient(90deg, #2563eb 0%, #7c3aed 50%, #ff6b2b 100%)',
            }}
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Queueing generation…
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Generate Faceless Video
              </>
            )}
          </button>
        </form>

        {/* Right: Live Preview + Recent Outputs */}
        <div className="space-y-6">
          <div className="rounded-[24px] border border-white/[0.08] bg-layer-1 p-6">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Preview & Export</h2>
              {selectedJob?.status === 'complete' && selectedJob.has_output ? (
                <button
                  type="button"
                  disabled={savingVideo}
                  onClick={async () => {
                    if (!selectedJob) return;
                    setSavingVideo(true);
                    try {
                      const outcome = await shareOrSaveMediaUrl(
                        api.facelessMediaUrl(selectedJob.id, 'video', true),
                        `clipper-faceless-${selectedJob.id.slice(0, 8)}.mp4`,
                        selectedJob.hook || 'CLIPEX Faceless Video',
                      );
                      if (outcome === 'shared') {
                        onNotify('Opened iPhone Share Sheet — tap Save Video to add to Photos.', 'success');
                      } else if (outcome === 'downloaded') {
                        onNotify('Downloading faceless MP4…', 'success');
                      }
                    } finally {
                      setSavingVideo(false);
                    }
                  }}
                  className="inline-flex min-h-[40px] sm:min-h-0 items-center gap-2 rounded-xl sm:rounded-lg border border-sky-400/40 bg-sky-500/15 px-4 py-2 sm:px-3 sm:py-1.5 text-xs font-semibold text-sky-100 transition-colors hover:bg-sky-500/25 disabled:opacity-60"
                >
                  {savingVideo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                  {savingVideo ? 'Preparing…' : 'Save / Download MP4'}
                </button>
              ) : null}
            </div>

            {selectedJob ? (
              isRendering ? (
                <div className="space-y-4 rounded-2xl border border-violet-400/30 bg-layer-2 p-6 text-center">
                  <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-sky-400/35 bg-sky-500/15">
                    <Loader2 className="h-6 w-6 animate-spin text-sky-300" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white capitalize">
                      {selectedJob.stage.replace(/_/g, ' ')} — {selectedJob.progress}%
                    </p>
                    <p className="mt-1 text-xs text-zinc-400">{selectedJob.message}</p>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.max(6, selectedJob.progress)}%`,
                        background: 'linear-gradient(90deg, #38bdf8 0%, #a855f7 55%, #ff6b2b 100%)',
                      }}
                    />
                  </div>
                </div>
              ) : selectedJob.status === 'failed' ? (
                <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-6 text-xs text-rose-200">
                  <p className="font-semibold text-rose-100">Generation failed</p>
                  <p className="mt-1">{selectedJob.error || 'Unknown rendering error'}</p>
                </div>
              ) : selectedJob.has_output ? (
                <div className="space-y-3">
                  <div className="overflow-hidden rounded-2xl border border-white/[0.1] bg-black">
                    <video
                      key={selectedJob.id}
                      src={api.facelessMediaUrl(selectedJob.id, 'video')}
                      poster={selectedJob.has_poster ? api.facelessMediaUrl(selectedJob.id, 'poster') : undefined}
                      controls
                      playsInline
                      className={`mx-auto w-full object-contain ${
                        selectedJob.aspect_ratio === '9:16' ? 'max-h-[460px]' : 'max-h-[340px]'
                      }`}
                    />
                  </div>
                  <div className="flex flex-wrap gap-2 font-mono text-[10.5px]">
                    <span className="rounded-md border border-sky-400/25 bg-sky-500/10 px-2 py-0.5 text-sky-200">
                      {selectedJob.width}×{selectedJob.height}
                    </span>
                    <span className="rounded-md border border-violet-400/25 bg-violet-500/10 px-2 py-0.5 text-violet-200">
                      {selectedJob.duration_s?.toFixed(1)}s
                    </span>
                    <span className="rounded-md border border-orange-400/25 bg-orange-500/10 px-2 py-0.5 text-orange-200">
                      {selectedJob.encoder || 'h264'}
                    </span>
                    <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-zinc-300">
                      {formatBytes(selectedJob.file_size)}
                    </span>
                    {selectedJob.tts_engine ? (
                      <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-zinc-300">
                        {selectedJob.tts_engine}
                      </span>
                    ) : null}
                  </div>
                </div>
              ) : null
            ) : (
              <div className="grid min-h-[260px] place-items-center rounded-2xl border border-dashed border-white/[0.12] bg-layer-2 p-6 text-center">
                <div className="space-y-2">
                  <Clapperboard className="mx-auto h-8 w-8 text-violet-300/70" />
                  <p className="text-sm font-medium text-zinc-200">Your faceless video will appear here</p>
                  <p className="text-xs text-zinc-400">
                    Pick a starter script or write your own, then hit Generate.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Recent History */}
          {jobs.length > 0 ? (
            <div className="rounded-[24px] border border-white/[0.08] bg-layer-1 p-6 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Recent Faceless Videos ({jobs.length})
              </h3>
              <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                {jobs.map((job) => {
                  const active = selectedJob?.id === job.id;
                  return (
                    <div
                      key={job.id}
                      onClick={() => setSelectedId(job.id)}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border p-3 transition-colors ${
                        active
                          ? 'border-sky-400/50 bg-sky-500/10'
                          : 'border-white/[0.07] bg-layer-2 hover:border-white/20'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-white">
                          {job.hook || job.script}
                        </p>
                        <p className="mt-0.5 font-mono text-[10px] text-zinc-400">
                          {job.aspect_ratio} · {job.caption_style} · {job.status}
                          {job.duration_s ? ` · ${job.duration_s.toFixed(1)}s` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDelete(job.id);
                        }}
                        className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-zinc-400 hover:bg-rose-500/15 hover:text-rose-300"
                        title="Delete"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
