'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { studioHref } from '../lib/studioHref';

export function HeroImport({
  compact = false,
  align = 'center',
}: {
  compact?: boolean;
  align?: 'center' | 'left';
}) {
  return (
    <div className={compact ? '' : align === 'left' ? 'mt-7' : 'mt-6'}>
      <div
        className={`flex flex-wrap items-center gap-3 ${
          align === 'left' ? 'justify-start' : 'justify-center'
        }`}
      >
        <Link
          href={studioHref({ autoEdit: false })}
          className="inline-flex items-center gap-2 rounded-full bg-white text-black text-[13.5px] font-semibold px-6 py-2.5 hover:bg-zinc-200 transition-colors shadow-[0_10px_30px_rgba(255,255,255,0.16)]"
        >
          Open Studio
          <ArrowRight className="w-4 h-4" />
        </Link>
        {!compact && (
          <Link
            href="/pricing"
            className="inline-flex items-center gap-2 rounded-full border border-white/[0.16] bg-white/[0.05] backdrop-blur-xl text-white text-[13.5px] font-medium px-6 py-2.5 hover:bg-white/[0.1] transition-colors"
          >
            See pricing
          </Link>
        )}
      </div>
    </div>
  );
}
