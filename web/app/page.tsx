import type { Metadata } from 'next';
import { ActionFeatureStrip } from './components/ActionFeatureStrip';
import { EditorPreview } from './components/EditorPreview';
import { FaqList, type FaqItem } from './components/FaqList';
import { HeroImport } from './components/HeroImport';
import { PlatformDownloadStrip } from './components/PwaInstallCard';
import { WEB_STUDIO_ENABLED } from './lib/studioAccess';
import { HomeHero } from './components/HomeHero';
import { MotionReveal } from './components/MotionReveal';
import { PartnerResultsSection } from './components/PartnerResultsSection';
import { PlatformMarqueeStrip } from './components/PlatformMarqueeStrip';
import { ScrollFocusQuote } from './components/ScrollFocusQuote';
import { SiteFooter } from './components/SiteFooter';
import { SiteHeader } from './components/SiteHeader';
import { StickyWorkflowSection } from './components/StickyWorkflowSection';
import { TeamsBentoSection } from './components/TeamsBentoSection';
import { VideoShowcaseCarousel } from './components/VideoShowcaseCarousel';
import styles from './components/homepage-motion.module.css';
import { DEFAULT_DESCRIPTION, DEFAULT_OG_IMAGE, DEFAULT_TITLE, SITE_NAME, SITE_ORIGIN, serializeJsonLd } from '../lib/seo';

export const metadata: Metadata = {
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    siteName: SITE_NAME,
    locale: 'en_US',
    url: '/',
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    images: [DEFAULT_OG_IMAGE],
  },
  twitter: {
    card: 'summary_large_image',
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    images: [DEFAULT_OG_IMAGE.url],
  },
};

const HOME_FAQS: FaqItem[] = [
  {
    q: 'Where does CLIPEX process my footage?',
    a: 'The desktop studio processes footage on your own Windows PC. After the first internet setup, local editing and exports work without a public processing server. Online features and initial model downloads require a connection.' + (WEB_STUDIO_ENABLED ? ' Browser processing requires a reachable engine.' : ' Public browser and mobile editing are not available for now.'),
  },
  {
    q: 'Can I change the clips after AI picks them?',
    a: 'Yes. Open a clip in the editor to trim it, adjust the framing, edit captions, or apply a brand kit before you export.',
  },
  {
    q: 'What files can I export?',
    a: 'Export MP4 clips, download a batch as a ZIP, or export an FCPXML timeline for Premiere Pro or DaVinci Resolve.',
  },
  {
    q: 'Does the calendar publish to social platforms?',
    a: 'The calendar saves your planned platform, caption, and posting time. You publish the exported clip on the platform itself.',
  },
  {
    q: 'How large can my source video be?',
    a: 'The default import limit is 4 GiB. You can raise it in the local engine settings if your machine has enough storage.',
  },
];

const HOME_STRUCTURED_DATA = serializeJsonLd({
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${SITE_ORIGIN}/#organization`,
      name: SITE_NAME,
      url: SITE_ORIGIN,
      logo: `${SITE_ORIGIN}/brand/clipper-new-logo.png`,
      sameAs: [
        'https://github.com/btdmusic06-ui/CLIPPER',
        'https://github.com/btdmusic06-ui/CLIPPER-download',
      ],
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE_ORIGIN}/#website`,
      name: SITE_NAME,
      url: SITE_ORIGIN,
      description: DEFAULT_DESCRIPTION,
      publisher: { '@id': `${SITE_ORIGIN}/#organization` },
    },
    {
      '@type': 'FAQPage',
      mainEntity: HOME_FAQS.map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.a,
        },
      })),
    },
  ],
});

