import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog, MATS, searchCatalog } from '../src/services/catalogIndex.ts';
import { prepareBatch } from '../src/editor/editorApi.ts';
import { furniturePropertyFields } from '../src/models/furnitureSpec.ts';
import { isSizePreset, sizePresetCategory } from '../src/data/furnitureSizePresets.ts';
import type { Furniture } from '../src/types/project.ts';

test('planning sizes have unique dimensions and stable planning identities', () => {
  const items = catalog.filter((item) => item.category === sizePresetCategory);
  assert.ok(items.length >= 240);
  assert.ok(new Set(items.map((item) => item.id.split(':')[2])).size >= 30);
  assert.equal(
    new Set(items.map((item) => [item.type, item.w, item.d, item.h].join(':'))).size,
    items.length,
  );
  for (const item of items) {
    assert.ok(isSizePreset(item.id));
    assert.equal(item.identity, 'generic');
    assert.equal(item.dimensionSource, 'planning_preset');
    assert.equal(item.representation, 'procedural');
    assert.equal(item.product, undefined);
    assert.ok(item.rooms.length);
    assert.ok([item.w, item.d, item.h!].every((value) => Number.isInteger(value) && value > 0));
    const height = furniturePropertyFields({
      ...item,
      catalogItemId: item.id,
    } as unknown as Furniture).find((field) => field.key === 'h');
    assert.equal(height!.value, item.h, item.id);
  }
});

test('agents can find fitting sizes and place the selected dimensions', () => {
  const options = {
    category: sizePresetCategory,
    section: 'storage',
    room: 'entry',
    query: 'shoe cabinet',
    maxDepth: 210,
    maxHeight: 1050,
  };
  const results = searchCatalog(catalog, options);
  assert.deepEqual(
    results.map(({ w }) => w),
    [450, 550, 650],
  );
  const [item] = results;
  const { next } = prepareBatch(
    {
      requestId: 'place-shoe-cabinet',
      expectedRevision: 0,
      operations: [{ type: 'addFurniture', catalogId: item.id, cx: 1000, cy: 1000 }],
    },
    { rooms: {}, furniture: [] },
    catalog,
    MATS,
  );
  const [placed] = next.furniture;
  assert.deepEqual([placed.w, placed.d, placed.h], [450, 170, 950]);
  assert.equal(placed.catalogItemId, item.id);
});
