import type { Metadata } from 'next';
import { PageShell } from '../components/PageShell';
import { AiProducerView } from '../components/ai-producer/AiProducerView';

export const metadata: Metadata = {
  title: 'AI Producer — CLIPPER',
  description:
    'Raw footage in, publish-ready clips out. Local-first transcription, OpenCV active-speaker reframing, and libass captions on your own hardware.',
};

export default function AiProducerPage() {
  return (
    <PageShell tone="product">
      <AiProducerView />
    </PageShell>
  );
}
