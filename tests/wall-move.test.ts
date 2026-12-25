import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEditorApi } from '../src/editor/editorApi.ts';
import { createHistoryManager } from '../src/editor/historyManager.ts';
import { catalog, MATS } from '../src/services/catalogIndex.ts';
import { levelProject } from '../src/architecture/core/levels.ts';
import { projectWalls } from '../src/editor/projectGeometry.ts';
import type {
  BatchOperation,
  BatchResult,
  EditorApi,
  EditorApiOptions,
} from '../src/editor/editorApi.ts';
import type { Furniture, Polygon, Project, Rect, Room, Wall } from '../src/types/project.ts';

type WallSession = {
  api: EditorApi;
  state: () => Project;
  revision: () => number;
  edit: (operations: BatchOperation[], label?: string) => Promise<BatchResult>;
  flat: () => Promise<WallSession>;
  room: (id: string, project?: Project) => Room | undefined;
  wall: (id: string, project?: Project) => Wall | undefined;
  object: (id: string) => Furniture | undefined;
};

const fixture = (name: string): Record<string, unknown> =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
const flatPlan = fixture('draw-tester-flat.json');
const flatFurniture = fixture('draw-tester-furnish.json');

function session(): WallSession {
  const history = createHistoryManager<Project>();
  let state: Project = { furniture: [], rooms: {}, architecture: { wallSegments: [] } };
  let revision = 0;
  const api = createEditorApi({
    getState: () => state,
    getRevision: () => revision,
    getCatalog: () => catalog,
    materials: MATS,
    transact(next: Project) {
      const before = history.snapshot(state);
      state = next;
      const changed = history.record(before, state);
      if (changed) revision++;
      return changed;
    },
    undo() {
      state = history.undo(state)!;
      revision++;
    },
  } as unknown as EditorApiOptions);
  return {
    api,
    state: () => state,
    revision: () => revision,
    async edit(operations: BatchOperation[], label: string = 'Test edit'): Promise<BatchResult> {
      return api.apply_batch({
        requestId: `req-${revision}-${operations.length}-${operations[0].type}`,
        expectedRevision: revision,
        label,
        operations,
      });
    },
    async flat(): Promise<WallSession> {
      await api.set_floor_plan({
        ...flatPlan,
        requestId: 'draw-flat-1',
        expectedRevision: revision,
      });
      await api.apply_batch({
        requestId: 'furnish-flat',
        expectedRevision: revision,
        ...flatFurniture,
      });
      return this;
    },
    room(id: string, project: Project = state): Room | undefined {
      return (project.architecture?.rooms || []).find((room) => room.id === id);
    },
    wall(id: string, project: Project = state): Wall | undefined {
      return projectWalls(project).find((wall) => wall.id === id);
    },
    object(id: string): Furniture | undefined {
      return state.furniture.find((item) => item.id === id);
    },
  };
}

const area = (poly: Polygon): number => {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i],
      [x1, y1] = poly[(i + 1) % poly.length];
    sum += x0 * y1 - x1 * y0;
  }
  return Math.abs(sum) / 2 / 1e6;
};
const near = (actual: number, expected: number, tolerance: number = 0.005): void =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `expected ${expected}, got ${actual}`);
const roomArea = (c: WallSession, id: string): number => area(c.room(id)!.poly);
const roomIn = (project: Project, id: string): Room | undefined =>
  project.architecture!.rooms!.find((room) => room.id === id);
const box = (plan: WallSession, id: string): Rect => {
  const wall = plan.wall(id)!;
  return [wall.start.x, wall.start.y, wall.end.x, wall.end.y];
};

