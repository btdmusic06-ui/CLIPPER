import type { ProducerTabId, StudioView } from '../components/StudioSidebar';

/** The seven primary Studio sections, in rail order. Everything else is secondary. */
export type SectionId = 'home' | 'edit' | 'projects' | 'tools' | 'creative' | 'aiVideo' | 'brand';
export type FilmKind = 'stickman' | 'freestyle';

export const PRIMARY_SECTIONS: ReadonlyArray<{ id: SectionId; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'edit', label: 'Edit' },
  { id: 'projects', label: 'My Projects' },
  { id: 'tools', label: 'All Tools' },
  { id: 'creative', label: 'Creative Studio' },
  { id: 'aiVideo', label: 'AI Video Studio' },
  { id: 'brand', label: 'Brand Kit' },
];

/** The section each view belongs to; null for secondary pages such as Settings or Calendar. */
const VIEW_SECTION: Record<StudioView, SectionId | null> = {
  home: 'home',
  edit: 'edit',
  editor: 'edit',
  effects: 'edit',
  projects: 'projects',
  results: 'projects',
  tools: 'tools',
  voice: 'tools',
  cutout: 'tools',
  videotools: 'tools',
  trends: 'tools',
  producer: 'tools',
  openmotion: 'tools',
  gallery: 'tools',
  creative: 'creative',
  faceless: 'aiVideo',
  film3d: 'aiVideo',
  scene3d: 'aiVideo',
  stickman: 'aiVideo',
  videogen: 'aiVideo',
  brand: 'brand',
  assets: 'brand',
  aiSettings: null,
  calendar: null,
  analytics: null,
  socials: null,
  labs: null,
  engines: null,
  teams: null,
  api: null,
};

export function sectionOf(view: StudioView): SectionId | null {
  return VIEW_SECTION[view];
}

export type AiVideoModeId = 'faceless' | 'stickman3d' | 'scene3d' | 'stickman' | 'cinematic' | 'freestyle';
export interface AiVideoMode {
  id: AiVideoModeId;
  label: string;
  hint: string;
  view: StudioView;
  filmKind?: FilmKind;
}

/** Modes of AI Video Studio. Each opens an existing view; 3D Stickman and Freestyle share one. */
const AI_VIDEO_MODES: readonly AiVideoMode[] = [
  { id: 'faceless', label: 'Faceless', hint: 'Script to narrated video', view: 'faceless' },
  { id: 'stickman3d', label: '3D Stickman', hint: '3D characters act out your script', view: 'film3d', filmKind: 'stickman' },
  { id: 'scene3d', label: '3D Scenes', hint: 'Rendered 3D scene with your colors and camera', view: 'scene3d' },
  { id: 'stickman', label: 'Stickman Creator', hint: 'Storyboarded stickman video', view: 'stickman' },
  { id: 'cinematic', label: 'Cinematic', hint: 'AI shots from a prompt or image', view: 'videogen' },
  { id: 'freestyle', label: 'Freestyle', hint: 'Narrator over 3D objects and places', view: 'film3d', filmKind: 'freestyle' },
];

/** Stickman Creator needs the desktop engine, so it is only offered there. */
export function aiVideoModes(nativeStickman: boolean): readonly AiVideoMode[] {
  return nativeStickman ? AI_VIDEO_MODES : AI_VIDEO_MODES.filter((mode) => mode.view !== 'stickman');
}

export function aiVideoModeOf(view: StudioView, filmKind: FilmKind): AiVideoModeId | null {
  return AI_VIDEO_MODES.find((mode) => mode.view === view && (!mode.filmKind || mode.filmKind === filmKind))?.id ?? null;
}

/** One stop in the navigation history: everything needed to show that page again. */
export interface Place {
  view: StudioView;
  producerTab: ProducerTabId;
  filmKind: FilmKind;
  projectId: string | null;
  clipIndex: number;
  /** One-shot editor launch options. They apply to the first opening only. */
  restoreId?: string;
  initialTool?: 'Effects';
}

export interface NavHistory {
  entries: readonly Place[];
  index: number;
}

const LIMIT = 50;
export const FIRST_PLACE: Place = { view: 'home', producerTab: 'produce', filmKind: 'stickman', projectId: null, clipIndex: 1 };

export const startHistory = (): NavHistory => ({ entries: [FIRST_PLACE], index: 0 });
export const currentPlace = (nav: NavHistory): Place => nav.entries[nav.index]!;
export const previousPlace = (nav: NavHistory): Place | null => nav.entries[nav.index - 1] ?? null;
export const canGoBack = (nav: NavHistory): boolean => nav.index > 0;
export const canGoForward = (nav: NavHistory): boolean => nav.index < nav.entries.length - 1;

const samePlace = (a: Place, b: Place): boolean =>
  a.view === b.view && a.producerTab === b.producerTab && a.filmKind === b.filmKind &&
  a.projectId === b.projectId && a.clipIndex === b.clipIndex &&
  a.restoreId === b.restoreId && a.initialTool === b.initialTool;

/**
 * Entries with the current page's one-shot options removed. Coming back to an editor must resume
 * the saved draft, never load the old revision over it a second time.
 */
function departed(nav: NavHistory): Place[] {
  return nav.entries.map((place, i) => {
    if (i !== nav.index || (!place.restoreId && !place.initialTool)) return place;
    const { restoreId: _restore, initialTool: _tool, ...rest } = place;
    return rest;
  });
}

/** Opens a new page. Fields left out carry over from the current page. */
export function pushPlace(nav: NavHistory, change: Partial<Place>): NavHistory {
  const next: Place = { ...currentPlace(nav), restoreId: undefined, initialTool: undefined, ...change };
  if (samePlace(currentPlace(nav), next)) return nav;
  const entries = [...departed(nav).slice(0, nav.index + 1), next].slice(-LIMIT);
  return { entries, index: entries.length - 1 };
}

/** Updates the current page in place, without adding a Back step. */
export function replacePlace(nav: NavHistory, change: Partial<Place>): NavHistory {
  const next = { ...currentPlace(nav), ...change };
  if (samePlace(currentPlace(nav), next)) return nav;
  return { ...nav, entries: nav.entries.map((place, i) => (i === nav.index ? next : place)) };
}

export function stepHistory(nav: NavHistory, by: -1 | 1): NavHistory {
  const index = nav.index + by;
  return index < 0 || index >= nav.entries.length ? nav : { entries: departed(nav), index };
}

/** Lets the open editor save its draft, or ask about it, before `go` runs. */
export type LeaveGuard = (go: () => void) => void;
export function leaveThrough(guard: LeaveGuard | null, go: () => void): void {
  if (guard) guard(go);
  else go();
}
