'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  GitBranch,
  Play,
  Sliders,
  Sparkles,
  Workflow,
} from 'lucide-react';
import { VIDEOS } from '../../lib/catalog';
import { NICHE_PRESETS, PIPELINE_STAGES, REVISION_STEPS } from '../../lib/aiProducerData';
import { FeatureVideo } from '../features/FeatureVideo';

function PipelineBand({ i, e, o }: { i: string; e: string; o: string }) {
  return (
    <section className="rounded-3xl border border-white/[0.14] bg-[#09090b] p-6 sm:p-8">
      <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-500">3-stage local pipeline</p>
      <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        <div className="rounded-2xl border border-white/[0.07] bg-black p-4">
          <p className="font-mono uppercase text-[10px] text-zinc-500">01 · What goes in</p>
          <p className="mt-1.5 text-zinc-200 leading-relaxed">{i}</p>
        </div>
        <div className="rounded-2xl border border-white/[0.07] bg-black p-4">
          <p className="font-mono uppercase text-[10px] text-cyan-300">02 · What CLIPEX runs locally</p>
          <p className="mt-1.5 text-zinc-200 leading-relaxed">{e}</p>
        </div>
        <div className="rounded-2xl border border-white/[0.07] bg-black p-4">
          <p className="font-mono uppercase text-[10px] text-zinc-500">03 · What you export</p>
          <p className="mt-1.5 text-zinc-200 leading-relaxed">{o}</p>
        </div>
      </div>
    </section>
  );
}

/* 1. /ai-producer/how-it-works */
export function HowItWorksView() {
  const [stageIdx, setStageIdx] = useState(0);
  const active = PIPELINE_STAGES[stageIdx];

  return (
    <div className="space-y-12">
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-4">
          <span className="inline-flex items-center gap-2 rounded-full border border-violet-400/30 bg-violet-400/10 px-3 py-1 text-[11px] font-mono uppercase tracking-[0.14em] text-violet-300">
            <Workflow className="w-3.5 h-3.5" /> Ready · 7-Stage Local Pipeline
          </span>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white">
            How CLIPEX AI Producer edits raw video locally
          </h1>
          <p className="text-base text-zinc-400 leading-relaxed">
            Click any stage below to see how CLIPEX transforms raw recordings into finished, captioned clips.
          </p>
        </div>
        <div className="lg:col-span-5">
          <FeatureVideo media={VIDEOS.featBroll} aspect="video" label="Local Pipeline" specBadge="7 Stages · FastAPI" />
        </div>
      </section>

      <section className="rounded-3xl border border-white/[0.14] bg-[#09090b] p-6 sm:p-8 space-y-6">
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {PIPELINE_STAGES.map((st, idx) => (
            <button
              key={st.num}
              type="button"
              onClick={() => setStageIdx(idx)}
              className={
                'rounded-xl border p-3 text-left transition-colors ' +
                (idx === stageIdx
                  ? 'border-cyan-400/60 bg-cyan-400/10 text-white'
                  : 'border-white/[0.13] bg-black text-zinc-400 hover:border-white/25 hover:text-white')
              }
            >
              <span className="block text-[10px] font-mono text-cyan-300">{st.num}</span>
              <span className="mt-1 block text-xs font-semibold leading-snug">{st.name}</span>
            </button>
          ))}
        </div>

        <div className="rounded-2xl border border-white/[0.13] bg-black p-6 space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
            <span
              className={
                'rounded-full px-2.5 py-0.5 border text-[10px] uppercase ' +
                (active.status === 'Ready'
                  ? 'border-violet-400/30 bg-violet-400/10 text-violet-300'
                  : 'border-sky-400/30 bg-sky-400/10 text-sky-300')
              }
            >
              {active.status}
            </span>
            <span className="text-cyan-300">{active.module}</span>
            <span className="text-zinc-600">·</span>
            <span className="text-zinc-300">{active.endpoint}</span>
          </div>
          <h2 className="text-xl font-bold text-white">
            Stage {active.num}: {active.name}
          </h2>
          <p className="text-sm text-zinc-300 leading-relaxed">{active.detail}</p>
        </div>
      </section>

      <PipelineBand
        i="Local MP4/MOV/MKV/WebM file (up to 4 GiB default) or SSRF-guarded public URL."
        e="Faster-Whisper timestamps → OpenCV speaker tracking → lexical/Ollama scoring → libass burn-in."
        o="Rendered MP4 up to 4K, immutable SQLite revision, batch ZIP, and FCPXML 1.9 timeline."
      />
    </div>
  );
}

