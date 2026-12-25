import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { catalog, MATS } from '../src/services/catalogIndex.ts';
import { prepareBatch, type BatchInput } from '../src/editor/editorApi.ts';
import { normalizeProjectGeometry } from '../src/editor/projectGeometry.ts';
import { collectInsights } from '../src/insights/insightEngine.ts';
import type { Fix } from '../src/insights/context.ts';
import { createProjectQuote } from '../src/estimates/quoteEngine.ts';
import { createWorkPlan } from '../src/estimates/workPlan.ts';
import { buildPrintSheet, type PrintOptions, type PrintSource } from '../src/print/printSheet.ts';
import { serviceTypes } from '../src/furniture/models/serviceTypes.ts';
import type { CatalogItem } from '../src/types/catalog.ts';
import type { Translate } from '../src/types/editor.ts';
import type { EstimateSettings, Furniture, Project, Wall } from '../src/types/project.ts';

type Operation = BatchInput['operations'][number];
type SetFloorPlanOperation = Extract<Operation, { type: 'setFloorPlan' }>;
type CodedError = { code?: string; message?: string };

const preset = (): Project =>
  JSON.parse(
    readFileSync(new URL('../src/layouts/TwoBedroom.json', import.meta.url), 'utf8'),
  ) as Project;
const variant = (type: string): CatalogItem => catalog.find((item) => item.type === type)!;
const place = (project: Project, operations: Operation[]): Project =>
  prepareBatch({ requestId: 'services', expectedRevision: 0, operations }, project, catalog, MATS)
    .next;
const add = (type: string, cx: number, cy: number, extra = {}): Operation =>
  ({
    type: 'addFurniture',
    catalogId: variant(type).id,
    cx,
    cy,
    ...extra,
  }) as Operation;
const rules = (project: Project): string[] =>
  collectInsights(project, { catalog }).insights.map((insight) => insight.rule);

test('service points are catalog items with mounting heights that never collide', () => {
  assert.equal(new Set(serviceTypes).size, 8);
  for (const type of serviceTypes) assert.ok(variant(type), type);
  const project = place(preset(), [add('socket', 5800, 150), add('ceilinglight', 5800, 1120)]);
  const [socket, light] = project.furniture!.slice(-2) as [Furniture, Furniture];
  assert.deepEqual([socket.elev, socket.h], [260, 80]);
  assert.equal(socket.elev! + socket.h! / 2, 300);
  assert.deepEqual([light.elev, light.h], [2650, 150]);
  assert.ok(!rules(project).includes('layout.overlap'));
});

test('service suggestions stay quiet until the plan has service points', () => {
  const baseline = preset();
  normalizeProjectGeometry(baseline);
  assert.ok(!rules(baseline).some((rule) => rule.startsWith('services.')));
  const project = place(baseline, [add('switch', 3000, 2500)]);
  const found = collectInsights(project, { catalog }).insights;
  const bed = found.find((insight) => insight.rule === 'services.bedSocket')!;
  assert.ok(
    ((bed.fix as Fix).operations[0] as { catalogId: string }).catalogId === variant('socket').id,
  );
  assert.ok(found.some((insight) => insight.rule === 'services.kitchenSockets'));
  const fixed = place(project, (bed.fix as Fix).operations as Operation[]);
  const remaining = collectInsights(fixed, { catalog }).insights.filter(
    (insight) => insight.rule === 'services.bedSocket',
  );
  assert.ok(!remaining.some((insight) => insight.id === bed.id));
});

test('windowless bathrooms are fixed by adding an extractor fan point', () => {
  const project = preset();
  const vent = collectInsights(project, { catalog }).insights.find(
    (insight) => insight.id === 'bathroom.ventilation:bath',
  )!;
  assert.equal(
    ((vent.fix as Fix).operations[0] as { catalogId: string }).catalogId,
    variant('extractorfan').id,
  );
  assert.ok(
    !collectInsights(place(project, (vent.fix as Fix).operations as Operation[]), {
      catalog,
    }).insights.some((insight) => insight.id === 'bathroom.ventilation:bath'),
  );
});

