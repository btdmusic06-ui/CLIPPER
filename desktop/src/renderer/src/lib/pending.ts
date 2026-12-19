const DB_NAME = 'clipper-pending-import';
const STORE = 'files';
const KEY = 'pending';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open pending import store'));
  });
}

export async function stashPendingFile(file: File): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put({ name: file.name, type: file.type, blob: file }, KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Could not stash the selected file'));
  });
  db.close();
}

export async function takePendingFile(): Promise<File | null> {
  const db = await openDb();
  const record = await new Promise<{ name: string; type: string; blob: Blob } | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const request = store.get(KEY);
    request.onsuccess = () => {
      store.delete(KEY);
      resolve(request.result as { name: string; type: string; blob: Blob } | undefined);
    };
    request.onerror = () => reject(request.error ?? new Error('Could not read the pending file'));
  });
  db.close();
  if (!record?.blob) return null;
  return new File([record.blob], record.name, { type: record.type || 'video/mp4' });
}
