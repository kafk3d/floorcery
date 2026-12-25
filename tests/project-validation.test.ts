import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateProject } from '../src/services/projectValidation.ts';
import { prepareBatch } from '../src/editor/editorApi.ts';
import type { BatchInput } from '../src/editor/editorApi.ts';
import { catalog, MATS } from '../src/services/catalogIndex.ts';
const item = { id: 'chair-1', type: 'chair', cx: 300, cy: 400, w: 500, d: 500 };
test('project validation preserves legacy extensions and rejects duplicate objects and invalid dimensions', () => {
  const project = { furniture: [item], rooms: {}, customExtension: { retained: true } };
  assert.deepEqual(validateProject(project), project);
  assert.throws(() => validateProject({ ...project, furniture: [item, item] }), /unique/);
  assert.throws(() => validateProject({ ...project, furniture: [{ ...item, w: -1 }] }));
  assert.throws(() => validateProject({ ...project, furniture: [{ ...item, cx: Infinity }] }));
});
test('browser and hosted commands prepare the same atomic batch without mutating their input', () => {
  const project = { furniture: [item], rooms: {} };
  const input: BatchInput = {
    requestId: 'shared-command',
    expectedRevision: 0,
    operations: [{ type: 'updateFurniture', id: item.id, patch: { cx: 600 } }],
  };
  assert.equal(prepareBatch(input, project, catalog, MATS).next.furniture[0].cx, 600);
  assert.equal(project.furniture[0].cx, 300);
  assert.throws(
    () =>
      prepareBatch(
        { ...input, operations: [...input.operations, { type: 'removeFurniture', id: 'missing' }] },
        project,
        catalog,
        MATS,
      ),
    /Unknown object/,
  );
  assert.equal(project.furniture[0].cx, 300);
});
test('catalog exposes stable unique asset identities alongside compatible local IDs', () => {
  assert.equal(new Set(catalog.map((item) => item.assetId)).size, catalog.length);
  assert.ok(
    catalog.every((item) => item.version === 1 && ['MIT', 'CC0-1.0'].includes(item.license)),
  );
  assert.equal(catalog.filter((item) => item.license === 'CC0-1.0').length, 22);
});
