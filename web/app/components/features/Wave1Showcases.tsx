'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Film,
  Globe,
  MessageSquare,
  Scissors,
  Search,
  Type,
  Wand2,
} from 'lucide-react';
import { HORIZONTAL, VERTICAL, VIDEOS } from '../../lib/catalog';
import { FeatureVideo } from './FeatureVideo';

/* 1. AI PRODUCER SHOWCASE */
const PRODUCER_PRESETS = [
  {
    id: 'talking-head',
    name: 'Talking Head',
    media: VIDEOS.hero,
    ratio: '16:9 -> 9:16',
    captionStyle: 'karaoke' as const,
    caption: 'START WITH THE PAYOFF',
    pipeline: 'Whisper -> Score -> OpenCV Reframe -> Karaoke ASS',
    frameNote: 'Clip #1 auto-rendered via _auto_edit_first_clip with karaoke captions & -14 LUFS loudness.',
  },
  {
    id: 'podcast',
    name: 'Podcast Highlight',
    media: VIDEOS.featPodcastDuo,
    ratio: '16:9 -> 9:16',
    captionStyle: 'bold' as const,
    caption: 'ACTIVE SPEAKER LOCKED',
    pipeline: 'Whisper -> Diarize -> Mouth-Motion Track -> Bold ASS',
    frameNote: 'Active-speaker crop follows the speaking host across turns with smoothed keyframes.',
  },
  {
    id: 'business',
    name: 'Founder Breakdown',
    media: VIDEOS.solMarketer,
    ratio: '16:9 -> 1:1',
    captionStyle: 'clean' as const,
    caption: 'CLEAR TAKEAWAY IN 30S',
    pipeline: 'Whisper -> Ollama Rerank -> Clean ASS -> Loudnorm',
    frameNote: 'Semantic reranking pulls the sharpest thesis statement to the top of the clip queue.',
  },
  {
    id: 'vertical',
    name: 'Creator Short',
    media: VIDEOS.featCooking,
    ratio: '9:16 Native',
    captionStyle: 'karaoke' as const,
    caption: 'EVERY WORD TIMED',
    pipeline: 'Whisper -> Silence Trim -> Karaoke ASS -> MP4',
    frameNote: 'Tightens pauses via audio_ops.py while keeping libass word timing locked.',
  },
];

export function AiProducerShowcase() {
  const [presetIdx, setPresetIdx] = useState(0);
  const active = PRODUCER_PRESETS[presetIdx];
  const reel = [VIDEOS.featCooking, VIDEOS.featBroll, VIDEOS.solAdvertiser, VIDEOS.featPodcastDuo, VIDEOS.solEcommerce];

  return (
    <div className="space-y-10">
      <div className="overflow-x-auto pb-2 -mx-4 px-4">
        <div className="flex items-center justify-center gap-3 min-w-max mx-auto">
          {reel.map((m, i) => {
            const isVertical = i % 2 === 0;
            return (
              <FeatureVideo
                key={m.video + i}
                media={m}
                aspect={isVertical ? 'vertical' : 'video'}
                caption={
                  ['HOOK IN 3S', 'SPEAKER TRACKED', 'TIMED CAPTIONS', 'LOCAL FFMPEG', 'READY TO EXPORT'][i]
                }
                captionStyle={isVertical ? 'karaoke' : 'default'}
                className={[
                  'rounded-2xl border border-white/[0.1] shrink-0 shadow-[0_20px_50px_rgba(4,7,24,0.32)]',
                  isVertical ? 'w-[148px] sm:w-[176px]' : 'w-[280px] sm:w-[360px]',
                ].join(' ')}
              />
            );
          })}
        </div>
      </div>

      <div className="max-w-5xl mx-auto rounded-[24px] border border-white/[0.14] bg-[#0B0B0F] p-4 sm:p-6 shadow-[0_24px_80px_rgba(4,7,24,0.32)]">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
          <div className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.16em] text-zinc-400">
            <Wand2 className="w-3.5 h-3.5 text-cyan-300" />
            <span>Auto-Edit Preset Preview</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PRODUCER_PRESETS.map((p, idx) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPresetIdx(idx)}
                className={[
                  'rounded-full px-3 py-1 text-[12px] font-medium transition-colors cursor-pointer',
                  presetIdx === idx
                    ? 'bg-white text-black'
                    : 'bg-white/[0.05] text-zinc-300 hover:bg-white/[0.1] hover:text-white',
                ].join(' ')}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 grid lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-7">
            <FeatureVideo
              media={active.media}
              aspect={active.id === 'vertical' ? 'vertical' : 'video'}
              caption={active.caption}
              captionStyle={active.captionStyle}
              label={active.ratio}
              className={
                'rounded-2xl border border-white/[0.14] ' +
                (active.id === 'vertical' ? 'max-w-[260px] mx-auto' : 'w-full')
              }
            />
          </div>
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-xl border border-white/[0.13] bg-black/60 p-4">
              <p className="text-[10px] font-mono uppercase tracking-[0.16em] text-cyan-300">
                Live Local Pass · POST /projects (auto_edit=true)
              </p>
              <p className="mt-2 text-[14px] font-medium text-white">{active.name}</p>
              <p className="mt-1.5 text-[13px] text-zinc-400 leading-relaxed">{active.frameNote}</p>
              <div className="mt-3 rounded-lg border border-white/[0.07] bg-[#131316] px-3 py-2 font-mono text-[11px] text-zinc-300">
                {active.pipeline}
              </div>
            </div>
            <div className="rounded-xl border border-amber-400/20 bg-amber-400/[0.04] p-4">
              <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.14em] text-violet-300">
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Live · Multi-Clip Producer Plan (POST /projects/{'{id}'}/produce)</span>
              </div>
              <p className="mt-1.5 text-[12px] text-zinc-400 leading-relaxed">
                Run multi-clip batch planning & rendering via <code className="text-zinc-200">POST /projects/{'{id}'}/produce</code>, extract reference styles via <code className="text-zinc-200">POST .../reference-style</code>, and apply pinned frame/timeline comments via <code className="text-zinc-200">POST .../comments/apply</code>.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* 2. CLIPANYTHING SHOWCASE */
