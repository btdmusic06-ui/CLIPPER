import type { Metadata } from 'next';
import './studio.css';

export const metadata: Metadata = {
  title: { absolute: 'CLIPEX Studio' },
  description: 'Local CLIPEX Studio in the browser. Sign in to import footage, edit clips, and export MP4s.',
  robots: { index: false, follow: true },
};

export default function StudioLayout({ children }: { children: React.ReactNode }) {
  return children;
}
