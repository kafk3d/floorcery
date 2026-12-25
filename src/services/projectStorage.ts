import type { Project } from '../types/project.ts';

export type StoredDocument<T> = { version: number; updatedAt?: string; value: T };

const DB = 'floorplan-projects-v2';
const STORE = 'documents';
const LEGACY = 'huxing-design-v1';
export function openProjectDB(): Promise<IDBDatabase> {
  return new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB is unavailable'));
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function operate<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openProjectDB();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode),
        store = tx.objectStore(STORE);
      const request = fn(store);
      let result: T;
      request.onsuccess = () => {
        result = request.result;
      };
      request.onerror = () => reject(request.error);
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Transaction cancelled'));
    });
  } finally {
    db.close();
  }
}
export const readDocument = <T>(key: string): Promise<T | undefined> =>
  operate<T | undefined>('readonly', (store) => store.get(key));
export const writeDocument = <T>(key: string, value: T): Promise<IDBValidKey> =>
  operate<IDBValidKey>('readwrite', (store) => store.put(value, key));
export const deleteDocument = (key: string): Promise<undefined> =>
  operate<undefined>('readwrite', (store) => store.delete(key));
let pending: Promise<void> = Promise.resolve();
export function flushProjectBackups(): Promise<void> {
  return pending;
}
export function queueProjectBackup(project: Project): Promise<void> {
  const snapshot: Project = JSON.parse(JSON.stringify(project));
  pending = pending
    .catch(() => {})
    .then(async () => {
      const previous = await readDocument<StoredDocument<Project>>('project:latest');
      if (previous?.value) await writeDocument('project:backup', previous);
      await writeDocument<StoredDocument<Project>>('project:latest', {
        version: 2,
        updatedAt: new Date().toISOString(),
        value: snapshot,
      });
    });
  return pending;
}
export async function recoverProject(): Promise<Project | null> {
  for (const key of ['project:latest', 'project:backup']) {
    try {
      const data = await readDocument<StoredDocument<Project>>(key);
      if (data?.value && Array.isArray(data.value.furniture)) return data.value;
    } catch (e) {
      console.warn('Could not read backup', e);
    }
  }
  return null;
}
export function saveLegacyProject(project: Project): boolean {
  try {
    localStorage.setItem(LEGACY, JSON.stringify(project));
    return true;
  } catch (e) {
    console.warn('localStorage Saving failed', e);
    return false;
  }
}
