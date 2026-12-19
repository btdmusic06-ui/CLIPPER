import Link from 'next/link';
import { notFound } from 'next/navigation';
import { EngineStatus } from '../../components/EngineStatus';
import { Kicker, PageShell } from '../../components/PageShell';
import { FeatureVideo } from '../../components/features/FeatureVideo';
import { FEATURES, RESOURCES, VIDEOS, type Media } from '../../lib/catalog';

const CONTENT: Record<string, { title: string; subtitle: string; media: Media; spec: string; items: [string, string][] }> = {
  'learning-center': {
    title: 'Learn CLIPPER in four steps',
    subtitle: 'Go from starting the local FastAPI server on port 8000 to exporting 9:16 MP4s and FCPXML 1.9 timelines.',
    media: VIDEOS.podcast,
    spec: 'FastAPI · Faster-Whisper · FFmpeg',
    items: [
      ['1. Start the local engine', 'Run python -m clipper.serve to launch FastAPI on 127.0.0.1:8000. The web Studio proxies /api, /projects, and /auth directly to it.'],
      ['2. Import local files or URLs', 'Upload MP4, MOV, MKV, or WebM up to 4 GiB default (CLIPPER_MAX_UPLOAD_MB), or paste a public URL via yt-dlp with SSRF protection.'],
      ['3. Edit, track & caption', 'Open a clip in the Editor to arrange up to 20 timeline segments, enable OpenCV active-speaker reframe, apply afftdn + -14 LUFS audio, and burn libass captions.'],
      ['4. Export MP4, ZIP or FCPXML', 'Download immutable SQLite revisions (720p–4K, NVENC/libx264), batch ZIP archives, or an FCPXML 1.9 timeline for Final Cut Pro or DaVinci Resolve.'],
    ],
  },
  'help-center': {
    title: 'Help center & engine troubleshooting',
    subtitle: 'Real diagnostics and deterministic fallbacks when optional analysis packages are not installed.',
    media: VIDEOS.business,
    spec: 'GET /health · /api/capabilities',
    items: [
      ['The studio says the engine is offline', 'Start the FastAPI backend on port 8000 (python -m clipper.serve) and reload. The live diagnostics panel below probes /health and /api/capabilities.'],
      ['Captions are missing', 'Install Faster-Whisper for automatic word timestamps, or supply a manual timed transcript JSON. CLIPPER burns karaoke, clean, and bold presets via FFmpeg + libass.'],
      ['Tracking is jumpy or missing', 'Install opencv-python-headless (required) and optional InsightFace + ONNX Runtime. Without InsightFace, vision.py uses OpenCV Haar + mouth-motion tracking with smoothed keyframes.'],
      ['URL import fails', 'Only public HTTP/HTTPS links are allowed; private and internal IP ranges are blocked by ingestion.py’s SSRF guard.'],
    ],
  },
  blog: {
    title: 'Engineering notes & local workflows',
    subtitle: 'Why CLIPPER keeps transcription, vision tracking, and FFmpeg rendering on your own machine.',
    media: VIDEOS.solRealEstate,
    spec: 'Local-First Architecture',
    items: [
      ['Why CLIPPER runs locally', 'Raw video files are huge and often unreleased. Running FastAPI, SQLite, Faster-Whisper, OpenCV, and FFmpeg locally removes upload bottlenecks and cloud storage exposure.'],
      ['Deterministic fallbacks over silent failures', 'Every optional accelerator (NVENC, Ollama, InsightFace, ClipsAI, pyannote) is probed cleanly via /api/capabilities with reliable CPU/lexical fallbacks when absent.'],
      ['Designing clips that hold attention', 'Lead with the spoken payoff line, keep the active speaker centered in 9:16, normalize speech to -14 LUFS, and burn readable word-timed captions.'],
    ],
  },
  changelog: {
    title: 'Product changelog',
    subtitle: 'Transparent record of what is live in CLIPPER Studio today versus what is in development.',
    media: VIDEOS.female,
    spec: 'CLIPPER v7 · Local Engine',
    items: [
      ['CLIPPER v7 Web & 26 Dedicated Pages', 'Upgraded dark obsidian website with 16 feature pages, AI Producer page, 10 audience Solutions pages, 21 distinct domain videos, and honest Live vs. Planned readiness tags.'],
      ['Studio Editor & FCPXML 1.9', 'Three-pane Editor with up to 20 timeline segments, immutable SQLite revisions, OpenCV active-speaker tracking, Brand Kit assets, local publishing planner, and FCPXML export.'],
      ['In Development', 'Persistent background render queue, Bearer API keys & webhooks, clipper-mcp server, Team workspaces, AI video dubbing, and multi-template Brand Kits.'],
    ],
  },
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
      <section className="pt-14 pb-16 px-4 max-w-4xl mx-auto">
        <Kicker>{r.name}</Kicker>
        <h1 className="mt-3 text-3xl sm:text-5xl font-semibold tracking-[-0.03em] text-white">{c.title}</h1>
        <p className="mt-3 text-[15px] text-zinc-400 max-w-2xl leading-relaxed">{c.subtitle}</p>

        <div className="mt-8">
          <FeatureVideo
            media={c.media}
            aspect="video"
            label={r.name}
            specBadge={c.spec}
            className="rounded-[22px] border border-white/[0.09]"
          />
        </div>

        <div className="mt-8 space-y-3">
          {c.items.map(([t, b]) => (
            <div key={t} className="rounded-[18px] border border-white/[0.08] bg-[#0e0e10] p-5">
              <h2 className="text-[15px] font-semibold text-white">{t}</h2>
              <p className="mt-1.5 text-[13px] text-zinc-400 leading-relaxed">{b}</p>
            </div>
          ))}
        </div>

        <div className="mt-8 rounded-[18px] border border-white/[0.08] bg-[#0e0e10] p-5">
          <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-500 mb-3">Live engine diagnostics</p>
          <EngineStatus />
        </div>

        <div className="mt-8 flex flex-wrap gap-2">
          {FEATURES.slice(0, 8).map((f) => (
            <Link
              key={f.slug}
              href={'/features/' + f.slug}
              className="rounded-full border border-white/10 px-3 py-1 text-[12px] text-zinc-300 hover:text-white"
            >
              {f.name}
            </Link>
          ))}
        </div>
      </section>
    </PageShell>
  );
}
