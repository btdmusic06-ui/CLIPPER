import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageShell } from '../../components/PageShell';
import {
  HowItWorksView,
  PresetsView,
  ProducerApiView,
  ReferenceStyleView,
  RevisionsView,
} from '../../components/ai-producer/AiProducerSubViews';

const SLUGS = ['how-it-works', 'presets', 'revisions', 'reference-style', 'api'] as const;

const META: Record<string, { title: string; description: string }> = {
  'how-it-works': {
    title: 'How it works · AI Producer — CLIPPER',
    description: 'Inspect all 7 local FastAPI, Faster-Whisper, OpenCV, libass, and FFmpeg stages.',
  },
  presets: {
    title: 'Style presets · AI Producer — CLIPPER',
    description: '7 niche style presets with live JSON edit spec and direct Studio launch.',
  },
  revisions: {
    title: 'Revision loop · AI Producer — CLIPPER',
    description: 'Immutable SQLite revisions, Studio timeline edits, batch ZIP, and FCPXML 1.9 handoff.',
  },
  'reference-style': {
    title: 'Reference style · AI Producer — CLIPPER',
    description: 'Planned roadmap explainer for matching a reference video’s pacing and caption layout.',
  },
  api: {
    title: 'Producer API & MCP · AI Producer — CLIPPER',
    description: 'Live localhost auto_edit FastAPI endpoints plus planned /produce and clipper-mcp roadmap.',
  },
};

export function generateStaticParams() {
  return SLUGS.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  return META[slug] ?? { title: 'AI Producer — CLIPPER' };
}

export default async function AiProducerSubPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!SLUGS.includes(slug as (typeof SLUGS)[number])) notFound();

  return (
    <PageShell>
      <div className="max-w-7xl mx-auto px-6 py-16">
        {slug === 'how-it-works' ? <HowItWorksView /> : null}
        {slug === 'presets' ? <PresetsView /> : null}
        {slug === 'revisions' ? <RevisionsView /> : null}
        {slug === 'reference-style' ? <ReferenceStyleView /> : null}
        {slug === 'api' ? <ProducerApiView /> : null}
      </div>
    </PageShell>
  );
}
