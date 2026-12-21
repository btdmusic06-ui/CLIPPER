'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  AudioLines,
  Calendar,
  Check,
  Code2,
  Copy,
  Crop,
  FileCode2,
  Image as ImageIcon,
  Layers,
  Palette,
  Terminal,
  Users,
} from 'lucide-react';
import { VIDEOS } from '../../lib/catalog';
import { FeatureVideo } from './FeatureVideo';

/* 7. SOCIAL SCHEDULER SHOWCASE */
const SCHEDULE_ITEMS = [
  { id: 's1', day: 'Mon · 18:00', platform: 'YouTube Shorts', title: 'Founder takeaway clip #1', status: 'ready_manual', copy: 'Keep your video workflow local and ship faster every week. #videoediting #creators' },
  { id: 's2', day: 'Wed · 17:30', platform: 'TikTok', title: 'Podcast debate highlight', status: 'scheduled_local', copy: 'The exact moment both hosts disagreed on short-form pacing. #podcastclips' },
  { id: 's3', day: 'Thu · 19:00', platform: 'Instagram Reels', title: 'Studio lighting breakdown', status: 'scheduled_local', copy: 'Clean captions and -14 LUFS audio in one local pass. #reels' },
  { id: 's4', day: 'Fri · 11:00', platform: 'LinkedIn', title: 'Product demo 1:1 square cut', status: 'scheduled_local', copy: 'How we cut long demos into crisp square updates without cloud uploads.' },
];

export function SocialSchedulerShowcase() {
  const [filter, setFilter] = useState('All');
  const platforms = ['All', 'YouTube Shorts', 'TikTok', 'Instagram Reels', 'LinkedIn'];
  const visible = filter === 'All' ? SCHEDULE_ITEMS : SCHEDULE_ITEMS.filter((i) => i.platform === filter);

  return (
    <div className="max-w-5xl mx-auto rounded-[24px] border border-white/[0.14] bg-[#0B0B0F] p-4 sm:p-6 shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
        <div className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.16em] text-zinc-400">
          <Calendar className="w-3.5 h-3.5 text-cyan-300" />
          <span>Local SQLite Publishing Planner</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {platforms.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setFilter(p)}
              className={[
                'rounded-full px-3 py-1 text-[12px] cursor-pointer transition-colors',
                filter === p ? 'bg-white text-black font-semibold' : 'bg-white/[0.05] text-zinc-300 hover:text-white',
              ].join(' ')}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 grid md:grid-cols-2 gap-3">
        {visible.map((item) => (
          <div key={item.id} className="rounded-xl border border-white/[0.13] bg-black/70 p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono text-zinc-400">{item.day} · {item.platform}</span>
              <span
                className={[
                  'rounded-full px-2 py-0.5 text-[10px] font-mono',
                  item.status === 'ready_manual'
                    ? 'bg-cyan-400/15 text-cyan-300 border border-cyan-400/30'
                    : 'bg-white/[0.06] text-zinc-400 border border-white/[0.1]',
                ].join(' ')}
              >
                {item.status}
              </span>
            </div>
            <p className="text-[14px] font-semibold text-white">{item.title}</p>
            <p className="text-[12px] text-zinc-400 leading-relaxed">{item.copy}</p>
          </div>
        ))}
      </div>
      <p className="mt-4 text-[12px] text-zinc-500">
        Backed by <code className="text-zinc-300">GET /publishing</code>, <code className="text-zinc-300">POST /publishing</code>, and <code className="text-zinc-300">GET .../social-copy</code>. Plans stay local; nothing posts externally without OAuth integration (planned).
      </p>
    </div>
  );
}

