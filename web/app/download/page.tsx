import Link from 'next/link';
import { CheckCircle2, Download, Terminal } from 'lucide-react';
import { SiteHeader } from '../components/SiteHeader';
import { PwaInstallCard } from '../components/PwaInstallCard';
import { FeatureVideo } from '../components/features/FeatureVideo';
import { VIDEOS } from '../lib/catalog';
import '../movento.css';

const INSTALLER_URL =
  'https://github.com/btdmusic06-ui/CLIPPER-download/releases/latest/download/CLIPPER-Setup-1.0.0.exe';

export default function DownloadPage() {
  return (
    <div className="movento-page min-h-screen">
      <SiteHeader />
      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-16">
        <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-zinc-500">Windows x64 · Local Electron + FastAPI</p>
        <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight mt-3">Download CLIPPER Studio</h1>
        <p className="mt-4 text-zinc-400 leading-relaxed">
          Install CLIPPER right on your phone home screen via Safari or Chrome below, or run the local Electron + FastAPI desktop studio on Windows 10 and 11.
        </p>

        <PwaInstallCard />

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
            <Download className="w-5 h-5 text-cyan-300" />
            <h2 className="text-xl font-semibold">Local Windows installer</h2>
          </div>
          <a
            href={INSTALLER_URL}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-black transition-colors hover:bg-zinc-200"
          >
            <Download className="w-4 h-4" /> Download for Windows (115 MB)
          </a>
          <ul className="mt-5 space-y-2 text-sm text-zinc-400 list-disc pl-5">
            <li>Windows 10 or 11, 64-bit, with about 6 GB of free disk space.</li>
            <li>The first start downloads Python, the AI libraries and FFmpeg (about 2 GB).</li>
            <li>The installer is not code-signed, so Windows may say the publisher is unknown. Choose More info, then Run anyway.</li>
            <li>For AI moment picking, install <a className="text-white underline" href="https://ollama.com">Ollama</a> with a model. Without it a simpler picker is used.</li>
          </ul>
          <details className="mt-5">
            <summary className="cursor-pointer text-sm text-zinc-400">Build it from source instead</summary>
          <ol className="mt-5 space-y-3 text-sm text-zinc-400 list-decimal pl-5">
            <li>Install Python 3.11+, Node.js 22+, and FFmpeg with libass on PATH.</li>
            <li>From the repository root: <code className="font-mono text-white">pip install -e .</code></li>
            <li>Optional analysis extras: <code className="font-mono text-white">pip install -e &quot;.[analysis]&quot;</code></li>
            <li>In <code className="font-mono text-white">desktop/</code>: <code className="font-mono text-white">npm install</code> then <code className="font-mono text-white">npm run package</code></li>
            <li>The NSIS and portable artifacts are written to <code className="font-mono text-white">desktop/release/</code>.</li>
          </ol>
          </details>
        </section>

        <section className="mt-6 rounded-3xl border border-white/[0.13] bg-[#141417] p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <Terminal className="w-5 h-5 text-cyan-300" />
            <h2 className="text-xl font-semibold">Optional engines &amp; fallbacks</h2>
          </div>
          <ul className="mt-5 space-y-3 text-sm text-zinc-400">
            <li className="flex gap-2"><CheckCircle2 className="w-4 h-4 mt-0.5 text-cyan-300 shrink-0" /> Faster-Whisper enables automatic transcription. Without it, supply timed transcript JSON.</li>
            <li className="flex gap-2"><CheckCircle2 className="w-4 h-4 mt-0.5 text-cyan-300 shrink-0" /> pyannote.audio requires HF_TOKEN and accepted model terms. Without the token, diarization stays unavailable.</li>
            <li className="flex gap-2"><CheckCircle2 className="w-4 h-4 mt-0.5 text-cyan-300 shrink-0" /> InsightFace needs ONNX Runtime. Otherwise CLIPPER uses OpenCV Haar tracking and mouth-activity scoring.</li>
          </ul>
        </section>

        <p className="mt-8 text-sm text-zinc-400">
          After the engine is running, open web Studio at <Link className="text-white underline" href="/studio">/studio</Link>, the Vite renderer at <a className="text-white underline" href="http://127.0.0.1:5273">127.0.0.1:5273</a>, or the original browser studio at <a className="text-white underline" href="http://127.0.0.1:8000/studio">127.0.0.1:8000/studio</a>. <Link href="/" className="text-white underline">Back to home</Link>
        </p>
      </main>
    </div>
  );
}
