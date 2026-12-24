'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Briefcase,
  Building2,
  Calendar,
  Clapperboard,
  Crop,
  Film,
  HeartHandshake,
  Megaphone,
  Mic,
  Radio,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import { VIDEOS } from '../../lib/catalog';
import { FeatureVideo } from '../features/FeatureVideo';

/* 1. CREATORS: Format & platform preset switcher */
const CREATOR_PRESETS = [
  { id: 'shorts', label: 'YouTube Shorts · 9:16', media: VIDEOS.vertical, aspect: 'vertical' as const, style: 'karaoke' as const, caption: 'HOOK IN 3 SECONDS', note: 'Active-speaker 9:16 crop + word-timed libass karaoke captions + -14 LUFS audio.' },
  { id: 'tiktok', label: 'TikTok · Bold', media: VIDEOS.v1, aspect: 'vertical' as const, style: 'bold' as const, caption: 'EVERY WORD TIMED', note: 'High-contrast bold libass header preset with silence & filler removal.' },
  { id: 'reels', label: 'Reels · Clean', media: VIDEOS.featDubbing, aspect: 'vertical' as const, style: 'clean' as const, caption: 'RAW FOOTAGE TO READY', note: 'Minimal clean subtitles with Brand Kit watermark and music ducking.' },
  { id: 'square', label: 'Feed · 1:1', media: VIDEOS.v3, aspect: 'square' as const, style: 'karaoke' as const, caption: 'SQUARE CUT READY', note: 'Reframed 1:1 revision saved alongside your 9:16 export in SQLite.' },
];

