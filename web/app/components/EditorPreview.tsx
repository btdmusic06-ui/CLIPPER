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
    title: 'Karaoke Bold · Ember',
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
  const displayedTool = TOOLS.find((t) => t.id === displayedId) ?? TOOLS[0]!;
  const isPreviewingHover = hoveredTool !== null && hoveredTool !== activeTool;

  const displayedTitle =
    displayedTool.id === 'layout'
      ? `${aspect} · ${track ? 'Active Speaker' : 'Static Crop'}`
      : displayedTool.title;

  return (
    <div className="mt-10 stage-frame-orange">
      <div className="stage-inner-orange">
        {/* Fiery Orange & White Radial Light-Burst */}
        <div aria-hidden="true" className="lightburst-orange" />

        <div className="relative z-10 grid lg:grid-cols-12 min-h-[410px]">
          {/* Left Transcript Panel */}
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-white/[0.12] p-5 flex flex-col justify-between bg-black/55 backdrop-blur-md">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-orange-300">
                  Transcript
                </span>
                <span className="text-[11px] font-mono text-zinc-400">00:00 – 00:38</span>
              </div>
              <div className="mt-4 space-y-3 text-[13px] leading-relaxed text-zinc-300">
                <p>
                  What actually makes a{' '}
                  <span className="text-orange-300 font-semibold">short-form clip hold attention</span>{' '}
                  in the first three seconds?
                </p>
                <div className="relative">
                  <p className="text-zinc-400">
                    You strip out the wind-up, lock the camera onto the speaker, and time every caption word to the beat.
                  </p>
                </div>
                <p className="rounded-xl border border-orange-400/35 bg-orange-500/12 px-3 py-2 text-orange-100 text-[12.5px]">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-orange-300 block mb-0.5">
                    Hook Score · 96/100
                  </span>
                  &ldquo;Cut the pause, keep the punchline.&rdquo;
                </p>
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-white/[0.1] flex items-center justify-between text-[11px] font-mono text-zinc-400">
              <span>Whisper large-v3</span>
              <span className="text-orange-300">Synced · 0ms drift</span>
            </div>
          </div>

          {/* Center Preview Stage */}
          <div className="lg:col-span-4 p-5 flex flex-col items-center justify-between border-b lg:border-b-0 lg:border-r border-white/[0.12] bg-black/40">
            <div className="w-full flex items-center justify-between gap-2">
              <div className="inline-flex rounded-full border border-white/[0.14] bg-black/70 p-0.5 text-[11px] font-mono">
                {(['9:16', '1:1', '16:9'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setAspect(r)}
                    className={
                      'cursor-pointer rounded-full px-2.5 py-1 transition-colors ' +
                      (aspect === r ? 'bg-white text-black font-semibold' : 'text-zinc-400 hover:text-white')
                    }
                  >
                    {r}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setTrack((v) => !v)}
                className={
                  'cursor-pointer inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-mono transition-colors ' +
                  (track
                    ? 'border-orange-400/50 bg-orange-500/20 text-orange-200'
                    : 'border-white/[0.14] bg-black/60 text-zinc-400 hover:text-white')
                }
              >
                <Sparkles className="h-3 w-3" />
                Track {track ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="my-5 relative flex items-center justify-center w-full">
              <div
                className={
                  'relative overflow-hidden rounded-[22px] border border-white/[0.18] bg-black shadow-[0_24px_60px_rgba(0,0,0,0.9),0_0_50px_rgba(255,94,26,0.22)] transition-all duration-300 ' +
                  (aspect === '9:16'
                    ? 'w-[178px] aspect-[9/16]'
                    : aspect === '1:1'
                      ? 'w-[240px] aspect-square'
                      : 'w-full aspect-video')
                }
              >
                <LazyVideo
                  src="/media/feat-captions.mp4"
                  poster="/media/feat-captions-poster.jpg"
                  className="h-full w-full object-cover"
                />
                <div className="pointer-events-none absolute inset-x-3 bottom-4 text-center">
                  <span className="inline-block rounded-lg bg-black/80 px-2.5 py-1 text-[12px] font-extrabold tracking-tight text-white shadow-lg">
                    HOLD{' '}
                    <span className="text-[#FF9A3C]">ATTENTION</span>
                  </span>
                </div>
                <div className="pointer-events-none absolute top-2.5 right-2.5 h-7 w-7 rounded-full bg-black/65 border border-white/20 flex items-center justify-center text-white">
                  <Play className="h-3 w-3 fill-white" />
                </div>
              </div>
            </div>

            <div className="w-full h-1.5 rounded-full bg-white/[0.1] overflow-hidden">
              <div className="h-full w-2/3 rounded-full bg-gradient-to-r from-[#FF5E1A] via-[#FF9A3C] to-white" />
            </div>
          </div>

          {/* Right Interactive Studio Tools */}
          <div className="lg:col-span-4 p-5 flex flex-col justify-between bg-black/60 backdrop-blur-md">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-orange-300">
                  Studio Tools
                </span>
                <span className="text-[10.5px] font-mono text-zinc-400">Hover or click</span>
              </div>

              <div
                className="mt-3 space-y-2"
                onMouseLeave={() => setHoveredTool(null)}
              >
                {TOOLS.map((tool) => {
                  const Icon = tool.icon;
                  const isActive = activeTool === tool.id;
                  const isHovered = hoveredTool === tool.id;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => setActiveTool(tool.id)}
                      onMouseEnter={() => setHoveredTool(tool.id)}
                      onFocus={() => setHoveredTool(tool.id)}
                      onBlur={() => setHoveredTool(null)}
                      aria-pressed={isActive}
                      className={
                        'w-full cursor-pointer text-left rounded-[16px] border px-3.5 py-2.5 flex items-center gap-3 transition-all duration-200 ' +
                        (isActive
                          ? 'border-orange-400/65 bg-orange-500/18 text-white shadow-[0_0_24px_rgba(255,94,26,0.25)]'
                          : isHovered
                            ? 'border-white/30 bg-white/[0.08] text-white'
                            : 'border-white/[0.1] bg-white/[0.03] text-zinc-300 hover:border-white/25 hover:bg-white/[0.06]')
                      }
                    >
                      <span
                        className={
                          'h-8 w-8 rounded-xl flex items-center justify-center shrink-0 border ' +
                          (isActive
                            ? 'border-orange-400/60 bg-[#FF5E1A] text-white'
                            : 'border-white/[0.12] bg-white/[0.05] text-orange-300')
                        }
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] font-semibold leading-tight text-white">
                          {tool.label}
                        </span>
                        <span className="block text-[11px] text-zinc-400 truncate mt-0.5">
                          {tool.shortHint}
                        </span>
                      </span>
                      {isActive ? (
                        <span className="rounded-full bg-white text-black px-2 py-0.5 text-[9.5px] font-mono font-bold uppercase">
                          Active
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Dynamic Plain-English Explanation Card */}
            <div className="mt-4 rounded-[18px] border border-orange-400/35 bg-gradient-to-b from-orange-500/14 to-black/80 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-orange-300">
                  {displayedTool.eyebrow}
                </span>
                <span className="text-[10px] font-mono text-zinc-400">
                  {isPreviewingHover ? 'Previewing' : 'Selected'}
                </span>
              </div>
              <p className="mt-1 text-[13px] font-bold text-white">{displayedTitle}</p>
              <p className="mt-1 text-[12px] text-zinc-300 leading-relaxed">
                {displayedTool.description}
              </p>
              <p className="mt-1.5 text-[11px] font-mono text-orange-200/80">
                {displayedTool.detail}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
