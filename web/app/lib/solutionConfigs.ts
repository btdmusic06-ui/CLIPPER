import type { SolutionConfig } from './solutionTypes';
import { SOLUTIONS_WAVE1 } from './solutionConfigsWave1';
import { SOLUTIONS_WAVE2 } from './solutionConfigsWave2';

export type { SolutionConfig, SolutionBentoCard, SolutionStep } from './solutionTypes';

export const SOLUTION_CONFIGS: Record<string, SolutionConfig> = {
  ...SOLUTIONS_WAVE1,
  ...SOLUTIONS_WAVE2,
};

export function getSolutionConfig(slug: string): SolutionConfig | undefined {
  return SOLUTION_CONFIGS[slug];
}
