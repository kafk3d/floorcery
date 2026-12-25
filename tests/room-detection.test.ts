import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  applyRoomPlan,
  compareRoomsWithWalls,
  detectRooms,
  followWallsSync,
  planRoomSync,
  regionArea,
  roomsFollowWalls,
} from '../src/architecture/core/roomDetection.ts';
import { collectInsights } from '../src/insights/insightEngine.ts';
import type { Materials } from '../src/types/catalog.ts';
import type {
  Furniture,
  LegacyDoor,
  LegacySlide,
  LegacyWall,
  Pair,
  Project,
  Rect,
  Room,
  RoomSettings,
  Wall,
} from '../src/types/project.ts';

const M2 = 1e6;
const TOLERANCE = 2000;
const wall = (id: string, [x0, y0]: Pair, [x1, y1]: Pair, thickness: number = 200): Wall =>
  ({
    id,
    start: { x: x0, y: y0 },
    end: { x: x1, y: y1 },
    thickness,
    height: 2800,
    type: 'partition',
    loadBearing: false,
    materialId: null,
  }) as Wall;
const plan = (walls: Wall[], extra: Partial<Project> = {}): Project =>
  ({
    furniture: [] as Furniture[],
    demolished: [] as string[],
    architecture: {
      version: 2,
      walls: [] as LegacyWall[],
      angledWalls: walls,
      windows: [] as Rect[],
      doors: [] as LegacyDoor[],
      slides: [] as LegacySlide[],
      rooms: [] as Room[],
    },
    ...extra,
  }) as Project;
const box = (
  prefix: string,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  t: number = 200,
): Wall[] => [
  wall(`${prefix}-n`, [x0, y0], [x1, y0], t),
  wall(`${prefix}-e`, [x1, y0], [x1, y1], t),
  wall(`${prefix}-s`, [x1, y1], [x0, y1], t),
  wall(`${prefix}-w`, [x0, y1], [x0, y0], t),
];
const areas = (project: Project): number[] => detectRooms(project).map((room) => room.area);
const near = (actual: number, expected: number): void =>
  assert.ok(
    Math.abs(actual - expected * M2) <= TOLERANCE,
    `expected ${expected} m2, got ${actual / M2} m2`,
  );

test('a closed rectangle becomes one room along the inner wall faces', () => {
  const rooms = detectRooms(plan(box('w', -100, -100, 8100, 6100)));
  assert.equal(rooms.length, 1);
  near(rooms[0].area, 48);
  assert.deepEqual(rooms[0].holes, []);
});

test('a partition splits a rectangle into two rooms with the right areas', () => {
  const walls = [...box('w', -100, -100, 8100, 6100), wall('p', [3000, -100], [3000, 6100])];
  const rooms = detectRooms(plan(walls));
  assert.equal(rooms.length, 2);
  near(rooms[0].area, 2.9 * 6);
  near(rooms[1].area, 4.9 * 6);
});

test('an L shaped outline gives one room with the notch excluded', () => {
  const walls = [
    wall('a', [0, 0], [6000, 0]),
    wall('b', [6000, 0], [6000, 3000]),
    wall('c', [6000, 3000], [3000, 3000]),
    wall('d', [3000, 3000], [3000, 6000]),
    wall('e', [3000, 6000], [0, 6000]),
    wall('f', [0, 6000], [0, 0]),
  ];
  const rooms = detectRooms(plan(walls));
  assert.equal(rooms.length, 1);
  near(rooms[0].area, 5.8 * 2.8 + 2.8 * 3.0);
});

test('walls at an angle close a triangle whose inner face is a similar triangle', () => {
  const walls = [
    wall('floor', [0, 0], [4000, 0]),
    wall('slope', [4000, 0], [0, 3000]),
    wall('left', [0, 3000], [0, 0]),
  ];
  const rooms = detectRooms(plan(walls));
  assert.equal(rooms.length, 1);
  near(rooms[0].area, 6 * 0.9 * 0.9);
});

