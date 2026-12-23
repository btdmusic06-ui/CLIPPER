import { useEffect, useState } from 'react';
import './StartSplash.css';

const SPLASH_MS = 1500;
const FADE_MS = 450;

type Phase = 'show' | 'fade' | 'done';

// Module state, shared by every StartSplash instance on the page, so the splash carries
// on when the Studio swaps its boot screen for the main screen (a remount) without
// restarting or being skipped. Decided once per page load.
let decided: boolean | null = null;
let shownAt = 0;
let current: Phase | null = null;

function shouldShow(): boolean {
  if (decided !== null) return decided;
  let show = false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('splash') === '1') show = true;
    else if (!sessionStorage.getItem('clipex.splashShown')) show = true;
    sessionStorage.setItem('clipex.splashShown', '1');
  } catch {
    show = true;
  }
  decided = show;
  if (show) {
    shownAt = Date.now();
    current = 'show';
  } else {
    current = 'done';
  }
  return show;
}

/**
 * CLIPEX start splash, in the style of the TwistClip opening: a near-black screen
 * with the CLIPEX mark inside a white rounded square that scales in, then fades out.
 * Shown on the first Studio load of a browser tab, and on every load when the
 * "Start CLIPEX" launcher opens the Studio with ?splash=1. While the Studio is still
 * booting (hold), the splash stays up.
 */
export function StartSplash({ hold = false }: { hold?: boolean }) {
  const [phase, setPhase] = useState<Phase>(() => {
    // Same on the server and on the first client render (no hydration mismatch);
    // the effect below decides whether to show it.
    return 'done';
  });

  useEffect(() => {
    shouldShow();
    if (current !== 'done') setPhase(current ?? 'done');
    if (!decided || current === 'done') return;
    const timers: number[] = [];
    const tick = () => {
      if (current === 'show') {
        if (!hold && Date.now() - shownAt >= SPLASH_MS) {
          current = 'fade';
          setPhase('fade');
          timers.push(window.setTimeout(tick, FADE_MS));
        } else {
          timers.push(window.setTimeout(tick, 100));
        }
      } else if (current === 'fade') {
        current = 'done';
        setPhase('done');
      }
    };
    tick();
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [hold]);

  if (phase === 'done') return null;
  return (
    <div className={`clipex-splash${phase === 'fade' ? ' clipex-splash-fade' : ''}`} aria-hidden="true" data-testid="clipex-start-splash">
      <div className="clipex-splash-mark">
        <img src="/brand/clipper-mark.png" alt="" draggable={false} />
      </div>
    </div>
  );
}