test('one moveWall batch moves the bathroom wall with its neighbour and both rooms, and warns about the cabinet', async () => {
  const c = await (await session()).flat();
  assert.equal(roomArea(c, 'room-bathroom').toFixed(2), '4.40');
  assert.equal(roomArea(c, 'room-living').toFixed(2), '26.64');
  const snapshot = JSON.stringify(c.state());
  const result = await c.edit(
    [{ type: 'moveWall', id: 'w-bath-right', distance: 300 }],
    'Move bathroom wall 300 mm',
  );
  assert.deepEqual(result, {
    changed: true,
    revision: 3,
    created: [],
    persistence: 'saved',
    movedWalls: ['w-bath-right'],
    stretchedWalls: ['w-bath-bottom'],
    warnings: ['Base Cabinet 400 (base-1) now overlaps wall w-bath-right.'],
  });
  assert.equal(roomArea(c, 'room-bathroom').toFixed(2), '5.06');
  assert.equal(roomArea(c, 'room-living').toFixed(2), '25.95');
  assert.equal(roomArea(c, 'room-bedroom').toFixed(2), '11.52');
  assert.deepEqual(box(c, 'w-bath-bottom'), [3550, 2550, 5950, 2550]);
  assert.deepEqual(box(c, 'w-bath-right'), [5950, 150, 5950, 2550]);
  const undone = await c.api.undo_agent_batch({ expectedRevision: 3 });
  assert.deepEqual(undone, { revision: 4, persistence: 'saved' });
  assert.equal(JSON.stringify(c.state()), snapshot);
  assert.equal(roomArea(c, 'room-bathroom').toFixed(2), '4.40');
  assert.equal(roomArea(c, 'room-living').toFixed(2), '26.64');
});

test('the to option gives the same move as the distance option', async () => {
  const byDistance = await (await session()).flat();
  await byDistance.edit([{ type: 'moveWall', id: 'w-bath-right', distance: 300 }]);
  const byPoint = await (await session()).flat();
  const result = await byPoint.edit([
    { type: 'moveWall', id: 'w-bath-right', to: { x: 5950, y: 1000 } },
  ]);
  assert.equal(JSON.stringify(byPoint.state()), JSON.stringify(byDistance.state()));
  assert.deepEqual(result.warnings, ['Base Cabinet 400 (base-1) now overlaps wall w-bath-right.']);
});

test('updateWall keeps its wall-only behaviour and reports the rooms it leaves behind', async () => {
  const c = await (await session()).flat();
  const result = await c.edit([
    {
      type: 'updateWall',
      id: 'w-bath-right',
      patch: { start: { x: 5950, y: 150 }, end: { x: 5950, y: 2550 } },
    },
  ]);
  assert.deepEqual(result.warnings, [
    'Room Bathroom (room-bathroom) no longer matches its walls: rebuild it with syncRoomsWithWalls.',
    'Room Kitchen and living (room-living) no longer matches its walls: rebuild it with syncRoomsWithWalls.',
    'Base Cabinet 400 (base-1) now overlaps wall w-bath-right.',
  ]);
  assert.equal(roomArea(c, 'room-bathroom').toFixed(2), '4.40');
  assert.deepEqual(box(c, 'w-bath-bottom'), [3550, 2550, 5650, 2550]);
});

test('syncRoomsWithWalls names the room and the open wall ends when the walls do not close it', async () => {
  const c = await (await session()).flat();
  await c.edit([
    {
      type: 'updateWall',
      id: 'w-bath-right',
      patch: { start: { x: 5950, y: 150 }, end: { x: 5950, y: 2550 } },
    },
  ]);
  const before = JSON.stringify(c.state());
  await assert.rejects(
    async () =>
      c.api.apply_batch({
        requestId: 'sync-open',
        expectedRevision: c.revision(),
        operations: [{ type: 'syncRoomsWithWalls' }],
      }),
    (error: { code: string; message: string }) => {
      assert.equal(error.code, 'INVALID_ROOMS');
      assert.match(error.message, /Bathroom \(room-bathroom\)/);
      assert.match(error.message, /w-bath-right at \(5950, 2550\)/);
      assert.match(error.message, /moveWall/);
      return true;
    },
  );
  assert.equal(JSON.stringify(c.state()), before);
});

