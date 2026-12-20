import { Sparkles } from 'lucide-react';
import { ActionFeatureStrip } from './components/ActionFeatureStrip';
import { EditorPreview } from './components/EditorPreview';
import { FaqList } from './components/FaqList';
import { HeroImport } from './components/HeroImport';
import { HomeHero } from './components/HomeHero';
import { PartnerResultsSection } from './components/PartnerResultsSection';
import { Reveal } from './components/Reveal';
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
    <div className="min-h-screen bg-black text-[#f7f7f8] overflow-x-clip">
      <SiteHeader />

      <main>
        <HomeHero />

        {/* Subtle local engine trust strip */}
        <div className="border-t border-white/[0.06] py-8 px-4 sm:px-6 text-center">
          <p className="text-xs font-medium text-zinc-500">
            Powered by production local media engines
          </p>
          <div className="mt-4 max-w-4xl mx-auto flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5 text-xs sm:text-[13px] font-mono text-zinc-400">
            {ENGINE_TRUST_PILLS.map((name) => (
              <span key={name} className="whitespace-nowrap opacity-80 hover:opacity-100 transition-opacity">
                {name}
              </span>
            ))}
          </div>
        </div>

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

        <section id="editor" className="scroll-mt-24 py-20 sm:py-28 border-t border-white/[0.06]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6">
            <Reveal>
              <div className="text-center max-w-2xl mx-auto">
                <p className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.2em] text-zinc-400">
                  <Sparkles className="h-3.5 w-3.5 text-lime-400" />
                  AI Editor
                </p>
                <h2 className="mt-3 text-3xl sm:text-4xl lg:text-[46px] font-bold tracking-[-0.03em] text-white">
                  AI that edits with you, not just for you
                </h2>
                <p className="mt-3 text-sm sm:text-[15px] text-zinc-400">
                  Take full editing control with transcript editing, reframing, B-roll, and timeline cuts — or let CLIPPER handle the first pass.
                </p>
              </div>
            </Reveal>
            <Reveal delay={0.06}>
              <EditorPreview />
            </Reveal>
          </div>
        </section>

        <TeamsBentoSection />

        <PartnerResultsSection />

        <section id="faq" className="scroll-mt-24 py-20 sm:py-28 border-t border-white/[0.06]">
          <div className="max-w-3xl mx-auto px-4 sm:px-6">
            <Reveal>
              <h2 className="text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-center text-white">
                Got questions?
              </h2>
              <FaqList />
            </Reveal>
          </div>
        </section>

        {/* Closing Glow CTA Banner */}
        <section className="pb-20 px-4 sm:px-6">
          <Reveal>
            <div className="max-w-5xl mx-auto clipper-cta-glow rounded-[28px] border border-white/[0.1] px-6 py-14 sm:px-12 sm:py-20 text-center shadow-[0_30px_90px_rgba(0,0,0,0.75)]">
              <h2 className="text-3xl sm:text-4xl lg:text-[44px] font-bold tracking-[-0.03em] text-white">
                Get started with CLIPPER
              </h2>
              <p className="mt-3 text-sm sm:text-[15px] text-zinc-300 max-w-lg mx-auto">
                Drop a raw video link or local MP4 file to start clipping in seconds.
              </p>
              <HeroImport />
            </div>
          </Reveal>
        </section>
      </main>

      <StickyImportBar />
      <SiteFooter />
    </div>
  );
}
