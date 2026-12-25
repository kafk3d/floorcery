import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sunPatches, sunRay } from '../src/architecture/core/sunPatches.ts';
import { polygonArea } from '../src/architecture/core/polygonClip.ts';
import type { SunPatch, SunShadow } from '../src/architecture/core/sunPatches.ts';
import type { Polygon, Room } from '../src/types/project.ts';

const room: Pick<Room, 'id' | 'poly'> = {
  id: 'living',
  poly: [
    [0, 0],
    [5000, 0],
    [5000, 4000],
    [0, 4000],
  ],
};
const southWindow = {
  id: 'w1',
  type: 'window',
  cx: 2500,
  cy: 4100,
  w: 1600,
  d: 200,
  rot: 0,
  sillHeight: 900,
  windowHeight: 1200,
};
const sun = (azimuthDegrees: number, altitudeDegrees: number) => ({
  azimuth: (azimuthDegrees * Math.PI) / 180,
  altitude: (altitudeDegrees * Math.PI) / 180,
});

test('sun rays point away from the sun in plan coordinates', () => {
  const south = sunRay(sun(180, 30));
  assert.ok(Math.abs(south.x) < 1e-9);
  assert.ok(Math.abs(south.y + 1) < 1e-9);
  const turned = sunRay(sun(180, 30), 90);
  assert.ok(Math.abs(turned.x - 1) < 1e-9);
});

test('a south window lights a floor patch that grows as the sun drops', () => {
  const [high] = sunPatches({ furniture: [southWindow], rooms: [room] }, sun(180, 60));
  const [low] = sunPatches({ furniture: [southWindow], rooms: [room] }, sun(180, 25));
  assert.equal(high.roomId, 'living');
  const depth = (patch: SunPatch) => 4000 - Math.min(...patch.poly.map((p) => p[1]));
  assert.ok(Math.abs(depth(high) - 2100 / Math.tan(Math.PI / 3)) < 1);
  assert.ok(depth(low) > depth(high));
  assert.ok(polygonArea(low.poly) > polygonArea(high.poly));
  assert.ok(Math.max(...low.poly.map((p) => p[1])) <= 4000 + 1e-6);
});

test('no patch from behind the window, below the horizon or through doors without glass', () => {
  const rooms = [room];
  assert.deepEqual(sunPatches({ furniture: [southWindow], rooms }, sun(0, 40)), []);
  assert.deepEqual(sunPatches({ furniture: [southWindow], rooms }, sun(180, -2)), []);
  assert.deepEqual(
    sunPatches({ furniture: [{ ...southWindow, type: 'door' }], rooms }, sun(180, 40)),
    [],
  );
  assert.equal(
    sunPatches({ furniture: [{ ...southWindow, type: 'doorglass' }], rooms }, sun(180, 40)).length,
    1,
  );
});

test('tall furniture and inner walls cast shadows sized by their height; low furniture takes the light', async () => {
  const { sunShadows } = await import('../src/architecture/core/sunPatches.ts');
  const position = sun(180, 45);
  const [wardrobe, ...rest] = sunShadows(
    {
      furniture: [
        { id: 'wardrobe', type: 'wardrobe', cx: 2500, cy: 3000, w: 1000, d: 600, h: 2200 },
        { id: 'sofa', type: 'sofa', cx: 1000, cy: 3000, w: 2000, d: 900, h: 800 },
        { id: 'rug', type: 'rug', cx: 1000, cy: 2000, w: 2000, d: 1400, h: 10 },
      ],
      walls: [
        {
          id: 'outer',
          type: 'exterior',
          start: { x: 0, y: 0 },
          end: { x: 5000, y: 0 },
          thickness: 250,
          height: 2700,
        },
      ],
    },
    position,
  );
  const reach = (shadow: SunShadow, y: number) => y - Math.min(...shadow.poly.map((p) => p[1]));
  assert.equal(wardrobe.id, 'wardrobe');
  assert.ok(Math.abs(reach(wardrobe, 3300) - (600 + 2200)) < 1);
  assert.deepEqual(rest, []);
  const inner = sunShadows(
    {
      walls: [
        {
          id: 'inner',
          type: 'partition',
          start: { x: 0, y: 2000 },
          end: { x: 3000, y: 2000 },
          thickness: 100,
          height: 2700,
        },
      ],
    },
    position,
  );
  assert.equal(inner.length, 1);
});

test('the light path starts at the window even when the floor patch lands further in', () => {
  const [patch] = sunPatches({ furniture: [southWindow], rooms: [room] }, sun(180, 15));
  const nearest = (poly: Polygon) => Math.max(...poly.map((p) => p[1]));
  assert.ok(Math.abs(nearest(patch.beam) - 4000) < 1);
  assert.ok(nearest(patch.poly) < 4000 - 900 / Math.tan((15 * Math.PI) / 180) + 1);
});