test('estimates price service points per type and the work plan counts them', () => {
  const project = place(preset(), [
    add('socket', 5000, 150),
    add('socket', 6000, 150),
    add('socket', 7500, 150),
    add('waterpoint', 2200, 100),
  ]);
  project.estimateSettings = {
    currency: 'EUR',
    rates: [
      {
        targetId: 'services:socket',
        money: { amountMinor: 4500, currency: 'EUR' },
        unit: 'item',
        source: { kind: 'manual', label: 'Electrician' },
      },
    ],
  } as EstimateSettings;
  const quote = createProjectQuote(project, { catalog });
  const sockets = quote.rows.find((row) => row.id === 'services:socket')!;
  assert.equal(sockets.purchaseQuantity, 3);
  assert.equal(sockets.amountMinor, 13500);
  assert.equal(sockets.labelKey, 'ui.catalog.services.socket');
  assert.ok(!quote.rows.some((row) => row.id.startsWith('furniture:') && row.name === 'Socket'));
  const services = createWorkPlan(project, { catalog }).packages.find(
    (item) => item.id === 'services',
  )!;
  assert.deepEqual(services.quantity, { value: 4, unit: 'points' });
  assert.equal(services.cost.knownMinor, 13500);
});

test('the electrical and plumbing sheet shows only service points and their schedule', () => {
  const source = {
    bounds: { x: 0, y: 0, width: 12000, height: 12000 },
    layers: { walls: '<rect class="wall"/>', furniture: '<g class="sofa"/>', rooms: '' },
    rooms: [['Living', '20 m²']],
    total: '20 m²',
    services: {
      markup: '<g class="service-point"/>',
      schedule: [['Socket', '3']],
      total: '3',
    },
  } as PrintSource;
  const labels = {
    drawing: 'Drawing',
    services: 'Electrical and plumbing plan',
    servicesSchedule: 'Points schedule',
    schedule: 'Room schedule',
  };
  const sheet = buildPrintSheet(source, {
    paper: 'A4',
    orientation: 'auto',
    scale: 'auto',
    labels,
    phase: 'services',
    schedule: true,
    furniture: true,
    date: 'today',
  } as PrintOptions).svg;
  assert.ok(sheet.includes('service-point') && sheet.includes('class="wall"'));
  assert.ok(!sheet.includes('class="sofa"'));
  assert.ok(sheet.includes('Points schedule') && sheet.includes('Electrical and plumbing plan'));
});

const box = (extra: Wall[] = []): SetFloorPlanOperation =>
  ({
    type: 'setFloorPlan',
    preserveFurniture: false,
    floorPlan: {
      ceilingHeight: 2600,
      walls: [
        { id: 'n', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 200, height: 2600 },
        {
          id: 'e',
          start: { x: 4000, y: 0 },
          end: { x: 4000, y: 3000 },
          thickness: 200,
          height: 2600,
        },
        {
          id: 's',
          start: { x: 4000, y: 3000 },
          end: { x: 0, y: 3000 },
          thickness: 200,
          height: 2600,
        },
        { id: 'w', start: { x: 0, y: 3000 }, end: { x: 0, y: 0 }, thickness: 200, height: 2600 },
        {
          id: 'diag',
          start: { x: 6000, y: 0 },
          end: { x: 8000, y: 2000 },
          thickness: 240,
          height: 2600,
        },
        ...extra,
      ],
      rooms: [
        {
          id: 'room',
          name: 'Room',
          mat: 'wood',
          poly: [
            [100, 100],
            [3900, 100],
            [3900, 2900],
            [100, 2900],
          ],
        },
      ],
      openings: [{ id: 'door', wallId: 'n', offset: 2000, width: 900, type: 'door' }],
    },
  }) as SetFloorPlanOperation;
const socketId = (): string => variant('socket').id;
const plan = (operations: Operation[], base: Project = { rooms: {}, furniture: [] } as Project) =>
  prepareBatch({ requestId: 'wall', expectedRevision: 0, operations }, base, catalog, MATS).next;
const mount = (wall: Record<string, unknown>, extra: Record<string, unknown> = {}): Operation =>
  ({
    type: 'addFurniture',
    catalogId: socketId(),
    id: 'p',
    wall,
    ...extra,
  }) as Operation;
const point = (project: Project): Furniture => project.furniture!.find((item) => item.id === 'p')!;
const rejects = (operations: Operation[], pattern: RegExp): void =>
  assert.throws(
    () => plan([box(), ...operations]),
    (error) =>
      (error as CodedError).code === 'INVALID_PLACEMENT' &&
      pattern.test((error as CodedError).message!),
  );

