'use client';

import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { useReducedMotion } from './useReducedMotion';

export const OBSIDIAN_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

export function MotionReveal({
  children,
  className = '',
  delayMs = 0,
  y = 22,
}: {
  children: ReactNode;
  className?: string;
  delayMs?: number;
  y?: number;
}) {
  const reduced = useReducedMotion();
  if (reduced) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 'some' }}
      transition={{
        duration: 0.72,
        delay: delayMs / 1000,
        ease: OBSIDIAN_EASE,
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function HeroParallaxFrame({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  const reduced = useReducedMotion();
  if (reduced) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div
      initial={{ opacity: 0, scale: 1.04, y: 18 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.9, ease: OBSIDIAN_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function AmbientHalo({
  variant = 'hero',
}: {
  variant?: 'hero' | 'studio' | 'violet' | 'section' | 'page';
}) {
  if (variant === 'hero') {
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 -top-24 -z-10 h-[620px] overflow-hidden">
        <div className="absolute left-1/2 top-0 h-[480px] w-[1100px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(37,99,235,0.34),rgba(56,189,248,0.16)_42%,transparent_72%)] blur-3xl" />
      </div>
    );
  }
  if (variant === 'studio') {
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 -top-20 -z-10 h-[560px] overflow-hidden">
        <div className="absolute left-1/2 top-0 h-[460px] w-[1050px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(255,94,26,0.34),rgba(255,154,60,0.16)_44%,transparent_72%)] blur-3xl" />
      </div>
    );
  }
  if (variant === 'violet' || variant === 'page') {
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 -top-20 -z-10 h-[580px] overflow-hidden">
        <div className="absolute left-1/2 top-0 h-[480px] w-[1050px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(124,58,237,0.34),rgba(168,85,247,0.18)_38%,rgba(34,211,238,0.12)_60%,transparent_76%)] blur-3xl" />
      </div>
    );
  }
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[420px] overflow-hidden">
      <div className="absolute left-1/2 top-0 h-[340px] w-[860px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(124,58,237,0.18),rgba(56,189,248,0.1)_48%,transparent_74%)] blur-3xl" />
    </div>
  );
}
