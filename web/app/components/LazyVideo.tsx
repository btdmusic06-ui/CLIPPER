'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type VideoHTMLAttributes } from 'react';

export interface LazyVideoProps extends Omit<VideoHTMLAttributes<HTMLVideoElement>, 'src'> {
  src: string;
  rootMargin?: string;
}

/**
 * Viewport-aware video element that avoids opening dozens of simultaneous
 * network requests and hardware decoders on initial page load.
 */
export const LazyVideo = forwardRef<HTMLVideoElement, LazyVideoProps>(function LazyVideo(
  { src, autoPlay = false, playsInline = true, preload = 'none', rootMargin = '220px', ...rest },
  forwardedRef,
) {
  const innerRef = useRef<HTMLVideoElement | null>(null);
  const [inView, setInView] = useState(false);

  useImperativeHandle(forwardedRef, () => innerRef.current as HTMLVideoElement);

  useEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        if (entry.isIntersecting) {
          setInView(true);
          if (autoPlay && el.paused) {
            void el.play().catch(() => undefined);
          }
        } else if (!el.paused) {
          el.pause();
        }
      },
      { rootMargin },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [autoPlay, rootMargin]);

  return (
    <video
      ref={innerRef}
      src={inView ? src : undefined}
      preload={inView ? (preload === 'none' ? 'metadata' : preload) : 'none'}
      autoPlay={inView && autoPlay}
      playsInline={playsInline}
      {...rest}
    />
  );
});

