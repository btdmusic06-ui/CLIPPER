'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from 'motion/react';
import { Check, FolderSync, Palette, RefreshCw, Sparkles } from 'lucide-react';
import { useReducedMotion } from './useReducedMotion';
import { LazyVideo } from './LazyVideo';

type StepDef = {
  id: string;
  label: string;
  description: string;
  video: string;
  poster: string;
  pillTitle: string;
  pillMeta: string;
};

const WORKFLOW_STEPS: StepDef[] = [
  {
    id: 'clip',
    label: 'Clip',
    description: 'Paste a link or drop a file. Local AI finds the strongest moments and ranks every clip.',
    video: '/media/feat-dubbing.mp4',
    poster: '/media/feat-dubbing-poster.jpg',
    pillTitle: 'Get clips in 1 click',
    pillMeta: 'Faster-Whisper · Score 95',
  },
  {
    id: 'edit',
    label: 'Edit',
    description: 'Captions, hooks, silence removal, fillers, and B-roll — refine by transcript or timeline.',
    video: '/media/feat-cooking.mp4',
    poster: '/media/feat-cooking-poster.jpg',
    pillTitle: 'Cut pauses & fillers',
    pillMeta: 'libass kinetic captions',
  },
  {
    id: 'brand',
    label: 'Brand',
    description: 'Set up your brand kit once: logo, colors, captions, intro, and outro. On every size.',
    video: '/media/creator-vertical.mp4',
    poster: '/media/creator-vertical-poster.jpg',
    pillTitle: 'Studio Brand Kit',
    pillMeta: 'Logo · Colors · Fonts',
  },
  {
    id: 'publish',
    label: 'Publish',
    description: 'Line up a week of clips in one calendar, sized and captioned for every platform.',
    video: '/media/sol-advertiser.mp4',
    poster: '/media/sol-advertiser-poster.jpg',
    pillTitle: 'Scheduled across 4 channels',
    pillMeta: 'YouTube · TikTok · Reels',
  },
  {
    id: 'automate',
    label: 'Automate',
    description: 'Drive CLIPPER via REST API keys, HMAC webhooks, or the built-in 8-tool MCP server.',
    video: '/media/sol-ecommerce.mp4',
    poster: '/media/sol-ecommerce-poster.jpg',
    pillTitle: 'Auto-import',
    pillMeta: 'MCP & Webhooks ready',
  },
];

