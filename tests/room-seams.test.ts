import test from 'node:test';
import assert from 'node:assert/strict';
import {
  distanceToPolygon,
  pointInPolygon,
  roomSeamQuads,
} from '../src/architecture/core/roomSeams.ts';
import type { LegacyWall, Polygon, Room } from '../src/types/project.ts';

const hallway = {
  id: 'hallway',
  poly: [
    [2200, 3500],
    [3300, 3500],
    [3300, 5600],
    [2200, 5600],
  ],
} as Pick<Room, 'id' | 'poly'>;
const living = {
  id: 'living',
  poly: [
    [3400, 0],
    [8000, 0],
    [8000, 5600],
    [3400, 5600],
  ],
} as Pick<Room, 'id' | 'poly'>;
const balcony = {
  id: 'balcony',
  poly: [
    [8000, 0],
    [9500, 0],
    [9500, 5600],
    [8000, 5600],
  ],
} as Pick<Room, 'id' | 'poly'>;
const outdoor = (room: Pick<Room, 'id'>): boolean => room.id === 'balcony';
const wall = (x0: number, y0: number, x1: number, y1: number): LegacyWall => [x0, y0, x1, y1, 'n'];

test('an open threshold between two rooms gets a strip that meets the neighbour', () => {
  const quads = roomSeamQuads({ rooms: [hallway, living], walls: [], outdoor });
  const hall = quads.get('hallway');
  assert.ok(hall, 'hallway has seam strips');
  const east = hall.find((quad) => quad.every(([x]) => x >= 3300));
  assert.ok(east, 'strip leaves the hallway eastward');
  assert.deepEqual(east[0], [3300, 3500]);
  assert.deepEqual(east[1], [3300, 5600]);
  assert.ok(east.every(([x]) => x <= 3350));
});

test('an opening onto a balcony gets no strip and the balcony stays uncovered', () => {
  const quads = roomSeamQuads({ rooms: [living, balcony], walls: [], outdoor });
  assert.ok(!quads.has('balcony'));
  for (const quad of quads.get('living') || [])
    assert.ok(
      quad.every(([x]) => x <= 8000),
      'no strip reaches into the balcony',
    );
});

test('a strip that would lie outside the building without a wall is dropped', () => {
  const quads = roomSeamQuads({ rooms: [living], walls: [], outdoor: () => false });
  assert.equal(quads.get('living'), undefined);
});

test('an exterior edge inside a wall keeps its strip, which then hides in the wall', () => {
  const quads = roomSeamQuads({
    rooms: [living],
    walls: [wall(8000, -125, 8250, 5725)],
    outdoor: () => false,
  });
  assert.ok(quads.get('living')!.some((quad) => quad.every(([x]) => x >= 8000)));
});

test('strips never overlap a stair opening', () => {
  const stairs = [
    {
      poly: [
        [3250, 3600],
        [3420, 3600],
        [3420, 4000],
        [3250, 4000],
      ],
    },
  ] as Pick<Room, 'poly'>[];
  const quads = roomSeamQuads({
    rooms: [hallway, living],
    walls: [],
    voids: stairs,
    outdoor,
  });
  for (const quad of quads.get('hallway') || [])
    assert.ok(quad.every(([x, y]) => !(x > 3250 && x < 3420 && y > 3600 && y < 4000)));
});

test('point and distance helpers handle concave rooms', () => {
  const l: Polygon = [
    [0, 0],
    [2000, 0],
    [2000, 1000],
    [1000, 1000],
    [1000, 2000],
    [0, 2000],
  ];
  assert.equal(pointInPolygon([500, 500], l), true);
  assert.equal(pointInPolygon([1500, 1500], l), false);
  assert.equal(distanceToPolygon([1500, 1500], l), 500);
  assert.equal(distanceToPolygon([500, 500], l), 0);
});
