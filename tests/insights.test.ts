import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { collectInsights, summarizeInsights } from '../src/insights/insightEngine.ts';
import { inferRoomUse } from '../src/insights/roomUse.ts';
import { type BatchInput, prepareBatch } from '../src/editor/editorApi.ts';
import type { Fix } from '../src/insights/context.ts';
import type { Insight, InsightsResult } from '../src/insights/insightEngine.ts';
import type { Materials } from '../src/types/catalog.ts';
import type {
  Furniture,
  LegacyDoor,
  LegacyWall,
  Pair,
  Polygon,
  Project,
  Rect,
  EstimateSettings,
  RoomSettings,
} from '../src/types/project.ts';

const materials: Materials = { wood: {}, tile: {} } as never;
const square = (x0: number, y0: number, x1: number, y1: number): Polygon => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const box = (x0: number, y0: number, x1: number, y1: number, t: number = 100): LegacyWall[] => [
  [x0 - t, y0 - t, x1 + t, y0, 'n'],
  [x0 - t, y1, x1 + t, y1 + t, 'n'],
  [x0 - t, y0, x0, y1, 'n'],
  [x1, y0, x1 + t, y1, 'n'],
];
function project({
  furniture = [],
  rooms = [],
  walls = [],
  doors = [],
  windows = [],
  extra = {},
}: {
  furniture?: Furniture[];
  rooms?: { id: string; name: string; poly: Polygon; settings?: RoomSettings }[];
  walls?: LegacyWall[];
  doors?: LegacyDoor[];
  windows?: Rect[];
  extra?: Partial<Project>;
}): Project {
  return {
    layoutType: 'empty',
    furniture,
    rooms: Object.fromEntries(
      rooms.map(({ id, name, settings = {} }) => [id, { name, mat: 'wood', ...settings }]),
    ),
    architecture: {
      version: 2,
      walls,
      windows,
      doors,
      slides: [],
      rooms: rooms.map(({ id, name, poly }) => ({ id, name, poly, mat: 'wood' })),
    },
    demolished: [],
    measures: [],
    ...extra,
  } as Project;
}
const item = (
  id: string,
  type: string,
  cx: number,
  cy: number,
  w: number,
  d: number,
  more: Partial<Furniture> = {},
): Furniture => ({
  id,
  type,
  name: id,
  cx,
  cy,
  w,
  d,
  rot: 0,
  ...more,
});
const bedroom = { id: 'bedroom', name: 'Bedroom', poly: square(0, 0, 4000, 4000) };
const rules = (result: InsightsResult): string[] => result.insights.map((insight) => insight.rule);
function applyFix(source: Project, insight: Insight): Project {
  return prepareBatch(
    {
      requestId: 'fix',
      expectedRevision: 0,
      operations: (insight.fix as Fix).operations as BatchInput['operations'],
    },
    source,
    [],
    materials,
  ).next;
}

test('presets report stable suggestions and the default layout has no warnings', () => {
  for (const name of ['OneBedroom', 'TwoBedroom', 'ThreeBedroom', 'FourBedroom', 'EmptyLayout']) {
    const preset: Project = JSON.parse(
      readFileSync(new URL(`../src/layouts/${name}.json`, import.meta.url)) as unknown as string,
    );
    const first = collectInsights(preset),
      second = collectInsights(structuredClone(preset));
    assert.deepEqual(
      first.insights.map((insight) => insight.id),
      second.insights.map((insight) => insight.id),
    );
    assert.ok(first.insights.every((insight) => insight.id.length <= 200 && insight.summary));
  }
  const defaultLayout: Project = JSON.parse(
    readFileSync(new URL('../src/layouts/ThreeBedroom.json', import.meta.url)) as unknown as string,
  );
  assert.equal(summarizeInsights(collectInsights(defaultLayout).insights).warning, 0);
});

test('overlapping furniture gets a validated move that resolves the overlap', () => {
  const source = project({
    rooms: [bedroom],
    walls: box(0, 0, 4000, 4000),
    furniture: [
      item('dresser', 'dresser', 2000, 2000, 1200, 500),
      item('armchair', 'armchair', 2300, 2200, 800, 800),
    ],
  });
  const overlap = collectInsights(source).insights.find(
    (insight) => insight.rule === 'layout.overlap',
  )!;
  assert.equal(overlap.severity, 'warning');
  assert.deepEqual(overlap.furnitureIds.sort(), ['armchair', 'dresser']);
  assert.equal((overlap.fix as Fix).operations[0].type, 'updateFurniture');
  assert.ok(!rules(collectInsights(applyFix(source, overlap))).includes('layout.overlap'));
});