test('wall placement mounts a socket flush, facing the room, from either corner', () => {
  const start = point(plan([box(), mount({ id: 'n', from: 'start', distance: 150, height: 600 })]));
  assert.deepEqual(
    [start.cx, start.cy, start.rot, start.elev, start.wallId],
    [250, 120, 0, 560, 'n'],
  );
  const end = point(plan([box(), mount({ id: 'n', from: 'end', distance: 300 })]));
  assert.deepEqual([end.cx, end.cy, end.elev], [3600, 120, 260]);
  const south = point(plan([box(), mount({ id: 's', from: 'start', distance: 500 })]));
  assert.deepEqual([south.cx, south.cy, south.rot], [3400, 2880, 180]);
  const west = point(plan([box(), mount({ id: 'w', from: 'end', distance: 400 })]));
  assert.deepEqual([west.cx, west.cy, west.rot], [120, 500, 270]);
  const outside = point(plan([box(), mount({ id: 'n', side: 'left', distance: 150 })]));
  assert.deepEqual([outside.cy, outside.rot], [-120, 180]);
});

test('a requested room cannot contradict an explicitly chosen wall face', () => {
  const valid = point(
    plan([box(), mount({ id: 'n', room: 'room', side: 'right', distance: 300 })]),
  );
  assert.deepEqual([valid.cy, valid.rot], [120, 0]);
  rejects([mount({ id: 'n', room: 'room', side: 'left', distance: 300 })], /does not face room/);
});

test('changing a socket plate layout preserves wall position and centre height', async () => {
  const { serviceSpec, socketCells } = await import('../src/furniture/models/serviceTypes.ts');
  const { validateProject } = await import('../src/services/projectValidation.ts');
  const operations = [
    box(),
    mount(
      { id: 'n', distance: 500, height: 900 },
      {
        properties: { gangs: 2, socketLayout: 'vertical' },
      },
    ),
  ];
  const project = plan(operations);
  const mounted = point(validateProject(project) as Project);
  assert.deepEqual(
    [mounted.w, mounted.h, mounted.cx, mounted.cy, mounted.elev! + mounted.h! / 2],
    [80, 151, 600, 120, 899.5],
  );
  assert.deepEqual(
    socketCells(serviceSpec(mounted), 0.08, 0.151).map(({ x, y }) => [x, Math.round(y * 2000)]),
    [
      [0, 71],
      [0, -71],
    ],
  );
  const grid = point(
    plan(
      [
        {
          type: 'updateFurniture',
          id: 'p',
          patch: { gangs: 4, socketLayout: 'grid' },
        } as Operation,
      ],
      project,
    ),
  );
  assert.deepEqual(
    [grid.w, grid.h, grid.cx, grid.cy, grid.elev],
    [151, 151, mounted.cx, mounted.cy, mounted.elev],
  );
  assert.equal(
    new Set(socketCells(serviceSpec(grid), 0.151, 0.151).map(({ x, y }) => [x, y].join(','))).size,
    4,
  );
});

test('overlapping wall service points group by physical face and sort by height', async () => {
  const { serviceStackMap } = await import('../src/editor/serviceEditing.ts');
  const carrier = { type: 'socket', cx: 500, cy: 120, d: 40, rot: 0, h: 80 };
  const lower = { ...carrier, id: 'lower', elev: 260 };
  const higher = { ...carrier, id: 'higher', type: 'switch', cy: 115, d: 30, elev: 1010 };
  const opposite = { ...carrier, id: 'other', cy: -120, rot: 180, elev: 260 };
  const stacks = serviceStackMap([higher, opposite, lower]);
  assert.deepEqual(stacks.get(lower.id), [lower, higher]);
  assert.equal(stacks.get(higher.id), stacks.get(lower.id));
  assert.equal(stacks.has(opposite.id), false);
});

test('wall placement follows rotated walls and moved walls', () => {
  const angled = point(plan([box(), mount({ id: 'diag', side: 'left', distance: 1000 })]));
  assert.ok(
    Math.abs(angled.cx - (6000 + 707.1 + 0.70711 * 140)) < 0.2,
    String(angled.cx),
  );
  assert.ok(Math.abs(angled.cy - (707.1 - 0.70711 * 140)) < 0.2, String(angled.cy));
  assert.equal(angled.rot, 225);
  const moved = plan([
    box(),
    mount({ id: 'n', distance: 150, height: 600 }),
    {
      type: 'updateWall',
      id: 'n',
      patch: { start: { x: 0, y: 100 }, end: { x: 4000, y: 100 } },
    } as Operation,
  ]);
  assert.deepEqual([point(moved).cx, point(moved).cy, point(moved).wallId], [250, 220, 'n']);
  const removed = plan([
    box(),
    mount({ id: 'diag', side: 'right', distance: 900 }),
    { type: 'removeWall', id: 'diag' } as Operation,
  ]);
  assert.equal(point(removed).wallId, undefined);
});

