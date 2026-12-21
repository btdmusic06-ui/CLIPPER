'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';

export type FaqItem = {
  q: string;
  a: string;
};

const DEFAULT_FAQS: FaqItem[] = [
  {
    q: 'Does CLIPPER upload my footage to a cloud service?',
    a: 'No. The web studio talks to your local FastAPI engine. Accounts, jobs, brand kits, and publishing plans stay in your local SQLite database and data directory.',
  },
  {
    q: 'What happens if optional AI packages are missing?',
    a: 'The engine reports the real install state on /api/capabilities and uses deterministic fallbacks: manual transcript JSON, OpenCV tracking, and CLIPPER’s own clip windows.',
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
            className="rounded-2xl border border-white/[0.13] bg-[#111114] px-5 sm:px-6 transition-colors hover:border-white/[0.14]"
          >
            <button
              type="button"
              aria-expanded={isOpen}
              className="w-full py-4 sm:py-5 flex items-center justify-between gap-4 text-left text-[15px] sm:text-[16px] font-semibold text-white cursor-pointer"
              onClick={() => setOpen(isOpen ? -1 : index)}
            >
              <span>{item.q}</span>
              <ChevronDown
                className={[
                  'w-4 h-4 shrink-0 text-zinc-400 transition-transform duration-200',
                  isOpen ? 'rotate-180 text-white' : '',
                ].join(' ')}
              />
            </button>
            {isOpen ? (
              <p className="pb-5 text-[13px] sm:text-[14px] text-zinc-400 leading-relaxed pr-6">
                {item.a}
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
