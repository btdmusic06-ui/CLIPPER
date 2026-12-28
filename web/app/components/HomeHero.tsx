'use client';

import { useState, type CSSProperties } from 'react';
import { CalendarDays, Captions, Crop, Film, Palette, RotateCcw, Scissors } from 'lucide-react';
import { HeroImport } from './HeroImport';
import { WEB_STUDIO_ENABLED } from '../lib/studioAccess';
import styles from './homepage-motion.module.css';

const MODES = [
  {
    id: 'clips',
    label: 'Short clips',
    icon: Scissors,
    source: 'podcast-episode.mp4',
    poster: '/media/feat-podcast-duo-poster.jpg',
    position: '88% center',
    result: 'Reframed short',
    caption: ['Cut to', 'the good part.'],
    tracks: ['Best moment', 'Captions'],
  },
  {
    id: 'edits',
    label: 'Full edits',
    icon: Captions,
    source: 'interview-take.mp4',
    poster: '/media/creator-business-poster.jpg',
    position: '58% center',
    result: 'Caption preview',
    caption: ['Make every', 'word count.'],
    tracks: ['Clean audio', 'Transcript cuts'],
  },
  {
    id: 'schedule',
    label: 'Scheduled posts',
    icon: CalendarDays,
    source: 'creator-update.mp4',
    poster: '/media/creator-vertical-poster.jpg',
    position: 'center 38%',
    result: 'Publishing plan',
    caption: null,
    tracks: ['Select clips', 'Plan posts'],
  },
  {
    id: 'brand',
    label: 'On-brand videos',
    icon: Palette,
    source: 'campaign-draft.mp4',
    poster: '/media/sol-advertiser-poster.jpg',
    position: 'center 36%',
    result: 'Brand preview',
    caption: ['Make the cut', 'yours.'],
    tracks: ['Brand colors', 'Caption style'],
  },
] as const;

const WAVEFORM = [
  16, 29, 41, 23, 38, 63, 53, 32, 24, 39, 67, 83, 37, 46, 60, 31, 24, 41, 57, 78,
  61, 43, 61, 91, 77, 54, 72, 93, 65, 51, 87, 67, 44, 71, 95, 78, 42, 59, 75, 58,
  37, 55, 80, 68, 51, 30, 42, 64, 82, 71, 45, 28, 62, 47, 33, 54, 71, 49, 32, 17,
];

const PUBLISHING_PLAN = [
  ['YouTube Shorts', 'Today, 12:00'],
  ['TikTok', 'Today, 18:00'],
  ['Instagram Reels', 'Tomorrow, 09:00'],
];

const SIDE_CLIPS = [
  '/media/feat-cooking-poster.jpg',
  '/media/creator-vertical-poster.jpg',
] as const;

type Mode = (typeof MODES)[number];

function EditorTimeline({ mode }: { mode: Mode }) {
  return (
    <div className={styles.timeline} aria-label="Illustrative editing timeline">
      <div className={styles.timelineTicks} aria-hidden="true">
        <span>00:00</span><span>00:15</span><span>00:30</span><span>00:45</span>
      </div>
      <div className={styles.timelineTracks}>
        <div className={styles.waveform} aria-hidden="true">
          {WAVEFORM.map((height, index) => (
            <i key={index} style={{ height: `${height}%` }} />
          ))}
        </div>
        <div className={styles.timelineClips}>
          <span><Scissors size={12} aria-hidden="true" />{mode.tracks[0]}</span>
          <span><Captions size={12} aria-hidden="true" />{mode.tracks[1]}</span>
        </div>
        <div className={styles.playhead} aria-hidden="true" />
      </div>
    </div>
  );
}

