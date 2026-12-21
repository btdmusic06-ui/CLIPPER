import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { SOLUTIONS } from '../../lib/catalog';
import type { SolutionConfig } from '../../lib/solutionTypes';
import { PageShell } from '../PageShell';
import { ToolImport } from '../ToolImport';
import { FaqList } from '../FaqList';
import { FeatureVideo } from '../features/FeatureVideo';
import {
  AdvertisersShowcase,
  AgenciesShowcase,
  ChurchShowcase,
  CreatorsShowcase,
  EcommerceShowcase,
  LivestreamersShowcase,
  MarketersShowcase,
  MediaShowcase,
  PodcastersShowcase,
  RealEstateShowcase,
} from './SolutionShowcases';

function AudienceShowcase({ slug }: { slug: string }) {
  switch (slug) {
    case 'creators':
      return <CreatorsShowcase />;
    case 'media':
      return <MediaShowcase />;
    case 'marketers':
      return <MarketersShowcase />;
    case 'podcasters':
      return <PodcastersShowcase />;
    case 'agencies':
      return <AgenciesShowcase />;
    case 'livestreamers':
      return <LivestreamersShowcase />;
    case 'advertisers':
      return <AdvertisersShowcase />;
    case 'church':
      return <ChurchShowcase />;
    case 'ecommerce':
      return <EcommerceShowcase />;
    case 'real-estate':
      return <RealEstateShowcase />;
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

export function SolutionPageView({ config }: { config: SolutionConfig }) {
  const related = config.relatedSlugs
    .map((s) => SOLUTIONS.find((x) => x.slug === s))
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  return (
    <PageShell tone="creator">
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
        <div className="relative max-w-5xl mx-auto grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 text-center lg:text-left">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1 text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-300">
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
              {config.eyebrow}
            </span>
            <h1 className="mt-5 text-4xl sm:text-5xl lg:text-[54px] font-semibold tracking-[-0.035em] leading-[1.06] text-white">
              <span className="text-zinc-400">{config.headlineLead} </span>
              <span className="text-white">{config.headlineAccent}</span>
            </h1>
            <p className="mt-5 text-[15px] sm:text-[16px] text-zinc-400 max-w-xl mx-auto lg:mx-0 leading-relaxed">
              {config.subtitle}
            </p>
            <div className="mt-7 max-w-lg mx-auto lg:mx-0">
              <ToolImport tool={config.ctaTool} mode={config.ctaMode} label={config.ctaLabel} />
              <p className="mt-2.5 text-[12px] text-zinc-500">
                Runs on your local FastAPI engine (port 8000) · Zero cloud footage upload
              </p>
            </div>
          </div>

          <div className="lg:col-span-5 flex justify-center">
            <FeatureVideo
              media={config.heroMedia}
              aspect={config.heroVertical ? 'vertical' : 'video'}
              caption={config.heroCaption}
              captionStyle="karaoke"
              label={config.name}
              specBadge={config.heroVertical ? '9:16 · Local Render' : '16:9 · Local Engine'}
              className={
                'rounded-[22px] border border-white/[0.12] shadow-[0_24px_70px_rgba(0,0,0,0.75)] ' +
                (config.heroVertical ? 'w-[240px] sm:w-[260px]' : 'w-full')
              }
            />
          </div>
        </div>
      </section>

      {/* TAILORED INTERACTIVE SHOWCASE */}
      <section className="px-4 sm:px-6 pb-16 sm:pb-24">
        <AudienceShowcase slug={config.slug} />
      </section>


      {/* INPUT -> ENGINE -> EXPORT PIPELINE DETAIL */}
      <section className="px-4 sm:px-6 pb-16 sm:pb-20">
        <div className="max-w-5xl mx-auto grid md:grid-cols-3 gap-4">
          <div className="rounded-[20px] border border-white/[0.13] bg-[#0B0B0F] p-5">
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-cyan-300">01 · What goes in</p>
            <h3 className="mt-2 text-[15px] font-semibold text-white">Local masters or public links</h3>
            <p className="mt-1.5 text-[13px] text-zinc-400 leading-relaxed">
              MP4, MOV, MKV, or WebM uploads (4 GiB default via <code className="text-zinc-200">CLIPPER_MAX_UPLOAD_MB</code>) or clean URLs via <code className="text-zinc-200">yt-dlp</code> with SSRF guard.
            </p>
          </div>
          <div className="rounded-[20px] border border-white/[0.13] bg-[#0B0B0F] p-5">
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-cyan-300">02 · What CLIPPER runs</p>
            <h3 className="mt-2 text-[15px] font-semibold text-white">Private local AI &amp; FFmpeg stack</h3>
            <p className="mt-1.5 text-[13px] text-zinc-400 leading-relaxed">
              Faster-Whisper word timestamps, lexical/Ollama ranking, OpenCV active-speaker crop, <code className="text-zinc-200">afftdn</code> + −14 LUFS audio, and <code className="text-zinc-200">libass</code> captions.
            </p>
          </div>
          <div className="rounded-[20px] border border-white/[0.13] bg-[#0B0B0F] p-5">
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-cyan-300">03 · What you export</p>
            <h3 className="mt-2 text-[15px] font-semibold text-white">MP4, batch ZIP &amp; FCPXML 1.9</h3>
            <p className="mt-1.5 text-[13px] text-zinc-400 leading-relaxed">
              720p–4K MP4s (NVENC/libx264), immutable SQLite revisions, batch ZIPs, NLE-ready FCPXML timelines, and local <code className="text-zinc-200">ready_manual</code> calendar plans.
            </p>
          </div>
        </div>
      </section>

      {/* ASYMMETRIC BENTO GRID */}
      <section className="px-4 sm:px-6 pb-16 sm:pb-24">
        <div className="max-w-5xl mx-auto">
          <div className="max-w-2xl">
            <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-zinc-500">{config.bentoEyebrow}</p>
            <h2 className="mt-2 text-2xl sm:text-4xl font-semibold tracking-[-0.03em] text-white leading-tight">
              {config.bentoTitle}
            </h2>
            <p className="mt-3 text-[14px] sm:text-[15px] text-zinc-400 leading-relaxed">{config.bentoSubtitle}</p>
          </div>

          <div className="mt-8 grid grid-cols-1 md:grid-cols-12 gap-4">
            {config.bentoCards.map((card) => (
              <div
                key={card.title}
                className={[
                  'rounded-[22px] border border-white/[0.13] bg-[#0B0B0F] p-5 sm:p-6 flex flex-col justify-between gap-4 hover:border-white/[0.16] transition-colors',
                  SPAN_MAP[card.span] || 'md:col-span-6',
                ].join(' ')}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono uppercase tracking-[0.15em] text-zinc-500">{card.eyebrow}</span>
                    <span
                      className={[
                        'rounded-full px-2.5 py-0.5 text-[10px] font-mono uppercase border',
                        card.badge === 'Live'
                          ? 'border-cyan-400/30 bg-cyan-400/10 text-cyan-300'
                          : 'border-white/15 bg-white/[0.05] text-zinc-400',
                      ].join(' ')}
                    >
                      {card.badge}
                    </span>
                  </div>
                  <h3 className="mt-2.5 text-[18px] sm:text-[20px] font-semibold tracking-[-0.02em] text-white">
                    {card.title}
                  </h3>
                  <p className="mt-2 text-[13px] sm:text-[14px] text-zinc-400 leading-relaxed">{card.body}</p>
                </div>

                {card.media ? (
                  <FeatureVideo
                    media={card.media}
                    aspect={card.vertical ? 'vertical' : 'video'}
                    caption={card.caption}
                    className={
                      'rounded-xl border border-white/[0.13] ' +
                      (card.vertical ? 'max-h-[280px] w-[165px] mx-auto' : 'w-full')
                    }
                  />
                ) : null}

                {card.featureHref ? (
                  <Link
                    href={card.featureHref}
                    className="inline-flex items-center gap-1 text-[12px] font-medium text-zinc-300 hover:text-white"
                  >
                    {card.featureLabel || 'Explore feature'} <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* WORKFLOW STEPS */}
      <section className="px-4 sm:px-6 pb-16 sm:pb-24">
        <div className="max-w-5xl mx-auto">
          <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-zinc-500">End-to-End Local Workflow</p>
          <h2 className="mt-2 text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-white">{config.stepsTitle}</h2>
          <div className="mt-6 grid md:grid-cols-4 gap-3">
            {config.steps.map((step, i) => (
              <div key={step.title} className="rounded-[20px] border border-white/[0.13] bg-[#0B0B0F] p-5">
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

      {/* RELATED SOLUTIONS */}
      {related.length > 0 ? (
        <section className="px-4 sm:px-6 pb-16 sm:pb-24">
          <div className="max-w-5xl mx-auto">
            <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-zinc-500">More Solutions</p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-white">
              See how other teams use CLIPPER
            </h2>
            <div className="mt-6 grid sm:grid-cols-3 gap-4">
              {related.map((s) => (
                <Link
                  key={s.slug}
                  href={'/solutions/' + s.slug}
                  className="group rounded-[20px] border border-white/[0.13] bg-[#0B0B0F] p-5 hover:border-white/[0.2] transition-colors flex flex-col justify-between"
                >
                  <div>
                    <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-500">{s.name}</p>
                    <h3 className="mt-2 text-[16px] font-semibold text-white group-hover:text-cyan-300 transition-colors">
                      {s.tagline}
                    </h3>
                  </div>
                  <span className="mt-4 inline-flex items-center gap-1 text-[12px] font-medium text-zinc-300 group-hover:text-white">
                    CLIPPER for {s.name} <ArrowRight className="w-3.5 h-3.5" />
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
            Questions from {config.name.toLowerCase()}
          </h2>
          <FaqList items={config.faqs} />
        </div>
      </section>

      {/* CLOSING CTA */}
      <section className="px-4 sm:px-6 pb-20">
        <div className="max-w-5xl mx-auto rounded-[28px] border border-white/[0.1] bg-[#0B0B0F] p-8 sm:p-12 text-center relative overflow-hidden">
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
