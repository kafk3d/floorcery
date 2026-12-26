import test from 'node:test';
import assert from 'node:assert/strict';
import {
  elevationRange,
  furnitureHeight,
  furniturePropertyFields,
  applyFurnitureProperties,
  validateFurnitureProperties,
} from '../src/models/furnitureSpec.ts';
import { projectCeilingHeight } from '../src/architecture/core/projectHeights.ts';
import type { Furniture, Wall } from '../src/types/project.ts';

test('legacy furniture uses its original dimensions and optional fixtures', () => {
  assert.equal(furnitureHeight({ type: 'counter' }), 860);
  assert.equal(furnitureHeight({ type: 'desk' }), 745);
  const fields = furniturePropertyFields({ type: 'counter' } as Furniture);
  assert.equal(fields.find((field) => field.key === 'fixtures')!.value, true);
  assert.equal(fields.find((field) => field.key === 'uppers')!.value, true);
});

test('short cabinets and malformed imported heights cannot create inverted geometry', () => {
  assert.equal(furnitureHeight({ type: 'counter', h: 50 }), 860);
  assert.equal(furnitureHeight({ type: 'cabinet', h: Infinity }), 850);
  assert.equal(furnitureHeight({ type: 'ovencol', h: 1000 }), 2100);
  assert.equal(furnitureHeight({ type: 'desk', h: 900 }), 900);
  assert.throws(
    () => validateFurnitureProperties({ type: 'counter' } as Furniture, { h: 50 }),
    RangeError,
  );
  assert.throws(
    () => validateFurnitureProperties({ type: 'sofa' } as Furniture, { uppers: false }),
    RangeError,
  );
});

test('window sill and opening height stay independent after the first edit', () => {
  const window = { type: 'windowbuilt' } as Furniture;
  applyFurnitureProperties(window, { sillHeight: 1000 });
  assert.equal(window.windowHeight, 1500);
  applyFurnitureProperties(window, { windowHeight: 1200 });
  assert.equal(window.sillHeight, 1000);
});

test('pipe controls reject non-integer counts and preserve orientation', () => {
  assert.throws(
    () => validateFurnitureProperties({ type: 'pipe' } as Furniture, { count: 2.5 }),
    RangeError,
  );
  const pipe = { type: 'pipe' } as Furniture;
  applyFurnitureProperties(pipe, { count: 3, vertical: false, h: 2500, elev: 200 });
  assert.equal(pipe.vertical, false);
  assert.equal(pipe.count, 3);
});

test('project wall heights determine the ceiling, with legacy fallback and explicit override', () => {
  const wall = (height: number, length: number, type: string = 'partition'): Wall =>
    ({
      height,
      type,
      start: { x: 0, y: 0 },
      end: { x: length, y: 0 },
    }) as Wall;
  assert.equal(projectCeilingHeight(), 2800);
  assert.equal(
    projectCeilingHeight({
      wallSegments: [wall(2500, 1000), wall(2500, 2000), wall(1000, 3000, 'low')],
    }),
    2500,
  );
  assert.equal(projectCeilingHeight({ wallSegments: [wall(2500, 4000), wall(3000, 500)] }), 2500);
  assert.equal(
    projectCeilingHeight({ ceilingHeight: 2700, wallSegments: [wall(2500, 4000)] }),
    2700,
  );
  assert.equal(
    projectCeilingHeight(
      { wallSegments: [{ ...wall(3000, 5000), id: 'gone' }, wall(2500, 1000)] },
      ['gone'],
    ),
    2500,
  );
});

test('only objects with an elevation can be lifted, between the floor and the ceiling', () => {
  const item = (type: string, extra: Partial<Furniture> = {}): Furniture => ({
    id: type,
    type,
    name: type,
    cx: 0,
    cy: 0,
    w: 600,
    d: 400,
    rot: 0,
    ...extra,
  });
  assert.deepEqual(elevationRange(item('socket', { h: 80, elev: 260 }), 2500), {
    value: 260,
    max: 2420,
  });
  assert.equal(elevationRange(item('uppercabinet', { elev: 1500 }), 2500)?.value, 1500);
  assert.equal(elevationRange(item('sofa'), 2500), null);
  assert.equal(elevationRange(item('pipe', { vertical: true }), 2500), null);
});
