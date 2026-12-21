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

const META: Record<string, { title: string; description: string }> = {
  'customer-stories': {
    title: 'Customer stories & workflow blueprints · CLIPPER',
    description: 'Reproducible local CLIPPER workflows across Creators, Agencies, Podcasters, E-commerce, Real estate, and Church.',
  },
  blog: {
    title: 'Blog · CLIPPER',
    description: 'Technical guides on Faster-Whisper, libass captions, OpenCV active-speaker reframing, FCPXML 1.9, and local FFmpeg polish.',
  },
  'learning-center': {
    title: 'Learning center · CLIPPER',
    description: 'Step-by-step video walkthroughs and quickstart checklists for CLIPPER Studio.',
  },
  'help-center': {
    title: 'Help center · CLIPPER',
    description: 'Searchable documentation for local setup, Studio Editor, Reframe, Brand Kit, Export to XML, API/MCP readiness, and troubleshooting.',
  },
  changelog: {
    title: 'Product changelog · CLIPPER',
    description: 'Transparent timeline of live CLIPPER v7 releases and upcoming roadmap work.',
  },
};

export function generateStaticParams() {
  return RESOURCES.map((r) => ({ slug: r.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const info = META[slug];
  if (!info) return { title: 'Resources · CLIPPER' };
  return info;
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
