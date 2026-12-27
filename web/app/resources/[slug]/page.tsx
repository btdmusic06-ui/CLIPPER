import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageShell } from '../../components/PageShell';
import { RESOURCES } from '../../lib/catalog';
import {
  BlogView,
  ChangelogView,
  CustomerStoriesView,
  HelpCenterView,
  LearningCenterView,
} from '../../components/resources/ResourceViews';
import { buildPublicMetadata } from '../../../lib/seo';

const META: Record<string, { title: string; description: string }> = {
  'customer-stories': {
    title: 'Customer Stories & Workflow Blueprints',
    description: 'Reproducible local CLIPEX workflows across Creators, Agencies, Podcasters, E-commerce, Real estate, and Church.',
  },
  blog: {
    title: 'Engineering Blog',
    description: 'Technical guides on Faster-Whisper, libass captions, OpenCV active-speaker reframing, FCPXML 1.9, and local FFmpeg polish.',
  },
  'learning-center': {
    title: 'Learning Center',
    description: 'Step-by-step video walkthroughs and quickstart checklists for CLIPEX Studio.',
  },
  'help-center': {
    title: 'Help Center',
    description: 'Searchable documentation for local setup, Studio Editor, Reframe, Brand Kit, Export to XML, API/MCP readiness, and troubleshooting.',
  },
  changelog: {
    title: 'Product Changelog',
    description: 'Transparent timeline of live CLIPEX releases and upcoming roadmap work.',
  },
};

export function generateStaticParams() {
  return RESOURCES.map((r) => ({ slug: r.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const info = META[slug];
  if (!info) return { title: 'Resources' };
  return buildPublicMetadata({
    title: info.title,
    description: info.description,
    path: `/resources/${slug}`,
  });
}

export default async function ResourcePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const resource = RESOURCES.find((r) => r.slug === slug);
  if (!resource) notFound();

  return (
    <PageShell tone="editorial">
      <div className="max-w-7xl mx-auto px-6 py-16">
        {slug === 'customer-stories' ? <CustomerStoriesView /> : null}
        {slug === 'blog' ? <BlogView /> : null}
        {slug === 'learning-center' ? <LearningCenterView /> : null}
        {slug === 'help-center' ? <HelpCenterView /> : null}
        {slug === 'changelog' ? <ChangelogView /> : null}
      </div>
    </PageShell>
  );
}
