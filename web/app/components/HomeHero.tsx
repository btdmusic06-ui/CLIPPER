'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CalendarDays, Check, Palette, Sparkles } from 'lucide-react';
import { HeroImport } from './HeroImport';
import { AmbientHalo, HeroParallaxFrame } from './MotionReveal';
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
      className="relative pt-10 sm:pt-16 pb-10 px-4 sm:px-6 max-w-6xl mx-auto"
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
      <div className="relative z-10 grid lg:grid-cols-12 gap-8 lg:gap-10 items-center">
        {/* Left Copy + Import Bar */}
        <div className="lg:col-span-6 text-left">
          <p className="obsidian-pill-badge">
            #1 Local AI Editing &amp; Video Clipping Studio
          </p>

          <h1 className="mt-4 text-4xl sm:text-5xl lg:text-[58px] font-extrabold tracking-[-0.04em] leading-[1.04] text-white">
            <span className="block">Turn any footage into</span>
            <span className="relative block min-h-[1.12em] overflow-hidden">
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={currentTab.id}
                  initial={reduced ? false : { opacity: 0, y: 18, filter: 'blur(6px)' }}
                  animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                  exit={reduced ? undefined : { opacity: 0, y: -14, filter: 'blur(4px)' }}
                  transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
                  className="block text-white"
                >
                  {currentTab.headlineLine}
                </motion.span>
              </AnimatePresence>
            </span>
            <span className="block">10x faster</span>
          </h1>

          <p className="mt-4 text-sm sm:text-[15.5px] text-[#8E8E98] max-w-lg leading-relaxed">
            Paste a link or drop a raw take. CLIPPER transcribes, clips, captions, and exports to every platform locally in one click.
          </p>

          <HeroImport align="left" />
        </div>

        {/* Right Animated Stage */}
        <div className="lg:col-span-6">
          <HeroParallaxFrame><div className="relative clipper-hero-ambient rounded-[34px] border border-white/[0.16] p-4 sm:p-5 overflow-hidden min-h-[340px] sm:min-h-[410px] flex flex-col justify-center shadow-[0_32px_90px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.1)]">
            <AnimatePresence mode="wait" initial={false}>
              {currentTab.id === 'clips' ? (
                <motion.div
                  key="stage-clips"
                  initial={reduced ? false : { opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={reduced ? undefined : { opacity: 0, scale: 0.985 }}
                  transition={{ duration: 0.32 }}
                  className="relative -mx-4 sm:-mx-5 overflow-hidden py-2"
                >
                  <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-10 bg-gradient-to-r from-[#0B0B0F] to-transparent" />
                  <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-10 bg-gradient-to-l from-[#0B0B0F] to-transparent" />
                  <div
                    data-paused={paused || reduced ? 'true' : 'false'}
                    className="clipper-marquee-track clipper-marquee-slow"
                  >
                    {[0, 1].map((dup) => (
                      <div
                        key={dup}
                        aria-hidden={dup === 1 ? true : undefined}
                        className="flex shrink-0 gap-3 pr-3"
                      >
                        {HERO_PORTRAITS.map((card) => (
                          <div
                            key={`${dup}-${card.video}`}
                            className="relative w-[132px] sm:w-[154px] shrink-0 aspect-[9/16] rounded-2xl overflow-hidden border border-white/[0.14] bg-black shadow-xl"
                          >
                            <LazyVideo
                              src={card.video}
                              poster={card.poster}
                              autoPlay={!reduced}
                              muted
                              loop
                              playsInline
                              preload="none"
                              className="h-full w-full object-cover"
                            />
                            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/35" />
                            <span className="absolute right-2 top-2 rounded-full bg-cyan-300 px-1.5 py-0.5 font-mono text-[9px] font-bold text-black">
                              {card.score}
                            </span>
                            <span className="absolute bottom-2.5 inset-x-2 text-center font-extrabold uppercase tracking-tight text-[10px] text-white drop-shadow">
                              {card.label}
                            </span>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </motion.div>
              ) : null}

              {currentTab.id === 'edits' ? (
                <motion.div
                  key="stage-edits"
                  initial={reduced ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? undefined : { opacity: 0, y: -10 }}
                  transition={{ duration: 0.32 }}
                  className="space-y-3"
                >
                  <div className="relative aspect-video rounded-2xl overflow-hidden border border-white/[0.12] bg-black shadow-2xl">
                    <LazyVideo
                      src="/media/clipper-hero.mp4"
                      poster="/media/clipper-hero-poster.jpg"
                      autoPlay={!reduced}
                      muted
                      loop
                      playsInline
                      preload="none"
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute left-3 top-3 rounded-lg border border-white/15 bg-black/70 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-md">
                      Raw take
                    </span>
                    <span className="absolute bottom-3 right-3 rounded-lg border border-white/15 bg-black/70 px-2 py-0.5 font-mono text-[11px] text-zinc-200 backdrop-blur-md">
                      54:12
                    </span>
                  </div>
                  <div className="rounded-xl border border-white/[0.13] bg-black/60 p-2">
                    <div className="grid grid-cols-7 gap-1">
                      {Array.from({ length: 7 }).map((_, idx) => (
                        <div
                          key={idx}
                          className={`relative h-10 overflow-hidden rounded-md border ${
                            idx === 1 || idx === 4 ? 'border-cyan-400/80 ring-1 ring-cyan-400/40' : 'border-white/10 opacity-70'
                          }`}
                        >
                          <img
                            src="/media/clipper-hero-poster.jpg"
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        </div>
                      ))}
                    </div>
                    <p className="mt-2 text-center font-mono text-[11px] text-zinc-300">
                      <Sparkles className="mr-1 inline h-3 w-3 text-cyan-300" />
                      10 ranked moments found locally
                    </p>
                  </div>
                </motion.div>
              ) : null}

              {currentTab.id === 'scheduled' ? (
                <motion.div
                  key="stage-scheduled"
                  initial={reduced ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? undefined : { opacity: 0, y: -10 }}
                  transition={{ duration: 0.32 }}
                  className="space-y-2.5"
                >
                  <div className="flex items-center justify-between px-1 pb-1">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                      <CalendarDays className="h-4 w-4 text-cyan-300" /> Local Publishing Queue
                    </span>
                    <span className="font-mono text-[10px] text-zinc-400">4 platforms</span>
                  </div>
                  {SCHEDULE_PREVIEW.map((item) => (
                    <div
                      key={item.platform}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.13] bg-black/60 p-2.5"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={item.poster}
                          alt=""
                          className="h-12 w-9 shrink-0 rounded-lg object-cover border border-white/10"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-white">{item.platform}</p>
                          <p className="font-mono text-[10px] text-zinc-400">{item.time}</p>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-mono text-[10px] ${
                          item.ok
                            ? 'border border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
                            : 'border border-white/10 bg-white/[0.05] text-zinc-300'
                        }`}
                      >
                        {item.ok ? <Check className="h-3 w-3" /> : null}
                        {item.status}
                      </span>
                    </div>
                  ))}
                </motion.div>
              ) : null}

              {currentTab.id === 'brand' ? (
                <motion.div
                  key="stage-brand"
                  initial={reduced ? false : { opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={reduced ? undefined : { opacity: 0, scale: 0.98 }}
                  transition={{ duration: 0.32 }}
                  className="flex items-center justify-center gap-4"
                >
                  <div className="relative w-[176px] sm:w-[196px] aspect-[9/16] rounded-2xl overflow-hidden border border-white/15 bg-black shadow-2xl">
                    <LazyVideo
                      src="/media/clipper-v1.mp4"
                      poster="/media/clipper-v1-poster.jpg"
                      autoPlay={!reduced}
                      muted
                      loop
                      playsInline
                      preload="none"
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute left-2.5 top-2.5 rounded-md bg-black/70 px-2 py-0.5 font-mono text-[9px] font-semibold text-white">
                      CLIPPER
                    </span>
                    <span className="absolute right-2.5 top-2.5 rounded-md bg-cyan-300 px-1.5 py-0.5 font-mono text-[9px] font-bold text-black">
                      4K UHD
                    </span>
                    <span className="absolute bottom-3 inset-x-2 text-center text-xs font-extrabold uppercase text-cyan-300 drop-shadow">
                      ON-BRAND ALWAYS
                    </span>
                  </div>
                  <div className="hidden sm:block w-44 rounded-2xl border border-white/[0.1] bg-[#131318]/95 p-4 space-y-3 shadow-2xl">
                    <div className="flex items-center gap-2 text-xs font-semibold text-white">
                      <Palette className="h-3.5 w-3.5 text-cyan-300" /> Brand Kit
                    </div>
                    <div className="flex items-center gap-1.5">
                      {['#a3e635', '#a855f7', '#ffffff', '#18181b'].map((sw) => (
                        <span
                          key={sw}
                          className="h-6 w-6 rounded-full border border-white/20"
                          style={{ backgroundColor: sw }}
                        />
                      ))}
                    </div>
                    <div className="space-y-1 text-[11px] text-zinc-400">
                      <p className="rounded-lg bg-white/[0.04] px-2.5 py-1.5 text-zinc-200">Font: Inter Bold</p>
                      <p className="rounded-lg bg-white/[0.04] px-2.5 py-1.5 text-zinc-200">Style: Kinetic Pop</p>
                      <p className="rounded-lg bg-white/[0.04] px-2.5 py-1.5 text-zinc-200">Logo: Corner Lock</p>
                    </div>
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div></HeroParallaxFrame>
        </div>
      </div>

      {/* Bottom 4-Tab Progress Rail */}
      <div className="mt-8 sm:mt-10 grid grid-cols-2 md:grid-cols-4 gap-3 border-t border-white/[0.13] pt-3">
        {HERO_TABS.map((tab, idx) => {
          const active = idx === activeIdx;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveIdx(idx)}
              className="group relative pt-2.5 pb-1 text-center cursor-pointer focus-visible:outline-none"
            >
              <span className="pointer-events-none absolute inset-x-0 -top-[13px] h-[2px] bg-transparent overflow-hidden">
                {active ? (
                  reduced ? (
                    <span className="block h-full w-full bg-white" />
                  ) : (
                    <motion.span
                      key={`${tab.id}-${paused ? 'p' : 'r'}`}
                      initial={{ scaleX: paused ? 1 : 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: paused ? 0 : TAB_DURATION_MS / 1000, ease: 'linear' }}
                      style={{ transformOrigin: '0% 50%' }}
                      className="block h-full w-full bg-white"
                    />
                  )
                ) : null}
              </span>
              <span
                className={`text-xs sm:text-[13px] font-medium transition-colors ${
                  active ? 'text-white' : 'text-zinc-500 group-hover:text-zinc-300'
                }`}
              >
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
