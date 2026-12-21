'use client';

import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  AudioLines,
  Clapperboard,
  Cpu,
  Film,
  Flame,
  Globe2,
  Layers,
  Mic2,
  Palette,
  Radio,
  ShieldCheck,
  Sparkles,
  Subtitles,
  Users,
  Volume2,
  Workflow,
  Youtube,
} from 'lucide-react';
import { MotionReveal } from './MotionReveal';
import { useReducedMotion } from './useReducedMotion';

type AccentTone = 'blue' | 'orange' | 'violet';

type WorkflowCard = {
  title: string;
  tag: string;
  role: string;
  quote: string;
  accent: AccentTone;
  icon: typeof Film;
};

const ROW_ONE_CARDS: WorkflowCard[] = [
  {
    title: 'Podcast Highlights',
    tag: 'Podcasts',
    role: 'Long episode → 10 vertical clips',
    quote: 'Active-speaker tracking locks onto each host automatically so multi-cam episodes turn into vertical shorts without manual keyframes.',
    accent: 'blue',
    icon: Mic2,
  },
  {
    title: 'Creator Launch Clips',
    tag: '4K Shorts',
    role: '16:9 raw take → 4K Reels & Shorts',
    quote: 'Lanczos scaling plus base-ratio libass captions keep word highlights razor-sharp at 1440p QHD and 4K Ultra HD.',
    accent: 'orange',
    icon: Flame,
  },
  {
    title: 'Broadcast & NLE Finish',
    tag: 'NLE Export',
    role: 'CLIPPER → Premiere Pro / Resolve',
    quote: 'Export FCPXML 1.9 timelines alongside MP4 and batch ZIP archives whenever your editor wants fine-grained timeline polish.',
    accent: 'violet',
    icon: Clapperboard,
  },
  {
    title: 'Offline AI Dubbing',
    tag: 'AI Dubbing',
    role: 'Multilingual voiceover track',
    quote: 'Synthesize local speech tracks, duck the original audio smoothly, and burn translated captions with zero external upload.',
    accent: 'blue',
    icon: Globe2,
  },
  {
    title: 'Brand Consistency',
    tag: 'Brand Kits',
    role: 'Reusable Brand Kits',
    quote: 'Lock fonts, accent swatches, corner logos, intro bumpers, and background music once so every clip stays unmistakably yours.',
    accent: 'orange',
    icon: Palette,
  },
  {
    title: 'Agent & API Pipelines',
    tag: 'Automation',
    role: 'REST + HMAC Webhooks + MCP',
    quote: 'Trigger multi-clip batches, search the FTS5 transcript archive, and dispatch exports from scripts or AI agents.',
    accent: 'violet',
    icon: Workflow,
  },
];

const ROW_TWO_CARDS: WorkflowCard[] = [
  {
    title: 'YouTube Chapter Splits',
    tag: 'YouTube',
    role: '1-hour stream → ranked hooks',
    quote: 'Automatically detect high-retention hook windows and pacing peaks across long-form commentary, demos, and tutorials.',
    accent: 'violet',
    icon: Youtube,
  },
  {
    title: 'Live Stream Repurposing',
    tag: 'Live Streams',
    role: 'Twitch VOD → daily vertical queue',
    quote: 'Turn marathon broadcasts into captioned social batches with smart silence removal and filler-word cleanup in one pass.',
    accent: 'blue',
    icon: Radio,
  },
  {
    title: 'Agency Client Workspaces',
    tag: 'Agencies',
    role: 'Multi-brand seats & RBAC',
    quote: 'Keep every client brand kit, caption preset, and export queue cleanly isolated with role permissions and activity logs.',
    accent: 'orange',
    icon: Users,
  },
  {
    title: 'Kinetic Word Captions',
    tag: 'Captions',
    role: '6 animated ASS presets',
    quote: 'Switch between Karaoke, Pop, Bounce, Box Highlight, Bold, and Clean subtitles synced down to the millisecond.',
    accent: 'violet',
    icon: Subtitles,
  },
  {
    title: 'Broadcast Speech Mix',
    tag: 'Audio Mix',
    role: '−14 LUFS + denoise pipeline',
    quote: 'Strip room hum, normalize spoken dialogue to social loudness targets, and balance background music beds automatically.',
    accent: 'blue',
    icon: AudioLines,
  },
  {
    title: 'Zero-Upload Privacy',
    tag: 'Privacy',
    role: '100% local media catalog',
    quote: 'Client dailies, unreleased product demos, and raw camera masters stay on your hardware without cloud queue bottlenecks.',
    accent: 'orange',
    icon: ShieldCheck,
  },
];

