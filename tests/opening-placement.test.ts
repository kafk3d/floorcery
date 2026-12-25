import test from 'node:test';
import assert from 'node:assert/strict';
import {
  wallCentreLines,
  placeOpening,
  openingInterval,
} from '../src/architecture/core/openingPlacement.ts';
const near = (a: number, b: number): void => assert.ok(Math.abs(a - b) < 0.01, `${a} != ${b}`);
test('New horizontal walls support window openings', () => {
  const [wall] = wallCentreLines(
    [],
    [{ id: 'wall-a', start: { x: 0, y: 0 }, end: { x: 3000, y: 0 }, thickness: 180 }],
  );
  const f = { type: 'windowbuilt', cx: 1500, cy: 120, w: 1200, rot: 0 };
  const pos = placeOpening(f, [wall])!;
  assert.equal(pos.wallId, 'wall-a');
  near(pos.cy, 0);
  const hole = openingInterval({ ...f, ...pos }, wall)!;
  near(hole.start, 900);
  near(hole.end, 2100);
});
test('Openings on angled walls align their rotation and centerline', () => {
  const [wall] = wallCentreLines(
    [],
    [{ id: 'diagonal', start: { x: 0, y: 0 }, end: { x: 3000, y: 3000 }, thickness: 200 }],
  );
  const f = { type: 'dooropen', cx: 1650, cy: 1550, w: 850, rot: 0 };
  const pos = placeOpening(f, [wall])!;
  near(pos.rot, 45);
  near(pos.cx, pos.cy);
  assert.ok(openingInterval({ ...f, ...pos }, wall));
});
test('Windows can be placed after crossing walls are split', () => {
  const lines = wallCentreLines(
    [],
    [
      { id: 'left', start: { x: 0, y: 0 }, end: { x: 2000, y: 0 }, thickness: 180 },
      { id: 'right', start: { x: 2000, y: 0 }, end: { x: 4000, y: 0 }, thickness: 180 },
    ],
  );
  const f = { type: 'windowbuilt', cx: 3000, cy: 130, w: 1000, rot: 0 };
  const pos = placeOpening(f, lines)!;
  assert.equal(pos.wallId, 'right');
  assert.ok(openingInterval({ ...f, ...pos }, lines[1]));
});
test('Oversized windows do not create invalid openings', () => {
  const [wall] = wallCentreLines(
    [],
    [{ id: 'short', start: { x: 0, y: 0 }, end: { x: 600, y: 0 }, thickness: 180 }],
  );
  const f = { type: 'window', cx: 250, cy: 5, w: 1200, rot: 0 };
  assert.equal(openingInterval(f, wall), null);
});
test('Legacy walls support the same opening placement API', () => {
  const [wall] = wallCentreLines([[0, 0, 3000, 240, 'b']], []);
  const p = placeOpening({ cx: 1500, cy: 300, w: 900 }, [wall])!;
  assert.equal(p.wallId, 'legacy-0');
  near(p.cy, 120);
});