/* 8. EXPORT TO XML SHOWCASE */
export function ExportXmlShowcase() {
  const [ratio, setRatio] = useState<'9:16' | '16:9' | '1:1'>('9:16');
  const [fps, setFps] = useState<'24' | '30' | '60'>('30');
  const [copied, setCopied] = useState(false);

  const dims = ratio === '9:16' ? 'width="1080" height="1920"' : ratio === '1:1' ? 'width="1080" height="1080"' : 'width="1920" height="1080"';
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<fcpxml version="1.9">',
    '  <resources>',
    '    <format id="r1" frameDuration="1/' + fps + 's" ' + dims + ' />',
    '    <asset id="r2" name="source-recording.mp4" src="file:///data/projects/p_01/source.mp4" />',
    '  </resources>',
    '  <library><event name="CLIPPER Export">',
    '    <project name="clip_01_' + ratio.replace(':', 'x') + '">',
    '      <sequence format="r1" tcStart="0s">',
    '        <spine>',
    '          <asset-clip ref="r2" offset="0s" start="42s" duration="34s" name="Clip 1" />',
    '        </spine>',
    '      </sequence>',
    '    </project>',
    '  </event></library>',
    '</fcpxml>',
  ].join('\n');

  function handleCopy() {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(xml).catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  }

  return (
    <div className="max-w-5xl mx-auto rounded-[24px] border border-white/[0.14] bg-[#0B0B0F] p-4 sm:p-6 shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
        <div className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.16em] text-zinc-400">
          <FileCode2 className="w-3.5 h-3.5 text-cyan-300" />
          <span>Live FCPXML Output Preview · fcpxml.py</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(['9:16', '16:9', '1:1'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRatio(r)}
              className={[
                'rounded-full px-3 py-1 text-[12px] font-mono cursor-pointer',
                ratio === r ? 'bg-white text-black font-semibold' : 'bg-white/[0.05] text-zinc-400 hover:text-white',
              ].join(' ')}
            >
              {r}
            </button>
          ))}
          <span className="text-zinc-600">|</span>
          {(['24', '30', '60'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFps(f)}
              className={[
                'rounded-full px-2.5 py-1 text-[12px] font-mono cursor-pointer',
                fps === f ? 'bg-cyan-400 text-black font-semibold' : 'bg-white/[0.05] text-zinc-400 hover:text-white',
              ].join(' ')}
            >
              {f}fps
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 grid lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-5 flex flex-col justify-between gap-3">
          <FeatureVideo
            media={VIDEOS.solBroadcast}
            aspect="video"
            caption="FCPXML READY"
            specBadge="FCPXML 1.9 · Local"
            label={ratio + ' · ' + fps + 'fps'}
            className="rounded-2xl border border-white/[0.14]"
          />
          <div className="rounded-xl border border-white/[0.13] bg-black/70 p-3.5 text-[12px] text-zinc-400">
            <span className="text-white font-medium">Compatible today:</span> Final Cut Pro &amp; DaVinci Resolve via <code className="text-zinc-200">GET/POST .../export-xml</code>. Premiere XMEML/EDL variant is planned.
          </div>
        </div>
        <div className="lg:col-span-7 relative rounded-2xl border border-white/[0.13] bg-black p-4 flex flex-col">
          <div className="flex items-center justify-between text-[11px] font-mono text-zinc-500 pb-2 border-b border-white/[0.06]">
            <span>clip_01_{ratio.replace(':', 'x')}.fcpxml</span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-0.5 text-zinc-300 hover:text-white cursor-pointer"
            >
              {copied ? <Check className="w-3 h-3 text-cyan-300" /> : <Copy className="w-3 h-3" />}
              <span>{copied ? 'Copied' : 'Copy XML'}</span>
            </button>
          </div>
          <pre className="mt-3 text-[11px] sm:text-[12px] font-mono text-zinc-300 overflow-x-auto leading-relaxed">
            {xml}
          </pre>
        </div>
      </div>
    </div>
  );
}

/* 9. THUMBNAIL GENERATOR SHOWCASE */
const THUMB_FRAMES = [
  { id: 't1', label: 'Frame @ 0.4s (Live Poster)', src: '/media/sol-livestream-poster.jpg', tag: 'GET /projects/{id}/poster' },
  { id: 't2', label: 'Scene Frame A (OpenCV)', src: '/media/feat-cooking-poster.jpg', tag: 'Vision sharpness pick' },
  { id: 't3', label: 'Scene Frame B (Face Score)', src: '/media/sol-broadcast-poster.jpg', tag: 'Face expression pick' },
  { id: 't4', label: 'Scene Frame C (Pillow PNG)', src: '/media/feat-broll-poster.jpg', tag: 'Brand overlay crop' },
];