test('wall placement updates height and distance and keeps the face', () => {
  const project = plan([box(), mount({ id: 's', distance: 500 })]);
  const raised = point(
    plan([{ type: 'updateFurniture', id: 'p', wall: { height: 1100 } } as Operation], project),
  );
  assert.deepEqual([raised.cx, raised.cy, raised.elev], [3400, 2880, 1060]);
  const slid = point(
    plan(
      [{ type: 'updateFurniture', id: 'p', wall: { from: 'end', distance: 250 } } as Operation],
      project,
    ),
  );
  assert.deepEqual([slid.cx, slid.cy, slid.rot], [350, 2880, 180]);
  assert.throws(
    () => plan([{ type: 'updateFurniture', id: 'p', wall: { id: 'n' } } as Operation], project),
    (error) => (error as CodedError).code === 'INVALID_PLACEMENT',
  );
});

test('wall placement validates distance, height, openings and type', () => {
  rejects([mount({ id: 'n', distance: 30 })], /distance must be from 40 to 3760/);
  rejects([mount({ id: 'n', distance: 3790 })], /distance must be/);
  rejects([mount({ id: 'n', distance: 150, height: 2590 })], /height must be from 40 to 2560/);
  rejects([mount({ id: 'n', distance: 1900, height: 300 })], /door door/);
  rejects([mount({ id: 'missing', distance: 100 })], /Unknown wall/);
  rejects(
    [
      {
        type: 'addFurniture',
        catalogId: variant('ceilinglight').id,
        wall: { id: 'n', distance: 500 },
      } as Operation,
    ],
    /not wall-mounted/,
  );
  rejects([mount({ id: 'n', distance: 150, height: 600 }, { properties: { elev: 100 } })], /once/);
  assert.throws(
    () => plan([box(), { type: 'addFurniture', catalogId: socketId() } as Operation]),
    (error) => (error as CodedError).code === 'INVALID_PLACEMENT',
  );
  const above = point(plan([box(), mount({ id: 'n', distance: 1900, height: 2300 })]));
  assert.equal(above.elev, 2260);
});

test('partitions need a side or room, and rooms pick the right wall segment', () => {
  const split = box([
    {
      id: 'part',
      start: { x: 2000, y: 100 },
      end: { x: 2000, y: 2900 },
      thickness: 100,
      height: 2600,
    } as Wall,
  ]);
  split.floorPlan.rooms = [
    {
      id: 'west',
      name: 'West',
      mat: 'wood',
      poly: [
        [100, 100],
        [1950, 100],
        [1950, 2900],
        [100, 2900],
      ],
    },
    {
      id: 'east',
      name: 'East',
      mat: 'wood',
      poly: [
        [2050, 100],
        [3900, 100],
        [3900, 2900],
        [2050, 2900],
      ],
    },
  ];
  split.floorPlan.openings = [];
  assert.throws(
    () => plan([split, mount({ id: 'part', distance: 500 })]),
    (error) =>
      (error as CodedError).code === 'INVALID_PLACEMENT' &&
      /room east on its left and room west on its right/.test((error as CodedError).message!),
  );
  const east = point(plan([split, mount({ id: 'part', room: 'east', distance: 500 })]));
  assert.deepEqual([east.cx, east.cy, east.rot], [2070, 600, 270]);
  const corner = point(plan([split, mount({ id: 'n', room: 'east', distance: 150 })]));
  assert.deepEqual([corner.cx, corner.cy], [2200, 120]);
});

