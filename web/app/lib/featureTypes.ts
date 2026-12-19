import type { Media } from './catalog';
import type { FaqItem } from '../components/FaqList';

export type ReadinessStatus = 'ready' | 'partial' | 'roadmap';

export type BentoCardSpec = {
  span: 4 | 5 | 6 | 7 | 8 | 12;
  badge?: 'Live' | 'Planned';
  eyebrow?: string;
  title: string;
  body: string;
  media?: Media;
  vertical?: boolean;
  caption?: string;
  code?: string;
  meta?: string;
};

export type StepSpec = {
  title: string;
  body: string;
  detail?: string;
};

export type FeatureConfig = {
  slug: string;
  name: string;
  status: ReadinessStatus;
  statusLabel: string;
  eyebrow: string;
  headlineLead: string;
  headlineAccent: string;
  headlineTrail?: string;
  subtitle: string;
  showImportBar: boolean;
  ctaLabel: string;
  ctaTool?: string;
  ctaMode?: string;
  primaryHref?: string;
  secondaryCta: { label: string; href: string };
  liveCapabilities: string[];
  plannedCapabilities: string[];
  endpoints: string[];
  engineNote: string;
  bentoEyebrow: string;
  bentoTitle: string;
  bentoSubtitle: string;
  bentoCards: BentoCardSpec[];
  stepsTitle: string;
  steps: StepSpec[];
  relatedSlugs: string[];
  faqs: FaqItem[];
  closingHeadline: string;
  closingBody: string;
  closingCtaLabel: string;
  closingCtaHref: string;
};
