import Link from 'next/link';
import { ArrowRight, CheckCircle2, Clock, Cpu } from 'lucide-react';
import { FEATURES } from '../../lib/catalog';
import type { FeatureConfig, ReadinessStatus } from '../../lib/featureTypes';
import { PageShell } from '../PageShell';
import { ToolImport } from '../ToolImport';
import { FaqList } from '../FaqList';
import { FeatureVideo } from './FeatureVideo';
import {
  AiBRollShowcase,
  AiDubbingShowcase,
  AiProducerShowcase,
  AnimatedCaptionsShowcase,
  ClipAnythingShowcase,
  EditorShowcase,
} from './Wave1Showcases';
import {
  AiReframeShowcase,
  ApiShowcase,
  BrandTemplateShowcase,
  EnhanceSpeechShowcase,
  ExportXmlShowcase,
  InspirationGalleryShowcase,
  McpShowcase,
  SocialSchedulerShowcase,
  TeamWorkspaceShowcase,
  ThumbnailShowcase,
} from './Wave2Showcases';

function StatusPill({ status, label }: { status: ReadinessStatus; label: string }) {
  const styles =
    status === 'ready'
      ? 'border-lime-400/35 bg-lime-400/10 text-lime-300'
      : status === 'partial'
        ? 'border-amber-400/35 bg-amber-400/10 text-amber-300'
        : 'border-sky-400/35 bg-sky-400/10 text-sky-300';
  const dot =
    status === 'ready' ? 'bg-lime-400' : status === 'partial' ? 'bg-amber-400' : 'bg-sky-400';

  return (
    <span
      className={[
        'inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-mono uppercase tracking-[0.14em]',
        styles,
      ].join(' ')}
    >
      <span className={['w-1.5 h-1.5 rounded-full', dot].join(' ')} />
      {label}
    </span>
  );
}

function FeatureShowcase({ slug }: { slug: string }) {
  switch (slug) {
    case 'ai-producer':
      return <AiProducerShowcase />;
    case 'clip-anything':
      return <ClipAnythingShowcase />;
    case 'ai-b-roll':
      return <AiBRollShowcase />;
    case 'editor':
      return <EditorShowcase />;
    case 'ai-dubbing':
      return <AiDubbingShowcase />;
    case 'captions':
      return <AnimatedCaptionsShowcase />;
    case 'scheduler':
      return <SocialSchedulerShowcase />;
    case 'export-xml':
      return <ExportXmlShowcase />;
    case 'thumbnails':
      return <ThumbnailShowcase />;
    case 'ai-reframe':
      return <AiReframeShowcase />;
    case 'brand-templates':
      return <BrandTemplateShowcase />;
    case 'workspace':
      return <TeamWorkspaceShowcase />;
    case 'enhance-speech':
      return <EnhanceSpeechShowcase />;
    case 'api':
      return <ApiShowcase />;
    case 'mcp':
      return <McpShowcase />;
    case 'gallery':
      return <InspirationGalleryShowcase />;
    default:
      return null;
  }
}

const SPAN_MAP: Record<number, string> = {
  4: 'md:col-span-4',
  5: 'md:col-span-5',
  6: 'md:col-span-6',
  7: 'md:col-span-7',
  8: 'md:col-span-8',
  12: 'md:col-span-12',
};

