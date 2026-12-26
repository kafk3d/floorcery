import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareBatch } from '../src/editor/editorApi.ts';
import type { BatchInput } from '../src/editor/editorApi.ts';
import { centreHeight, serviceMounting } from '../src/furniture/models/serviceTypes.ts';
import { collectInsights } from '../src/insights/insightEngine.ts';
import type { Fix } from '../src/insights/context.ts';
import { builtInHeight, installationPresets } from '../src/installation/installationSettings.ts';
import { requiredSockets, standards } from '../src/installation/standards.ts';
import type { StandardCheck, StandardId } from '../src/installation/standards.ts';
import { catalog } from '../src/services/catalogIndex.ts';
import { validateProject } from '../src/services/projectValidation.ts';
import type { Materials } from '../src/types/catalog.ts';
import type { Furniture, Polygon, Project, RoomSettings } from '../src/types/project.ts';

type Operation = BatchInput['operations'][number];
const materials: Materials = { wood: {} } as never;
const square = (x0: number, y0: number, x1: number, y1: number): Polygon => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const point = (
  id: string,
  type: 'socket' | 'switch' | 'dataoutlet',
  cx: number,
  height: number,
  extra: Partial<Furniture> = {},
): Furniture =>
  ({
    id,
    type,
    name: id,
    cx,
    cy: 20,
    w: 80,
    d: 40,
    h: serviceMounting[type].h,
    elev: height - serviceMounting[type].h / 2,
    rot: 0,
    color: '#ffffff',
    ...extra,
  }) as Furniture;
function project(
  furniture: Furniture[],
  rooms: { id: string; poly: Polygon; use?: RoomSettings['use'] }[],
  extra: Partial<Project> = {},
): Project {
  return {
    layoutType: 'empty',
    furniture,
    rooms: Object.fromEntries(rooms.map(({ id, use }) => [id, { name: id, mat: 'wood', use }])),
    architecture: {
      version: 2,
      walls: [[0, -100, 6000, 0, 'n']],
      windows: [],
      doors: [],
      slides: [],
      rooms: rooms.map(({ id, poly }) => ({ id, name: id, poly, mat: 'wood' })),
    },
    demolished: [],
    measures: [],
    ...extra,
  } as Project;
}
const apply = (source: Project, operations: Operation[]): Project =>
  prepareBatch(
    { requestId: 'installation', expectedRevision: 0, label: 'Test', operations },
    source,
    catalog,
    materials,
  ).next;
const gaps = (source: Project, ...ids: StandardId[]) =>
  collectInsights(
    { ...source, installation: { ...source.installation, standards: ids } },
    { catalog },
  ).insights.filter((insight) => insight.standard);
const heightOf = (source: Project, id: string): number =>
  centreHeight(source.furniture.find((item) => item.id === id)!);
const socketId = catalog.find((item) => item.type === 'socket' && !item.defaults.gangs)!.id;

test('a project height moves points at the previous default and keeps the others', () => {
  const source = project(
    [
      point('low', 'socket', 500, 300),
      point('worktop', 'socket', 900, 1100),
      point('light', 'switch', 1300, 1050),
    ],
    [{ id: 'room', poly: square(0, 0, 6000, 4000) }],
  );
  const next = apply(source, [
    { type: 'setInstallation', patch: { heights: { socket: 190 } }, moveExisting: true },
  ]);
  assert.equal(heightOf(next, 'low'), 190);
  assert.equal(heightOf(next, 'worktop'), 1100);
  assert.equal(heightOf(next, 'light'), 1050);
  const back = apply(next, [
    { type: 'setInstallation', patch: { heights: { socket: null } }, moveExisting: true },
  ]);
  assert.equal(heightOf(back, 'low'), builtInHeight('socket'));
  assert.equal(back.installation, undefined);
});

test('existing points stay in place unless the edit asks to move them', () => {
  const source = project(
    [point('low', 'socket', 500, 300)],
    [{ id: 'room', poly: square(0, 0, 6000, 4000) }],
  );
  const next = apply(source, [{ type: 'setInstallation', patch: { heights: { socket: 190 } } }]);
  assert.equal(heightOf(next, 'low'), 300);
  assert.equal(next.installation?.heights?.socket, 190);
});

