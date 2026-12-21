'use client';

import { type FocusEvent as ReactFocusEvent, type PointerEvent as ReactPointerEvent, useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { LazyVideo } from './LazyVideo';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Disc3,
  Music,
  PlaySquare,
  Sparkles,
} from 'lucide-react';
import { Reveal } from './Reveal';
import { useReducedMotion } from './useReducedMotion';

type ClipDay = {
  day: string;
  poster: string;
  caption: string;
  accent?: string;
};

const WEEK_CLIPS: ClipDay[] = [
  { day: 'Mon', poster: '/media/clipper-v1-poster.jpg', caption: 'Best hook' },
  { day: 'Tue', poster: '/media/feat-cooking-poster.jpg', caption: '1-click cut' },
  { day: 'Wed', poster: '/media/creator-vertical-poster.jpg', caption: 'Face track' },
  { day: 'Thu', poster: '/media/sol-advertiser-poster.jpg', caption: 'Viral 96' },
  { day: 'Fri', poster: '/media/clipper-v2-poster.jpg', caption: 'Captions' },
  { day: 'Sat', poster: '/media/feat-dubbing-poster.jpg', caption: 'AI dubbing' },
  { day: 'Sun', poster: '/media/clipper-v3-poster.jpg', caption: '4K UHD' },
];

const TIMELINE_THUMBS = [
  '/media/clipper-hero-poster.jpg',
  '/media/clipper-podcast-poster.jpg',
  '/media/feat-podcast-duo-poster.jpg',
  '/media/clipper-hero-poster.jpg',
  '/media/clipper-podcast-poster.jpg',
  '/media/feat-podcast-duo-poster.jpg',
  '/media/clipper-hero-poster.jpg',
];

const TIMELINE_TICKS = ['00:05', '00:10', '00:15', '00:20', '00:25', '00:30', '00:35', '00:40'];