test('an exterior wall moves with its joined walls, and windows and the entrance door keep their place', async () => {
  const c = await (await session()).flat();
  const result = await c.edit([{ type: 'moveWall', id: 'w-right', distance: -300 }]);
  assert.deepEqual(box(c, 'w-top'), [150, 150, 7950, 150]);
  assert.deepEqual(box(c, 'w-bottom'), [150, 6050, 7950, 6050]);
  assert.deepEqual(box(c, 'w-right'), [7950, 150, 7950, 6050]);
  near(roomArea(c, 'room-living'), 26.64 - 0.3 * 5.6);
  assert.equal(c.room('room-bedroom')!.poly.length, 4);
  assert.equal(c.object('win-living-1')!.cx, 7950);
  assert.equal(c.object('win-living-2')!.cx, 7950);
  assert.equal(c.object('door-entry')!.cx, 4000);
  assert.ok(result.warnings!.includes('Fridge (fridge-main) now overlaps wall w-right.'));
  assert.equal(result.warnings!.length, 1);
});

test('a wall with a door carries the door and its joined walls, and the rooms follow', async () => {
  const c = await (await session()).flat();
  const result = await c.edit([{ type: 'moveWall', id: 'w-bath-bottom', distance: -200 }]);
  assert.equal(c.object('door-bath')!.cy, 2750);
  assert.equal(c.object('door-bath')!.cx, 4600);
  assert.deepEqual(box(c, 'w-bath-bottom'), [3550, 2750, 5650, 2750]);
  assert.deepEqual(box(c, 'w-bath-right'), [5650, 150, 5650, 2750]);
  assert.deepEqual(box(c, 'w-bed-right'), [3550, 150, 3550, 3950]);
  near(roomArea(c, 'room-bathroom'), 4.8);
  near(roomArea(c, 'room-living'), 26.64 - 0.42);
  assert.deepEqual(result.warnings, []);
});

test('a T junction slides its stem end along the crossbar, and the crossbar keeps its ends', async () => {
  const c = await (await session()).flat();
  await c.edit([{ type: 'moveWall', id: 'w-bath-bottom', distance: 150 }]);
  assert.deepEqual(box(c, 'w-bed-right'), [3550, 150, 3550, 3950]);
  assert.deepEqual(box(c, 'w-bath-bottom'), [3550, 2400, 5650, 2400]);
  assert.deepEqual(box(c, 'w-bath-right'), [5650, 150, 5650, 2400]);
  assert.equal(c.object('door-bath')!.cy, 2400);
  near(roomArea(c, 'room-bathroom'), 4.1);
  near(roomArea(c, 'room-living'), 26.64 + 0.315);
});

test('a stem that starts on a crossbar keeps its T when it moves across the plan', async () => {
  const c = await (await session()).flat();
  await c.edit([{ type: 'moveWall', id: 'w-bath-right', distance: 300 }]);
  assert.deepEqual(box(c, 'w-top'), [150, 150, 8250, 150]);
  assert.deepEqual(box(c, 'w-bath-right'), [5950, 150, 5950, 2550]);
});

test('an L-shaped room is rebuilt as one L after its notch wall moves', async () => {
  const c = await session();
  await c.api.set_floor_plan({
    requestId: 'l-flat',
    expectedRevision: 0,
    label: 'L flat',
    floorPlan: {
      ceilingHeight: 2800,
      walls: [
        ['a', 0, 0, 4000, 0],
        ['b', 4000, 0, 4000, 2000],
        ['c', 4000, 2000, 2000, 2000],
        ['d', 2000, 2000, 2000, 4000],
        ['e', 2000, 4000, 0, 4000],
        ['f', 0, 4000, 0, 0],
      ].map(([id, x0, y0, x1, y1]) => ({
        id: `w-${id}`,
        start: { x: x0, y: y0 },
        end: { x: x1, y: y1 },
        thickness: 200,
        height: 2800,
        type: 'exterior',
      })),
      rooms: [
        {
          id: 'room-l',
          name: 'L room',
          mat: 'tile800',
          poly: [
            [100, 100],
            [3900, 100],
            [3900, 1900],
            [1900, 1900],
            [1900, 3900],
            [100, 3900],
          ],
        },
      ],
      openings: [],
    },
  });
  near(roomArea(c, 'room-l'), 10.44);
  const result = await c.edit([{ type: 'moveWall', id: 'w-d', distance: 400 }]);
  assert.equal(c.state().architecture!.rooms!.length, 1);
  near(roomArea(c, 'room-l'), 11.24);
  assert.deepEqual(result.warnings, []);
});

