import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight, CheckCircle2, Download, ExternalLink, Laptop, ShieldCheck, Terminal } from 'lucide-react';
import { SiteHeader } from '../components/SiteHeader';
import { SiteFooter } from '../components/SiteFooter';
import { PwaInstallCard } from '../components/PwaInstallCard';
import { WEB_STUDIO_ENABLED } from '../lib/studioAccess';
import { FeatureVideo } from '../components/features/FeatureVideo';
import { DownloadButton } from '../components/DownloadButton';
import { CopyChecksumButton } from '../components/CopyChecksumButton';
import { VIDEOS } from '../lib/catalog';
import {
  formatBytes,
  formatReleaseDate,
  getLatestRelease,
  isAllowedReleaseUrl,
} from '../../lib/latestRelease';
import { SITE_NAME, SITE_ORIGIN, buildPublicMetadata, serializeJsonLd } from '../../lib/seo';
import '../movento.css';

export const revalidate = 600;

export const metadata: Metadata = buildPublicMetadata({
  title: WEB_STUDIO_ENABLED ? 'Download CLIPEX for Windows, iPhone & Android' : 'Download CLIPEX Desktop for Windows',
  description:
    WEB_STUDIO_ENABLED
    ? 'Free download for CLIPEX AI video clipping studio. Get the Windows installer or use Web Studio.'
    : 'Get the free CLIPEX Windows 10/11 64-bit desktop installer or portable app. Edit and export on your own PC.',
  path: '/download',
});

