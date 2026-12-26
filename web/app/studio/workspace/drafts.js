// Drafts are local to this browser and scoped to the signed-in project owner.
// Store files, never object URLs, access tokens or authenticated network responses.
function database() {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('clipex.workspace', 1);
    open.onupgradeneeded = () => {
      open.result.createObjectStore('drafts');
      open.result.createObjectStore('imports');
    };
    open.onblocked = () => reject(new Error('Close other editor tabs to enable local drafts.'));
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(open.result);
  });
}
function value(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function readDraft(key) {
  if (!key) return null;
  // Storage disabled is distinct from a saved draft we cannot safely open.
  const db = await database().catch(() => null);
  if (!db) return { blocked: true };
  try {
    const tx = db.transaction(['drafts', 'imports']);
    const draft = await value(tx.objectStore('drafts').get(key));
    if (draft === undefined) return null;
    if (
      draft?.schema !== 1 ||
      !Array.isArray(draft.project?.clips) ||
      !Array.isArray(draft.project?.layers) ||
      !Array.isArray(draft.files) ||
      !Number.isSafeInteger(draft.generation ?? 0)
    )
      throw Error('Unsupported draft format.');
    const store = tx.objectStore('imports');
    const files = await Promise.all(draft.files.map((id) => value(store.get([key, id]))));
    if (
      files.some((f, i) => !(f?.blob instanceof Blob) || f.id !== draft.files[i] || !/^file-[a-z0-9]+$/.test(f.id))
    )
      throw Error('A local file is unavailable.');
    return { ...draft, files, generation: draft.generation ?? 0 };
  } catch {
    throw Error(
      'This device could not open the saved draft or one of its files. The draft is unchanged. Retry or open the source editor.',
    );
  } finally {
    db.close();
  }
}
export class DraftConflict extends Error {}
export async function storeDraft(key, project, assets, preferences, expected) {
  if (!key) throw Error('Sign in before saving a draft.');
  const db = await database();
  try {
    const tx = db.transaction(['drafts', 'imports'], 'readwrite');
    const drafts = tx.objectStore('drafts'),
      imports = tx.objectStore('imports');
    const generation = (expected ?? 0) + 1;
    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error || Error('Local draft was not saved.'));
      // Check and write in the same transaction. An older tab must never
      // silently replace a draft saved elsewhere, including the first save.
      const current = drafts.get(key);
      current.onsuccess = () => {
        const draft = current.result;
        if (
          draft === undefined ? expected !== null : draft?.schema !== 1 || (draft.generation ?? 0) !== expected
        ) {
          reject(new DraftConflict('Another tab changed this draft. Export your changes before reopening it.'));
          tx.abort();
          return;
        }
        const files = [];
        for (const a of Object.values(assets)) {
          if (!a.blob) continue;
          files.push(a.id);
          // Immutable files are shared by all edits within one project clip.
          const id = [key, a.id],
            check = imports.getKey(id);
          check.onsuccess = () => {
            if (check.result !== undefined) return;
            const { src, frames, thumb, ...fields } = a;
            imports.put({ ...fields, thumb: a.kind === 'video' ? thumb : undefined }, id);
          };
        }
        drafts.put({ schema: 1, project, files, ...preferences, generation }, key);
      };
    });
    return generation;
  } finally {
    db.close();
  }
}
export function attachLocal(files, registry) {
  return Object.fromEntries(
    files.map((a) => {
      const src = URL.createObjectURL(a.blob);
      registry.add(src);
      return [a.id, { ...a, src, thumb: a.kind === 'image' ? src : a.thumb }];
    }),
  );
}