test('new points use the project height and face, and an explicit height wins', () => {
  const source = project([], [{ id: 'room', poly: square(0, 0, 6000, 4000) }], {
    installation: { heights: { socket: 450 }, socketStandard: 'uk' },
  });
  const next = apply(source, [
    { type: 'addFurniture', catalogId: socketId, id: 'usual', cx: 1000, cy: 20 },
    {
      type: 'addFurniture',
      catalogId: socketId,
      id: 'explicit',
      cx: 2000,
      cy: 20,
      properties: { mountingHeight: 1100 },
    },
  ]);
  const usual = next.furniture.find((item) => item.id === 'usual')!;
  assert.equal(centreHeight(usual), 450);
  assert.equal(usual.standard, 'uk');
  assert.equal(usual.w, 86);
  assert.equal(heightOf(next, 'explicit'), 1100);
});

test('project heights reach the points of every level', () => {
  const lower = [point('down', 'socket', 500, 300)],
    room = { id: 'room', poly: square(0, 0, 6000, 4000) };
  const base = project([point('up', 'socket', 500, 300)], [room]);
  const { furniture, rooms, architecture } = project(lower, [{ ...room, id: 'cellar' }]);
  const source = {
    ...base,
    levels: [{ id: 'level-0', content: { furniture, rooms, architecture } }, { id: 'level-1' }],
    activeLevelId: 'level-1',
  } as Project;
  const next = apply(source, [
    { type: 'setInstallation', patch: { heights: { socket: 190 } }, moveExisting: true },
  ]);
  assert.equal(heightOf(next, 'up'), 190);
  assert.equal(centreHeight(next.levels![0].content!.furniture[0]), 190);
});

test('older projects load unchanged and unknown standards are kept but ignored', () => {
  const source = project([], [{ id: 'room', poly: square(0, 0, 6000, 4000), use: 'living' }]);
  assert.equal(validateProject(structuredClone(source)).installation, undefined);
  assert.deepEqual(collectInsights(source).standards, []);
  const future = validateProject({ ...source, installation: { standards: ['de-vde-0100'] } });
  assert.deepEqual(future.installation?.standards, ['de-vde-0100']);
  assert.deepEqual(collectInsights(future).standards, []);
  assert.throws(() =>
    apply(source, [
      { type: 'setInstallation', patch: { standards: ['de-vde-0100'] } } as unknown as Operation,
    ]),
  );
});

test('190 mm sockets satisfy the French height rule and miss the English one', () => {
  const source = project(
    [point('a', 'socket', 500, 190), point('b', 'socket', 900, 190)],
    [{ id: 'room', poly: square(0, 0, 6000, 4000), use: 'living' }],
  );
  const heights = (id: StandardId) =>
    gaps(source, id).filter((insight) => insight.rule === 'standards.mountingHeight');
  assert.equal(heights('fr-nf-c-15-100').length, 0);
  assert.equal(heights('fr-accessibility-2015').length, 0);
  const [gap] = heights('gb-approved-document-m');
  assert.deepEqual(gap.furnitureIds, ['a', 'b']);
  const fixed = apply(source, (gap.fix as Fix).operations as Operation[]);
  assert.equal(heightOf(fixed, 'a'), 450);
  assert.equal(gaps(fixed, 'gb-approved-document-m').length, 0);
});

test('Approved Document M leaves bathrooms and unknown rooms out and reports the unknown ones', () => {
  const source = project(
    [point('a', 'switch', 500, 1400), point('b', 'switch', 3500, 1400)],
    [
      { id: 'one', poly: square(0, 0, 3000, 4000), use: 'bathroom' },
      { id: 'two', poly: square(3000, 0, 6000, 4000) },
    ],
  );
  const result = collectInsights({
    ...source,
    installation: { standards: ['gb-approved-document-m'] },
  });
  assert.deepEqual(result.standards, [
    { id: 'gb-approved-document-m', gaps: 0, uncheckedRooms: 1 },
  ]);
});

test('bathroom distances follow each country', () => {
  const bath = {
    id: 'bath',
    type: 'bathtub',
    name: 'bath',
    cx: 400,
    cy: 1000,
    w: 800,
    d: 1700,
    h: 560,
    rot: 0,
  } as Furniture;
  const at = (gap: number, type: 'socket' | 'switch' = 'socket', height = 1100) =>
    project(
      [bath, point('p', type, 800 + gap + 40, height, { cy: 1000 })],
      [{ id: 'room', poly: square(0, 0, 6000, 4000), use: 'bathroom' }],
    );
  const wet = (source: Project, id: StandardId) =>
    gaps(source, id).filter((insight) => insight.rule === 'standards.wetZone').length;
  assert.equal(wet(at(590), 'fr-nf-c-15-100'), 1);
  assert.equal(wet(at(600), 'fr-nf-c-15-100'), 0);
  assert.equal(wet(at(590, 'socket', 2400), 'fr-nf-c-15-100'), 0);
  assert.equal(wet(at(2490), 'gb-bs-7671-701'), 1);
  assert.equal(wet(at(2500), 'gb-bs-7671-701'), 0);
  assert.equal(wet(at(700, 'switch'), 'gb-bs-7671-701'), 0);
});

