import { effectById } from './catalog';
import type { Effect, Params } from './types';

const KEY = 'clipex-effects-v1';

interface SavedVersion {
  id: string;
  name: string;
  base: string;
  params: Params;
}
export interface Library {
  favorites: string[];
  saved: SavedVersion[];
}

export function readLibrary(text: string | null): Library {
  try {
    const data = JSON.parse(text ?? '') as Partial<Library> | null;
    return {
      favorites: Array.isArray(data?.favorites) ? data.favorites.filter((id) => typeof id === 'string') : [],
      saved: Array.isArray(data?.saved)
        ? data.saved.filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string' && item.params && typeof item.params === 'object')
        : [],
    };
  } catch {
    return { favorites: [], saved: [] };
  }
}

export function loadLibrary(): Library {
  try {
    return readLibrary(localStorage.getItem(KEY));
  } catch {
    return readLibrary(null);
  }
}

/** False when this browser or profile will not store anything. */
export function storeLibrary(library: Library): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(library));
    return true;
  } catch {
    return false;
  }
}

/** Saved versions as effects. One whose original is gone is left out, not shown broken. */
export function savedEffects(library: Library): Effect[] {
  return library.saved.flatMap((item) => {
    const base = effectById(item.base);
    if (!base) return [];
    const params = Object.fromEntries(
      base.params.map(({ key }) => {
        const own = item.params[key];
        return [key, typeof own === typeof base.defaults[key] ? own! : base.defaults[key]!];
      }),
    );
    return [{ ...base, id: item.id, name: item.name, defaults: params }];
  });
}