/* 2. /ai-producer/presets */
export function PresetsView() {
  const router = useRouter();
  const [nicheId, setNicheId] = useState(NICHE_PRESETS[0].id);
  const [aspect, setAspect] = useState<'9:16' | '1:1' | '16:9'>('9:16');
  const [captionTheme, setCaptionTheme] = useState<'karaoke' | 'clean' | 'bold'>('bold');
  const [silenceCut, setSilenceCut] = useState(true);
  const [brandKit, setBrandKit] = useState(true);
  const [copied, setCopied] = useState(false);

  const active = NICHE_PRESETS.find((n) => n.id === nicheId) ?? NICHE_PRESETS[0];

  const jsonSpec = JSON.stringify(
    {
      preset: active.id,
      niche: active.name,
      ratio: aspect,
      caption_style: captionTheme,
      silence_trim: silenceCut,
      apply_brand_kit: brandKit,
      auto_edit: true,
    },
    null,
    2
  );

  async function copySpec() {
    try {
      await navigator.clipboard.writeText(jsonSpec);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  function launchPreset() {
    try {
      sessionStorage.setItem(
        'clipper_pending_import',
        JSON.stringify({
          url: '',
          target_length: 45,
          query: active.name,
          auto_edit: true,
          preset: active.id,
          ratio: aspect,
          caption_style: captionTheme,
        })
      );
    } catch {
      // ignore
    }
    router.push('/studio');
  }

  return (
    <div className="space-y-12">
      <section className="max-w-3xl space-y-4">
        <span className="inline-flex items-center gap-2 rounded-full border border-violet-400/30 bg-violet-400/10 px-3 py-1 text-[11px] font-mono uppercase tracking-[0.14em] text-violet-300">
          <Sliders className="w-3.5 h-3.5" /> Ready · Style Presets Configurator
        </span>
        <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white">
          7 niche style presets &amp; live JSON edit spec
        </h1>
        <p className="text-base text-zinc-400">
          Select a niche, tune aspect ratio, libass caption theme, silence cut, and Brand Kit defaults, then copy the JSON spec or launch directly in CLIPEX Studio.
        </p>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 rounded-3xl border border-white/[0.14] bg-[#09090b] p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap gap-2">
            {NICHE_PRESETS.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  setNicheId(n.id);
                  setAspect(n.aspect);
                  setCaptionTheme(n.captionStyle);
                }}
                className={
                  'px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors ' +
                  (n.id === nicheId ? 'bg-white text-black border-white' : 'bg-black text-zinc-300 border-white/10 hover:border-white/30')
                }
              >
                {n.name}
              </button>
            ))}
          </div>

          <FeatureVideo
            media={active.media}
            aspect="video"
            label={active.name}
            specBadge={aspect + ' · ' + captionTheme}
            objectClass={active.portrait ? 'object-top' : undefined}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <label className="block space-y-1.5">
              <span className="text-zinc-400">Aspect ratio</span>
              <select
                value={aspect}
                onChange={(e) => setAspect(e.target.value as '9:16' | '1:1' | '16:9')}
                className="w-full rounded-xl border border-white/15 bg-black px-3 py-2 text-white"
              >
                <option value="9:16">9:16 Vertical</option>
                <option value="1:1">1:1 Square</option>
                <option value="16:9">16:9 Widescreen</option>
              </select>
            </label>
            <label className="block space-y-1.5">
              <span className="text-zinc-400">libass caption theme</span>
              <select
                value={captionTheme}
                onChange={(e) => setCaptionTheme(e.target.value as 'karaoke' | 'clean' | 'bold')}
                className="w-full rounded-xl border border-white/15 bg-black px-3 py-2 text-white"
              >
                <option value="karaoke">karaoke (active word)</option>
                <option value="clean">clean (minimal)</option>
                <option value="bold">bold (high contrast)</option>
              </select>
            </label>
          </div>

          <div className="flex flex-wrap gap-5 text-xs text-zinc-300">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={silenceCut} onChange={(e) => setSilenceCut(e.target.checked)} />
              Silence &amp; filler cut (audio_ops.py)
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={brandKit} onChange={(e) => setBrandKit(e.target.checked)} />
              Apply saved Brand Kit logo &amp; music
            </label>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-3xl border border-white/[0.14] bg-[#09090b] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-cyan-300">Live JSON Edit Spec</span>
            <button
              type="button"
              onClick={copySpec}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.05] px-3 py-1 text-xs text-white"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-cyan-300" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy JSON'}
            </button>
          </div>
          <pre className="rounded-2xl border border-white/[0.13] bg-black p-4 text-xs font-mono text-cyan-300 overflow-x-auto">
            {jsonSpec}
          </pre>
          <button
            type="button"
            onClick={launchPreset}
            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-white text-black py-3 text-sm font-semibold hover:bg-zinc-200 transition-colors"
          >
            <Play className="w-4 h-4" /> Launch in Studio
          </button>
        </div>
      </section>

      <PipelineBand
        i="Chosen niche preset JSON + raw talking-head or podcast video."
        e="PUT /api/brand-kit + OpenCV crop + libass karaoke/clean/bold burn-in."
        o="Styled 9:16, 1:1, or 16:9 MP4 saved as an immutable SQLite revision."
      />
    </div>
  );
}