test('intended furniture combinations are not reported as overlaps', () => {
  const source = project({
    rooms: [{ id: 'kitchen', name: 'Kitchen', poly: square(0, 0, 4000, 4000) }],
    walls: box(0, 0, 4000, 4000),
    furniture: [
      item('counter', 'counter', 1500, 300, 2400, 600),
      item('stove', 'stove', 1500, 300, 600, 600),
      item('table', 'table', 2000, 2500, 1400, 800),
      item('chair', 'chair', 2000, 2850, 450, 450),
    ],
  });
  assert.ok(!rules(collectInsights(source)).includes('layout.overlap'));
});

test('furniture in a door swing is flagged and moved clear of the swing', () => {
  const source = project({
    rooms: [bedroom],
    walls: box(0, 0, 4000, 4000),
    doors: [
      {
        name: 'Bedroom door',
        rect: [2200, 4000, 3000, 4100],
        h: [3000, 4000],
        c: [-1, 0],
        o: [0, -1],
        len: 800,
      },
    ],
    furniture: [item('side-table', 'sidetable', 2700, 3700, 400, 400)],
  });
  const swing = collectInsights(source).insights.find(
    (insight) => insight.rule === 'access.doorSwing',
  )!;
  assert.equal(swing.id, 'access.doorSwing:door0+side-table');
  assert.match(swing.summary, /Bedroom door/);
  assert.ok(!rules(collectInsights(applyFix(source, swing))).includes('access.doorSwing'));
});

test('a double bed against a wall is offered a move that opens both sides', () => {
  const source = project({
    rooms: [bedroom],
    walls: box(0, 0, 4000, 4000),
    furniture: [item('bed', 'bed', 800, 1000, 1600, 2000)],
  });
  const access = collectInsights(source).insights.find(
    (insight) => insight.rule === 'bedroom.access',
  )!;
  assert.equal(access.detail, 'ui.insights.bed.double');
  assert.ok(
    (
      (access.fix as Fix).operations[0] as Extract<
        Fix['operations'][number],
        { type: 'updateFurniture' }
      >
    ).patch.cx! >= 1300,
  );
  assert.ok(!rules(collectInsights(applyFix(source, access))).includes('bedroom.access'));
  const single = project({
    rooms: [bedroom],
    walls: box(0, 0, 4000, 4000),
    furniture: [item('bed', 'bed', 450, 1000, 900, 2000)],
  });
  assert.ok(!rules(collectInsights(single)).includes('bedroom.access'));
});

test('windowless bathrooms get ventilation advice unless a window or room type says otherwise', () => {
  const bath = { id: 'bath', name: 'Bathroom', poly: square(0, 0, 2000, 2000) };
  const door = { id: 'bath-door', type: 'dooropen', cx: 1000, cy: 0, w: 800, d: 100, rot: 0 };
  const source = project({ rooms: [bath], walls: box(0, 0, 2000, 2000), furniture: [door] });
  assert.deepEqual(rules(collectInsights(source)), ['bathroom.ventilation']);
  const windowed = project({
    rooms: [bath],
    walls: box(0, 0, 2000, 2000),
    furniture: [door],
    windows: [[500, -100, 1500, 0]],
  });
  assert.deepEqual(rules(collectInsights(windowed)), []);
  const storage = project({ rooms: [{ ...bath, settings: { use: 'storage' } }] });
  assert.deepEqual(rules(collectInsights(storage)), []);
});

test('kitchens report a cooktop beside the fridge and an overlong work triangle', () => {
  const kitchen = { id: 'kitchen', name: 'Kitchen', poly: square(0, 0, 9000, 6000) };
  const source = project({
    rooms: [kitchen],
    furniture: [
      item('stove', 'stove', 1000, 300, 600, 600),
      item('fridge', 'fridge', 1700, 350, 700, 700),
      item('sink', 'ksink', 8000, 5500, 800, 500),
    ],
  });
  assert.deepEqual(rules(collectInsights(source)).sort(), [
    'kitchen.cooktopFridge',
    'kitchen.workTriangle',
  ]);
});

test('dismissed suggestions persist in the project and can be restored', () => {
  const source = project({
    rooms: [{ id: 'bath', name: 'Bathroom', poly: square(0, 0, 2000, 2000) }],
  });
  const [advice] = collectInsights(source).insights;
  const batch = (ids: string[]): BatchInput => ({
    requestId: 'dismiss',
    expectedRevision: 0,
    operations: [{ type: 'setDismissedInsights', ids }],
  });
  const dismissed = prepareBatch(batch([advice.id, advice.id]), source, [], materials).next;
  assert.deepEqual(dismissed.insights!.dismissed, [advice.id]);
  const result = collectInsights(dismissed);
  assert.equal(result.insights[0].dismissed, true);
  assert.deepEqual(summarizeInsights(result.insights), {
    warning: 0,
    advice: 0,
    info: 0,
    dismissed: 1,
  });
  assert.equal(prepareBatch(batch([]), dismissed, [], materials).next.insights, undefined);
});

