import Link from 'next/link';
import { ClipperLogo } from './ClipperLogo';

export function SiteFooter() {
  return (
    <footer className="border-t border-white/[0.07] bg-black py-12 px-4 sm:px-6">
      <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div>
          <div className="flex items-center gap-0.5 text-white font-semibold text-sm leading-none">
            <ClipperLogo size={20} />
          </div>
          <p className="mt-2 text-xs text-zinc-500">
            Copyright 2026 ChaserClip. All rights reserved.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-400">
          <Link href="/#features" className="hover:text-white transition-colors">Features</Link>
          <Link href="/ai-producer" className="hover:text-white transition-colors">AI Producer</Link>
          <Link href="/pricing" className="hover:text-white transition-colors">Pricing</Link>
          <Link href="/business" className="hover:text-white transition-colors">For business</Link>
          <Link href="/resources/help-center" className="hover:text-white transition-colors">Help</Link>
          <Link href="/privacy" className="hover:text-white transition-colors">Privacy</Link>
          <Link href="/terms" className="hover:text-white transition-colors">Terms</Link>
          <Link href="/account/billing" className="hover:text-white transition-colors">Account</Link>
          <Link href="/download" className="hover:text-white transition-colors">Desktop App</Link>
          <Link
            href="/studio"
            className="rounded-full bg-white text-black font-semibold px-3.5 py-1.5 hover:bg-zinc-200 transition-colors"
          >
            Open Studio
          </Link>
        </div>
      </div>
    </footer>
  );
}
