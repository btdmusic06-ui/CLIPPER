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
  Terminal,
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
          <p className="font-mono uppercase text-[10px] text-cyan-300">02 · What CLIPPER runs locally</p>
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
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-[11px] font-mono uppercase tracking-[0.14em] text-emerald-300">
            <Workflow className="w-3.5 h-3.5" /> Ready · 7-Stage Local Pipeline
          </span>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white">
            How CLIPPER AI Producer edits raw video locally
          </h1>
          <p className="text-base text-zinc-400 leading-relaxed">
            Click any stage below to inspect the exact Python module, FastAPI endpoint, and Ready/Partial status running on 127.0.0.1:8000.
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
                  ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300'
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
        <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-[11px] font-mono uppercase tracking-[0.14em] text-emerald-300">
          <Sliders className="w-3.5 h-3.5" /> Ready · Style Presets Configurator
        </span>
        <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white">
          7 niche style presets &amp; live JSON edit spec
        </h1>
        <p className="text-base text-zinc-400">
          Select a niche, tune aspect ratio, libass caption theme, silence cut, and Brand Kit defaults, then copy the JSON spec or launch directly in CLIPPER Studio.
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
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-[11px] font-mono uppercase text-emerald-300">
              <GitBranch className="w-3.5 h-3.5" /> Ready · Immutable SQLite Revisions
            </span>
            <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-[11px] font-mono text-emerald-300">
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
                <span className={st.status === 'Ready' ? 'text-emerald-300' : 'text-violet-300'}>{st.status}</span>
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
        <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-[11px] font-mono uppercase tracking-[0.14em] text-emerald-300">
          <Sparkles className="w-3.5 h-3.5" /> Ready · Reference Style Extraction
        </span>
        <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white">
          Match a reference video’s pacing, cuts &amp; caption layout
        </h1>
        <p className="text-base text-zinc-400 leading-relaxed">
          <code className="text-zinc-200">POST /projects/{'{id}'}/reference-style</code> is <span className="text-emerald-300">Ready</span>: it analyzes a reference clip with FFmpeg and OpenCV to extract cut cadence, aspect ratio, and loudness into a reusable style spec.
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
// Live POST /projects/{id}/produce + Bearer API key + 8-tool clipper-mcp
const PRODUCER_CODE = {
  cURL:
    'curl -X POST http://127.0.0.1:8000/projects/proj_01/produce \\\n  -H "Authorization: Bearer $CLIPPER_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d "{\\"max_clips\\":3,\\"ratio\\":\\"9:16\\",\\"caption_style\\":\\"pop\\"}"',
  TypeScript:
    'const fd = new FormData();\nfd.append("file", videoFile);\nfd.append("query", "key insight");\nfd.append("auto_edit", "true");\nconst res = await fetch("http://127.0.0.1:8000/projects", {\n  method: "POST",\n  credentials: "include",\n  body: fd,\n});\nconsole.log(await res.json());',
  Python:
    'import requests\nresp = requests.post(\n    "http://127.0.0.1:8000/projects",\n    files={"file": open("talking-head.mp4", "rb")},\n    data={"query": "key insight", "auto_edit": "true"},\n    cookies={"clipper_session": COOKIE},\n)\nprint(resp.json())',
  JSON:
    '{\n  "status": "ready",\n  "produce_endpoint": "POST /projects/{id}/produce",\n  "reference_style": "POST /projects/{id}/reference-style",\n  "comments_apply": "POST /projects/{id}/clips/{index}/comments/apply",\n  "mcp_server": "clipper-mcp (8 stdio JSON-RPC 2.0 tools)"\n}',
} as const;

export function ProducerApiView() {
  const [tab, setTab] = useState<keyof typeof PRODUCER_CODE>('cURL');

  return (
    <div className="space-y-12">
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-[11px] font-mono uppercase text-emerald-300">
              <Code2 className="w-3.5 h-3.5" /> Live (Localhost): auto_edit
            </span>
            <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-[11px] font-mono text-emerald-300">
              POST .../produce &amp; clipper-mcp: Ready
            </span>
          </div>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white">
            Producer API &amp; 8-Tool clipper-mcp
          </h1>
          <p className="text-base text-zinc-400 leading-relaxed">
            Run multi-clip batch production via <code className="text-zinc-200">POST /projects/{'{id}'}/produce</code>, extract reference styles via <code className="text-zinc-200">POST .../reference-style</code>, apply pinned comments via <code className="text-zinc-200">POST .../comments/apply</code>, or connect agents to the 8-tool stdio <code className="text-zinc-200">clipper-mcp</code> server with Bearer API keys.
          </p>
        </div>
        <div className="lg:col-span-5">
          <FeatureVideo media={VIDEOS.solBroadcast} aspect="video" label="Localhost API" specBadge="POST /projects · auto_edit" />
        </div>
      </section>

      <section className="rounded-3xl border border-white/[0.14] bg-[#09090b] p-6 sm:p-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <Terminal className="w-4 h-4 text-cyan-300" />
            auto_edit request examples
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(PRODUCER_CODE) as Array<keyof typeof PRODUCER_CODE>).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={
                  'px-3 py-1 rounded-full text-xs font-mono border ' +
                  (tab === k ? 'bg-white text-black border-white' : 'bg-black text-zinc-300 border-white/15')
                }
              >
                {k}
              </button>
            ))}
          </div>
        </div>
        <pre className="rounded-2xl border border-white/[0.13] bg-black p-5 text-xs font-mono text-cyan-300 overflow-x-auto leading-relaxed">
          {PRODUCER_CODE[tab]}
        </pre>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 text-xs">
          {[
            ['POST /projects (auto_edit=true)', 'Live (Localhost)', 'Ingests, scores, reframes, captions, and renders clip #1 locally.'],
            ['POST /projects/{id}/produce', 'Live (Ready)', 'Multi-clip producer plan & batch render with Ollama + deterministic local fallback.'],
            ['clipper-mcp (8 stdio tools)', 'Live (Ready)', 'JSON-RPC 2.0 server exposing list_projects, get_clips, search_catalog, produce_clips, render_edit, export_xml, generate_thumbnail, dub_clip.'],
          ].map(([name, st, desc]) => (
            <div key={name} className="rounded-2xl border border-white/[0.13] bg-black p-4 space-y-1.5">
              <span className={st.startsWith('Live') ? 'text-emerald-300 font-mono text-[10px]' : 'text-violet-300 font-mono text-[10px]'}>
                {st}
              </span>
              <p className="font-mono text-white">{name}</p>
              <p className="text-zinc-400 leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      <PipelineBand
        i="Multipart local file or public URL + auto_edit=true sent to http://127.0.0.1:8000/projects."
        e="FastAPI runs Faster-Whisper, OpenCV active-speaker crop, libass captions, and FFmpeg."
        o="JSON project payload with ranked clips, rendered MP4 revision, and FCPXML 1.9 route."
      />
    </div>
  );
}
