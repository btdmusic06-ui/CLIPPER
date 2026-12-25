import { useCallback, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { createClippaMotion, HOLD_FRAME, INTRO_SECONDS } from './clippaMotion';
import './StartSplash.css';

function shouldPlay() {
  const override = new URLSearchParams(location.search).get('splash');
  try {
    const key = 'clippa.intro.v1';
    const first = !sessionStorage.getItem(key);
    sessionStorage.setItem(key, '1');
    return override === '1' || (override !== '0' && first);
  } catch {
    return override !== '0';
  }
}

// Keep one timeline alive while the web bundle loads and the app checks sign-in.
// gateway: the web build routes the engine through the /gpu approval gateway (never in the desktop app).
export function StudioLaunch({
  Studio,
  gateway = false,
  renderPhoneSignIn,
}: {
  Studio: ComponentType<{ onReady?: () => void; gateway?: boolean; renderPhoneSignIn?: (onSignedIn: () => Promise<void>) => ReactNode }>;
  gateway?: boolean;
  renderPhoneSignIn?: (onSignedIn: () => Promise<void>) => ReactNode;
}) {
  const [ready, setReady] = useState(false);
  const [finished, setFinished] = useState(false);
  const [hidden, setHidden] = useState(false);
  const onReady = useCallback(() => setReady(true), []);
  const canvas = useRef<HTMLCanvasElement>(null);
  const play = useRef<boolean | null>(null);
  const fading = ready && finished;

  useEffect(() => {
    if (hidden) return;
    play.current ??= shouldPlay();
    const surface = canvas.current;
    if (!play.current || !surface) {
      setHidden(true);
      return;
    }
    const draw = createClippaMotion(surface);
    if (!draw) {
      setHidden(true);
      return;
    }

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now();
    let frame = 0;
    let elapsed = reduced ? HOLD_FRAME : 0;
    const resize = () => {
      // The light fills the window; cap the pixels so large and high-density screens stay smooth.
      const density = Math.min(window.devicePixelRatio, 1920 / Math.max(1, surface.clientWidth, surface.clientHeight));
      surface.width = Math.round(surface.clientWidth * density);
      surface.height = Math.round(surface.clientHeight * density);
      draw(elapsed);
    };
    const tick = (now: number) => {
      elapsed = Math.max(0, now - start) / 1000;
      draw(elapsed);
      if (elapsed < HOLD_FRAME) frame = requestAnimationFrame(tick);
    };
    resize();
    if (!reduced) frame = requestAnimationFrame(tick);
    const timer = window.setTimeout(() => setFinished(true), reduced ? 350 : INTRO_SECONDS * 1000);
    window.addEventListener('resize', resize);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
    };
  }, [hidden]);

  useEffect(() => {
    if (hidden) return;
    function skip(event: KeyboardEvent) {
      if (['Escape', 'Enter', ' '].includes(event.key)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        setHidden(true);
      }
    }
    window.addEventListener('keydown', skip, true);
    const timer = fading ? window.setTimeout(() => setHidden(true), 300) : undefined;
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', skip, true);
    };
  }, [fading, hidden]);

  return (
    <>
      <div style={{ display: 'contents' }} inert={!hidden}>
        <Studio onReady={onReady} gateway={gateway} renderPhoneSignIn={renderPhoneSignIn} />
      </div>
      {!hidden && (
        <button
          type="button"
          className="clippa-intro"
          data-testid="clipex-start-splash"
          data-fading={fading}
          aria-label="CLIPEX — skip intro"
          onClick={() => setHidden(true)}
        >
          <canvas ref={canvas} aria-hidden="true" />
        </button>
      )}
      {hidden && !ready && <div role="status" className="clippa-intro">Loading Studio…</div>}
    </>
  );
}