test('an estimate with some prices reports the lines that are still unpriced', () => {
  const rate: NonNullable<EstimateSettings['rates']>[number] = {
    targetId: 'furniture:chair',
    money: { amountMinor: 5000, currency: 'EUR' },
    unit: 'item',
    source: { kind: 'manual', label: 'Store price' },
  };
  const source = project({
    rooms: [bedroom],
    furniture: [
      item('chair', 'chair', 1000, 1000, 450, 450),
      item('lamp', 'sidetable', 3000, 3000, 400, 400),
    ],
    extra: { estimateSettings: { currency: 'EUR', rates: [rate] } as EstimateSettings },
  });
  const partial = collectInsights(source).insights.find(
    (insight) => insight.rule === 'estimate.partial',
  )!;
  assert.equal(partial.severity, 'info');
  assert.ok((partial.params.count as number) >= 1);
});

test('room types come from explicit choices, then names, then fixtures', () => {
  const room = { id: 'r1', name: 'Room 1', poly: square(0, 0, 3000, 3000) };
  assert.deepEqual(inferRoomUse(room, [], { use: 'office' }), {
    use: 'office',
    source: 'explicit',
  });
  assert.equal(inferRoomUse({ ...room, name: 'Master Bedroom' }).use, 'bedroom');
  assert.equal(inferRoomUse({ ...room, name: 'Master Bath' }).use, 'bathroom');
  assert.equal(inferRoomUse({ ...room, id: 'bathroom-2', name: 'Room' }).use, 'bathroom');
  assert.deepEqual(inferRoomUse(room, [item('t', 'toilet', 500, 500, 400, 700)]), {
    use: 'toilet',
    source: 'fixtures',
  });
  assert.equal(
    inferRoomUse(room, [
      item('t', 'toilet', 500, 500, 400, 700),
      item('v', 'vanity', 1500, 500, 800, 500),
    ]).use,
    'bathroom',
  );
  assert.equal(inferRoomUse(room, [item('s', 'stove', 500, 500, 600, 600)]).use, 'kitchen');
  assert.equal(inferRoomUse(room, [item('s', 'stove', 5000, 5000, 600, 600)]).use, null);
  assert.equal(inferRoomUse(room, [], { use: 'garage' as never }).use, null);
});

test('toilets need side and front clearance from walls and fixtures', () => {
  const bathroom = { id: 'bath', name: 'Bathroom', poly: square(0, 0, 1600, 2000) };
  const at = (cx: number, more: Furniture[] = []) =>
    collectInsights(
      project({
        rooms: [bathroom],
        walls: box(0, 0, 1600, 2000),
        furniture: [item('wc', 'toilet', cx, 350, 400, 700), ...more],
      }),
    ).insights.filter((insight) => insight.rule === 'bathroom.toiletClearance');
  assert.equal(at(300).length, 1);
  assert.equal(at(800).length, 0);
  assert.equal(at(800, [item('basin', 'vanity', 1150, 225, 400, 450)]).length, 1);
  const front = at(800, [item('tub', 'bathtub', 800, 1500, 1600, 700)]);
  assert.equal(front.length, 1);
  assert.equal(front[0].severity, 'advice');
  assert.match(front[0].summary, /380 mm.*530 mm/);
});

test('furniture that leaves no way through a door is flagged with a move that clears it', () => {
  const kitchen = { id: 'kitchen', name: 'Kitchen', poly: square(0, 0, 4000, 4000) };
  const door = item('door', 'dooropen', 1000, 4050, 800, 100);
  const findings = (furniture: Furniture[]) =>
    collectInsights(
      project({ rooms: [kitchen], walls: box(0, 0, 4000, 4000), furniture: [door, ...furniture] }),
    ).insights.filter((insight) => insight.rule === 'access.doorApproach');
  const blocked = project({
    rooms: [kitchen],
    walls: box(0, 0, 4000, 4000),
    furniture: [door, item('fridge', 'fridge', 900, 2850, 700, 700)],
  });
  const [finding] = collectInsights(blocked).insights.filter(
    (insight) => insight.rule === 'access.doorApproach',
  );
  assert.ok(finding);
  assert.deepEqual(finding.furnitureIds, ['fridge']);
  const fixed = applyFix(blocked, finding);
  assert.equal(
    collectInsights(fixed).insights.filter((insight) => insight.rule === 'access.doorApproach')
      .length,
    0,
  );
  assert.equal(findings([item('fridge', 'fridge', 300, 2850, 700, 700)]).length, 0);
  assert.equal(findings([item('fridge', 'fridge', 900, 2500, 700, 700)]).length, 0);
  assert.equal(findings([item('wc', 'toilet', 1000, 3000, 400, 700)]).length, 0);
});
