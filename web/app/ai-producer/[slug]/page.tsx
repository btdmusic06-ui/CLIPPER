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
    description: 'See how CLIPPER turns raw footage into captioned, broadcast-ready clips in minutes.',
  },
  presets: {
    title: 'Style presets · AI Producer — CLIPPER',
    description: '7 creator style presets ready to apply and fine-tune directly inside CLIPPER Studio.',
  },
  revisions: {
    title: 'Revision loop · AI Producer — CLIPPER',
    description: 'Every edit saved as a clean revision with Studio timeline control, batch ZIP, and Premiere/Final Cut export.',
  },
  'reference-style': {
    title: 'Reference style · AI Producer — CLIPPER',
    description: 'Match the pacing, framing, and audio loudness of any reference video automatically.',
  },
  api: {
    title: 'Producer API & MCP · AI Producer — CLIPPER',
    description: 'Connect Claude, ChatGPT, and your workflow automations to CLIPPER.',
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
    <PageShell tone="product">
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