test('an angled wall moves along its normal and stretches the wall joined to its start', async () => {
  const c = await session();
  await c.api.set_floor_plan({
    requestId: 'angled',
    expectedRevision: 0,
    label: 'Angled',
    floorPlan: {
      ceilingHeight: 2800,
      walls: [
        {
          id: 'w-a',
          start: { x: 0, y: 0 },
          end: { x: 4000, y: 0 },
          thickness: 200,
          height: 2800,
          type: 'partition',
        },
        {
          id: 'w-b',
          start: { x: 4000, y: 0 },
          end: { x: 6000, y: 3000 },
          thickness: 200,
          height: 2800,
          type: 'partition',
        },
      ],
      rooms: [],
      openings: [],
    },
  });
  const result = await c.edit([{ type: 'moveWall', id: 'w-b', distance: 200 }]);
  const b = c.wall('w-b')!;
  near(b.start.x, 4000 + 200 * (3000 / Math.hypot(2000, 3000)), 0.01);
  near(b.start.y, -200 * (2000 / Math.hypot(2000, 3000)), 0.01);
  near(b.end.x, 6000 + (b.start.x - 4000), 0.01);
  near(b.end.y, 3000 + b.start.y, 0.01);
  const a = c.wall('w-a')!;
  assert.deepEqual(a.start, { x: 0, y: 0 });
  near(a.end.x, b.start.x, 0.01);
  near(a.end.y, b.start.y, 0.01);
  assert.deepEqual(result.warnings, []);
});

test('the same two-storey move edits only the level it names', async () => {
  const c = await (await session()).flat();
  await c.edit([{ type: 'addLevel', level: { id: 'level-2' }, copy: 'all' } as BatchOperation]);
  const upper = levelProject(c.state(), 'level-2');
  const upperWall = projectWalls(upper).find((wall) => wall.id.endsWith('w-bath-right'));
  const upperRoom = upper.architecture!.rooms!.find((room) => room.id.endsWith('room-bathroom'));
  assert.ok(upperWall, 'level-2 copies the bathroom wall');
  assert.ok(upperRoom, 'level-2 copies the bathroom room');
  const lowerGeometry = () => {
    const { archVersion, ...rest } = levelProject(c.state(), 'level-1');
    return JSON.stringify(rest);
  };
  const before1 = lowerGeometry();
  const result = await c.edit([
    { type: 'moveWall', id: upperWall.id, distance: 300, levelId: 'level-2' },
  ]);
  const after = levelProject(c.state(), 'level-2');
  near(area(roomIn(after, upperRoom.id)!.poly), 5.06);
  assert.equal(lowerGeometry(), before1);
  assert.equal(result.changed, true);
});

test('moving a wall too far fails and names the opening that would fall off its wall', async () => {
  const c = await (await session()).flat();
  const before = JSON.stringify(c.state());
  const revision = c.revision();
  await assert.rejects(
    c.edit([{ type: 'moveWall', id: 'w-bath-right', distance: -1950 }]),
    (error: { code: string; message: string }) => {
      assert.equal(error.code, 'INVALID_OPENING');
      assert.match(error.message, /door-bath/);
      assert.match(error.message, /w-bath-bottom/);
      return true;
    },
  );
  assert.equal(JSON.stringify(c.state()), before);
  assert.equal(c.revision(), revision);
});

test("moving a wall past its joined wall's far end is refused", async () => {
  const c = await (await session()).flat();
  await assert.rejects(
    c.edit([{ type: 'moveWall', id: 'w-bath-right', distance: -2250 }]),
    (error: { code: string; message: string }) => {
      assert.equal(error.code, 'INVALID_WALL');
      assert.match(error.message, /w-bath-bottom/);
      return true;
    },
  );
});

