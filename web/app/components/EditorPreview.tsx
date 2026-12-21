'use client';

import { useState } from 'react';
import { Captions, Crop, Download, Palette, Play, Sparkles, SlidersHorizontal } from 'lucide-react';
import { LazyVideo } from './LazyVideo';

type ToolId = 'captions' | 'layout' | 'brand' | 'enhance' | 'export';

interface StudioTool {
  id: ToolId;
  label: string;
  shortHint: string;
  eyebrow: string;
  title: string;
  description: string;
  detail: string;
  icon: typeof Captions;
}

const TOOLS: StudioTool[] = [
  {
    id: 'captions',
    label: 'Captions',
    shortHint: 'Whisper karaoke sync',
    eyebrow: 'Caption Preset',
    title: 'Karaoke Bold · Lime',
    description:
      'Word-level karaoke captions synced with Whisper transcription and customizable presets.',
    detail: 'Saved in local SQLite brand kit.',
    icon: Captions,
  },
  {
    id: 'layout',
    label: 'Reframe',
    shortHint: '9:16, 1:1 & 4:5 auto-crop',
    eyebrow: 'Auto Reframe',
    title: '9:16 · Active Speaker',
    description:
      'Auto-crop widescreen video to 9:16 vertical, 1:1 square, or 4:5 with active-speaker tracking.',
    detail: 'Synced with the aspect & Track toggles.',
    icon: Crop,
  },
  {
    id: 'brand',
    label: 'Brand Kit',
    shortHint: 'Fonts, colors & logo',
    eyebrow: 'Brand Kit',
    title: 'Consistent Channel Styling',
    description:
      'Apply saved fonts, colors, logo watermark, and caption styles across every clip.',
    detail: 'Saved locally in SQLite for instant reuse.',
    icon: Palette,
  },
  {
    id: 'enhance',
    label: 'Timing',
    shortHint: 'Frame-accurate trim',
    eyebrow: 'Clip Timing',
    title: '00:00 – 00:38 · Frame Trim',
    description:
      'Trim clip start/end points and tighten pacing on the frame-accurate timeline.',
    detail: 'Keeps word timestamps aligned to cuts.',
    icon: SlidersHorizontal,
  },
  {
    id: 'export',
    label: 'Export',
    shortHint: 'GPU-accelerated MP4',
    eyebrow: 'Export Pipeline',
    title: 'H.264 MP4 · NVENC Ready',
    description:
      'Render clean MP4 clips with GPU acceleration (NVENC) ready for Shorts, Reels, and TikTok.',
    detail: 'Local FFmpeg render with CPU fallback.',
    icon: Download,
  },
];

