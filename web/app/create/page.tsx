import type { Metadata } from 'next';
import { PageShell } from '../components/PageShell';
import { AiCreatorView } from '../components/create/AiCreatorView';
import { buildPublicMetadata } from '../../lib/seo';

export const metadata: Metadata = buildPublicMetadata({
  title: 'AI Creator — Stickman Shorts',
  description:
    'Generate a 20-second vertical Stickman Short on your own computer. Single shorts, 30-video batches, keyframe QA, and YouTube scheduling with no paid API keys required.',
  path: '/create',
});

export default function CreatePage() {
  return (
    <PageShell tone="product">
      <AiCreatorView />
    </PageShell>
  );
}
