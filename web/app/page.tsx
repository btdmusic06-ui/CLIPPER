import { Sparkles } from 'lucide-react';
import { ActionFeatureStrip } from './components/ActionFeatureStrip';
import { EditorPreview } from './components/EditorPreview';
import { FaqList } from './components/FaqList';
import { HeroImport } from './components/HeroImport';
import { HomeHero } from './components/HomeHero';
import { AmbientHalo, MotionReveal } from './components/MotionReveal';
import { PartnerResultsSection } from './components/PartnerResultsSection';
import { ScrollFocusQuote } from './components/ScrollFocusQuote';
import { SiteFooter } from './components/SiteFooter';
import { SiteHeader } from './components/SiteHeader';
import { StickyImportBar } from './components/StickyImportBar';
import { StickyWorkflowSection } from './components/StickyWorkflowSection';
import { TeamsBentoSection } from './components/TeamsBentoSection';
import { VideoShowcaseCarousel } from './components/VideoShowcaseCarousel';

const ENGINE_TRUST_PILLS = [
  'Faster-Whisper',
  'FFmpeg + libass',
  'NVENC 4K GPU',
  'OpenCV Reframe',
  'InsightFace',
  'FCPXML 1.9',
  '8-Tool MCP',
  'SQLite Local',
];

export default function HomePage() {
  return (
    <div className="relative min-h-screen bg-[#050505] text-white overflow-x-clip">
      <SiteHeader />

      <main className="relative z-0">
        <HomeHero />

        {/* Subtle local engine trust strip */}
        <section className="relative border-t border-white/[0.1] py-10 px-4 sm:px-6 text-center">
          <MotionReveal>
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#9A9AA6]">
              Powered by production local media engines
            </p>
            <div className="mt-4 max-w-4xl mx-auto flex flex-wrap items-center justify-center gap-2.5">
              {ENGINE_TRUST_PILLS.map((name) => (
                <span
                  key={name}
                  className="whitespace-nowrap rounded-full border border-white/[0.12] bg-white/[0.04] px-3.5 py-1.5 text-[11.5px] font-mono text-zinc-300 backdrop-blur-md transition-colors duration-300 hover:border-sky-400/40 hover:text-white"
                >
                  {name}
                </span>
              ))}
            </div>
          </MotionReveal>
        </section>

        <VideoShowcaseCarousel />

        <ActionFeatureStrip />

        <ScrollFocusQuote
          avatarSrc="/media/creator-business-poster.jpg"
          eyebrow="Marcus Vance"
          subtitle="Host of Creator Systems Podcast"
          lines={[
            'It used to take days to cut every clip.',
            'Now it takes us minutes',
            'right on our own machine.',
          ]}
          ctaLabel="Start for free"
          ctaHref="/studio"
        />

        <StickyWorkflowSection />

        <ScrollFocusQuote
          avatarSrc="/media/creator-female-poster.jpg"
          eyebrow="Elena Rostova"
          subtitle="Creative Director, Signal Media"
          lines={[
            'Export 1080p, 1440p QHD, and 4K UHD',
            'with zero cloud upload wait —',
            'ready to post everywhere.',
          ]}
          ctaLabel="Explore Plans"
          ctaHref="/pricing"
        />

        {/* Section B: Fiery Orange AI Studio Showcase */}
        <section id="editor" className="relative scroll-mt-24 py-20 sm:py-28 border-t border-white/[0.1]">
          <AmbientHalo variant="studio" />
          <div className="max-w-5xl mx-auto px-4 sm:px-6">
            <MotionReveal>
              <div className="text-center max-w-2xl mx-auto">
                <p className="obsidian-pill-badge border-orange-400/35 bg-orange-500/12 text-orange-100">
                  <Sparkles className="h-3.5 w-3.5 text-[#FF9A3C]" />
                  AI Editor
                </p>
                <h2 className="mt-4 text-3xl sm:text-4xl lg:text-[48px] font-bold tracking-[-0.035em] leading-[1.06] text-white">
                  AI that edits with you, not just for you
                </h2>
                <p className="mt-3.5 text-sm sm:text-[15px] text-[#9A9AA6] leading-relaxed">
                  Take full editing control with transcript editing, reframing, B-roll, and timeline cuts — or let CLIPPER handle the first pass.
                </p>
              </div>
            </MotionReveal>
            <MotionReveal delayMs={100}>
              <EditorPreview />
            </MotionReveal>
          </div>
        </section>

        <TeamsBentoSection />

        <PartnerResultsSection />

        <section id="faq" className="scroll-mt-24 py-20 sm:py-28 border-t border-white/[0.1]">
          <div className="max-w-3xl mx-auto px-4 sm:px-6">
            <MotionReveal>
              <div className="text-center mb-10">
                <p className="obsidian-pill-badge">FAQ</p>
                <h2 className="mt-4 text-3xl sm:text-4xl font-bold tracking-[-0.035em] text-white">
                  Got questions? We&apos;ve got answers.
                </h2>
              </div>
            </MotionReveal>
            <MotionReveal delayMs={80}>
              <FaqList />
            </MotionReveal>
          </div>
        </section>

        {/* Section C: Iridescent Violet Final Stage CTA */}
        <section className="relative py-20 sm:py-28 px-4 sm:px-6 border-t border-white/[0.1]">
          <AmbientHalo variant="violet" />
          <div className="max-w-4xl mx-auto">
            <MotionReveal>
              <div className="stage-frame-violet">
                <div className="stage-inner-violet px-6 sm:px-12 py-12 sm:py-16 text-center">
                  <div className="mx-auto mb-6 h-20 w-20 iridescent-orb" aria-hidden="true" />
                  <p className="obsidian-pill-badge border-violet-400/35 bg-violet-500/12 text-violet-100">
                    Start Free Locally
                  </p>
                  <h2 className="mt-4 text-3xl sm:text-4xl lg:text-[46px] font-bold tracking-[-0.035em] leading-[1.06] text-white">
                    Clip faster. Post more. Own every file.
                  </h2>
                  <p className="mt-3.5 text-sm sm:text-[15px] text-white/70 max-w-xl mx-auto leading-relaxed">
                    Paste any YouTube, Twitch, or local media file — Whisper, NVENC, and FFmpeg run directly on your PC.
                  </p>
                  <div className="mt-8 max-w-xl mx-auto">
                    <HeroImport compact />
                  </div>
                </div>
              </div>
            </MotionReveal>
          </div>
        </section>
      </main>

      <StickyImportBar />
      <SiteFooter />
    </div>
  );
}
