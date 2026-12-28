import Link from 'next/link';
import { Youtube } from 'lucide-react';
import { ClipperLogo } from './ClipperLogo';
import { WEB_STUDIO_ENABLED } from '../lib/studioAccess';
import { AI_PRODUCER_NAV, BUSINESS_NAV, FEATURES, RESOURCES, SOLUTIONS } from '../lib/catalog';

const FEATURE_LINKS = FEATURES.filter((item) => item.slug !== 'ai-producer');

export function SiteFooter() {
  return (
    <footer className="site-footer relative overflow-hidden border-t">
      <div className="site-footer-layout relative page-width py-12 space-y-10">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between border-b border-white/[0.08] pb-8">
          <div>
            <ClipperLogo />
            <p className="mt-3 max-w-md text-sm text-zinc-400">
              Free local AI video clipping studio for Windows{WEB_STUDIO_ENABLED ? ' and the web' : ''}. Clip, caption, reframe, and export up to 4K on your own machine.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/download"
              className="inline-flex min-h-11 items-center rounded-full border border-white/20 bg-white/[0.05] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-white/[0.1]"
            >
              Download for Windows
            </Link>
            <Link
              href="/studio"
              className="inline-flex min-h-11 items-center rounded-full bg-white px-4 py-2 text-sm font-semibold text-black transition-colors hover:bg-sky-50"
            >
              {WEB_STUDIO_ENABLED ? 'Open Studio' : 'Studio access'}
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:grid-cols-5 text-sm">
          <nav aria-label="Product and AI Producer" className="space-y-2.5">
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-400">Product</p>
            <ul className="space-y-1.5">
              <li><Link href="/download" className="transition-colors hover:text-white">Download</Link></li>
              <li><Link href="/pricing" className="transition-colors hover:text-white">Pricing</Link></li>
              {AI_PRODUCER_NAV.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="transition-colors hover:text-white">
                    {item.slug === '' ? 'AI Producer' : item.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label="Features" className="space-y-2.5 col-span-2 sm:col-span-2 lg:col-span-1">
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-400">Features</p>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5 lg:grid-cols-1">
              {FEATURE_LINKS.map((item) => (
                <li key={item.slug}>
                  <Link href={`/features/${item.slug}`} className="transition-colors hover:text-white">
                    {item.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label="Solutions" className="space-y-2.5">
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-400">Solutions</p>
            <ul className="space-y-1.5">
              {SOLUTIONS.map((item) => (
                <li key={item.slug}>
                  <Link href={`/solutions/${item.slug}`} className="transition-colors hover:text-white">
                    {item.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label="For business" className="space-y-2.5">
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-400">For business</p>
            <ul className="space-y-1.5">
              {BUSINESS_NAV.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="transition-colors hover:text-white">
                    {item.slug === '' ? 'Business overview' : item.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label="Resources and legal" className="space-y-2.5">
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-400">Resources</p>
            <ul className="space-y-1.5">
              {RESOURCES.map((item) => (
                <li key={item.slug}>
                  <Link href={`/resources/${item.slug}`} className="transition-colors hover:text-white">
                    {item.name}
                  </Link>
                </li>
              ))}
              <li className="pt-2 border-t border-white/[0.08]">
                <Link href="/privacy" className="transition-colors hover:text-white">Privacy</Link>
              </li>
              <li>
                <Link href="/privacy#youtube" className="inline-flex items-center gap-1.5 transition-colors hover:text-white">
                  <Youtube aria-hidden="true" className="h-4 w-4 shrink-0" />
                  <span>YouTube data &amp; privacy</span>
                </Link>
              </li>
              <li>
                <Link href="/terms" className="transition-colors hover:text-white">Terms</Link>
              </li>
            </ul>
          </nav>
        </div>
      </div>
    </footer>
  );
}
