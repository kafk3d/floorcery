import test from 'node:test';
import assert from 'node:assert/strict';
import {
  furniturePropertyFields,
  validateFurnitureProperties,
} from '../src/models/furnitureSpec.ts';
import { doorSwing } from '../src/architecture/core/doorSwing.ts';
import { openingSchema } from '../src/editor/projectGeometry.ts';
import { architectureSchema } from '../src/services/projectValidation.ts';
import type { Furniture, Pair, Rect } from '../src/types/project.ts';

const closedField = (item: Partial<Furniture>) =>
  furniturePropertyFields(item as Furniture).find(({ key }) => key === 'startsClosed');

test('only doors that start open in 3D offer to start closed', () => {
  assert.equal(closedField({ type: 'dooropen' })?.value, false);
  assert.equal(closedField({ type: 'doorentry', startsClosed: true })?.value, true);
  for (const type of ['door', 'doordouble', 'doorslide', 'doorfold', 'doorglass', 'window', 'sofa'])
    assert.equal(closedField({ type }), undefined, type);
  assert.throws(
    () => validateFurnitureProperties({ type: 'sofa' } as Furniture, { startsClosed: true }),
    RangeError,
  );
});

test('an existing door closes along its opening and starts as the plan draws it', () => {
  const along: Pair = [1, 0],
    across: Pair = [0, -1],
    rect: Rect = [0, 0, 900, 70];
  const drawnOpen = { rect, c: along, o: across },
    drawnShut = { rect, c: across, o: along };
  for (const door of [drawnOpen, drawnShut]) {
    const { shut, open } = doorSwing(door);
    assert.deepEqual([shut, open], [along, across]);
    assert.equal(doorSwing({ ...door, startsClosed: true }).startsClosed, true);
    assert.equal(doorSwing({ ...door, startsClosed: false }).startsClosed, false);
  }
  assert.equal(doorSwing(drawnOpen).startsClosed, false);
  assert.equal(doorSwing(drawnShut).startsClosed, true);
  assert.deepEqual(doorSwing({ rect: [0, 0, 70, 900], c: [0, 1], o: [1, 0] }).shut, [0, 1]);
});

test('starting closed is a yes or no choice on existing doors and wall openings', () => {
  const door = { rect: [0, 0, 770, 70], h: [0, 0], c: [1, 0], o: [0, 1], len: 770 };
  const doors = (startsClosed: unknown) =>
    architectureSchema.safeParse({ doors: [{ ...door, startsClosed }] }).success;
  assert.equal(doors(true), true);
  assert.equal(doors(undefined), true);
  assert.equal(doors('yes'), false);
  const opening = { id: 'cupboard', wallId: 'w1', offset: 500, width: 800, type: 'dooropen' };
  assert.equal(openingSchema.parse({ ...opening, startsClosed: true }).startsClosed, true);
  assert.equal(openingSchema.safeParse({ ...opening, startsClosed: 1 }).success, false);
});