/* 3. /ai-producer/revisions */
export function RevisionsView() {
  const [selectedVer, setSelectedVer] = useState<'v1' | 'v2'>('v2');

  return (
    <div className="space-y-12">
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-violet-400/30 bg-violet-400/10 px-3 py-1 text-[11px] font-mono uppercase text-violet-300">
              <GitBranch className="w-3.5 h-3.5" /> Ready · Immutable SQLite Revisions
            </span>
            <span className="rounded-full border border-violet-400/30 bg-violet-400/10 px-2.5 py-1 text-[11px] font-mono text-violet-300">
              POST .../comments/apply: Ready
            </span>
          </div>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white">
            Iterate safely with versioned Studio revisions
          </h1>
          <p className="text-base text-zinc-400 leading-relaxed">
            Every render via <code className="text-zinc-200">/clips/{'{i}'}/edits</code> or <code className="text-zinc-200">/timeline</code> writes a new immutable revision to SQLite (<code className="text-zinc-200">GET /projects/{'{id}'}/revisions</code>) alongside batch ZIP and FCPXML 1.9 export.
          </p>
        </div>
        <div className="lg:col-span-5">
          <FeatureVideo media={VIDEOS.solAgency} aspect="video" label={selectedVer.toUpperCase()} specBadge="SQLite · Immutable" />
        </div>
      </section>

      <section className="rounded-3xl border border-white/[0.14] bg-[#09090b] p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold text-white">Interactive revision diff preview</h2>
          <div className="flex gap-2">
            {(['v1', 'v2'] as const).map((ver) => (
              <button
                key={ver}
                type="button"
                onClick={() => setSelectedVer(ver)}
                className={
                  'px-4 py-1.5 rounded-full text-xs font-mono border ' +
                  (selectedVer === ver ? 'bg-white text-black border-white' : 'bg-black text-zinc-300 border-white/15')
                }
              >
                Inspect {ver}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono">
          <div className="rounded-2xl border border-white/[0.13] bg-black p-5 space-y-2">
            <p className="text-zinc-500 uppercase">Revision state ({selectedVer})</p>
            <p className="text-zinc-200">ratio: {selectedVer === 'v1' ? '"16:9"' : '"9:16"'}</p>
            <p className="text-zinc-200">caption_style: {selectedVer === 'v1' ? '"clean"' : '"karaoke"'}</p>
            <p className="text-zinc-200">silence_trim: {selectedVer === 'v1' ? 'false' : 'true (-14 LUFS)'}</p>
            <p className="text-cyan-300">segments: {selectedVer === 'v1' ? '1 full window' : '4 trimmed segments (Fade)'}</p>
          </div>
          <div className="rounded-2xl border border-white/[0.13] bg-black p-5 space-y-2">
            <p className="text-zinc-500 uppercase">Live vs. Planned Endpoints</p>
            {REVISION_STEPS.map((st) => (
              <p key={st.step} className="text-zinc-300 flex items-center justify-between gap-2">
                <span>{st.endpoint}</span>
                <span className={st.status === 'Ready' ? 'text-violet-300' : 'text-violet-300'}>{st.status}</span>
              </p>
            ))}
          </div>
        </div>
      </section>

      <PipelineBand
        i="Existing clip revision v1 + updated timestamps, transitions, or Brand Kit settings."
        e="editor.py renders v2 without overwriting v1 and remaps Faster-Whisper caption timings."
        o="Side-by-side v1/v2 MP4s, POST .../export-zip archive, or FCPXML 1.9 timeline."
      />
    </div>
  );
}

/* 4. /ai-producer/reference-style */
export function ReferenceStyleView() {
  const [tab, setTab] = useState<'pacing' | 'captions'>('pacing');

  return (
    <div className="space-y-12">
      <section className="max-w-3xl space-y-4">
        <span className="inline-flex items-center gap-2 rounded-full border border-violet-400/30 bg-violet-400/10 px-3 py-1 text-[11px] font-mono uppercase tracking-[0.14em] text-violet-300">
          <Sparkles className="w-3.5 h-3.5" /> Ready · Reference Style Extraction
        </span>
        <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white">
          Match a reference video’s pacing, cuts &amp; caption layout
        </h1>
        <p className="text-base text-zinc-400 leading-relaxed">
          <code className="text-zinc-200">POST /projects/{'{id}'}/reference-style</code> is <span className="text-violet-300">Ready</span>: it analyzes a reference clip with FFmpeg and OpenCV to extract cut cadence, aspect ratio, and loudness into a reusable style spec.
        </p>
      </section>

      <section className="rounded-3xl border border-white/[0.14] bg-[#09090b] p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            {(['pacing', 'captions'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={
                  'px-4 py-1.5 rounded-full text-xs font-medium border ' +
                  (tab === t ? 'bg-white text-black border-white' : 'bg-black text-zinc-300 border-white/15')
                }
              >
                {t === 'pacing' ? 'Cut Cadence & Aspect (Ready)' : 'Loudness & Style Spec (Ready)'}
              </button>
            ))}
          </div>
          <Link
            href="/ai-producer/presets"
            className="inline-flex items-center gap-1.5 rounded-full bg-white text-black px-4 py-2 text-xs font-semibold hover:bg-zinc-200"
          >
            Use live Style Presets today <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <FeatureVideo
            media={tab === 'pacing' ? VIDEOS.business : VIDEOS.solMarketer}
            aspect="video"
            label="Reference Sample"
            specBadge="POST .../reference-style"
          />
          <FeatureVideo
            media={tab === 'pacing' ? VIDEOS.female : VIDEOS.featPodcastDuo}
            aspect="video"
            label="Matched Output Preview"
            specBadge="FFmpeg + OpenCV · Ready"
          />
        </div>
      </section>

      <PipelineBand
        i="Reference MP4 + your raw talking-head recording via POST /projects/{'{id}'}/reference-style."
        e="FFmpeg + OpenCV cut-cadence, aspect-ratio, and loudness extraction into a reusable style JSON."
        o="Reusable local style JSON applied through editor.py and brandkit.py."
      />
    </div>
  );
}