export function CreatorsShowcase() {
  const [idx, setIdx] = useState(0);
  const p = CREATOR_PRESETS[idx];
  return (
    <div className="max-w-5xl mx-auto rounded-[24px] border border-white/[0.14] bg-[#0B0B0F] p-4 sm:p-6 shadow-[0_24px_80px_rgba(4,7,24,0.32)]">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
        <div className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.16em] text-zinc-400">
          <Sparkles className="w-3.5 h-3.5 text-cyan-300" />
          <span>Creator Format &amp; Caption Preset Switcher</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {CREATOR_PRESETS.map((item, i) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setIdx(i)}
              className={[
                'rounded-full px-3 py-1 text-[12px] cursor-pointer transition-colors',
                idx === i ? 'bg-white text-black font-semibold' : 'bg-white/[0.05] text-zinc-300 hover:text-white',
              ].join(' ')}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-5 grid lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-5 flex justify-center">
          <FeatureVideo
            media={p.media}
            aspect={p.aspect}
            caption={p.caption}
            captionStyle={p.style}
            label={p.label}
            specBadge="libass · Local FFmpeg"
            className={'rounded-2xl border border-white/[0.1] ' + (p.aspect === 'vertical' ? 'w-[225px]' : 'w-[270px]')}
          />
        </div>
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-xl border border-white/[0.13] bg-black/70 p-4">
            <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-cyan-300">Live Local Render</p>
            <p className="mt-2 text-[15px] font-semibold text-white">{p.label}</p>
            <p className="mt-1.5 text-[13px] text-zinc-400 leading-relaxed">{p.note}</p>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-[#131316] p-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-[12px] text-zinc-400">Runs via local FastAPI + FFmpeg + libass on port 8000</span>
            <Link href="/studio?tool=ai-producer&mode=auto-edit" className="rounded-full bg-white text-black text-[12px] font-semibold px-3.5 py-1.5 hover:bg-zinc-200">
              Launch Studio →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

/* 2. MEDIA & ENTERTAINMENT: Broadcast clip-to-FCPXML & multi-ratio preview */
export function MediaShowcase() {
  const [ratio, setRatio] = useState<'9:16' | '1:1' | '16:9'>('9:16');
  const dims = ratio === '9:16' ? '1080x1920' : ratio === '1:1' ? '1080x1080' : '1920x1080';
  const xml = [
    '<fcpxml version="1.9">',
    '  <resources>',
    '    <format id="r1" frameDuration="1/30s" size="' + dims + '" />',
    '    <asset id="r2" src="file:///studio/masters/interview_ep42.mov" />',
    '  </resources>',
    '  <project name="broadcast_cut_' + ratio.replace(':', 'x') + '">',
    '    <asset-clip ref="r2" start="184s" duration="42s" />',
    '  </project>',
    '</fcpxml>',
  ].join('\n');

  return (
    <div className="max-w-5xl mx-auto rounded-[24px] border border-white/[0.14] bg-[#0B0B0F] p-4 sm:p-6 shadow-[0_24px_80px_rgba(4,7,24,0.32)]">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
        <div className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.16em] text-zinc-400">
          <Clapperboard className="w-3.5 h-3.5 text-cyan-300" />
          <span>Broadcast Clip-to-FCPXML &amp; Multi-Ratio Preview</span>
        </div>
        <div className="flex gap-1.5">
          {(['9:16', '1:1', '16:9'] as const).map((r) => (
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
        </div>
      </div>
      <div className="mt-5 grid lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-6">
          <FeatureVideo
            media={VIDEOS.podcast}
            aspect="video"
            caption={'MASTER -> ' + ratio + ' + FCPXML'}
            label={'Source Linked · ' + dims}
            specBadge="FCPXML 1.9 · 30fps"
            className="rounded-2xl border border-white/[0.14]"
          />
        </div>
        <div className="lg:col-span-6 rounded-2xl border border-white/[0.13] bg-black p-4">
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-zinc-500 pb-2 border-b border-white/[0.06]">
            GET /projects/{'{id}'}/clips/0/export-xml?ratio={ratio}
          </p>
          <pre className="mt-3 text-[11px] sm:text-[12px] font-mono text-zinc-300 overflow-x-auto leading-relaxed">{xml}</pre>
        </div>
      </div>
    </div>
  );
}

/* 3. MARKETERS: Campaign clip + social-copy generator preview */
const CAMPAIGN_CHANNELS = [
  { id: 'li', name: 'LinkedIn · 1:1', copy: 'One 40-minute product webinar just turned into five focused clips — cut, captioned, and branded locally in CLIPEX Studio.', status: 'ready_manual' },
  { id: 'yt', name: 'YouTube Shorts · 9:16', copy: 'Here is how our team ships weekly video updates without waiting on cloud render queues. #marketing #video', status: 'scheduled_local' },
  { id: 'ig', name: 'Instagram Reels · 9:16', copy: 'Save this workflow if your team records webinars or founder Q&As every month. #contentmarketing', status: 'scheduled_local' },
];

export function MarketersShowcase() {
  const [idx, setIdx] = useState(0);
  const ch = CAMPAIGN_CHANNELS[idx];
  return (
    <div className="max-w-5xl mx-auto rounded-[24px] border border-white/[0.14] bg-[#0B0B0F] p-4 sm:p-6 shadow-[0_24px_80px_rgba(4,7,24,0.32)]">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
        <div className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.16em] text-zinc-400">
          <Calendar className="w-3.5 h-3.5 text-cyan-300" />
          <span>Campaign Clip &amp; Local Social-Copy Preview</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {CAMPAIGN_CHANNELS.map((c, i) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setIdx(i)}
              className={[
                'rounded-full px-3 py-1 text-[12px] cursor-pointer',
                idx === i ? 'bg-white text-black font-semibold' : 'bg-white/[0.05] text-zinc-300 hover:text-white',
              ].join(' ')}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-5 grid lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-6">
          <FeatureVideo
            media={VIDEOS.business}
            aspect="video"
            caption="WEBINAR TAKEAWAY"
            captionStyle="clean"
            label={ch.name}
            className="rounded-2xl border border-white/[0.14]"
          />
        </div>
        <div className="lg:col-span-6 space-y-3">
          <div className="rounded-xl border border-white/[0.13] bg-black/70 p-4">
            <div className="flex items-center justify-between text-[11px] font-mono text-zinc-500">
              <span>GET .../social-copy · Draft</span>
              <span className="rounded-full bg-cyan-400/15 border border-cyan-400/30 px-2 py-0.5 text-cyan-300">{ch.status}</span>
            </div>
            <p className="mt-3 text-[14px] text-white leading-relaxed">{ch.copy}</p>
          </div>
          <p className="text-[12px] text-zinc-500">
            Stored in local SQLite via <code className="text-zinc-300">POST /publishing</code>. Direct OAuth auto-posting is planned.
          </p>
        </div>
      </div>
    </div>
  );
}

/* 4. PODCASTERS: Active-speaker reframe + karaoke caption toggle */
export function PodcastersShowcase() {
  const [speaker, setSpeaker] = useState<'host-a' | 'host-b'>('host-a');
  const [cap, setCap] = useState<'karaoke' | 'clean' | 'bold'>('karaoke');

  return (
    <div className="max-w-5xl mx-auto rounded-[24px] border border-white/[0.14] bg-[#0B0B0F] p-4 sm:p-6 shadow-[0_24px_80px_rgba(4,7,24,0.32)]">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
        <div className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.16em] text-zinc-400">
          <Mic className="w-3.5 h-3.5 text-cyan-300" />
          <span>Active-Speaker Tracking &amp; Caption Preview</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {([
            ['host-a', 'Track Speaker A'],
            ['host-b', 'Track Speaker B'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSpeaker(id)}
              className={[
                'rounded-full px-3 py-1 text-[12px] cursor-pointer',
                speaker === id ? 'bg-white text-black font-semibold' : 'bg-white/[0.05] text-zinc-300 hover:text-white',
              ].join(' ')}
            >
              {label}
            </button>
          ))}
          <span className="text-zinc-600">|</span>
          {(['karaoke', 'clean', 'bold'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setCap(s)}
              className={[
                'rounded-full px-2.5 py-1 text-[11px] font-mono capitalize cursor-pointer',
                cap === s ? 'bg-cyan-400 text-black font-semibold' : 'bg-white/[0.05] text-zinc-400 hover:text-white',
              ].join(' ')}
            >
              {s}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-5 grid lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-7 relative">
          <FeatureVideo
            media={VIDEOS.debate}
            aspect="video"
            label="16:9 Two-Shot · vision.py mouth-motion"
            specBadge="OpenCV · Active Speaker"
            className="rounded-2xl border border-white/[0.14]"
          />
          <div
            className={[
              'pointer-events-none absolute top-3 bottom-3 w-[34%] border-2 border-cyan-400 rounded-xl shadow-[0_0_0_9999px_rgba(0,0,0,0.32)] transition-all duration-300',
              speaker === 'host-a' ? 'left-[14%]' : 'left-[52%]',
            ].join(' ')}
          >
            <span className="absolute -top-2.5 left-2 rounded bg-cyan-400 px-1.5 py-0.5 text-[9px] font-mono font-bold uppercase text-black">
              Active Speaker
            </span>
          </div>
        </div>
        <div className="lg:col-span-5 flex justify-center">
          <FeatureVideo
            media={VIDEOS.v2}
            aspect="vertical"
            caption="SPEAKER LOCKED 9:16"
            captionStyle={cap}
            label={'9:16 · ' + cap}
            className="rounded-2xl border border-cyan-400/35 w-[215px]"
          />
        </div>
      </div>
    </div>
  );
}

/* 5. AGENCIES: Brand-kit switching & deliverables preview */
const AGENCY_PROFILES = [
  { id: 'c1', name: 'Tech Founder', accent: '#a855f7', style: 'karaoke' as const, badge: 'FOUNDER KIT', exports: ['MP4 9:16', 'Batch ZIP', 'FCPXML'] },
  { id: 'c2', name: 'Podcast Network', accent: '#38bdf8', style: 'bold' as const, badge: 'SHOW KIT', exports: ['MP4 9:16', 'MP4 1:1', 'FCPXML'] },
  { id: 'c3', name: 'B2B Executive', accent: '#c084fc', style: 'clean' as const, badge: 'EXEC KIT', exports: ['MP4 1:1', 'MP4 16:9', 'Batch ZIP'] },
];

export function AgenciesShowcase() {
  const [idx, setIdx] = useState(0);
  const prof = AGENCY_PROFILES[idx];
  return (
    <div className="max-w-5xl mx-auto rounded-[24px] border border-white/[0.14] bg-[#0B0B0F] p-4 sm:p-6 shadow-[0_24px_80px_rgba(4,7,24,0.32)]">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
        <div className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.16em] text-zinc-400">
          <Briefcase className="w-3.5 h-3.5 text-cyan-300" />
          <span>Brand Kit Styling &amp; Deliverable Preview</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {AGENCY_PROFILES.map((p, i) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setIdx(i)}
              className={[
                'rounded-full px-3 py-1 text-[12px] cursor-pointer',
                idx === i ? 'bg-white text-black font-semibold' : 'bg-white/[0.05] text-zinc-300 hover:text-white',
              ].join(' ')}
            >
              {p.name}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-5 grid lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-5 flex justify-center">
          <div className="relative w-[225px]">
            <FeatureVideo
              media={VIDEOS.v3}
              aspect="vertical"
              caption="ON-BRAND DELIVERY"
              captionStyle={prof.style}
              captionAccent={prof.accent}
              className="rounded-2xl border border-white/[0.1]"
            />
            <span className="absolute top-3 right-3 rounded border border-white/20 bg-black/75 px-2 py-0.5 text-[10px] font-mono font-bold text-white">
              {prof.badge}
            </span>
          </div>
        </div>
        <div className="lg:col-span-7 space-y-3">
          <div className="rounded-xl border border-white/[0.13] bg-black/70 p-4">
            <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-cyan-300">Live Deliverables</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {prof.exports.map((ex) => (
                <span key={ex} className="rounded-full border border-white/15 bg-white/[0.05] px-3 py-1 text-[12px] font-mono text-zinc-200">
                  {ex}
                </span>
              ))}
            </div>
            <p className="mt-3 text-[12px] text-zinc-400 leading-relaxed">
              Today CLIPEX stores one active Brand Kit per account via <code className="text-zinc-200">/api/brand-kit</code> and versions every cut in SQLite. Multiple named client templates and Team workspaces are planned.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/* 6. LIVESTREAMERS: VOD highlight prompt chip selector */
const VOD_PROMPTS = [
  { id: 'v1', prompt: 'Pull the Q&A answer on setup gear', media: VIDEOS.hero, tc: '01:14:20 – 01:14:55', caption: 'CHAT Q&A CLIP' },
  { id: 'v2', prompt: 'Find the funniest story from stream', media: VIDEOS.debate, tc: '02:08:10 – 02:08:48', caption: 'STREAM STORY' },
  { id: 'v3', prompt: 'Cut a 30s vertical stream teaser', media: VIDEOS.v1, tc: '00:42:05 – 00:42:35', caption: 'VOD TEASER' },
];

export function LivestreamersShowcase() {
  const [idx, setIdx] = useState(0);
  const v = VOD_PROMPTS[idx];
  return (
    <div className="max-w-5xl mx-auto rounded-[24px] border border-white/[0.14] bg-[#0B0B0F] p-4 sm:p-6 shadow-[0_24px_80px_rgba(4,7,24,0.32)]">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-white/[0.07]">
        <div className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.16em] text-zinc-400">
          <Radio className="w-3.5 h-3.5 text-cyan-300" />
          <span>VOD Transcript Prompt Selector</span>
        </div>
        <span className="text-[11px] font-mono text-zinc-500">Live: POST /projects/{'{id}'}/search (Transcript + OpenCV Visual Indexing)</span>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {VOD_PROMPTS.map((item, i) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setIdx(i)}
            className={[
              'rounded-full px-3.5 py-1.5 text-[12px] border cursor-pointer',
              idx === i ? 'bg-white text-black border-white font-semibold' : 'bg-[#141417] text-zinc-300 border-white/[0.13] hover:text-white',
            ].join(' ')}
          >
            “{item.prompt}”
          </button>
        ))}
      </div>
      <div className="mt-5 grid lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-7">
          <FeatureVideo
            media={v.media}
            aspect="video"
            caption={v.caption}
            captionStyle="bold"
            label={v.tc}
            className="rounded-2xl border border-white/[0.14]"
          />
        </div>
        <div className="lg:col-span-5 rounded-xl border border-white/[0.13] bg-black/70 p-4 space-y-2">
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-cyan-300">Matched VOD Window</p>
          <p className="text-[14px] font-semibold text-white">{v.tc}</p>
          <p className="text-[12px] text-zinc-400 leading-relaxed">
            Ranked locally via Faster-Whisper + lexical/Ollama scoring on <code className="text-zinc-200">POST /projects</code>.
          </p>
        </div>
      </div>
    </div>
  );
}

/* 7. ADVERTISERS: Multi-hook variant & aspect-ratio preview */
const AD_HOOKS = [
  { id: 'h1', label: 'Hook A · Problem', line: 'STILL EDITING ADS BY HAND?', segs: 'Seg 1 (0–3s) + Core Body + CTA' },
  { id: 'h2', label: 'Hook B · Proof', line: 'ONE SHOOT. THREE RATIOS.', segs: 'Seg 4 (0–3s) + Core Body + CTA' },
  { id: 'h3', label: 'Hook C · Direct', line: 'CUT VARIATIONS IN MINUTES', segs: 'Seg 7 (0–3s) + Core Body + CTA' },
];

export function AdvertisersShowcase() {
  const [hookIdx, setHookIdx] = useState(0);
  const [ratio, setRatio] = useState<'9:16' | '1:1' | '16:9'>('9:16');
  const h = AD_HOOKS[hookIdx];

  return (
    <div className="max-w-5xl mx-auto rounded-[24px] border border-white/[0.14] bg-[#0B0B0F] p-4 sm:p-6 shadow-[0_24px_80px_rgba(4,7,24,0.32)]">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
        <div className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.16em] text-zinc-400">
          <Megaphone className="w-3.5 h-3.5 text-cyan-300" />
          <span>Multi-Hook Creative Variant Workbench</span>
        </div>
        <div className="flex gap-1.5">
          {(['9:16', '1:1', '16:9'] as const).map((r) => (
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
        </div>
      </div>
      <div className="mt-5 grid lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-5 flex justify-center">
          <FeatureVideo
            media={ratio === '9:16' ? VIDEOS.solEcommerce : VIDEOS.female}
            aspect={ratio === '9:16' ? 'vertical' : ratio === '1:1' ? 'square' : 'video'}
            caption={h.line}
            captionStyle="bold"
            label={h.label + ' · ' + ratio}
            className={'rounded-2xl border border-white/[0.1] ' + (ratio === '9:16' ? 'w-[215px]' : ratio === '1:1' ? 'w-[260px]' : 'w-full')}
          />
        </div>
        <div className="lg:col-span-7 space-y-2.5">
          {AD_HOOKS.map((item, i) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setHookIdx(i)}
              className={[
                'w-full rounded-xl border p-3.5 text-left cursor-pointer transition-colors',
                hookIdx === i ? 'border-cyan-400/60 bg-cyan-400/10 text-white' : 'border-white/[0.13] bg-black/60 text-zinc-400 hover:text-white',
              ].join(' ')}
            >
              <p className="text-[13px] font-semibold">{item.label}</p>
              <p className="text-[11px] font-mono text-zinc-400 mt-0.5">{item.segs}</p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* 8. CHURCH: Sermon moment extraction + clean caption preview */
export function ChurchShowcase() {
  const [style, setStyle] = useState<'clean' | 'karaoke'>('clean');
  return (
    <div className="max-w-5xl mx-auto rounded-[24px] border border-white/[0.14] bg-[#0B0B0F] p-4 sm:p-6 shadow-[0_24px_80px_rgba(4,7,24,0.32)]">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
        <div className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.16em] text-zinc-400">
          <HeartHandshake className="w-3.5 h-3.5 text-cyan-300" />
          <span>Sermon Highlight &amp; Readable Caption Preview</span>
        </div>
        <div className="flex gap-1.5">
          {(['clean', 'karaoke'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStyle(s)}
              className={[
                'rounded-full px-3 py-1 text-[12px] font-mono capitalize cursor-pointer',
                style === s ? 'bg-white text-black font-semibold' : 'bg-white/[0.05] text-zinc-300 hover:text-white',
              ].join(' ')}
            >
              {s} captions
            </button>
          ))}
        </div>
      </div>
      <div className="mt-5 grid lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-7">
          <FeatureVideo
            media={VIDEOS.female}
            aspect="video"
            caption="ENCOURAGEMENT FOR THE WEEK AHEAD"
            captionStyle={style}
            label={'FFmpeg -14 LUFS · ' + style}
            specBadge="afftdn + -14 LUFS"
            className="rounded-2xl border border-white/[0.14]"
          />
        </div>
        <div className="lg:col-span-5 rounded-xl border border-white/[0.13] bg-black/70 p-4 space-y-2.5">
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-cyan-300">Volunteer-Friendly Local Flow</p>
          <p className="text-[13px] text-zinc-300 leading-relaxed">
            Search the Sunday transcript for a key quote, apply your saved church Brand Kit and readable libass captions, and export 9:16 or 16:9 clips locally.
          </p>
        </div>
      </div>
    </div>
  );
}

/* 9. E-COMMERCE: Product demo + vertical reframe & B-roll cutaway */
export function EcommerceShowcase() {
  const [broll, setBroll] = useState(true);
  const [ratio, setRatio] = useState<'9:16' | '1:1'>('9:16');
  return (
    <div className="max-w-5xl mx-auto rounded-[24px] border border-white/[0.14] bg-[#0B0B0F] p-4 sm:p-6 shadow-[0_24px_80px_rgba(4,7,24,0.32)]">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
        <div className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.16em] text-zinc-400">
          <ShoppingBag className="w-3.5 h-3.5 text-cyan-300" />
          <span>Product Demo Framing &amp; Cutaway Preview</span>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setBroll(!broll)}
            className={[
              'rounded-full px-3 py-1 text-[12px] font-semibold cursor-pointer',
              broll ? 'bg-cyan-400 text-black' : 'bg-white/[0.06] text-zinc-300',
            ].join(' ')}
          >
            Product B-Roll: {broll ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            onClick={() => setRatio(ratio === '9:16' ? '1:1' : '9:16')}
            className="rounded-full border border-white/15 bg-white/[0.04] px-3 py-1 text-[12px] font-mono text-white cursor-pointer"
          >
            Ratio: {ratio}
          </button>
        </div>
      </div>
      <div className="mt-5 grid lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-5 flex justify-center">
          <FeatureVideo
            media={broll ? VIDEOS.v2 : VIDEOS.solAdvertiser}
            aspect={ratio === '9:16' ? 'vertical' : 'square'}
            caption={broll ? 'PRODUCT CLOSE-UP OVERLAY' : 'FOUNDER DEMO EXPLAINER'}
            captionStyle="karaoke"
            label={ratio + ' · compose.py'}
            specBadge="Local B-Roll"
            className={'rounded-2xl border border-white/[0.1] ' + (ratio === '9:16' ? 'w-[220px]' : 'w-[265px]')}
          />
        </div>
        <div className="lg:col-span-7 rounded-xl border border-white/[0.13] bg-black/70 p-4 space-y-2">
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-cyan-300">Authentic Local Product Shots</p>
          <p className="text-[13px] text-zinc-300 leading-relaxed">
            Upload your real product close-up to <code className="text-zinc-200">/api/brand-kit/assets/broll</code> and overlay it cleanly over the founder’s voiceover without losing caption sync.
          </p>
        </div>
      </div>
    </div>
  );
}

/* 10. REAL ESTATE: Property walkthrough + local B-roll cutaway */
export function RealEstateShowcase() {
  const [view, setView] = useState<'agent' | 'tour'>('tour');
  return (
    <div className="max-w-5xl mx-auto rounded-[24px] border border-white/[0.14] bg-[#0B0B0F] p-4 sm:p-6 shadow-[0_24px_80px_rgba(4,7,24,0.32)]">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
        <div className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.16em] text-zinc-400">
          <Building2 className="w-3.5 h-3.5 text-cyan-300" />
          <span>Listing Walkthrough &amp; B-Roll Cutaway Preview</span>
        </div>
        <div className="flex gap-1.5">
          {([
            ['tour', 'Local B-Roll Cutaway'],
            ['agent', 'Agent A-Roll Speaker'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setView(id)}
              className={[
                'rounded-full px-3 py-1 text-[12px] cursor-pointer',
                view === id ? 'bg-white text-black font-semibold' : 'bg-white/[0.05] text-zinc-300 hover:text-white',
              ].join(' ')}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-5 grid lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-7">
          <FeatureVideo
            media={view === 'tour' ? VIDEOS.solAgency : VIDEOS.business}
            aspect="video"
            caption={view === 'tour' ? 'LOCAL WALKTHROUGH CUTAWAY' : 'AGENT MARKET UPDATE'}
            captionStyle="clean"
            label={view === 'tour' ? 'B-Roll Overlay · -14 LUFS' : 'Active Speaker · 9:16 Ready'}
            specBadge="compose.py · FFmpeg"
            className="rounded-2xl border border-white/[0.14]"
          />
        </div>
        <div className="lg:col-span-5 rounded-xl border border-white/[0.13] bg-black/70 p-4 space-y-2">
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-cyan-300">On-Site Audio + Branding</p>
          <p className="text-[13px] text-zinc-300 leading-relaxed">
            Reduce hollow room echo with FFmpeg <code className="text-zinc-200">afftdn</code>, normalize voice to <code className="text-zinc-200">-14 LUFS</code>, and stamp your brokerage watermark automatically from Brand Kit.
          </p>
        </div>
      </div>
    </div>
  );
}
