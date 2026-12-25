import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkFurnitureCollision,
  overlapSAT,
  polygonForFurniture,
  polygonForWall,
} from '../src/furniture/core/collisionEngine.ts';
import type { PlanWall } from '../src/furniture/core/collisionEngine.ts';
import type { Furniture } from '../src/types/project.ts';
const f = (
  id: string,
  cx: number,
  cy: number,
  rot: number = 0,
  type: string = 'sofa',
): Pick<Furniture, 'id' | 'cx' | 'cy' | 'w' | 'd' | 'rot' | 'type'> => ({
  id,
  cx,
  cy,
  w: 800,
  d: 600,
  rot,
  type,
});
test('separated furniture has no collision', () =>
  assert.deepEqual(
    checkFurnitureCollision(f('a', 0, 0), [f('b', 3000, 0)], [], { clearance: 600 }),
    [],
  ));
test('intersecting furniture is collision', () =>
  assert.equal(
    checkFurnitureCollision(f('a', 0, 0), [f('b', 100, 0)], [])[0].severity,
    'collision',
  ));
test('nearby furniture warns of clearance', () =>
  assert.equal(
    checkFurnitureCollision(f('a', 0, 0), [f('b', 1200, 0)], [])[0].severity,
    'clearance',
  ));
test('rotated overlap checked with SAT', () =>
  assert.equal(
    overlapSAT(polygonForFurniture(f('a', 0, 0, 45)), polygonForFurniture(f('b', 550, 0))),
    true,
  ));
test('wall rectangle penetration detected', () =>
  assert.equal(
    checkFurnitureCollision(f('a', 0, 0), [], [[-2000, -120, 2000, 120]])[0].type,
    'wall',
  ));
test('angled wall penetration detected', () =>
  assert.equal(
    checkFurnitureCollision(f('a', 0, 0), [], [
      { start: { x: -1000, y: -1000 }, end: { x: 1000, y: 1000 }, thickness: 200 },
    ] as PlanWall[])[0].severity,
    'collision',
  ));
test('window and doors excluded', () =>
  assert.deepEqual(checkFurnitureCollision(f('a', 0, 0), [f('b', 0, 0, 0, 'dooropen')], []), []));
test('wall polygon uses thickness', () =>
  assert.equal(
    polygonForWall({ start: { x: 0, y: 0 }, end: { x: 1000, y: 0 }, thickness: 200 } as PlanWall)[0]
      .y,
    100,
  ));
test('contact is not collision', () =>
  assert.equal(
    overlapSAT(polygonForFurniture(f('a', 0, 0)), polygonForFurniture(f('b', 800, 0))),
    false,
  ));

const partition = {
  id: 'partition',
  start: { x: -2000, y: 0 },
  end: { x: 2000, y: 0 },
  thickness: 100,
  type: 'partition',
} as PlanWall;
const doorway = { id: 'door', type: 'dooropen', cx: 0, cy: 0, w: 800, d: 100, rot: 0 };
const wardrobe = { id: 'wardrobe', type: 'wardrobe', cx: 0, cy: -350, w: 800, d: 600, rot: 0 };
const sofa = { id: 'sofa', type: 'sofa', cx: 0, cy: 350, w: 800, d: 600, rot: 0 };

test('furniture on the far side of a solid wall has no clearance warning', () =>
  assert.deepEqual(
    checkFurnitureCollision(wardrobe, [wardrobe, sofa], [partition], { clearance: 600 }),
    [],
  ));
test('a doorway in the wall keeps the clearance warning across the opening', () =>
  assert.equal(
    checkFurnitureCollision(wardrobe, [wardrobe, sofa, doorway], [partition], {
      clearance: 600,
    })[0].severity,
    'clearance',
  ));
test('a window in the wall does not open the line between furniture', () =>
  assert.deepEqual(
    checkFurnitureCollision(
      wardrobe,
      [wardrobe, sofa, { ...doorway, id: 'window', type: 'windowstandard' }],
      [partition],
      { clearance: 600 },
    ),
    [],
  ));
test('overlap through a wall is still a collision', () =>
  assert.equal(
    checkFurnitureCollision(
      { ...wardrobe, cy: -10 },
      [{ ...wardrobe, id: 'other', cy: 30 }],
      [partition],
    )[0].severity,
    'collision',
  ));

const unit = (
  id: string,
  cx: number,
  cy: number,
  w: number = 400,
  type: string = 'basecabinet',
  d: number = 600,
): Pick<Furniture, 'id' | 'type' | 'cx' | 'cy' | 'w' | 'd' | 'rot'> => ({
  id,
  type,
  cx,
  cy,
  w,
  d,
  rot: 0,
});
const fridge = unit('fridge', 550, 0, 700, 'fridge', 700);
const chairInFront = { id: 'chair', type: 'chair', cx: 0, cy: 550, w: 500, d: 500, rot: 0 };

test('base cabinet and fridge standing side by side at 0 mm are not a clearance warning', () =>
  assert.deepEqual(checkFurnitureCollision(unit('base', 0, 0), [unit('base', 0, 0), fridge]), []));
test('something standing in front of a kitchen unit is still a clearance warning', () =>
  assert.equal(
    checkFurnitureCollision(unit('base', 0, 0), [unit('base', 0, 0), chairInFront])[0].severity,
    'clearance',
  ));
test('side-by-side kitchen units keep a gap larger than a joint as a warning', () =>
  assert.equal(
    checkFurnitureCollision(unit('base', 0, 0), [unit('base', 0, 0), unit('far', 700, 0)])[0]
      .severity,
    'clearance',
  ));
test('units in one run do not warn across the middle unit', () => {
  const run = [0, 400, 800, 1200].map((x, i) => unit(`u${i}`, x, 0));
  assert.deepEqual(checkFurnitureCollision(run[0], run), []);
});
test('a units run keeps the overlap collision', () =>
  assert.equal(
    checkFurnitureCollision(unit('a', 0, 0), [unit('a', 0, 0), unit('b', 350, 0)])[0].severity,
    'collision',
  ));
test('a cabinet that is not in the kitchen set keeps its clearance', () =>
  assert.equal(
    checkFurnitureCollision({ ...unit('base', 0, 0), type: 'sofa' }, [
      { ...unit('base', 0, 0), type: 'sofa' },
      fridge,
    ])[0].severity,
    'clearance',
  ));

const seat = { id: 'chair', type: 'chair', cx: 0, cy: 625, w: 450, d: 450, rot: 180 };
const table = { id: 'table', type: 'table', cx: 0, cy: 0, w: 1200, d: 800, rot: 0 };

test('a chair pushed up to a dining table is not a clearance warning', () =>
  assert.deepEqual(checkFurnitureCollision(seat, [seat, table], [], { clearance: 600 }), []));
test('a chair pushed up to a desk is not a clearance warning', () =>
  assert.deepEqual(
    checkFurnitureCollision(seat, [seat, { ...table, type: 'desk' }], [], { clearance: 600 }),
    [],
  ));
test('a chair against something other than a table keeps its clearance warning', () =>
  assert.equal(
    checkFurnitureCollision(
      seat,
      [seat, { ...table, id: 'sofa', type: 'sofa', cy: 1300, d: 600 }],
      [],
      { clearance: 600 },
    )[0].severity,
    'clearance',
  ));
