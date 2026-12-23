import Link from 'next/link';
import { ClipperLogo } from './ClipperLogo';

export function SiteFooter() {
  return (
    <footer className="site-footer relative overflow-hidden border-t">
      <div className="site-footer-layout relative mx-auto flex max-w-7xl flex-col gap-7 px-6 py-11 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <ClipperLogo />
          <p className="mt-3">Clip, caption, and export on your own PC.</p>
        </div>
        <nav className="flex flex-wrap items-center gap-x-6 gap-y-3" aria-label="Footer">
          <Link href="/download" className="transition-colors hover:text-white">Download</Link>
          <Link href="/pricing" className="transition-colors hover:text-white">Pricing</Link>
          <Link href="/business" className="transition-colors hover:text-white">For business</Link>
          <Link href="/ai-producer" className="transition-colors hover:text-white">AI Producer</Link>
          <Link href="/privacy" className="transition-colors hover:text-white">Privacy</Link>
          <Link href="/terms" className="transition-colors hover:text-white">Terms</Link>
          <Link href="/studio" className="rounded-full bg-white px-4 py-2 font-semibold text-black transition-colors hover:bg-sky-50">
            Open Studio
          </Link>
        </nav>
      </div>
    </footer>
  );
}