const ACCENT_STYLES: Record<
  AccentTone,
  { topLine: string; pill: string; iconBox: string; hoverBorder: string; glow: string }
> = {
  blue: {
    topLine: 'from-transparent via-sky-400/80 to-transparent',
    pill: 'border-sky-400/30 bg-sky-500/12 text-sky-200',
    iconBox: 'border-sky-400/30 bg-sky-500/15 text-sky-300 shadow-[0_0_20px_rgba(56,189,248,0.28)]',
    hoverBorder: 'hover:border-sky-400/45 hover:shadow-[0_18px_50px_-18px_rgba(56,189,248,0.45)]',
    glow: 'from-sky-500/16 via-blue-600/8 to-transparent',
  },
  orange: {
    topLine: 'from-transparent via-[#FF7A2F]/85 to-transparent',
    pill: 'border-orange-400/30 bg-orange-500/12 text-orange-200',
    iconBox: 'border-orange-400/30 bg-orange-500/15 text-orange-300 shadow-[0_0_20px_rgba(255,94,26,0.28)]',
    hoverBorder: 'hover:border-orange-400/45 hover:shadow-[0_18px_50px_-18px_rgba(255,94,26,0.45)]',
    glow: 'from-orange-500/16 via-orange-600/8 to-transparent',
  },
  violet: {
    topLine: 'from-transparent via-violet-400/85 to-transparent',
    pill: 'border-violet-400/30 bg-violet-500/12 text-violet-200',
    iconBox: 'border-violet-400/30 bg-violet-500/15 text-violet-300 shadow-[0_0_20px_rgba(168,85,247,0.3)]',
    hoverBorder: 'hover:border-violet-400/45 hover:shadow-[0_18px_50px_-18px_rgba(168,85,247,0.45)]',
    glow: 'from-violet-500/18 via-fuchsia-500/8 to-transparent',
  },
};

const BENCHMARKS: Array<{
  icon: typeof Film;
  value: string;
  label: string;
  note: string;
  accent: AccentTone;
}> = [
  {
    icon: Film,
    value: '4K UHD',
    label: 'Max Export Resolution',
    note: '2160×3840 & 1440×2560 hardware-accelerated or CPU crisp output.',
    accent: 'blue',
  },
  {
    icon: Volume2,
    value: '−14 LUFS',
    label: 'Speech Loudness Target',
    note: 'Noise reduction + broadcast loudnorm built directly into the pipeline.',
    accent: 'orange',
  },
  {
    icon: Cpu,
    value: '12 Tools',
    label: 'Automation & MCP Suite',
    note: 'MCP over web or stdio + REST API wired directly to your CLIPPER workspace.',
    accent: 'violet',
  },
  {
    icon: ShieldCheck,
    value: '0 Bytes',
    label: 'Raw Footage Uploaded',
    note: 'Projects, transcripts, brand kits, and renders stay under your control.',
    accent: 'blue',
  },
];

function WorkflowCardTile({ card }: { card: WorkflowCard }) {
  const style = ACCENT_STYLES[card.accent];
  const Icon = card.icon;
  return (
    <article
      className={[
        'group relative w-[305px] sm:w-[345px] shrink-0 overflow-hidden rounded-[22px]',
        'border border-white/[0.12] bg-white/[0.04] backdrop-blur-xl p-6',
        'flex flex-col justify-between min-h-[228px]',
        'transition-all duration-300 ease-out hover:-translate-y-1.5 hover:bg-white/[0.06]',
        style.hoverBorder,
      ].join(' ')}
    >
      <div
        aria-hidden="true"
        className={'pointer-events-none absolute inset-x-4 top-0 h-[1.5px] bg-gradient-to-r ' + style.topLine}
      />
      <div
        aria-hidden="true"
        className={'pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-gradient-to-br ' + style.glow + ' blur-2xl opacity-70 transition-opacity duration-300 group-hover:opacity-100'}
      />
      <div className="relative z-10">
        <div className="flex items-center justify-between gap-2 mb-4">
          <span
            className={'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-mono uppercase tracking-[0.12em] ' + style.pill}
          >
            <Layers className="h-2.5 w-2.5" />
            {card.tag}
          </span>
          <span className={'grid h-8 w-8 place-items-center rounded-xl border ' + style.iconBox}>
            <Icon className="h-4 w-4" />
          </span>
        </div>
        <p className="text-[13.5px] leading-relaxed text-zinc-200/95">
          &ldquo;{card.quote}&rdquo;
        </p>
      </div>
      <div className="relative z-10 mt-5 pt-4 border-t border-white/[0.08] flex items-center justify-between gap-2">
        <div>
          <p className="text-[13px] font-semibold text-white">{card.title}</p>
          <p className="text-[11px] font-mono text-zinc-400 mt-0.5">{card.role}</p>
        </div>
        <Activity className="h-3.5 w-3.5 text-white/25 transition-colors group-hover:text-white/70 shrink-0" />
      </div>
    </article>
  );
}

