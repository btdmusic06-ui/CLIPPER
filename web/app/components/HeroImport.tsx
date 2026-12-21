'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { studioHref } from '../lib/studioHref';
import { DownloadButton } from './DownloadButton';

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
        <DownloadButton label="Download for Windows" />
        <Link
          href={studioHref({ autoEdit: false })}
          className="inline-flex items-center gap-2 rounded-xl border border-white/[0.16] bg-white/[0.05] backdrop-blur-xl text-white text-[13.5px] font-medium px-6 py-2.5 hover:bg-white/[0.1] transition-colors"
        >
          Open Studio
          <ArrowRight className="w-4 h-4" />
        </Link>
        {!compact && (
          <Link
            href="/pricing"
            className="inline-flex items-center gap-2 rounded-xl border border-white/[0.16] bg-white/[0.05] backdrop-blur-xl text-white text-[13.5px] font-medium px-6 py-2.5 hover:bg-white/[0.1] transition-colors"
          >
            See pricing
          </Link>
        )}
      </div>
    </div>
  );
}
