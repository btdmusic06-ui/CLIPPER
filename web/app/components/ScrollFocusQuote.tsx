'use client';

import { useRef } from 'react';
import Link from 'next/link';
import { type MotionValue, motion, useScroll, useTransform } from 'motion/react';
import { useReducedMotion } from './useReducedMotion';

function FocusLine({
  text,
  progress,
  start,
  end,
  reduced,
}: {
  text: string;
  progress: MotionValue<number>;
  start: number;
  end: number;
  reduced: boolean;
}) {
  const opacity = useTransform(progress, [start, end], [0.22, 1]);
  const filter = useTransform(progress, [start, end], ['blur(10px)', 'blur(0px)']);
  const y = useTransform(progress, [start, end], [10, 0]);

  return (
    <motion.span
      style={reduced ? undefined : { opacity, filter, y }}
      className="block will-change-[transform,opacity,filter]"
    >
      {text}
    </motion.span>
  );
}

export function ScrollFocusQuote({
  avatarSrc,
  eyebrow,
  subtitle,
  quote,
  lines,
  ctaLabel,
  ctaHref,
}: {
  avatarSrc?: string;
  eyebrow: string;
  subtitle: string;
  quote?: string;
  lines?: string[];
  ctaLabel: string;
  ctaHref: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start 0.92', 'center 0.48'],
  });

  const resolvedLines =
    lines && lines.length > 0
      ? lines
      : quote
        ? [quote]
        : [];

  return (
    <section
      ref={ref}
      className="py-24 sm:py-32 px-4 sm:px-6 border-t border-white/[0.06]"
    >
      <div className="max-w-4xl mx-auto text-center">
        <div className="inline-flex items-center gap-3 mb-8 text-left">
          {avatarSrc ? (
            <img
              src={avatarSrc}
              alt={eyebrow}
              className="h-10 w-10 rounded-full object-cover border border-white/15 bg-zinc-900 shrink-0"
            />
          ) : null}
          <div>
            <p className="text-sm font-semibold text-white leading-tight">{eyebrow}</p>
            <p className="text-xs text-zinc-400 leading-tight mt-0.5">{subtitle}</p>
          </div>
        </div>

        <div className="relative px-4 sm:px-14 md:px-20">
          <span
            aria-hidden="true"
            className="pointer-events-none hidden md:block absolute left-0 top-1/2 -translate-y-1/2 text-7xl font-serif leading-none text-white/25 select-none"
          >
            &ldquo;
          </span>
          <p className="text-2xl sm:text-4xl lg:text-[44px] font-bold tracking-[-0.03em] leading-[1.16] text-white">
            {resolvedLines.map((line, i) => {
              const count = resolvedLines.length;
              const step = count > 1 ? 0.44 / (count - 1) : 0;
              const start = Number((i * step).toFixed(2));
              const end = Number(Math.min(1, start + 0.48).toFixed(2));
              return (
                <FocusLine
                  key={line}
                  text={line}
                  progress={scrollYProgress}
                  start={start}
                  end={end}
                  reduced={reduced}
                />
              );
            })}
          </p>
        </div>

        <div className="mt-10">
          <Link
            href={ctaHref}
            className="inline-flex items-center justify-center rounded-full bg-white px-7 py-3 text-sm font-semibold text-black shadow-[0_0_28px_rgba(255,255,255,0.28)] transition-all hover:bg-zinc-100"
          >
            {ctaLabel}
          </Link>
        </div>
      </div>
    </section>
  );
}
