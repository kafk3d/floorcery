import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  type StairFurniture,
  type StairType,
  applyStairProperties,
  resizeStair,
  stairFix,
  stairGeometry,
  stairSpec,
  stairTypes,
  syncStair,
  mountStair,
} from '../src/furniture/models/stairSpec.ts';
import { stairPlanSymbol } from '../src/furniture/models/stairSymbols.ts';
import { catalog, searchCatalog } from '../src/services/catalogIndex.ts';
import { prepareBatch } from '../src/editor/editorApi.ts';
import { MATS } from '../src/data/catalog.ts';
import {
  furniturePropertyFields,
  validateFurnitureProperties,
} from '../src/models/furnitureSpec.ts';
import { createProjectQuote } from '../src/estimates/quoteEngine.ts';
import { contractorBill } from '../src/estimates/contractorBill.ts';
import { createWorkPlan } from '../src/estimates/workPlan.ts';
import { collectInsights } from '../src/insights/insightEngine.ts';
import { collectPlanIssues } from '../src/editor/planDiagnostics.ts';
import { captureBaseline, phaseChanges } from '../src/architecture/core/phases.ts';
import { validateProject } from '../src/services/projectValidation.ts';
import type { Furniture, Project } from '../src/types/project.ts';
import type { Fix } from '../src/insights/context.ts';
import type { EstimateSettings, Pair } from '../src/types/project.ts';

const item = (type: string) => catalog.find((entry) => entry.type === type)!;
const make = (type: StairType, extra: Partial<StairFurniture> = {}): StairFurniture =>
  syncStair({ id: 's1', type, cx: 0, cy: 0, rot: 0, rise: 2700, ...extra } as StairFurniture);
const emptyProject = (furniture: Furniture[] = []): Project =>
  ({
    rooms: {},
    furniture,
    architecture: { ceilingHeight: 2600 },
  }) as Project;

test('the stair spec derives riser, going and the 2R+G comfort check from the rise', () => {
  const spec = stairSpec({ type: 'stair-straight', rise: 2800 });
  assert.equal(spec.steps, 16);
  assert.equal(spec.stepsAuto, true);
  assert.equal(spec.riser, 175);
  assert.equal(spec.going, 250);
  assert.equal(spec.sum, 600);
  assert.equal(spec.comfort, 'ok');
  assert.equal(stairSpec({ type: 'stair-straight', rise: 2800, going: 300 }).comfort, 'high');
  assert.equal(stairSpec({ type: 'stair-straight', rise: 2800, going: 200 }).comfort, 'low');
  assert.equal(stairSpec({ type: 'stair-straight', rise: 2800, steps: 12 }).stepsAuto, false);
  assert.equal(stairSpec({ type: 'stair-straight' }, { ceilingHeight: 2400 }).rise, 2650);
  assert.equal(stairSpec({ type: 'stair-straight', rise: 99999, width: 5 }).rise, 5000);
});

test('footprints follow the type, parameters and turn direction', () => {
  assert.deepEqual(
    [make('stair-straight').w, make('stair-straight').d],
    [900, (Math.round(2700 / 175) - 1) * 250],
  );
  const l = make('stair-l');
  assert.deepEqual([l.w, l.d], [900 + 7 * 250, 6 * 250 + 900]);
  const u = make('stair-u', { width: 1000 });
  assert.deepEqual([u.w, u.d], [2100, 7 * 250 + 1000]);
  const right = stairGeometry(make('stair-l', { turn: 'right' }));
  const left = stairGeometry(make('stair-l', { turn: 'left' }));
  assert.ok(right.flights[1].origin.x > right.flights[0].origin.x);
  assert.ok(left.flights[1].origin.x < left.flights[0].origin.x);
  assert.equal(right.flights.reduce((sum, flight) => sum + flight.count, 0) + 1, 14);
  for (const type of stairTypes) {
    const f = make(type);
    for (const [x, y] of stairGeometry(f).outline) {
      assert.ok(Math.abs(x) <= f.w / 2 + 0.5 && Math.abs(y) <= f.d / 2 + 0.5, type);
    }
  }
});

