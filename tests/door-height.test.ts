import test from 'node:test';
import assert from 'node:assert/strict';
import { doorTop } from '../src/architecture/core/doorHeight.ts';
import { architectureSchema } from '../src/services/projectValidation.ts';

test('door heights default to 2100 mm and reach the ceiling on request', () => {
  assert.equal(doorTop({}, 2500), 2100);
  assert.equal(doorTop({ height: 2040 }, 2500), 2040);
  assert.equal(doorTop({ height: 2300 }, 2500), 2300);
  assert.equal(doorTop({ height: 2500 }, 2500), 2500);
  assert.equal(doorTop({ height: 3000 }, 2500), 2500);
  const door = { rect: [0, 0, 770, 70], h: [0, 0], c: [1, 0], o: [0, 1], len: 770 };
  assert.equal(architectureSchema.safeParse({ doors: [{ ...door, height: 2500 }] }).success, true);
  assert.equal(architectureSchema.safeParse({ doors: [{ ...door, height: 200 }] }).success, false);
});
