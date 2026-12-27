import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageShell } from '../../components/PageShell';
import {
  BusinessApiView,
  BusinessCatalogSearchView,
  BusinessContactView,
  BusinessSecurityView,
  BusinessTeamsView,
} from '../../components/business/BusinessSubViews';

import { buildPublicMetadata } from '../../../lib/seo';

const SLUGS = ['api', 'catalog-search', 'teams', 'security', 'contact'] as const;

const META: Record<string, { title: string; description: string }> = {
  api: {
    title: 'Developer API · For Business',
    description: 'Live localhost FastAPI OpenAPI endpoints for ingest, clip scoring, rendering, and FCPXML 1.9 export.',
  },
  'catalog-search': {
    title: 'Catalog & Archive Search · For Business',
    description: 'Live SQLite FTS5 cross-project archive and transcript search via GET /api/catalog/search.',
  },
  teams: {
    title: 'Teams & Agencies · For Business',
    description: 'Live Teams (/api/teams), owner/admin/editor/viewer RBAC, audit logs, Brand Kit, and FCPXML 1.9 handoff.',
  },
  security: {
    title: 'Security & Local Control · For Business',
    description: '100% local execution, zero cloud media uploads, SSRF-guarded imports, and hashed SQLite sessions.',
  },
  contact: {
    title: 'Contact Sales & Architecture · For Business',
    description: 'Plan your local workstation hardware, NLE handoff, and CLIPEX architecture review brief.',
  },
};

export function generateStaticParams() {
  return SLUGS.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const info = META[slug];
  if (!info) return { title: 'For Business' };
  return buildPublicMetadata({
    title: info.title,
    description: info.description,
    path: `/business/${slug}`,
  });
}

export default async function BusinessSubPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!SLUGS.includes(slug as (typeof SLUGS)[number])) notFound();

  return (
    <PageShell tone="business">
      <div className="max-w-7xl mx-auto px-6 py-16">
        {slug === 'api' ? <BusinessApiView /> : null}
        {slug === 'catalog-search' ? <BusinessCatalogSearchView /> : null}
        {slug === 'teams' ? <BusinessTeamsView /> : null}
        {slug === 'security' ? <BusinessSecurityView /> : null}
        {slug === 'contact' ? <BusinessContactView /> : null}
      </div>
    </PageShell>
  );
}
