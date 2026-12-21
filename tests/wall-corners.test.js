import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { openingRects, rectWallCorners } from '../src/architecture/core/cornerEngine.js';

const covered = (walls, corners, x, y) =>
  [...walls, ...corners.map((c) => c.rect)].some(
    ([x0, y0, x1, y1]) =>
      Math.min(x0, x1) <= x &&
      x <= Math.max(x0, x1) &&
      Math.min(y0, y1) <= y &&
      y <= Math.max(y0, y1),
  );

test('an outside corner between two rectangle walls is filled', () => {
  const walls = [
    [-125, -250, 4125, 0, 'e'],
    [-250, -125, 0, 3125, 'e'],
  ];
  assert.deepEqual(rectWallCorners(walls), [
    { rect: [-250, -250, 0, 0], kind: 'e', walls: [0, 1] },
  ]);
});

test('joined, demolished, low and opening corners are left alone', () => {
  assert.deepEqual(
    rectWallCorners([
      [-250, -250, 4125, 0, 'e'],
      [-250, 0, 0, 3125, 'e'],
      [2000, 0, 2100, 3000, 'n'],
    ]),
    [],
  );
  const corner = [
    [-125, -250, 4125, 0, 'e'],
    [-250, -125, 0, 3125, 'e'],
  ];
  assert.deepEqual(rectWallCorners(corner, ['w1']), []);
  assert.deepEqual(rectWallCorners([corner[0], [...corner[1].slice(0, 4), 'low']]), []);
  const windowAtCorner = openingRects({
    furniture: [{ type: 'windowcorner', cx: -125, cy: -125, w: 600, d: 250, rot: 0 }],
  });
  assert.deepEqual(rectWallCorners(corner, [], windowAtCorner), []);
});

test('the bearing or exterior type wins where wall types differ', () => {
  const [corner] = rectWallCorners([
    [0, 0, 3000, 100, 'n'],
    [3000, 100, 3240, 2000, 'b'],
  ]);
  assert.equal(corner.kind, 'b');
  assert.deepEqual(corner.rect, [3000, 0, 3240, 100]);
});

test('template outlines have no missing corner squares once corners are filled', () => {
  const directory = new URL('../src/templates/', import.meta.url);
  for (const file of readdirSync(directory).filter((name) => name.endsWith('.json'))) {
    const { project } = JSON.parse(readFileSync(new URL(file, directory), 'utf8'));
    const walls = project.architecture.walls.filter((wall) => wall[4] !== 'low');
    const corners = rectWallCorners(walls);
    const xs = walls.flatMap((w) => [w[0], w[2]]),
      ys = walls.flatMap((w) => [w[1], w[3]]);
    for (const [x, y] of [
      [Math.min(...xs) + 5, Math.min(...ys) + 5],
      [Math.max(...xs) - 5, Math.min(...ys) + 5],
      [Math.min(...xs) + 5, Math.max(...ys) - 5],
      [Math.max(...xs) - 5, Math.max(...ys) - 5],
    ])
      assert.ok(covered(walls, corners, x, y), `${file} corner ${x},${y}`);
  }
});
