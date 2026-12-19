import type { FeatureConfig } from './featureTypes';
import { WAVE1_CONFIGS } from './featureConfigsWave1';
import { WAVE2_CONFIGS } from './featureConfigsWave2';

export type { FeatureConfig, BentoCardSpec, StepSpec, ReadinessStatus } from './featureTypes';

export const FEATURE_CONFIGS: Record<string, FeatureConfig> = {
  ...WAVE1_CONFIGS,
  ...WAVE2_CONFIGS,
};

export function getFeatureConfig(slug: string): FeatureConfig | undefined {
  return FEATURE_CONFIGS[slug];
}