test('service properties have defaults, validate, resize plates and keep centre heights', async () => {
  const { serviceSpec, serviceGroup } = await import('../src/furniture/models/serviceTypes.ts');
  const { applyFurnitureProperties, furniturePropertyFields } =
    await import('../src/models/furnitureSpec.ts');
  const legacy = { type: 'socket', w: 150, d: 40, h: 80, elev: 300, color: '#f4f3ef' };
  assert.deepEqual(
    [serviceSpec(legacy).gangs, serviceSpec(legacy).finish, serviceSpec(legacy).standard],
    [2, 'white', 'eu'],
  );
  assert.equal(serviceSpec({ type: 'socket', w: 80, color: '#112233' }).finish, 'custom');
  assert.equal(serviceSpec({ type: 'waterpoint', w: 100 }).finish, 'chrome');
  const keys = furniturePropertyFields(legacy as Furniture).map((field) => field.key);
  for (const key of ['standard', 'gangs', 'usb', 'finish', 'mountingHeight'])
    assert.ok(keys.includes(key), key);
  const uk = { ...legacy };
  applyFurnitureProperties(uk as Furniture, { standard: 'uk', gangs: 2, finish: 'brass' });
  assert.deepEqual([uk.w, uk.h, uk.elev + uk.h / 2], [146, 86, 340]);
  applyFurnitureProperties(
    uk as Furniture,
    {
      mountingHeight: 450,
    } as unknown as Partial<Furniture>,
  );
  assert.equal(uk.elev, 407);
  assert.throws(
    () => applyFurnitureProperties(uk as Furniture, { finish: 'gold' }),
    /must be one of/,
  );
  assert.throws(
    () => applyFurnitureProperties(uk as Furniture, { lightKind: 'pendant' }),
    /not available/,
  );
  const light = { type: 'ceilinglight', w: 300, d: 300, h: 150, elev: 2450 };
  applyFurnitureProperties(light as Furniture, { lightKind: 'pendant' });
  assert.deepEqual([light.w, light.h, light.elev + light.h], [320, 800, 2600]);
  const drain = { type: 'drain', w: 110, d: 110, h: 20, elev: 0 };
  applyFurnitureProperties(drain as Furniture, { drainKind: 'wall', diameter: 40 });
  assert.deepEqual([drain.w, drain.h, drain.elev + drain.h / 2], [80, 80, 500]);
  assert.equal(serviceGroup(drain as Furniture)!.key, 'services:drain:wall:d40');
  assert.throws(() =>
    plan([
      box(),
      mount({ id: 'n', distance: 150 }),
      { type: 'updateFurniture', id: 'p', patch: { finish: 'gold' } } as never,
    ]),
  );
  const styled = point(
    plan([box(), mount({ id: 'n', distance: 150 }, { properties: { gangs: 3, usb: true } })]),
  );
  assert.deepEqual([styled.w, styled.gangs, styled.usb, styled.cy], [222, 3, true, 120]);
});

test('quotes group service points by variant and properties with translated labels', async () => {
  const { quoteRowName } = await import('../src/services/quoteLabels.ts');
  const project = plan([
    box(),
    mount({ id: 'n', distance: 150 }),
    mount({ id: 'n', distance: 600 }, { id: 'p2' }),
    mount(
      { id: 's', distance: 600 },
      { id: 'p3', properties: { gangs: 2, usb: true, finish: 'brass' } },
    ),
  ]);
  project.estimateSettings = {
    currency: 'EUR',
    rates: [
      {
        targetId: 'services:socket',
        money: { amountMinor: 4000, currency: 'EUR' },
        unit: 'item',
        source: { kind: 'manual', label: 'Electrician' },
      },
    ],
  } as EstimateSettings;
  const rows = createProjectQuote(project, { catalog }).rows.filter(
    (row) => row.category === 'Services',
  );
  assert.deepEqual(
    rows.map((row) => [row.id, row.netQuantity, row.amountMinor]),
    [
      ['services:socket', 2, 8000],
      ['services:socket:2-gang:usb:brass', 1, 4000],
    ],
  );
  assert.equal(rows[1]!.name, 'Socket · 2-gang · with USB · brass');
  const t: Translate = (key, params) =>
    key === 'ui.service.gangs' ? `${params!.count}x` : key.split('.').at(-1)!;
  assert.equal(quoteRowName(rows[1]!, t), 'socket · 2x · usb · brass');
});

