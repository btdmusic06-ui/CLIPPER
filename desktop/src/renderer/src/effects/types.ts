export type EffectKind = 'transitions' | 'overlays' | 'looks' | 'sounds' | 'titles';
export type ParamValue = number | string;
export type Params = Record<string, ParamValue>;

export interface ParamDef {
  key: string;
  label: string;
  type: 'range' | 'color' | 'text' | 'choice';
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: readonly string[];
}

/** A recipe with settings. Everything shown, exported or dragged is made from this. */
export interface Effect {
  id: string;
  name: string;
  kind: EffectKind;
  /** Which shader, title, or sound program draws it. */
  engine: string;
  tags: readonly string[];
  params: readonly ParamDef[];
  defaults: Params;
  /** The moment (0-1) that best represents it in a still. */
  poster: number;
}

export type Aspect = '9:16' | '16:9' | '1:1' | '4:5';
export interface OutputSpec {
  aspect: Aspect;
  quality: '1080p' | '4K';
  fps: number;
}

export function outputSize({ aspect, quality }: Pick<OutputSpec, 'aspect' | 'quality'>): { width: number; height: number } {
  const short = quality === '4K' ? 2160 : 1080;
  if (aspect === '16:9') return { width: (short * 16) / 9, height: short };
  if (aspect === '9:16') return { width: short, height: (short * 16) / 9 };
  if (aspect === '4:5') return { width: short, height: (short * 5) / 4 };
  return { width: short, height: short };
}

export const num = (params: Params, key: string, fallback = 0): number => {
  const value = Number(params[key]);
  return Number.isFinite(value) ? value : fallback;
};
export const str = (params: Params, key: string, fallback = ''): string => {
  const value = params[key];
  return value === undefined ? fallback : String(value);
};
export const clamp = (value: number, low = 0, high = 1): number => Math.min(high, Math.max(low, value));

export function hexToRgb(hex: string): [number, number, number] {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return [1, 1, 1];
  const value = parseInt(match[1]!, 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

/** Short stable id for a set of settings, used in file names. */
export function settingsHash(value: unknown): string {
  const text = JSON.stringify(value, (_key, item: unknown) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
      : item,
  );
  let a = 0x811c9dc5;
  let b = 0x1b873593;
  for (let i = 0; i < text.length; i += 1) {
    a = Math.imul(a ^ text.charCodeAt(i), 0x01000193);
    b = Math.imul(b ^ text.charCodeAt(i), 0x85ebca6b) ^ (a >>> 13);
  }
  return ((a >>> 0).toString(36) + (b >>> 0).toString(36)).slice(0, 10);
}
