import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SOLUTIONS } from '../../lib/catalog';
import { getSolutionConfig } from '../../lib/solutionConfigs';
import { SolutionPageView } from '../../components/solutions/SolutionPageView';

export function generateStaticParams() {
  return SOLUTIONS.map((s) => ({ slug: s.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const config = getSolutionConfig(slug);
  if (!config) return { title: 'Solutions — CLIPPER' };
  return {
    title: 'CLIPPER for ' + config.name + ' — CLIPPER',
    description: config.subtitle,
  };
}

export default async function SolutionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const config = getSolutionConfig(slug);
  if (!config) notFound();
  return <SolutionPageView config={config} />;
}
