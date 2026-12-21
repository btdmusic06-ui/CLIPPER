'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CalendarDays, Check, Palette, Sparkles } from 'lucide-react';
import { HeroImport } from './HeroImport';
import { AmbientHalo, HeroParallaxFrame, OBSIDIAN_EASE } from './MotionReveal';
import { useReducedMotion } from './useReducedMotion';
import { LazyVideo } from './LazyVideo';

type HeroTab = {
  id: 'clips' | 'edits' | 'scheduled' | 'brand';
  label: string;
  headlineLine: string;
};

const HERO_TABS: HeroTab[] = [
  { id: 'clips', label: 'Short clips', headlineLine: '10 viral clips' },
  { id: 'edits', label: 'Full edits', headlineLine: 'a polished interview' },
  { id: 'scheduled', label: 'Scheduled posts', headlineLine: 'a week of posts' },
  { id: 'brand', label: 'On-brand videos', headlineLine: 'studio-ready reels' },
];

const HERO_PORTRAITS = [
  { video: '/media/feat-cooking.mp4', poster: '/media/feat-cooking-poster.jpg', score: '96', label: 'READY TO GO' },
  { video: '/media/sol-advertiser.mp4', poster: '/media/sol-advertiser-poster.jpg', score: '94', label: 'HOOK FIRST' },
  { video: '/media/sol-ecommerce.mp4', poster: '/media/sol-ecommerce-poster.jpg', score: '92', label: '4K EXPORT' },
  { video: '/media/feat-dubbing.mp4', poster: '/media/feat-dubbing-poster.jpg', score: '95', label: 'CAPTIONS ON' },
  { video: '/media/creator-vertical.mp4', poster: '/media/creator-vertical-poster.jpg', score: '91', label: 'TRACKED 9:16' },
];

const SCHEDULE_PREVIEW = [
  { platform: 'YouTube Shorts', time: 'Today · 12:00 PM', status: 'Posted', ok: true, poster: '/media/feat-cooking-poster.jpg' },
  { platform: 'TikTok', time: 'Today · 6:00 PM', status: 'Scheduled', ok: false, poster: '/media/sol-advertiser-poster.jpg' },
  { platform: 'Instagram Reels', time: 'Today · 8:30 PM', status: 'Scheduled', ok: false, poster: '/media/sol-ecommerce-poster.jpg' },
  { platform: 'LinkedIn', time: 'Tomorrow · 9:00 AM', status: 'Scheduled', ok: false, poster: '/media/feat-dubbing-poster.jpg' },
];

const TAB_DURATION_MS = 6000;

