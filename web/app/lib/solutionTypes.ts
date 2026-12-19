import type { Media } from './catalog';
import type { FaqItem } from '../components/FaqList';

export type SolutionBentoCard = {
  span: 4 | 5 | 6 | 7 | 8 | 12;
  badge: 'Live' | 'Planned';
  eyebrow: string;
  title: string;
  body: string;
  featureHref?: string;
  featureLabel?: string;
  media?: Media;
  vertical?: boolean;
  caption?: string;
};

export type SolutionStep = {
  title: string;
  body: string;
};

export type SolutionConfig = {
  slug: string;
  name: string;
  eyebrow: string;
  headlineLead: string;
  headlineAccent: string;
  subtitle: string;
  ctaTool: string;
  ctaMode?: string;
  ctaLabel: string;
  heroMedia: Media;
  heroVertical?: boolean;
  heroCaption: string;
  bentoEyebrow: string;
  bentoTitle: string;
  bentoSubtitle: string;
  bentoCards: SolutionBentoCard[];
  stepsTitle: string;
  steps: SolutionStep[];
  relatedSlugs: string[];
  faqs: FaqItem[];
  closingHeadline: string;
  closingBody: string;
  closingCtaLabel: string;
  closingCtaHref: string;
};
