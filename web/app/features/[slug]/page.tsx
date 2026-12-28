import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { FEATURES } from '../../lib/catalog';
import { getFeatureConfig } from '../../lib/featureConfigs';
import { FeaturePageView } from '../../components/features/FeaturePageView';
import { PageShell } from '../../components/PageShell';
import { AiProducerView } from '../../components/ai-producer/AiProducerView';
import { buildPublicMetadata } from '../../../lib/seo';

export function generateStaticParams() {
  return FEATURES.map((f) => ({ slug: f.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const config = getFeatureConfig(slug);
  if (!config) return { title: 'Features' };
  return buildPublicMetadata({
    title: config.name,
    description: config.subtitle,
    path: slug === 'ai-producer' ? '/ai-producer' : `/features/${slug}`,
  });
}

export default async function FeaturePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (slug === 'ai-producer') {
    return (
      <PageShell tone="product">
        <AiProducerView />
      </PageShell>
    );
  }
  const config = getFeatureConfig(slug);
  if (!config) notFound();
  return <FeaturePageView config={config} />;
}