test('a bath in the next room does not affect a socket', () => {
  const source = project(
    [
      {
        id: 'bath',
        type: 'bathtub',
        name: 'bath',
        cx: 2600,
        cy: 1000,
        w: 700,
        d: 1700,
        rot: 0,
      } as Furniture,
      point('p', 'socket', 3100, 300, { cy: 1000 }),
    ],
    [
      { id: 'one', poly: square(0, 0, 3000, 4000), use: 'bathroom' },
      { id: 'two', poly: square(3000, 0, 6000, 4000), use: 'bedroom' },
    ],
  );
  assert.equal(gaps(source, 'gb-bs-7671-701').length, 0);
});

test('French socket counts follow room use and area, and count every module', () => {
  const check = standards[0].checks.find((value) => value.kind === 'socketCount') as Extract<
    StandardCheck,
    { kind: 'socketCount' }
  >;
  assert.equal(requiredSockets(check, 'living', 12), 5);
  assert.equal(requiredSockets(check, 'living', 25), 6);
  assert.equal(requiredSockets(check, 'living', 40), 7);
  assert.equal(requiredSockets(check, 'bedroom', 9), 3);
  assert.equal(requiredSockets(check, 'kitchen', 4), 3);
  assert.equal(requiredSockets(check, 'kitchen', 8), 6);
  assert.equal(requiredSockets(check, 'hallway', 3), 0);
  assert.equal(requiredSockets(check, 'hallway', 5), 1);
  assert.equal(requiredSockets(check, 'toilet', 5), 0);
  assert.equal(requiredSockets(check, null, 20), 0);
  const room = [{ id: 'room', poly: square(0, 0, 3000, 3000), use: 'bedroom' as const }];
  const counts = (gangs: number) =>
    gaps(project([point('a', 'socket', 500, 300, { gangs })], room), 'fr-nf-c-15-100').map(
      (insight) => insight.params.count,
    );
  assert.deepEqual(counts(2), [2]);
  assert.deepEqual(counts(3), []);
});

test('country presets stay inside the height ranges they tick', () => {
  for (const preset of installationPresets)
    for (const standard of standards.filter(({ id }) => preset.standards.includes(id)))
      for (const check of standard.checks)
        if (check.kind === 'mountingHeight')
          for (const type of check.types) {
            const value = preset.heights[type] ?? builtInHeight(type);
            assert.ok(value >= (check.min ?? 0) && value <= (check.max ?? Infinity));
          }
});

const walled = (width: number, depth: number, extra: Furniture[], use: RoomSettings['use']) =>
  project(extra, [{ id: 'room', poly: square(0, 0, width, depth), use }], {
    architecture: {
      version: 2,
      walls: [
        [-100, -100, width + 100, 0, 'n'],
        [-100, depth, width + 100, depth + 100, 's'],
        [-100, 0, 0, depth, 'w'],
        [width, 0, width + 100, depth, 'e'],
      ],
      windows: [],
      doors: [],
      slides: [],
      rooms: [{ id: 'room', name: 'room', poly: square(0, 0, width, depth), mat: 'wood' }],
    },
  } as never);
const unit = (id: string, type: string, cx: number, w: number, extra: Partial<Furniture> = {}) =>
  ({ id, type, name: id, cx, cy: 300, w, d: 600, h: 900, rot: 0, ...extra }) as Furniture;
const missing = (source: Project, surface: 'wall' | 'worktop') =>
  gaps(source, 'us-nfpa-70').find((insight) => insight.id.includes(`${surface}`))?.params.count ??
  0;