test('IEC plan symbols render every option against the wall face and survive print view', async () => {
  const { servicesPlanSymbol, serviceHeightText } =
    await import('../src/furniture/models/servicesSymbols.ts');
  const { printViewCss } = await import('../src/print/printSheet.ts');
  const options: Record<string, Record<string, unknown>[]> = {
    socket: [{}, { gangs: 2 }, { gangs: 3, usb: true }],
    switch: [{}, { gangs: 2 }, { gangs: 3 }, { switchKind: 'twoWay' }, { switchKind: 'dimmer' }],
    dataoutlet: [{ outletKind: 'data' }, { outletKind: 'tv' }, {}],
    sconce: [{}],
    ceilinglight: [{}, { lightKind: 'downlight' }, { lightKind: 'pendant' }],
    extractorfan: [{}, { mount: 'wall' }],
    waterpoint: [{}, { water: 'hot' }],
    drain: [{}, { drainKind: 'wall', diameter: 50 }],
  };
  for (const [type, list] of Object.entries(options))
    for (const value of list) {
      const symbol = servicesPlanSymbol(type, 80, 40, false, { type, ...value })!;
      assert.match(symbol, /class="svc"/);
      assert.doesNotMatch(symbol, /NaN|undefined/);
    }
  assert.match(servicesPlanSymbol('socket', 80, 40, false, { type: 'socket' })!, /M0 -20V/);
  assert.match(
    servicesPlanSymbol('waterpoint', 100, 60, false, { type: 'waterpoint', water: 'hot' })!,
    /#c2412d/,
  );
  assert.equal(serviceHeightText({ type: 'socket', elev: 260, h: 80 }), '+300');
  assert.equal(serviceHeightText({ type: 'ceilinglight', elev: 2650, h: 150 }), '');
  assert.match(printViewCss, /#gFurn \.svc \.svc-solid\{fill:#111/);
});

test('3D service models carry their options and sit flush on the wall face', async () => {
  const THREE = await import('three');
  const { buildServicesFurniture } = await import('../src/furniture/models/servicesFurniture.ts');
  const cases = [
    { type: 'socket', w: 222, d: 40, h: 80, elev: 260, gangs: 3, usb: true },
    { type: 'socket', w: 146, d: 40, h: 86, elev: 257, standard: 'uk', gangs: 2 },
    { type: 'socket', w: 70, d: 40, h: 114, elev: 243, standard: 'us', finish: 'black' },
    { type: 'socket', w: 151, d: 40, h: 151, elev: 225, gangs: 4, socketLayout: 'grid' },
    {
      type: 'socket',
      w: 86,
      d: 40,
      h: 146,
      elev: 227,
      gangs: 2,
      standard: 'uk',
      socketLayout: 'vertical',
    },
    {
      type: 'socket',
      w: 70,
      d: 40,
      h: 228,
      elev: 186,
      gangs: 2,
      standard: 'us',
      socketLayout: 'vertical',
    },
    { type: 'switch', w: 80, d: 30, h: 80, elev: 1010, switchKind: 'dimmer', finish: 'brass' },
    { type: 'dataoutlet', w: 80, d: 40, h: 80, elev: 260, outletKind: 'combo' },
    { type: 'waterpoint', w: 100, d: 60, h: 60, elev: 470, water: 'hot' },
    { type: 'drain', w: 90, d: 60, h: 90, elev: 455, drainKind: 'wall' },
  ];
  for (const f of cases) {
    const model = buildServicesFurniture(f as Furniture)!,
      bounds = new THREE.Box3().setFromObject(model);
    assert.equal(model.userData.serviceType, f.type);
    assert.ok(Math.abs(bounds.min.z + f.d / 2000) < 0.0012, `${f.type} back ${bounds.min.z}`);
    assert.ok(
      Math.abs((bounds.min.y + bounds.max.y) / 2 - (f.elev + f.h / 2) / 1000) < 0.01,
      f.type,
    );
    let meshes = 0;
    model.traverse((node) => (meshes += (node as { isMesh?: boolean }).isMesh ? 1 : 0));
    assert.ok(meshes >= 4, `${f.type} has ${meshes} meshes`);
  }
});

test('the bedside socket fix mounts the socket on the wall behind the bed', () => {
  const bed = catalog.find((item) => item.type === 'bed')!;
  const project = plan([
    box(),
    {
      type: 'addFurniture',
      catalogId: bed.id,
      id: 'bed',
      cx: 2600,
      cy: 100 + bed.d / 2,
    } as Operation,
    mount({ id: 's', distance: 500 }),
  ]);
  const fix = (
    collectInsights(project, { catalog }).insights.find(
      (insight) => insight.rule === 'services.bedSocket',
    )!.fix as Fix
  ).operations[0]!;
  assert.equal((fix as { wall?: { id: string } }).wall!.id, 'n');
  const socket = plan([fix as Operation], project).furniture!.at(-1)!;
  assert.deepEqual([socket.cy, socket.rot, socket.wallId], [120, 0, 'n']);
});
