import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog, MATS } from '../src/services/catalogIndex.ts';
import {
  createEditorApi,
  getProjectSchema,
  prepareBatch,
  type BatchInput,
} from '../src/editor/editorApi.ts';
import { sanitizeProjectStrings, validateProject } from '../src/services/projectValidation.ts';
import {
  canConnect,
  nextSystemLabel,
  sanitizeSystems,
  systemConnections,
  systemKindsFor,
} from '../src/furniture/models/serviceSystems.ts';
import { serviceSchedule } from '../src/editor/serviceEditing.ts';
import {
  buildPrintSheet,
  printDocument,
  type PrintOptions,
  type PrintSource,
} from '../src/print/printSheet.ts';
import {
  attachedToWall,
  carryWithWall,
  wallMetrics,
} from '../src/furniture/models/serviceWalls.ts';
import { serviceTypes } from '../src/furniture/models/serviceTypes.ts';
import { captureWallServices, carryWallServices } from '../src/editor/systemEditing.ts';
import { projectWalls } from '../src/editor/projectGeometry.ts';
import type { Project, Wall } from '../src/types/project.ts';
import type { Translate } from '../src/types/editor.ts';

type Operation = BatchInput['operations'][number];
type System = NonNullable<Project['systems']>[number];
type CodedError = { code?: string; message?: string };
type SystemsResult = {
  revision: number;
  systems: {
    label: string;
    location: string;
    rating: number;
    pointCount: number;
    points: { id: string; name: string }[];
  }[];
  unconnected: Record<string, { id: string }[]>;
  unconnectedCount: number;
  connections: Record<string, string[]>;
};

const variant = (type: string): string => catalog.find((item) => item.type === type)!.id;
const box = {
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
    ],
    rooms: [
      {
        id: 'kitchen',
        name: 'Kitchen',
        mat: 'wood',
        poly: [
          [100, 100],
          [3900, 100],
          [3900, 2900],
          [100, 2900],
        ],
      },
    ],
    openings: [],
  },
} as Operation;
const run = (operations: Operation[], base: Project = { rooms: {}, furniture: [] } as Project) =>
  prepareBatch({ requestId: 'systems', expectedRevision: 0, operations }, base, catalog, MATS).next;
const kitchen = (): Project =>
  run([
    box,
    {
      type: 'addFurniture',
      catalogId: variant('socket'),
      id: 's1',
      wall: { id: 'n', distance: 500 },
    },
    {
      type: 'addFurniture',
      catalogId: variant('socket'),
      id: 's2',
      wall: { id: 'n', distance: 1500 },
    },
    {
      type: 'addFurniture',
      catalogId: variant('waterpoint'),
      id: 'tap',
      wall: { id: 'e', distance: 500 },
    },
    { type: 'addFurniture', catalogId: variant('ceilinglight'), id: 'light', cx: 2000, cy: 1500 },
    {
      type: 'addSystem',
      system: {
        id: 'c12',
        kind: 'circuit',
        name: 'Kitchen sockets',
        label: 'C12',
        rating: 32,
        protection: 'RCD 1',
        location: 'Consumer unit in hallway cupboard',
      },
      connect: ['s1'],
    },
    { type: 'updateFurniture', id: 's2', patch: { system: 'c12' } },
  ]);
const fails = (
  operations: Operation[],
  base: Project,
  code: string | null,
  pattern: RegExp,
): void =>
  assert.throws(
    () => run(operations, base),
    (error) =>
      (!code || (error as CodedError).code === code) &&
      pattern.test((error as CodedError).message!),
  );

test('every service point type maps to at least one system kind', () => {
  for (const type of serviceTypes) assert.ok(systemKindsFor({ type }).length, type);
  assert.deepEqual(systemKindsFor({ type: 'socket' }), ['circuit']);
  assert.deepEqual(systemKindsFor({ type: 'extractorfan' }), ['circuit', 'ventilation']);
  assert.deepEqual(systemKindsFor({ type: 'radiator' }), ['heating']);
  assert.deepEqual(systemKindsFor({ type: 'sofa' }), []);
  assert.ok(canConnect({ type: 'drain' }, { kind: 'drainage' }));
  assert.ok(!canConnect({ type: 'drain' }, { kind: 'water' }));
  assert.equal(Object.isFrozen(systemConnections), true);
});

