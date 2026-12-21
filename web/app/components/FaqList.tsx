'use client';

import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown } from 'lucide-react';

export type FaqItem = { q: string; a: string };

const DEFAULT_FAQS: FaqItem[] = [
  {
    q: 'Does CLIPPER upload my footage to a cloud service?',
    a: 'No. The web studio talks to your local FastAPI engine. Accounts, jobs, brand kits, and publishing plans stay in your local SQLite database and data directory.',
  },
  {
    q: 'What happens if optional AI packages are missing?',
    a: 'CLIPPER uses deterministic fallbacks automatically: manual transcript JSON, smart crop tracking, and built-in clip windows so your workflow never stalls.',
  },
  {
    q: 'Which export formats are supported?',
    a: 'Rendered MP4 clips, a batch ZIP, and an FCPXML timeline file for Premiere Pro or DaVinci Resolve.',
  },
  {
    q: 'Does publishing post to TikTok or YouTube?',
    a: 'No. The calendar stores a local plan with platform, caption, and schedule. Nothing is sent to external networks.',
  },
  {
    q: 'How large can an import be?',
    a: 'The default upload and download cap is 4 GiB, configurable with CLIPPER_MAX_UPLOAD_MB. URL import prefers clean MP4 streams up to 1080p.',
  },
];

export function FaqList({ items = DEFAULT_FAQS }: { items?: FaqItem[] }) {
  const [open, setOpen] = useState(0);
  return (
    <div className="mt-8 space-y-3">
      {items.map((item, index) => {
        const isOpen = open === index;
        return (
          <div
            key={item.q}
            className={[
              'relative overflow-hidden rounded-2xl border backdrop-blur-xl px-5 sm:px-6 transition-all duration-300',
              isOpen
                ? 'border-sky-400/35 bg-white/[0.06] shadow-[0_12px_40px_-16px_rgba(56,189,248,0.35)]'
                : 'border-white/[0.12] bg-white/[0.03] hover:border-white/[0.22] hover:bg-white/[0.045]',
            ].join(' ')}
          >
            {isOpen ? (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-5 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-sky-400/80 to-transparent"
              />
            ) : null}
            <button
              type="button"
              aria-expanded={isOpen}
              className="w-full py-4 sm:py-5 flex items-center justify-between gap-4 text-left text-[15px] sm:text-[16px] font-semibold text-white cursor-pointer"
              onClick={() => setOpen(isOpen ? -1 : index)}
            >
              <span className="flex items-center gap-3">
                <span
                  className={[
                    'font-mono text-[11px] px-2 py-0.5 rounded-full border transition-colors',
                    isOpen
                      ? 'border-sky-400/40 bg-sky-500/15 text-sky-200'
                      : 'border-white/10 bg-white/[0.04] text-zinc-400',
                  ].join(' ')}
                >
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span>{item.q}</span>
              </span>
              <ChevronDown
                className={[
                  'w-4 h-4 shrink-0 transition-transform duration-300',
                  isOpen ? 'rotate-180 text-sky-300' : 'text-zinc-400',
                ].join(' ')}
              />
            </button>
            <AnimatePresence initial={false}>
              {isOpen ? (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                  className="overflow-hidden"
                >
                  <p className="pb-5 pl-10 text-[13px] sm:text-[14px] text-zinc-300/90 leading-relaxed pr-6">
                    {item.a}
                  </p>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}