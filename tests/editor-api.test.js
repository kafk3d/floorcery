import test from 'node:test';
import assert from 'node:assert/strict';
import { createEditorApi } from '../src/editor/editorApi.js';
import { createHistoryManager } from '../src/editor/historyManager.js';

function fixture({ flush = async () => {} } = {}) {
  let state = {
      furniture: [],
      rooms: { living: { name: 'Living', mat: 'wood' } },
      architecture: { wallSegments: [] },
    },
    revision = 0,
    busy = false;
  const history = createHistoryManager();
  const api = createEditorApi({
    getState: () => state,
    getRevision: () => revision,
    getCatalog: () => [
      { id: 'builtin:1:0', type: 'sofa', name: 'Sofa', w: 2200, d: 900, color: '#eeeeee' },
      { id: 'builtin:2:0', type: 'counter', name: 'Counter', w: 1800, d: 600, color: '#eeeeee' },
    ],
    materials: { wood: {}, tile: {} },
    transact(next) {
      const before = history.snapshot(state);
      state = next;
      const changed = history.record(before, state);
      if (changed) revision++;
      return changed;
    },
    undo() {
      state = history.undo(state);
      revision++;
    },
    isBusy: () => busy,
    flush,
  });
  const batch = (operations, requestId = 'batch-1') => ({
    requestId,
    expectedRevision: revision,
    operations,
  });
  return {
    api,
    batch,
    history,
    state: () => state,
    manualEdit() {
      state.rooms.living.name = 'Manual';
      revision++;
    },
    setBusy(value) {
      busy = value;
    },
  };
}
const add = { type: 'addFurniture', catalogId: 'builtin:1:0', id: 'sofa-1', cx: 2000, cy: 1800 };

test('agent catalog exposes property limits and applies detailed furniture options atomically', async () => {
  const c = fixture();
  const [counter] = c.api.search_catalog({ query: 'counter' });
  assert.equal(counter.properties.find((field) => field.key === 'h').min, 400);
  await c.api.apply_batch(
    c.batch([
      { ...add, catalogId: 'builtin:2:0', id: 'counter-1' },
      {
        type: 'updateFurniture',
        id: 'counter-1',
        patch: { h: 900, uppers: false, fixtures: false, topColor: '#fffafa' },
      },
    ]),
  );
  assert.equal(c.state().furniture[0].h, 900);
  assert.equal(c.state().furniture[0].fixtures, false);
  const before = structuredClone(c.state());
  assert.throws(
    () =>
      c.api.apply_batch(
        c.batch([{ type: 'updateFurniture', id: 'counter-1', patch: { h: 50 } }], 'bad-height'),
      ),
    (error) => error.code === 'INVALID_PROPERTY',
  );
  assert.deepEqual(c.state(), before);
  assert.equal(c.history.undoCount, 1);
});
test('agent batch creates and edits furniture and finishes atomically as one undo step', async () => {
  const c = fixture(),
    before = structuredClone(c.state());
  const result = await c.api.apply_batch(
    c.batch([
      add,
      { type: 'updateFurniture', id: 'sofa-1', patch: { rot: 90 } },
      { type: 'updateRoom', id: 'living', patch: { mat: 'tile' } },
    ]),
  );
  assert.equal(result.persistence, 'saved');
  assert.deepEqual(result.created, ['sofa-1']);
  assert.equal(c.state().furniture[0].rot, 90);
  assert.equal(c.state().rooms.living.mat, 'tile');
  assert.equal(c.history.undoCount, 1);
  await c.api.undo_agent_batch({ expectedRevision: result.revision });
  assert.deepEqual(c.state(), before);
});
test('a later invalid operation leaves state, history and revision untouched', () => {
  const c = fixture(),
    before = c.api.get_project();
  assert.throws(
    () => c.api.apply_batch(c.batch([add, { type: 'removeFurniture', id: 'missing' }])),
    { code: 'NOT_FOUND' },
  );
  assert.deepEqual(c.api.get_project(), before);
  assert.equal(c.history.undoCount, 0);
});
test('stale revisions and manual interactions are rejected before mutating', () => {
  const c = fixture(),
    batch = c.batch([add]);
  c.manualEdit();
  assert.throws(() => c.api.apply_batch(batch), { code: 'REVISION_CONFLICT' });
  c.setBusy(true);
  assert.throws(() => c.api.apply_batch(c.batch([add])), { code: 'BUSY' });
  assert.equal(c.state().furniture.length, 0);
});
test('identical retries create furniture once and return the original result', async () => {
  const c = fixture(),
    batch = c.batch([add]);
  const first = await c.api.apply_batch(batch);
  c.manualEdit();
  assert.deepEqual(await c.api.apply_batch(batch), first);
  assert.equal(c.state().furniture.length, 1);
  assert.equal(c.history.undoCount, 1);
  assert.throws(() => c.api.apply_batch({ ...batch, label: 'different' }), {
    code: 'REQUEST_ID_REUSED',
  });
});
test('invalid dimensions, unknown fields and materials cannot change the document', () => {
  const c = fixture();
  for (const operation of [
    { type: 'updateFurniture', id: 'x', patch: { w: -1 } },
    { ...add, url: 'https://example.com' },
    { type: 'updateRoom', id: 'living', patch: { mat: 'missing' } },
  ])
    assert.throws(() => c.api.apply_batch(c.batch([operation])));
  assert.equal(c.history.undoCount, 0);
  assert.equal(c.state().furniture.length, 0);
});
test('agent undo cannot erase an intervening manual edit', async () => {
  const c = fixture();
  await c.api.apply_batch(c.batch([add]));
  c.manualEdit();
  await assert.rejects(c.api.undo_agent_batch({ expectedRevision: c.api.get_project().revision }), {
    code: 'UNDO_CONFLICT',
  });
  assert.equal(c.state().rooms.living.name, 'Manual');
});
test('persistence failure reports committed edits without replaying them', async () => {
  const c = fixture({
      flush: async () => {
        throw Error('quota');
      },
    }),
    batch = c.batch([add]);
  const result = await c.api.apply_batch(batch);
  assert.equal(result.changed, true);
  assert.equal(result.persistence, 'failed');
  assert.deepEqual(await c.api.apply_batch(batch), result);
  assert.equal(c.history.undoCount, 1);
});
