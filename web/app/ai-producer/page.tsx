import type { Metadata } from 'next';
import { PageShell } from '../components/PageShell';
import { AiProducerView } from '../components/ai-producer/AiProducerView';
import { buildPublicMetadata } from '../../lib/seo';

export const metadata: Metadata = buildPublicMetadata({
  title: 'AI Producer — Automated Local Video Clipping',
  description:
    'Raw footage in, publish-ready clips out. Local-first transcription, OpenCV active-speaker reframing, and libass captions on your own hardware.',
  path: '/ai-producer',
});

export default function AiProducerPage() {
  return (
    <PageShell tone="product">
      <AiProducerView />
    </PageShell>
  );
}