test('a T junction that stops 40 mm short of the wall still splits the room', () => {
  const walls = [...box('w', -100, -100, 8100, 6100), wall('p', [3000, -60], [3000, 6100])];
  const rooms = detectRooms(plan(walls));
  assert.equal(rooms.length, 2);
  near(rooms[0].area, 2.9 * 6);
  near(rooms[1].area, 4.9 * 6);
});

test('an unclosed outline encloses no room', () => {
  const walls = [
    wall('a', [0, 0], [6000, 0]),
    wall('b', [6000, 0], [6000, 4000]),
    wall('c', [6000, 4000], [0, 4000]),
  ];
  assert.deepEqual(detectRooms(plan(walls)), []);
});

test('two separate buildings give one room each', () => {
  const walls = [...box('a', 0, 0, 4000, 3000), ...box('b', 10000, 0, 14000, 3000)];
  const rooms = detectRooms(plan(walls));
  assert.equal(rooms.length, 2);
  near(rooms[0].area, 3.8 * 2.8);
  near(rooms[1].area, 3.8 * 2.8);
});

test('a closed room inside a room leaves a hole in the outer room', () => {
  const walls = [...box('out', 0, 0, 8000, 6000), ...box('in', 3000, 2000, 5000, 3000)];
  const rooms = detectRooms(plan(walls));
  assert.equal(rooms.length, 2);
  const outer = rooms.find((room) => room.holes.length === 1)!;
  const inner = rooms.find((room) => room.holes.length === 0)!;
  near(outer.area, 7.8 * 5.8 - 2.2 * 1.2);
  near(inner.area, 1.8 * 0.8);
});

test('a dangling wall end inside a room does not change its area', () => {
  const walls = [...box('w', -100, -100, 8100, 6100), wall('stub', [2000, 3000], [4000, 3000])];
  const rooms = detectRooms(plan(walls));
  assert.equal(rooms.length, 1);
  near(rooms[0].area, 48);
});

test('faces under 0.5 m2 are ignored', () => {
  const rooms = detectRooms(plan(box('closet', 0, 0, 700, 700)));
  assert.deepEqual(rooms, []);
});

test('a door opening in a wall does not open the room', () => {
  const walls = [
    wall('n', [-100, -100], [8100, -100]),
    wall('e', [8100, -100], [8100, 6100]),
    wall('s', [8100, 6100], [-100, 6100]),
    wall('w1', [-100, 6100], [-100, 3100]),
    wall('w2', [-100, 2000], [-100, -100]),
  ];
  const project = plan(walls, {
    architecture: {
      version: 2,
      angledWalls: walls,
      walls: [],
      windows: [],
      slides: [],
      doors: [{ name: 'Door', rect: [-200, 2000, 0, 3100] } as LegacyDoor],
      rooms: [],
    },
  });
  const rooms = detectRooms(project);
  assert.equal(rooms.length, 1);
  near(rooms[0].area, 48);
});

test('demolished walls no longer enclose a room', () => {
  const walls = box('w', -100, -100, 8100, 6100);
  assert.deepEqual(detectRooms(plan(walls, { demolished: ['w-s'] })), []);
});

test('detection is deterministic for the same walls', () => {
  const walls = [...box('w', -100, -100, 8100, 6100), wall('p', [3000, -100], [3000, 6100])];
  const first = JSON.stringify(detectRooms(plan(walls)));
  for (let i = 0; i < 5; i++) assert.equal(JSON.stringify(detectRooms(plan(walls))), first);
});

test('the blank plan layout detects exactly its 48 m2 default room', () => {
  const layout: Project = JSON.parse(
    readFileSync(new URL('../src/layouts/EmptyLayout.json', import.meta.url), 'utf8'),
  );
  assert.deepEqual(areas(layout), [48000000]);
  assert.equal(compareRoomsWithWalls(layout).agrees, true);
  assert.equal(
    collectInsights(layout).insights.some((insight) => insight.rule === 'rooms.walls'),
    false,
  );
});

const blankLayout = (): Project =>
  JSON.parse(readFileSync(new URL('../src/layouts/EmptyLayout.json', import.meta.url), 'utf8'));
