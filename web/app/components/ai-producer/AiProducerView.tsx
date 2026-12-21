'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Film,
  GitBranch,
  Layers,
  MessageSquare,
  Play,
  Sliders,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { VIDEOS } from '../../lib/catalog';
import {
  AI_PRODUCER_FAQS,
  HOW_IT_WORKS_CHIPS,
  NICHE_PRESETS,
  SOURCE_TABS,
} from '../../lib/aiProducerData';
import { DownloadButton } from '../DownloadButton';
import { FeatureVideo } from '../features/FeatureVideo';
import { ConnectAiApps } from './ConnectAiApps';

const HERO_CAROUSEL_CARDS = [
  { id: 'c1', media: VIDEOS.featCooking, label: 'Health & Fitness', spec: '9:16 · Karaoke', rot: 14, z: -20 },
  { id: 'c2', media: VIDEOS.solEcommerce, label: 'Ecommerce & DTC', spec: 'Brand Kit · B-Roll', rot: 8, z: -8 },
  { id: 'c3', media: VIDEOS.solAdvertiser, label: 'Paid Hook Cut', spec: 'NVENC · 1080×1920', rot: 2, z: 0 },
  { id: 'c4', media: VIDEOS.featDubbing, label: 'Talking Head', spec: 'OpenCV · Speaker', rot: -2, z: 0 },
  { id: 'c5', media: VIDEOS.v1, label: 'Coaches & Experts', spec: 'Bold libass', rot: -8, z: -8 },
  { id: 'c6', media: VIDEOS.v2, label: 'Creator Vertical', spec: 'FCPXML 1.9', rot: -14, z: -20 },
];

const REVISION_FOUR_STEPS = [
  {
    step: '01',
    status: 'Ready' as const,
    title: 'Comment on the frame',
    body: 'Pin frame-accurate notes or caption tweaks directly on the clip right inside CLIPPER Studio.',
    endpoint: 'Frame-accurate pinned notes',
  },
  {
    step: '02',
    status: 'Ready' as const,
    title: 'Comment on the timeline',
    body: 'Mark exact start/end ranges or pauses to cut across up to 20 timeline segments directly in CLIPPER Studio.',
    endpoint: '20-segment timeline editor',
  },
  {
    step: '03',
    status: 'Ready' as const,
    title: 'Apply comments to a revision',
    body: 'Turn pinned frame and timeline notes into a freshly rendered clip revision in a single click.',
    endpoint: 'One-click revision apply',
  },
  {
    step: '04',
    status: 'Ready' as const,
    title: 'Review the final version',
    body: 'Every Studio render saves as a versioned revision (v1, v2…) ready for MP4, ZIP, or FCPXML 1.9 export.',
    endpoint: 'Versioned v1 / v2 history',
  },
];

const ORBIT_THUMBS = [
  { id: 'o1', media: VIDEOS.solBroadcast, label: 'Broadcast', pos: 'top-4 left-6 sm:left-14' },
  { id: 'o2', media: VIDEOS.solAgency, label: 'Agency', pos: 'top-4 right-6 sm:right-14' },
  { id: 'o3', media: VIDEOS.solMarketer, label: 'Marketing', pos: 'bottom-6 left-8 sm:left-20' },
  { id: 'o4', media: VIDEOS.solRealEstate, label: 'Walkthrough', pos: 'bottom-6 right-8 sm:right-20' },
];