export function EditorPreview() {
  const [aspect, setAspect] = useState<'9:16' | '1:1' | '16:9'>('9:16');
  const [track, setTrack] = useState(true);
  const [activeTool, setActiveTool] = useState<ToolId>('captions');
  const [hoveredTool, setHoveredTool] = useState<ToolId | null>(null);

  const displayedId = hoveredTool ?? activeTool;
  const displayedTool = TOOLS.find((t) => t.id === displayedId) ?? TOOLS[0];
  const isPreviewingHover = hoveredTool !== null && hoveredTool !== activeTool;

  const displayedTitle =
    displayedTool.id === 'layout'
      ? `${aspect} · ${track ? 'Active Speaker' : 'Static Crop'}`
      : displayedTool.title;

  return (
    <div className="mt-9 rounded-[32px] border border-white/[0.15] clipper-editor-frame overflow-hidden shadow-[0_32px_90px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.08)]">
      <div className="grid lg:grid-cols-12 min-h-[390px]">
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-white/[0.11] p-4 flex flex-col justify-between bg-black/25">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-zinc-400">Transcript</span>
              <span className="text-[11px] font-mono text-zinc-500">00:00 – 00:38</span>
            </div>
            <div className="mt-3.5 space-y-3 text-[13px] leading-relaxed text-zinc-300">
              <p>
                What actually makes a{' '}
                <span className="text-cyan-300 font-medium">short-form clip hold attention</span>{' '}
                in the first three seconds?
              </p>
              <div className="relative">
                <p className="text-zinc-400">
                  Start right on the payoff line, keep the{' '}
                  <span className="px-1 py-0.5 rounded bg-white/15 text-white">speaker centered</span>{' '}
                  with active tracking, and render crisp word-level captions locally.
                </p>
                <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#1b1b20] px-2.5 py-1.5 text-[11px] text-zinc-200 shadow-lg">
                  <Sparkles className="w-3 h-3 text-cyan-300" />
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
              <div className="absolute inset-4 border border-cyan-300/45 rounded-xl pointer-events-none">
                <span className="absolute -top-2.5 left-2 px-1.5 py-0.5 rounded bg-cyan-300 text-black text-[9px] font-mono font-bold">
                  ACTIVE SPEAKER
                </span>
              </div>
            )}
            <div className="absolute bottom-3 inset-x-2 text-center pointer-events-none">
              <div className="inline-block px-2 py-1 rounded-md bg-black/55 backdrop-blur-xs text-[12px] font-extrabold uppercase tracking-tight leading-tight">
                <span className="text-cyan-300">KEEP THE</span>{' '}
                <span className="text-white">SPEAKER CENTERED</span>
              </div>
            </div>
          </div>

          <div className="text-[11px] font-mono text-zinc-500">
            00:02.4 / 00:38.0 · libass karaoke preview
          </div>
        </div>

        <div className="lg:col-span-3 border-t lg:border-t-0 lg:border-l border-white/[0.11] p-4 flex flex-col justify-between bg-black/25">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-zinc-400">Studio Tools</span>
              <span className="text-[10px] font-mono text-zinc-500">Click to inspect</span>
            </div>
            <div className="mt-2.5 space-y-1">
              {TOOLS.map((tool) => {
                const Icon = tool.icon;
                const isSelected = activeTool === tool.id;
                const isHovered = hoveredTool === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    aria-pressed={isSelected}
                    title={tool.description}
                    onClick={() => setActiveTool(tool.id)}
                    onMouseEnter={() => setHoveredTool(tool.id)}
                    onMouseLeave={() => setHoveredTool((curr) => (curr === tool.id ? null : curr))}
                    onFocus={() => setHoveredTool(tool.id)}
                    onBlur={() => setHoveredTool((curr) => (curr === tool.id ? null : curr))}
                    className={[
                      'w-full text-left flex items-start gap-2.5 px-2.5 py-2 rounded-xl border transition-colors cursor-pointer',
                      isSelected
                        ? 'border-cyan-300/35 bg-white/10 text-white ring-1 ring-lime-300/15'
                        : isHovered
                          ? 'border-white/15 bg-white/[0.06] text-zinc-100'
                          : 'border-transparent text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200',
                    ].join(' ')}
                  >
                    <Icon
                      className={[
                        'w-3.5 h-3.5 mt-0.5 shrink-0 transition-colors',
                        isSelected ? 'text-cyan-300' : isHovered ? 'text-zinc-200' : 'text-zinc-400',
                      ].join(' ')}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className={['text-[13px] leading-tight', isSelected ? 'font-medium text-white' : ''].join(' ')}>
                          {tool.label}
                        </span>
                        {isSelected && (
                          <span className="w-1.5 h-1.5 rounded-full bg-cyan-300 shrink-0" aria-hidden="true" />
                        )}
                      </div>
                      <p
                        className={[
                          'mt-0.5 text-[11px] leading-snug truncate transition-colors',
                          isSelected || isHovered ? 'text-zinc-300' : 'text-zinc-500',
                        ].join(' ')}
                      >
                        {tool.shortHint}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div
            aria-live="polite"
            className="mt-3.5 rounded-[18px] border border-white/[0.14] bg-[#0B0B0F]/90 backdrop-blur-md p-3 transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-cyan-300">
                {displayedTool.eyebrow}
              </span>
              <span className="text-[9px] font-mono uppercase tracking-wider text-zinc-500">
                {isPreviewingHover ? 'Preview' : 'Selected'}
              </span>
            </div>
            <div className="mt-1 text-[12px] font-semibold text-white">{displayedTitle}</div>
            <p className="mt-1 text-[11.5px] leading-relaxed text-zinc-300">{displayedTool.description}</p>
            <div className="mt-1.5 text-[10.5px] font-mono text-zinc-500">{displayedTool.detail}</div>
          </div>
        </div>
      </div>

      <div className="border-t border-white/[0.11] bg-[#070709] px-4 py-3">
        <div className="flex items-center justify-between text-[11px] font-mono text-zinc-500 mb-2">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-white text-black grid place-items-center">
              <Play className="w-3 h-3 fill-current ml-0.5" />
            </span>
            <span className="text-zinc-300">Timeline</span>
          </div>
          <span>00:00 · 00:10 · 00:20 · 00:30 · 00:38</span>
        </div>
        <div className="relative h-10 rounded-lg border border-white/[0.13] bg-[#121215] overflow-hidden flex items-center">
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
          <div className="absolute left-[22%] top-0 bottom-0 w-0.5 bg-cyan-300 shadow-[0_0_10px_#a3e635]" />
        </div>
      </div>
    </div>
  );
}