const CLIP_PROMPTS = [
  {
    id: 'hook',
    prompt: 'Find the sharpest opening hook',
    media: VIDEOS.solLivestream,
    timecode: '00:04:12 – 00:04:48',
    excerpt: '“Most teams edit from the start of the recording — the real clip begins where the tension shifts.”',
    scoring: 'Lexical + Ollama semantic match',
    caption: 'STRONGEST HOOK',
  },
  {
    id: 'founder',
    prompt: 'Pull the founder takeaway on shipping fast',
    media: VIDEOS.solMarketer,
    timecode: '00:11:05 – 00:11:41',
    excerpt: '“Keep the workflow local, cut the handoff friction, and publish every week without waiting on cloud queues.”',
    scoring: 'Lexical + Ollama semantic match',
    caption: 'FOUNDER TAKEAWAY',
  },
  {
    id: 'podcast',
    prompt: 'Cut a 35-second podcast teaser',
    media: VIDEOS.featPodcastDuo,
    timecode: '00:18:30 – 00:19:05',
    excerpt: '“When two hosts disagree in real time, you do not need fancy transitions — just clean framing and tight captions.”',
    scoring: 'Sentence boundary + transcript rank',
    caption: 'PODCAST TEASER',
  },
  {
    id: 'story',
    prompt: 'Highlight the creator story beat',
    media: VIDEOS.featDubbing,
    timecode: '00:06:22 – 00:06:58',
    excerpt: '“Once we switched to text-based clip ranking, turning a forty-minute shoot into daily shorts took one pass.”',
    scoring: 'Lexical + Ollama semantic match',
    caption: 'STORY BEAT',
  },
];

