import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isoFrame, planBounds, topFrame, walkStart } from '../src/scenes/cameraPoses.ts';
import type { Frame, Vec3 } from '../src/scenes/cameraPoses.ts';
import type { Architecture, LegacyWall, Project, Room } from '../src/types/project.ts';

const template = (name: string): Project & { architecture: Architecture } =>
  JSON.parse(readFileSync(new URL(`../src/templates/${name}.json`, import.meta.url), 'utf8'))
    .project;
const planInput = (project: ReturnType<typeof template>) => ({
  rooms: project.architecture.rooms,
  walls: project.architecture.walls,
  angledWalls: project.architecture.angledWalls || [],
  furniture: project.furniture,
  doors: project.architecture.doors || [],
});
const square = (
  id: string,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  extra: Partial<Room> = {},
): Pick<Room, 'id' | 'poly'> => ({
  id,
  poly: [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ],
  ...extra,
});
const boxWall = (x0: number, y0: number, x1: number, y1: number): LegacyWall => [
  x0,
  y0,
  x1,
  y1,
  'e',
];
const inside = (point: { x: number; y: number }, room: Pick<Room, 'poly'>) =>
  point.x > Math.min(...room.poly.map((p) => p[0])) &&
  point.x < Math.max(...room.poly.map((p) => p[0])) &&
  point.y > Math.min(...room.poly.map((p) => p[1])) &&
  point.y < Math.max(...room.poly.map((p) => p[1]));

test('plan bounds come from rooms and fall back to walls', () => {
  assert.deepEqual(planBounds({ rooms: [square('a', 24000, 16000, 27300, 19400)] }), {
    minX: 24000,
    minY: 16000,
    maxX: 27300,
    maxY: 19400,
  });
  assert.deepEqual(planBounds({ walls: [boxWall(-125, -250, 6125, 0)] }), {
    minX: -125,
    minY: -250,
    maxX: 6125,
    maxY: 0,
  });
  assert.equal(planBounds({}), null);
});

test('isometric framing targets the plan centre and widens with the plan', () => {
  const studio = isoFrame(planBounds({ rooms: [square('a', 0, 0, 6000, 5200)] })!, {
    aspect: 0.95,
  });
  const wide = isoFrame(planBounds({ rooms: [square('b', 24000, 14500, 49000, 24500)] })!, {
    aspect: 0.95,
  });
  assert.deepEqual(studio.target, { x: 3000, y: 2600, h: 0 });
  assert.deepEqual(wide.target, { x: 36500, y: 19500, h: 0 });
  assert.ok(studio.distance < 14000, `studio distance ${studio.distance}`);
  assert.ok(wide.distance > 35000, `25 m plan distance ${wide.distance}`);
});

test('the default two-bed plan keeps about the isometric distance it had before', () => {
  const bounds = planBounds(planInput(template('two-bed-family')))!;
  const { distance } = isoFrame(bounds, { aspect: 880 / 925 });
  assert.ok(distance > 17000 && distance < 21000, `distance ${distance}`);
});

test('top framing keeps the whole footprint in view', () => {
  const bounds = { minX: 24000, minY: 14500, maxX: 49000, maxY: 24500 };
  const aspect = 1.2;
  const { height } = topFrame(bounds, { aspect });
  const halfW = 12500,
    halfD = 5000,
    vertical = Math.PI / 8,
    horizontal = Math.atan(Math.tan(vertical) * aspect);
  assert.ok((height - 2800) * Math.tan(horizontal) >= halfW);
  assert.ok((height - 2800) * Math.tan(vertical) >= halfD);
  assert.ok(height < 40000);
});

test('walk starts just inside the entry door, facing into the home', () => {
  const start = walkStart(planInput(template('studio-flat')))!;
  assert.equal(start.source, 'door');
  assert.deepEqual(start.heading, { x: 0, y: -1 });
  assert.equal(start.x, 2900);
  assert.ok(start.y > 4500 && start.y < 5200, `y ${start.y}`);
});

test('walk starts in the focused room before the entry door', () => {
  const project = template('studio-flat');
  const start = walkStart({ ...planInput(project), focusRoomId: 'shower-room' })!;
  assert.equal(start.source, 'room');
  assert.ok(
    inside(
      start,
      project.architecture.rooms!.find((room) => room.id === 'shower-room')!,
    ),
  );
});