function WeekOfClipsStage({ reduced }: { reduced: boolean }) {
  const [phase, setPhase] = useState<0 | 1 | 2>(reduced ? 2 : 0);

  useEffect(() => {
    if (reduced) {
      setPhase(2);
      return;
    }
    const durations: Record<0 | 1 | 2, number> = { 0: 3400, 1: 3400, 2: 4600 };
    const timer = window.setTimeout(() => {
      setPhase((prev) => ((prev + 1) % 3) as 0 | 1 | 2);
    }, durations[phase]);
    return () => window.clearTimeout(timer);
  }, [phase, reduced]);

  const effectivePhase: 0 | 1 | 2 = reduced ? 2 : phase;

  return (
    <div className="relative mt-6 flex-1 min-h-[300px] sm:min-h-[330px] flex flex-col justify-center overflow-hidden">
      <AnimatePresence mode="wait" initial={false}>
        {effectivePhase === 0 ? (
          <motion.div
            key="phase-scan"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col items-center justify-center gap-6"
          >
            <div className="relative w-[210px] sm:w-[260px] aspect-video rounded-xl overflow-hidden border border-white/15 bg-black shadow-[0_18px_45px_rgba(0,0,0,0.65)]">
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
              <span className="absolute bottom-2 left-2 rounded-md bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-zinc-950 shadow">
                1:14:53
              </span>
            </div>

            <div className="w-full rounded-xl border border-white/[0.12] bg-black/55 p-2.5 sm:p-3">
              <div className="flex items-center justify-between font-mono text-[9px] text-zinc-400 pb-2 px-0.5">
                {TIMELINE_TICKS.map((tick) => (
                  <span key={tick}>{tick}</span>
                ))}
              </div>
              <div className="relative">
                <div className="grid grid-cols-7 gap-1.5">
                  {TIMELINE_THUMBS.map((src, i) => (
                    <div
                      key={i}
                      className="h-10 sm:h-11 rounded-md overflow-hidden border border-white/12 bg-zinc-900"
                    >
                      <img src={src} alt="" className="h-full w-full object-cover opacity-90" />
                    </div>
                  ))}
                </div>
                <div className="pointer-events-none absolute -top-3 bottom-[-4px] w-[1.5px] bg-white shadow-[0_0_10px_rgba(255,255,255,0.9)] clipper-playhead-sweep">
                  <span className="absolute -top-1 left-1/2 -translate-x-1/2 h-2.5 w-2.5 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)]" />
                </div>
              </div>
            </div>
          </motion.div>
        ) : effectivePhase === 1 ? (
          <motion.div
            key="phase-extract"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -14 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col items-center justify-center"
          >
            <motion.div
              initial={{ scale: 1.18, y: 8 }}
              animate={{ scale: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              className="relative w-[130px] sm:w-[155px] aspect-video rounded-lg overflow-hidden border border-white/15 bg-black shadow-lg"
            >
              <img
                src="/media/clipper-hero-poster.jpg"
                alt=""
                className="h-full w-full object-cover"
              />
              <span className="absolute bottom-1.5 left-1.5 rounded bg-white px-1.5 py-0.5 font-mono text-[8px] font-bold text-zinc-950">
                1:14:53
              </span>
            </motion.div>

            <div className="w-full mt-3 rounded-xl border border-white/[0.12] bg-black/55 p-2">
              <div className="flex items-center justify-between font-mono text-[8px] text-zinc-500 pb-1.5 px-0.5">
                {TIMELINE_TICKS.map((tick) => (
                  <span key={tick}>{tick}</span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {TIMELINE_THUMBS.map((src, i) => (
                  <div
                    key={i}
                    className={`h-8 sm:h-9 rounded overflow-hidden border ${
                      i === 6 ? 'border-blue-400/70' : 'border-white/12'
                    } bg-zinc-900`}
                  >
                    <img src={src} alt="" className="h-full w-full object-cover opacity-85" />
                  </div>
                ))}
              </div>
            </div>

            <div className="w-full px-2 grid grid-cols-7 gap-1.5">
              {WEEK_CLIPS.map((clip, i) => {
                const isHighlight = i === WEEK_CLIPS.length - 1;
                return (
                  <div key={clip.day} className="flex flex-col items-center">
                    <motion.span
                      initial={{ scaleY: 0, opacity: 0 }}
                      animate={{ scaleY: 1, opacity: 1 }}
                      transition={{ duration: 0.28, delay: i * 0.08 }}
                      style={{ transformOrigin: 'top' }}
                      className="block h-5 w-px bg-white/35"
                    />
                    <motion.div
                      initial={{ opacity: 0, y: -14 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.34, delay: 0.1 + i * 0.09, ease: [0.22, 1, 0.36, 1] }}
                      className={`relative w-full aspect-[9/15] rounded-lg overflow-hidden border border-white/15 shadow-md ${
                        isHighlight
                          ? 'bg-gradient-to-b from-blue-600 to-zinc-100 flex items-center justify-center p-1.5 text-center'
                          : 'bg-zinc-900'
                      }`}
                    >
                      {isHighlight ? (
                        <motion.span
                          initial={{ color: '#ffffff' }}
                          animate={{ color: '#09090b' }}
                          transition={{ duration: 0.5, delay: 1.05 }}
                          className="relative z-10 text-[9px] sm:text-[10px] font-bold leading-tight"
                        >
                          Ready in 1 click
                        </motion.span>
                      ) : (
                        <>
                          <img
                            src={clip.poster}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                          <span className="absolute bottom-1.5 inset-x-1 text-center text-[7px] sm:text-[8px] font-extrabold uppercase tracking-tight text-cyan-300 drop-shadow">
                            {clip.caption}
                          </span>
                        </>
                      )}
                      {isHighlight ? (
                        <motion.div
                          initial={{ opacity: 1 }}
                          animate={{ opacity: 0 }}
                          transition={{ duration: 0.55, delay: 0.85 }}
                          className="absolute inset-0 bg-blue-600"
                        />
                      ) : null}
                    </motion.div>
                  </div>
                );
              })}
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="phase-week"
            initial={reduced ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="relative w-full overflow-hidden py-4"
            style={{
              maskImage: 'linear-gradient(to right, transparent, black 6%, black 94%, transparent)',
              WebkitMaskImage:
                'linear-gradient(to right, transparent, black 6%, black 94%, transparent)',
            }}
          >
            <div className={reduced ? 'flex gap-3' : 'clipper-week-scroll gap-3'}>
              {(reduced ? WEEK_CLIPS : [...WEEK_CLIPS, ...WEEK_CLIPS]).map((clip, i) => (
                <div
                  key={`${clip.day}-${i}`}
                  className="flex flex-col items-center gap-2.5 shrink-0 w-[92px] sm:w-[116px]"
                >
                  <span className="rounded-md bg-white px-2.5 py-0.5 text-[11px] font-semibold text-zinc-950 shadow-md">
                    {clip.day}
                  </span>
                  <div className="relative w-full aspect-[9/15] rounded-xl overflow-hidden border border-white/15 bg-zinc-900 shadow-[0_14px_30px_rgba(0,0,0,0.55)]">
                    <img
                      src={clip.poster}
                      alt={`${clip.day} clip preview`}
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/10" />
                    <span className="absolute bottom-2 inset-x-1.5 text-center text-[10px] font-extrabold uppercase tracking-tight text-violet-300 drop-shadow">
                      {clip.caption}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const POLISHED_CAPTIONS = ['stop the scroll', 'auto captions!', 'studio polish'];

function RawPolishedStage({ reduced }: { reduced: boolean }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const resumeAtRef = useRef(0);
  const [splitPct, setSplitPct] = useState(50);
  const [showBroll, setShowBroll] = useState(true);
  const [captionIdx, setCaptionIdx] = useState(0);

  useEffect(() => {
    if (reduced) return;
    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      if (!draggingRef.current && Date.now() > resumeAtRef.current) {
        const elapsedSec = (now - start) / 1000;
        setSplitPct(50 + 30 * Math.sin(elapsedSec * 1.15));
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [reduced]);

  useEffect(() => {
    if (reduced) return;
    const brollTimer = window.setInterval(() => {
      setShowBroll((prev) => !prev);
    }, 3500);
    const captionTimer = window.setInterval(() => {
      setCaptionIdx((prev) => (prev + 1) % POLISHED_CAPTIONS.length);
    }, 1800);
    return () => {
      window.clearInterval(brollTimer);
      window.clearInterval(captionTimer);
    };
  }, [reduced]);

  const updateFromClientX = useCallback((clientX: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const rawPct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPct(Math.min(92, Math.max(8, rawPct)));
  }, []);

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    e.stopPropagation();
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientX(e.clientX);
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    e.stopPropagation();
    updateFromClientX(e.clientX);
  }

  function onPointerEnd(e: ReactPointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    resumeAtRef.current = Date.now() + 1800;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // pointer already released
    }
  }

  return (
    <div className="mt-6 flex-1 flex items-center justify-center">
      <div
        ref={containerRef}
        data-no-drag="true"
        role="slider"
        tabIndex={0}
        aria-label="Compare raw and polished clip"
        aria-valuemin={8}
        aria-valuemax={92}
        aria-valuenow={Math.round(splitPct)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            resumeAtRef.current = Date.now() + 3000;
            setSplitPct((v) => Math.max(8, v - 6));
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            resumeAtRef.current = Date.now() + 3000;
            setSplitPct((v) => Math.min(92, v + 6));
          }
        }}
        className="relative w-[215px] sm:w-[235px] h-[335px] sm:h-[365px] mx-auto rounded-[20px] overflow-hidden border border-white/[0.14] bg-black cursor-ew-resize touch-none select-none shadow-[0_18px_45px_rgba(0,0,0,0.6)] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
      >
        {/* Polished Base Layer (Right side) */}
        <div className="absolute inset-0">
          <LazyVideo
            src="/media/creator-vertical.mp4"
            poster="/media/creator-vertical-poster.jpg"
            autoPlay={!reduced}
            muted
            loop
            playsInline
            preload="none"
            className="h-full w-full object-cover saturate-[1.18] contrast-[1.08] brightness-[1.05]"
          />
          <AnimatePresence initial={false}>
            {showBroll ? (
              <motion.div
                key="polished-broll"
                initial={{ opacity: 0, y: 12, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.95 }}
                transition={{ duration: 0.35 }}
                className="pointer-events-none absolute right-3 bottom-14 w-[112px] aspect-[16/10] rounded-xl overflow-hidden shadow-lg border border-white/25 bg-black"
              >
                <LazyVideo
                  src="/media/feat-broll.mp4"
                  poster="/media/feat-broll-poster.jpg"
                  autoPlay={!reduced}
                  muted
                  loop
                  playsInline
                  preload="none"
                  className="h-full w-full object-cover"
                />
              </motion.div>
            ) : null}
          </AnimatePresence>
          <div className="pointer-events-none absolute inset-x-3 bottom-[42%] text-right">
            <span
              className="inline-block text-[17px] font-black italic tracking-tight text-[#a855f7] leading-none"
              style={{ textShadow: '0 2px 10px rgba(0,0,0,0.92), 0 0 2px rgba(0,0,0,0.95)' }}
            >
              {POLISHED_CAPTIONS[captionIdx]}
            </span>
          </div>
        </div>

        {/* Raw Top Layer (Clipped strictly to left of splitPct) */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
        >
          <LazyVideo
            src="/media/creator-vertical.mp4"
            poster="/media/creator-vertical-poster.jpg"
            autoPlay={!reduced}
            muted
            loop
            playsInline
            preload="none"
            className="h-full w-full object-cover saturate-[0.5] contrast-[0.86] brightness-[0.84] sepia-[0.08]"
          />
        </div>

        {/* Synchronized Divider + Outward Triangles */}
        <div
          className="pointer-events-none absolute inset-y-0 w-[1.5px] -translate-x-1/2 bg-white/95 shadow-[0_0_10px_rgba(255,255,255,0.85)]"
          style={{ left: `${splitPct}%` }}
        >
          <span
            aria-hidden="true"
            className="absolute top-1/2 right-2 -translate-y-1/2 text-[9px] text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]"
          >
            ◀
          </span>
          <span
            aria-hidden="true"
            className="absolute top-1/2 left-2 -translate-y-1/2 text-[9px] text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]"
          >
            ▶
          </span>
        </div>

        {/* Bottom Pills */}
        <span className="pointer-events-none absolute left-2.5 bottom-2.5 rounded-md bg-white/90 px-2.5 py-0.5 text-[11px] font-medium text-zinc-900 shadow">
          raw
        </span>
        <span className="pointer-events-none absolute right-2.5 bottom-2.5 rounded-md bg-white px-2.5 py-0.5 text-[11px] font-semibold text-zinc-950 shadow">
          polished
        </span>
      </div>
    </div>
  );
}

type QueueRow = {
  uid: number;
  net: string;
  time: string;
  title: string;
  badgeClass: string;
  glyph: string;
};

const BASE_QUEUE: Omit<QueueRow, 'uid'>[] = [
  {
    net: 'LinkedIn',
    time: '5:45 PM',
    title: 'Studio Workflow Deep Dive',
    badgeClass: 'bg-[#0A66C2] text-white font-bold text-[12px]',
    glyph: 'in',
  },
  {
    net: 'X',
    time: '2:15 PM',
    title: 'NVENC 4K Render Test',
    badgeClass: 'bg-zinc-900 border border-white/15 text-white font-semibold text-[13px]',
    glyph: '𝕏',
  },
  {
    net: 'Facebook',
    time: '7:30 PM',
    title: 'Founder Podcast Highlight',
    badgeClass: 'bg-[#1877F2] text-white font-bold text-[15px]',
    glyph: 'f',
  },
  {
    net: 'Instagram',
    time: '09:00 AM',
    title: '3-Second Hook Formula',
    badgeClass:
      'bg-gradient-to-tr from-[#f58529] via-[#dd2a7b] to-[#8134af] text-white text-[12px]',
    glyph: 'IG',
  },
  {
    net: 'YouTube',
    time: '10:30 AM',
    title: 'Local AI Engine Tour',
    badgeClass: 'bg-[#FF0000] text-white text-[11px]',
    glyph: 'YT',
  },
  {
    net: 'TikTok',
    time: '12:00 PM',
    title: '1-Click Kinetic Captions',
    badgeClass: 'bg-zinc-950 border border-white/15 text-white text-[11px]',
    glyph: 'TT',
  },
];

function PlatformBadge({ item }: { item: QueueRow }) {
  return (
    <span
      className={`shrink-0 grid h-8 w-8 place-items-center rounded-lg shadow-sm ${item.badgeClass}`}
      aria-hidden="true"
    >
      {item.glyph === 'IG' ? (
        <svg viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current" strokeWidth="2.2">
          <rect x="4" y="4" width="16" height="16" rx="4.5" />
          <circle cx="12" cy="12" r="3.5" />
          <circle cx="17" cy="7" r="0.8" fill="currentColor" stroke="none" />
        </svg>
      ) : item.glyph === 'YT' ? (
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current">
          <path d="M8 5.5v13l10.5-6.5L8 5.5z" />
        </svg>
      ) : item.glyph === 'TT' ? (
        <svg viewBox="0 0 24 24" className="h-4 w-4">
          <path
            d="M14.5 4v9.2a3.3 3.3 0 1 1-2.5-3.2V7.4a6 6 0 1 0 5 5.9V9.1a5.7 5.7 0 0 0 3 1V7.6a3.3 3.3 0 0 1-3-3.6h-2.5z"
            fill="#25F4EE"
            transform="translate(-0.7 -0.4)"
          />
          <path
            d="M14.5 4v9.2a3.3 3.3 0 1 1-2.5-3.2V7.4a6 6 0 1 0 5 5.9V9.1a5.7 5.7 0 0 0 3 1V7.6a3.3 3.3 0 0 1-3-3.6h-2.5z"
            fill="#FE2C55"
            transform="translate(0.7 0.4)"
            opacity="0.85"
          />
          <path
            d="M14.5 4v9.2a3.3 3.3 0 1 1-2.5-3.2V7.4a6 6 0 1 0 5 5.9V9.1a5.7 5.7 0 0 0 3 1V7.6a3.3 3.3 0 0 1-3-3.6h-2.5z"
            fill="#ffffff"
          />
        </svg>
      ) : (
        <span className="leading-none">{item.glyph}</span>
      )}
    </span>
  );
}

function AutopilotQueueStage({ reduced }: { reduced: boolean }) {
  const nextUidRef = useRef(BASE_QUEUE.length + 1);
  const [queue, setQueue] = useState<QueueRow[]>(() =>
    BASE_QUEUE.map((row, idx) => ({ ...row, uid: idx + 1 })),
  );
  const [topPosted, setTopPosted] = useState(true);

  useEffect(() => {
    if (reduced) {
      setTopPosted(true);
      return;
    }

    let flipTimer: number | undefined;
    const cycle = () => {
      setQueue((prev) => {
        if (prev.length === 0) return prev;
        const [first, ...rest] = prev;
        const nextRow: QueueRow = { ...first!, uid: nextUidRef.current++ };
        return [...rest, nextRow];
      });
      setTopPosted(false);
      flipTimer = window.setTimeout(() => {
        setTopPosted(true);
      }, 450);
    };

    const interval = window.setInterval(cycle, 2600);
    return () => {
      window.clearInterval(interval);
      if (flipTimer !== undefined) window.clearTimeout(flipTimer);
    };
  }, [reduced]);

  const visible = queue.slice(0, 4);

  return (
    <div
      className="mt-6 flex-1 relative overflow-hidden pt-2"
      style={{
        maskImage: 'linear-gradient(to bottom, black 72%, transparent 100%)',
        WebkitMaskImage: 'linear-gradient(to bottom, black 72%, transparent 100%)',
      }}
    >
      <div className="flex flex-col gap-3">
        <AnimatePresence mode="popLayout" initial={false}>
          {visible.map((row, idx) => {
            const isPosted = idx === 0 && (reduced || topPosted);
            return (
              <motion.div
                key={row.uid}
                layout={!reduced}
                initial={reduced ? false : { opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? undefined : { opacity: 0, y: -24 }}
                transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                className={`flex items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-3.5 transition-colors duration-300 ${
                  isPosted
                    ? 'bg-gradient-to-r from-white/[0.08] via-white/[0.06] to-violet-400/[0.14] border-cyan-400/25 shadow-[0_8px_28px_rgba(56,189,248,0.14)]'
                    : 'bg-white/[0.04] border-white/[0.07]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <PlatformBadge item={row} />
                  <div className="min-w-0">
                    <p className="font-mono text-[10px] text-zinc-400 leading-tight">{row.time}</p>
                    <p className="truncate text-[12px] font-medium text-zinc-100 mt-0.5">
                      {row.title}
                    </p>
                  </div>
                </div>
                <span
                  className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[10px] transition-all duration-300 ${
                    isPosted
                      ? 'bg-cyan-400/20 text-cyan-300 shadow-[0_0_12px_rgba(56,189,248,0.34)]'
                      : 'bg-white/[0.05] text-zinc-400'
                  }`}
                >
                  {isPosted ? <Check className="h-3 w-3 stroke-[2.5]" /> : null}
                  {isPosted ? 'Posted' : 'Scheduled'}
                </span>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </div>
  );
}

type BrandTile = {
  id: string;
  label: string;
  accent: string;
  tintBg: string;
};

const BRAND_TILES: BrandTile[] = [
  { id: 'colors', label: 'Brand colors', accent: '#2dd4bf', tintBg: 'rgba(45,212,191,0.16)' },
  { id: 'logo', label: 'Logo', accent: '#a855f7', tintBg: 'rgba(168,85,247,0.2)' },
  { id: 'intro', label: 'Intro & outro', accent: '#c084fc', tintBg: 'rgba(251,191,36,0.16)' },
  { id: 'music', label: 'Music', accent: '#c084fc', tintBg: 'rgba(192,132,252,0.16)' },
];

function BrandKitStage({ reduced }: { reduced: boolean }) {
  const [activeTile, setActiveTile] = useState(0);

  useEffect(() => {
    if (reduced) return;
    const timer = window.setInterval(() => {
      setActiveTile((prev) => (prev + 1) % BRAND_TILES.length);
    }, 2400);
    return () => window.clearInterval(timer);
  }, [reduced]);

  const active = BRAND_TILES[activeTile] ?? BRAND_TILES[0]!;

  return (
    <div data-no-drag="true" className="mt-6 flex-1 flex flex-col justify-end gap-5">
      <div
        className="relative aspect-[16/10] rounded-2xl overflow-hidden border bg-black transition-colors duration-500"
        style={{
          borderColor: `${active.accent}66`,
          boxShadow: `0 16px 40px -12px ${active.tintBg}`,
        }}
      >
        <LazyVideo
          src="/media/sol-broadcast.mp4"
          poster="/media/sol-broadcast-poster.jpg"
          autoPlay={!reduced}
          muted
          loop
          playsInline
          preload="none"
          className="h-full w-full object-cover"
        />
        <div
          className="pointer-events-none absolute inset-0 transition-opacity duration-500"
          style={{
            background: `radial-gradient(65% 75% at 85% 20%, ${active.tintBg}, transparent 68%), linear-gradient(to top, rgba(0,0,0,0.72), transparent 55%)`,
          }}
        />
        <span
          className="absolute left-2.5 top-2.5 rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold text-white backdrop-blur"
          style={{ backgroundColor: 'rgba(0,0,0,0.62)', border: `1px solid ${active.accent}55` }}
        >
          16:9
        </span>
        {/* Circular glowing geometric C watermark */}
        <motion.span
          animate={{ scale: activeTile === 1 ? 1.18 : 1 }}
          transition={{ duration: 0.35 }}
          className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full border bg-black/55 font-black text-xs backdrop-blur"
          style={{
            borderColor: active.accent,
            color: active.accent,
            boxShadow: `0 0 ${activeTile === 1 ? '18px' : '10px'} ${active.accent}66`,
          }}
        >
          C
        </motion.span>
        <div className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[11px] font-bold leading-tight text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
          Stay on brand,
          <br />
          every time
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-2.5 text-center text-[11px] font-bold text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
          Your fonts,{' '}
          <span style={{ color: active.accent }} className="transition-colors duration-300">
            your style
          </span>
        </div>
      </div>

      <div>
        <p className="text-xs font-medium text-zinc-400 mb-2.5">Brand kit</p>
        <div className="grid grid-cols-4 gap-2.5">
          {BRAND_TILES.map((tile, idx) => {
            const isActive = idx === activeTile;
            return (
              <button
                key={tile.id}
                type="button"
                onClick={() => setActiveTile(idx)}
                className={`flex flex-col items-center gap-2 rounded-xl border py-3 px-1.5 text-center transition-all cursor-pointer ${
                  isActive
                    ? 'bg-white/[0.10] border-white/30 text-white'
                    : 'bg-black/40 border-white/[0.13] text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200'
                }`}
                style={
                  isActive
                    ? { boxShadow: `0 0 22px ${tile.tintBg}, inset 0 0 0 1px ${tile.accent}33` }
                    : undefined
                }
              >
                <span className="grid h-7 w-7 place-items-center">
                  {tile.id === 'colors' ? (
                    <span className="relative flex items-center justify-center w-6 h-4">
                      <span className="h-4 w-4 rounded-full bg-white/95 -mr-1.5" />
                      <span
                        className="h-4 w-4 rounded-full opacity-90 border border-black/30"
                        style={{ backgroundColor: tile.accent }}
                      />
                    </span>
                  ) : tile.id === 'logo' ? (
                    <span
                      className="grid h-6 w-6 place-items-center rounded-full border text-[10px] font-black"
                      style={{
                        borderColor: tile.accent,
                        color: tile.accent,
                        backgroundColor: 'rgba(0,0,0,0.5)',
                      }}
                    >
                      C
                    </span>
                  ) : tile.id === 'intro' ? (
                    <PlaySquare className="h-5 w-5" style={{ color: isActive ? tile.accent : undefined }} />
                  ) : (
                    <Music className="h-5 w-5" style={{ color: isActive ? tile.accent : undefined }} />
                  )}
                </span>
                <span className="text-[10px] font-medium leading-tight">{tile.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

type WordCluster = {
  word: string;
  filler?: boolean;
  bars: number[];
};

const WORD_CLUSTERS: WordCluster[] = [
  { word: 'take', bars: [24, 52, 74, 48, 30] },
  { word: 'um', filler: true, bars: [38, 66, 78, 56] },
  { word: 'control', bars: [42, 82, 96, 70, 44] },
  { word: 'uh', filler: true, bars: [34, 58, 64, 36] },
  { word: 'of', bars: [26, 48, 62, 34] },
  { word: 'clips', bars: [40, 76, 88, 60, 28] },
];

function SpeechCleanupStage({ reduced }: { reduced: boolean }) {
  const [enhanced, setEnhanced] = useState(true);
  const pauseUntilRef = useRef(0);

  useEffect(() => {
    if (reduced) return;
    const timer = window.setInterval(() => {
      if (Date.now() < pauseUntilRef.current) return;
      setEnhanced((prev) => !prev);
    }, 3200);
    return () => window.clearInterval(timer);
  }, [reduced]);

  function handleToggle() {
    pauseUntilRef.current = Date.now() + 8000;
    setEnhanced((prev) => !prev);
  }

  return (
    <div data-no-drag="true" className="mt-6 flex-1 flex flex-col items-center justify-center">
      <button
        type="button"
        onClick={handleToggle}
        aria-pressed={enhanced}
        className={`inline-flex items-center gap-2.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition-all cursor-pointer ${
          enhanced
            ? 'border-cyan-400/35 bg-white/[0.08] text-white shadow-[0_0_24px_rgba(168,85,247,0.2)]'
            : 'border-white/[0.12] bg-white/[0.04] text-zinc-300 hover:bg-white/[0.07]'
        }`}
      >
        <span
          className={`grid h-6 w-6 place-items-center rounded-lg transition-colors ${
            enhanced ? 'bg-cyan-400/20 text-cyan-300' : 'bg-white/[0.08] text-zinc-400'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
        </span>
        <span>Speech enhancement</span>
      </button>

      <div className="mt-10 w-full rounded-2xl border border-white/[0.07] bg-black/45 px-3 sm:px-4 pt-8 pb-5">
        <div className="flex items-end justify-between gap-1.5 px-1">
          {WORD_CLUSTERS.map((cluster, cIdx) => {
            const cut = enhanced && Boolean(cluster.filler);
            return (
              <div
                key={cluster.word}
                className="relative flex flex-col items-center gap-3 flex-1 min-w-0"
              >
                {cluster.filler ? (
                  <>
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute -left-0.5 -top-5 bottom-6 w-px transition-opacity duration-300 ${
                        cut ? 'bg-white/60 opacity-100' : 'bg-white/25 opacity-60'
                      }`}
                    >
                      <span className="absolute -top-1 left-1/2 -translate-x-1/2 h-1.5 w-1.5 rounded-full bg-white" />
                    </span>
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute -right-0.5 -top-5 bottom-6 w-px transition-opacity duration-300 ${
                        cut ? 'bg-white/60 opacity-100' : 'bg-white/25 opacity-60'
                      }`}
                    >
                      <span className="absolute -top-1 left-1/2 -translate-x-1/2 h-1.5 w-1.5 rounded-full bg-white" />
                    </span>
                  </>
                ) : null}

                <div className="flex items-end justify-center gap-[3px] h-16">
                  {cluster.bars.map((heightPct, bIdx) => (
                    <span
                      key={bIdx}
                      className={`w-[2.5px] rounded-full transition-all duration-500 ${
                        cut
                          ? 'bg-rose-400/35'
                          : cluster.filler
                            ? 'bg-zinc-300/80'
                            : 'bg-white shadow-[0_0_6px_rgba(255,255,255,0.4)] clipper-wave-pulse'
                      }`}
                      style={{
                        height: cut ? '14%' : `${heightPct}%`,
                        animationDelay: `${(cIdx * 0.21 + bIdx * 0.13).toFixed(2)}s`,
                      }}
                    />
                  ))}
                </div>

                <span
                  className={`font-mono text-[10px] truncate transition-all duration-300 ${
                    cut ? 'text-zinc-600 line-through' : 'text-zinc-300'
                  }`}
                >
                  {cluster.word}
                </span>
              </div>
            );
          })}
        </div>
        <p className="mt-4 text-center font-mono text-[10px] text-zinc-400">
          {enhanced ? 'Fillers cut · −14 LUFS loudness normalized' : 'Original waveform (fillers kept)'}
        </p>
      </div>
    </div>
  );
}

function clampScroll(value: number, max: number) {
  return Math.max(0, Math.min(value, max));
}

export function ActionFeatureStrip() {
  const sectionRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const reelRef = useRef<{ distance: number; top: number } | null>(null);
  const dragStateRef = useRef({ active: false, startX: 0, startScrollLeft: 0 });
  const reduced = useReducedMotion();
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(true);

  const updateBounds = useCallback(() => {
    const track = scrollRef.current;
    if (!track) return;
    setCanPrev(track.scrollLeft > 2);
    setCanNext(track.scrollLeft + track.clientWidth < track.scrollWidth - 2);
  }, []);

  useEffect(() => {
    const section = sectionRef.current;
    const panel = panelRef.current;
    const track = scrollRef.current;
    if (!section || !panel || !track) return;

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;

    const syncScroll = () => {
      const reel = reelRef.current;
      if (!reel) return;
      const offset = reel.top - section.getBoundingClientRect().top;
      track.scrollLeft = clampScroll(offset, reel.distance);
    };

    const measure = () => {
      const distance = track.scrollWidth - track.clientWidth;
      if (motion.matches || distance <= 2) {
        reelRef.current = null;
        delete section.dataset.pinned;
        section.style.removeProperty('--reel-distance');
        section.style.removeProperty('--reel-top');
        updateBounds();
        return;
      }

      section.dataset.pinned = '';
      // Keep the cards and controls visible on shorter screens as the heading scrolls up.
      const top = Math.min(72, document.documentElement.clientHeight - panel.offsetHeight);
      reelRef.current = { distance, top };
      section.style.setProperty('--reel-distance', `${distance}px`);
      section.style.setProperty('--reel-top', `${top}px`);
      syncScroll();
      updateBounds();
    };

    function onPageScroll() {
      if (!reelRef.current || frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        syncScroll();
      });
    }

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(panel);
    observer.observe(track);
    if (track.firstElementChild) observer.observe(track.firstElementChild);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', onPageScroll, { passive: true });
    motion.addEventListener('change', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', onPageScroll);
      motion.removeEventListener('change', measure);
      window.cancelAnimationFrame(frame);
    };
  }, [updateBounds]);

  function scrollReelTo(left: number, behavior: ScrollBehavior) {
    const section = sectionRef.current;
    const reel = reelRef.current;
    if (!section || !reel) return;
    const start = window.scrollY + section.getBoundingClientRect().top - reel.top;
    window.scrollTo({ top: start + clampScroll(left, reel.distance), behavior });
  }

  function scrollByCard(dir: -1 | 1) {
    const track = scrollRef.current;
    if (!track) return;
    const left = track.scrollLeft + dir * Math.min(430, track.clientWidth - 32);
    if (reelRef.current) {
      scrollReelTo(left, 'smooth');
    } else {
      track.scrollTo({ left, behavior: reduced ? 'instant' : 'smooth' });
    }
  }

  function onTrackFocus(event: ReactFocusEvent<HTMLDivElement>) {
    const track = event.currentTarget;
    const card = event.target.closest('article');
    if (!reelRef.current || !card) return;
    const trackBounds = track.getBoundingClientRect();
    const cardBounds = card.getBoundingClientRect();
    if (cardBounds.left < trackBounds.left || cardBounds.right > trackBounds.right) {
      scrollReelTo(track.scrollLeft + cardBounds.left - trackBounds.left - 16, 'instant');
    }
  }
  function onTrackPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (reelRef.current || e.pointerType !== 'mouse' || e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-no-drag="true"], button, a, input, [role="slider"]')) {
      return;
    }
    const el = scrollRef.current;
    if (!el) return;
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
    };
  }

  function onTrackPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!dragStateRef.current.active) return;
    const el = scrollRef.current;
    if (!el) return;
    const dx = e.clientX - dragStateRef.current.startX;
    el.scrollLeft = dragStateRef.current.startScrollLeft - dx;
  }

  function onTrackPointerEnd() {
    dragStateRef.current.active = false;
  }

  const cardBase =
    'shrink-0 snap-start rounded-[24px] border border-white/[0.13] bg-[#18181b] p-6 sm:p-7 flex flex-col justify-between h-[470px] sm:h-[510px] overflow-hidden';

  return (
    <div id="editing-tools" data-story="feature-reel" ref={sectionRef}>
      <section ref={panelRef} aria-labelledby="editing-tools-title" className="py-16 sm:py-24 border-t border-white/[0.06] overflow-x-clip">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 text-center">
          <Reveal>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.2em] text-zinc-400">
              <Disc3 className="h-3.5 w-3.5 text-zinc-400" />
              Editing tools in action
            </p>
            <h2 id="editing-tools-title" className="mt-3 text-3xl sm:text-4xl lg:text-[46px] font-bold tracking-[-0.03em] leading-[1.08] text-white max-w-2xl mx-auto">
              See what changes between the raw take and the final cut.
            </h2>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-zinc-300">Explore clip selection, caption styling, audio cleanup, and branding.</p>
          </Reveal>
        </div>

        <div
          ref={scrollRef}
          data-reel-track
          onFocusCapture={onTrackFocus}
          onScroll={updateBounds}
          onPointerDown={onTrackPointerDown}
          onPointerMove={onTrackPointerMove}
          onPointerUp={onTrackPointerEnd}
          onPointerCancel={onTrackPointerEnd}
          onPointerLeave={onTrackPointerEnd}
          className="mt-12 overflow-x-auto no-scrollbar snap-x snap-mandatory cursor-grab active:cursor-grabbing select-none px-4 sm:px-8 lg:px-[max(2rem,calc((100vw-1152px)/2))]"
        >
          <div className="flex gap-5 w-max pb-2">
            {/* Card 1: Wider — One long video becomes a week of clips */}
            <article className={`${cardBase} w-[330px] sm:w-[540px] lg:w-[620px]`}>
              <h3 className="text-[20px] sm:text-[23px] font-semibold tracking-[-0.02em] leading-[1.2] text-white max-w-[320px]">
                One long video becomes a week of clips, in one click
              </h3>
              <WeekOfClipsStage reduced={reduced} />
            </article>

            {/* Card 2: Raw -> Polished Synchronized Split */}
            <article className={`${cardBase} w-[300px] sm:w-[375px] lg:w-[405px]`}>
              <h3 className="text-[20px] sm:text-[23px] font-semibold tracking-[-0.02em] leading-[1.2] text-white max-w-[320px]">
                Record it rough.
                <br />
                Post it polished
              </h3>
              <RawPolishedStage reduced={reduced} />
            </article>

            {/* Card 3: Autopilot Content Pipeline */}
            <article className={`${cardBase} w-[300px] sm:w-[375px] lg:w-[405px]`}>
              <h3 className="text-[20px] sm:text-[23px] font-semibold tracking-[-0.02em] leading-[1.2] text-white max-w-[320px]">
                Your whole content pipeline, on autopilot, across every platform
              </h3>
              <AutopilotQueueStage reduced={reduced} />
            </article>

            {/* Card 4: Brand Kits */}
            <article className={`${cardBase} w-[300px] sm:w-[375px] lg:w-[405px]`}>
              <h3 className="text-[20px] sm:text-[23px] font-semibold tracking-[-0.02em] leading-[1.2] text-white max-w-[320px]">
                Every video on brand, for every brand you run
              </h3>
              <BrandKitStage reduced={reduced} />
            </article>

            {/* Card 5: Speech Enhancement Waveform */}
            <article className={`${cardBase} w-[300px] sm:w-[375px] lg:w-[405px]`}>
              <h3 className="text-[20px] sm:text-[23px] font-semibold tracking-[-0.02em] leading-[1.2] text-white max-w-[320px]">
                Sound like you nailed it in one take. Remove filler, dead air
              </h3>
              <SpeechCleanupStage reduced={reduced} />
            </article>
          </div>
        </div>

        <div data-reel-controls className="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => scrollByCard(-1)}
            disabled={!canPrev}
            aria-label="Scroll features left"
            className={`grid h-9 w-9 place-items-center rounded-full border border-white/12 bg-[#0B0B0F] text-zinc-200 transition-all ${
              canPrev ? 'hover:bg-white/[0.1] cursor-pointer opacity-100' : 'opacity-35 cursor-not-allowed'
            }`}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollByCard(1)}
            disabled={!canNext}
            aria-label="Scroll features right"
            className={`grid h-9 w-9 place-items-center rounded-full border border-white/12 bg-[#0B0B0F] text-zinc-200 transition-all ${
              canNext ? 'hover:bg-white/[0.1] cursor-pointer opacity-100' : 'opacity-35 cursor-not-allowed'
            }`}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </section>
    </div>
  );
}