test('labels count up per kind and skip labels already used', () => {
  assert.equal(nextSystemLabel([], 'circuit'), 'C1');
  assert.equal(
    nextSystemLabel(
      [
        { kind: 'circuit', label: 'C1' } as System,
        { kind: 'circuit', label: 'c2' } as System,
        { kind: 'water', label: 'W1' } as System,
      ],
      'circuit',
    ),
    'C3',
  );
  assert.equal(nextSystemLabel([], 'heating'), 'Z1');
});

test('projects without systems stay valid and systems are checked for integrity', () => {
  assert.doesNotThrow(() => validateProject({ rooms: {}, furniture: [] } as Project));
  const project = kitchen();
  assert.deepEqual(
    project.furniture!.filter((item) => item.system).map((item) => item.id),
    ['s1', 's2'],
  );
  assert.doesNotThrow(() => validateProject(project));
  const dangling = structuredClone(project);
  dangling.furniture![0]!.system = 'missing';
  assert.throws(() => validateProject(dangling), /unknown system missing/);
  const wrong = structuredClone(project);
  wrong.furniture!.find((item) => item.id === 'tap')!.system = 'c12';
  assert.throws(() => validateProject(wrong), /cannot connect to a circuit system/);
  const duplicate = structuredClone(project);
  duplicate.systems!.push({ ...duplicate.systems![0]! });
  assert.throws(() => validateProject(duplicate), /unique/);
  const rated = structuredClone(project);
  rated.systems!.push({ id: 'w1', kind: 'water', name: 'Sink', rating: 16 });
  assert.throws(() => validateProject(rated), /circuits only/);
});

test('imported projects drop broken systems and connections instead of failing', () => {
  const project = kitchen();
  project.systems!.push({ id: 'bad', kind: 'gas' as never, name: 'Hob' }, {
    id: 'c12',
    kind: 'circuit',
  } as System);
  project.furniture!.find((item) => item.id === 'tap')!.system = 'c12';
  project.furniture!.find((item) => item.id === 'light')!.system = 'gone';
  sanitizeProjectStrings(project);
  assert.deepEqual(
    project.systems!.map((system) => system.id),
    ['c12'],
  );
  assert.equal(project.furniture!.find((item) => item.id === 'tap')!.system, undefined);
  assert.equal(project.furniture!.find((item) => item.id === 'light')!.system, undefined);
  assert.equal(project.furniture!.find((item) => item.id === 's1')!.system, 'c12');
  assert.doesNotThrow(() => validateProject(project));
  const empty = sanitizeSystems({
    systems: 'nope',
    furniture: [{ type: 'socket', system: 'x' }],
  } as never) as Project;
  assert.equal(empty.systems, undefined);
  assert.equal(empty.furniture![0]!.system, undefined);
});

test('batch operations add, update, connect and remove systems in one undo step', () => {
  const project = kitchen();
  assert.deepEqual(project.systems, [
    {
      id: 'c12',
      kind: 'circuit',
      name: 'Kitchen sockets',
      label: 'C12',
      rating: 32,
      protection: 'RCD 1',
      location: 'Consumer unit in hallway cupboard',
    },
  ]);
  const updated = run(
    [
      { type: 'updateSystem', id: 'c12', patch: { name: 'Kitchen ring', protection: null } },
      { type: 'addSystem', system: { id: 'w1', kind: 'water', name: 'Sink', label: 'W1' } },
      { type: 'updateFurniture', id: 'tap', patch: { system: 'w1' } },
      { type: 'updateFurniture', id: 's2', patch: { system: null } },
    ],
    project,
  );
  assert.equal(updated.systems![0]!.name, 'Kitchen ring');
  assert.equal(updated.systems![0]!.protection, undefined);
  assert.equal(updated.furniture!.find((item) => item.id === 'tap')!.system, 'w1');
  assert.equal(updated.furniture!.find((item) => item.id === 's2')!.system, undefined);
  const removed = run([{ type: 'removeSystem', id: 'c12' }], project);
  assert.equal(removed.systems, undefined);
  assert.ok(removed.furniture!.every((item) => item.system === undefined));
  assert.equal(project.furniture!.find((item) => item.id === 's1')!.system, 'c12');
  const generated = run(
    [{ type: 'addSystem', system: { kind: 'heating', name: 'Ground floor' } }],
    project,
  );
  assert.match(generated.systems!.at(-1)!.id, /^system-/);
  const added = run(
    [
      {
        type: 'addFurniture',
        catalogId: variant('socket'),
        id: 's3',
        wall: { id: 's', distance: 600 },
        properties: { gangs: 2, system: 'c12' },
      },
    ],
    project,
  );
  const socket = added.furniture!.find((item) => item.id === 's3')!;
  assert.deepEqual([socket.system, socket.gangs], ['c12', 2]);
});

