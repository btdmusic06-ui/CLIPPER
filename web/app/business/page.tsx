import Link from 'next/link';
import { Kicker, PageShell } from '../components/PageShell';
import { FeatureVideo } from '../components/features/FeatureVideo';
import { VIDEOS } from '../lib/catalog';

export default function BusinessPage() {
  const reel = [
    { media: VIDEOS.featCooking, label: '9:16 · Captions' },
    { media: VIDEOS.solAdvertiser, label: '9:16 · Ad Hook' },
    { media: VIDEOS.solEcommerce, label: '9:16 · Product' },
    { media: VIDEOS.featDubbing, label: '9:16 · Creator' },
    { media: VIDEOS.vertical, label: '9:16 · Studio' },
  ];

  const pillars = [
    {
      media: VIDEOS.solAgency,
      title: 'Local Brand Kit & Immutable Revisions',
      badge: 'Live',
      body: 'Store logo watermarks, music beds, intro bumpers, and karaoke/clean/bold caption presets in local SQLite (/api/brand-kit). Every render saves an immutable revision.',
      spec: '/api/brand-kit · SQLite',
    },
    {
      media: VIDEOS.solBroadcast,
      title: 'NLE Handoff & Local REST API',
      badge: 'Live',
      body: 'Export FCPXML 1.9 timelines (fcpxml.py) for Final Cut Pro or DaVinci Resolve, batch ZIP archives, and automate over ~35 local FastAPI routes on 127.0.0.1:8000.',
      spec: 'FCPXML 1.9 · FastAPI',
    },
    {
      media: VIDEOS.solMarketer,
      title: 'Shared Team Workspaces & MCP',
      badge: 'Planned',
      body: 'Today CLIPPER uses single-account SQLite ownership (jobs.owner). Multi-user teams, Owner/Editor/Reviewer roles, Bearer API keys, and clipper-mcp are in development.',
      spec: 'Roadmap · In Development',
    },
  ];

  return (
    <PageShell>
      <section className="pt-16 pb-10 px-4 text-center max-w-4xl mx-auto">
        <Kicker>CLIPPER for Business</Kicker>
        <h1 className="mt-3 text-4xl sm:text-6xl font-semibold tracking-[-0.035em] leading-[1.05] text-white">
          <span className="text-zinc-400">Keep footage on your hardware.</span> Ship clips faster.
        </h1>
        <p className="mt-4 text-[15px] text-zinc-400 max-w-2xl mx-auto leading-relaxed">
          CLIPPER runs a private FastAPI + FFmpeg engine on port 8000 — giving agencies, media teams, and marketing groups local transcription, active-speaker reframing, libass captions, and FCPXML exports with zero cloud footage uploads.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/studio?tool=editor" className="rounded-full bg-white text-black text-[14px] font-semibold px-5 py-2.5 hover:bg-zinc-200">
            Open Local Studio
          </Link>
          <Link href="/features/api" className="rounded-full border border-white/15 bg-white/[0.04] text-white text-[14px] font-semibold px-5 py-2.5 hover:bg-white/[0.1]">
            Explore FastAPI Surface
          </Link>
        </div>
      </section>

      <section className="pb-14 overflow-x-auto">
        <div className="flex gap-3 justify-center min-w-max mx-auto px-4">
          {reel.map((item) => (
            <FeatureVideo
              key={item.media.video}
              media={item.media}
              aspect="vertical"
              label={item.label}
              className="w-[175px] sm:w-[190px] rounded-2xl border border-white/[0.09] shrink-0"
            />
          ))}
        </div>
      </section>

      <section className="px-4 pb-16 max-w-5xl mx-auto grid md:grid-cols-3 gap-4">
        {pillars.map((p) => (
          <div key={p.title} className="rounded-[20px] border border-white/[0.08] bg-[#0e0e10] overflow-hidden flex flex-col justify-between">
            <FeatureVideo media={p.media} aspect="video" label={p.badge} specBadge={p.spec} />
            <div className="p-5 flex-1">
              <h2 className="text-[16px] font-semibold text-white">{p.title}</h2>
              <p className="text-[13px] text-zinc-400 mt-1.5 leading-relaxed">{p.body}</p>
            </div>
          </div>
        ))}
      </section>

      <section id="contact" className="px-4 pb-20 max-w-4xl mx-auto scroll-mt-28">
        <div className="rounded-[24px] border border-white/[0.08] bg-[#0e0e10] p-6 sm:p-8 text-center">
          <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-lime-400">Local Hardware &amp; Privacy Specs</p>
          <h2 className="mt-2 text-2xl sm:text-3xl font-semibold text-white">Deploy on your own workstation today</h2>
          <p className="mt-2.5 text-[13px] sm:text-[14px] text-zinc-400 max-w-xl mx-auto leading-relaxed">
            Supports up to 4 GiB default uploads, NVENC or libx264 rendering up to 4K, optional local Ollama semantic reranking, and SSRF-guarded URL imports.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link href="/download" className="rounded-full bg-white text-black text-[13px] font-semibold px-5 py-2 hover:bg-zinc-200">
              Desktop Setup Guide
            </Link>
            <Link href="/pricing" className="rounded-full border border-white/15 text-white text-[13px] font-semibold px-5 py-2 hover:bg-white/10">
              View Plan Quotas
            </Link>
          </div>
        </div>
      </section>
    </PageShell>
  );
}
