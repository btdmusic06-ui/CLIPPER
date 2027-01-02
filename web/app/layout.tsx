import type { Metadata, Viewport } from 'next';
import './globals.css';
import './marketing.css';
import { AuthProvider } from './components/AuthProvider';
import { CookieConsent } from './components/CookieConsent';
import { PwaRegister } from './components/PwaRegister';
import { WEB_STUDIO_ENABLED } from './lib/studioAccess';
import { WebLanguageProvider } from './components/WebLanguageProvider';
import { DEFAULT_DESCRIPTION, DEFAULT_OG_IMAGE, DEFAULT_TITLE, SITE_NAME, SITE_ORIGIN } from '../lib/seo';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#050505',
};

const googleVerification = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION?.trim();

export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  applicationName: SITE_NAME,
  title: {
    default: DEFAULT_TITLE,
    template: '%s | CLIPEX',
  },
  description: DEFAULT_DESCRIPTION,
  keywords: [
    'CLIPEX',
    'AI video clipping studio',
    'Windows video clipper',
    'free AI video editor',
    'YouTube Shorts maker',
    'TikTok clip maker',
    'Instagram Reels editor',
    'Faster-Whisper captions',
    'active-speaker reframing',
    '4K video export',
    'FCPXML export',
  ],
  openGraph: {
    type: 'website',
    siteName: SITE_NAME,
    url: '/',
    locale: 'en_US',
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
  verification: googleVerification ? { google: googleVerification } : undefined,
  manifest: WEB_STUDIO_ENABLED ? '/brand/site.webmanifest' : undefined,
  appleWebApp: WEB_STUDIO_ENABLED ? {
    capable: true,
    title: 'CLIPEX',
    statusBarStyle: 'black-translucent',
  } : undefined,
  icons: {
    icon: [
      { url: '/brand/favicon.ico' },
      { url: '/brand/favicon-32.png', sizes: '32x32', type: 'image/png' },
    ],
    apple: '/brand/apple-touch-icon.png',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="bg-[#050505] text-white antialiased selection:bg-cyan-400/25 selection:text-white">
        <aside role="status" aria-label="Xclip maintenance announcement" className="relative z-10 border-b border-amber-300/25 bg-[#201b12] px-4 py-3 text-center text-sm leading-relaxed text-amber-100 sm:px-6">
          <strong className="font-semibold text-amber-200">Xclip is updating.</strong>{' '}
          The app is temporarily unavailable while we prepare a major update. Thank you for your patience.
        </aside>
        <AuthProvider>{children}</AuthProvider>
        <WebLanguageProvider />
        {WEB_STUDIO_ENABLED && <PwaRegister />}
        <CookieConsent />
      </body>
    </html>
  );
}
