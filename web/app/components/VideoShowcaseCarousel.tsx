'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Pause, Play } from 'lucide-react';
import { LazyVideo } from './LazyVideo';

type ShowcaseClip = {
  id: string;
  video: string;
  poster: string;
  category: string;
  score: string;
  resolution: string;
  duration: string;
  words: string[];
  accentWord: string;
};

const SHOWCASE_CLIPS: ShowcaseClip[] = [
  {
    id: 'creator-short',
    video: '/media/feat-cooking.mp4',
    poster: '/media/feat-cooking-poster.jpg',
    category: 'Creator Short',
    score: '96',
    resolution: '4K',
    duration: '0:34',
    words: ['HOOK', 'IN', '3', 'SECONDS'],
    accentWord: 'HOOK',
  },
  {
    id: 'paid-social',
    video: '/media/sol-advertiser.mp4',
    poster: '/media/sol-advertiser-poster.jpg',
    category: 'Paid Social',
    score: '94',
    resolution: '1440p',
    duration: '0:28',
    words: ['STOP', 'THE', 'SCROLL'],
    accentWord: 'STOP',
  },
  {
    id: 'product-demo',
    video: '/media/sol-ecommerce.mp4',
    poster: '/media/sol-ecommerce-poster.jpg',
    category: 'Product Demo',
    score: '92',
    resolution: '4K',
    duration: '0:31',
    words: ['BUILT', 'TO', 'CONVERT'],
    accentWord: 'CONVERT',
  },
  {
    id: 'ai-dubbing',
    video: '/media/feat-dubbing.mp4',
    poster: '/media/feat-dubbing-poster.jpg',
    category: 'AI Dubbing',
    score: '95',
    resolution: '1080p',
    duration: '0:42',
    words: ['SPEAK', 'EVERY', 'LANGUAGE'],
    accentWord: 'EVERY',
  },
  {
    id: 'podcast-clip',
    video: '/media/creator-vertical.mp4',
    poster: '/media/creator-vertical-poster.jpg',
    category: 'Podcast Clip',
    score: '91',
    resolution: '4K',
    duration: '0:47',
    words: ['ACTIVE', 'SPEAKER', 'LOCKED'],
    accentWord: 'LOCKED',
  },
  {
    id: 'kinetic-pop',
    video: '/media/clipper-v1.mp4',
    poster: '/media/clipper-v1-poster.jpg',
    category: 'Kinetic Pop',
    score: '93',
    resolution: '1440p',
    duration: '0:26',
    words: ['MAKE', 'EVERY', 'WORD', 'POP'],
    accentWord: 'POP',
  },
  {
    id: 'founder-story',
    video: '/media/clipper-v2.mp4',
    poster: '/media/clipper-v2-poster.jpg',
    category: 'Founder Story',
    score: '90',
    resolution: '4K',
    duration: '0:39',
    words: ['ZERO', 'CLOUD', 'UPLOADS'],
    accentWord: 'ZERO',
  },
  {
    id: 'studio-cut',
    video: '/media/clipper-v3.mp4',
    poster: '/media/clipper-v3-poster.jpg',
    category: 'Studio Cut',
    score: '89',
    resolution: '1080p',
    duration: '0:24',
    words: ['READY', 'FOR', 'SHORTS'],
    accentWord: 'SHORTS',
  },
];

