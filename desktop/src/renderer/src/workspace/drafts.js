// Drafts are local to this browser and scoped to the signed-in project owner.
// Store files, never object URLs, access tokens or authenticated network responses.
function database() {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('clipex.workspace', 2);
    open.onupgradeneeded = () => {
      for (const name of ['drafts', 'imports', 'revisions'])
        if (!open.result.objectStoreNames.contains(name)) open.result.createObjectStore(name);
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
/** Keys of every saved draft on this device. Reads no draft contents. */
export async function draftKeys() {
  const db = await database();
  try { return await value(db.transaction('drafts').objectStore('drafts').getAllKeys()); }
  finally { db.close(); }
}
async function readRecord(db, storeName, recordKey, key) {
  const tx = db.transaction([storeName, 'imports']);
  const draft = await value(tx.objectStore(storeName).get(recordKey));
  if (draft === undefined) return null;
  if (
    draft?.schema !== 1 ||
    !Array.isArray(draft.project?.clips) ||
    !Array.isArray(draft.project?.layers) ||
    !Array.isArray(draft.files) ||
    !Number.isSafeInteger(draft.generation ?? 0)
  ) throw Error('Unsupported draft format.');
  const store = tx.objectStore('imports');
  const files = await Promise.all(draft.files.map((id) => value(store.get([key, id]))));
  if (files.some((f, i) => !(f?.blob instanceof Blob) || f.id !== draft.files[i] || !/^file-[a-z0-9]+$/.test(f.id)))
    throw Error('A local file is unavailable.');
  return { ...draft, files, generation: draft.generation ?? 0 };
}
export async function readDraft(key) {
  if (!key) return null;
  const db = await database().catch(() => null);
  if (!db) return { blocked: true };
  try { return await readRecord(db, 'drafts', key, key); }
  catch {
    throw Error('This device could not open the saved draft or one of its files. The draft is unchanged. Retry or return to clips.');
  } finally { db.close(); }
}
export async function readRevisionDraft(key, revision) {
  if (!key || !/^[a-f0-9]{32}$/.test(revision)) return null;
  const db = await database();
  try { return await readRecord(db, 'revisions', [key, revision], key); }
  finally { db.close(); }
}
// Match immutable server revision IDs. Never overwrite another revision or
// alter the owner’s current autosave generation. File records are shared.
export async function storeRevisionDraft(key, revision, project, assets, clean) {
  if (!key || !/^[a-f0-9]{32}$/.test(revision)) throw Error('No local revision storage.');
  const db = await database();
  try {
    const tx = db.transaction(['revisions', 'imports'], 'readwrite');
    const imports = tx.objectStore('imports');
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error || Error('Revision snapshot was not saved.'));
      const files = [];
      const used = new Set([...project.clips, ...project.layers].map((c) => c.asset).filter(Boolean));
      for (const a of Object.values(assets)) {
        if (!a.blob || !used.has(a.id)) continue;
        files.push(a.id);
        const id = [key, a.id], check = imports.getKey(id);
        check.onsuccess = () => {
          if (check.result !== undefined) return;
          const { src, frames, thumb, ...fields } = a;
          imports.put({ ...fields, thumb: a.kind === 'video' ? thumb : undefined }, id);
        };
      }
      tx.objectStore('revisions').add({ schema: 1, project, files, clean, revision }, [key, revision]);
    });
  } finally { db.close(); }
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
