'use client';

import { useState } from 'react';
import { Cpu, Film, ShieldCheck, Volume2 } from 'lucide-react';
import { Reveal } from './Reveal';
import { useReducedMotion } from './useReducedMotion';

const WORKFLOW_CARDS = [
  {
    title: 'Podcast Highlights',
    role: 'Long episode → 10 vertical clips',
    quote: 'Active-speaker tracking locks onto each host automatically so multi-cam episodes turn into vertical shorts without manual keyframes.',
  },
  {
    title: 'Creator Launch Clips',
    role: '16:9 raw take → 4K Reels & Shorts',
    quote: 'Lanczos scaling plus base-ratio libass captions keep word highlights razor-sharp at 1440p QHD and 4K Ultra HD.',
  },
  {
    title: 'Broadcast & NLE Finish',
    role: 'CLIPPER → Premiere Pro / Resolve',
    quote: 'Export FCPXML 1.9 timelines alongside MP4 and batch ZIP archives whenever your editor wants fine-grained timeline polish.',
  },
  {
    title: 'Offline AI Dubbing',
    role: 'Multilingual voiceover track',
    quote: 'Synthesize local speech tracks, duck the original audio smoothly, and burn translated captions with zero external upload.',
  },
  {
    title: 'Brand Consistency',
    role: 'Reusable Brand Kits',
    quote: 'Lock fonts, accent swatches, corner logos, intro bumpers, and background music once so every clip stays unmistakably yours.',
  },
  {
    title: 'Agent & API Pipelines',
    role: 'REST + HMAC Webhooks + MCP',
    quote: 'Trigger multi-clip batches, search the FTS5 transcript archive, and dispatch exports from scripts or AI agents.',
  },
];

const BENCHMARKS = [
  {
    icon: Film,
    value: '4K UHD',
    label: 'Max Export Resolution',
    note: '2160×3840 & 1440×2560 via RTX NVENC or libx264.',
  },
  {
    icon: Volume2,
    value: '−14 LUFS',
    label: 'Speech Loudness Target',
    note: 'Noise reduction + broadcast loudnorm built into FFmpeg.',
  },
  {
    icon: Cpu,
    value: '8 Tools',
    label: 'Local MCP Server',
    note: 'Stdio JSON-RPC 2.0 wired directly to CLIPPER API.',
  },
  {
    icon: ShieldCheck,
    value: '0 Bytes',
    label: 'Raw Footage Uploaded',
    note: 'SQLite catalog, jobs, and renders remain on your PC.',
  },
];

export function PartnerResultsSection() {
  const reduced = useReducedMotion();
  const [tab, setTab] = useState<'workflows' | 'benchmarks'>('workflows');
  const [paused, setPaused] = useState(false);

  return (
    <section className="py-20 sm:py-28 border-t border-white/[0.06] overflow-x-clip">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 text-center">
        <Reveal>
          <h2 className="text-3xl sm:text-4xl lg:text-[46px] font-bold tracking-[-0.03em] text-white">
            A partner to your workflow
          </h2>
          <p className="mt-3 text-sm sm:text-[15px] text-zinc-400">
            Built for creators, editors, and teams who want studio quality on local hardware.
          </p>
        </Reveal>

        <div className="mt-8 inline-flex items-center gap-6 border-b border-white/[0.13]">
          <button
            type="button"
            onClick={() => setTab('workflows')}
            className={`pb-3 text-xs sm:text-sm font-medium border-b-2 transition-colors cursor-pointer ${
              tab === 'workflows' ? 'border-white text-white' : 'border-transparent text-zinc-500 hover:text-zinc-300'
            }`}
          >
            From creator workflows
          </button>
          <button
            type="button"
            onClick={() => setTab('benchmarks')}
            className={`pb-3 text-xs sm:text-sm font-medium border-b-2 transition-colors cursor-pointer ${
              tab === 'benchmarks' ? 'border-white text-white' : 'border-transparent text-zinc-500 hover:text-zinc-300'
            }`}
          >
            Local capabilities
          </button>
        </div>
      </div>

      {tab === 'workflows' ? (
        <div
          className="mt-10 relative overflow-hidden"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocusCapture={() => setPaused(true)}
          onBlurCapture={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPaused(false);
          }}
        >
          <div className="pointer-events-none hidden sm:block absolute inset-y-0 left-0 z-10 w-24 bg-gradient-to-r from-black to-transparent" />
          <div className="pointer-events-none hidden sm:block absolute inset-y-0 right-0 z-10 w-24 bg-gradient-to-l from-black to-transparent" />
          {reduced ? (
            <div className="overflow-x-auto px-4 sm:px-6">
              <div className="flex gap-4 w-max pb-2">
                {WORKFLOW_CARDS.map((card) => (
                  <article
                    key={card.title}
                    className="w-[290px] sm:w-[330px] shrink-0 rounded-2xl border border-white/[0.13] bg-[#0B0B0F] p-6 flex flex-col justify-between min-h-[210px]"
                  >
                    <p className="text-[13px] leading-relaxed text-zinc-200">&ldquo;{card.quote}&rdquo;</p>
                    <div className="mt-5">
                      <p className="text-xs font-semibold text-white">{card.title}</p>
                      <p className="text-[11px] font-mono text-zinc-500">{card.role}</p>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          ) : (
            <div
              data-paused={paused ? 'true' : 'false'}
              className="clipper-marquee-reverse"
            >
              {[0, 1].map((dup) => (
                <div key={dup} aria-hidden={dup === 1 ? true : undefined} className="flex shrink-0 gap-4 pr-4">
                  {WORKFLOW_CARDS.map((card) => (
                    <article
                      key={`${dup}-${card.title}`}
                      className="w-[290px] sm:w-[330px] shrink-0 rounded-2xl border border-white/[0.13] bg-[#0B0B0F] p-6 flex flex-col justify-between min-h-[210px]"
                    >
                      <p className="text-[13px] leading-relaxed text-zinc-200">&ldquo;{card.quote}&rdquo;</p>
                      <div className="mt-5">
                        <p className="text-xs font-semibold text-white">{card.title}</p>
                        <p className="text-[11px] font-mono text-zinc-500">{card.role}</p>
                      </div>
                    </article>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="mt-10 max-w-5xl mx-auto px-4 sm:px-6 grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {BENCHMARKS.map(({ icon: Icon, value, label, note }) => (
            <div
              key={label}
              className="rounded-2xl border border-white/[0.13] bg-[#0B0B0F] p-5 space-y-2"
            >
              <Icon className="h-5 w-5 text-cyan-300" />
              <p className="text-2xl font-bold tracking-tight text-white">{value}</p>
              <p className="text-xs font-semibold text-zinc-200">{label}</p>
              <p className="text-[12px] text-zinc-400 leading-relaxed">{note}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
