import type { Metadata } from 'next';
import { getFeatureConfig } from '../lib/featureConfigs';
import { FeaturePageView } from '../components/features/FeaturePageView';

const config = getFeatureConfig('ai-producer')!;

export const metadata: Metadata = {
  title: 'AI Producer — CLIPPER',
  description: config.subtitle,
};

export default function AiProducerPage() {
  return <FeaturePageView config={config} />;
}