export function StickyWorkflowSection() {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();
  const [activeIdx, setActiveIdx] = useState(0);

  const { scrollYProgress } = useScroll({
    target: outerRef,
    offset: ['start start', 'end end'],
  });

  useMotionValueEvent(scrollYProgress, 'change', (v) => {
    if (reduced) return;
    const idx = Math.min(WORKFLOW_STEPS.length - 1, Math.max(0, Math.floor(v * WORKFLOW_STEPS.length)));
    setActiveIdx(idx);
  });

  const active = WORKFLOW_STEPS[activeIdx] ?? WORKFLOW_STEPS[0]!;

  return (
    <section
      id="workflow"
      className="scroll-mt-20 border-t border-white/[0.06] bg-black"
    >
      <div
        ref={outerRef}
        className={reduced ? 'py-20 px-4 sm:px-6' : 'relative py-20 lg:py-0 lg:h-[240vh] px-4 sm:px-6'}
      >
        <div
          className={
            reduced
              ? 'max-w-5xl mx-auto'
              : 'max-w-5xl mx-auto lg:sticky lg:top-20 lg:min-h-[82vh] lg:flex lg:flex-col lg:justify-center'
          }
        >
          <div className="text-center mb-12 lg:mb-14">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.2em] text-zinc-400">
              <RefreshCw className="h-3.5 w-3.5 text-zinc-400" />
              Your Video Workflow
            </p>
            <h2 className="mt-3 text-3xl sm:text-4xl lg:text-[48px] font-bold tracking-[-0.03em] leading-[1.1] text-white">
              <span className="inline-flex items-center gap-2.5">
                Hit
                <span className="inline-block h-5 w-5 sm:h-7 sm:w-7 rounded-full bg-[#ff3b30] shadow-[0_0_22px_rgba(255,59,48,0.85)]" />
                record.
              </span>
              <br />
              <span className="inline-flex flex-wrap items-center justify-center gap-2">
                CLIPPER takes it to
                <span className="inline-flex items-center gap-2">
                  <span className="inline-grid h-7 w-7 sm:h-9 sm:w-9 place-items-center rounded-full bg-[#a3e635] text-black shadow-[0_0_20px_rgba(163,230,53,0.45)]">
                    <Check className="h-4 w-4 sm:h-5 sm:w-5 stroke-[3]" />
                  </span>
                  posted
                </span>
              </span>
            </h2>
          </div>

          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left Vertical Step List */}
            <div className="lg:col-span-6 space-y-5">
              {WORKFLOW_STEPS.map((step, idx) => {
                const isActive = idx === activeIdx;
                return (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => setActiveIdx(idx)}
                    className="relative block w-full text-left pl-5 cursor-pointer"
                  >
                    {isActive ? (
                      reduced ? (
                        <span className="absolute left-0 top-0.5 bottom-0.5 w-[2.5px] rounded-full bg-white" />
                      ) : (
                        <motion.span
                          layoutId="workflow-active-bar"
                          transition={{ type: 'spring', stiffness: 420, damping: 36 }}
                          className="absolute left-0 top-0.5 bottom-0.5 w-[2.5px] rounded-full bg-white"
                        />
                      )
                    ) : null}
                    <p
                      className={`text-lg sm:text-xl font-semibold transition-colors ${
                        isActive ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'
                      }`}
                    >
                      {step.label}
                    </p>
                    {isActive ? (
                      <motion.p
                        key={`desc-${step.id}`}
                        initial={reduced ? false : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.25 }}
                        className="mt-2 text-sm text-zinc-400 leading-relaxed max-w-md"
                      >
                        {step.description}
                      </motion.p>
                    ) : null}
                  </button>
                );
              })}

              <div className="pt-3 pl-5">
                <Link
                  href="/studio"
                  className="inline-flex items-center justify-center rounded-full bg-white px-7 py-2.5 text-sm font-semibold text-black shadow-[0_0_26px_rgba(255,255,255,0.24)] hover:bg-zinc-100 transition-all"
                >
                  Start for free
                </Link>
              </div>
            </div>

            {/* Right Sticky Portrait Stage */}
            <div className="lg:col-span-6 flex justify-center">
              <div className="relative">
                <div className="relative w-[250px] sm:w-[295px] aspect-[9/16] rounded-[28px] overflow-hidden border border-white/[0.14] bg-black shadow-[0_28px_80px_rgba(0,0,0,0.8)]">
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={active.id}
                      initial={reduced ? false : { opacity: 0, scale: 1.03 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={reduced ? undefined : { opacity: 0, scale: 0.98 }}
                      transition={{ duration: 0.35 }}
                      className="h-full w-full"
                    >
                      <LazyVideo
                        src={active.video}
                        poster={active.poster}
                        autoPlay={!reduced}
                        muted
                        loop
                        playsInline
                        preload="none"
                        className="h-full w-full object-cover"
                      />
                    </motion.div>
                  </AnimatePresence>
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30" />
                  <span className="pointer-events-none absolute top-3.5 left-3.5 rounded-md bg-black/70 px-2 py-0.5 font-mono text-[10px] font-semibold text-white backdrop-blur">
                    CLIPPER
                  </span>
                  <div className="pointer-events-none absolute bottom-4 inset-x-3 text-center">
                    <span className="inline-block rounded-lg bg-black/60 px-2.5 py-1 text-xs font-extrabold uppercase tracking-tight text-lime-300 backdrop-blur-xs">
                      {active.pillMeta}
                    </span>
                  </div>
                </div>

                {/* Minimal Frosted-Glass Floating Step Pill */}
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={`badge-${active.id}`}
                    initial={reduced ? false : { opacity: 0, x: -16, y: 8 }}
                    animate={{ opacity: 1, x: 0, y: 0 }}
                    exit={reduced ? undefined : { opacity: 0, x: 12 }}
                    transition={{ duration: 0.32 }}
                    className={`absolute rounded-xl border border-white/15 bg-zinc-800/72 px-5 py-3 text-sm font-medium text-white shadow-[0_14px_40px_rgba(0,0,0,0.45)] backdrop-blur-xl ${
                      active.id === 'brand'
                        ? 'right-0 sm:-right-10 bottom-20'
                        : active.id === 'automate'
                          ? 'left-1/2 -translate-x-1/2 top-12'
                          : '-left-4 sm:-left-16 top-20'
                    }`}
                  >
                    {active.id === 'brand' ? (
                      <div className="space-y-2">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                          <Palette className="h-3.5 w-3.5 text-lime-300" />
                          <span>Brand Kit</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {['#a3e635', '#a855f7', '#ffffff', '#f59e0b'].map((sw) => (
                            <span
                              key={sw}
                              className="h-4 w-4 rounded-sm border border-white/25"
                              style={{ backgroundColor: sw }}
                            />
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 whitespace-nowrap">
                        {active.id === 'automate' ? (
                          <FolderSync className="h-4 w-4 text-lime-300" />
                        ) : active.id === 'clip' ? null : (
                          <Sparkles className="h-4 w-4 text-lime-300" />
                        )}
                        <span>{active.pillTitle}</span>
                      </div>
                    )}
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