test('batch operations reject incompatible, unknown and duplicate systems', () => {
  const project = kitchen();
  fails(
    [{ type: 'updateFurniture', id: 'tap', patch: { system: 'c12' } }],
    project,
    'INVALID_SYSTEM',
    /waterpoint.*connects to: water/,
  );
  fails(
    [{ type: 'updateFurniture', id: 's1', patch: { system: 'nope' } }],
    project,
    'NOT_FOUND',
    /Unknown system: nope/,
  );
  fails(
    [{ type: 'addSystem', system: { id: 'c12', kind: 'circuit', name: 'Again' } }],
    project,
    'DUPLICATE_ID',
    /already exists/,
  );
  fails(
    [{ type: 'addSystem', system: { kind: 'water', name: 'Sink', rating: 16 } }],
    project,
    'INVALID_SYSTEM',
    /circuits only/,
  );
  fails(
    [{ type: 'addSystem', system: { kind: 'circuit', name: 'X' }, connect: ['tap'] }],
    project,
    'INVALID_SYSTEM',
    /cannot connect/,
  );
  fails([{ type: 'removeSystem', id: 'gone' }], project, 'NOT_FOUND', /Unknown system/);
  fails([{ type: 'addSystem', system: { kind: 'circuit', name: '<b>' } }], project, null, /markup/);
  assert.ok(getProjectSchema().capabilities.includes('systems'));
  assert.deepEqual(getProjectSchema().systemConnections.waterpoint, ['water']);
  assert.match(JSON.stringify(getProjectSchema().batch), /addSystem/);
});

test('get_systems answers which breaker feeds the kitchen sockets', () => {
  const project = kitchen();
  const api = createEditorApi({
    getState: () => project,
    getRevision: () => 7,
    getCatalog: () => catalog,
    materials: MATS,
  } as never);
  const result = api.get_systems() as SystemsResult;
  assert.equal(result.revision, 7);
  const [circuit] = result.systems;
  assert.deepEqual(
    [circuit!.label, circuit!.location, circuit!.rating, circuit!.pointCount],
    ['C12', 'Consumer unit in hallway cupboard', 32, 2],
  );
  assert.deepEqual(circuit!.points[0], {
    id: 's1',
    type: 'socket',
    name: circuit!.points[0]!.name,
    room: { id: 'kitchen', name: 'Kitchen' },
    wall: { id: 'n', side: 'right', fromStart: 500, fromEnd: 3300 },
    height: 300,
    kinds: ['circuit'],
  });
  assert.deepEqual(
    result.unconnected.circuit!.map((point) => point.id),
    ['light'],
  );
  assert.deepEqual(
    result.unconnected.water!.map((point) => point.id),
    ['tap'],
  );
  assert.equal(result.unconnectedCount, 2);
  assert.deepEqual(result.connections.socket, ['circuit']);
});

test('the points schedule groups by system with its label and location', () => {
  const project = kitchen();
  const t: Translate = (key) =>
    (
      {
        'ui.systems.unconnected': 'Not connected',
      } as Record<string, string>
    )[key] ?? key;
  const rows = serviceSchedule(project.furniture!, t, project.systems);
  assert.deepEqual(rows[0], ['C12 · Kitchen sockets', '2', 'heading']);
  assert.deepEqual(rows[1], ['Consumer unit in hallway cupboard · 32\u00a0A · RCD 1', '', 'note']);
  assert.equal(rows[2]![1], '2');
  assert.deepEqual(rows[3], ['Not connected', '2', 'heading']);
  assert.equal(rows.length, 6);
  const flat = serviceSchedule(project.furniture!, t);
  assert.ok(flat.every((row) => row.length === 2));
});

