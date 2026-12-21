import type { Metadata, Viewport } from 'next';
import './globals.css';
import './marketing.css';
import { AuthProvider } from './components/AuthProvider';
import { CookieConsent } from './components/CookieConsent';
import { PwaRegister } from './components/PwaRegister';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#050505',
};

export const metadata: Metadata = {
  title: 'CLIPPER — AI video clipping studio for Windows',
  description: 'Local AI video studio. Import footage, score clips, caption, reframe, and export MP4s on your PC.',
  manifest: '/brand/site.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'CLIPPER',
    statusBarStyle: 'black-translucent',
  },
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
        <AuthProvider>{children}</AuthProvider>
        <PwaRegister />
        <CookieConsent />
      </body>
    </html>
  );
}
