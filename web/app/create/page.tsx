import type { Metadata } from 'next';
import Link from 'next/link';
import { DownloadButton } from '../components/DownloadButton';
import { PageShell } from '../components/PageShell';

// A legacy bookmark, not a second generator. The Windows application owns creation.
export const metadata: Metadata = {
  title: 'Stickman Creator in CLIPEX Desktop Studio',
  description: 'Open Stickman Creator in CLIPEX Desktop Studio for Windows.',
  robots: { index: false, follow: true },
  alternates: { canonical: '/download' },
};

export default function CreatePage() {
  return (
    <PageShell tone="product">
      <section className="mx-auto max-w-3xl px-5 pb-20 pt-24 sm:px-8">
        <p className="text-xs font-semibold uppercase tracking-widest text-zinc-400">Windows Desktop Studio</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-5xl">Stickman Creator is in Desktop Studio.</h1>
        <p className="mt-4 max-w-xl text-sm leading-relaxed text-zinc-300 sm:text-base">
          Create and review Stickman Shorts in the CLIPEX Windows application. The website does not run the creator, queue jobs, or schedule uploads.
        </p>
        <div className="mt-7 flex flex-wrap items-center gap-4">
          <DownloadButton label="Download for Windows" />
          <Link className="text-sm font-medium underline underline-offset-4 text-zinc-200" href="/download">Installation details</Link>
        </div>
        <p className="mt-5 text-sm text-zinc-400">Already installed? Open CLIPEX Desktop Studio on your Windows PC. Visiting on another device? Explore CLIPEX here and return on a Windows computer to create.</p>
      </section>
    </PageShell>
  );
}