test('property validation enforces limits and stair resize changes parameters', () => {
  const f = make('stair-straight');
  assert.throws(() => validateFurnitureProperties(f, { rise: 900 }), RangeError);
  assert.throws(() => validateFurnitureProperties(f, { going: 400 }), RangeError);
  assert.throws(() => validateFurnitureProperties(f, { steps: 5 }), RangeError);
  assert.throws(() => validateFurnitureProperties(f, { turn: 'left' }), RangeError);
  assert.throws(() => validateFurnitureProperties(f, { comfort: '1' } as never), RangeError);
  assert.doesNotThrow(() => validateFurnitureProperties(f, { rise: 3000, width: 1200 }));
  const keys = furniturePropertyFields(make('stair-u')).map((field) => field.key);
  assert.ok(
    ['rise', 'steps', 'going', 'width', 'turn', 'landing', 'handrail'].every((k) =>
      keys.includes(k),
    ),
  );
  const fitted = resizeStair(f, 1100, 14 * 250 + 20);
  assert.equal(fitted.patch.width, 1100);
  assert.equal(fitted.w, 1100);
  assert.equal(fitted.d % 250, 0);
  assert.equal(fitted.patch.rise, 2700);
  applyStairProperties(f, { matchCeiling: true }, { ceilingHeight: 2400 });
  assert.equal(f.rise, 2650);
  applyStairProperties(f, { steps: 12 });
  assert.equal(f.d, 11 * 250);
  applyStairProperties(f, { stepsAuto: true });
  assert.equal(f.steps, undefined);
});

test('the plan symbol draws treads, a cut line, a walk line with the riser count and rails', () => {
  for (const type of stairTypes) {
    const f = make(type, { handrail: 'both', openingAbove: true });
    const svg = stairPlanSymbol(type, f.w, f.d, '#d8bea2', false, f)!;
    assert.match(svg, /class="stair-body"/);
    assert.match(svg, /class="stair-walk"/);
    assert.match(svg, /UP · 15/);
    if (type !== 'stair-spiral') assert.match(svg, /class="stair-cut"/);
    assert.match(svg, /stair-opening/);
    assert.match(svg, /stair-upper/);
    assert.doesNotMatch(svg, /NaN|undefined/);
    assert.doesNotMatch(
      stairPlanSymbol(type, f.w, f.d, '#fff', false, { ...f, walkLine: false })!,
      /stair-walk"/,
    );
  }
});

test('the catalog lists stairs in their own section and search finds them', () => {
  const stairs = searchCatalog(catalog, { section: 'stairs' });
  assert.deepEqual(
    stairs.map((entry) => entry.type),
    ['stair-straight', 'stair-l', 'stair-u', 'stair-spiral'],
  );
  for (const word of ['stairs', 'staircase', 'stairwell', 'steps'])
    assert.equal(searchCatalog(catalog, { query: word, section: 'stairs' }).length, 4, word);
  assert.ok(searchCatalog(catalog, { section: 'stairs', room: 'entry' }).length === 4);
  assert.ok(item('stair-l').defaults!.landing! >= item('stair-l').defaults!.width!);
});

test('addFurniture places a staircase with validated properties at an exact pose', () => {
  const { next } = prepareBatch(
    {
      requestId: 'stairs',
      expectedRevision: 0,
      operations: [
        {
          type: 'addFurniture',
          catalogId: item('stair-l').id,
          id: 'agent',
          cx: 3000,
          cy: 2000,
          rot: 90,
          properties: { rise: 2700, width: 1000, turn: 'left' },
        },
      ],
    },
    emptyProject(),
    catalog,
    MATS,
  );
  const placed = next.furniture[0];
  assert.deepEqual(
    [placed.cx, placed.cy, placed.rot, placed.rise, placed.h, placed.turn],
    [3000, 2000, 90, 2700, 2700, 'left'],
  );
  assert.equal(placed.w, 1000 + 7 * 250);
  assert.throws(() =>
    prepareBatch(
      {
        requestId: 'bad',
        expectedRevision: 0,
        operations: [
          {
            type: 'addFurniture',
            catalogId: item('stair-straight').id,
            cx: 0,
            cy: 0,
            properties: { rise: 800 },
          },
        ],
      },
      emptyProject(),
      catalog,
      MATS,
    ),
  );
  const { next: ceiling } = prepareBatch(
    {
      requestId: 'default',
      expectedRevision: 0,
      operations: [{ type: 'addFurniture', catalogId: item('stair-straight').id, cx: 0, cy: 0 }],
    },
    emptyProject(),
    catalog,
    MATS,
  );
  assert.equal(ceiling.furniture[0].rise, 2850);
});