test('long schedules continue on extra sheets instead of being cut off', () => {
  const rows = Array.from({ length: 140 }, (_, index) => [`Point ${index + 1}`, '1']);
  const sheet = buildPrintSheet(
    {
      bounds: { x: 0, y: 0, width: 8000, height: 6000 },
      layers: { walls: '', rooms: '', furniture: '' },
      rooms: rows,
      total: '140',
    } as PrintSource,
    {
      paper: 'A4',
      orientation: 'landscape',
      scale: 'auto',
      schedule: true,
      furniture: true,
      date: 'today',
      title: 'Flat',
      labels: {
        schedule: 'Room schedule',
        continued: 'continued',
        page: 'Sheet {page} of {pages}',
      },
    } as PrintOptions,
  );
  assert.ok(sheet.pages.length > 1);
  assert.equal(sheet.svg, sheet.pages[0]);
  const all = sheet.pages.join('');
  for (const index of [1, 70, 140])
    assert.ok(all.includes(`>Point ${index}<`), String(index));
  assert.ok(sheet.pages.at(-1)!.includes('>140<'));
  assert.ok(sheet.pages[1]!.includes('continued'));
  const html = printDocument(sheet, 'Flat');
  assert.equal(html.match(/<svg xmlns/g)!.length, sheet.pages.length);
});

test('dragging a wall carries its wall points along the same face', () => {
  const project = kitchen();
  const walls = project.architecture!.wallSegments!;
  const north = walls.find((wall) => wall.id === 'n')!;
  const points = attachedToWall(project.furniture!, 'n', walls);
  assert.deepEqual(
    points.map(({ item }) => item.id),
    ['s1', 's2'],
  );
  const moved = { ...north, start: { x: 0, y: 400 }, end: { x: 4000, y: 400 } };
  carryWithWall(points, north, moved);
  const s1 = project.furniture!.find((item) => item.id === 's1')!;
  assert.deepEqual([s1.cx, s1.cy, s1.rot, s1.wallId], [600, 520, 0, 'n']);
  const longer = { ...moved, start: { x: -1000, y: 400 } };
  carryWithWall(points, moved, longer, 'end');
  assert.equal(s1.cx, 600);
  const after = wallMetrics(s1, [longer]);
  assert.equal(after!.side, 'right');
});

test('the editor carries points of every wall a drag changes and keeps the start or end fixed', () => {
  const project = kitchen();
  const captured = captureWallServices(project);
  assert.deepEqual(
    captured.map((entry) => entry.wall.id),
    ['n', 'e'],
  );
  const walls = projectWalls(project).map((wall) => ({
    ...wall,
    start: { ...wall.start },
    end: { ...wall.end },
  }));
  const north = walls.find((wall) => wall.id === 'n')!;
  const tap = project.furniture!.find((item) => item.id === 'tap')!;
  const tapBefore = { ...tap };
  north.start = { x: -500, y: 0 };
  carryWallServices(captured, walls);
  const s1 = project.furniture!.find((item) => item.id === 's1')!;
  assert.equal(s1.cx, 600);
  assert.deepEqual(tap, tapBefore);
  north.end = { x: 4500, y: 0 };
  north.start = { x: 0, y: 0 };
  carryWallServices(captured, walls);
  assert.equal(s1.cx, 600);
  north.end = { x: 4000, y: 0 };
  north.start = { x: 0, y: 0 };
  carryWallServices(captured, walls);
  assert.equal(s1.cx, 600);
});

test('agent wall moves keep connected points on the wall and on their circuit', () => {
  const moved = run(
    [{ type: 'updateWall', id: 'n', patch: { start: { x: 0, y: 300 }, end: { x: 4000, y: 300 } } }],
    kitchen(),
  );
  const socket = moved.furniture!.find((item) => item.id === 's1')!;
  assert.deepEqual([socket.cx, socket.cy, socket.system], [600, 420, 'c12']);
});

test('proposals that change systems go stale when the system is edited first', async () => {
  let project = kitchen(),
    revision = 1;
  const api = createEditorApi({
    getState: () => project,
    getRevision: () => revision,
    getCatalog: () => catalog,
    materials: MATS,
    transact: (next: Project) => {
      project = next;
      revision++;
      return true as boolean;
    },
  } as never);
  const proposal = api.propose_batch({
    requestId: 'rename-circuit',
    expectedRevision: 1,
    rationale: 'Clearer name for the board.',
    operations: [{ type: 'updateSystem', id: 'c12', patch: { name: 'Kitchen ring' } }],
  }) as { status: string };
  assert.equal(proposal.status, 'pending');
  await api.apply_batch({
    requestId: 'user-edit',
    expectedRevision: 1,
    operations: [{ type: 'updateSystem', id: 'c12', patch: { label: 'C14' } }],
  });
  assert.equal(
    (api.get_insights() as { proposals: { status: string }[] }).proposals[0]!.status,
    'stale',
  );
});