export function PartnerResultsSection() {
  const reduced = useReducedMotion();
  const [tab, setTab] = useState<'workflows' | 'benchmarks'>('workflows');
  const [paused, setPaused] = useState(false);

  return (
    <section
      id="workflow-partner"
      className="relative py-20 sm:py-28 px-4 sm:px-6 border-t border-white/[0.08] overflow-x-clip"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-10 -z-10 h-[560px] overflow-hidden">
        <div className="absolute left-[18%] top-8 h-[360px] w-[480px] rounded-full bg-[radial-gradient(circle,rgba(56,189,248,0.24),transparent_70%)] blur-3xl" />
        <div className="absolute left-1/2 top-0 h-[420px] w-[620px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(168,85,247,0.26),transparent_70%)] blur-3xl" />
        <div className="absolute right-[16%] bottom-0 h-[360px] w-[480px] rounded-full bg-[radial-gradient(circle,rgba(255,94,26,0.24),transparent_70%)] blur-3xl" />
      </div>

      <div className="max-w-7xl mx-auto">
        <MotionReveal>
          <div className="stage-frame-tri">
            <div className="stage-inner-tri py-14 sm:py-20">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-32 -left-24 h-[380px] w-[460px] rounded-full bg-[radial-gradient(circle,rgba(56,189,248,0.26),transparent_68%)] blur-3xl"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-36 left-1/2 h-[360px] w-[640px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(168,85,247,0.24),transparent_68%)] blur-3xl"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-32 -right-24 h-[380px] w-[480px] rounded-full bg-[radial-gradient(circle,rgba(255,94,26,0.25),transparent_68%)] blur-3xl"
              />

              <div className="relative z-10 max-w-3xl mx-auto px-5 sm:px-8 text-center">
                <p className="obsidian-pill-badge border-sky-400/30 bg-white/[0.06] text-sky-100">
                  <Sparkles className="h-3.5 w-3.5 text-sky-300" />
                  Use cases and capabilities
                </p>
                <h2 className="mt-4 text-3xl sm:text-4xl lg:text-[48px] font-bold tracking-[-0.035em] leading-[1.06] text-white">
                  Find the workflow that fits your footage.
                </h2>
                <p className="mt-3.5 text-sm sm:text-[15px] text-white/70 max-w-xl mx-auto leading-relaxed">
                  Switch between creator examples and local capabilities to see how Clippa handles the work you do.
                </p>

                <div
                  role="tablist"
                  aria-label="Workflow views"
                  className="mt-8 inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.05] p-1.5 backdrop-blur-xl shadow-[0_10px_35px_-12px_rgba(0,0,0,0.9)]"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'workflows'}
                    onClick={() => setTab('workflows')}
                    className={[
                      'rounded-full px-4 sm:px-5 py-2 text-xs sm:text-[13px] font-semibold transition-all duration-300 cursor-pointer',
                      tab === 'workflows'
                        ? 'bg-white text-black shadow-[0_0_24px_rgba(56,189,248,0.45)]'
                        : 'text-zinc-300 hover:text-white hover:bg-white/[0.06]',
                    ].join(' ')}
                  >
                    From creator workflows
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'benchmarks'}
                    onClick={() => setTab('benchmarks')}
                    className={[
                      'rounded-full px-4 sm:px-5 py-2 text-xs sm:text-[13px] font-semibold transition-all duration-300 cursor-pointer',
                      tab === 'benchmarks'
                        ? 'bg-white text-black shadow-[0_0_24px_rgba(168,85,247,0.5)]'
                        : 'text-zinc-300 hover:text-white hover:bg-white/[0.06]',
                    ].join(' ')}
                  >
                    Local capabilities
                  </button>
                </div>
              </div>

              <div className="relative z-10 mt-11">
                <AnimatePresence mode="wait">
                  {tab === 'workflows' ? (
                    <motion.div
                      key="workflows"
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                      className="relative overflow-hidden space-y-5 py-2"
                      onMouseEnter={() => setPaused(true)}
                      onMouseLeave={() => setPaused(false)}
                      onFocusCapture={() => setPaused(true)}
                      onBlurCapture={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPaused(false);
                      }}
                    >
                      <div className="pointer-events-none hidden sm:block absolute inset-y-0 left-0 z-20 w-24 sm:w-32 bg-gradient-to-r from-[#040407] via-[#040407]/85 to-transparent" />
                      <div className="pointer-events-none hidden sm:block absolute inset-y-0 right-0 z-20 w-24 sm:w-32 bg-gradient-to-l from-[#040407] via-[#040407]/85 to-transparent" />

                      {reduced ? (
                        <div className="space-y-4 px-5 sm:px-8">
                          <div className="overflow-x-auto pb-2">
                            <div className="flex gap-4 w-max">
                              {ROW_ONE_CARDS.map((card) => (
                                <WorkflowCardTile key={card.title} card={card} />
                              ))}
                            </div>
                          </div>
                          <div className="overflow-x-auto pb-2">
                            <div className="flex gap-4 w-max">
                              {ROW_TWO_CARDS.map((card) => (
                                <WorkflowCardTile key={card.title} card={card} />
                              ))}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div
                            data-paused={paused ? 'true' : 'false'}
                            className="clipper-marquee-track"
                            style={{ animationDuration: '46s' }}
                          >
                            {[0, 1].map((dup) => (
                              <div
                                key={dup}
                                aria-hidden={dup === 1 ? true : undefined}
                                className="flex shrink-0 gap-4 pr-4"
                              >
                                {ROW_ONE_CARDS.map((card) => (
                                  <WorkflowCardTile key={'r1-' + dup + '-' + card.title} card={card} />
                                ))}
                              </div>
                            ))}
                          </div>

                          <div
                            data-paused={paused ? 'true' : 'false'}
                            className="clipper-marquee-reverse"
                            style={{ animationDuration: '52s' }}
                          >
                            {[0, 1].map((dup) => (
                              <div
                                key={dup}
                                aria-hidden={dup === 1 ? true : undefined}
                                className="flex shrink-0 gap-4 pr-4"
                              >
                                {ROW_TWO_CARDS.map((card) => (
                                  <WorkflowCardTile key={'r2-' + dup + '-' + card.title} card={card} />
                                ))}
                              </div>
                            ))}
                          </div>
                        </>
                      )}
                    </motion.div>
                  ) : (
                    <motion.div
                      key="benchmarks"
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                      className="max-w-5xl mx-auto px-5 sm:px-8 grid sm:grid-cols-2 lg:grid-cols-4 gap-4"
                    >
                      {BENCHMARKS.map(({ icon: Icon, value, label, note, accent }) => {
                        const style = ACCENT_STYLES[accent];
                        return (
                          <div
                            key={label}
                            className={[
                              'group relative overflow-hidden rounded-[22px] border border-white/[0.13]',
                              'bg-white/[0.04] backdrop-blur-xl p-6 space-y-3 text-left',
                              'transition-all duration-300 hover:-translate-y-1.5 hover:bg-white/[0.06]',
                              style.hoverBorder,
                            ].join(' ')}
                          >
                            <div
                              aria-hidden="true"
                              className={'pointer-events-none absolute inset-x-4 top-0 h-[1.5px] bg-gradient-to-r ' + style.topLine}
                            />
                            <div className={'grid h-10 w-10 place-items-center rounded-xl border ' + style.iconBox}>
                              <Icon className="h-4 w-4" />
                            </div>
                            <p className="text-2xl sm:text-[28px] font-bold tracking-tight text-white">{value}</p>
                            <p className="text-xs font-semibold text-zinc-200">{label}</p>
                            <p className="text-[12px] text-zinc-400 leading-relaxed">{note}</p>
                          </div>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </MotionReveal>
      </div>
    </section>
  );
}