test('estimates price one line per staircase, optionally per step, and the bill gets ST codes', () => {
  const f = {
    ...make('stair-straight'),
    name: 'Straight Staircase',
    catalogItemId: item('stair-straight').id,
  };
  const project = { ...emptyProject([f]), estimateSettings: { currency: 'EUR' } } as Project;
  const rate = (
    targetId: string,
    amount: number,
  ): NonNullable<EstimateSettings['rates']>[number] => ({
    targetId,
    unit: 'item',
    money: { amountMinor: amount, currency: 'EUR' },
    source: { kind: 'manual', label: 'test' },
  });
  const priced = (rates: NonNullable<EstimateSettings['rates']>) =>
    createProjectQuote(
      { ...project, estimateSettings: { currency: 'EUR', rates } as EstimateSettings },
      { catalog },
    ).rows.find((row) => row.id === 'furniture:s1')!;
  const row = priced([rate('stairs:stair-straight', 250000)]);
  assert.equal(row.category, 'Stairs');
  assert.equal(row.amountMinor, 250000);
  const perStep = priced([rate('stairs:step', 20000)]);
  assert.equal(perStep.quantity, 15);
  assert.equal(perStep.amountMinor, 300000);
  const bill = contractorBill(project, { catalog });
  const line = bill.lines.find((entry) => entry.category === 'stairs')!;
  assert.match(line.ref, /^ST-STRAIGHT-[0-9A-Z]{4}$/);
  assert.equal(line.quantity, 1);
  assert.match(line.item, /stairs\.detail/);
  const plan = createWorkPlan(project, { catalog });
  const pack = plan.packages.find((entry) => entry.id === 'stairs')!;
  assert.equal(pack.quantity.value, 1);
  assert.ok(pack.durationDays >= 0.5);
  assert.ok(!plan.packages.some((entry) => entry.id === 'furnishing'));
});

test('suggestions flag steep stairs with a fix and stairs in a door swing', () => {
  const steep = make('stair-straight', { rise: 2700, steps: 12, going: 200, cx: 0, cy: 0 });
  const project = emptyProject([steep]);
  const { insights } = collectInsights(project, { catalog });
  const found = insights.find((entry) => entry.rule === 'stairs.steep')!;
  assert.match(found.summary, /^Steep stairs/);
  assert.equal((found.fix as Fix).operations[0].type, 'updateFurniture');
  assert.ok(
    (
      (found.fix as Fix).operations[0] as Extract<
        Fix['operations'][number],
        { type: 'updateFurniture' }
      >
    ).patch.steps! > 12,
  );
  const fixed = stairFix(steep)!;
  assert.ok(fixed.steps > 12);
  const comfortable = make('stair-straight', { rise: 2800, steps: 16, going: 250 });
  assert.equal(
    collectInsights(emptyProject([comfortable]), { catalog }).insights.filter(
      (entry) => entry.rule === 'stairs.steep',
    ).length,
    0,
  );
});

test('stairs do not raise clearance or walkway warnings against neighbours', () => {
  const stair = make('stair-straight', { cx: 0, cy: 0 });
  const chair = { id: 'c', type: 'chair', name: 'Chair', cx: 900, cy: 0, w: 400, d: 400, rot: 0 };
  assert.deepEqual(collectPlanIssues([stair, chair]), []);
  assert.ok(
    collectPlanIssues([stair, { ...chair, cx: 300 }]).some((i) => i.severity === 'collision'),
  );
});

test('stairs added after the baseline are new work', () => {
  const base = { ...emptyProject([]), demolished: [], baseline: undefined };
  const baseline = captureBaseline(base);
  const stair = make('stair-l', { cx: 2000, cy: 2000 });
  const changes = phaseChanges({ ...base, furniture: [stair], baseline });
  assert.equal(changes!.newStairs.length, 1);
  assert.equal(changes!.totals.newStairs, 1);
});