test('walk without an entry door uses the largest room pole and looks along free space', () => {
  const rooms = [square('small', 0, 0, 2000, 2000), square('large', 3000, 0, 9000, 6000)];
  const start = walkStart({ rooms, walls: [], furniture: [] })!;
  assert.equal(start.source, 'room');
  assert.ok(inside(start, rooms[1]));
  assert.ok(
    Math.abs(start.x - 6000) < 300 && Math.abs(start.y - 3000) < 300,
    JSON.stringify(start),
  );
  assert.ok(Math.abs(Math.hypot(start.heading.x, start.heading.y) - 1) < 1e-9);
  assert.ok(start.heading.x > 0.5 && start.heading.y > 0.5, JSON.stringify(start.heading));
});

test('walk never starts inside furniture', () => {
  const room = square('room', 0, 0, 4000, 4000);
  const sofa = { id: 'sofa', type: 'sofa', cx: 2000, cy: 2000, w: 2400, d: 1200, rot: 0 };
  const start = walkStart({ rooms: [room], walls: [], furniture: [sofa] })!;
  const inSofa = Math.abs(start.x - 2000) < 1200 + 300 && Math.abs(start.y - 2000) < 600 + 300;
  assert.equal(start.source, 'room');
  assert.equal(inSofa, false, JSON.stringify(start));
});

test('a saved walking spot is reused only while it is still inside a room', () => {
  const room = square('room', 0, 0, 6000, 4000);
  const saved = { x: 1500, y: 1200, heading: { x: 0, y: 1 } };
  assert.deepEqual(walkStart({ rooms: [room], lastWalk: saved }), {
    ...saved,
    source: 'last',
  });
  assert.notEqual(
    walkStart({ rooms: [room], lastWalk: { x: 9000, y: 1200, heading: { x: 0, y: 1 } } })!.source,
    'last',
  );
});

test('a saved walking spot in another room yields to the focused room', () => {
  const rooms = [square('a', 0, 0, 3000, 3000), square('b', 4000, 0, 7000, 3000)];
  const start = walkStart({
    rooms,
    lastWalk: { x: 1500, y: 1500, heading: { x: 1, y: 0 } },
    focusRoomId: 'b',
  })!;
  assert.equal(start.source, 'room');
  assert.ok(inside(start, rooms[1]));
});

test('with no rooms the walk starts at the centre of the walls', () => {
  const start = walkStart({ walls: [boxWall(0, 0, 6000, 200), boxWall(0, 4000, 6000, 4200)] });
  assert.deepEqual(start, { x: 3000, y: 2100, heading: { x: 1, y: 0 }, source: 'walls' });
  assert.equal(walkStart({}), null);
});

const projectCorner = (
  frame: Pick<Frame, 'target' | 'position'>,
  corner: Vec3,
  aspect: number,
  fovDeg: number = 45,
) => {
  const forward = [
    frame.target.x - frame.position.x,
    frame.target.h - frame.position.h,
    frame.target.y - frame.position.y,
  ];
  const length = Math.hypot(...forward);
  const f = forward.map((c) => c / length);
  const cross = (a: Vec3, b: Vec3): Vec3 => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const norm = (v: Vec3): Vec3 => {
    const l = Math.hypot(...v);
    return v.map((c) => c / l);
  };
  const right = norm(cross(f, [0, 1, 0]));
  const up = cross(right, f);
  const v = [
    corner[0] - frame.position.x,
    corner[1] - frame.position.h,
    corner[2] - frame.position.y,
  ];
  const depth = v[0] * f[0] + v[1] * f[1] + v[2] * f[2];
  const tanV = Math.tan((fovDeg * Math.PI) / 360);
  const dotv = (a: Vec3): number => v[0] * a[0] + v[1] * a[1] + v[2] * a[2];
  return {
    x: dotv(right) / (depth * tanV * aspect),
    y: dotv(up) / (depth * tanV),
    depth,
  };
};

test('isometric and top frames keep every floor and ceiling corner in view at several aspects', () => {
  const bounds = { minX: -125, minY: -125, maxX: 11125, maxY: 6725 };
  const corners: Vec3[] = [];
  for (const h of [0, 2800])
    for (const x of [bounds.minX, bounds.maxX])
      for (const y of [bounds.minY, bounds.maxY]) corners.push([x, h, y]);
  for (const aspect of [0.6, 0.95, 1.6]) {
    for (const frame of [isoFrame(bounds, { aspect }), topFrame(bounds, { aspect })]) {
      for (const corner of corners) {
        const p = projectCorner(frame, corner, aspect);
        assert.ok(
          p.depth > 0 && Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1,
          JSON.stringify({ aspect, corner, p }),
        );
      }
    }
  }
});