function PreviewPanels({ mode }: { mode: Mode }) {
  const imagePosition: CSSProperties = { objectPosition: mode.position };
  const clipMode = mode.id === 'clips';

  return (
    <div className={styles.previewBody}>
      <div className={styles.previewPanels}>
        <div className={styles.sourcePanel}>
          <div className={styles.panelLabel}>
            <Film size={14} aria-hidden="true" />
            <span>{mode.source}</span>
          </div>
          <div className={styles.sourceFrame}>
            <img src={mode.poster} alt="" decoding="async" style={imagePosition} />
            <div className={styles.sourceShadow} aria-hidden="true" />
            {clipMode && <div className={styles.cropGuide} aria-hidden="true" />}
          </div>
        </div>

        <div className={styles.resultPanel}>
          <div className={styles.panelLabel}>
            <mode.icon size={14} aria-hidden="true" />
            <span>{mode.result}</span>
          </div>
          {mode.caption ? (
            <div className={clipMode ? styles.clipStack : undefined}>
              {clipMode && SIDE_CLIPS.map((poster) => (
                <div key={poster} className={styles.clipStackSide} aria-hidden="true">
                  <img src={poster} alt="" decoding="async" />
                </div>
              ))}
              <div className={styles.resultFrame}>
                <img src={mode.poster} alt="" decoding="async" style={imagePosition} />
                <span className={styles.aspectRatio}><Crop size={11} aria-hidden="true" /> 9:16</span>
                <div className={styles.caption}>
                  <span>{mode.caption[0]}</span>
                  <strong>{mode.caption[1]}</strong>
                </div>
              </div>
            </div>
          ) : (
            <ul className={styles.schedule}>
              {PUBLISHING_PLAN.map(([platform, time]) => (
                <li key={platform}>
                  <CalendarDays size={15} aria-hidden="true" />
                  <div><strong>{platform}</strong><span>{time}</span></div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <EditorTimeline mode={mode} />
    </div>
  );
}

export function HomeHero() {
  const [mode, setMode] = useState<Mode>(MODES[0]);
  const [replay, setReplay] = useState(0);

  return (
    <section className={styles.hero} aria-labelledby="home-hero-title">
      <div className={styles.heroGrid}>
        <div className={styles.heroCopy}>
          <h1 id="home-hero-title">
            <span className={styles.heroWide}>Long footage.</span>{' '}
            <span className={styles.heroTall}>Short-form ready.</span>
          </h1>
          <p className={styles.intro}>
            Turn a full recording into captioned clips for Reels, Shorts, and TikTok. Find the best moments, reframe the shot, and export on your PC.
          </p>
          <div className={styles.heroActions}>
            <HeroImport compact align="left" />
            <p className="mt-3 max-w-[31rem] text-sm leading-relaxed text-slate-300">Edit and export on your own Windows PC after first-time setup. {WEB_STUDIO_ENABLED ? 'Web Studio needs a reachable processing server.' : 'Windows Desktop is the supported editor for now.'}</p>
            <figure id="hero-phone-qr" aria-labelledby="hero-phone-qr-title" className="mt-5 flex w-full max-w-[25rem] items-center gap-3 rounded-xl border border-sky-200/20 bg-[#111724] p-3 sm:gap-4">
              <img src="/brand/clipex-site-qr.png" alt="QR code for https://clipper.chaseros.eu/" width={330} height={330} className="block h-[132px] w-[132px] shrink-0 bg-white [image-rendering:pixelated]" decoding="async" />
              <figcaption className="min-w-0">
                <h2 id="hero-phone-qr-title" className="text-sm font-semibold leading-snug text-white">Scan to visit the CLIPEX website</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">{WEB_STUDIO_ENABLED ? 'Open in your mobile browser.' : 'Explore the website on your phone. Editing happens on your Windows PC.'}</p>
                <a href="https://clipper.chaseros.eu/" className="mt-1 inline-flex min-h-11 max-w-full items-center rounded-md text-xs font-medium text-sky-200 underline underline-offset-4 [overflow-wrap:anywhere] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-300">
                  https://clipper.chaseros.eu/
                </a>
              </figcaption>
            </figure>
          </div>
        </div>

        <div className={styles.heroStage}>
          <div className={styles.workspace} data-mode={mode.id}>
            <div className={styles.workspaceTop}>
              <span className={styles.previewLabel}><Film size={15} aria-hidden="true" /> Studio preview</span>
              <button
                type="button"
                className={'tap ' + styles.replay}
                aria-label="Replay preview animation"
                title="Replay preview animation"
                onClick={() => setReplay((previous) => previous + 1)}
              >
                <RotateCcw size={15} aria-hidden="true" />
              </button>
            </div>
            <div className={styles.modeButtons} role="group" aria-label="Choose a studio preview">
              {MODES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={mode.id === item.id}
                  aria-controls="home-studio-preview"
                  onClick={() => setMode(item)}
                >
                  <item.icon size={13} aria-hidden="true" />
                  {item.label}
                </button>
              ))}
            </div>
            <div id="home-studio-preview">
              <PreviewPanels key={`${mode.id}-${replay}`} mode={mode} />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
