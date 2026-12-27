import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SOLUTIONS } from '../../lib/catalog';
import { getSolutionConfig } from '../../lib/solutionConfigs';
import { SolutionPageView } from '../../components/solutions/SolutionPageView';
import { buildPublicMetadata } from '../../../lib/seo';

export function generateStaticParams() {
  return SOLUTIONS.map((s) => ({ slug: s.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const config = getSolutionConfig(slug);
  if (!config) return { title: 'Solutions' };
  return buildPublicMetadata({
    title: `AI Video Clipping for ${config.name}`,
    description: config.subtitle,
    path: `/solutions/${slug}`,
  });
}

export default async function SolutionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const config = getSolutionConfig(slug);
  if (!config) notFound();
  return <SolutionPageView config={config} />;
}
