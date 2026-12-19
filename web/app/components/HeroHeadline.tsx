'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useReducedMotion } from './useReducedMotion';

const LINES = [
  'Turn any footage into captioned short clips',
  'Score, reframe, and caption on your PC',
  'Export feed-ready MP4s from one recording',
];

export function HeroHeadline() {
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (reduced) return;
    const timer = window.setInterval(() => setIndex((value) => (value + 1) % LINES.length), 3200);
    return () => window.clearInterval(timer);
  }, [reduced]);
  return (
    <h1 className="text-4xl sm:text-6xl lg:text-[68px] font-extrabold tracking-tight leading-[1.05] min-h-[2.2em]">
      <AnimatePresence mode="wait">
        <motion.span
          key={LINES[index]}
          className="block"
          initial={reduced ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? undefined : { opacity: 0, y: -16 }}
          transition={{ duration: 0.35 }}
        >
          {LINES[index]}
        </motion.span>
      </AnimatePresence>
    </h1>
  );
}
