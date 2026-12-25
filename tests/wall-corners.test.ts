import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { openingRects, rectWallCorners } from '../src/architecture/core/cornerEngine.ts';
import type { CornerResult } from '../src/architecture/core/cornerEngine.ts';
import type { LegacyWall, Point, Wall } from '../src/types/project.ts';

const covered = (walls: LegacyWall[], corners: CornerResult[], x: number, y: number): boolean =>
  [...walls, ...corners.map((c) => c.rect)].some(
    ([x0, y0, x1, y1]) =>
      Math.min(x0, x1) <= x &&
      x <= Math.max(x0, x1) &&
      Math.min(y0, y1) <= y &&
      y <= Math.max(y0, y1),
  );

test('an outside corner between two rectangle walls is filled', () => {
  const walls: LegacyWall[] = [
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
  const corner: LegacyWall[] = [
    [-125, -250, 4125, 0, 'e'],
    [-250, -125, 0, 3125, 'e'],
  ];
  assert.deepEqual(rectWallCorners(corner, ['w1']), []);
  assert.deepEqual(
    rectWallCorners([
      corner[0],
      [...(corner[1].slice(0, 4) as [number, number, number, number]), 'low'],
    ]),
    [],
  );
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
    const walls: LegacyWall[] = project.architecture.walls.filter(
      (wall: LegacyWall) => wall[4] !== 'low',
    );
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

test('corners are filled where rectangle walls meet walls drawn in the other direction', () => {
  const walls: LegacyWall[] = [
    [-150, -300, 7950, 0, 'e'],
    [7800, -150, 8100, 5750, 'e'],
  ];
  const segment = (id: string, start: Point, end: Point) =>
    ({ id, start, end, thickness: 300, type: 'exterior' }) as Pick<
      Wall,
      'id' | 'start' | 'end' | 'thickness' | 'type'
    >;
  const segments = [
    segment('bottom', { x: 7950, y: 5750 }, { x: -150, y: 5750 }),
    segment('left', { x: -150, y: 5750 }, { x: -150, y: -150 }),
  ];
  const rects = (...args: Parameters<typeof rectWallCorners>): string[] =>
    rectWallCorners(...args).map(({ rect }) => rect.join(' '));
  assert.deepEqual(rects(walls, [], [], segments).sort(), [
    '-300 -300 0 0',
    '7800 -300 8100 0',
    '7800 5600 8100 5900',
  ]);
  assert.deepEqual(rects(walls, ['left', 'bottom'], [], segments), ['7800 -300 8100 0']);
  const slanted = [segment('slant', { x: -150, y: -150 }, { x: 900, y: 1200 })];
  assert.deepEqual(rects([walls[0]], [], [], slanted), []);
});
