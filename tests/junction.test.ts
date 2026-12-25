import test from 'node:test';
import assert from 'node:assert/strict';
import {
  insertWallAtJunctions,
  intersectCenterlines,
  snapToJunction,
} from '../src/architecture/core/junctionEngine.ts';
import type { LegacyWall, Wall } from '../src/types/project.ts';
const W = (id: string, x0: number, y0: number, x1: number, y1: number) =>
  ({
    id,
    start: { x: x0, y: y0 },
    end: { x: x1, y: y1 },
    thickness: 180,
    height: 2800,
    type: 'partition',
  }) as Wall;
test('X crossing splits centerlines into four segments and retains the first ID', () => {
  const r = insertWallAtJunctions([W('old', 0, 500, 2000, 500)], W('new', 1000, -500, 1000, 1500));
  assert.equal(r.angledWalls.length, 4);
  assert.equal(r.junctions[0].kind, 'X');
  assert.deepEqual(
    r.angledWalls.map((x) => x.id),
    ['old', 'old-j1', 'new', 'new-j1'],
  );
  for (const w of r.angledWalls)
    assert.ok([w.start, w.end].some((p) => p.x === 1000 && p.y === 500));
});
test('T junction splits the horizontal wall at the perpendicular connection', () => {
  const r = insertWallAtJunctions([W('old', 0, 500, 2000, 500)], W('new', 1000, 500, 1000, 1500));
  assert.equal(r.angledWalls.length, 3);
  assert.equal(r.junctions[0].kind, 'T');
  assert.deepEqual(r.angledWalls[0].end, { x: 1000, y: 500 });
  assert.deepEqual(r.angledWalls[1].start, { x: 1000, y: 500 });
});
test('Angled intersections split into four segments at the centerlines', () => {
  const r = insertWallAtJunctions([W('a', 0, 0, 2000, 2000)], W('b', 0, 2000, 2000, 0));
  assert.equal(r.angledWalls.length, 4);
  for (const w of r.angledWalls)
    assert.ok([w.start, w.end].some((p) => p.x === 1000 && p.y === 1000));
});
test('Legacy walls with protected openings remain unsplit', () => {
  const legacy: LegacyWall[] = [[0, 410, 2000, 590, 'n']];
  const r = insertWallAtJunctions([], W('new', 1000, -500, 1000, 1500), legacy, {
    canSplitLegacy: () => false,
  });
  assert.deepEqual(r.legacyWalls, legacy);
  assert.equal(r.angledWalls.length, 1);
});
test('Legacy walls split along the centerline when safe', () => {
  const r = insertWallAtJunctions([], W('new', 1000, -500, 1000, 1500), [[0, 410, 2000, 590, 'n']]);
  assert.equal(r.legacyWalls.length, 2);
  assert.equal(r.angledWalls.length, 2);
  assert.deepEqual(r.legacyWalls[0], [0, 410, 1000, 590, 'n']);
  assert.deepEqual(r.legacyWalls[1], [1000, 410, 2000, 590, 'n']);
  assert.deepEqual(r.legacyMap[0], [0, 1]);
});
test('Junction snapping projects onto existing wall centerlines', () => {
  assert.deepEqual(snapToJunction({ x: 900, y: 550 }, [], [W('a', 0, 500, 2000, 500)], 100), {
    x: 900,
    y: 500,
  });
});
test('Parallel segments produce no false junctions', () => {
  assert.equal(intersectCenterlines(W('a', 0, 0, 1000, 0), W('b', 0, 100, 1000, 100)), null);
});
test('Tiny segments near endpoints are not split', () => {
  const r = insertWallAtJunctions([W('a', 0, 0, 1000, 0)], W('b', 50, -500, 50, 500));
  assert.equal(r.angledWalls.length, 2);
  assert.equal(r.angledWalls[0].id, 'a');
  assert.equal(r.angledWalls[1].id, 'b');
});
