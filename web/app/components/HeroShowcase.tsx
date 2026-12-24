'use client';

import { useEffect, useState } from 'react';

const VERTICAL_CLIPS = [
  {
    id: 'clip-01',
    video: '/media/feat-cooking.mp4',
    poster: '/media/feat-cooking-poster.jpg',
    score: '94',
    tag: '9:16 · Track ON',
    words: ['SHIP', 'THE', 'FIRST', 'CUT'],
    duration: '0:38',
  },
  {
    id: 'clip-02',
    video: '/media/sol-advertiser.mp4',
    poster: '/media/sol-advertiser-poster.jpg',
    score: '91',
    tag: '9:16 · Speaker',
    words: ['KEEP', 'THE', 'BEST', 'MOMENT'],
    duration: '0:44',
  },
  {
    id: 'clip-03',
    video: '/media/sol-ecommerce.mp4',
    poster: '/media/sol-ecommerce-poster.jpg',
    score: '88',
    tag: '9:16 · Captions',
    words: ['RUNS', '100%', 'LOCAL', 'NOW'],
    duration: '0:29',
  },
];

export function HeroShowcase() {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => (t + 1) % 4), 750);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="mt-9 max-w-5xl mx-auto rounded-[22px] border border-white/[0.14] clipper-hero-frame p-3.5 sm:p-5 shadow-[0_24px_80px_rgba(4,7,24,0.32)] text-left">
      <div className="grid lg:grid-cols-12 gap-3.5 items-stretch">
        <div className="lg:col-span-5 rounded-2xl border border-white/[0.13] bg-[#0b0b0d]/95 overflow-hidden flex flex-col">
          <div className="px-3 py-2 border-b border-white/[0.06] flex items-center justify-between text-[11px] font-mono text-zinc-400">
            <span className="truncate text-zinc-300">podcast_episode_14.mp4</span>
            <span className="shrink-0 text-zinc-500">16:9 · 42:18</span>
          </div>
          <div className="relative aspect-video bg-black overflow-hidden">
            <video
              src="/media/clipper-hero.mp4"
              poster="/media/clipper-hero-poster.jpg"
              autoPlay
              muted
              loop
              playsInline
              preload="metadata"
              className="w-full h-full object-cover"
            />
            <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between">
              <span className="px-2 py-0.5 rounded-md bg-black/75 backdrop-blur text-[10px] font-mono text-zinc-200 border border-white/10">
                Source · Local FFmpeg
              </span>
              <span className="px-2 py-0.5 rounded-md bg-violet-500/20 backdrop-blur text-[10px] font-mono text-violet-300 border border-violet-400/30">
                3 clips scored
              </span>
            </div>
          </div>
          <div className="p-3 space-y-2 mt-auto">
            <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.14em] text-zinc-500">
              <span>Candidate windows</span>
              <span>Transcript</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                ['04:12', 'Hook · 94'],
                ['18:45', 'Story · 91'],
                ['31:08', 'Take · 88'],
              ].map(([time, label], idx) => (
                <div
                  key={time}
                  className={[
                    'rounded-lg px-2 py-1.5 border text-[11px]',
                    idx === 0
                      ? 'border-cyan-400/40 bg-cyan-400/10 text-violet-200'
                      : 'border-white/[0.07] bg-white/[0.03] text-zinc-400',
                  ].join(' ')}
                >
                  <div className="font-mono text-[10px] opacity-75">{time}</div>
                  <div className="font-medium truncate">{label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 grid grid-cols-3 gap-2.5 sm:gap-3">
          {VERTICAL_CLIPS.map((clip, clipIdx) => {
            const activeWord = (tick + clipIdx) % clip.words.length;
            return (
              <div
                key={clip.id}
                className="relative rounded-2xl overflow-hidden border border-white/[0.1] bg-black aspect-[9/14] group"
              >
                <video
                  src={clip.video}
                  poster={clip.poster}
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/45 pointer-events-none" />
                <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-1">
                  <span className="px-1.5 py-0.5 rounded-md bg-black/70 backdrop-blur text-[10px] font-mono text-zinc-200 border border-white/10 truncate">
                    {clip.tag}
                  </span>
                  <span className="px-1.5 py-0.5 rounded-md bg-cyan-400 text-black text-[10px] font-mono font-bold">
                    {clip.score}
                  </span>
                </div>
                <div className="absolute bottom-2.5 left-2 right-2 text-center pointer-events-none">
                  <div className="inline-flex flex-wrap justify-center gap-x-1 gap-y-0.5 px-1.5 py-1 rounded-md bg-black/45 backdrop-blur-[2px]">
                    {clip.words.map((word, wIdx) => (
                      <span
                        key={word}
                        className={[
                          'text-[11px] sm:text-xs font-extrabold tracking-tight uppercase drop-shadow transition-all duration-150',
                          wIdx === activeWord ? 'text-cyan-300 scale-105' : 'text-white',
                        ].join(' ')}
                      >
                        {word}
                      </span>
                    ))}
                  </div>
                  <div className="mt-1 text-[10px] font-mono text-zinc-400">{clip.duration} · MP4</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