const blankWalls = (): Wall[] => box('w', -90, -90, 8090, 6090, 180);
const blankProject = (
  extraWalls: Wall[] = [],
  rooms: Room[] = blankLayout().architecture!.rooms!,
  names: Record<string, RoomSettings> = { space: { name: 'Open Space', mat: 'tile800' } },
): Project => {
  const project = plan([...blankWalls(), ...extraWalls], { layoutType: 'empty', rooms: names });
  project.architecture!.rooms = structuredClone(rooms);
  return project;
};

test('a partition in the blank plan replaces the default room and keeps its identity on the larger part', () => {
  const previous = blankProject();
  assert.equal(roomsFollowWalls(previous), true);
  const next = blankProject([wall('p', [3000, -90], [3000, 6090], 180)]);
  const sync = followWallsSync(previous, next, {
    materials: { tile800: {} } as unknown as Materials,
  })!;
  assert.equal(sync.rooms.length, 2);
  const kept = sync.rooms.find((room) => room.id === 'space')!;
  assert.equal(kept.name, 'Open Space');
  const added = sync.rooms.find((room) => room.id !== 'space')!;
  assert.equal(added.name, 'Room 2');
  assert.equal(added.mat, 'tile800');
  applyRoomPlan(next, sync);
  assert.deepEqual(next.rooms[added.id], { name: 'Room 2', mat: 'tile800' });
});

test('rooms keep following the walls on later edits and a merge keeps the larger room', () => {
  const twoRooms = blankProject(
    [wall('p', [3000, -90], [3000, 6090], 180)],
    [
      {
        id: 'space',
        name: 'Living',
        mat: 'tile800',
        poly: [
          [3090, 0],
          [8000, 0],
          [8000, 6000],
          [3090, 6000],
        ],
      },
      {
        id: 'kitchen',
        name: 'Kitchen',
        mat: 'wood',
        poly: [
          [0, 0],
          [2910, 0],
          [2910, 6000],
          [0, 6000],
        ],
      },
    ],
    {
      space: { name: 'Living', mat: 'tile800', use: 'living' },
      kitchen: { name: 'Kitchen', mat: 'wood' },
    },
  );
  assert.equal(roomsFollowWalls(twoRooms), true);
  const removed = blankProject([], twoRooms.architecture!.rooms!, twoRooms.rooms);
  const sync = followWallsSync(twoRooms, removed, {
    materials: { tile800: {}, wood: {} } as unknown as Materials,
  })!;
  assert.equal(sync.rooms.length, 1);
  assert.equal(sync.rooms[0].id, 'space');
  assert.equal(sync.settings.space.name, 'Living');
  assert.equal(sync.settings.space.use, 'living');
});

test('a merge of several rooms keeps the identity of the largest, however small its share', () => {
  const outline = box('w', -100, -100, 8100, 6100);
  const partitions = [
    wall('p1', [2000, -100], [2000, 6100]),
    wall('p2', [4000, -100], [4000, 6100]),
  ];
  const previous = plan([...outline, ...partitions], {
    layoutType: 'empty',
    rooms: {
      a: { name: 'A', mat: 'wood' },
      b: { name: 'B', mat: 'wood' },
      c: { name: 'C', mat: 'tile800' },
    },
  });
  previous.architecture!.rooms = [
    {
      id: 'a',
      name: 'A',
      mat: 'wood',
      poly: [
        [0, 0],
        [1900, 0],
        [1900, 6000],
        [0, 6000],
      ],
    },
    {
      id: 'b',
      name: 'B',
      mat: 'wood',
      poly: [
        [2100, 0],
        [3900, 0],
        [3900, 6000],
        [2100, 6000],
      ],
    },
    {
      id: 'c',
      name: 'C',
      mat: 'tile800',
      poly: [
        [4100, 0],
        [8000, 0],
        [8000, 6000],
        [4100, 6000],
      ],
    },
  ];
  assert.equal(roomsFollowWalls(previous), true);
  const next = structuredClone(previous);
  next.architecture!.angledWalls = outline;
  const sync = followWallsSync(previous, next, {
    materials: { wood: {}, tile800: {} } as unknown as Materials,
  })!;
  assert.equal(sync.rooms.length, 1);
  assert.equal(sync.rooms[0].id, 'c');
  assert.equal(sync.settings.c.name, 'C');
});

