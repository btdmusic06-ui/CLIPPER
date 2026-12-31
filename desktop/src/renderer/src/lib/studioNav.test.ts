import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  aiVideoModeOf, aiVideoModes, canGoBack, canGoForward, currentPlace, leaveThrough, previousPlace,
  PRIMARY_SECTIONS, pushPlace, replacePlace, sectionOf, startHistory, stepHistory,
} from './studioNav';

const source = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('Studio sections', () => {
  it('has exactly the seven approved primary sections in order', () => {
    expect(PRIMARY_SECTIONS.map((s) => s.label)).toEqual([
      'Home', 'Edit', 'My Projects', 'All Tools', 'Creative Studio', 'AI Video Studio', 'Brand Kit',
    ]);
  });
  it('keeps settings and publishing pages secondary', () => {
    for (const view of ['aiSettings', 'calendar', 'analytics', 'socials', 'labs', 'teams', 'api', 'engines'] as const) {
      expect(sectionOf(view)).toBeNull();
    }
    expect(sectionOf('editor')).toBe('edit');
  });
  it('keeps every secondary page reachable from the rail or All Tools', () => {
    const rail = source('../components/StudioSidebar.tsx'), tools = source('../views/AllToolsView.tsx');
    for (const view of ['aiSettings', 'calendar', 'analytics', 'socials', 'assets', 'labs', 'teams']) {
      expect(rail).toContain(`'${view}'`);
    }
    for (const view of ['effects', 'assets', 'calendar', 'analytics', 'socials', 'labs', 'teams', 'api', 'producer', 'gallery', 'openmotion']) {
      expect(tools).toContain(`view: '${view}'`);
    }
  });
  it('scrolls the rail as one region, so utilities never squeeze out primary sections', () => {
    const rail = source('../components/StudioSidebar.tsx');
    expect(rail.match(/overflow-y-(?:auto|scroll)/g)).toHaveLength(1);
    const region = rail.indexOf('data-rail-scroll');
    const primary = rail.indexOf('aria-label="Studio sections"');
    const utilities = rail.indexOf('data-rail-utilities');
    expect(region).toBeGreaterThan(-1);
    expect(primary).toBeGreaterThan(region);
    expect(utilities).toBeGreaterThan(primary);
  });
  it('keeps the approved purple split-X logo in the rail and synced to desktop public brand', () => {
    expect(source('../components/StudioSidebar.tsx')).toContain('/brand/clipper-mark.png');
    const desktopMark = readFileSync(new URL('../../public/brand/clipper-mark.png', import.meta.url));
    const approvedMark = readFileSync(new URL('../../../../../web/public/brand/clipper-mark.png', import.meta.url));
    expect(desktopMark.equals(approvedMark)).toBe(true);
  });
});

describe('AI Video Studio modes', () => {
  it('reuses the existing views, with one 3D film view behind two modes', () => {
    expect(aiVideoModes(true).map((m) => [m.label, m.view])).toEqual([
      ['Faceless', 'faceless'], ['3D Stickman', 'film3d'], ['3D Scenes', 'scene3d'],
      ['Stickman Creator', 'stickman'], ['Cinematic', 'videogen'], ['Freestyle', 'film3d'],
    ]);
    for (const mode of aiVideoModes(true)) expect(sectionOf(mode.view)).toBe('aiVideo');
  });
  it('offers Stickman Creator only where its engine exists', () => {
    expect(aiVideoModes(false).some((m) => m.view === 'stickman')).toBe(false);
  });
  it('tells the two film kinds apart', () => {
    expect(aiVideoModeOf('film3d', 'stickman')).toBe('stickman3d');
    expect(aiVideoModeOf('film3d', 'freestyle')).toBe('freestyle');
    expect(aiVideoModeOf('faceless', 'freestyle')).toBe('faceless');
    expect(aiVideoModeOf('home', 'stickman')).toBeNull();
  });
});

describe('navigation history', () => {
  it('goes back and forward through pages, and starts with nowhere to go back to', () => {
    let nav = startHistory();
    expect(canGoBack(nav)).toBe(false);
    expect(stepHistory(nav, -1)).toBe(nav);
    nav = pushPlace(nav, { view: 'edit' });
    nav = pushPlace(nav, { view: 'editor', projectId: 'p1', clipIndex: 3 });
    expect(previousPlace(nav)?.view).toBe('edit');
    nav = stepHistory(nav, -1);
    expect(currentPlace(nav)).toMatchObject({ view: 'edit', projectId: null });
    expect(canGoForward(nav)).toBe(true);
    nav = stepHistory(nav, 1);
    expect(currentPlace(nav)).toMatchObject({ view: 'editor', projectId: 'p1', clipIndex: 3 });
  });
  it('drops the forward pages when a new page opens, and ignores repeats', () => {
    let nav = pushPlace(pushPlace(startHistory(), { view: 'tools' }), { view: 'voice' });
    nav = pushPlace(stepHistory(nav, -1), { view: 'brand' });
    expect(nav.entries.map((p) => p.view)).toEqual(['home', 'tools', 'brand']);
    expect(pushPlace(nav, { view: 'brand' })).toBe(nav);
  });
  it('replaces without adding a Back step', () => {
    const nav = replacePlace(startHistory(), { view: 'film3d', filmKind: 'freestyle' });
    expect(nav.entries).toHaveLength(1);
    expect(currentPlace(nav).filmKind).toBe('freestyle');
  });
  it('does not reload an old revision over the draft when returning to the editor', () => {
    let nav = pushPlace(startHistory(), { view: 'editor', projectId: 'p1', restoreId: 'a'.repeat(32), initialTool: 'Effects' });
    expect(currentPlace(nav).restoreId).toBeTruthy();
    nav = stepHistory(stepHistory(nav, -1), 1);
    expect(currentPlace(nav).view).toBe('editor');
    expect(currentPlace(nav).restoreId).toBeUndefined();
    expect(currentPlace(nav).initialTool).toBeUndefined();
    const onward = pushPlace(pushPlace(startHistory(), { view: 'editor', projectId: 'p1', restoreId: 'b'.repeat(32) }), { view: 'socials' });
    expect(previousPlace(onward)?.restoreId).toBeUndefined();
    expect(currentPlace(onward).restoreId).toBeUndefined();
  });
  it('stays bounded', () => {
    let nav = startHistory();
    for (let i = 1; i <= 120; i += 1) nav = pushPlace(nav, { view: 'results', projectId: `p${i}` });
    expect(nav.entries).toHaveLength(50);
    expect(currentPlace(nav).projectId).toBe('p120');
  });
});

describe('leaving the editor', () => {
  it('only navigates once the editor lets go of its draft', () => {
    const go = vi.fn();
    let release = () => {};
    leaveThrough((next) => { release = next; }, go);
    expect(go).not.toHaveBeenCalled();
    release();
    expect(go).toHaveBeenCalledTimes(1);
    leaveThrough(null, go);
    expect(go).toHaveBeenCalledTimes(2);
  });
});
