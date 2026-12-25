import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  boxInsidePolygon,
  createTextMeasurer,
  defaultMeasure,
  estimateTextWidth,
  fitFurnitureLabel,
  layoutDimensionText,
  mergeShortSegments,
  placeRoomLabel,
  polygonHitsBox,
  polylabel,
  roomLabelLines,
  signedDistance,
  splitLabel,
  truncateLabel,
} from '../src/editor/planAnnotations.ts';
import type {
  FurnitureLabelFit,
  RoomLabelPlacement,
  TextContext,
} from '../src/editor/planAnnotations.ts';
import type { Polygon, Rect } from '../src/types/project.ts';

const names = JSON.parse(
  readFileSync(new URL('./fixtures/multilingual-room-names.json', import.meta.url), 'utf8'),
);

const rect = (x0: number, y0: number, x1: number, y1: number): Polygon => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const lShape: Polygon = [
  [0, 0],
  [6000, 0],
  [6000, 2000],
  [2000, 2000],
  [2000, 6000],
  [0, 6000],
];
const labelBox = (
  placement: Pick<RoomLabelPlacement, 'x' | 'y' | 'width' | 'height'>,
  padding: number = 0,
): Rect => [
  placement.x - placement.width / 2 - padding,
  placement.y - placement.height / 2 - padding,
  placement.x + placement.width / 2 + padding,
  placement.y + placement.height / 2 + padding,
];

test('polylabel finds the centre of a rectangle and stays inside an L-shaped room', () => {
  const [x, y, d] = polylabel(rect(0, 0, 4000, 2000), 1);
  assert.ok(Math.abs(x - 2000) < 2 && Math.abs(y - 1000) < 2);
  assert.ok(Math.abs(d - 1000) < 2);
  const [lx, ly, ld] = polylabel(lShape, 1);
  assert.ok(signedDistance(lx, ly, lShape) > 0);
  assert.ok(ld > 900, `clearance ${ld}`);
  const centroidInside = signedDistance(2333, 2333, lShape);
  assert.ok(ld > centroidInside);
});

test('polylabel honours holes', () => {
  const [x, y] = polylabel([rect(0, 0, 6000, 6000), rect(1000, 1000, 5000, 5000)], 1);
  assert.ok(x < 1000 || x > 5000 || y < 1000 || y > 5000);
});

test('box and polygon helpers detect crossings', () => {
  assert.equal(boxInsidePolygon([100, 100, 1900, 1900], lShape), true);
  assert.equal(boxInsidePolygon([1500, 1500, 2500, 2500], lShape), false);
  assert.equal(polygonHitsBox(rect(1000, 0, 1240, 3000), [900, 100, 1100, 200]), true);
  assert.equal(polygonHitsBox(rect(1000, 0, 1240, 3000), [1300, 100, 1500, 200]), false);
  assert.equal(polygonHitsBox(rect(0, 0, 100, 100), [-50, -50, 150, 150]), true);
});

test('room labels avoid walls inside the room outline and nested rooms', () => {
  const room = rect(0, 0, 4000, 3000);
  const wall = rect(1800, 0, 2040, 3000);
  const placement = placeRoomLabel({
    poly: room,
    name: 'Laundry Balcony',
    area: '2.92 m²',
    blocked: [wall],
  })!;
  assert.ok(placement?.fits);
  assert.equal(polygonHitsBox(wall, labelBox(placement)), false);
  assert.equal(boxInsidePolygon(labelBox(placement), room), true);
  const hall = rect(0, 0, 3000, 4000);
  const bath = rect(0, 2000, 3000, 4000);
  const hallLabel = placeRoomLabel({
    poly: hall,
    name: 'Hallway',
    area: '7.20 m²',
    blocked: [bath],
  })!;
  assert.ok(hallLabel.y + hallLabel.height / 2 <= 2000);
});

test('room labels move away from furniture and fit L-shaped rooms', () => {
  const room = rect(0, 0, 5000, 4000);
  const bed = { poly: rect(1500, 1000, 3500, 3000), weight: 1 };
  const placement = placeRoomLabel({
    poly: room,
    name: 'Master Bedroom',
    area: '13.20 m²',
    obstacles: [bed],
  })!;
  assert.equal(polygonHitsBox(bed.poly, labelBox(placement)), false);
  const lPlacement = placeRoomLabel({ poly: lShape, name: 'Living Room', area: '20.00 m²' })!;
  assert.equal(boxInsidePolygon(labelBox(lPlacement), lShape), true);
});

