'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { WEB_STUDIO_ENABLED } from '../lib/studioAccess';
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from 'motion/react';
import { AudioLines, Captions, Check, Clapperboard, Film, Globe2, Palette, Workflow } from 'lucide-react';
import { LazyVideo } from './LazyVideo';
import { useReducedMotion } from './useReducedMotion';
import styles from './homepage-motion.module.css';

const PIN_TOP = 72;
const PIN_QUERY = '(min-width: 56rem) and (min-height: 41rem) and (prefers-reduced-motion: no-preference)';

const WORKFLOW_STEPS = [
  {
    id: 'clip',
    label: 'Clip',
    description: 'Import a file or paste a video link. CLIPEX finds moments worth turning into shorts.',
    icon: Clapperboard,
  },
  {
    id: 'edit',
    label: 'Edit',
    description: 'Tighten the cut, remove pauses, and style captions from the transcript or timeline.',
    icon: Captions,
  },
  {
    id: 'brand',
    label: 'Brand',
    description: 'Apply your logo, colors, captions, and intro with a reusable brand kit.',
    icon: Palette,
  },
  {
    id: 'publish',
    label: 'Publish',
    description: 'Plan your release in the calendar and export a clip ready for each platform.',
    icon: Globe2,
  },
  {
    id: 'automate',
    label: 'Automate',
    description: 'Start a job from your own tools using the API, webhooks, or MCP.',
    icon: Workflow,
  },
] as const;

type WorkflowStep = (typeof WORKFLOW_STEPS)[number];

function stepAtProgress(progress: number) {
  return Math.max(0, Math.min(WORKFLOW_STEPS.length - 1, Math.floor(progress * WORKFLOW_STEPS.length)));
}

function WorkflowPreview({ step, reduced }: { step: WorkflowStep; reduced: boolean }) {
  const StepIcon = step.icon;

  return (
    <div className={styles.workflowStage} data-step={step.id} aria-hidden="true">
      <div className={styles.workflowVideo}>
        <LazyVideo
          src="/media/feat-dubbing.mp4"
          poster="/media/feat-dubbing-poster.jpg"
          autoPlay={!reduced}
          muted
          loop
          playsInline
          preload="none"
          className="h-full w-full object-cover"
        />
        <span className={styles.workflowVideoLabel}><Film size={14} /> Clip preview</span>
      </div>

      <AnimatePresence initial={false}>
        <motion.div
          key={step.id}
          className={styles.workflowOverlay}
          data-overlay={step.id}
          initial={reduced ? false : { opacity: 0, y: 12, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: reduced ? 0 : -6 }}
          transition={{ duration: reduced ? 0 : 0.27, ease: [0.2, 0.8, 0.2, 1] }}
        >
          <div className={styles.workflowOverlayTitle}><StepIcon size={16} /> {step.label}</div>

          {step.id === 'clip' && (
            <>
              <div className={styles.workflowFilmstrip}>
                <span /><span /><span /><span />
              </div>
              <p><Check size={14} /> Highlights selected</p>
            </>
          )}

          {step.id === 'edit' && (
            <>
              <p><AudioLines size={14} /> Pauses trimmed</p>
              <p><Check size={14} /> Captions synced</p>
            </>
          )}

          {step.id === 'brand' && (
            <>
              <div className={styles.workflowSwatches}><span /><span /><span /></div>
              <p><Check size={14} /> Brand kit applied</p>
            </>
          )}

          {step.id === 'publish' && (
            <>
              <div className={styles.workflowChannels}><span>Shorts</span><span>Reels</span><span>TikTok</span></div>
              <p><Check size={14} /> Ready to export</p>
            </>
          )}

          {step.id === 'automate' && (
            <>
              <p>New source received</p>
              <p><Check size={14} /> Clip job queued</p>
            </>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

export function StickyWorkflowSection() {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();
  const [activeIndex, setActiveIndex] = useState(0);
  const [tracksScroll, setTracksScroll] = useState(false);
  const { scrollYProgress } = useScroll({
    target: trackRef,
    offset: [`start ${PIN_TOP}px`, 'end end'],
  });

  useEffect(() => {
    const media = window.matchMedia(PIN_QUERY);
    const sync = () => {
      setTracksScroll(media.matches);
      if (media.matches) setActiveIndex(stepAtProgress(scrollYProgress.get()));
    };
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, [scrollYProgress]);

  useMotionValueEvent(scrollYProgress, 'change', (progress) => {
    if (!tracksScroll) return;
    setActiveIndex(stepAtProgress(progress));
  });

  function selectStep(index: number) {
    setActiveIndex(index);
    const track = trackRef.current;
    const panel = panelRef.current;
    if (!tracksScroll || !track || !panel) return;

    const start = scrollY + track.getBoundingClientRect().top - PIN_TOP;
    const distance = track.offsetHeight - panel.offsetHeight;
    window.scrollTo({ top: start + distance * (index + 0.5) / WORKFLOW_STEPS.length, behavior: 'instant' });
  }

  return (
    <section id="workflow" aria-labelledby="workflow-title" className={styles.workflowSection}>
      <div ref={trackRef} className={styles.workflowTrack}>
        <div ref={panelRef} className={styles.workflowPanel}>
          <div className={styles.workflowHeading}>
            <h2 id="workflow-title">From first take<br /> to ready to post.</h2>
          </div>

          <div className={styles.workflowLayout}>
            <div className={styles.workflowSteps}>
              <ol aria-label="Editing workflow steps">
                {WORKFLOW_STEPS.map((step, index) => {
                  const active = index === activeIndex;
                  return (
                    <motion.li key={step.id} layout={reduced ? false : 'position'} data-active={active}>
                      <button
                        type="button"
                        onClick={() => selectStep(index)}
                        aria-pressed={active}
                        aria-describedby={active ? `workflow-step-${step.id}` : undefined}
                      >
                        <span className={styles.workflowStepDot} aria-hidden="true" />
                        {step.label}
                      </button>
                      {active && (
                        <motion.p
                          id={`workflow-step-${step.id}`}
                          initial={reduced ? false : { opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                        >
                          {step.description}
                        </motion.p>
                      )}
                    </motion.li>
                  );
                })}
              </ol>
              <Link href="/studio" className={styles.workflowCta}>{WEB_STUDIO_ENABLED ? 'Start for free' : 'Get Desktop Studio'}</Link>
            </div>

            <WorkflowPreview step={WORKFLOW_STEPS[activeIndex]} reduced={reduced} />
          </div>
        </div>
      </div>
    </section>
  );
}