test('the townhouse template has a real staircase and no balustrade wall', () => {
  const { project }: { project: Project } = JSON.parse(
    readFileSync(new URL('../src/templates/townhouse-ground-floor.json', import.meta.url), 'utf8'),
  );
  const stair = project.furniture.find((entry) => entry.type === 'stair-straight');
  assert.ok(stair);
  assert.doesNotThrow(() => validateProject(project));
  assert.ok(!project.architecture!.wallSegments!.some((wall) => wall.id === 'stair-balustrade'));
  assert.equal(stairSpec(stair as StairFurniture).comfort, 'low');
  assert.equal(mountStair({ ...stair }, 2600).rise, 2850);
});

test('spiral stairs fit a circle with wedge treads around a centre pole', async () => {
  const { buildStairFurniture } = await import('../src/furniture/models/stairFurniture.ts');
  const f = make('stair-spiral', { diameter: 1800, turn: 'left' });
  assert.deepEqual([f.w, f.d, f.diameter], [1800, 1800, 1800]);
  const geometry = stairGeometry(f);
  assert.equal(geometry.wedges.length, geometry.spec.steps - 1);
  assert.equal(geometry.flights.length, 0);
  for (const wedge of geometry.wedges)
    for (const [x, y] of wedge.poly) assert.ok(Math.hypot(x, y) <= 900.5);
  const right = stairGeometry({ ...f, turn: 'right' });
  assert.equal(right.wedges[1].poly[0][0], -geometry.wedges[1].poly[0][0]);
  const model = buildStairFurniture(f)!;
  const parts: Record<string, number> = {};
  model.traverse(
    (node: { userData: { part?: string } }) =>
      node.userData.part && (parts[node.userData.part] = (parts[node.userData.part] || 0) + 1),
  );
  assert.equal(parts.tread, geometry.wedges.length);
  assert.equal(parts.pole, 1);
  assert.ok(parts.rail > geometry.wedges.length);
  assert.equal(resizeStair(f, 2000, 1500).patch.diameter, 2000);
});

test('winders replace the landing with tapered treads and shorten the stair', () => {
  const landing = make('stair-l', { steps: 16 });
  const winders = make('stair-l', { steps: 16, landingType: 'winders' });
  const geometry = stairGeometry(winders);
  assert.equal(geometry.landing, null);
  assert.equal(geometry.wedges.length, 3);
  assert.equal(winders.landing, winders.width);
  assert.ok(winders.w + winders.d < landing.w + landing.d);
  const levels = [
    ...geometry.flights.flatMap((flight) => flight.treads.map((tread) => tread.level)),
    ...geometry.wedges.map((wedge) => wedge.level),
  ].sort((a, b) => a - b);
  assert.deepEqual(
    levels,
    Array.from({ length: 15 }, (_, i) => i + 1),
  );
  const u = stairGeometry(make('stair-u', { steps: 18, landingType: 'winders' }));
  assert.equal(u.wedges.length, 6);
  const area = (poly: Pair[]): number =>
    Math.abs(
      poly.reduce((sum: number, [x, y], i) => {
        const [nx, ny] = poly[(i + 1) % poly.length];
        return sum + x * ny - nx * y;
      }, 0),
    ) / 2;
  const fan = u.wedges.reduce((sum, wedge) => sum + area(wedge.poly), 0);
  assert.ok(Math.abs(fan - u.w * u.spec.landing) < 1);
});

test('the walking height rises along the stair and is empty off it', async () => {
  const { stairHeightAt } = await import('../src/furniture/models/stairSpec.ts');
  const f = make('stair-straight', { cx: 1000, cy: 2000 });
  const bottom = stairHeightAt(f, { x: 1000, y: 2000 + f.d / 2 - 10 }),
    middle = stairHeightAt(f, { x: 1000, y: 2000 }),
    top = stairHeightAt(f, { x: 1000, y: 2000 - f.d / 2 + 5 });
  assert.ok(bottom! < 150);
  assert.ok(Math.abs(middle! - f.rise! / 2) < f.rise! * 0.1);
  assert.ok(top! > f.rise! * 0.95);
  assert.equal(stairHeightAt(f, { x: 3000, y: 2000 }), null);
  const turned = make('stair-straight', { cx: 0, cy: 0, rot: 90 });
  assert.ok(stairHeightAt(turned, { x: turned.d / 2 - 5, y: 0 })! > turned.rise! * 0.95);
  const spiral = make('stair-spiral', { cx: 0, cy: 0 });
  assert.notEqual(stairHeightAt(spiral, { x: -300, y: 300 }), null);
});
