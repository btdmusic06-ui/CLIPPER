import type { Metadata } from 'next';
import { PageShell } from '../components/PageShell';
import { BusinessOverview } from '../components/business/BusinessOverview';
import { buildPublicMetadata } from '../../lib/seo';

export const metadata: Metadata = buildPublicMetadata({
  title: 'For Business · Local-First Video Pipeline',
  ogTitle: 'CLIPEX for Business · Local-First Video Pipeline',
  description:
    'Scale video output on your own hardware with Faster-Whisper, OpenCV active-speaker reframing, Brand Kit, FastAPI OpenAPI, and FCPXML 1.9 export.',
  path: '/business',
});

export default function BusinessPage() {
  return (
    <PageShell tone="business">
      <BusinessOverview />
    </PageShell>
  );
}
