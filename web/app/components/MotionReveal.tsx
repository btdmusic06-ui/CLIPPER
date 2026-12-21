'use client';

import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from './useReducedMotion';

export function MotionReveal({
  children,
  className = '',
  staggerIndex = 0,
  delayMs,
  distance = 22,
  durationMs = 800,
}: {
  children: React.ReactNode;
  className?: string;
  staggerIndex?: number;
  delayMs?: number;
  distance?: number;
  durationMs?: number;
}) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (reduced) {
      setVisible(true);
      return;
    }
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -32px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [reduced]);

  const computedDelay = delayMs ?? staggerIndex * 80;

  return (
    <div
      ref={ref}
      className={className}
      style={
        reduced
          ? undefined
          : {
              opacity: visible ? 1 : 0,
              transform: visible ? 'translate3d(0, 0, 0)' : `translate3d(0, ${distance}px, 0)`,
              transition: `opacity ${durationMs}ms cubic-bezier(0.16, 1, 0.3, 1) ${computedDelay}ms, transform ${durationMs}ms cubic-bezier(0.16, 1, 0.3, 1) ${computedDelay}ms`,
              willChange: visible ? 'auto' : 'opacity, transform',
            }
      }
    >
      {children}
    </div>
  );
}

export function HeroParallaxFrame({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const reduced = useReducedMotion();
  return (
    <div className={`${reduced ? '' : 'obsidian-hero-settle'} ${className}`}>
      {children}
    </div>
  );
}

export function AmbientHalo({
  variant = 'hero',
  className = '',
}: {
  variant?: 'hero' | 'section' | 'page';
  className?: string;
}) {
  if (variant === 'page') {
    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-x-0 top-0 -z-10 h-[520px] overflow-hidden ${className}`}
      >
        <div className="obsidian-halo-pulse absolute -top-36 left-[12%] h-[360px] w-[480px] rounded-full bg-cyan-400/[0.12] blur-[130px]" />
        <div className="obsidian-halo-pulse-slow absolute -top-28 right-[10%] h-[380px] w-[520px] rounded-full bg-violet-600/[0.16] blur-[140px]" />
        <div className="absolute top-12 left-1/2 -translate-x-1/2 h-[220px] w-[420px] rounded-full bg-pink-500/[0.07] blur-[120px]" />
      </div>
    );
  }

  if (variant === 'section') {
    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 -z-10 overflow-hidden ${className}`}
      >
        <div className="obsidian-halo-pulse absolute top-1/2 left-[14%] -translate-y-1/2 h-[280px] w-[380px] rounded-full bg-cyan-400/[0.11] blur-[120px]" />
        <div className="obsidian-halo-pulse-slow absolute top-1/2 right-[12%] -translate-y-1/2 h-[300px] w-[420px] rounded-full bg-violet-600/[0.15] blur-[130px]" />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 -z-10 overflow-hidden ${className}`}
    >
      <div className="obsidian-halo-pulse absolute -top-24 left-[8%] h-[420px] w-[520px] rounded-full bg-cyan-400/[0.18] blur-[140px]" />
      <div className="obsidian-halo-pulse-slow absolute -top-16 right-[6%] h-[460px] w-[560px] rounded-full bg-violet-600/[0.22] blur-[150px]" />
      <div className="obsidian-halo-pulse absolute bottom-0 left-1/2 -translate-x-1/2 h-[320px] w-[540px] rounded-full bg-pink-500/[0.11] blur-[140px]" />
    </div>
  );
}