/* 5. /ai-producer/api */
const AUTOMATION_CAPABILITIES = [
  {
    badge: 'Batch Production',
    title: 'Multi-Clip Auto-Production',
    desc: 'Turn long interviews, podcasts, and livestreams into ranked, captioned short-form batches automatically with your brand preset.',
  },
  {
    badge: 'Style Matching',
    title: 'Reference Style Extraction',
    desc: 'Analyze cut cadence, aspect ratio, and loudness from a reference clip and apply that signature rhythm across new edits.',
  },
  {
    badge: 'Revision Engine',
    title: 'Frame-Accurate Comment Apply',
    desc: 'Convert pinned frame and timeline review notes into clean, versioned clip revisions ready for MP4 or FCPXML 1.9 export.',
  },
  {
    badge: 'Agent Workflows',
    title: 'AI Agent & MCP Automation',
    desc: 'Connect workspace tools and autonomous editing workflows to trigger clipping, search transcripts, and export finished cuts.',
  },
] as const;

export function ProducerApiView() {
  return (
    <div className="space-y-12">
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-violet-400/30 bg-violet-500/15 px-3 py-1 text-[11px] font-mono uppercase text-violet-200">
              <Code2 className="w-3.5 h-3.5 text-blue-400" /> Producer Automation
            </span>
            <span className="rounded-full border border-blue-400/30 bg-blue-500/15 px-2.5 py-1 text-[11px] font-mono text-blue-200">
              Batch &amp; Agent Workflows
            </span>
          </div>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white">
            Producer Automation &amp; Workflows
          </h1>
          <p className="text-base text-zinc-400 leading-relaxed">
            Automate multi-clip batch production, match reference editing styles, apply pinned frame feedback into versioned cuts, and connect workspace agents to your CLIPEX pipeline.
          </p>
          <div className="pt-2 flex flex-wrap gap-3">
            <Link
              href="/studio"
              className="inline-flex items-center gap-2 rounded-full bg-white text-black px-5 py-2.5 text-sm font-semibold hover:bg-zinc-200 transition-colors"
            >
              Open in Studio <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/ai-producer#auto-edit-builder"
              className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-5 py-2.5 text-sm font-medium text-white hover:bg-white/10 transition-colors"
            >
              Configure Auto-Edit
            </Link>
          </div>
        </div>
        <div className="lg:col-span-5">
          <FeatureVideo media={VIDEOS.solBroadcast} aspect="video" label="Automated Pipeline" specBadge="Batch · Style · Revisions" />
        </div>
      </section>

      <section className="rounded-3xl border border-violet-400/20 bg-gradient-to-br from-[#0e0d18]/95 via-[#090910]/95 to-[#091224]/95 p-6 sm:p-8 space-y-6 shadow-[0_0_50px_rgba(124,58,237,0.12)]">
        <div className="space-y-1.5">
          <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-violet-300">
            Built for High-Volume Teams
          </p>
          <h2 className="text-2xl font-bold text-white">
            End-to-end automated clipping without manual busywork
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          {AUTOMATION_CAPABILITIES.map((item) => (
            <div
              key={item.title}
              className="rounded-2xl border border-white/[0.1] bg-white/[0.03] backdrop-blur-md p-5 space-y-2 hover:border-violet-400/35 transition-colors"
            >
              <span className="inline-block rounded-full border border-blue-400/30 bg-blue-500/15 px-2.5 py-0.5 font-mono text-[10px] uppercase text-blue-200">
                {item.badge}
              </span>
              <p className="text-sm font-semibold text-white">{item.title}</p>
              <p className="text-zinc-400 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <PipelineBand
        i="Upload raw footage or paste a direct downloadable video-file URL with your target prompt and niche preset."
        e="CLIPEX transcribes speech, tracks the active speaker, applies your Brand Kit, and burns word-timed captions."
        o="Ranked short-form clips with versioned revisions ready for MP4, ZIP, or FCPXML 1.9 export."
      />
    </div>
  );
}
