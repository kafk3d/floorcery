import test from 'node:test';
import assert from 'node:assert/strict';
import { createProjectStore } from '../src/stores/projectStore.ts';
import { createSelectionManager } from '../src/editor/selectionManager.ts';
import { createSvgRenderer, setSvgLayerMarkup } from '../src/editor/svgRendering.ts';
import type { ProjectStore } from '../src/stores/projectStore.ts';
import type { Project } from '../src/types/project.ts';
import type { Selection } from '../src/types/editor.ts';

type ValueProject = Project & { value: number };
type ValueStore = Omit<ProjectStore, 'getState' | 'replace' | 'update' | 'subscribe'> & {
  getState: () => ValueProject;
  replace: (next: ValueProject) => ValueProject;
  update: (mutator: (draft: ValueProject) => void) => ValueProject;
  subscribe: (
    listener: (
      next: ValueProject,
      previous: ValueProject,
      meta: { revision: number; reason: string },
    ) => void,
  ) => () => boolean;
};

test('project store notifies subscribers and supports unsubscribe', () => {
  const store = createProjectStore({
    furniture: [],
    value: 1,
  } as unknown as Project) as unknown as ValueStore;
  const calls: [number, number][] = [];
  const off = store.subscribe((next, prev) => calls.push([next.value, prev.value]));
  store.update((p) => {
    p.value = 2;
  });
  off();
  store.update((p) => {
    p.value = 3;
  });
  assert.deepEqual(calls, [[2, 1]]);
  assert.equal(store.getState().value, 3);
});
test('project store guards invalid replacement', () => {
  const store = createProjectStore({ furniture: [] } as unknown as Project);
  assert.throws(() => store.replace({ foo: 1 } as never), /Invalid project/);
});
test('selection manager handles grouped additive selection', () => {
  let furniture: { id: string }[] = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const manager = createSelectionManager({ getFurniture: () => furniture });
  assert.equal(
    (manager.selectFurniture('a', { groupIds: ['a', 'b'] }) as Extract<Selection, { id: string }>)
      .id,
    'b',
  );
  assert.equal(manager.ids.size, 2);
  manager.selectFurniture('a', { additive: true, groupIds: ['a', 'b'] });
  assert.equal(manager.ids.size, 0);
  manager.selectFurniture('c');
  furniture = [];
  manager.reconcile(null);
  assert.equal(manager.ids.size, 0);
});
test('svg renderer orders stages and afterRender', () => {
  const calls: number[] = [];
  const renderer = createSvgRenderer({
    layers: [() => calls.push(1), () => calls.push(2)],
    afterRender: () => calls.push(3),
  });
  renderer.render();
  assert.deepEqual(calls, [1, 2, 3]);
  assert.equal(renderer.layerCount, 2);
});
test('svg layer avoids redundant markup replacements', () => {
  let writes = 0;
  const layer = {
    _html: 'A',
    get innerHTML() {
      return (this as { _html: string })._html;
    },
    set innerHTML(s) {
      writes++;
      (this as { _html: string })._html = s;
    },
  } as unknown as Element;
  assert.equal(setSvgLayerMarkup(layer, 'A'), true);
  assert.equal(writes, 0);
  setSvgLayerMarkup(layer, 'B');
  assert.equal(writes, 1);
});
