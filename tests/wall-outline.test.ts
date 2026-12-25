import test from 'node:test';
import assert from 'node:assert/strict';
import { wallOutlines } from '../src/architecture/core/wallOutline.ts';
import type { OpeningSpan, WallOutline } from '../src/architecture/core/wallOutline.ts';
import type { Pair } from '../src/types/project.ts';

const area = (points: Pair[]): number =>
  Math.abs(
    points.reduce((sum, [x, y], i) => {
      const [u, v] = points[(i + 1) % points.length];
      return sum + x * v - u * y;
    }, 0) / 2,
  );
const net = ({ outline, holes }: WallOutline): number =>
  area(outline) - holes.reduce((sum, hole) => sum + area(hole), 0);
const total = (pieces: WallOutline[]): number => pieces.reduce((sum, piece) => sum + net(piece), 0);
const wall = (openings: OpeningSpan[], height: number = 2700): WallOutline[] =>
  wallOutlines({ from: 0, to: 5000, height, openings });

test('a plain wall is one rectangle', () => {
  const pieces = wall([]);
  assert.equal(pieces.length, 1);
  assert.equal(pieces[0].holes.length, 0);
  assert.equal(total(pieces), 5000 * 2700);
});

test('a window is a hole and a door is a notch in one solid piece', () => {
  const pieces = wall([
    { start: 1000, end: 2200, low: 900, high: 2400 },
    { start: 3000, end: 3900, low: 0, high: 2100 },
  ]);
  assert.equal(pieces.length, 1);
  assert.equal(pieces[0].holes.length, 1);
  assert.equal(total(pieces), 5000 * 2700 - 1200 * 1500 - 900 * 2100);
});

test('cutaway walls open upwards at windows and split at doors', () => {
  const pieces = wall(
    [
      { start: 1000, end: 2200, low: 900, high: 2400 },
      { start: 3000, end: 3900, low: 0, high: 2100 },
    ],
    1200,
  );
  assert.equal(pieces.length, 2);
  assert.ok(pieces.every((piece) => piece.holes.length === 0));
  assert.equal(total(pieces), 5000 * 1200 - 1200 * 300 - 900 * 1200);
});

test('openings at the ends, touching or overlapping each other never leave the outline', () => {
  const pieces = wall([
    { start: -50, end: 900, low: 0, high: 2100 },
    { start: 900, end: 2000, low: 900, high: 2400 },
    { start: 1500, end: 2600, low: 900, high: 2400 },
    { start: 4500, end: 5200, low: 900, high: 2400 },
  ]);
  assert.equal(pieces.length, 1);
  const [{ outline, holes }] = pieces;
  assert.equal(holes.length, 3);
  for (const [x, y] of [...outline, ...holes.flat()])
    assert.ok(x >= 0 && x <= 5000 && y >= 0 && y <= 2700);
  for (let i = 1; i < holes.length; i++) assert.ok(holes[i][0][0] > holes[i - 1][2][0]);
});

test('degenerate walls and openings give nothing', () => {
  assert.deepEqual(wallOutlines({ from: 0, to: 3, height: 2700 }), []);
  assert.deepEqual(wallOutlines({ from: 0, to: 5000, height: 0 }), []);
  assert.equal(total(wall([{ start: 100, end: 101, low: 0, high: 2000 }])), 5000 * 2700);
});
