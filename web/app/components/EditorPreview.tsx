'use client';

import { useState } from 'react';
import { Captions, Crop, Download, Palette, Play, Sparkles, SlidersHorizontal } from 'lucide-react';
import { LazyVideo } from './LazyVideo';

const TOOLS = [
  { id: 'captions', label: 'Captions', icon: Captions },
  { id: 'layout', label: 'Reframe', icon: Crop },
  { id: 'brand', label: 'Brand Kit', icon: Palette },
  { id: 'enhance', label: 'Timing', icon: SlidersHorizontal },
  { id: 'export', label: 'Export', icon: Download },
];

export function EditorPreview() {
  const [aspect, setAspect] = useState<'9:16' | '1:1' | '16:9'>('9:16');
  const [track, setTrack] = useState(true);
  const [activeTool, setActiveTool] = useState('captions');

  return (
    <div className="mt-7 rounded-[20px] border border-white/[0.09] clipper-editor-frame overflow-hidden shadow-[0_24px_70px_rgba(0,0,0,0.6)]">
      <div className="grid lg:grid-cols-12 min-h-[390px]">
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-white/[0.07] p-4 flex flex-col justify-between bg-black/25">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-zinc-400">Transcript</span>
              <span className="text-[11px] font-mono text-zinc-500">00:00 – 00:38</span>
            </div>
            <div className="mt-3.5 space-y-3 text-[13px] leading-relaxed text-zinc-300">
              <p>
                What actually makes a{' '}
                <span className="text-lime-300 font-medium">short-form clip hold attention</span>{' '}
                in the first three seconds?
              </p>
              <div className="relative">
                <p className="text-zinc-400">
                  Start right on the payoff line, keep the{' '}
                  <span className="px-1 py-0.5 rounded bg-white/15 text-white">speaker centered</span>{' '}
                  with active tracking, and render crisp word-level captions locally.
                </p>
                <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#1b1b20] px-2.5 py-1.5 text-[11px] text-zinc-200 shadow-lg">
                  <Sparkles className="w-3 h-3 text-lime-300" />
                  <span>Correct word</span>
                  <span className="text-zinc-600">·</span>
                  <span className="text-zinc-400">Save revision</span>
                </div>
              </div>
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-white/[0.06] flex items-center justify-between text-[11px] font-mono text-zinc-500">
            <span>Faster-Whisper JSON</span>
            <span className="text-emerald-400">Immutable rev #2</span>
          </div>
        </div>

        <div className="lg:col-span-5 p-4 flex flex-col items-center justify-between bg-black/35">
          <div className="w-full flex flex-wrap items-center justify-center gap-2 text-[11px] font-mono">
            {(['9:16', '1:1', '16:9'] as const).map((ratio) => (
              <button
                key={ratio}
                type="button"
                onClick={() => setAspect(ratio)}
                className={[
                  'px-2.5 py-1 rounded-full border transition-colors cursor-pointer',
                  aspect === ratio
                    ? 'border-white/30 bg-white/15 text-white'
                    : 'border-white/10 text-zinc-400 hover:text-white',
                ].join(' ')}
              >
                {ratio}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setTrack((v) => !v)}
              className={[
                'px-2.5 py-1 rounded-full border transition-colors cursor-pointer',
                track
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-white/10 text-zinc-400',
              ].join(' ')}
            >
              Track: {track ? 'ON' : 'OFF'}
            </button>
          </div>

          <div
            className="my-3.5 relative rounded-2xl overflow-hidden border border-white/15 bg-black shadow-2xl transition-all duration-200"
            style={{
              width: aspect === '9:16' ? 186 : aspect === '1:1' ? 248 : 300,
              height: aspect === '9:16' ? 306 : aspect === '1:1' ? 248 : 180,
            }}
          >
            <LazyVideo
              src="/media/sol-agency.mp4"
              poster="/media/sol-agency-poster.jpg"
              autoPlay
              muted
              loop
              playsInline
              preload="none"
              className="w-full h-full object-cover"
            />
            {track && (
              <div className="absolute inset-4 border border-lime-300/45 rounded-xl pointer-events-none">
                <span className="absolute -top-2.5 left-2 px-1.5 py-0.5 rounded bg-lime-300 text-black text-[9px] font-mono font-bold">
                  ACTIVE SPEAKER
                </span>
              </div>
            )}
            <div className="absolute bottom-3 inset-x-2 text-center pointer-events-none">
              <div className="inline-block px-2 py-1 rounded-md bg-black/55 backdrop-blur-xs text-[12px] font-extrabold uppercase tracking-tight leading-tight">
                <span className="text-lime-300">KEEP THE</span>{' '}
                <span className="text-white">SPEAKER CENTERED</span>
              </div>
            </div>
          </div>

          <div className="text-[11px] font-mono text-zinc-500">
            00:02.4 / 00:38.0 · libass karaoke preview
          </div>
        </div>

        <div className="lg:col-span-3 border-t lg:border-t-0 lg:border-l border-white/[0.07] p-4 flex flex-col justify-between bg-black/25">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-zinc-400">Studio Tools</div>
            <div className="mt-3 space-y-1.5">
              {TOOLS.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTool(id)}
                  className={[
                    'w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] border transition-colors cursor-pointer',
                    activeTool === id
                      ? 'border-white/20 bg-white/10 text-white font-medium'
                      : 'border-transparent text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200',
                  ].join(' ')}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-white/[0.08] bg-[#141418] p-3">
            <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-zinc-500">Caption Preset</div>
            <div className="mt-1.5 text-[12px] font-semibold text-white">Karaoke Bold · Lime</div>
            <div className="mt-1 text-[11px] text-zinc-400">Saved in local SQLite brand kit.</div>
          </div>
        </div>
      </div>

      <div className="border-t border-white/[0.07] bg-[#0a0a0c] px-4 py-3">
        <div className="flex items-center justify-between text-[11px] font-mono text-zinc-500 mb-2">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-white text-black grid place-items-center">
              <Play className="w-3 h-3 fill-current ml-0.5" />
            </span>
            <span className="text-zinc-300">Timeline</span>
          </div>
          <span>00:00 · 00:10 · 00:20 · 00:30 · 00:38</span>
        </div>
        <div className="relative h-10 rounded-lg border border-white/[0.08] bg-[#121215] overflow-hidden flex items-center">
          <div className="grid grid-cols-10 w-full h-full opacity-75">
            {Array.from({ length: 10 }).map((_, i) => (
              <img
                key={i}
                src={i % 2 === 0 ? '/media/scene-1-thumb.jpg' : '/media/scene-3-thumb.jpg'}
                alt=""
                className="w-full h-full object-cover border-r border-black/50"
              />
            ))}
          </div>
          <div className="absolute left-[22%] top-0 bottom-0 w-0.5 bg-lime-300 shadow-[0_0_10px_#a3e635]" />
        </div>
      </div>
    </div>
  );
}