export function HomeHero() {
  const reduced = useReducedMotion();
  const [activeIdx, setActiveIdx] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (reduced || paused) return;
    const timer = window.setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % HERO_TABS.length);
    }, TAB_DURATION_MS);
    return () => window.clearInterval(timer);
  }, [reduced, paused]);

  const currentTab = HERO_TABS[activeIdx] ?? HERO_TABS[0]!;

  return (
    <section
      className="relative pt-6 sm:pt-10 pb-14 px-3 sm:px-6 max-w-6xl mx-auto"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setPaused(false);
        }
      }}
    >
      <AmbientHalo variant="hero" />

      <HeroParallaxFrame>
        {/* ZYNO Electric Blue Outer Frame -> Pitch-Black Rounded Stage */}
        <div className="stage-frame-blue">
          <div className="stage-inner-blue px-5 sm:px-10 lg:px-14 pt-12 sm:pt-16 pb-8 sm:pb-12">
            {/* Unmistakable Glowing White + Electric Blue Neon Crescent / Horizon Arch */}
            <div aria-hidden="true" className="neon-arch-blue" />
            <div aria-hidden="true" className="neon-arch-horizon" />

            {/* Subtle top grid catch-light */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_50%_at_50%_0%,rgba(56,189,248,0.16),transparent_65%)]"
            />

            {/* Centered High-Impact Display Copy */}
            <div className="relative z-10 text-center max-w-3xl mx-auto">
              <p className="obsidian-pill-badge border-sky-400/35 bg-sky-500/10 text-sky-100">
                <Sparkles className="h-3.5 w-3.5 text-sky-300" />
                #1 Local AI Editing &amp; Video Clipping Studio
              </p>

              <h1 className="mt-5 text-4xl sm:text-6xl lg:text-[66px] font-extrabold tracking-[-0.04em] leading-[1.02] text-white drop-shadow-[0_6px_30px_rgba(37,99,235,0.45)]">
                <span className="block">Turn any footage into</span>
                <span className="relative block min-h-[1.12em] overflow-hidden">
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={currentTab.id}
                      initial={reduced ? false : { opacity: 0, y: 20, filter: 'blur(6px)' }}
                      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                      exit={reduced ? undefined : { opacity: 0, y: -14, filter: 'blur(4px)' }}
                      transition={{ duration: 0.42, ease: OBSIDIAN_EASE }}
                      className="block bg-gradient-to-b from-white via-white to-sky-200 bg-clip-text text-transparent"
                    >
                      {currentTab.headlineLine}
                    </motion.span>
                  </AnimatePresence>
                </span>
                <span className="block">10x faster</span>
              </h1>

              <p className="mt-5 text-sm sm:text-base text-zinc-300/90 max-w-xl mx-auto leading-relaxed">
                Paste a link or drop a raw take. CLIPPER transcribes, clips, captions, and exports to every platform locally on your GPU in one click.
              </p>

              {/* Centered Frosted Glass Import Bar + Solid White Pill CTA */}
              <div className="mt-7">
                <HeroImport align="center" />
              </div>

              {/* Compact Mode Switcher Pills */}
              <div className="mt-7 inline-flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-white/[0.14] bg-black/60 backdrop-blur-xl p-1.5">
                {HERO_TABS.map((tab, idx) => {
                  const active = idx === activeIdx;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveIdx(idx)}
                      className={
                        'cursor-pointer rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-all duration-300 ' +
                        (active
                          ? 'bg-white text-black shadow-[0_0_24px_rgba(56,189,248,0.5)]'
                          : 'text-zinc-300 hover:text-white hover:bg-white/[0.08]')
                      }
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Overlapping Translucent Frosted Bento Cards at Lower Stage */}
            <div className="relative z-10 mt-10 sm:mt-12 rounded-[26px] border border-white/[0.14] bg-black/65 backdrop-blur-2xl p-4 sm:p-5 shadow-[0_28px_80px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.12)] overflow-hidden">
              <AnimatePresence mode="wait" initial={false}>
                {currentTab.id === 'clips' ? (
                  <motion.div
                    key="stage-clips"
                    initial={reduced ? false : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? undefined : { opacity: 0, y: -8 }}
                    transition={{ duration: 0.36, ease: OBSIDIAN_EASE }}
                    className="relative -mx-4 sm:-mx-5 overflow-hidden py-1"
                  >
                    <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-12 bg-gradient-to-r from-black to-transparent" />
                    <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-gradient-to-l from-black to-transparent" />
                    <div
                      data-paused={paused || reduced ? 'true' : 'false'}
                      className="clipper-marquee-track clipper-marquee-slow"
                    >
                      {[0, 1].map((dup) => (
                        <div key={dup} className="flex items-center gap-3.5 pr-3.5">
                          {HERO_PORTRAITS.map((card, i) => (
                            <div
                              key={dup + '-' + i}
                              className="relative w-[150px] sm:w-[172px] aspect-[9/16] rounded-[20px] overflow-hidden border border-white/[0.16] bg-[#0B0D14] shrink-0 shadow-[0_18px_40px_rgba(0,0,0,0.7)]"
                            >
                              <LazyVideo
                                src={card.video}
                                poster={card.poster}
                                className="h-full w-full object-cover"
                              />
                              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/45 to-transparent p-2.5 flex items-center justify-between">
                                <span className="rounded-full bg-white/15 backdrop-blur-md border border-white/20 px-2 py-0.5 font-mono text-[9.5px] font-semibold text-white">
                                  {card.label}
                                </span>
                                <span className="rounded-full bg-sky-400/20 border border-sky-300/45 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-200">
                                  {card.score}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  </motion.div>
                ) : currentTab.id === 'edits' ? (
                  <motion.div
                    key="stage-edits"
                    initial={reduced ? false : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? undefined : { opacity: 0, y: -8 }}
                    transition={{ duration: 0.36, ease: OBSIDIAN_EASE }}
                    className="grid sm:grid-cols-12 gap-4 items-center"
                  >
                    <div className="sm:col-span-7 relative aspect-video rounded-[18px] overflow-hidden border border-white/[0.15] bg-black">
                      <LazyVideo
                        src="/media/clipper-hero.mp4"
                        poster="/media/clipper-hero-poster.jpg"
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute top-3 left-3 rounded-full bg-black/75 border border-sky-400/40 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-sky-200">
                        Multi-track Timeline · 4K NVENC
                      </span>
                    </div>
                    <div className="sm:col-span-5 space-y-2.5 text-left">
                      <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-sky-300">
                        Full Edit Pipeline
                      </p>
                      <h3 className="text-lg font-bold text-white">
                        Transcript cuts, B-roll &amp; active-speaker lock
                      </h3>
                      <p className="text-xs text-zinc-400 leading-relaxed">
                        Delete filler words like a doc, attach B-roll cutaways, and hand off FCPXML 1.9 straight into Premiere or DaVinci.
                      </p>
                    </div>
                  </motion.div>
                ) : currentTab.id === 'scheduled' ? (
                  <motion.div
                    key="stage-scheduled"
                    initial={reduced ? false : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? undefined : { opacity: 0, y: -8 }}
                    transition={{ duration: 0.36, ease: OBSIDIAN_EASE }}
                    className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3"
                  >
                    {SCHEDULE_PREVIEW.map((item) => (
                      <div
                        key={item.platform}
                        className="rounded-[18px] border border-white/[0.14] bg-white/[0.04] p-3 text-left flex items-center gap-3"
                      >
                        <img
                          src={item.poster}
                          alt={item.platform}
                          className="h-12 w-9 rounded-lg object-cover border border-white/15 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">{item.platform}</p>
                          <p className="text-[11px] text-zinc-400 flex items-center gap-1 mt-0.5">
                            <CalendarDays className="h-3 w-3 text-sky-300 shrink-0" />
                            <span className="truncate">{item.time}</span>
                          </p>
                          <span
                            className={
                              'mt-1.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-mono ' +
                              (item.ok
                                ? 'bg-sky-400/20 border border-sky-300/40 text-sky-200'
                                : 'bg-white/10 border border-white/15 text-zinc-300')
                            }
                          >
                            {item.ok ? <Check className="h-2.5 w-2.5" /> : null}
                            {item.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </motion.div>
                ) : (
                  <motion.div
                    key="stage-brand"
                    initial={reduced ? false : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? undefined : { opacity: 0, y: -8 }}
                    transition={{ duration: 0.36, ease: OBSIDIAN_EASE }}
                    className="grid sm:grid-cols-3 gap-3 text-left"
                  >
                    {[
                      { title: 'Saved Fonts & Colors', desc: 'Lock brand typography, stroke width, and active word highlight once in SQLite.' },
                      { title: 'Logo Watermark & Intro', desc: 'Auto-place PNG overlays and stingers across every 9:16, 1:1, and 16:9 export.' },
                      { title: 'One-Click Presets', desc: 'Switch between client Brand Kits with zero re-styling per project.' },
                    ].map((b) => (
                      <div key={b.title} className="rounded-[18px] border border-white/[0.14] bg-white/[0.04] p-4">
                        <Palette className="h-4 w-4 text-sky-300" />
                        <p className="mt-2.5 text-sm font-semibold text-white">{b.title}</p>
                        <p className="mt-1 text-xs text-zinc-400 leading-relaxed">{b.desc}</p>
                      </div>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </HeroParallaxFrame>
    </section>
  );
}
