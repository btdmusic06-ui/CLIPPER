import type { Metadata } from 'next';
import { PageShell } from '../components/PageShell';
import { BusinessOverview } from '../components/business/BusinessOverview';

export const metadata: Metadata = {
  title: 'CLIPPER for Business · Local-First Video Pipeline',
  description:
    'Scale video output on your own hardware with Faster-Whisper, OpenCV active-speaker reframing, Brand Kit, FastAPI OpenAPI, and FCPXML 1.9 export.',
};

export default function BusinessPage() {
  return (
    <PageShell tone="business">
      <BusinessOverview />
    </PageShell>
  );
}