export function ThumbnailShowcase() {
  const [frameIdx, setFrameIdx] = useState(0);
  const [aspect, setAspect] = useState<'16:9' | '9:16' | '1:1'>('16:9');
  const frame = THUMB_FRAMES[frameIdx];

  return (
    <div className="max-w-5xl mx-auto rounded-[24px] border border-white/[0.14] bg-[#0B0B0F] p-4 sm:p-6 shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
        <div className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.16em] text-zinc-400">
          <ImageIcon className="w-3.5 h-3.5 text-cyan-300" />
          <span>Frame &amp; Aspect Previewer</span>
        </div>
        <div className="flex gap-1.5">
          {(['16:9', '9:16', '1:1'] as const).map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => setAspect(a)}
              className={[
                'rounded-full px-3 py-1 text-[12px] font-mono cursor-pointer',
                aspect === a ? 'bg-white text-black font-semibold' : 'bg-white/[0.05] text-zinc-400 hover:text-white',
              ].join(' ')}
            >
              {a}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 grid lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-7 flex justify-center">
          <div
            className={[
              'relative overflow-hidden rounded-2xl border border-white/[0.1] bg-black',
              aspect === '16:9' ? 'aspect-video w-full' : aspect === '9:16' ? 'aspect-[9/16] w-[220px]' : 'aspect-square w-[290px]',
            ].join(' ')}
          >
            <img src={frame.src} alt={frame.label} className="w-full h-full object-cover" />
            <span className="absolute top-3 left-3 rounded-full border border-white/15 bg-black/75 px-2.5 py-1 text-[10px] font-mono text-zinc-200">
              {frame.tag}
            </span>
          </div>
        </div>
        <div className="lg:col-span-5 space-y-2.5">
          {THUMB_FRAMES.map((t, i) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFrameIdx(i)}
              className={[
                'w-full flex items-center gap-3 rounded-xl border p-2.5 text-left transition-colors cursor-pointer',
                frameIdx === i
                  ? 'border-white bg-white/[0.08] text-white'
                  : 'border-white/[0.13] bg-black/60 text-zinc-400 hover:text-white',
              ].join(' ')}
            >
              <img src={t.src} alt="" className="w-16 h-10 rounded-lg object-cover shrink-0 border border-white/10" />
              <div className="min-w-0">
                <p className="text-[13px] font-medium truncate">{t.label}</p>
                <p className="text-[11px] font-mono text-zinc-500 truncate">{t.tag}</p>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* 10. AI REFRAME SHOWCASE */
export function AiReframeShowcase() {
  const [mode, setMode] = useState<'active-speaker' | 'center-lock' | 'smooth-pan'>('active-speaker');
  const [outRatio, setOutRatio] = useState<'9:16' | '1:1'>('9:16');

  const modeDesc =
    mode === 'active-speaker'
      ? 'OpenCV Haar + mouth-motion detection tracks who is speaking and shifts the crop window cleanly.'
      : mode === 'center-lock'
        ? 'Locks a centered vertical crop for single-speaker desk or studio shots.'
        : 'smooth_crop_keyframes damps camera pan velocity for gentle lateral motion.';

  return (
    <div className="max-w-5xl mx-auto rounded-[24px] border border-white/[0.14] bg-[#0B0B0F] p-4 sm:p-6 shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
        <div className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.16em] text-zinc-400">
          <Crop className="w-3.5 h-3.5 text-cyan-300" />
          <span>Live 16:9 → {outRatio} Active-Speaker Reframe</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {([
            ['active-speaker', 'Active Speaker'],
            ['center-lock', 'Center Lock'],
            ['smooth-pan', 'Smooth Pan'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMode(id)}
              className={[
                'rounded-full px-3 py-1 text-[12px] cursor-pointer transition-colors',
                mode === id ? 'bg-white text-black font-semibold' : 'bg-white/[0.05] text-zinc-300 hover:text-white',
              ].join(' ')}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setOutRatio(outRatio === '9:16' ? '1:1' : '9:16')}
            className="rounded-full border border-cyan-400/40 bg-cyan-400/10 px-3 py-1 text-[12px] font-mono text-cyan-300 cursor-pointer"
          >
            Out: {outRatio}
          </button>
        </div>
      </div>

      <div className="mt-5 grid lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-7 relative">
          <FeatureVideo
            media={VIDEOS.featPodcastDuo}
            aspect="video"
            label="Source 16:9 · vision.py tracking"
            specBadge="OpenCV · Mouth-Motion"
            className="rounded-2xl border border-white/[0.14]"
          />
          {/* Active crop frame overlay */}
          <div
            className={[
              'pointer-events-none absolute top-3 bottom-3 border-2 border-cyan-400 rounded-xl shadow-[0_0_0_9999px_rgba(0,0,0,0.35)] transition-all duration-300',
              mode === 'active-speaker'
                ? 'left-[22%] w-[34%]'
                : mode === 'center-lock'
                  ? 'left-[33%] w-[34%]'
                  : 'left-[44%] w-[34%]',
            ].join(' ')}
          >
            <span className="absolute -top-2.5 left-2 rounded bg-cyan-400 px-1.5 py-0.5 text-[9px] font-mono font-bold uppercase text-black">
              {outRatio} Crop
            </span>
          </div>
        </div>
        <div className="lg:col-span-5 flex flex-col items-center gap-3">
          <FeatureVideo
            media={VIDEOS.v2}
            aspect={outRatio === '9:16' ? 'vertical' : 'square'}
            caption="SPEAKER TRACKED"
            captionStyle="karaoke"
            label={'Output ' + outRatio}
            className={
              'rounded-2xl border border-cyan-400/35 ' + (outRatio === '9:16' ? 'w-[210px]' : 'w-[260px]')
            }
          />
          <p className="text-[12px] text-zinc-400 text-center max-w-xs">{modeDesc}</p>
        </div>
      </div>
    </div>
  );
}

/* 11. BRAND TEMPLATE SHOWCASE */
export function BrandTemplateShowcase() {
  const [watermark, setWatermark] = useState<'top-left' | 'top-right' | 'off'>('top-right');
  const [capStyle, setCapStyle] = useState<'karaoke' | 'clean' | 'bold'>('karaoke');
  const [accent, setAccent] = useState('#a3e635');
  const [musicDuck, setMusicDuck] = useState(true);

  return (
    <div className="max-w-5xl mx-auto rounded-[24px] border border-white/[0.14] bg-[#0B0B0F] p-4 sm:p-6 shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
        <div className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.16em] text-zinc-400">
          <Palette className="w-3.5 h-3.5 text-cyan-300" />
          <span>Interactive Brand Kit Customizer · /api/brand-kit</span>
        </div>
        <span className="text-[11px] font-mono text-zinc-500">Assets: logo · music · broll · intro</span>
      </div>

      <div className="mt-5 grid lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-5 flex justify-center">
          <div className="relative w-[235px]">
            <FeatureVideo
              media={VIDEOS.solEcommerce}
              aspect="vertical"
              caption="YOUR BRAND EVERY CLIP"
              specBadge="/api/brand-kit"
              captionStyle={capStyle}
              captionAccent={accent}
              className="rounded-2xl border border-white/[0.1]"
            />
            {watermark !== 'off' ? (
              <div
                className={[
                  'absolute top-3 rounded-md border border-white/20 bg-black/75 backdrop-blur-sm px-2.5 py-1 text-[10px] font-mono font-bold tracking-wider text-white',
                  watermark === 'top-left' ? 'left-3' : 'right-3',
                ].join(' ')}
              >
                CLIPPER KIT
              </div>
            ) : null}
          </div>
        </div>
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-xl border border-white/[0.13] bg-black/70 p-4 space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-zinc-500 mb-2">Watermark Logo</p>
                <div className="flex gap-1.5">
                  {(['top-left', 'top-right', 'off'] as const).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setWatermark(w)}
                      className={[
                        'flex-1 rounded-lg border py-1.5 text-[11px] font-mono cursor-pointer',
                        watermark === w
                          ? 'border-white bg-white text-black font-semibold'
                          : 'border-white/[0.1] bg-[#141417] text-zinc-300',
                      ].join(' ')}
                    >
                      {w}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-zinc-500 mb-2">Caption Style</p>
                <div className="flex gap-1.5">
                  {(['karaoke', 'clean', 'bold'] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCapStyle(c)}
                      className={[
                        'flex-1 rounded-lg border py-1.5 text-[11px] font-mono cursor-pointer',
                        capStyle === c
                          ? 'border-white bg-white text-black font-semibold'
                          : 'border-white/[0.1] bg-[#141417] text-zinc-300',
                      ].join(' ')}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono uppercase text-zinc-500">Accent:</span>
                {['#a3e635', '#fbbf24', '#38bdf8', '#f472b6'].map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={'Select accent ' + hex}
                    onClick={() => setAccent(hex)}
                    className={['w-5 h-5 rounded-full border-2 cursor-pointer', accent === hex ? 'border-white scale-110' : 'border-transparent'].join(' ')}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={() => setMusicDuck(!musicDuck)}
                className={[
                  'rounded-full px-3 py-1 text-[11px] font-mono border cursor-pointer',
                  musicDuck
                    ? 'border-cyan-400/40 bg-cyan-400/15 text-cyan-300'
                    : 'border-white/10 bg-white/[0.04] text-zinc-400',
                ].join(' ')}
              >
                Music Ducking: {musicDuck ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* 12. TEAM WORKSPACE SHOWCASE (ROADMAP) */
const ROLE_MATRIX = [
  { cap: 'Import videos & manage billing/quotas', owner: true, editor: false, reviewer: false },
  { cap: 'Edit timelines, captions & Brand Kit', owner: true, editor: true, reviewer: false },
  { cap: 'Download MP4 / ZIP / FCPXML exports', owner: true, editor: true, reviewer: true },
  { cap: 'Comment on immutable revisions', owner: true, editor: true, reviewer: true },
];

export function TeamWorkspaceShowcase() {
  return (
    <div className="max-w-5xl mx-auto rounded-[24px] border border-white/[0.14] bg-[#0B0B0F] p-4 sm:p-6 shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-white/[0.07]">
        <div className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.16em] text-zinc-400">
          <Users className="w-3.5 h-3.5 text-sky-400" />
          <span>Live RBAC Matrix · /api/teams/{'{team_id}'}/members + audit-logs</span>
        </div>
        <span className="rounded-full border border-white/10 bg-black px-2.5 py-0.5 text-[11px] font-mono text-zinc-400">
          Today: Single-account ownership (jobs.owner)
        </span>
      </div>

      <div className="mt-5 overflow-x-auto">
        <table className="w-full text-left border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-white/[0.13] text-[11px] font-mono uppercase tracking-[0.14em] text-zinc-500">
              <th className="py-2.5 pr-4">Workspace Capability (owner/admin/editor/viewer)</th>
              <th className="py-2.5 px-3 text-center">Owner</th>
              <th className="py-2.5 px-3 text-center">Editor</th>
              <th className="py-2.5 px-3 text-center">Reviewer</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {ROLE_MATRIX.map((row) => (
              <tr key={row.cap} className="text-zinc-300">
                <td className="py-3 pr-4">{row.cap}</td>
                <td className="py-3 px-3 text-center">{row.owner ? <Check className="w-4 h-4 text-cyan-300 mx-auto" /> : <span className="text-zinc-600">—</span>}</td>
                <td className="py-3 px-3 text-center">{row.editor ? <Check className="w-4 h-4 text-cyan-300 mx-auto" /> : <span className="text-zinc-600">—</span>}</td>
                <td className="py-3 px-3 text-center">{row.reviewer ? <Check className="w-4 h-4 text-cyan-300 mx-auto" /> : <span className="text-zinc-600">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* 13. ENHANCE SPEECH SHOWCASE */
export function EnhanceSpeechShowcase() {
  const [enhanced, setEnhanced] = useState(true);

  return (
    <div className="max-w-5xl mx-auto rounded-[24px] border border-white/[0.14] bg-[#0B0B0F] p-4 sm:p-6 shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
        <div className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.16em] text-zinc-400">
          <AudioLines className="w-3.5 h-3.5 text-cyan-300" />
          <span>FFmpeg Audio Pipeline Inspector · audio_ops.py</span>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setEnhanced(false)}
            className={[
              'rounded-full px-3 py-1 text-[12px] cursor-pointer',
              !enhanced ? 'bg-white text-black font-semibold' : 'bg-white/[0.05] text-zinc-400 hover:text-white',
            ].join(' ')}
          >
            Raw Source
          </button>
          <button
            type="button"
            onClick={() => setEnhanced(true)}
            className={[
              'rounded-full px-3 py-1 text-[12px] cursor-pointer',
              enhanced ? 'bg-cyan-400 text-black font-semibold' : 'bg-white/[0.05] text-zinc-400 hover:text-white',
            ].join(' ')}
          >
            FFmpeg Enhanced (−14 LUFS)
          </button>
        </div>
      </div>

      <div className="mt-5 grid lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-6">
          <FeatureVideo
            media={VIDEOS.solChurch}
            aspect="video"
            caption={enhanced ? 'AFFTDN + -14 LUFS ACTIVE' : 'UNPROCESSED SOURCE AUDIO'}
            specBadge={enhanced ? 'FFmpeg · -14 LUFS' : 'Bypass'}
            label={enhanced ? 'Enhanced Chain' : 'Bypass'}
            className="rounded-2xl border border-white/[0.14]"
          />
        </div>
        <div className="lg:col-span-6 space-y-3">
          {[
            { name: '01 · Silence & Filler Trim', active: enhanced, spec: 'Removes dead air & remaps ASS caption timestamps' },
            { name: '02 · FFmpeg afftdn Denoise', active: enhanced, spec: 'Reduces steady room hiss and mic floor noise' },
            { name: '03 · EBU R128 loudnorm', active: enhanced, spec: 'Targets I=-14 LUFS · TP=-1.5 dBTP · LRA=11' },
          ].map((stage) => (
            <div
              key={stage.name}
              className={[
                'rounded-xl border p-3.5 transition-colors',
                stage.active
                  ? 'border-cyan-400/35 bg-cyan-400/[0.05]'
                  : 'border-white/[0.07] bg-black/60 opacity-60',
              ].join(' ')}
            >
              <div className="flex items-center justify-between text-[13px] font-medium text-white">
                <span>{stage.name}</span>
                <span className="text-[10px] font-mono uppercase text-cyan-300">{stage.active ? 'Active' : 'Bypassed'}</span>
              </div>
              <p className="mt-1 text-[12px] text-zinc-400">{stage.spec}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* 14. API SHOWCASE */
const API_SNIPPETS: Record<string, { label: string; curl: string; ts: string; py: string }> = {
  create: {
    label: 'POST /projects',
    curl: [
      'curl -b cookies.txt -X POST http://127.0.0.1:8000/projects \\',
      '  -F "file=@interview.mp4" \\',
      '  -F "query=founder lessons" \\',
      '  -F "auto_edit=true"',
    ].join('\n'),
    ts: [
      'const form = new FormData();',
      'form.append("file", fileBlob, "interview.mp4");',
      'form.append("query", "founder lessons");',
      'form.append("auto_edit", "true");',
      'const res = await fetch("http://127.0.0.1:8000/projects", {',
      '  method: "POST", credentials: "include", body: form,',
      '});',
    ].join('\n'),
    py: [
      'import httpx',
      'with open("interview.mp4", "rb") as f:',
      '    r = httpx.post(',
      '        "http://127.0.0.1:8000/projects",',
      '        files={"file": f},',
      '        data={"query": "founder lessons", "auto_edit": "true"},',
      '        cookies={"clipper_session": SESSION},',
      '    )',
    ].join('\n'),
  },
  clips: {
    label: 'GET /projects/{id}/clips',
    curl: 'curl -b cookies.txt http://127.0.0.1:8000/projects/p_01/clips',
    ts: [
      'const clips = await fetch("http://127.0.0.1:8000/projects/p_01/clips", {',
      '  credentials: "include",',
      '}).then((r) => r.json());',
    ].join('\n'),
    py: [
      'import httpx',
      'clips = httpx.get(',
      '    "http://127.0.0.1:8000/projects/p_01/clips",',
      '    cookies={"clipper_session": SESSION},',
      ').json()',
    ].join('\n'),
  },
  xml: {
    label: 'GET .../export-xml',
    curl: 'curl -b cookies.txt "http://127.0.0.1:8000/projects/p_01/clips/0/export-xml?ratio=9:16" -o clip0.fcpxml',
    ts: [
      'const xml = await fetch(',
      '  "http://127.0.0.1:8000/projects/p_01/clips/0/export-xml?ratio=9:16",',
      '  { credentials: "include" }',
      ').then((r) => r.text());',
    ].join('\n'),
    py: [
      'import httpx',
      'xml = httpx.get(',
      '    "http://127.0.0.1:8000/projects/p_01/clips/0/export-xml",',
      '    params={"ratio": "9:16"},',
      '    cookies={"clipper_session": SESSION},',
      ').text',
    ].join('\n'),
  },
  caps: {
    label: 'GET /api/capabilities',
    curl: 'curl http://127.0.0.1:8000/api/capabilities',
    ts: 'const caps = await fetch("http://127.0.0.1:8000/api/capabilities").then((r) => r.json());',
    py: [
      'import httpx',
      'caps = httpx.get("http://127.0.0.1:8000/api/capabilities").json()',
    ].join('\n'),
  },
};

export function ApiShowcase() {
  const [ep, setEp] = useState<'create' | 'clips' | 'xml' | 'caps'>('create');
  const [lang, setLang] = useState<'curl' | 'ts' | 'py'>('curl');
  const [copied, setCopied] = useState(false);

  const code = API_SNIPPETS[ep][lang];

  function copyCode() {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(code).catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  }

  return (
    <div className="max-w-5xl mx-auto rounded-[24px] border border-white/[0.14] bg-[#0B0B0F] p-4 sm:p-6 shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
        <div className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.16em] text-zinc-400">
          <Code2 className="w-3.5 h-3.5 text-cyan-300" />
          <span>Local FastAPI Endpoint Explorer · 127.0.0.1:8000</span>
        </div>
        <div className="flex gap-1.5">
          {([
            ['curl', 'cURL'],
            ['ts', 'TypeScript'],
            ['py', 'Python'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setLang(id)}
              className={[
                'rounded-full px-3 py-1 text-[12px] font-mono cursor-pointer',
                lang === id ? 'bg-white text-black font-semibold' : 'bg-white/[0.05] text-zinc-400 hover:text-white',
              ].join(' ')}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {(Object.keys(API_SNIPPETS) as Array<keyof typeof API_SNIPPETS>).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setEp(key as 'create' | 'clips' | 'xml' | 'caps')}
            className={[
              'rounded-lg border px-3 py-1.5 text-[12px] font-mono cursor-pointer transition-colors',
              ep === key
                ? 'border-cyan-400/60 bg-cyan-400/10 text-lime-200'
                : 'border-white/[0.13] bg-black/60 text-zinc-400 hover:text-white',
            ].join(' ')}
          >
            {API_SNIPPETS[key].label}
          </button>
        ))}
      </div>

      <div className="mt-4 rounded-2xl border border-white/[0.13] bg-black p-4">
        <div className="flex items-center justify-between text-[11px] font-mono text-zinc-500 pb-2 border-b border-white/[0.06]">
          <span>Cookie-session auth today · Bearer API keys planned</span>
          <button
            type="button"
            onClick={copyCode}
            className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-0.5 text-zinc-300 hover:text-white cursor-pointer"
          >
            {copied ? <Check className="w-3 h-3 text-cyan-300" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
        <pre className="mt-3 text-[12px] font-mono text-zinc-200 overflow-x-auto leading-relaxed">{code}</pre>
      </div>
    </div>
  );
}

/* 15. MCP SHOWCASE (ROADMAP) */
const MCP_CLIENTS = ['Claude', 'Cursor', 'Codex', 'Custom MCP'] as const;

export function McpShowcase() {
  const [client, setClient] = useState<(typeof MCP_CLIENTS)[number]>('Claude');

  const configSnippet = [
    '{',
    '  "mcpServers": {',
    '    "clipper": {',
    '      "command": "python",',
    '      "args": ["-m", "clipper.mcp_server"],',
    '      "env": { "CLIPPER_API_KEY": "clp_live_planned" }',
    '    }',
    '  }',
    '}',
  ].join('\n');

  return (
    <div className="max-w-5xl mx-auto rounded-[24px] border border-white/[0.14] bg-[#0B0B0F] p-4 sm:p-6 shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
        <div className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.16em] text-zinc-400">
          <Terminal className="w-3.5 h-3.5 text-sky-400" />
          <span>Live clipper-mcp Tool Catalog · 8 stdio JSON-RPC 2.0 Tools</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {MCP_CLIENTS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setClient(c)}
              className={[
                'rounded-full px-3 py-1 text-[12px] cursor-pointer',
                client === c ? 'bg-white text-black font-semibold' : 'bg-white/[0.05] text-zinc-300 hover:text-white',
              ].join(' ')}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 space-y-2.5">
          {[
            ['create_project', 'Import local file or URL with optional query & auto_edit'],
            ['get_clips', 'Return ranked candidate windows and transcript excerpts'],
            ['render_edit', 'Render 9:16 / 1:1 / 16:9 clip with Brand Kit & audio filters'],
            ['export_xml', 'Generate an FCPXML timeline for Final Cut or DaVinci Resolve'],
          ].map(([tool, desc]) => (
            <div key={tool} className="rounded-xl border border-white/[0.13] bg-black/70 p-3.5">
              <div className="flex items-center justify-between">
                <code className="text-[12px] font-semibold text-white">{tool}()</code>
                <span className="rounded-full bg-emerald-400/10 border border-emerald-400/30 px-2 py-0.5 text-[10px] font-mono text-emerald-300">Live</span>
              </div>
              <p className="mt-1 text-[12px] text-zinc-400">{desc}</p>
            </div>
          ))}
        </div>
        <div className="lg:col-span-6 rounded-2xl border border-white/[0.13] bg-black p-4 flex flex-col justify-between">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-zinc-500 pb-2 border-b border-white/[0.06]">
              Live {client} clipper-mcp Config (Bearer API Key)
            </p>
            <pre className="mt-3 text-[12px] font-mono text-zinc-300 overflow-x-auto leading-relaxed">{configSnippet}</pre>
          </div>
          <p className="mt-4 text-[12px] text-zinc-500">
            Requires Bearer API-key auth on FastAPI first. Today, automate via the local REST endpoints on <code className="text-zinc-300">127.0.0.1:8000</code>.
          </p>
        </div>
      </div>
    </div>
  );
}

/* 16. INSPIRATION GALLERY SHOWCASE (12 DISTINCT LOCAL DEMO CLIPS) */
const DEMO_CLIPS = [
  { id: 'g1', category: 'Vertical Short', title: 'Culinary studio vertical short', format: '9:16 · libass karaoke', media: VIDEOS.featCooking, tool: 'captions' },
  { id: 'g2', category: 'Vertical Short', title: 'Rooftop lifestyle ad hook', format: '9:16 · 20-seg timeline', media: VIDEOS.solAdvertiser, tool: 'editor', objectClass: 'object-cover object-top' },
  { id: 'g3', category: 'Business', title: 'Skincare unboxing product short', format: '9:16 · Brand Kit', media: VIDEOS.solEcommerce, tool: 'brand-templates' },
  { id: 'g4', category: 'Talking Head', title: 'Coffee studio multilingual take', format: '9:16 · Whisper timestamps', media: VIDEOS.featDubbing, tool: 'ai-dubbing' },
  { id: 'g5', category: 'Business', title: 'Luxury listing walkthrough cut', format: '16:9 -> 9:16 Reframe', media: VIDEOS.solRealEstate, tool: 'ai-reframe' },
  { id: 'g6', category: 'Talking Head', title: 'RGB gaming VOD highlight', format: '16:9 · Transcript rank', media: VIDEOS.solLivestream, tool: 'clip-anything' },
  { id: 'g7', category: 'Business', title: 'Tokyo night cinema B-roll pass', format: '16:9 · Local B-Roll', media: VIDEOS.featBroll, tool: 'ai-b-roll' },
  { id: 'g8', category: 'Podcast', title: 'Two-host walnut studio podcast', format: '16:9 -> 9:16 Active Speaker', media: VIDEOS.featPodcastDuo, tool: 'ai-reframe' },
  { id: 'g9', category: 'Podcast', title: 'Broadcast studio anchor cut', format: '16:9 · FCPXML 1.9', media: VIDEOS.solBroadcast, tool: 'export-xml' },
  { id: 'g10', category: 'Talking Head', title: 'Auditorium stage speech polish', format: '16:9 · afftdn + -14 LUFS', media: VIDEOS.solChurch, tool: 'enhance-speech' },
  { id: 'g11', category: 'Vertical Short', title: 'Neon desk creator vertical clip', format: '9:16 · Bold captions', media: VIDEOS.vertical, tool: 'captions' },
  { id: 'g12', category: 'Vertical Short', title: 'Dark studio mic talking head', format: '9:16 · Auto-edit pass', media: VIDEOS.v1, tool: 'ai-producer' },
];

export function InspirationGalleryShowcase() {
  const [cat, setCat] = useState('All');
  const cats = ['All', 'Podcast', 'Talking Head', 'Business', 'Vertical Short'];
  const items = cat === 'All' ? DEMO_CLIPS : DEMO_CLIPS.filter((c) => c.category === cat);

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {cats.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCat(c)}
              className={[
                'rounded-full px-3.5 py-1.5 text-[12px] font-medium cursor-pointer transition-colors',
                cat === c ? 'bg-white text-black' : 'bg-[#0B0B0F] border border-white/[0.13] text-zinc-300 hover:text-white',
              ].join(' ')}
            >
              {c}
            </button>
          ))}
        </div>
        <span className="text-[11px] font-mono text-zinc-500">
          12 distinct local CLIPPER demo assets · Community GET /gallery planned
        </span>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {items.map((item) => (
          <div
            key={item.id}
            className="rounded-[20px] border border-white/[0.13] bg-[#0B0B0F] overflow-hidden flex flex-col justify-between hover:border-white/[0.18] transition-colors"
          >
            <FeatureVideo
              media={item.media}
              aspect="video"
              label={item.category}
              specBadge={item.format}
              objectClass={'objectClass' in item && item.objectClass ? item.objectClass : 'object-cover'}
              className="border-b border-white/[0.06]"
            />
            <div className="p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[14px] font-semibold text-white truncate">{item.title}</p>
                <p className="text-[12px] text-zinc-400 truncate">{item.format}</p>
              </div>
              <Link
                href={'/studio?tool=' + item.tool}
                className="shrink-0 rounded-full bg-white text-black text-[12px] font-semibold px-3 py-1.5 hover:bg-zinc-200"
              >
                Open →
              </Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