export function AiProducerView() {
  const router = useRouter();
  const [activeChipId, setActiveChipId] = useState(HOW_IT_WORKS_CHIPS[0].id);
  const [sourceTabId, setSourceTabId] = useState<'local' | 'url' | 'reference'>('local');
  const [nicheId, setNicheId] = useState(NICHE_PRESETS[1].id);
  const [revStepIdx, setRevStepIdx] = useState(1);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  // Interactive Auto-Edit Builder state
  const [builderMode, setBuilderMode] = useState<'url' | 'file'>('url');
  const [builderUrl, setBuilderUrl] = useState('');
  const [builderQuery, setBuilderQuery] = useState('strongest takeaway');
  const [builderPreset, setBuilderPreset] = useState(NICHE_PRESETS[0].id);
  const [builderRatio, setBuilderRatio] = useState<'9:16' | '1:1' | '16:9'>('9:16');
  const [builderLength, setBuilderLength] = useState<'30s' | '45s' | '60s'>('45s');

  const activeChip = HOW_IT_WORKS_CHIPS.find((c) => c.id === activeChipId) ?? HOW_IT_WORKS_CHIPS[0];
  const activeSource = SOURCE_TABS.find((t) => t.id === sourceTabId) ?? SOURCE_TABS[0];
  const activeNiche = NICHE_PRESETS.find((n) => n.id === nicheId) ?? NICHE_PRESETS[1];
  const activeRev = REVISION_FOUR_STEPS[revStepIdx] ?? REVISION_FOUR_STEPS[1];
  const selectedBuilderPreset = NICHE_PRESETS.find((n) => n.id === builderPreset) ?? NICHE_PRESETS[0];

  const targetSeconds = builderLength === '30s' ? 30 : builderLength === '60s' ? 60 : 45;
  const ratioLabel =
    builderRatio === '9:16' ? '9:16 Vertical' : builderRatio === '1:1' ? '1:1 Square' : '16:9 Landscape';

  function launchInStudio() {
    try {
      sessionStorage.setItem(
        'clipper_pending_import',
        JSON.stringify({
          url: builderMode === 'url' ? builderUrl.trim() : '',
          target_length: targetSeconds,
          query: builderQuery.trim(),
          auto_edit: true,
          preset: builderPreset,
          ratio: builderRatio,
        })
      );
    } catch {
      // ignore storage restrictions
    }
    router.push('/studio');
  }

  return (
    <div className="space-y-24 pb-24">
      {/* 1. HERO + CURVED 3D PERSPECTIVE HORIZONTAL CAROUSEL */}
      <section className="relative overflow-hidden border-b border-white/[0.13] pt-16 pb-20">
        <div className="max-w-7xl mx-auto px-6">
          <div className="max-w-3xl mx-auto text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-3.5 py-1 text-[11px] font-mono uppercase tracking-[0.16em] text-cyan-300">
              <Wand2 className="w-3.5 h-3.5" />
              CLIPPER AI Producer · Auto-Edit
            </span>
            <h1 className="mt-5 text-4xl sm:text-6xl font-bold tracking-tight text-white">
              Raw footage in. Publish-ready clips out.
            </h1>
            <p className="mt-5 text-base sm:text-lg text-zinc-400 leading-relaxed">
              Local-first transcription, speaker-tracked reframe, and burned-in captions matched to your preset — running on your own workstation with zero cloud uploads.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <DownloadButton label="Download for Windows" />
              <Link
                href="/studio"
                className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-white/10"
              >
                Open in web Studio <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <a
                href="#ai-apps"
                className="inline-flex items-center gap-2 rounded-full border border-cyan-400/40 bg-cyan-400/10 px-6 py-3 text-sm font-medium text-cyan-200 hover:bg-cyan-400/20 transition-colors"
              >
                Use with Claude &amp; ChatGPT
              </a>
              <a
                href="#how-it-works"
                className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-6 py-3 text-sm font-medium text-white hover:bg-white/10 transition-colors"
              >
                See how it works
              </a>
              <Link
                href="/ai-producer/how-it-works"
                className="inline-flex items-center gap-1.5 text-xs font-mono text-cyan-300 hover:underline px-2 py-2"
              >
                7-stage pipeline <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            <p className="mt-3 text-sm text-zinc-400">Install on your PC, then sign in inside the app.</p>
          </div>

          {/* Curved 3D Perspective Horizontal Carousel of 6 Distinct Portrait Clips */}
          <div className="mt-14 overflow-hidden py-4" style={{ perspective: '1100px' }}>
            <div
              className="clipper-3d-pan grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4"
              style={{ transformStyle: 'preserve-3d' }}
            >
              {HERO_CAROUSEL_CARDS.map((c) => (
                <div
                  key={c.id}
                  style={{ transform: 'rotateY(' + c.rot + 'deg) translateZ(' + c.z + 'px)' }}
                  className="rounded-2xl border border-white/[0.12] bg-[#09090b] overflow-hidden shadow-[0_20px_50px_rgba(0,0,0,0.7)]"
                >
                  <div className="relative aspect-[9/14] bg-black overflow-hidden">
                    <video
                      src={c.media.video}
                      poster={c.media.poster}
                      autoPlay
                      muted
                      loop
                      playsInline
                      preload="metadata"
                      className="w-full h-full object-cover object-top"
                    />
                    <div className="absolute top-2 left-2 right-2 flex flex-wrap gap-1 pointer-events-none">
                      <span className="rounded-full border border-white/15 bg-black/75 backdrop-blur px-2 py-0.5 text-[10px] font-mono uppercase text-zinc-200 leading-snug">
                        {c.label}
                      </span>
                      <span className="rounded-full border border-cyan-400/30 bg-black/80 backdrop-blur px-2 py-0.5 text-[10px] font-mono text-cyan-300 leading-snug">
                        {c.spec}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <ConnectAiApps />

      {/* 2. INTERACTIVE "HOW IT WORKS" CHIP SENTENCE */}
      <section id="how-it-works" className="scroll-mt-24 max-w-7xl mx-auto px-6 space-y-8">
        <div className="max-w-4xl mx-auto text-center space-y-5">
          <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-cyan-300">How it works</p>
          <p className="text-2xl sm:text-3xl font-semibold text-zinc-300 leading-relaxed">
            CLIPPER takes your{' '}
            {HOW_IT_WORKS_CHIPS.map((chip, idx) => {
              const active = chip.id === activeChip.id;
              const prefix =
                idx === 0
                  ? ''
                  : idx === 1
                    ? ', applies your '
                    : idx === 2
                      ? ' + '
                      : idx === 3
                        ? ', lets you refine with '
                        : ', and saves every ';
              return (
                <span key={chip.id}>
                  {prefix}
                  <button
                    type="button"
                    onClick={() => setActiveChipId(chip.id)}
                    className={
                      'inline-flex items-center rounded-full px-3 py-0.5 mx-0.5 text-base sm:text-lg font-medium border align-baseline transition-colors ' +
                      (active
                        ? 'bg-cyan-400 text-black border-cyan-300'
                        : 'bg-white/[0.06] text-white border-white/15 hover:border-white/35')
                    }
                  >
                    {chip.label}
                  </button>
                </span>
              );
            })}{' '}
            locally on disk.
          </p>
        </div>

        <div className="rounded-3xl border border-white/[0.14] bg-[#09090b] p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-4">
            <div className="flex items-center gap-2">
              <span className="rounded-full border border-violet-400/30 bg-violet-400/10 px-2.5 py-0.5 text-[10px] font-mono uppercase text-violet-300">
                {activeChip.status}
              </span>
              <code className="text-xs font-mono text-zinc-400">{activeChip.endpoint}</code>
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-white">{activeChip.title}</h2>
            <p className="text-sm text-zinc-400 leading-relaxed">{activeChip.detail}</p>
            <div className="pt-2">
              <Link
                href={activeChip.href}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-cyan-300 hover:underline"
              >
                {activeChip.linkLabel} <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
          <div className="lg:col-span-6">
            <FeatureVideo
              media={activeChip.media}
              aspect="video"
              label={activeChip.label}
              specBadge={activeChip.specBadge}
              objectClass={activeChip.portrait ? 'object-top' : undefined}
            />
          </div>
        </div>
      </section>

      {/* 3. STYLE COMPARISON ("Edit like a reference"): SIDE-BY-SIDE VERTICAL "Style reference" vs "Your style" */}
      <section className="max-w-7xl mx-auto px-6 space-y-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-500">Style comparison &amp; ingest</p>
            <h2 className="mt-2 text-3xl sm:text-4xl font-bold text-white tracking-tight">
              Edit like a reference — local ingest & style extraction live
            </h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {SOURCE_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSourceTabId(t.id)}
                className={
                  'px-4 py-2 rounded-full text-xs font-medium border transition-colors ' +
                  (sourceTabId === t.id
                    ? 'bg-white text-black border-white'
                    : 'bg-white/[0.03] text-zinc-300 border-white/10 hover:border-white/30')
                }
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-3xl border border-white/[0.14] bg-[#09090b] p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-5 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={
                  'rounded-full px-2.5 py-0.5 text-[10px] font-mono uppercase border ' +
                  (activeSource.status === 'Ready'
                    ? 'border-violet-400/30 bg-violet-400/10 text-violet-300'
                    : 'border-amber-400/30 bg-amber-400/10 text-violet-300')
                }
              >
                {activeSource.status}
              </span>
              <span className="rounded-full border border-violet-400/30 bg-violet-400/10 px-2.5 py-0.5 text-[10px] font-mono text-violet-300">
                POST .../reference-style: Ready
              </span>
            </div>
            <h3 className="text-2xl font-bold text-white">{activeSource.headline}</h3>
            <p className="text-sm text-zinc-400 leading-relaxed">{activeSource.body}</p>
            <Link
              href="/ai-producer/reference-style"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-white hover:bg-white/[0.06]"
            >
              Explore reference style <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Side-by-side vertical mockups explicitly labeled "Style reference" vs "Your style" */}
          <div className="lg:col-span-7 grid grid-cols-2 gap-4 sm:gap-6 max-w-xl mx-auto w-full">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-zinc-200 font-semibold">Style reference</span>
                <span className="text-[10px] text-violet-300">Ready</span>
              </div>
              <div className="relative aspect-[9/15] rounded-2xl overflow-hidden border border-white/[0.12] bg-black">
                <video
                  src={activeSource.rawMedia.video}
                  poster={activeSource.rawMedia.poster}
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-cover object-top"
                />
                <div className="absolute top-2.5 left-2.5 right-2.5 flex flex-wrap gap-1 pointer-events-none">
                  <span className="rounded-full border border-white/15 bg-black/80 px-2 py-0.5 text-[10px] font-mono text-zinc-200">
                    Style reference
                  </span>
                  <span className="rounded-full border border-amber-400/30 bg-black/80 px-2 py-0.5 text-[10px] font-mono text-violet-300">
                    {activeSource.rawSpec}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-cyan-300 font-semibold">Your style</span>
                <span className="text-[10px] text-violet-300">{activeSource.status}</span>
              </div>
              <div className="relative aspect-[9/15] rounded-2xl overflow-hidden border border-cyan-400/35 bg-black">
                <video
                  src={activeSource.editedMedia.video}
                  poster={activeSource.editedMedia.poster}
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-cover object-top"
                />
                <div className="absolute top-2.5 left-2.5 right-2.5 flex flex-wrap gap-1 pointer-events-none">
                  <span className="rounded-full border border-cyan-400/40 bg-black/80 px-2 py-0.5 text-[10px] font-mono text-cyan-300">
                    Your style
                  </span>
                  <span className="rounded-full border border-white/15 bg-black/80 px-2 py-0.5 text-[10px] font-mono text-zinc-200">
                    {activeSource.editedSpec}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. CURATED STYLE PRESETS (2-col split: 7 niches left, MOBILE PHONE FRAME + checklist + pill badges right) */}
      <section id="presets" className="scroll-mt-24 max-w-7xl mx-auto px-6 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-cyan-300">Ready · 7 Niche Presets</p>
            <h2 className="mt-2 text-3xl sm:text-4xl font-bold text-white tracking-tight">
              Curated style presets for every niche
            </h2>
          </div>
          <Link
            href="/ai-producer/presets"
            className="inline-flex items-center gap-1.5 rounded-full bg-white text-black px-5 py-2.5 text-xs font-semibold hover:bg-zinc-200 transition-colors shrink-0"
          >
            Customize preset <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="rounded-3xl border border-white/[0.14] bg-[#09090b] p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Left: 7 stacked niche categories */}
          <div className="lg:col-span-4 space-y-2">
            {NICHE_PRESETS.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => setNicheId(n.id)}
                className={
                  'w-full text-left rounded-xl px-4 py-3.5 text-sm font-medium border transition-colors flex items-center justify-between ' +
                  (n.id === activeNiche.id
                    ? 'bg-white text-black border-white'
                    : 'bg-black/60 text-zinc-300 border-white/[0.07] hover:border-white/25 hover:text-white')
                }
              >
                <span>{n.name}</span>
                <span className={'text-[10px] font-mono uppercase ' + (n.id === activeNiche.id ? 'text-black/70' : 'text-zinc-500')}>
                  {n.format}
                </span>
              </button>
            ))}
          </div>

          {/* Right: Mobile Phone Frame + Checklist + Pill Feature Badges */}
          <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
            <div className="md:col-span-6 flex justify-center">
              <div className="relative w-[250px] sm:w-[270px] rounded-[2.4rem] border-[6px] border-zinc-800 bg-black p-2 shadow-[0_24px_60px_rgba(0,0,0,0.85)]">
                {/* Top speaker / pill notch */}
                <div className="absolute top-3.5 left-1/2 -translate-x-1/2 z-10 w-20 h-4 rounded-full bg-black border border-white/10" />
                <div className="relative aspect-[9/16] rounded-[1.85rem] overflow-hidden bg-zinc-950">
                  <video
                    src={activeNiche.media.video}
                    poster={activeNiche.media.poster}
                    autoPlay
                    muted
                    loop
                    playsInline
                    preload="metadata"
                    className="w-full h-full object-cover object-top"
                  />
                  <div className="absolute bottom-3 left-2.5 right-2.5 flex flex-wrap gap-1 pointer-events-none">
                    <span className="rounded-full border border-cyan-400/35 bg-black/80 backdrop-blur px-2.5 py-0.5 text-[10px] font-mono text-cyan-300">
                      {activeNiche.specBadge}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="md:col-span-6 space-y-5">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-cyan-300">Preset details</p>
                <h3 className="mt-1 text-2xl font-bold text-white">{activeNiche.name}</h3>
                <p className="mt-1.5 text-xs text-zinc-400">{activeNiche.pacing}</p>
              </div>

              {/* Pill-shaped feature badges */}
              <div className="flex flex-wrap gap-2">
                <span className="rounded-full border border-white/15 bg-white/[0.05] px-3 py-1 text-[11px] font-mono text-zinc-200">
                  Captions: {activeNiche.captionStyle}
                </span>
                <span className="rounded-full border border-white/15 bg-white/[0.05] px-3 py-1 text-[11px] font-mono text-zinc-200">
                  Ratio: {activeNiche.aspect}
                </span>
                <span className="rounded-full border border-violet-400/30 bg-violet-400/10 px-3 py-1 text-[11px] font-mono text-violet-300">
                  Brand Kit Ready
                </span>
              </div>

              {/* Checklist */}
              <ul className="space-y-2.5 text-xs text-zinc-300">
                {activeNiche.traits.map((tr) => (
                  <li key={tr} className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-cyan-300 shrink-0 mt-0.5" />
                    <span>{tr}</span>
                  </li>
                ))}
              </ul>

              <Link
                href="/ai-producer/presets"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-300 hover:underline"
              >
                Open full preset configurator <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 5. "POINT AT THE FRAME. SAY WHAT TO CHANGE." — VERTICAL PLAYER + CHAT CALLOUTS + TIMELINE + 4-STEP ROW */}
      <section className="max-w-7xl mx-auto px-6 space-y-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-500">Revision loop</p>
            <h2 className="mt-2 text-3xl sm:text-4xl font-bold text-white tracking-tight">
              Point at the frame. Say what to change.
            </h2>
            <p className="mt-2 text-sm text-zinc-400">
              Studio timeline edits, immutable SQLite revisions, and pinned frame/timeline comment execution (<code className="text-zinc-200">POST .../comments/apply</code>) are all <span className="text-violet-300">Ready</span>.
            </p>
          </div>
          <Link
            href="/ai-producer/revisions"
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-5 py-2.5 text-xs font-semibold text-white hover:bg-white/[0.06] shrink-0"
          >
            Explore revision loop <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {/* Central vertical video player mockup with surrounding chat-bubble callout pointers + timeline bar */}
        <div className="rounded-3xl border border-white/[0.14] bg-[#09090b] p-6 sm:p-10 space-y-6">
          <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            {/* Left Callout Bubbles */}
            <div className="lg:col-span-4 space-y-4">
              <div className="rounded-2xl border border-amber-400/30 bg-black p-4 space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span className="inline-flex items-center gap-1 text-violet-300">
                    <MessageSquare className="w-3 h-3" /> Frame Pin #1
                  </span>
                  <span className="text-violet-300">Ready</span>
                </div>
                <p className="text-xs text-white font-medium">“Make the opening hook caption larger and bold.”</p>
              </div>
              <div className="rounded-2xl border border-violet-400/30 bg-black p-4 space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span className="inline-flex items-center gap-1 text-violet-300">
                    <GitBranch className="w-3 h-3" /> Studio Audio
                  </span>
                  <span className="text-violet-300">Ready</span>
                </div>
                <p className="text-xs text-white font-medium">“Apply afftdn denoise + normalize voice to -14 LUFS.”</p>
              </div>
            </div>

            {/* Central Vertical Video Player */}
            <div className="lg:col-span-4 flex justify-center">
              <div className="relative w-[240px] sm:w-[260px] aspect-[9/15] rounded-2xl overflow-hidden border border-white/15 bg-black shadow-[0_20px_50px_rgba(0,0,0,0.75)]">
                <video
                  src={VIDEOS.vertical.video}
                  poster={VIDEOS.vertical.poster}
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-cover object-top"
                />
                {/* Pinned dot markers on frame */}
                <span className="absolute top-1/4 left-1/3 w-3 h-3 rounded-full bg-amber-400 ring-4 ring-amber-400/25" />
                <span className="absolute bottom-1/3 right-1/3 w-3 h-3 rounded-full bg-cyan-400 ring-4 ring-cyan-400/25" />
                <div className="absolute bottom-2.5 left-2.5 right-2.5 flex flex-wrap gap-1 pointer-events-none">
                  <span className="rounded-full border border-white/15 bg-black/80 px-2 py-0.5 text-[10px] font-mono text-zinc-200">
                    Step {activeRev.step} · {activeRev.status}
                  </span>
                </div>
              </div>
            </div>

            {/* Right Callout Bubble + Active Endpoint */}
            <div className="lg:col-span-4 space-y-4">
              <div className="rounded-2xl border border-violet-400/30 bg-black p-4 space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span className="inline-flex items-center gap-1 text-violet-300">
                    <MessageSquare className="w-3 h-3" /> Timeline Cut
                  </span>
                  <span className="text-violet-300">Ready</span>
                </div>
                <p className="text-xs text-white font-medium">“Trim the 1.8s pause at 00:12 and save as v2.”</p>
              </div>
              <div className="rounded-2xl border border-white/[0.13] bg-black p-4 space-y-1">
                <p className="text-[10px] font-mono uppercase text-zinc-500">Studio Capability</p>
                <p className="text-xs font-medium text-violet-200">{activeRev.endpoint}</p>
              </div>
            </div>
          </div>

          {/* Horizontal Video Timeline Bar */}
          <div className="rounded-2xl border border-white/[0.13] bg-black p-4 space-y-2">
            <div className="flex items-center justify-between text-[10px] font-mono text-zinc-500">
              <span>00:00</span>
              <span>00:12 (Trimmed pause · Ready)</span>
              <span>00:28 (Caption emphasize · Ready)</span>
              <span>00:45</span>
            </div>
            <div className="relative h-7 rounded-lg bg-zinc-900 overflow-hidden flex items-center gap-1 px-1">
              <div className="h-5 w-[26%] rounded bg-violet-500/25 border border-violet-400/40" />
              <div className="h-5 w-[10%] rounded bg-rose-500/25 border border-rose-400/40" />
              <div className="h-5 w-[34%] rounded bg-cyan-400/25 border border-cyan-400/45" />
              <div className="h-5 w-[28%] rounded bg-amber-400/20 border border-violet-400/35" />
              <div className="absolute top-0 bottom-0 left-[44%] w-0.5 bg-white shadow-[0_0_8px_#fff]" />
            </div>
          </div>

          {/* 4-Column Steps Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {REVISION_FOUR_STEPS.map((st, idx) => (
              <button
                key={st.step}
                type="button"
                onClick={() => setRevStepIdx(idx)}
                className={
                  'text-left rounded-2xl border p-4 transition-colors space-y-2 ' +
                  (revStepIdx === idx
                    ? 'border-cyan-400/50 bg-cyan-400/[0.06]'
                    : 'border-white/[0.13] bg-black hover:border-white/25')
                }
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono text-zinc-500">STEP {st.step}</span>
                  <span
                    className={
                      'rounded-full px-2 py-0.5 text-[10px] font-mono uppercase border ' +
                      (st.status === 'Ready'
                        ? 'border-violet-400/30 bg-violet-400/10 text-violet-300'
                        : 'border-amber-400/30 bg-amber-400/10 text-violet-300')
                    }
                  >
                    {st.status}
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-white">{st.title}</h3>
                <p className="text-xs text-zinc-400 leading-relaxed">{st.body}</p>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 6. INTERACTIVE AUTO-EDIT BUILDER */}
      <section id="auto-edit-builder" className="max-w-7xl mx-auto px-6">
        <div className="rounded-3xl border border-white/[0.12] bg-[#09090f]/95 backdrop-blur-xl p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
          <div className="lg:col-span-6 space-y-5">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-violet-300 inline-flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-blue-400" /> Auto-Edit Builder
              </p>
              <h2 className="mt-2 text-2xl sm:text-3xl font-bold text-white">
                Configure your auto-edit and launch in Studio
              </h2>
            </div>

            <div className="flex gap-2">
              {(['url', 'file'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setBuilderMode(m)}
                  className={
                    'px-4 py-1.5 rounded-full text-xs font-medium border ' +
                    (builderMode === m ? 'bg-white text-black border-white' : 'bg-black text-zinc-300 border-white/15')
                  }
                >
                  {m === 'url' ? 'URL Import' : 'Local File'}
                </button>
              ))}
            </div>

            {builderMode === 'url' ? (
              <label className="block space-y-1.5 text-xs">
                <span className="text-zinc-300">Public video URL (optional)</span>
                <input
                  type="url"
                  value={builderUrl}
                  onChange={(e) => setBuilderUrl(e.target.value)}
                  placeholder="https://youtube.com/watch?v=..."
                  className="w-full rounded-xl border border-white/15 bg-black px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-cyan-400/60"
                />
              </label>
            ) : null}

            <label className="block space-y-1.5 text-xs">
              <span className="text-zinc-300">Topic / moment prompt query</span>
              <input
                type="text"
                value={builderQuery}
                onChange={(e) => setBuilderQuery(e.target.value)}
                placeholder="e.g. pricing breakdown, strongest hook"
                className="w-full rounded-xl border border-white/15 bg-black px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-cyan-400/60"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <label className="block space-y-1">
                <span className="text-zinc-400">Niche preset</span>
                <select
                  value={builderPreset}
                  onChange={(e) => setBuilderPreset(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black px-3 py-2 text-white"
                >
                  {NICHE_PRESETS.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-zinc-400">Aspect ratio</span>
                <select
                  value={builderRatio}
                  onChange={(e) => setBuilderRatio(e.target.value as '9:16' | '1:1' | '16:9')}
                  className="w-full rounded-xl border border-white/15 bg-black px-3 py-2 text-white"
                >
                  <option value="9:16">9:16 Vertical</option>
                  <option value="1:1">1:1 Square</option>
                  <option value="16:9">16:9 Landscape</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-zinc-400">Target length</span>
                <select
                  value={builderLength}
                  onChange={(e) => setBuilderLength(e.target.value as '30s' | '45s' | '60s')}
                  className="w-full rounded-xl border border-white/15 bg-black px-3 py-2 text-white"
                >
                  <option value="30s">30s</option>
                  <option value="45s">45s</option>
                  <option value="60s">60s</option>
                </select>
              </label>
            </div>

            <button
              type="button"
              onClick={launchInStudio}
              className="inline-flex items-center gap-2 rounded-full bg-white text-black px-6 py-3 text-sm font-semibold hover:bg-zinc-200 transition-colors"
            >
              <Play className="w-4 h-4" /> Launch in Studio
            </button>
          </div>

          <div className="lg:col-span-6 space-y-3">
            <div className="relative overflow-hidden rounded-2xl border border-violet-400/25 bg-gradient-to-br from-[#100e1c]/95 via-[#090910]/95 to-[#091224]/95 backdrop-blur-xl p-6 space-y-5 shadow-[0_0_50px_rgba(124,58,237,0.14),0_0_40px_rgba(59,130,246,0.1),inset_0_1px_0_rgba(255,255,255,0.1)]">
              <div className="pointer-events-none absolute -top-20 -right-16 h-48 w-48 rounded-full bg-violet-500/20 blur-3xl" aria-hidden="true" />
              <div className="pointer-events-none absolute -bottom-20 -left-16 h-48 w-48 rounded-full bg-blue-500/15 blur-3xl" aria-hidden="true" />

              <div className="relative flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-violet-200">
                  <Layers className="w-4 h-4 text-blue-400" /> Live Edit Blueprint
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-400/35 bg-blue-500/15 px-2.5 py-0.5 text-[10.5px] font-medium text-blue-200">
                  <Sparkles className="w-3 h-3 text-violet-300" /> Ready for Studio
                </span>
              </div>

              <div className="relative grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-white/[0.09] bg-white/[0.03] p-3.5">
                  <p className="text-[10px] font-mono uppercase tracking-[0.12em] text-zinc-400">Source Input</p>
                  <p className="mt-1 text-sm font-semibold text-white truncate">
                    {builderMode === 'url' ? 'Public Video URL' : 'Local File Upload'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-zinc-400 truncate">
                    {builderMode === 'url'
                      ? builderUrl.trim() || 'Paste any public link or pick in Studio'
                      : 'MP4, MOV, MKV, or WebM up to 4 GB'}
                  </p>
                </div>

                <div className="rounded-xl border border-white/[0.09] bg-white/[0.03] p-3.5">
                  <p className="text-[10px] font-mono uppercase tracking-[0.12em] text-zinc-400">Output Format</p>
                  <p className="mt-1 text-sm font-semibold text-white">{ratioLabel}</p>
                  <p className="mt-0.5 text-[11px] text-blue-200/85">Target {builderLength} · {selectedBuilderPreset.captionStyle} captions</p>
                </div>
              </div>

              <div className="relative rounded-xl border border-white/[0.09] bg-white/[0.03] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.12em] text-violet-200">
                    <Film className="w-3.5 h-3.5 text-violet-300" /> {selectedBuilderPreset.name}
                  </span>
                  <span className="text-[11px] text-zinc-400">{selectedBuilderPreset.format}</span>
                </div>
                <p className="text-xs text-zinc-300">
                  Moment focus: <span className="text-white font-medium">“{builderQuery.trim() || 'strongest takeaway'}”</span>
                </p>
                <p className="text-[11px] text-zinc-400">{selectedBuilderPreset.pacing}</p>
              </div>

              <div className="relative space-y-2">
                <p className="text-[10px] font-mono uppercase tracking-[0.14em] text-zinc-400">Included Auto-Edit Steps</p>
                <ul className="space-y-1.5">
                  {selectedBuilderPreset.traits.map((trait) => (
                    <li key={trait} className="flex items-center gap-2 text-xs text-zinc-200">
                      <CheckCircle2 className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                      <span>{trait}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <p className="text-[11px] text-zinc-500">
              Your preset, framing, and prompt carry straight into CLIPPER Studio so you can start clipping immediately.
            </p>
          </div>
        </div>
      </section>

      {/* 7. FAQ ACCORDION (Single open at a time) */}
      <section id="faq" className="max-w-4xl mx-auto px-6 space-y-6">
        <div className="text-center">
          <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-500">Frequently asked questions</p>
          <h2 className="mt-2 text-3xl font-bold text-white">AI Producer FAQ</h2>
        </div>
        <div className="divide-y divide-white/[0.08] rounded-3xl border border-white/[0.14] bg-[#09090b] px-6">
          {AI_PRODUCER_FAQS.map((item, i) => {
            const isOpen = openFaq === i;
            return (
              <div key={item.q} className="py-5">
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : i)}
                  aria-expanded={isOpen}
                  className="w-full flex items-center justify-between gap-4 text-left"
                >
                  <span className="text-sm sm:text-base font-medium text-white">{item.q}</span>
                  <ChevronDown
                    className={'w-4 h-4 text-zinc-400 shrink-0 transition-transform ' + (isOpen ? 'rotate-180' : '')}
                  />
                </button>
                {isOpen ? <p className="mt-3 text-sm text-zinc-400 leading-relaxed">{item.a}</p> : null}
              </div>
            );
          })}
        </div>
      </section>

      {/* 8. FINAL CTA BAND — CIRCULAR ORBIT OF VERTICAL THUMBNAILS + CURVED SVG CONNECTORS + FAINT "CLIPPER" WORDMARK */}
      <section className="max-w-7xl mx-auto px-6">
        <div className="relative rounded-3xl overflow-hidden border border-white/[0.1] bg-[#070709] px-6 py-24 sm:py-28 text-center">
          {/* Faint curved SVG connector orbit lines */}
          <svg
            aria-hidden="true"
            viewBox="0 0 1000 420"
            className="pointer-events-none absolute inset-0 w-full h-full opacity-25"
            fill="none"
          >
            <ellipse cx="500" cy="210" rx="410" ry="165" stroke="white" strokeOpacity="0.28" strokeDasharray="4 8" />
            <ellipse cx="500" cy="210" rx="300" ry="120" stroke="#a855f7" strokeOpacity="0.22" />
          </svg>

          {/* 4 Orbiting Small Vertical Video Thumbnails (desktop/tablet) */}
          {ORBIT_THUMBS.map((t) => (
            <div
              key={t.id}
              className={'hidden md:block absolute w-20 sm:w-24 aspect-[9/14] rounded-xl overflow-hidden border border-white/15 bg-black shadow-xl ' + t.pos}
            >
              <video
                src={t.media.video}
                poster={t.media.poster}
                autoPlay
                muted
                loop
                playsInline
                preload="metadata"
                className="w-full h-full object-cover object-top opacity-85"
              />
            </div>
          ))}

          {/* Centered Headline & CTAs */}
          <div className="relative z-10 max-w-xl mx-auto space-y-5">
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-violet-300 inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-blue-400" /> AI Producer Studio
            </p>
            <h2 className="text-3xl sm:text-5xl font-bold text-white tracking-tight">
              Your next captioned cut is one click away
            </h2>
            <p className="text-sm text-zinc-400">
              Launch CLIPPER Studio to turn raw footage into finished, captioned shorts in minutes.
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/studio"
                className="inline-flex items-center gap-2 rounded-full bg-white text-black px-6 py-3 text-sm font-semibold hover:bg-zinc-200 transition-colors"
              >
                Open in Studio <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/ai-producer/api"
                className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-black/70 px-6 py-3 text-sm font-medium text-white hover:bg-white/10 transition-colors"
              >
                Producer API &amp; MCP
              </Link>
            </div>
          </div>

          {/* Large Faint "CLIPPER" Background Wordmark */}
          <p
            aria-hidden="true"
            className="pointer-events-none select-none absolute -bottom-6 inset-x-0 text-center text-[7rem] sm:text-[11rem] font-black tracking-[0.18em] text-white/[0.03] leading-none"
          >
            CLIPPER
          </p>
        </div>
      </section>
    </div>
  );
}
