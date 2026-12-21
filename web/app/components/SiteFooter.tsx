import Link from 'next/link';
import { ClipperLogo } from './ClipperLogo';

export function SiteFooter() {
  return (
    <footer className="relative overflow-hidden border-t border-white/[0.1] bg-[#050505]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-sky-400/45 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 -bottom-24 h-48 w-[640px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(124,58,237,0.18),rgba(56,189,248,0.1)_50%,transparent_75%)] blur-3xl"
      />
      <div className="relative z-10 max-w-7xl mx-auto px-6 py-11 flex flex-col sm:flex-row items-center justify-between gap-5 text-[12px] text-[#9A9AA6]">
        <div className="flex items-center gap-3">
          <ClipperLogo />
          <span className="text-white/25">·</span>
          <span>Local AI video clipping studio</span>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
          <Link href="/pricing" className="hover:text-white transition-colors">Pricing</Link>
          <Link href="/business" className="hover:text-white transition-colors">For business</Link>
          <Link href="/ai-producer" className="hover:text-white transition-colors">AI Producer</Link>
          <Link href="/privacy" className="hover:text-white transition-colors">Privacy</Link>
          <Link href="/terms" className="hover:text-white transition-colors">Terms</Link>
          <Link
            href="/studio"
            className="rounded-full bg-white text-black font-semibold px-4 py-1.5 shadow-[0_0_24px_rgba(56,189,248,0.3)] hover:bg-sky-50 hover:-translate-y-0.5 transition-all"
          >
            Open Studio
          </Link>
        </div>
      </div>
    </footer>
  );
}