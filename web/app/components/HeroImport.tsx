'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { studioHref } from '../lib/studioHref';
import { DownloadButton } from './DownloadButton';
import { WEB_STUDIO_ENABLED } from '../lib/studioAccess';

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
        className={`flex flex-wrap items-center gap-2 ${
          align === 'left' ? 'justify-start' : 'justify-center'
        }`}
      >
        <DownloadButton label="Download for Windows" />
        <Link
          href={studioHref({ autoEdit: false })}
          className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/[0.16] bg-white/[0.05] backdrop-blur-xl text-white text-sm font-medium px-6 hover:bg-white/[0.1] transition-colors"
        >
          {WEB_STUDIO_ENABLED ? 'Open Studio' : 'Studio access'}
          <ArrowRight className="w-4 h-4" />
        </Link>
        {!compact && (
          <Link
            href="/pricing"
            className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/[0.16] bg-white/[0.05] backdrop-blur-xl text-white text-sm font-medium px-6 hover:bg-white/[0.1] transition-colors"
          >
            See pricing
          </Link>
        )}
      </div>
    </div>
  );
}