export default async function DownloadPage() {
  const release = await getLatestRelease({ includeApiDetails: true });
  const setupSize = formatBytes(release.setupSizeBytes);
  const portableSize = formatBytes(release.portableSizeBytes);
  const releaseDate = formatReleaseDate(release.releaseDate);
  const safePortableUrl =
    release.portableUrl && isAllowedReleaseUrl(release.portableUrl) ? release.portableUrl : null;

  const softwareJsonLd = serializeJsonLd({
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: SITE_NAME,
    applicationCategory: 'MultimediaApplication',
    operatingSystem: 'Windows 10, Windows 11 (64-bit)',
    softwareVersion: release.version,
    ...(setupSize ? { fileSize: setupSize } : {}),
    ...(releaseDate ? { datePublished: releaseDate } : {}),
    url: `${SITE_ORIGIN}/download`,
    downloadUrl: `${SITE_ORIGIN}/download/windows`,
    description:
      'Free local AI video clipping studio for Windows. Auto-clip long footage, track active speakers in 9:16, add word-timed captions, and export up to 4K MP4 or FCPXML.',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'EUR',
    },
    publisher: {
      '@type': 'Organization',
      name: SITE_NAME,
      url: SITE_ORIGIN,
    },
  });

  return (
    <div className="site-ui movento-page min-h-screen">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: softwareJsonLd }} />
      <SiteHeader />
      <main className="marketing-main relative mx-auto max-w-5xl px-5 py-16 sm:px-8" data-tone="download">
        <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-sky-300">
          {WEB_STUDIO_ENABLED ? 'Windows 10/11 x64 · iPhone (iOS) · Android · Web Studio' : 'Windows 10/11 x64 · Desktop Studio'}
        </p>
        <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight mt-3">
          {WEB_STUDIO_ENABLED ? 'Download CLIPEX on every device.' : 'Download CLIPEX for Windows.'}
        </h1>
        <p className="mt-4 text-zinc-400 leading-relaxed max-w-2xl">
          Download the free Windows desktop app to edit and export on your own PC after first-time setup, without relying on a public processing server. {WEB_STUDIO_ENABLED ? 'Browser and mobile processing need a reachable engine.' : 'Public web and mobile editing are not available for now.'}
        </p>

        <section className="mt-8 rounded-3xl border border-white/[0.13] bg-[#141417] p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Download className="w-5 h-5 text-cyan-300" aria-hidden="true" />
              <h2 className="text-xl font-semibold">Windows Desktop Studio (64-bit)</h2>
            </div>
            <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
              <span className="rounded-full border border-cyan-400/35 bg-cyan-500/10 px-3 py-1 text-cyan-200">
                v{release.version}
              </span>
              {setupSize ? (
                <span className="rounded-full border border-white/15 bg-white/[0.04] px-3 py-1 text-zinc-300">
                  {setupSize}
                </span>
              ) : null}
              {releaseDate ? (
                <span className="rounded-full border border-white/15 bg-white/[0.04] px-3 py-1 text-zinc-400">
                  {releaseDate}
                </span>
              ) : null}
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <DownloadButton label={`Download for Windows (v${release.version})`} />
            {safePortableUrl ? (
              <a
                href={safePortableUrl}
                className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-zinc-200 transition-colors hover:bg-white/[0.08] hover:text-white"
              >
                <Download className="h-4 w-4 text-zinc-400" aria-hidden="true" />
                <span>Portable .exe{portableSize ? ` (${portableSize})` : ''}</span>
              </a>
            ) : null}
            <a
              href={release.releasesUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-12 items-center gap-1.5 rounded-xl border border-white/10 px-4 py-2.5 text-sm text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
            >
              <span>All releases on GitHub</span>
              <ExternalLink className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
            </a>
          </div>

          {release.setupSha256 ? (
            <div className="mt-5 rounded-2xl border border-white/10 bg-black/40 p-3.5 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-medium text-zinc-300">
                  <ShieldCheck className="h-4 w-4 text-cyan-300 shrink-0" aria-hidden="true" />
                  <span>SHA-256 ({release.setupFilename})</span>
                </div>
                <CopyChecksumButton value={release.setupSha256} />
              </div>
              <p className="mt-2 break-all font-mono text-[11px] leading-relaxed text-zinc-400">
                {release.setupSha256}
              </p>
            </div>
          ) : null}

          <ul className="mt-5 space-y-2 text-sm text-zinc-400 list-disc pl-5">
            <li>Windows 10 or 11, 64-bit, with about 6 GB of free disk space.</li>
            <li>The first start needs internet to download Python, AI libraries and FFmpeg (about 2 GB). Automatic captions may need an additional model download.</li>
            <li>
              <strong className="font-medium text-zinc-200">Windows SmartScreen note:</strong> The installer is not code-signed yet, so Windows may say the publisher is unknown. Click <span className="text-zinc-200">More info</span>, then <span className="text-zinc-200">Run anyway</span>.
            </li>
            <li>
              For AI moment picking, install <a className="text-white underline" href="https://ollama.com" target="_blank" rel="noopener noreferrer">Ollama</a> with a model. Without it a simpler picker is used.
            </li>
          </ul>

          <details className="mt-5">
            <summary className="cursor-pointer text-sm text-zinc-400 hover:text-zinc-200">
              Build from source or run locally on Windows, macOS &amp; Linux
            </summary>
            <ol className="mt-4 space-y-3 text-sm text-zinc-400 list-decimal pl-5">
              <li>Install Python 3.11+, Node.js 22+, and FFmpeg with libass on PATH.</li>
              <li>From the repository root: <code className="font-mono text-white">pip install -e .</code></li>
              <li>Optional analysis extras: <code className="font-mono text-white">pip install -e &quot;.[analysis]&quot;</code></li>
              <li>In <code className="font-mono text-white">desktop/</code>: <code className="font-mono text-white">npm install</code> then <code className="font-mono text-white">npm run package</code></li>
              <li>The NSIS and portable artifacts are written to <code className="font-mono text-white">desktop/release/</code>.</li>
            </ol>
            <p className="mt-4 text-xs text-zinc-500">
              When running from source locally, the web app serves on <code className="font-mono text-zinc-300">http://127.0.0.1:3000/studio</code>, the Vite renderer on <code className="font-mono text-zinc-300">http://127.0.0.1:5273</code>, and the FastAPI engine on <code className="font-mono text-zinc-300">http://127.0.0.1:8000/studio</code>.
            </p>
          </details>
        </section>

        {WEB_STUDIO_ENABLED ? <section className="mt-6 rounded-3xl border border-white/[0.13] bg-[#141417] p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-white/15 bg-white/[0.04] text-zinc-200">
                <Laptop className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-zinc-400">
                  macOS &amp; Linux
                </p>
                <h2 className="mt-1 text-xl font-semibold text-white">
                  Use CLIPEX Web Studio — no desktop installer needed
                </h2>
                <p className="mt-1.5 text-sm text-zinc-400 leading-relaxed max-w-2xl">
                  Native desktop installers are currently built for Windows 10/11 (64-bit). On macOS and Linux, open CLIPEX Studio directly in your browser or run the local engine from source with <code className="font-mono text-zinc-200">./start-clipper.sh</code> or Docker.
                </p>
              </div>
            </div>
            <Link
              href="/studio"
              className="inline-flex min-h-12 shrink-0 items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-black transition-colors hover:bg-zinc-200"
            >
              <span>Open Web Studio</span>
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </section> : <section className="mt-6 rounded-3xl border border-white/[0.13] bg-[#141417] p-6 sm:p-8" aria-labelledby="other-devices-title">
          <h2 id="other-devices-title" className="text-xl font-semibold">Availability on other devices</h2>
          <p className="mt-2 text-sm leading-relaxed text-zinc-400">The public Studio is currently available as a Windows desktop app only. This website can be viewed on iPhone, Android, macOS and Linux, but it does not offer a hosted editor or a native install for those devices.</p>
        </section>}

        {WEB_STUDIO_ENABLED && <PwaInstallCard />}

        <div className="mt-8">
          <FeatureVideo
            media={VIDEOS.hero}
            aspect="video"
            label="Local Desktop Studio"
            specBadge="FFmpeg · NVENC / libx264 · SQLite"
            className="rounded-[22px] border border-white/[0.14]"
          />
        </div>

        <section className="mt-8 rounded-3xl border border-white/[0.13] bg-[#141417] p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <Terminal className="w-5 h-5 text-cyan-300" aria-hidden="true" />
            <h2 className="text-xl font-semibold">Optional engines &amp; fallbacks</h2>
          </div>
          <ul className="mt-5 space-y-3 text-sm text-zinc-400">
            <li className="flex gap-2">
              <CheckCircle2 className="w-4 h-4 mt-0.5 text-cyan-300 shrink-0" aria-hidden="true" />
              Faster-Whisper enables automatic transcription. Without it, supply timed transcript JSON.
            </li>
            <li className="flex gap-2">
              <CheckCircle2 className="w-4 h-4 mt-0.5 text-cyan-300 shrink-0" aria-hidden="true" />
              pyannote.audio requires HF_TOKEN and accepted model terms. Without the token, diarization stays unavailable.
            </li>
            <li className="flex gap-2">
              <CheckCircle2 className="w-4 h-4 mt-0.5 text-cyan-300 shrink-0" aria-hidden="true" />
              InsightFace needs ONNX Runtime. Otherwise CLIPEX uses OpenCV Haar tracking and mouth-activity scoring.
            </li>
          </ul>
        </section>

        <p className="mt-8 text-sm text-zinc-400">
          {WEB_STUDIO_ENABLED ? <>Prefer to start right away in your browser? <Link className="text-white underline" href="/studio">Open CLIPEX Studio</Link> or </> : <>Need help getting started? <Link className="text-white underline" href="/studio">View Desktop Studio access</Link> or </>}<Link href="/" className="text-white underline">return to home</Link>.
        </p>
      </main>
      <SiteFooter />
    </div>
  );
}