test('the NEC wall rule spaces sockets around a room and stops at doors', () => {
  assert.equal(missing(walled(6000, 4000, [], 'bedroom'), 'wall'), 6);
  const around = [
    point('n1', 'socket', 1500, 300),
    point('n2', 'socket', 4500, 300),
    point('e', 'socket', 5980, 300, { cy: 2000, rot: 90 }),
    point('s1', 'socket', 4500, 300, { cy: 3980 }),
    point('s2', 'socket', 1500, 300, { cy: 3980 }),
    point('w', 'socket', 20, 300, { cy: 2000, rot: 90 }),
  ];
  assert.equal(missing(walled(6000, 4000, around, 'bedroom'), 'wall'), 0);
  assert.equal(missing(walled(6000, 4000, around.slice(1), 'bedroom'), 'wall'), 1);
  assert.equal(missing(walled(6000, 4000, around.slice(1), 'bathroom'), 'wall'), 0);
  const high = around.map((item, i) => (i ? item : point('n1', 'socket', 1500, 1750)));
  assert.equal(missing(walled(6000, 4000, high, 'bedroom'), 'wall'), 1);
  const door = {
    id: 'door',
    type: 'door',
    name: 'Door',
    cx: 3000,
    cy: -50,
    w: 900,
    d: 100,
    rot: 0,
  } as Furniture;
  const spread = [
    point('n1', 'socket', 400, 300),
    point('n2', 'socket', 4050, 300),
    point('e', 'socket', 5980, 300, { cy: 1700, rot: 90 }),
    point('s1', 'socket', 4700, 300, { cy: 3980 }),
    ...around.slice(4),
  ];
  assert.equal(missing(walled(6000, 4000, spread, 'bedroom'), 'wall'), 0);
  assert.equal(missing(walled(6000, 4000, [door, ...spread], 'bedroom'), 'wall'), 1);
});

test('the NEC worktop rule restarts after a sink or a hob', () => {
  const kitchen = (...items: Furniture[]) => walled(6000, 4000, items, 'kitchen');
  const top = [unit('c1', 'counter', 1000, 1200), unit('s', 'ksink', 2000, 800)];
  assert.equal(missing(kitchen(...top), 'worktop'), 1);
  assert.equal(missing(kitchen(...top, point('p', 'socket', 1000, 1100)), 'worktop'), 0);
  assert.equal(missing(kitchen(...top, point('p', 'socket', 1000, 300)), 'worktop'), 1);
  const second = unit('c2', 'counter', 3000, 1200);
  assert.equal(missing(kitchen(...top, second, point('p', 'socket', 1000, 1100)), 'worktop'), 1);
  assert.equal(missing(kitchen(), 'worktop'), 0);
});

test('a worktop does not count for the room behind the wall it stands against', () => {
  const source = project(
    [unit('c1', 'counter', 2700, 600, { cy: 2000, rot: 90, w: 2000 })],
    [
      { id: 'one', poly: square(0, 0, 3000, 4000), use: 'kitchen' },
      { id: 'two', poly: square(3080, 0, 6000, 4000), use: 'living' },
    ],
  );
  source.architecture!.walls = [[3000, 0, 3080, 4000, 'w']] as never;
  assert.deepEqual(
    gaps(source, 'us-nfpa-70')
      .filter((insight) => insight.id.includes('worktop'))
      .map((insight) => insight.roomId),
    ['one'],
  );
});

test('the NEC asks for a socket near the washbasin and in a long hallway', () => {
  const basin = unit('basin', 'vanity', 1500, 600, { d: 450, cy: 225 });
  const rulesOf = (source: Project) => gaps(source, 'us-nfpa-70').map((insight) => insight.rule);
  const bathroom = (...items: Furniture[]) => walled(4000, 3000, [basin, ...items], 'bathroom');
  assert.deepEqual(rulesOf(bathroom()), ['standards.basinSocket']);
  assert.deepEqual(rulesOf(bathroom(point('p', 'socket', 2200, 1100))), []);
  assert.deepEqual(rulesOf(bathroom(point('p', 'socket', 3500, 1100))), ['standards.basinSocket']);
  assert.deepEqual(rulesOf(walled(3000, 1200, [], 'hallway')), []);
  assert.deepEqual(rulesOf(walled(3100, 1200, [], 'hallway')), ['standards.socketCount']);
});

test('the NEC bath distance gives way when the whole bathroom is closer', () => {
  const bath = unit('bath', 'bathtub', 400, 800, { d: 1700, cy: 850, h: 560 });
  const wet = (width: number, x: number) =>
    gaps(
      walled(width, 1700, [bath, point('p', 'socket', x, 1100, { cy: 850 })], 'bathroom'),
      'us-nfpa-70',
    ).filter((insight) => insight.rule === 'standards.wetZone').length;
  assert.equal(wet(3000, 1500), 1);
  assert.equal(wet(3000, 1800), 0);
  assert.equal(wet(1600, 1580), 0);
});

test('Fair Housing heights reject 190 mm sockets and accept the US preset', () => {
  const at = (height: number) =>
    gaps(walled(4000, 3000, [point('p', 'socket', 500, height)], 'bedroom'), 'us-fair-housing-act')
      .length;
  assert.equal(at(190), 1);
  assert.equal(at(410), 0);
  assert.equal(at(1300), 1);
});
