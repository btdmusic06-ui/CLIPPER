import Link from 'next/link';
import { notFound } from 'next/navigation';
import { EngineStatus } from '../../components/EngineStatus';
import { Kicker, PageShell } from '../../components/PageShell';
import { FEATURES, RESOURCES } from '../../lib/catalog';

const CONTENT: Record<string, { title: string; items: [string, string][] }> = {
  'learning-center': { title: 'Learn CLIPPER in four steps', items: [
    ['1. Start the engine', 'Run the FastAPI engine (python -m clipper.serve) on port 8000. The web studio proxies /api, /projects, and /auth to it.'],
    ['2. Import', 'Upload MP4, MOV, MKV, or WebM, or paste a public URL. Imports are capped at 4 GiB by default.'],
    ['3. Edit', 'Open a clip in the AI Editor to fix words, change aspect ratio, toggle tracking, and save a revision.'],
    ['4. Export', 'Download an MP4, a batch ZIP, or an FCPXML timeline for Premiere Pro or DaVinci Resolve.'],
  ] },
  'help-center': { title: 'Help center', items: [
    ['The studio says the engine is offline', 'Start the backend on port 8000 and reload. The diagnostics below show the live probe.'],
    ['Captions are missing', 'Install Faster-Whisper, or upload a transcript JSON. CLIPPER reports what is installed on /api/capabilities.'],
    ['Tracking is jumpy', 'Install the analysis extras (InsightFace + ONNX). Without them CLIPPER uses OpenCV tracking.'],
    ['URL import fails', 'Only public links work, and private/internal addresses are blocked for safety.'],
  ] },
  blog: { title: 'Blog', items: [
    ['Why CLIPPER runs locally', 'Your footage never leaves your machine: the studio talks only to the local engine and stores data in SQLite.'],
    ['Making clips that hold attention', 'Start on the payoff line, keep the speaker centered, and caption every word.'],
  ] },
  changelog: { title: 'Product changelog', items: [
    ['CLIPPER 2.0', 'Upgraded dark obsidian website, 16 feature pages, AI Producer page, and Studio deep links via ?tool= and ?mode=.'],
    ['Studio', 'Three-pane AI Editor with immutable revisions, brand kits, publishing calendar, and engine diagnostics.'],
  ] },
};

export function generateStaticParams() {
  return RESOURCES.map((r) => ({ slug: r.slug }));
}

export default async function ResourcePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const r = RESOURCES.find((x) => x.slug === slug);
  const c = CONTENT[slug];
  if (!r || !c) notFound();
  return (
    <PageShell>
      <section className="pt-14 pb-16 px-4 max-w-3xl mx-auto">
        <Kicker>{r.name}</Kicker>
        <h1 className="mt-3 text-3xl sm:text-4xl font-semibold tracking-tight text-white">{c.title}</h1>
        <div className="mt-8 space-y-3">
          {c.items.map(([t, b]) => (
            <div key={t} className="rounded-[18px] border border-white/[0.08] bg-[#0e0e10] p-5"><h2 className="text-[15px] font-semibold text-white">{t}</h2><p className="mt-1.5 text-[13px] text-zinc-400 leading-relaxed">{b}</p></div>
          ))}
        </div>
        <div className="mt-8 rounded-[18px] border border-white/[0.08] bg-[#0e0e10] p-5">
          <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-500 mb-3">Live engine diagnostics</p>
          <EngineStatus />
        </div>
        <div className="mt-8 flex flex-wrap gap-2">{FEATURES.slice(0, 8).map((f) => <Link key={f.slug} href={'/features/' + f.slug} className="rounded-full border border-white/10 px-3 py-1 text-[12px] text-zinc-300 hover:text-white">{f.name}</Link>)}</div>
      </section>
    </PageShell>
  );
}
