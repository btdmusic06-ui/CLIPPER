import { describe, expect, it } from 'vitest';
import { moveTourStep, QUICK_TOUR_STEPS } from './quickTour';

describe('Studio quick tour', () => {
  it('covers the real first-time clip workflow in order', () => {
    expect(QUICK_TOUR_STEPS.map((step) => step.id)).toEqual(['import', 'review', 'edit', 'export', 'publish']);
    expect(QUICK_TOUR_STEPS.map((step) => step.destination)).toEqual(['home', 'projects', 'projects', 'projects', 'socials']);
    expect(QUICK_TOUR_STEPS[0]?.previewControls).toContain('Start creating');
    expect(QUICK_TOUR_STEPS[2]?.previewControls).toContain('Save & Render');
    expect(QUICK_TOUR_STEPS[3]?.previewControls).toContain('MP4');
  });

  it('uses the editor timeline and render labels available in the web Studio', () => {
    const edit = QUICK_TOUR_STEPS[2]!;
    expect(edit.description).toContain('timeline controls to split or trim');
    expect(edit.description).not.toContain('Edit order');
    expect(edit.tip).not.toContain('Original preview');
  });

  it('advances and goes back without exceeding the first or final step', () => {
    const last = QUICK_TOUR_STEPS.length - 1;
    expect(moveTourStep(0, -1)).toBe(0);
    expect(moveTourStep(0, 1)).toBe(1);
    expect(moveTourStep(3, -1)).toBe(2);
    expect(moveTourStep(last, 1)).toBe(last);
  });

  it('describes only the supported social accounts and never promises automatic posting', () => {
    const publish = QUICK_TOUR_STEPS.at(-1)!;
    expect(publish.previewControls).toEqual(['YouTube Shorts', 'TikTok', 'Publish']);
    expect(publish.tip).toContain('Nothing is posted by this tour');
    expect(QUICK_TOUR_STEPS.every((step) => ['home', 'projects', 'socials'].includes(step.destination))).toBe(true);
  });
});