test('room labels shrink, wrap or drop the area line in small rooms', () => {
  const closet = rect(0, 0, 1500, 900);
  const placement = placeRoomLabel({
    poly: closet,
    name: names.de,
    area: '1.35 m²',
  });
  assert.ok(placement);
  assert.ok(placement.size < 250);
  assert.equal(boxInsidePolygon(labelBox(placement), closet), true);
  const tiny = placeRoomLabel({ poly: rect(0, 0, 600, 300), name: 'Storage', area: '0.29 m²' });
  assert.ok(!tiny || tiny.area === '');
  const lines = roomLabelLines({ ...placement, area: '1.35 m²' });
  assert.ok(lines.at(-1)!.y > lines[0].y);
});

test('long names split into balanced lines and truncate with an ellipsis', () => {
  assert.deepEqual(splitLabel('Leisure Balcony'), ['Leisure', 'Balcony']);
  assert.deepEqual(splitLabel('Kids Room With Desk'), ['Kids Room', 'With Desk']);
  assert.deepEqual(splitLabel(names.ru), [names.ruFirst, names.ruSecond]);
  assert.equal(splitLabel('Kitchen'), null);
  const short = truncateLabel('Bay Cushion', defaultMeasure('Bay Cus', 100), defaultMeasure, 100);
  assert.match(short, /^Bay Cu.*…$/);
  assert.ok(defaultMeasure(short, 100) <= defaultMeasure('Bay Cus', 100));
});

test('text measurement caches canvas results and falls back to estimates', () => {
  let calls = 0;
  const context = {
    font: '',
    measureText: (text: string) => {
      calls++;
      return { width: text.length * 50 };
    },
  } as TextContext;
  const measure = createTextMeasurer('sans-serif', () => context);
  assert.equal(measure('Bed', 200), 300);
  assert.equal(measure('Bed', 100), 150);
  assert.equal(calls, 1);
  const fallback = createTextMeasurer('sans-serif', () => null);
  assert.equal(fallback('Bed', 100), estimateTextWidth('Bed') * 100);
  assert.ok(estimateTextWidth(names.ja) > estimateTextWidth('ab'));
});

test('furniture labels fit, stay horizontal under rotation and hide when they cannot', () => {
  const bed = fitFurnitureLabel({
    text: 'Double Bed',
    w: 1600,
    d: 2000,
    zone: [-700, -480, 700, 160],
  })!;
  assert.equal(bed.text, 'Double Bed');
  assert.ok(bed.y < 0 && bed.y > -480);
  const rotated = fitFurnitureLabel({ text: 'Wardrobe', w: 1800, d: 600, rot: 90 })!;
  assert.ok(defaultMeasure(rotated.text, rotated.size) < 600);
  assert.equal(fitFurnitureLabel({ text: 'Wardrobe', w: 1800, d: 300, rot: 90 }), null);
  const rotatedLong = fitFurnitureLabel({ text: 'Desk', w: 1400, d: 700, rot: 90 })!;
  assert.equal(rotatedLong.text, 'Desk');
  const chair = fitFurnitureLabel({ text: 'Armchair', w: 380, d: 380 });
  assert.equal(chair, null);
  const cushion = fitFurnitureLabel({ text: 'Bay Window Cushion', w: 1200, d: 900 });
  assert.ok(cushion === null || cushion.text.length >= 9);
});

test('dimension chains merge slivers and keep labels apart', () => {
  assert.deepEqual(mergeShortSegments([0, 1570, 1580, 1820, 4580]), [0, 1570, 1820, 4580]);
  const points = mergeShortSegments([
    0, 1800, 2040, 4300, 4540, 7000, 7010, 7240, 7250, 7300, 10270,
  ]);
  assert.ok(!points.includes(7010) && !points.includes(7250));
  const placed = layoutDimensionText(points, { size: 170, minSize: 130 });
  for (const row of [0, 1]) {
    const spans = placed
      .filter((p) => p.row === row)
      .map((p) => [p.mid - p.width / 2, p.mid + p.width / 2])
      .sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < spans.length; i++) assert.ok(spans[i][0] >= spans[i - 1][1]);
  }
  const long = placed.filter((p) => p.length > 1000);
  assert.ok(long.every((p) => p.row === 0 && p.inside));
  assert.ok(placed.some((p) => p.text === '240' && p.row === 1));
  const crowded = layoutDimensionText([0, 2000, 2240, 2480, 2720, 5000]);
  assert.ok(crowded.length < 5);
});
