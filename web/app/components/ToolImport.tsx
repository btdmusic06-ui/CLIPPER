'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { WEB_STUDIO_ENABLED } from '../lib/studioAccess';

export function ToolImport({ tool, mode, label = 'Open Studio' }: { tool?: string; mode?: string; label?: string }) {
  const p = new URLSearchParams();
  if (tool) p.set('tool', tool);
  if (mode) p.set('mode', mode);
  const q = p.toString();
  const href = q ? '/studio?' + q : '/studio';

  return (
    <div className="flex justify-center">
      <Link
        href={href}
        className="inline-flex items-center gap-2 rounded-full bg-white text-black text-[13.5px] font-semibold px-6 py-2.5 hover:bg-zinc-200 transition-colors shadow-[0_10px_30px_rgba(255,255,255,0.14)]"
      >
        {WEB_STUDIO_ENABLED ? label : 'Get Desktop Studio'}
        <ArrowRight className="w-4 h-4" />
      </Link>
    </div>
  );
}
