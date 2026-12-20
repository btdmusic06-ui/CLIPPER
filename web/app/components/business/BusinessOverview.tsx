'use client';

import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  Code2,
  Cpu,
  Layers,
  Lock,
  Search,
  Server,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { VIDEOS } from '../../lib/catalog';
import {
  API_WORKFLOW_STAGES,
  AT_A_GLANCE_METRICS,
  BIZ_FEATURE_ROWS,
  CATALOG_SEARCH_ROWS,
  MARQUEE_CLIPS,
  PROOF_CHIPS,
  WHY_BIZ_CARDS,
} from '../../lib/businessData';
import { FeatureVideo } from '../features/FeatureVideo';

export function BusinessOverview() {
  const whyIcons = [ShieldCheck, Code2, Users, Search];

  return (
    <div className="space-y-24 pb-24">
      {/* 1. HERO — Dark gradient + real playing background MP4 */}
      <section className="relative overflow-hidden border-b border-white/[0.08]">
        <video
          src={VIDEOS.solBroadcast.video}
          poster={VIDEOS.solBroadcast.poster}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          className="absolute inset-0 w-full h-full object-cover opacity-30"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/75 via-black/70 to-black" />
        <div className="relative max-w-5xl mx-auto px-6 py-24 sm:py-32 text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/60 backdrop-blur px-3.5 py-1 text-[11px] font-mono uppercase tracking-[0.16em] text-lime-300">
            <Server className="w-3.5 h-3.5" />
            CLIPPER for Business · Local-First Engine
          </span>
          <h1 className="mt-6 text-4xl sm:text-6xl font-bold tracking-tight text-white">
            Scale video output on your own hardware
          </h1>
          <p className="mt-5 max-w-2xl mx-auto text-base sm:text-lg text-zinc-300 leading-relaxed">
            Turn long-form interviews, broadcasts, and client shoots into reframed 9:16, 1:1, and 16:9 deliverables using Faster-Whisper, OpenCV, FFmpeg, and FCPXML 1.9 — with zero cloud uploads.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/business/contact"
              className="inline-flex items-center gap-2 rounded-full bg-white text-black px-6 py-3 text-sm font-semibold hover:bg-zinc-200 transition-colors"
            >
              Contact Sales &amp; Architecture <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/business/api"
              className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-black/50 backdrop-blur px-6 py-3 text-sm font-medium text-white hover:bg-white/10 transition-colors"
            >
              Explore Developer API
            </Link>
          </div>

          {/* 2. ARCHITECTURE PROOF STRIP */}
          <div className="mt-12 flex flex-wrap items-center justify-center gap-2.5">
            {PROOF_CHIPS.map((chip) => (
              <span
                key={chip}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.05] px-3.5 py-1.5 text-xs font-mono text-zinc-200"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-lime-400" />
                {chip}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* 3. AUTO-SCROLLING CLIP MARQUEE (6 distinct portrait clips with object-top) */}
      <section className="max-w-7xl mx-auto px-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-500">Local output formats</p>
            <h2 className="mt-1 text-2xl sm:text-3xl font-bold text-white">
              Distinct creator &amp; production workflows
            </h2>
          </div>
          <Link href="/features/gallery" className="text-xs font-medium text-lime-300 hover:underline inline-flex items-center gap-1">
            Browse all 12 gallery demos <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          {MARQUEE_CLIPS.map((clip) => (
            <Link
              key={clip.id}
              href={clip.href}
              className="group rounded-2xl border border-white/[0.09] bg-[#09090b] overflow-hidden hover:border-white/25 transition-colors flex flex-col"
            >
              <div className="relative aspect-[9/14] w-full overflow-hidden bg-black">
                <video
                  src={clip.media.video}
                  poster={clip.media.poster}
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-300"
                />
                <div className="absolute top-2 left-2 right-2 flex flex-wrap gap-1 pointer-events-none">
                  <span className="rounded-full border border-lime-400/30 bg-black/80 backdrop-blur px-2 py-0.5 text-[10px] font-mono text-lime-300 leading-snug">
                    {clip.badge}
                  </span>
                </div>
              </div>
              <div className="p-3">
                <p className="text-xs font-medium text-zinc-200 group-hover:text-white truncate">{clip.title}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* 4. API WORKFLOW DIAGRAM (5-stage pipeline) */}
      <section className="max-w-7xl mx-auto px-6">
        <div className="rounded-3xl border border-white/[0.09] bg-[#09090b] p-8 sm:p-10">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-8">
            <div className="max-w-2xl">
              <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-lime-400">API Pipeline</p>
              <h2 className="mt-2 text-2xl sm:text-4xl font-bold text-white tracking-tight">
                Automate your editing pipeline with CLIPPER’s FastAPI backend
              </h2>
            </div>
            <Link
              href="/business/api"
              className="inline-flex items-center gap-1.5 rounded-full bg-white text-black px-5 py-2.5 text-xs font-semibold hover:bg-zinc-200 transition-colors shrink-0"
            >
              Learn more about API <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            {API_WORKFLOW_STAGES.map((st) => (
              <div
                key={st.step}
                className="rounded-2xl border border-white/[0.08] bg-black p-4 flex flex-col justify-between"
              >
                <div>
                  <span className="text-[11px] font-mono text-lime-400">STAGE {st.step}</span>
                  <h3 className="mt-1.5 text-sm font-semibold text-white">{st.title}</h3>
                </div>
                <p className="mt-2 text-xs text-zinc-400 leading-relaxed">{st.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 5. 3 ALTERNATING FEATURE ROWS */}
      <section className="max-w-7xl mx-auto px-6 space-y-12">
        {BIZ_FEATURE_ROWS.map((row, idx) => (
          <div
            key={row.id}
            className="rounded-3xl border border-white/[0.09] bg-[#09090b] p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
          >
            <div className={'lg:col-span-6 space-y-4 ' + (idx % 2 === 1 ? 'lg:order-2' : '')}>
              <div className="flex items-center gap-2.5">
                <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-zinc-400">{row.eyebrow}</span>
                <span
                  className={
                    'rounded-full px-2 py-0.5 text-[10px] font-mono uppercase border ' +
                    (row.status === 'Ready'
                      ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300'
                      : 'border-sky-400/30 bg-sky-400/10 text-sky-300')
                  }
                >
                  {row.status}
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">{row.title}</h2>
              <p className="text-sm text-zinc-400 leading-relaxed">{row.body}</p>
              <ul className="space-y-2 text-xs text-zinc-300 pt-1">
                {row.bullets.map((b) => (
                  <li key={b} className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-lime-400 shrink-0 mt-0.5" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
              <div className="pt-2">
                <Link
                  href={row.ctaHref}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-white hover:text-lime-300 transition-colors"
                >
                  {row.ctaLabel} <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
            <div className={'lg:col-span-6 ' + (idx % 2 === 1 ? 'lg:order-1' : '')}>
              <FeatureVideo media={row.media} aspect="video" label={row.status} specBadge={row.specBadge} />
            </div>
          </div>
        ))}
      </section>

      {/* 6. 4-COLUMN "WHY CLIPPER FOR BUSINESS?" GRID */}
      <section className="max-w-7xl mx-auto px-6">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-500">Architecture advantages</p>
          <h2 className="mt-2 text-3xl sm:text-4xl font-bold text-white tracking-tight">
            Why CLIPPER for Business?
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {WHY_BIZ_CARDS.map((card, i) => {
            const Icon = whyIcons[i] ?? Layers;
            return (
              <Link
                key={card.href}
                href={card.href}
                className="group rounded-2xl border border-white/[0.09] bg-[#09090b] p-6 hover:border-white/25 transition-colors flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="w-10 h-10 rounded-xl bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-lime-300">
                      <Icon className="w-5 h-5" />
                    </span>
                    <span
                      className={
                        'rounded-full px-2 py-0.5 text-[10px] font-mono uppercase border ' +
                        (card.status === 'Live'
                          ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300'
                          : card.status === 'Partial'
                            ? 'border-sky-400/30 bg-sky-400/10 text-sky-300'
                            : 'border-amber-400/30 bg-amber-400/10 text-amber-300')
                      }
                    >
                      {card.status}
                    </span>
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-white group-hover:text-lime-300 transition-colors">
                    {card.title}
                  </h3>
                  <p className="mt-2 text-xs text-zinc-400 leading-relaxed">{card.body}</p>
                </div>
                <span className="mt-5 inline-flex items-center gap-1 text-xs font-medium text-zinc-200 group-hover:text-white">
                  {card.linkLabel} <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* 7. CATALOG & ARCHIVE SEARCH SHOWCASE (Honest Planned Roadmap) */}
      <section className="max-w-7xl mx-auto px-6 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-[11px] font-mono uppercase tracking-[0.14em] text-amber-300">
              Planned Roadmap · Catalog Search
            </span>
            <h2 className="mt-3 text-3xl sm:text-4xl font-bold text-white tracking-tight">
              Scan &amp; reuse moments across your local archive
            </h2>
            <p className="mt-2 text-sm text-zinc-400">
              Single-project transcript ranking is live today. Cross-project local archive search is on our roadmap — preview the workflow below.
            </p>
          </div>
          <Link
            href="/business/catalog-search"
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-5 py-2.5 text-xs font-semibold text-white hover:bg-white/[0.06] transition-colors shrink-0"
          >
            Open interactive roadmap preview <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {CATALOG_SEARCH_ROWS.map((item) => (
            <Link
              key={item.id}
              href="/business/catalog-search"
              className="group rounded-3xl border border-white/[0.09] bg-[#09090b] p-5 hover:border-white/25 transition-colors flex flex-col justify-between"
            >
              <div>
                <FeatureVideo media={item.media} aspect="video" label="Planned" specBadge={item.specBadge} />
                <div className="mt-4 rounded-xl border border-white/[0.08] bg-black p-3 font-mono text-[11px]">
                  <p className="text-zinc-500">Query preview</p>
                  <p className="text-lime-300 mt-0.5 truncate">{item.query}</p>
                  <p className="text-zinc-400 mt-1 truncate">{item.result}</p>
                </div>
                <h3 className="mt-4 text-base font-semibold text-white group-hover:text-lime-300 transition-colors">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-xs text-zinc-400 leading-relaxed">{item.body}</p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-zinc-200">
                View Catalog Search roadmap <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* 8. TECHNICAL AT-A-GLANCE BAND */}
      <section className="max-w-7xl mx-auto px-6">
        <div className="rounded-3xl border border-white/[0.09] bg-[#09090b] p-8 sm:p-10">
          <p className="text-center text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-500">
            CLIPPER Business at a glance
          </p>
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 text-center">
            {AT_A_GLANCE_METRICS.map((m) => (
              <div key={m.label} className="rounded-2xl border border-white/[0.06] bg-black p-6">
                <p className="text-4xl font-bold tracking-tight text-white">{m.value}</p>
                <p className="mt-2 text-sm font-semibold text-lime-300">{m.label}</p>
                <p className="mt-1 text-xs text-zinc-400">{m.note}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 9. FINAL CTA BAND (Distinct non-repeating landscape MP4) */}
      <section className="max-w-7xl mx-auto px-6">
        <div className="relative rounded-3xl overflow-hidden border border-white/[0.1]">
          <video
            src={VIDEOS.solRealEstate.video}
            poster={VIDEOS.solRealEstate.poster}
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            className="absolute inset-0 w-full h-full object-cover opacity-30"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/75 to-black/85" />
          <div className="relative px-8 py-16 sm:px-14 sm:py-20 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
            <div className="max-w-2xl">
              <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-lime-400 inline-flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5" /> Local workstation or team studio
              </p>
              <h2 className="mt-2 text-3xl sm:text-4xl font-bold text-white tracking-tight">
                Build a local video pipeline your team owns end to end
              </h2>
              <p className="mt-3 text-sm text-zinc-300">
                Draft an architecture review brief for your hardware and NLE stack, or open CLIPPER Studio directly.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 shrink-0">
              <Link
                href="/business/contact"
                className="inline-flex items-center gap-2 rounded-full bg-white text-black px-6 py-3 text-sm font-semibold hover:bg-zinc-200 transition-colors"
              >
                Contact Sales &amp; Architecture <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/studio"
                className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-black/60 px-6 py-3 text-sm font-medium text-white hover:bg-white/10 transition-colors"
              >
                Open Studio
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