export function FeaturePageView({ config }: { config: FeatureConfig }) {
  const related = config.relatedSlugs
    .map((s) => FEATURES.find((f) => f.slug === s))
    .filter((f): f is NonNullable<typeof f> => Boolean(f));

  return (
    <PageShell>
      {/* HERO */}
      <section className="relative overflow-hidden pt-14 sm:pt-20 pb-12 px-4 sm:px-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[420px] opacity-60"
          style={{
            background:
              'radial-gradient(50% 60% at 50% 0%, rgba(163, 230, 53, 0.12), rgba(0, 0, 0, 0) 70%)',
          }}
        />
        <div className="relative max-w-4xl mx-auto text-center">
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <StatusPill status={config.status} label={config.statusLabel} />
            <span className="text-[11px] font-mono uppercase tracking-[0.18em] text-zinc-500">
              {config.eyebrow}
            </span>
          </div>

          <h1 className="mt-5 text-4xl sm:text-6xl font-semibold tracking-[-0.035em] leading-[1.05] text-white">
            <span className="text-zinc-400">{config.headlineLead} </span>
            <span className="text-white">{config.headlineAccent}</span>
            {config.headlineTrail ? <span className="text-zinc-400"> {config.headlineTrail}</span> : null}
          </h1>

          <p className="mt-5 text-[15px] sm:text-[17px] text-zinc-400 max-w-2xl mx-auto leading-relaxed">
            {config.subtitle}
          </p>

          <div className="mt-8">
            {config.showImportBar ? (
              <div className="space-y-3">
                <ToolImport tool={config.ctaTool} mode={config.ctaMode} label={config.ctaLabel} />
                <div className="flex items-center justify-center gap-4 text-[12px] text-zinc-500">
                  <span>Runs on your local FastAPI engine (port 8000)</span>
                  <span>·</span>
                  <Link href={config.secondaryCta.href} className="text-zinc-300 hover:text-white underline underline-offset-4">
                    {config.secondaryCta.label}
                  </Link>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Link
                  href={config.primaryHref || '/studio'}
                  className="rounded-full bg-white text-black text-[14px] font-semibold px-6 py-2.5 hover:bg-zinc-200 transition-colors"
                >
                  {config.ctaLabel}
                </Link>
                <Link
                  href={config.secondaryCta.href}
                  className="rounded-full border border-white/15 bg-white/[0.04] text-white text-[14px] font-medium px-6 py-2.5 hover:bg-white/[0.1] transition-colors"
                >
                  {config.secondaryCta.label}
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* INTERACTIVE SHOWCASE */}
      <section className="px-4 sm:px-6 pb-16 sm:pb-20">
        <FeatureShowcase slug={config.slug} />
      </section>

      {/* TRANSPARENT ENGINE READINESS STRIP */}
      <section className="px-4 sm:px-6 pb-16 sm:pb-20">
        <div className="max-w-5xl mx-auto rounded-[24px] border border-white/[0.08] bg-[#0e0e10] p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-white/[0.07]">
            <div className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.16em] text-zinc-400">
              <Cpu className="w-4 h-4 text-lime-400" />
              <span>Local Engine Readiness · Honest Status</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {config.endpoints.map((ep) => (
                <code
                  key={ep}
                  className="rounded-md border border-white/[0.08] bg-black px-2.5 py-1 text-[11px] font-mono text-zinc-300"
                >
                  {ep}
                </code>
              ))}
            </div>
          </div>

          <div className="mt-5 grid md:grid-cols-2 gap-6">
            <div>
              <p className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.14em] text-lime-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Live Today in CLIPPER</span>
              </p>
              <ul className="mt-3 space-y-2 text-[13px] text-zinc-300 leading-relaxed">
                {config.liveCapabilities.map((item) => (
                  <li key={item} className="flex gap-2.5">
                    <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-lime-400 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <p className="flex items-center gap-2 text-[12px] font-mono uppercase tracking-[0.14em] text-zinc-400">
                <Clock className="w-3.5 h-3.5 text-amber-400" />
                <span>Planned / In Development</span>
              </p>
              {config.plannedCapabilities.length > 0 ? (
                <ul className="mt-3 space-y-2 text-[13px] text-zinc-400 leading-relaxed">
                  {config.plannedCapabilities.map((item) => (
                    <li key={item} className="flex gap-2.5">
                      <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-zinc-500 shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-[13px] text-zinc-400">All core capabilities for this feature are live in Studio.</p>
              )}
            </div>
          </div>

          <p className="mt-5 pt-4 border-t border-white/[0.06] text-[12px] text-zinc-500">
            {config.engineNote}
          </p>
        </div>
      </section>


      {/* INPUT -> ENGINE -> EXPORT PIPELINE DETAIL */}
      <section className="px-4 sm:px-6 pb-16 sm:pb-20">
        <div className="max-w-5xl mx-auto grid md:grid-cols-3 gap-4">
          <div className="rounded-[20px] border border-white/[0.08] bg-[#0e0e10] p-5">
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-lime-400">01 · What goes in</p>
            <h3 className="mt-2 text-[15px] font-semibold text-white">Local files or clean URLs</h3>
            <p className="mt-1.5 text-[13px] text-zinc-400 leading-relaxed">
              MP4, MOV, MKV, or WebM up to 4 GiB default, or public URLs via <code className="text-zinc-200">yt-dlp</code> with SSRF guard.
            </p>
          </div>
          <div className="rounded-[20px] border border-white/[0.08] bg-[#0e0e10] p-5">
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-lime-400">02 · What CLIPPER runs</p>
            <h3 className="mt-2 text-[15px] font-semibold text-white">Local FastAPI + FFmpeg pipeline</h3>
            <p className="mt-1.5 text-[13px] text-zinc-400 leading-relaxed">
              Faster-Whisper word timings, OpenCV active-speaker tracking, <code className="text-zinc-200">afftdn</code> + −14 LUFS audio, and <code className="text-zinc-200">libass</code> captions.
            </p>
          </div>
          <div className="rounded-[20px] border border-white/[0.08] bg-[#0e0e10] p-5">
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-lime-400">03 · What you export</p>
            <h3 className="mt-2 text-[15px] font-semibold text-white">MP4, batch ZIP &amp; FCPXML 1.9</h3>
            <p className="mt-1.5 text-[13px] text-zinc-400 leading-relaxed">
              720p–4K NVENC/libx264 MP4s, immutable SQLite revisions, batch ZIP downloads, and NLE-ready FCPXML timelines.
            </p>
          </div>
        </div>
      </section>

      {/* ASYMMETRIC BENTO GRID */}
      <section className="px-4 sm:px-6 pb-16 sm:pb-24">
        <div className="max-w-5xl mx-auto">
          <div className="max-w-2xl">
            <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-zinc-500">
              {config.bentoEyebrow}
            </p>
            <h2 className="mt-2 text-2xl sm:text-4xl font-semibold tracking-[-0.03em] text-white leading-tight">
              {config.bentoTitle}
            </h2>
            <p className="mt-3 text-[14px] sm:text-[15px] text-zinc-400 leading-relaxed">
              {config.bentoSubtitle}
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 md:grid-cols-12 gap-4">
            {config.bentoCards.map((card) => (
              <div
                key={card.title}
                className={[
                  'rounded-[22px] border border-white/[0.08] bg-[#0e0e10] p-5 sm:p-6 flex flex-col justify-between gap-4 hover:border-white/[0.15] transition-colors',
                  SPAN_MAP[card.span] || 'md:col-span-6',
                ].join(' ')}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    {card.eyebrow ? (
                      <span className="text-[11px] font-mono uppercase tracking-[0.15em] text-zinc-500">
                        {card.eyebrow}
                      </span>
                    ) : (
                      <span />
                    )}
                    {card.badge ? (
                      <span
                        className={[
                          'rounded-full px-2.5 py-0.5 text-[10px] font-mono uppercase border',
                          card.badge === 'Live'
                            ? 'border-lime-400/30 bg-lime-400/10 text-lime-300'
                            : 'border-white/15 bg-white/[0.05] text-zinc-400',
                        ].join(' ')}
                      >
                        {card.badge}
                      </span>
                    ) : null}
                  </div>
                  <h3 className="mt-2.5 text-[18px] sm:text-[20px] font-semibold tracking-[-0.02em] text-white">
                    {card.title}
                  </h3>
                  <p className="mt-2 text-[13px] sm:text-[14px] text-zinc-400 leading-relaxed">
                    {card.body}
                  </p>
                </div>

                {card.media ? (
                  <FeatureVideo
                    media={card.media}
                    aspect={card.vertical ? 'vertical' : 'video'}
                    caption={card.caption}
                    className={
                      'rounded-xl border border-white/[0.08] ' +
                      (card.vertical ? 'max-h-[300px] w-[170px] mx-auto' : 'w-full')
                    }
                  />
                ) : null}

                {card.code ? (
                  <pre className="rounded-xl border border-white/[0.07] bg-black p-3.5 text-[11px] sm:text-[12px] font-mono text-zinc-300 overflow-x-auto leading-relaxed">
                    {card.code}
                  </pre>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* HOW IT WORKS / WORKFLOW STEPS */}
      <section id="workflow" className="px-4 sm:px-6 pb-16 sm:pb-24 scroll-mt-24">
        <div className="max-w-5xl mx-auto">
          <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-zinc-500">Workflow</p>
          <h2 className="mt-2 text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-white">
            {config.stepsTitle}
          </h2>
          <div className={'mt-6 grid gap-3 ' + (config.steps.length === 4 ? 'md:grid-cols-4' : 'md:grid-cols-3')}>
            {config.steps.map((step, i) => (
              <div
                key={step.title}
                className="rounded-[20px] border border-white/[0.08] bg-[#0e0e10] p-5"
              >
                <span className="inline-flex items-center justify-center rounded-full border border-white/10 bg-black w-7 h-7 text-[11px] font-mono text-zinc-300">
                  0{i + 1}
                </span>
                <h3 className="mt-3 text-[15px] font-semibold text-white">{step.title}</h3>
                <p className="mt-1.5 text-[13px] text-zinc-400 leading-relaxed">{step.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* RELATED FEATURES */}
      {related.length > 0 ? (
        <section className="px-4 sm:px-6 pb-16 sm:pb-24">
          <div className="max-w-5xl mx-auto">
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-zinc-500">
                  Connected Workflow
                </p>
                <h2 className="mt-2 text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-white">
                  Works smoothly with the rest of CLIPPER
                </h2>
              </div>
              <Link
                href="/studio"
                className="hidden sm:inline-flex items-center gap-1.5 text-[13px] text-zinc-300 hover:text-white"
              >
                Open Studio <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            <div className="mt-6 grid sm:grid-cols-3 gap-4">
              {related.map((item) => (
                <Link
                  key={item.slug}
                  href={'/features/' + item.slug}
                  className="group rounded-[20px] border border-white/[0.08] bg-[#0e0e10] p-5 hover:border-white/[0.2] transition-colors flex flex-col justify-between"
                >
                  <div>
                    <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-500">
                      {item.name}
                    </p>
                    <h3 className="mt-2 text-[16px] font-semibold text-white group-hover:text-lime-300 transition-colors">
                      {item.tagline}
                    </h3>
                    <p className="mt-1.5 text-[13px] text-zinc-400 leading-relaxed">{item.body}</p>
                  </div>
                  <span className="mt-4 inline-flex items-center gap-1 text-[12px] font-medium text-zinc-300 group-hover:text-white">
                    Explore {item.name} <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* FAQ */}
      <section className="px-4 sm:px-6 pb-16 sm:pb-24">
        <div className="max-w-3xl mx-auto">
          <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-zinc-500 text-center">
            Frequently Asked Questions
          </p>
          <h2 className="mt-2 text-2xl sm:text-4xl font-semibold tracking-[-0.03em] text-white text-center">
            Got questions about {config.name}?
          </h2>
          <FaqList items={config.faqs} />
        </div>
      </section>

      {/* CLOSING CTA */}
      <section className="px-4 sm:px-6 pb-20">
        <div className="max-w-5xl mx-auto rounded-[28px] border border-white/[0.1] bg-[#0e0e10] p-8 sm:p-12 text-center relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-60"
            style={{
              background:
                'radial-gradient(60% 70% at 50% 100%, rgba(163, 230, 53, 0.14), rgba(0, 0, 0, 0) 70%)',
            }}
          />
          <div className="relative">
            <h2 className="text-3xl sm:text-4xl font-semibold tracking-[-0.03em] text-white">
              {config.closingHeadline}
            </h2>
            <p className="mt-3 text-[15px] text-zinc-400 max-w-xl mx-auto">{config.closingBody}</p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Link
                href={config.closingCtaHref}
                className="rounded-full bg-white text-black text-[14px] font-semibold px-6 py-2.5 hover:bg-zinc-200 transition-colors"
              >
                {config.closingCtaLabel}
              </Link>
              <Link
                href="/pricing"
                className="rounded-full border border-white/15 bg-white/[0.04] text-white text-[14px] font-medium px-6 py-2.5 hover:bg-white/[0.1] transition-colors"
              >
                View local plans
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PageShell>
  );
}
