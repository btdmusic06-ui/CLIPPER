import type { Film, Voice } from './film';
import type { FinishedScene, SceneStore } from './render';

/** Films live on this device, separate for each signed-in person. */
export interface SavedFilm {
  film: Film;
  voices: Record<string, SavedVoice>;
  saved: number;
}
/** A recording, and the exact words and voice it was made for. */
export interface SavedVoice extends Voice {
  of: string;
  own?: boolean;
}
interface CachedScene extends FinishedScene {
  size: number;
  used: number;
}
/** Finished scenes are kept until they fill this much space. */
export const CACHE_LIMIT = 500_000_000;

let opening: Promise<IDBDatabase> | null = null;
function database(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('clipex.films', 1);
    open.onupgradeneeded = () => {
      open.result.createObjectStore('films');
      open.result.createObjectStore('scenes');
    };
    open.onsuccess = () => {
      const db = open.result;
      db.onversionchange = () => {
        db.close();
        opening = null;
      };
      resolve(db);
    };
    open.onerror = () => reject(open.error ?? new Error('Films could not be opened on this device.'));
    open.onblocked = () => reject(new Error('Close other CLIPEX tabs to open your films.'));
  }).catch((error: unknown) => {
    opening = null;
    throw error;
  });
  return opening;
}
async function run<R>(store: 'films' | 'scenes', mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<R>): Promise<R> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const request = work(tx.objectStore(store));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = tx.onerror = () => reject(tx.error?.name === 'QuotaExceededError' ? new Error('This device is out of space for films. Delete a film and try again.') : tx.error ?? new Error('The film was not saved.'));
  });
}
const range = (owner: string): IDBKeyRange => IDBKeyRange.bound([owner], [owner, []]);

export async function listFilms(owner: string): Promise<SavedFilm[]> {
  const all = await run<SavedFilm[]>('films', 'readonly', (s) => s.getAll(range(owner)));
  return all.sort((a, b) => b.saved - a.saved);
}
export const saveFilm = async (owner: string, film: Film, voices: Record<string, SavedVoice>): Promise<void> => void (await run('films', 'readwrite', (s) => s.put({ film, voices, saved: Date.now() } satisfies SavedFilm, [owner, film.id])));
export const deleteFilm = async (owner: string, id: string): Promise<void> => void (await run('films', 'readwrite', (s) => s.delete([owner, id])));

/** Which scenes to drop, oldest first, so the rest fit. */
export function overflow(items: ReadonlyArray<{ key: IDBValidKey; size: number; used: number }>, limit: number): IDBValidKey[] {
  let total = items.reduce((n, i) => n + i.size, 0);
  const out: IDBValidKey[] = [];
  for (const item of [...items].sort((a, b) => a.used - b.used)) {
    if (total <= limit) break;
    out.push(item.key);
    total -= item.size;
  }
  return out;
}
export function sceneStore(owner: string, limit = CACHE_LIMIT): SceneStore {
  // The latest export must survive a full or blocked disk, so it is also held here.
  const recent = new Map<string, FinishedScene>();
  return {
    async get(key) {
      const held = recent.get(key);
      if (held) return held;
      const found = await run<CachedScene | undefined>('scenes', 'readonly', (s) => s.get([owner, key]));
      if (!found) return null;
      void run('scenes', 'readwrite', (s) => s.put({ ...found, used: Date.now() }, [owner, key])).catch(() => undefined);
      return { config: found.config, chunks: found.chunks };
    },
    async put(key, scene) {
      recent.set(key, scene);
      if (recent.size > 40) recent.delete(recent.keys().next().value!);
      const size = scene.chunks.reduce((n, c) => n + c.data.length, 0);
      await run('scenes', 'readwrite', (s) => s.put({ ...scene, size, used: Date.now() } satisfies CachedScene, [owner, key]));
      await trim(limit);
    },
  };
}
async function trim(limit: number): Promise<void> {
  const db = await database();
  const items: Array<{ key: IDBValidKey; size: number; used: number }> = [];
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('scenes', 'readwrite');
    const store = tx.objectStore('scenes');
    const walk = store.openCursor();
    walk.onsuccess = () => {
      const cursor = walk.result;
      if (cursor) {
        const { size, used } = cursor.value as CachedScene;
        items.push({ key: cursor.primaryKey, size, used });
        cursor.continue();
      } else for (const key of overflow(items, limit)) store.delete(key);
    };
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error);
  });
}
