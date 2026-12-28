import type { Metadata } from 'next';
import { PageShell } from '../components/PageShell';
import { CreatorStudio } from './CreatorStudio';

export const metadata: Metadata = {
  title: 'AI Creator',
  description: 'Generate stickman YouTube Shorts on the free local tier, preview keyframes, and schedule uploads.',
  robots: { index: false, follow: false },
};

export default function CreatePage() {
  return (
    <PageShell>
      <CreatorStudio />
    </PageShell>
  );
}