export default function HomePage() {
  return (
    <div className="site-ui relative min-h-screen overflow-x-clip bg-[#07080d] text-white">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: HOME_STRUCTURED_DATA }} />
      <link rel="preload" href="/fonts/Archivo-Variable.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      <SiteHeader />
      <main className="marketing-main home-marketing relative z-0">
        <HomeHero />
        <div data-story="platform-strip"><PlatformMarqueeStrip /></div>
        <div data-story="gallery"><VideoShowcaseCarousel /></div>
        <ActionFeatureStrip />

        <div data-story="creator-quote">
          <ScrollFocusQuote
            avatarSrc="/media/creator-business-poster.jpg"
            eyebrow="Marcus Vance"
            subtitle="Host of Creator Systems Podcast"
            lines={[
              'It used to take days to cut every clip.',
              'Now it takes us minutes',
              'right on our own machine.',
            ]}
            ctaLabel={WEB_STUDIO_ENABLED ? 'Start for free' : 'Get Desktop Studio'}
            ctaHref="/studio"
          />
        </div>
        <div data-story="workflow"><StickyWorkflowSection /></div>
        <div data-story="export-quote">
          <ScrollFocusQuote
            avatarSrc="/media/creator-female-poster.jpg"
            eyebrow="Elena Rostova"
            subtitle="Creative Director, Signal Media"
            lines={[
              'Export 1080p, 1440p QHD, and 4K UHD',
              'with zero cloud upload wait —',
              'ready to post everywhere.',
            ]}
            ctaLabel="Compare plans"
            ctaHref="/pricing"
          />
        </div>

        <section id="editor" data-story="editor" className="scroll-mt-24">
          <div className="story-inner">
            <MotionReveal>
              <div className="story-heading story-heading-left">
                <p className="story-kicker">Transcript and timeline editor</p>
                <h2>Start with a rough cut. Finish it your way.</h2>
                <p>Trim from the transcript, reframe the speaker, and add captions or B-roll. You decide what makes the final cut.</p>
              </div>
            </MotionReveal>
            <MotionReveal delayMs={100}>
              <EditorPreview />
            </MotionReveal>
          </div>
        </section>

        <div data-story="teams"><TeamsBentoSection /></div>
        <div data-story="partners"><PartnerResultsSection /></div>

        <section id="faq" data-story="faq" className="scroll-mt-24">
          <div className="story-inner faq-layout">
            <MotionReveal>
              <div className="story-heading story-heading-left">
                <p className="story-kicker">CLIPEX FAQ</p>
                <h2>Before your first edit.</h2>
                <p>What runs on your PC, what you can export, and how to get a finished clip onto your feed.</p>
              </div>
            </MotionReveal>
            <MotionReveal delayMs={100}>
              <FaqList items={HOME_FAQS} />
            </MotionReveal>
          </div>
        </section>

        <section data-story="closing">
          <div className="story-inner">
            <MotionReveal>
              <div className="story-closing-panel">
                <div className={styles.closingOrbit} aria-hidden="true">
                  <div className="h-20 w-20 iridescent-orb" />
                </div>
                <div className="story-heading">
                  <h2>Ready to make your first cut?</h2>
                  <p>{WEB_STUDIO_ENABLED ? 'Download CLIPEX for Windows, iPhone, or Android - or open Studio right in your browser.' : 'Download free CLIPEX Desktop for Windows 10 or 11 and edit on your PC.'}</p>
                </div>
                <div className="mt-8"><HeroImport compact /></div>
                {WEB_STUDIO_ENABLED && <PlatformDownloadStrip />}
                <figure id="open-on-phone" tabIndex={-1} aria-labelledby="phone-qr-title" className="mx-auto mt-8 flex w-full max-w-[35rem] scroll-mt-24 flex-col items-center gap-4 rounded-2xl border border-sky-200/20 bg-[#111724] p-4 text-left sm:flex-row sm:gap-6 sm:p-5">
                  <img
                    src="/brand/clipex-site-qr.png"
                    alt="QR code for https://clipper.chaseros.eu/"
                    width={330}
                    height={330}
                    className="block h-[165px] w-[165px] shrink-0 bg-white [image-rendering:pixelated]"
                    decoding="async"
                  />
                  <figcaption className="min-w-0 text-center sm:text-left">
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-widest text-sky-200">Visit the website on mobile</p>
                    <h3 id="phone-qr-title" className="text-xl font-semibold leading-tight text-white">Scan to visit the CLIPEX website</h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-300">Point your phone camera at the QR code to visit our website. {WEB_STUDIO_ENABLED ? 'CLIPEX opens in your browser.' : 'Video editing is supported on Windows Desktop.'}</p>
                    <a href="https://clipper.chaseros.eu/" className="mt-3 inline-flex min-h-11 max-w-full items-center rounded-md text-sm font-semibold text-sky-200 underline decoration-sky-300/60 underline-offset-4 [overflow-wrap:anywhere] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-300">
                      https://clipper.chaseros.eu/
                    </a>
                  </figcaption>
                </figure>
              </div>
            </MotionReveal>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
