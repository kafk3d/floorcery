import type { Library, LibraryItem, ModelLibraryItem } from '../../types/catalog.ts';
const DB = 'floorplan-custom-models-v1',
  STORE = 'models';
export type ModelEntry = {
  id: string;
  name: string;
  width: number;
  depth: number;
  height: number;
  createdAt: number;
  bytes: number;
  blob: Blob;
};
export type ModelMetadata = {
  name?: string;
  width?: number;
  depth?: number;
  height?: number;
};
let dbPromise: Promise<IDBDatabase> | undefined;
export function openModelDB(): Promise<IDBDatabase> {
  if (!dbPromise)
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  return dbPromise;
}
async function transact<T>(
  mode: IDBTransactionMode,
  work: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openModelDB();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(STORE, mode),
      s = t.objectStore(STORE);
    const request = work(s);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    t.onerror = () => reject(t.error);
  });
}
export const getModel = (id: string): Promise<ModelEntry | undefined> =>
  transact('readonly', (s) => s.get(id));
export const getAllModels = (): Promise<ModelEntry[]> => transact('readonly', (s) => s.getAll());
export const saveModel = (entry: ModelEntry): Promise<IDBValidKey> =>
  transact('readwrite', (s) => s.put(entry));
export const deleteModel = (id: string): Promise<undefined> =>
  transact('readwrite', (s) => s.delete(id));
export async function loadModelFile(file: File, metadata: ModelMetadata = {}): Promise<ModelEntry> {
  if (!file || !/\.glb$/i.test(file.name)) throw new Error('Supported format:  .glb File');
  if (file.size > 30 * 1024 * 1024) throw new Error('GLB file must be smaller than 30 MB');
  const id = 'glb-' + crypto.randomUUID();
  const entry: ModelEntry = {
    id,
    name: metadata.name || file.name.replace(/\.glb$/i, ''),
    width: metadata.width || 1000,
    depth: metadata.depth || 1000,
    height: metadata.height || 1000,
    createdAt: Date.now(),
    bytes: file.size,
    blob: file,
  };
  await saveModel(entry);
  return entry;
}
export const modelCatalogItem = (e: ModelEntry): ModelLibraryItem => [
  'customglb',
  e.name,
  e.width,
  e.depth,
  '#b3c5d1',
  e.id,
];
export async function refreshModelCatalog(LIB: Library): Promise<ModelEntry[]> {
  const models = await getAllModels();
  let cat = LIB.find((c) => c.cat === 'My 3D Models');
  if (!cat) {
    cat = { cat: 'My 3D Models', items: [] };
    LIB.push(cat);
  }
  cat.items = models
    .sort((a, b) => b.createdAt - a.createdAt)
    .map(modelCatalogItem) as LibraryItem[];
  return models;
}
