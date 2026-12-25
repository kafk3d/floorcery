import test from 'node:test';
import assert from 'node:assert/strict';
import { renovationScope } from '../src/estimates/renovationScope.ts';
import { createProjectQuote } from '../src/estimates/quoteEngine.ts';
import { savedQuoteSchema } from '../src/catalog/contracts.ts';
import { createEditorApi, type EditorApiOptions } from '../src/editor/editorApi.ts';
import type {
  EstimateSettings,
  Furniture,
  Pair,
  Polygon,
  Project,
  Rect,
  Wall,
} from '../src/types/project.ts';
import type { CatalogItem, Material } from '../src/types/catalog.ts';

type RoomFixture = { id: string; name: string; poly: Polygon };
type DoorFixture = { name: string; rect: Rect; h: Pair; c: Pair; o: Pair; len: number };

const square = (x0: number, y0: number, x1: number, y1: number): Polygon => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
function project({
  rooms,
  doors = [],
  windows = [],
  furniture = [],
  extra = {},
}: {
  rooms: RoomFixture[];
  doors?: DoorFixture[];
  windows?: Rect[];
  furniture?: Pick<Furniture, 'id' | 'type' | 'cx' | 'cy' | 'w' | 'd' | 'rot'>[];
  extra?: Partial<Project>;
}): Project {
  return {
    furniture,
    rooms: Object.fromEntries(rooms.map(({ id, name }) => [id, { name, mat: 'wood' }])),
    architecture: {
      version: 2,
      ceilingHeight: 2500,
      walls: [],
      windows,
      doors,
      slides: [],
      rooms: rooms.map((room) => ({ ...room, mat: 'wood' })),
    },
    demolished: [],
    ...extra,
  } as Project;
}
const door = (rect: Rect, len: number): DoorFixture => ({
  name: 'Door',
  rect,
  h: [rect[0], rect[3]],
  c: [1, 0],
  o: [0, -1],
  len,
});
const bedroom = { id: 'bedroom', name: 'Bedroom', poly: square(0, 0, 4000, 3000) };
const bath = { id: 'bath', name: 'Bathroom', poly: square(4100, 0, 6100, 2000) };
const near = (actual: number, expected: number): void =>
  assert.ok(Math.abs(actual - expected) < 0.001, `${actual} != ${expected}`);

test('wall paint deducts doors and windows on each room boundary', () => {
  const scope = renovationScope(
    project({
      rooms: [bedroom],
      doors: [door([1000, 3000, 1900, 3100], 900)],
      windows: [[2000, -100, 3200, 0]],
    }),
  );
  const [room] = scope.rooms;
  near(room.perimeterM, 14);
  near(room.grossWallM2, 35);
  near(room.openingsM2, 0.9 * 2.1 + 1.2 * 1.5);
  near(room.wallPaintM2, 35 - 3.69);
  near(room.ceilingPaintM2, 12);
  near(room.skirtingM, 13.1);
  assert.deepEqual([room.doors, room.windows], [1, 1]);
});

test('wet rooms are tiled to the tile height and kitchens get a backsplash', () => {
  const kitchen = { id: 'kitchen', name: 'Kitchen', poly: square(0, 0, 4000, 3000) };
  const scope = renovationScope(
    project({
      rooms: [kitchen, bath],
      doors: [door([4100, 1000, 4200, 1800], 800)],
      furniture: [{ id: 'counter', type: 'counter', cx: 1500, cy: 300, w: 2000, d: 600, rot: 0 }],
    }),
  );
  const tiles = Object.fromEntries(scope.rooms.map((room) => [room.id, room]));
  near(tiles.bath.wallTileM2, 8 * 2.1 - 0.8 * 2.1);
  near(tiles.bath.wallPaintM2, 20 - 1.68 - 15.12);
  near(tiles.kitchen.wallTileM2, 1.2);
  near(scope.totals.wallTileM2, 15.12 + 1.2);
});

test('demolished walls report area and debris volume', () => {
  const source = project({
    rooms: [bedroom],
    extra: {
      demolished: ['w-old'],
    },
  });
  source.architecture!.wallSegments = [
    {
      id: 'w-old',
      start: { x: 1000, y: 0 },
      end: { x: 1000, y: 2000 },
      thickness: 100,
      height: 2500,
      type: 'partition',
    },
  ] as Wall[];
  assert.deepEqual(renovationScope(source).demolition, {
    walls: 1,
    lengthM: 2,
    areaM2: 5,
    volumeM3: 0.5,
  });
});

test('renovation lines are opt-in, priced per unit and kept in saved quotes', () => {
  const source = project({ rooms: [bedroom], doors: [door([1000, 3000, 1900, 3100], 900)] });
  const plain = createProjectQuote(source);
  assert.equal(plain.scope, 'modeled-products-and-flooring');
  assert.equal(plain.renovation, undefined);
  assert.ok(!plain.rows.some((row) => row.id.startsWith('renovation:')));
  const rate = (
    targetId: string,
    amountMinor: number,
    unit: EstimateSettings['rates'][number]['unit'],
  ): EstimateSettings['rates'][number] => ({
    targetId,
    money: { amountMinor, currency: 'EUR' },
    unit,
    source: { kind: 'manual', label: 'Contractor' },
  });
  source.estimateSettings = {
    currency: 'EUR',
    renovation: true,
    floorWasteRate: 0.1,
    rates: [
      rate('renovation:wall-paint', 1000, 'm2'),
      rate('renovation:skirting', 500, 'm'),
      rate('renovation:ceiling-paint', 900, 'item'),
    ],
  } as EstimateSettings;
  const quote = createProjectQuote(source, { asOf: '2026-12-10T00:00:00.000Z' });
  const rows = Object.fromEntries(quote.rows.map((row) => [row.id, row]));
  assert.equal(quote.scope, 'modeled-products-flooring-and-renovation');
  near(rows['renovation:wall-paint']!.purchaseQuantity!, 35 - 1.89);
  assert.equal(rows['renovation:wall-paint'].status, 'priced');
  near(rows['renovation:wall-paint']!.paintLiters!, (33.11 * 2) / 10);
  near(rows['renovation:skirting']!.purchaseQuantity!, 13.1 * 1.1);
  assert.equal(rows['renovation:skirting'].unit, 'm');
  assert.equal(rows['renovation:skirting'].amountMinor, Math.round(13.1 * 1.1 * 500));
  assert.equal(rows['renovation:ceiling-paint'].reason, 'unit_mismatch');
  assert.equal(rows['renovation:demolition'], undefined);
  assert.equal(quote.renovation!.rooms[0]!.id, 'bedroom');
  savedQuoteSchema.parse({ id: 'q', label: 'Quote', baseRevision: 0, requestId: 'r', quote });
});

test('agents can read the renovation estimate without changing settings', () => {
  const source = project({ rooms: [bedroom] });
  const api = createEditorApi({
    getState: () => source,
    getRevision: () => 0,
    getCatalog: (): CatalogItem[] => [],
    materials: { wood: {} as Material },
  } as Partial<EditorApiOptions> as EditorApiOptions);
  assert.ok(!api.get_estimate().rows.some((row) => row.category === 'Painting'));
  const estimate = api.get_estimate({ renovation: true, currency: 'EUR' });
  assert.deepEqual(
    estimate.rows.filter((row) => row.category === 'Painting').map((row) => row.id),
    ['renovation:wall-paint', 'renovation:ceiling-paint'],
  );
  assert.equal(source.estimateSettings, undefined);
});
