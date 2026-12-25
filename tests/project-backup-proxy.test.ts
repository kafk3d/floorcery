import test from 'node:test';
import assert from 'node:assert/strict';
import { createProjectStore } from '../src/stores/projectStore.ts';
import { queueProjectBackup } from '../src/services/projectStorage.ts';
import type { Architecture, Furniture, Project } from '../src/types/project.ts';

type StoredProject = Pick<Project, 'layoutType' | 'furniture'>;
type MockDoc = { value: StoredProject };

function mockDB(): Map<string, MockDoc> {
  const docs = new Map<string, MockDoc>();
  globalThis.indexedDB = {
    open() {
      const request: { result?: unknown; onsuccess?: () => void } = {};
      queueMicrotask(() => {
        const db = {
          objectStoreNames: { contains: () => true },
          transaction() {
            const tx: { error: null; objectStore?: () => object; oncomplete?: () => void } = {
              error: null,
            };
            tx.objectStore = () => ({
              get(key: string) {
                const r: { result?: MockDoc; onsuccess?: () => void } = {};
                queueMicrotask(() => {
                  r.result = docs.get(key);
                  r.onsuccess?.();
                  queueMicrotask(() => tx.oncomplete?.());
                });
                return r;
              },
              put(value: MockDoc, key: string) {
                const r: { result?: string; onsuccess?: () => void } = {};
                queueMicrotask(() => {
                  docs.set(key, value);
                  r.result = key;
                  r.onsuccess?.();
                  queueMicrotask(() => tx.oncomplete?.());
                });
                return r;
              },
            });
            return tx;
          },
          close() {},
        };
        request.result = db;
        request.onsuccess?.();
      });
      return request;
    },
  } as unknown as IDBFactory;
  return docs;
}

test('backup accepts deep reactive Proxy and snapshots state at save time', async () => {
  const docs = mockDB();
  const store = createProjectStore({
    layoutType: '3',
    furniture: [{ id: 'bed', cx: 1 }] as Furniture[],
    architecture: { walls: [[1, 2, 3, 4]] } as Architecture,
  } as Project);
  const proxy = store.getState();
  assert.throws(() => structuredClone(proxy), { name: 'DataCloneError' });
  const first = queueProjectBackup(proxy);
  proxy.layoutType = '1';
  proxy.furniture[0].cx = 7;
  const second = queueProjectBackup(proxy);
  await Promise.all([first, second]);
  assert.equal(docs.get('project:latest')!.value.layoutType, '1');
  assert.equal(docs.get('project:latest')!.value.furniture[0].cx, 7);
  assert.equal(docs.get('project:backup')!.value.layoutType, '3');
  assert.equal(docs.get('project:backup')!.value.furniture[0].cx, 1);
});
