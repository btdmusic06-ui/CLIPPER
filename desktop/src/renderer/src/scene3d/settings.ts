import { settingsHash, type OutputSpec } from '../effects/types';

/** Raise this when a scene changes how it draws, so older videos are not reused for it. */
const SCENE_VERSION = 1;

export const TECHNIQUES = [
  { id: 'model', name: 'Hard-surface model', about: 'Lofted body, thin wings, panel lines and engine nozzles. Off shows plain boxes.' },
  { id: 'displacement', name: 'Displaced rock', about: 'Pushes the flat canyon walls into ledges, buttresses and cracks.' },
  { id: 'golden', name: 'Golden hour light', about: 'A low, warm sun. Off is a plain midday sun.' },
  { id: 'haze', name: 'Volumetric haze', about: 'Light scatters in the air, so distance and sunbeams show.' },
  { id: 'reflections', name: 'River reflections', about: 'Mirrors the scene in the water and ripples it.' },
  { id: 'particles', name: 'Flame, vapour and spray', about: 'Afterburners, wingtip trails and water lifted off the river.' },
  { id: 'motionBlur', name: 'Motion blur', about: 'Smears each pixel along its path, like a real camera.' },
] as const;

export type Technique = (typeof TECHNIQUES)[number]['id'];
export const CAMERAS = ['Auto', 'Chase', 'Wing', 'Nose', 'High'] as const;
export type SceneCamera = (typeof CAMERAS)[number];

export interface SceneSettings {
  camera: SceneCamera;
  /** Seconds. */
  duration: number;
  /** Which stretch of the canyon the flight starts in, from 1. */
  place: number;
  body: string;
  accent: string;
  trim: string;
  /** Starts plain and switches the chosen techniques on one by one. */
  buildUp: boolean;
  techniques: Record<Technique, boolean>;
}

export const DURATION = { min: 3, max: 20 };
export const PLACES = 12;

export const DEFAULT_SCENE: SceneSettings = {
  camera: 'Auto',
  duration: 8,
  place: 1,
  body: '#ece5d6',
  accent: '#f2a51a',
  trim: '#20242b',
  buildUp: false,
  techniques: { model: true, displacement: true, golden: true, haze: true, reflections: true, particles: true, motionBlur: true },
};

export const PAINTS = [
  { name: 'Ivory and saffron', body: '#ece5d6', accent: '#f2a51a', trim: '#20242b' },
  { name: 'Arctic', body: '#dfe7ee', accent: '#2f6fd0', trim: '#1b2430' },
  { name: 'Graphite', body: '#5a6068', accent: '#d8402f', trim: '#15171a' },
  { name: 'Desert', body: '#c7a878', accent: '#6d3b22', trim: '#2b221b' },
] as const;

/** Seconds each Auto camera shot lasts, so even a short video gets more than one angle. */
export const shotLength = (duration: number): number => Math.min(7.5, Math.max(2, duration / Math.max(2, Math.round(duration / 4))));

/** When a technique switches on, in seconds from the start of the video. */
export function switchOnTime(settings: SceneSettings, technique: Technique): number {
  if (!settings.techniques[technique]) return Infinity;
  if (!settings.buildUp) return 0;
  const used = TECHNIQUES.filter(({ id }) => settings.techniques[id]);
  const order = used.findIndex(({ id }) => id === technique);
  // The last fifth of the video shows everything together.
  return ((order + 0.6) / used.length) * settings.duration * 0.8;
}

export const sceneFrames = (duration: number, fps: number): number => Math.max(2, Math.round(duration * fps));
export const sceneKey = (settings: SceneSettings, output: OutputSpec): string => settingsHash([SCENE_VERSION, 'jet-canyon', settings, output]);
