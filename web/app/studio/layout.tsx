import type { Metadata } from 'next';
import './studio.css';
import { WEB_STUDIO_ENABLED } from '../lib/studioAccess';

export const metadata: Metadata = {
  title: { absolute: 'CLIPEX Studio' },
  description: WEB_STUDIO_ENABLED
    ? 'Local CLIPEX Studio in the browser. Sign in to import footage, edit clips, and export MP4s.'
    : 'Edit and export with CLIPEX Desktop for Windows. Public browser and mobile editing are not available at present.',
  robots: { index: false, follow: true },
};

export default function StudioLayout({ children }: { children: React.ReactNode }) {
  return children;
}