test('a hand-reshaped outline is not synced and gets the warning', () => {
  const reshaped = blankProject(
    [],
    [
      {
        id: 'space',
        name: 'Open Space',
        mat: 'tile800',
        poly: [
          [0, 0],
          [8000, 0],
          [8000, 4500],
          [6000, 6000],
          [0, 6000],
        ],
      },
    ],
  );
  assert.equal(roomsFollowWalls(reshaped), false);
  const next = blankProject(
    [wall('p', [3000, -90], [3000, 6090], 180)],
    reshaped.architecture!.rooms,
    reshaped.rooms,
  );
  assert.equal(followWallsSync(reshaped, next), null);
  const insight = collectInsights(reshaped).insights.find((item) => item.rule === 'rooms.walls');
  assert.ok(insight);
  assert.equal(insight.severity, 'warning');
});

test('syncing a plan keeps names, flooring and uses of existing rooms that still fit', () => {
  const walls = [...box('w', -100, -100, 8100, 6100), wall('p', [3000, -100], [3000, 6100])];
  const project = plan(walls, {
    rooms: { living: { name: 'Living room', mat: 'wood', use: 'living' } },
  });
  project.architecture!.rooms = [
    {
      id: 'living',
      name: 'Living room',
      mat: 'wood',
      poly: [
        [0, 0],
        [8000, 0],
        [8000, 6000],
        [0, 6000],
      ],
    },
  ];
  const next = planRoomSync(project)!;
  assert.equal(next.rooms.length, 2);
  const living = next.rooms.find((room) => room.id === 'living')!;
  const other = next.rooms.find((room) => room.id !== 'living')!;
  assert.equal(living.name, 'Living room');
  assert.equal(living.mat, 'wood');
  near(regionArea({ outer: living.poly.map(([x, y]) => ({ x, y })), holes: [] }), 4.9 * 6);
  assert.deepEqual([other.name, other.mat], ['Room 2', 'wood']);
  assert.deepEqual(next.settings.living, { name: 'Living room', mat: 'wood', use: 'living' });
});

test('a room outside the walls is never dropped by a sync', () => {
  const project = plan(box('w', -100, -100, 8100, 6100));
  project.architecture!.rooms = [
    {
      id: 'balcony',
      name: 'Balcony',
      mat: 'tile800',
      poly: [
        [9000, 0],
        [10000, 0],
        [10000, 2000],
        [9000, 2000],
      ],
    },
  ];
  assert.equal(planRoomSync(project), null);
});

test('templates and presets produce no room warnings', () => {
  for (const dir of ['../src/templates/', '../src/layouts/']) {
    for (const file of readdirSync(new URL(dir, import.meta.url)).filter((name) =>
      name.endsWith('.json'),
    )) {
      const raw = JSON.parse(readFileSync(new URL(`${dir}${file}`, import.meta.url), 'utf8'));
      const project: Project = raw.project || raw;
      assert.equal(
        compareRoomsWithWalls(project).agrees,
        true,
        `${file} rooms should agree with walls`,
      );
      assert.equal(
        collectInsights(project).insights.some((insight) => insight.rule === 'rooms.walls'),
        false,
        `${file} should not show the rooms warning`,
      );
    }
  }
});

test('a plan whose rooms ignore a walled space gets a fix that rebuilds the rooms', () => {
  const walls = [...box('w', -100, -100, 8100, 6100), wall('p', [3000, -100], [3000, 6100])];
  const project = plan(walls, {
    rooms: { living: { name: 'Living room', mat: 'wood' } },
  });
  project.architecture!.rooms = [
    {
      id: 'living',
      name: 'Living room',
      mat: 'wood',
      poly: [
        [100, 100],
        [7900, 100],
        [7900, 5900],
        [100, 5900],
      ],
    },
  ];
  const insight = collectInsights(project).insights.find((item) => item.rule === 'rooms.walls');
  assert.ok(insight);
  assert.deepEqual((insight.fix as { operations: unknown }).operations, [
    { type: 'syncRoomsWithWalls' },
  ]);
});