function ShowcaseCard({
  clip,
  isClone,
  reducedMotion,
  isSelected,
  onToggleSelect,
}: {
  clip: ShowcaseClip;
  isClone: boolean;
  reducedMotion: boolean;
  isSelected: boolean;
  onToggleSelect: (cardKey: string, videoEl: HTMLVideoElement | null) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cardKey = `${isClone ? 'clone' : 'main'}-${clip.id}`;

  return (
    <button
      type="button"
      tabIndex={isClone ? -1 : 0}
      aria-label={`${isSelected ? 'Resume' : 'Pause'} ${clip.category} preview clip`}
      onClick={() => onToggleSelect(cardKey, videoRef.current)}
      className={[
        'group relative w-[172px] sm:w-[216px] lg:w-[244px] shrink-0 snap-start',
        'aspect-[9/16] rounded-[22px] overflow-hidden border bg-[#0B0B0F] text-left',
        'shadow-[0_18px_48px_rgba(0,0,0,0.65)] transition-all duration-300',
        'hover:-translate-y-1 hover:border-cyan-300/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300/70',
        isSelected ? 'border-cyan-300/65 -translate-y-1' : 'border-white/[0.11]',
      ].join(' ')}
    >
      <LazyVideo
        ref={videoRef}
        src={clip.video}
        poster={clip.poster}
        muted
        loop
        playsInline
        autoPlay={!reducedMotion}
        className="h-full w-full object-cover"
      />

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/10 to-black/55" />

      {/* Top pills */}
      <div className="pointer-events-none absolute inset-x-2.5 top-2.5 flex items-center justify-between gap-1.5">
        <span className="truncate rounded-full border border-white/12 bg-black/70 px-2.5 py-0.5 text-[10px] font-medium text-zinc-100 backdrop-blur-md">
          {clip.category}
        </span>
        <span className="shrink-0 rounded-full bg-cyan-400 px-2 py-0.5 font-mono text-[10px] font-bold text-black">
          {clip.score}
        </span>
      </div>

      {/* Center play/pause badge on hover or active inspection */}
      <div
        className={[
          'pointer-events-none absolute inset-0 flex items-center justify-center transition-opacity duration-200',
          isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100',
        ].join(' ')}
      >
        <span className="grid h-11 w-11 place-items-center rounded-full border border-white/25 bg-black/65 text-white shadow-xl backdrop-blur-md">
          {isSelected ? <Play className="ml-0.5 h-4 w-4 fill-current" /> : <Pause className="h-4 w-4" />}
        </span>
      </div>

      {/* Bottom caption + specs */}
      <div className="pointer-events-none absolute inset-x-2.5 bottom-3 space-y-1.5">
        <div className="flex flex-wrap items-center justify-center gap-x-1 gap-y-0.5 rounded-lg bg-black/50 px-2 py-1 text-center backdrop-blur-[2px]">
          {clip.words.map((word) => (
            <span
              key={word}
              className={[
                'text-[11px] sm:text-[13px] font-extrabold tracking-tight uppercase drop-shadow',
                word === clip.accentWord ? 'text-cyan-300' : 'text-white',
              ].join(' ')}
            >
              {word}
            </span>
          ))}
        </div>
        <div className="flex items-center justify-between px-0.5 font-mono text-[10px] text-zinc-300">
          <span>9:16 · {clip.resolution}</span>
          <span>{clip.duration}</span>
        </div>
      </div>
    </button>
  );
}

export function VideoShowcaseCarousel() {
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [activeCardKey, setActiveCardKey] = useState<string | null>(null);
  const activeVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => setReducedMotion(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  const isPaused = isHovered || isFocused || userPaused || reducedMotion || activeCardKey !== null;

  function handleToggleSelect(cardKey: string, videoEl: HTMLVideoElement | null) {
    if (activeCardKey === cardKey) {
      if (videoEl) void videoEl.play().catch(() => undefined);
      activeVideoRef.current = null;
      setActiveCardKey(null);
      return;
    }
    if (activeVideoRef.current && activeVideoRef.current !== videoEl) {
      if (!reducedMotion) void activeVideoRef.current.play().catch(() => undefined);
    }
    if (videoEl) {
      if (reducedMotion) {
        if (videoEl.paused) void videoEl.play().catch(() => undefined);
        else videoEl.pause();
      } else {
        videoEl.pause();
      }
    }
    activeVideoRef.current = videoEl;
    setActiveCardKey(cardKey);
  }

  return (
    <section
      aria-label="CLIPPER vertical video showcase"
      className="py-12 sm:py-16 border-t border-white/[0.06] overflow-x-clip"
    >
      <div className="max-w-5xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-cyan-300">
            Made with CLIPPER · 9:16 Vertical Showcase
          </p>
          <h2 className="mt-2 text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-white">
            Portrait clips ready for Reels, Shorts &amp; TikTok.
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={reducedMotion}
            aria-pressed={userPaused}
            onClick={() => {
              setActiveCardKey(null);
              setUserPaused((p) => !p);
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-[#0B0B0F] px-3.5 py-2 text-xs font-medium text-zinc-100 transition-colors hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {reducedMotion ? (
              'Reduced motion'
            ) : userPaused ? (
              <>
                <Play className="h-3.5 w-3.5 fill-current text-cyan-300" />
                Resume
              </>
            ) : (
              <>
                <Pause className="h-3.5 w-3.5 text-cyan-300" />
                Pause
              </>
            )}
          </button>

          <Link
            href="/studio"
            className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-semibold text-black transition-colors hover:bg-zinc-200"
          >
            Open Studio
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      <div
        className="mt-7 sm:mt-9"
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        onFocusCapture={() => setIsFocused(true)}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setIsFocused(false);
          }
        }}
        onTouchStart={() => setIsHovered(true)}
        onTouchEnd={() => setIsHovered(false)}
        onTouchCancel={() => setIsHovered(false)}
      >
        {reducedMotion ? (
          <div className="overflow-x-auto snap-x snap-mandatory px-4 sm:px-6 pb-2">
            <div className="flex gap-3.5 sm:gap-5 w-max">
              {SHOWCASE_CLIPS.map((clip) => (
                <ShowcaseCard
                  key={clip.id}
                  clip={clip}
                  isClone={false}
                  reducedMotion
                  isSelected={activeCardKey === `main-${clip.id}`}
                  onToggleSelect={handleToggleSelect}
                />
              ))}
            </div>
          </div>
        ) : (
          <div className="relative overflow-hidden py-1">
            <div
              aria-hidden="true"
              className="pointer-events-none hidden sm:block absolute inset-y-0 left-0 z-10 w-20 lg:w-28 bg-gradient-to-r from-black to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none hidden sm:block absolute inset-y-0 right-0 z-10 w-20 lg:w-28 bg-gradient-to-l from-black to-transparent"
            />
            <div
              data-testid="clipper-carousel-track"
              data-paused={isPaused ? 'true' : 'false'}
              className="clipper-marquee-track"
            >
              <div className="flex shrink-0 gap-3.5 sm:gap-5 pr-3.5 sm:pr-5">
                {SHOWCASE_CLIPS.map((clip) => (
                  <ShowcaseCard
                    key={clip.id}
                    clip={clip}
                    isClone={false}
                    reducedMotion={false}
                    isSelected={activeCardKey === `main-${clip.id}`}
                    onToggleSelect={handleToggleSelect}
                  />
                ))}
              </div>
              <div aria-hidden="true" className="flex shrink-0 gap-3.5 sm:gap-5 pr-3.5 sm:pr-5">
                {SHOWCASE_CLIPS.map((clip) => (
                  <ShowcaseCard
                    key={`clone-${clip.id}`}
                    clip={clip}
                    isClone
                    reducedMotion={false}
                    isSelected={activeCardKey === `clone-${clip.id}`}
                    onToggleSelect={handleToggleSelect}
                  />
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
