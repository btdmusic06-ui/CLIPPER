import Link from 'next/link';
import { ClipperLogo } from './ClipperLogo';

export function SiteFooter() {
  return (
    <footer className="relative border-t border-white/[0.12] bg-[#050505]">
      <div className="max-w-7xl mx-auto px-6 py-10 flex flex-col sm:flex-row items-center justify-between gap-5 text-[12px] text-[#8E8E98]">
        <div className="flex items-center gap-3">
          <ClipperLogo />
          <span className="text-white/25">·</span>
          <span>Local AI video clipping studio</span>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
          <Link href="/pricing" className="hover:text-white transition-colors">
            Pricing
          </Link>
          <Link href="/business" className="hover:text-white transition-colors">
            For business
          </Link>
          <Link href="/ai-producer" className="hover:text-white transition-colors">
            AI Producer
          </Link>
          <Link href="/privacy" className="hover:text-white transition-colors">
            Privacy
          </Link>
          <Link href="/terms" className="hover:text-white transition-colors">
            Terms
          </Link>
          <Link
            href="/studio"
            className="rounded-full bg-white text-black font-semibold px-4 py-1.5 hover:bg-zinc-200 transition-colors"
          >
            Open Studio
          </Link>
        </div>
      </div>
    </footer>
  );
}
