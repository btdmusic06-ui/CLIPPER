import type { Metadata } from 'next';
import './studio.css';

export const metadata: Metadata = {
  title: 'Clippa Studio',
  description: 'Local Clippa Studio in the browser. Sign in to import footage, edit clips, and export MP4s.',
};

export default function StudioLayout({ children }: { children: React.ReactNode }) {
  return children;
}