test('a zero move changes nothing and reports no warnings', async () => {
  const c = await (await session()).flat();
  const before = JSON.stringify(c.state());
  const revision = c.revision();
  const result = await c.edit([{ type: 'moveWall', id: 'w-bath-right', distance: 0 }]);
  assert.deepEqual(result, {
    changed: false,
    revision,
    created: [],
    persistence: 'unchanged',
    warnings: [],
  });
  assert.equal(JSON.stringify(c.state()), before);
});

test('moveWall rejects a wall with both distance and to', async () => {
  const c = await (await session()).flat();
  await assert.rejects(
    c.edit([{ type: 'moveWall', id: 'w-bath-right', distance: 10, to: { x: 1, y: 1 } }]),
    /exactly one of distance or to/,
  );
});

test('a batch that creates many overlaps reports at most ten warnings within 1.5 kB', async () => {
  const c = await (await session()).flat();
  const operations = Array.from(
    { length: 12 },
    (_, i) =>
      ({
        type: 'addFurniture',
        catalogId: 'floorcery:variant:00109',
        id: `pile-${i}`,
        cx: 5650,
        cy: 300 + i * 150,
        rot: 0,
      }) as BatchOperation,
  );
  const result = await c.edit(operations);
  assert.equal(result.warnings!.length, 10);
  assert.match(result.warnings!.at(-1)!, /^\d+ more: check get_insights and diagnostics\.$/);
  assert.ok(new TextEncoder().encode(JSON.stringify(result)).length < 1500);
});

test('an unknown wall names the wall IDs to read', async () => {
  const c = await (await session()).flat();
  await assert.rejects(
    c.edit([{ type: 'moveWall', id: 'w-missing', distance: 10 }]),
    (error: { code: string; message: string }) => {
      assert.equal(error.code, 'NOT_FOUND');
      assert.match(error.message, /get_project/);
      return true;
    },
  );
});

test('a straight wall drawn in two pieces moves as one run and keeps its room', async () => {
  const c = session();
  const wall = (id: string, x0: number, y0: number, x1: number, y1: number): Wall =>
    ({
      id,
      start: { x: x0, y: y0 },
      end: { x: x1, y: y1 },
      thickness: 200,
      height: 2700,
    }) as Wall;
  await c.edit(
    [
      {
        type: 'setFloorPlan',
        floorPlan: {
          walls: [
            wall('t1', 0, 0, 3000, 0),
            wall('t2', 3000, 0, 6000, 0),
            wall('r', 6000, 0, 6000, 4000),
            wall('b', 6000, 4000, 0, 4000),
            wall('l', 0, 4000, 0, 0),
          ],
          rooms: [
            {
              id: 'big',
              name: 'Big',
              mat: 'tile800',
              poly: [
                [100, 100],
                [5900, 100],
                [5900, 3900],
                [100, 3900],
              ],
            },
          ],
          openings: [],
          ceilingHeight: 2700,
        },
      } as unknown as BatchOperation,
    ],
    'Draw two-piece wall',
  );
  const result = await c.edit([{ type: 'moveWall', id: 't1', distance: 500 }], 'Move wall run');
  assert.deepEqual(result.movedWalls, ['t1', 't2']);
  assert.deepEqual(result.stretchedWalls, ['r', 'l']);
  const walls = Object.fromEntries(projectWalls(c.state()).map((w): [string, Wall] => [w.id, w]));
  assert.deepEqual([walls.t1.start.y, walls.t1.end.y], [-500, -500]);
  assert.deepEqual([walls.t2.start.y, walls.t2.end.y], [-500, -500]);
  assert.equal(walls.t2.start.x, 3000);
  const [room] = c.state().architecture!.rooms!;
  assert.deepEqual(room.poly, [
    [100, -400],
    [5900, -400],
    [5900, 3900],
    [100, 3900],
  ]);
  assert.equal(room.id, 'big');
  assert.equal(c.state().rooms.big.name, 'Big');
});
