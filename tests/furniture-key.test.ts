import test from 'node:test';
import assert from 'node:assert/strict';
import { furnitureKey } from '../src/models/furnitureKey.ts';
import type { Furniture } from '../src/types/project.ts';

const piece = (id: string, type: string, cx: number, cy: number, w = 600, d = 600): Furniture => ({
  id,
  type,
  name: id,
  cx,
  cy,
  w,
  d,
  rot: 0,
});
const bed = piece('bed', 'bed', 1000, 1000, 1600, 2000),
  table = piece('table', 'table', 5000, 1000, 1400, 800),
  counter = piece('counter', 'counter', 5000, 5000, 2400, 600),
  chair = piece('chair', 'chair', 8000, 8000, 500, 500),
  sink = piece('sink', 'ksink', 9000, 9000);
const keys = (furniture: Furniture[], around = {}): Record<string, string> =>
  Object.fromEntries(
    furniture.map((item, rank) => [
      item.id,
      furnitureKey(item, { furniture, rank, ceiling: 2.5, ...around }),
    ]),
  );
const changed = (before: Record<string, string>, after: Record<string, string>): string[] =>
  Object.keys(after).filter((id) => after[id] !== before[id]);
const plan = [bed, table, counter, chair, sink],
  before = keys(plan);

test('changing a piece rebuilds that piece only', () => {
  assert.deepEqual(changed(before, keys(structuredClone(plan))), []);
  assert.deepEqual(changed(before, keys([{ ...bed, w: 1800 }, ...plan.slice(1)])), ['bed']);
  assert.deepEqual(changed(before, keys([{ ...bed, color: '#884422' }, ...plan.slice(1)])), [
    'bed',
  ]);
});

test('a piece drawn differently because of its neighbour is rebuilt too', () => {
  const beside = { ...chair, cx: 5000, cy: 1700 },
    fitted = { ...sink, cx: 5000, cy: 5000 };
  assert.deepEqual(changed(before, keys([bed, table, counter, beside, sink])), ['table', 'chair']);
  assert.deepEqual(changed(before, keys([bed, table, counter, chair, fitted])), [
    'counter',
    'sink',
  ]);
});

test('the ceiling, the share of light and the drawing order count', () => {
  const all = plan.map(({ id }) => id),
    light = { light: 'circuit', share: 1 };
  assert.deepEqual(changed(before, keys(plan, { ceiling: 2.7 })), all);
  assert.deepEqual(changed(before, keys(plan, { light })), all);
  assert.deepEqual(
    changed(keys(plan, { light }), keys(plan, { light: { ...light, share: 0.5 } })),
    all,
  );
  assert.deepEqual(changed(before, keys(plan.slice(1))), all.slice(1));
});
