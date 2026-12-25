import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateFurnitureSnap, wallSegmentsFromPlan } from '../src/furniture/core/snapEngine.ts';
import type { Furniture, Wall } from '../src/types/project.ts';
const f = (
  id: string,
  cx: number,
  cy: number,
  w: number = 400,
  d: number = 300,
  rot: number = 0,
): Pick<Furniture, 'id' | 'cx' | 'cy' | 'w' | 'd' | 'rot'> => ({ id, cx, cy, w, d, rot });
test('Furniture centers snap on the X axis', () => {
  const r = calculateFurnitureSnap(f('a', 0, 0), { x: 990, y: 0 }, [f('b', 1000, 0)], [], 30, {
    wallSnap: false,
  });
  assert.equal(r.x, 1000);
  assert.ok(r.guides.some((g) => g.axis === 'x'));
});
test('Furniture left and right edges snap', () => {
  const r = calculateFurnitureSnap(f('a', 0, 0), { x: 1390, y: 0 }, [f('b', 1000, 0)], [], 30, {
    wallSnap: false,
  });
  assert.equal(r.x, 1400);
});
test('Smart snapping can be disabled', () => {
  const r = calculateFurnitureSnap(f('a', 0, 0), { x: 990, y: 0 }, [f('b', 1000, 0)], [], 30, {
    wallSnap: false,
    furnitureSnap: false,
  });
  assert.equal(r.x, 990);
  assert.equal(r.guides.length, 0);
});
test('Horizontal wall snapping accounts for wall thickness', () => {
  const walls = wallSegmentsFromPlan([[0, 0, 3000, 200]]);
  const r = calculateFurnitureSnap(f('a', 500, 400), { x: 500, y: 402 }, [], walls, 110, {
    furnitureSnap: false,
  });
  assert.equal(r.y, 350);
  assert.equal(r.guides[0].axis, 'wall');
});
test('Angled wall snapping follows the wall normal', () => {
  const walls = wallSegmentsFromPlan([], [
    { start: { x: 0, y: 0 }, end: { x: 2000, y: 2000 }, thickness: 200 },
  ] as Wall[]);
  const r = calculateFurnitureSnap(f('a', 0, 0, 200, 200), { x: 900, y: 1100 }, [], walls, 100, {
    furnitureSnap: false,
  });
  assert.equal(r.guides[0].axis, 'wall');
});
test('Rotated furniture snapping uses projected bounds', () => {
  const r = calculateFurnitureSnap(
    f('a', 0, 0, 400, 200, 90),
    { x: 1000, y: 0 },
    [f('b', 1000, 0)],
    [],
    20,
    { wallSnap: false },
  );
  assert.equal(r.x, 1000);
});
