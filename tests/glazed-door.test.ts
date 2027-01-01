import test from 'node:test';
import assert from 'node:assert/strict';
import { doorPane, hasDoorGlass } from '../src/architecture/core/doorGlass.ts';
import { daylitRooms } from '../src/architecture/core/daylitRooms.ts';
import { sunPatches, sunShadows } from '../src/architecture/core/sunPatches.ts';
import { isSwingDoor } from '../src/architecture/core/walkOpenings.ts';
import { openingSchema } from '../src/editor/projectGeometry.ts';
import { furnitureDoorSwings } from '../src/insights/geometry.ts';
import {
  furniturePropertyFields,
  validateFurnitureProperties,
} from '../src/models/furnitureSpec.ts';
import { architectureSchema } from '../src/services/projectValidation.ts';
import type { Furniture, Polygon, Project } from '../src/types/project.ts';

const door = { id: 'door', type: 'doorglazed', cx: 2500, cy: 4100, w: 900, d: 100, rot: 0 };
const square: Polygon = [
  [0, 0],
  [5000, 0],
  [5000, 4000],
  [0, 4000],
];
const noon = { azimuth: Math.PI, altitude: Math.PI / 4 };

test('the pane is centred in the leaf and never reaches its edges', () => {
  assert.deepEqual(doorPane(830, 2040), { left: 165, right: 665, low: 400, high: 1800 });
  assert.deepEqual(doorPane(830, 2040, { glassWidth: 300, glassHeight: 600, glassSill: 1000 }), {
    left: 265,
    right: 565,
    low: 1000,
    high: 1600,
  });
  assert.deepEqual(doorPane(830, 2040, { glassWidth: 2000, glassHeight: 3000, glassSill: 0 }), {
    left: 60,
    right: 770,
    low: 60,
    high: 1980,
  });
  const small = doorPane(500, 1000, { glassSill: 2000 });
  assert.deepEqual(small, { left: 60, right: 440, low: 840, high: 940 });
});

test('a glazed door swings, can start closed and has its own pane settings', () => {
  assert.equal(isSwingDoor(door), true);
  assert.equal(furnitureDoorSwings({ furniture: [door] } as Partial<Project> as Project).length, 1);
  const fields = (item: Partial<Furniture>) =>
    Object.fromEntries(
      furniturePropertyFields(item as Furniture).map((field) => [
        field.key,
        'value' in field ? field.value : null,
      ]),
    );
  assert.deepEqual(fields(door), {
    startsClosed: false,
    glassWidth: 500,
    glassHeight: 1400,
    glassSill: 400,
  });
  assert.equal(fields({ ...door, w: 500 }).glassWidth, 380);
  assert.equal('glassWidth' in fields({ ...door, type: 'dooropen' }), false);
  assert.doesNotThrow(() => validateFurnitureProperties(door, { glassWidth: 400 }));
  assert.throws(() => validateFurnitureProperties(door, { glassWidth: 5 }), RangeError);
  assert.throws(
    () => validateFurnitureProperties({ ...door, type: 'dooropen' }, { glassWidth: 400 }),
    RangeError,
  );
});

test('agents and saved plans can describe a pane on wall openings and existing doors', () => {
  const opening = { id: 'glazed', wallId: 'w1', offset: 500, width: 830, type: 'doorglazed' };
  assert.equal(openingSchema.parse({ ...opening, glassHeight: 900 }).glassHeight, 900);
  assert.equal(openingSchema.safeParse({ ...opening, glassHeight: 9 }).success, false);
  const existing = { rect: [0, 0, 830, 70], h: [0, 0], c: [1, 0], o: [0, 1], len: 830 },
    accepts = (more: object) =>
      architectureSchema.safeParse({ doors: [{ ...existing, ...more }] }).success;
  assert.equal(accepts({ glazed: true, glassWidth: 500, glassHeight: 1400, glassSill: 400 }), true);
  assert.equal(accepts({ glazed: 'yes' }), false);
  assert.equal(accepts({ glazed: true, glassSill: 10 }), false);
  assert.equal(hasDoorGlass({ glazed: true }), true);
  assert.equal(hasDoorGlass({ type: 'door' }), false);
});

test('the pane settings tell agents their unit and default size', () => {
  const { glassWidth, glassHeight, glassSill } = openingSchema.shape;
  assert.match(glassWidth.description ?? '', /in mm, 500 by default/);
  assert.match(glassHeight.description ?? '', /in mm, 1400 by default/);
  assert.match(glassSill.description ?? '', /in mm, 400 by default/);
});

test('sunlight comes in through the pane only', () => {
  const room = { id: 'living', poly: square },
    [patch] = sunPatches({ furniture: [door], rooms: [room] }, noon),
    xs = patch.poly.map(([x]) => x),
    ys = patch.poly.map(([, y]) => y);
  assert.deepEqual([Math.min(...xs), Math.max(...xs)].map(Math.round), [2250, 2750]);
  assert.deepEqual([Math.max(...ys), Math.min(...ys)].map(Math.round), [3650, 2250]);
  assert.deepEqual([...daylitRooms({ rooms: [room], furniture: [door] })], ['living']);
  const inner = {
    id: 'inner',
    type: 'partition' as const,
    start: { x: 0, y: 4100 },
    end: { x: 5000, y: 4100 },
    thickness: 100,
    height: 2700,
  };
  assert.deepEqual(
    sunShadows({ furniture: [door], walls: [inner] }, noon).map(({ id }) => id),
    ['inner'],
  );
});
