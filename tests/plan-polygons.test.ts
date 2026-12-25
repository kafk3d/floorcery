import test from 'node:test';
import assert from 'node:assert/strict';
import { movePolygonHandle, validPlanPolygon } from '../src/editor/planPolygons.ts';
import { resizeArchitecture } from '../src/models/houseGeometry.ts';
import type { Pair, Polygon, Room } from '../src/types/project.ts';

test('simple polygons allow collinear corners and reject crossings and retraced edges', () => {
  assert.ok(
    validPlanPolygon([
      [0, 0],
      [50, 0],
      [100, 0],
      [100, 100],
      [0, 100],
    ]),
  );
  assert.ok(
    validPlanPolygon([
      [0, 0],
      [100, 0],
      [100, 100],
      [50, 50],
      [0, 100],
    ]),
  );
  assert.equal(
    validPlanPolygon([
      [0, 0],
      [100, 100],
      [20, 100],
      [80, 0],
    ]),
    false,
  );
  assert.equal(
    validPlanPolygon([
      [0, 0],
      [100, 0],
      [50, 0],
      [100, 100],
      [0, 100],
    ]),
    false,
  );
  assert.equal(
    validPlanPolygon([
      [0, 0],
      [100, 0],
      [100, 100],
      [50, 0],
      [0, 100],
    ]),
    false,
  );
});

test('moving an edge projects the drag onto its normal and leaves other corners in place', () => {
  const poly: Polygon = [
    [0, 0],
    [100, 0],
    [100, 100],
    [0, 100],
  ];
  assert.deepEqual(movePolygonHandle(poly, { kind: 'edge', index: 3 }, 25, 30), [
    [25, 0],
    [100, 0],
    [100, 100],
    [25, 100],
  ]);
});

test('resizing a house transforms area annotations with the room geometry', () => {
  const poly: Polygon = [
    [100, 100],
    [1000, 100],
    [1000, 1000],
    [100, 1000],
  ];
  const areas: Polygon[] = [poly.map(([x, y]): Pair => [x, y])];
  const architecture = {
    rooms: [{ poly } as Room],
    walls: [],
    doors: [],
    windows: [],
    slides: [],
  };
  resizeArchitecture(architecture, [], [], 1800, 2700, areas);
  assert.deepEqual(areas, [architecture.rooms[0].poly]);
  assert.deepEqual(areas[0][2], [1900, 2800]);
});