export function ClipAnythingShowcase() {
  const [idx, setIdx] = useState(0);
  const current = CLIP_PROMPTS[idx];

  return (
    <div className="max-w-5xl mx-auto rounded-[24px] border border-white/[0.14] bg-[#0B0B0F] p-4 sm:p-6 shadow-[0_24px_80px_rgba(4,7,24,0.32)]">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-white/[0.07]">
        <div className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.16em] text-zinc-400">
          <Search className="w-3.5 h-3.5 text-cyan-300" />
          <span>Interactive Transcript Prompt Selector</span>
        </div>
        <span className="rounded-full border border-white/[0.14] bg-black px-2.5 py-0.5 text-[11px] font-mono text-zinc-400">
          Live: POST /projects/{'{id}'}/search (Transcript + OpenCV Visual Frame Indexing)
        </span>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {CLIP_PROMPTS.map((item, i) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setIdx(i)}
            className={[
              'rounded-full px-3.5 py-1.5 text-[12px] sm:text-[13px] font-medium border transition-colors cursor-pointer',
              idx === i
                ? 'bg-white text-black border-white'
                : 'bg-[#141417] text-zinc-300 border-white/[0.13] hover:border-white/25 hover:text-white',
            ].join(' ')}
          >
            “{item.prompt}”
          </button>
        ))}
      </div>

      <div className="mt-5 grid lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-7">
          <FeatureVideo
            media={current.media}
            aspect="video"
            caption={current.caption}
            captionStyle="karaoke"
            label={current.timecode}
            className="rounded-2xl border border-white/[0.14]"
          />
        </div>
        <div className="lg:col-span-5 space-y-3">
          <div className="rounded-xl border border-white/[0.13] bg-black/70 p-4">
            <p className="text-[10px] font-mono uppercase tracking-[0.16em] text-zinc-500">Matched Transcript Window</p>
            <p className="mt-2 text-[14px] text-white leading-relaxed">{current.excerpt}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] font-mono text-zinc-400">
              <span className="rounded bg-white/[0.06] px-2 py-0.5 text-zinc-200">{current.timecode}</span>
              <span className="rounded bg-cyan-400/10 px-2 py-0.5 text-cyan-300">{current.scoring}</span>
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-[#131316] p-3.5 flex items-center justify-between gap-3">
            <div className="text-[12px] text-zinc-400">
              Send this workflow to Studio with <code className="text-zinc-200">POST /projects</code>
            </div>
            <Link
              href="/studio?tool=clip-anything"
              className="shrink-0 rounded-full bg-white text-black text-[12px] font-semibold px-3.5 py-1.5 hover:bg-zinc-200"
            >
              Try in Studio →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

/* 3. AI B-ROLL SHOWCASE */
const BROLL_RANGES = [
  { id: 'r1', label: '00:04 – 00:09', asset: 'tokyo-night-broll.mp4', media: VIDEOS.featBroll, note: 'Overlaid via compose.py:apply_finishing while speaker audio continues underneath.' },
  { id: 'r2', label: '00:12 – 00:17', asset: 'product-closeup.mp4', media: VIDEOS.solEcommerce, note: 'Scaled cleanly to clip aspect ratio from /api/brand-kit/assets/broll.' },
];

export function AiBRollShowcase() {
  const [brollOn, setBrollOn] = useState(true);
  const [rangeIdx, setRangeIdx] = useState(0);
  const activeRange = BROLL_RANGES[rangeIdx];

  return (
    <div className="max-w-5xl mx-auto rounded-[24px] border border-white/[0.14] bg-[#0B0B0F] p-4 sm:p-6 shadow-[0_24px_80px_rgba(4,7,24,0.32)]">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
        <div className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.16em] text-zinc-400">
          <Film className="w-3.5 h-3.5 text-cyan-300" />
          <span>Timeline Cutaway Preview</span>
        </div>
        <button
          type="button"
          onClick={() => setBrollOn(!brollOn)}
          className={[
            'rounded-full px-3.5 py-1 text-[12px] font-semibold transition-colors cursor-pointer',
            brollOn ? 'bg-cyan-400 text-black' : 'bg-white/[0.08] text-zinc-300',
          ].join(' ')}
        >
          B-Roll Overlay: {brollOn ? 'ON' : 'OFF'}
        </button>
      </div>

      <div className="mt-5 grid lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-7">
          <FeatureVideo
            media={brollOn ? activeRange.media : VIDEOS.solRealEstate}
            aspect="video"
            caption={brollOn ? 'B-ROLL CUTAWAY ACTIVE' : 'PRIMARY A-ROLL SPEAKER'}
            label={brollOn ? 'Overlay: ' + activeRange.asset : 'A-Roll Track'}
            className="rounded-2xl border border-white/[0.14]"
          />
        </div>
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-xl border border-white/[0.13] bg-black/70 p-4 space-y-3">
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-500">Timeline Tracks</p>
            <div className="space-y-2">
              <div className="rounded-lg border border-white/[0.13] bg-[#141417] p-2.5">
                <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400 mb-1.5">
                  <span>V2 · B-Roll Overlay</span>
                  <span className={brollOn ? 'text-cyan-300' : 'text-zinc-500'}>{brollOn ? activeRange.label : 'Muted'}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {BROLL_RANGES.map((r, i) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setRangeIdx(i);
                        setBrollOn(true);
                      }}
                      className={[
                        'rounded-md px-2.5 py-1.5 text-left text-[11px] font-mono border transition-colors cursor-pointer',
                        brollOn && rangeIdx === i
                          ? 'border-cyan-400/60 bg-cyan-400/15 text-violet-200'
                          : 'border-white/[0.13] bg-black/50 text-zinc-400 hover:text-white',
                      ].join(' ')}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="rounded-lg border border-white/[0.13] bg-[#141417] px-3 py-2 flex items-center justify-between text-[11px] font-mono text-zinc-300">
                <span>V1 · Primary Speaker A-Roll</span>
                <span className="text-zinc-500">00:00 – 00:30</span>
              </div>
              <div className="rounded-lg border border-white/[0.13] bg-[#141417] px-3 py-2 flex items-center justify-between text-[11px] font-mono text-zinc-300">
                <span>A1 · Dialogue + Captions</span>
                <span className="text-cyan-300">Continuous</span>
              </div>
            </div>
            <p className="text-[12px] text-zinc-400 leading-relaxed">{activeRange.note}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

/* 4. EDITOR SHOWCASE */
const EDITOR_SEGMENTS = [
  { id: 'seg-1', label: '01 · Hook', range: '00:00–00:08', transition: 'Cut', words: 'Start with the moment that earns the scroll stop.' },
  { id: 'seg-2', label: '02 · Context', range: '00:08–00:19', transition: 'Zoom 1.06x', words: 'Trim dead air automatically while captions stay synced.' },
  { id: 'seg-3', label: '03 · Payoff', range: '00:19–00:31', transition: 'Fade', words: 'Export 9:16, 1:1, or 16:9 as an immutable SQLite revision.' },
];

export function EditorShowcase() {
  const [ratio, setRatio] = useState<'9:16' | '1:1' | '16:9'>('9:16');
  const [segIdx, setSegIdx] = useState(0);
  const [rev, setRev] = useState<'rev-01' | 'rev-02' | 'rev-03'>('rev-02');
  const seg = EDITOR_SEGMENTS[segIdx];

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="grid md:grid-cols-2 gap-4">
        <div className="rounded-[22px] border border-white/[0.14] bg-[#0B0B0F] p-6 flex flex-col justify-between">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-cyan-300">Live in Studio</p>
            <h3 className="mt-2 text-[20px] font-semibold text-white">Long video to short clips</h3>
            <p className="mt-1.5 text-[13px] text-zinc-400">
              Clip, reframe, edit up to 20 timeline segments, and export MP4, ZIP, or FCPXML locally.
            </p>
          </div>
          <div className="mt-5">
            <Link
              href="/studio?tool=editor"
              className="inline-flex rounded-full bg-white text-black text-[13px] font-semibold px-4 py-2 hover:bg-zinc-200"
            >
              Open Clip Editor →
            </Link>
          </div>
        </div>
        <div className="rounded-[22px] border border-white/[0.14] bg-[#0B0B0F] p-6 flex flex-col justify-between">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-400">Automated First Pass</p>
            <h3 className="mt-2 text-[20px] font-semibold text-white">Raw footage to auto-edited clip</h3>
            <p className="mt-1.5 text-[13px] text-zinc-400">
              Run AI Producer auto-edit on import, then hand off straight into this editor for precision cuts.
            </p>
          </div>
          <div className="mt-5">
            <Link
              href="/ai-producer"
              className="inline-flex rounded-full border border-white/15 bg-white/[0.04] text-white text-[13px] font-semibold px-4 py-2 hover:bg-white/[0.1]"
            >
              Explore AI Producer →
            </Link>
          </div>
        </div>
      </div>

      <div className="rounded-[24px] border border-white/[0.14] bg-[#0B0B0F] p-4 sm:p-6 shadow-[0_24px_80px_rgba(4,7,24,0.32)]">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
          <div className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.16em] text-zinc-400">
            <Scissors className="w-3.5 h-3.5 text-cyan-300" />
            <span>Studio Timeline &amp; Ratio Workbench</span>
          </div>
          <div className="flex items-center gap-1.5">
            {(['9:16', '1:1', '16:9'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRatio(r)}
                className={[
                  'rounded-full px-3 py-1 text-[12px] font-mono transition-colors cursor-pointer',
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
              media={ratio === '9:16' ? VIDEOS.v1 : ratio === '1:1' ? VIDEOS.solEcommerce : VIDEOS.podcast}
              aspect={ratio === '9:16' ? 'vertical' : ratio === '1:1' ? 'square' : 'video'}
              caption={seg.label.toUpperCase()}
              captionStyle="karaoke"
              label={ratio + ' · ' + rev}
              className={
                'rounded-2xl border border-white/[0.1] ' +
                (ratio === '9:16' ? 'w-[220px]' : ratio === '1:1' ? 'w-[280px]' : 'w-full')
              }
            />
          </div>
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-xl border border-white/[0.13] bg-black/70 p-4">
              <div className="flex items-center justify-between text-[11px] font-mono text-zinc-500 mb-2.5">
                <span>TIMELINE SEGMENTS (UP TO 20 VIA POST .../timeline)</span>
                <span className="text-cyan-300">{seg.transition}</span>
              </div>
              <div className="grid sm:grid-cols-3 gap-2">
                {EDITOR_SEGMENTS.map((s, i) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSegIdx(i)}
                    className={[
                      'rounded-lg border p-2.5 text-left transition-colors cursor-pointer',
                      segIdx === i
                        ? 'border-cyan-400/60 bg-cyan-400/10 text-white'
                        : 'border-white/[0.13] bg-[#141417] text-zinc-400 hover:text-white',
                    ].join(' ')}
                  >
                    <p className="text-[12px] font-semibold">{s.label}</p>
                    <p className="text-[11px] font-mono text-zinc-400 mt-0.5">{s.range}</p>
                  </button>
                ))}
              </div>
              <p className="mt-3 text-[13px] text-zinc-300">“{seg.words}”</p>
            </div>

            <div className="rounded-xl border border-white/[0.13] bg-black/70 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-zinc-500">Immutable Revisions</p>
                <p className="text-[12px] text-zinc-400 mt-0.5">GET /projects/{'{id}'}/revisions · SQLite</p>
              </div>
              <div className="flex gap-1.5">
                {(['rev-01', 'rev-02', 'rev-03'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRev(r)}
                    className={[
                      'rounded-lg px-2.5 py-1 text-[11px] font-mono border cursor-pointer',
                      rev === r
                        ? 'border-white bg-white text-black font-semibold'
                        : 'border-white/[0.1] bg-[#141417] text-zinc-300 hover:text-white',
                    ].join(' ')}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* 5. AI VIDEO DUBBING SHOWCASE (ROADMAP) */
const DUB_LANGS = [
  { code: 'es', name: 'Spanish', line: 'EDITA TUS CLIPS EN LOCAL SIN SUBIR ARCHIVOS' },
  { code: 'fr', name: 'French', line: 'MONTEZ VOS CLIPS LOCALEMENT AVEC CLIPEX' },
  { code: 'de', name: 'German', line: 'SCHNEIDE DEINE CLIPS LOKAL AUF DEINEM RECHNER' },
  { code: 'pt', name: 'Portuguese', line: 'EDITE SEUS CLIPES LOCALMENTE COM PRECISÃO' },
  { code: 'ja', name: 'Japanese', line: 'ローカル環境でクリップを素早く仕上げる' },
];

export function AiDubbingShowcase() {
  const [langIdx, setLangIdx] = useState(0);
  const lang = DUB_LANGS[langIdx];

  return (
    <div className="max-w-5xl mx-auto rounded-[24px] border border-white/[0.14] bg-[#0B0B0F] p-4 sm:p-6 shadow-[0_24px_80px_rgba(4,7,24,0.32)]">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
        <div className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.16em] text-zinc-400">
          <Globe className="w-3.5 h-3.5 text-sky-400" />
          <span>Live Dubbing Pipeline · POST /projects/{'{id}'}/clips/{'{index}'}/dub</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {DUB_LANGS.map((l, i) => (
            <button
              key={l.code}
              type="button"
              onClick={() => setLangIdx(i)}
              className={[
                'rounded-full px-3 py-1 text-[12px] font-medium cursor-pointer transition-colors',
                langIdx === i ? 'bg-white text-black' : 'bg-white/[0.05] text-zinc-300 hover:text-white',
              ].join(' ')}
            >
              {l.name}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 grid lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-7">
          <FeatureVideo
            media={VIDEOS.featDubbing}
            aspect="vertical"
            caption={lang.line}
            captionStyle="clean"
            label={'Dubbed MP4 · ' + lang.name}
            specBadge="POST .../dub · Offline TTS"
            className="rounded-2xl border border-white/[0.14] max-w-[260px] mx-auto"
          />
        </div>
        <div className="lg:col-span-5 space-y-2.5">
          {[
            { step: '01 · Whisper Transcription', status: 'Live', desc: 'Faster-Whisper language parameter extracts word-timed dialogue locally.' },
            { step: '02 · Ollama / Script Translation', status: 'Live', desc: 'Translates transcript segments while matching spoken pacing.' },
            { step: '03 · Offline Local TTS', status: 'Live', desc: 'Synthesizes translated voice locally via libflite, espeak-ng, or piper.' },
            { step: '04 · FFmpeg Duck/Mix & Captions', status: 'Live', desc: 'Ducks original audio, mixes the dub, burns translated captions; download via GET .../dubs/{dub_id}/download.' },
          ].map((s) => (
            <div key={s.step} className="rounded-xl border border-white/[0.13] bg-black/70 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-white">{s.step}</span>
                <span
                  className={[
                    'rounded-full px-2 py-0.5 text-[10px] font-mono uppercase',
                    s.status === 'Live'
                      ? 'bg-cyan-400/15 text-cyan-300 border border-cyan-400/30'
                      : 'bg-white/[0.06] text-zinc-400 border border-white/[0.1]',
                  ].join(' ')}
                >
                  {s.status}
                </span>
              </div>
              <p className="mt-1 text-[12px] text-zinc-400">{s.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* 6. ANIMATED CAPTIONS SHOWCASE */
const CAPTION_COLORS = [
  { name: 'Violet', hex: '#a855f7' },
  { name: 'Amber', hex: '#c084fc' },
  { name: 'Sky', hex: '#38bdf8' },
  { name: 'White', hex: '#ffffff' },
];

export function AnimatedCaptionsShowcase() {
  const [style, setStyle] = useState<'karaoke' | 'clean' | 'bold'>('karaoke');
  const [pos, setPos] = useState<'bottom' | 'center'>('bottom');
  const [color, setColor] = useState(CAPTION_COLORS[0].hex);

  return (
    <div className="max-w-5xl mx-auto rounded-[24px] border border-white/[0.14] bg-[#0B0B0F] p-4 sm:p-6 shadow-[0_24px_80px_rgba(4,7,24,0.32)]">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
        <div className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.16em] text-zinc-400">
          <Type className="w-3.5 h-3.5 text-cyan-300" />
          <span>Live libass Caption Style Switcher</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(['karaoke', 'clean', 'bold'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStyle(s)}
              className={[
                'rounded-full px-3 py-1 text-[12px] font-mono capitalize cursor-pointer transition-colors',
                style === s ? 'bg-white text-black font-semibold' : 'bg-white/[0.06] text-zinc-300 hover:text-white',
              ].join(' ')}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 grid lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-7 grid sm:grid-cols-12 gap-3 items-center">
          <div className="sm:col-span-5">
            <FeatureVideo
              media={VIDEOS.featCooking}
              aspect="vertical"
              caption="EVERY WORD TIMED"
              captionStyle={style}
              captionPosition={pos}
              captionAccent={color}
              label={'9:16 · ' + style}
              specBadge="libass · ASS"
              className="rounded-2xl border border-white/[0.1] max-w-[230px] mx-auto"
            />
          </div>
          <div className="sm:col-span-7">
            <FeatureVideo
              media={VIDEOS.solMarketer}
              aspect="video"
              caption="BURNED WITH LIBASS"
              captionStyle={style}
              captionPosition={pos}
              captionAccent={color}
              label={'16:9 · ' + style}
              specBadge="FFmpeg Burn-In"
              className="rounded-2xl border border-white/[0.1]"
            />
          </div>
        </div>

        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-xl border border-white/[0.13] bg-black/70 p-4 space-y-4">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-zinc-500 mb-2">Position</p>
              <div className="flex gap-2">
                {(['bottom', 'center'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPos(p)}
                    className={[
                      'flex-1 rounded-lg border py-1.5 text-[12px] capitalize cursor-pointer',
                      pos === p
                        ? 'border-white bg-white text-black font-semibold'
                        : 'border-white/[0.1] bg-[#141417] text-zinc-300 hover:text-white',
                    ].join(' ')}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-zinc-500 mb-2">Accent Color</p>
              <div className="flex flex-wrap gap-2">
                {CAPTION_COLORS.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => setColor(c.hex)}
                    className={[
                      'flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12px] cursor-pointer',
                      color === c.hex
                        ? 'border-white bg-white/[0.1] text-white'
                        : 'border-white/[0.13] bg-[#141417] text-zinc-400 hover:text-white',
                    ].join(' ')}
                  >
                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: c.hex }} />
                    <span>{c.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-white/[0.07] bg-[#131316] p-3 font-mono text-[11px] text-zinc-300">
              PUT /api/brand-kit → caption_style=&quot;{style}&quot;, position=&quot;{pos}&quot;
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
