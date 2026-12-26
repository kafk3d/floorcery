import test from 'node:test';
import assert from 'node:assert/strict';
import { doorHeights } from '../src/architecture/core/doorHeight.ts';
import { architectureSchema } from '../src/services/projectValidation.ts';

test('door heights default to 2100 mm and reach the ceiling on request', () => {
  assert.deepEqual(doorHeights({}, 2500), { head: 2100, leaf: 2050 });
  assert.deepEqual(doorHeights({ height: 2300 }, 2500), { head: 2300, leaf: 2250 });
  assert.deepEqual(doorHeights({ height: 2500 }, 2500), { head: 2500, leaf: 2490 });
  assert.deepEqual(doorHeights({ height: 3000 }, 2500), { head: 2500, leaf: 2490 });
  const door = { rect: [0, 0, 770, 70], h: [0, 0], c: [1, 0], o: [0, 1], len: 770 };
  assert.equal(architectureSchema.safeParse({ doors: [{ ...door, height: 2500 }] }).success, true);
  assert.equal(architectureSchema.safeParse({ doors: [{ ...door, height: 200 }] }).success, false);
});
