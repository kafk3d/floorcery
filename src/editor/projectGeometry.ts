import { z } from 'zod';
import { doorGlassDefaults, doorGlassLimits } from '../architecture/core/doorGlass.ts';
import { windowSpec } from '../architecture/core/windowSpec.ts';
import {
  synchronizeWallSegments,
  segmentToLegacyWall,
  legacyWallToSegment,
} from '../architecture/adapters/legacyLayoutAdapter.ts';
import { roomUses } from '../insights/roomUses.ts';
import {
  activeWalls,
  attachedToWall,
  carryWithWall,
  followWall,
} from '../furniture/models/serviceWalls.ts';
import { areaMeasurementLimit, polygonPointLimit, validPlanPolygon } from './planPolygons.ts';
import type {
  Architecture,
  Floor,
  Furniture,
  LegacyWall,
  Opening,
  Pair,
  Point,
  Polygon,
  Project,
  Room,
  RoomSettings,
  Wall,
} from '../types/project.ts';
import type { Materials } from '../types/catalog.ts';

export const entityId = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-zA-Z0-9:_-]+$/)
  .refine((value) => !['__proto__', 'constructor', 'prototype'].includes(value), 'Reserved ID.');
export const coordinate = z.number().finite().min(-1000000).max(1000000);
export const point = z.object({ x: coordinate, y: coordinate }).strict();
export const pair = z.tuple([coordinate, coordinate]);
export const areaMeasurementsSchema = z
  .array(z.array(pair).min(3).max(polygonPointLimit).refine(validPlanPolygon))
  .max(areaMeasurementLimit)
  .describe('Custom area annotations. Each polygon closes implicitly and uses mm coordinates.');
export const wallSchema = z
  .object({
    id: entityId,
    start: point.describe(
      'Centreline start in mm. A wall is a centre line; its two faces lie half its thickness either side of it.',
    ),
    end: point.describe('Centreline end in mm. Walls joined at a corner share the same point.'),
    thickness: z
      .number()
      .finite()
      .min(10)
      .max(2000)
      .describe('Wall thickness in mm, centred on the centreline.'),
    height: z.number().finite().min(100).max(10000),
    type: z
      .enum(['partition', 'exterior', 'structural', 'low', 'railing'])
      .default('partition')
      .describe(
        'low is a solid half-height wall. railing is a see-through balcony railing with vertical bars, 1100 mm high unless height is 1500 mm or less.',
      ),
    loadBearing: z.boolean().default(false),
    materialId: entityId.nullable().optional(),
  })
  .strict();
export const roomPolygon = z
  .array(pair)
  .min(3)
  .max(500)
  .describe(
    'Room outline in mm along the inner wall faces (the clear floor, not the wall centre lines), in order, without repeating the first point. Room area is the area of this polygon.',
  );
export const roomSchema = z
  .object({
    id: entityId,
    name: z.string().min(1).max(120),
    poly: roomPolygon,
    mat: entityId,
    at: pair.optional(),
    use: z.enum(roomUses).optional(),
  })
  .strict();
export const roomSettings = (room: Pick<Room, 'name' | 'mat' | 'use'>): RoomSettings => ({
  name: room.name,
  mat: room.mat,
  ...(room.use ? { use: room.use } : {}),
});
export const startsClosedSchema = z
  .boolean()
  .describe(
    'Swing doors (dooropen, doorentry, doorglazed): true starts the door closed in 3D instead of open. The plan symbol stays the same. Other doors always start closed.',
  );
const glassField = (key: keyof typeof doorGlassLimits, use: string) =>
  z
    .number()
    .int()
    .min(doorGlassLimits[key][0])
    .max(doorGlassLimits[key][1])
    .optional()
    .describe(`${use} in mm, ${doorGlassDefaults[key]} by default. Kept inside the door leaf.`);
export const doorGlassFields = {
  glassWidth: glassField('glassWidth', 'Visible width of the pane of a glazed door'),
  glassHeight: glassField('glassHeight', 'Visible height of the pane of a glazed door'),
  glassSill: glassField('glassSill', 'Height of the bottom of the pane above the floor'),
};
export const openingSchema = z
  .object({
    id: entityId,
    wallId: entityId,
    offset: z
      .number()
      .finite()
      .nonnegative()
      .max(1000000)
      .describe('Center distance in mm from the wall start along its centerline.'),
    width: z.number().finite().min(100).max(20000),
    type: z.enum([
      'door',
      'dooropen',
      'doorentry',
      'doordouble',
      'doorslide',
      'doorfold',
      'doorglass',
      'doorglazed',
      'windowbuilt',
      'window',
      'windowwide',
      'windowslide',
      'windowbay',
      'windowproject',
      'windowcorner',
    ]),
    name: z.string().min(1).max(120).optional(),
    color: z
      .string()
      .regex(/^#[0-9a-f]{6}$/i)
      .optional(),
    sillHeight: z.number().int().min(0).max(5000).optional(),
    windowHeight: z.number().int().min(100).max(6000).optional(),
    sections: z.number().int().min(1).max(12).optional(),
    sillProjection: z.number().int().min(0).max(1500).optional(),
    sillThickness: z.number().int().min(5).max(200).optional(),
    sillExtend: z.number().int().min(0).max(500).optional(),
    startsClosed: startsClosedSchema.optional(),
    ...doorGlassFields,
  })
  .strict();
export const floorPlanSchema = z
  .object({
    ceilingHeight: z.number().finite().min(1000).max(10000).default(2800),
    walls: z.array(wallSchema).max(2000),
    rooms: z.array(roomSchema).max(500),
    openings: z.array(openingSchema).max(2000).default([]),
  })
  .strict();
export const geometryOperations = [
  z
    .object({
      type: z.literal('setFloorPlan'),
      floorPlan: floorPlanSchema,
      preserveFurniture: z.boolean().default(true),
    })
    .strict(),
  z.object({ type: z.literal('addWall'), wall: wallSchema }).strict(),
  z
    .object({
      type: z.literal('updateWall'),
      id: entityId,
      patch: wallSchema.omit({ id: true }).partial(),
    })
    .strict(),
  z
    .object({
      type: z.literal('moveWall'),
      id: entityId.describe('Wall ID from get_project.'),
      distance: z
        .number()
        .finite()
        .min(-100000)
        .max(100000)
        .optional()
        .describe(
          'Millimetres to move the whole wall sideways along its left normal: the direction of its left face seen walking from start to end (for a wall running top to bottom, +x; for one running left to right, -y). Negative moves the other way. Give distance or to.',
        ),
      to: point
        .optional()
        .describe(
          'A point the moved centre line must pass through, instead of distance. Give distance or to.',
        ),
    })
    .strict()
    .describe(
      'Move one wall as a whole. A straight run of collinear walls joined end to end moves together. Joined walls stretch with it, its openings keep their place on it, and rooms whose edges lie on the moved faces follow them. 0 changes nothing. Give distance or to, not both.',
    ),
  z
    .object({
      type: z.literal('removeWall'),
      id: entityId,
      removeOpenings: z.boolean().default(false),
    })
    .strict(),
  z.object({ type: z.literal('addRoom'), room: roomSchema }).strict(),
  z.object({ type: z.literal('removeRoom'), id: entityId }).strict(),
  z.object({ type: z.literal('addOpening'), opening: openingSchema }).strict(),
  z
    .object({
      type: z.literal('updateOpening'),
      id: entityId,
      patch: openingSchema.omit({ id: true }).partial(),
    })
    .strict(),
  z.object({ type: z.literal('removeOpening'), id: entityId }).strict(),
  z
    .object({
      type: z.literal('updateArchitecture'),
      patch: z.object({ ceilingHeight: z.number().finite().min(1000).max(10000) }).strict(),
    })
    .strict(),
  z
    .object({
      type: z.literal('setMeasurements'),
      measurements: z.array(z.object({ a: point, b: point }).strict()).max(2000),
    })
    .strict(),
  z.object({ type: z.literal('setAreaMeasurements'), areas: areaMeasurementsSchema }).strict(),
];
export type GeometryOperation = z.infer<(typeof geometryOperations)[number]>;
type MoveWallOperation = Extract<GeometryOperation, { type: 'moveWall' }>;
type GeometryProject = Project & { archVersion?: number };
type GeometryErrorCode = 'INVALID_PROPERTY' | 'INVALID_WALL' | 'INVALID_OPENING' | 'NOT_FOUND';
type WallSpan = Pick<Wall, 'start' | 'end'>;
type Unit = Point & { length: number };
type CentrelineMove = { walls: Wall[]; changed: string[] };
export function projectWalls(project: Pick<Floor, 'architecture'>): Wall[] {
  const a: Architecture = project.architecture || {};
  const angled = a.angledWalls || (a.wallSegments || []).filter((w) => !w.legacyRect);
  const straight = synchronizeWallSegments(
    (a.walls ||
      (a.wallSegments || []).filter((w) => w.legacyRect).map((w) => w.legacyRect)) as LegacyWall[],
    (a.wallSegments || []) as Wall[],
    () => angled.map((w) => w.id),
  );
  return [...straight, ...angled];
}
export function saveWalls(project: Floor, walls: Wall[]): void {
  const straight: Wall[] = [],
    angled: Wall[] = [];
  for (const wall of walls) {
    const { legacyRect, legacyKind, ...value } = wall;
    if (Math.hypot(value.end.x - value.start.x, value.end.y - value.start.y) < 10)
      throw new Error(`Wall ${value.id} must be at least 10 mm long.`);
    if (
      (Math.abs(value.start.x - value.end.x) < 0.001 ||
        Math.abs(value.start.y - value.end.y) < 0.001) &&
      value.end.x >= value.start.x &&
      value.end.y >= value.start.y
    )
      straight.push(legacyWallToSegment(segmentToLegacyWall(value), value) as Wall);
    else angled.push(value);
  }
  Object.assign(project.architecture!, {
    walls: straight.map((w) => w.legacyRect),
    wallSegments: [...straight, ...angled],
    angledWalls: angled,
    wallSchemaVersion: 1,
  });
}
export class GeometryError extends Error {
  declare code: GeometryErrorCode;
  constructor(code: GeometryErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}
const JOINT_TOLERANCE = 1;
const direction = (wall: WallSpan): Unit => {
  const dx = wall.end.x - wall.start.x,
    dy = wall.end.y - wall.start.y,
    length = Math.hypot(dx, dy);
  return { x: dx / length, y: dy / length, length };
};
const leftNormal = (unit: Point): Point => ({ x: unit.y, y: -unit.x });
const near = (a: Point, b: Point): boolean => Math.hypot(a.x - b.x, a.y - b.y) <= JOINT_TOLERANCE;
function crossPoint(p: Point, u: Point, q: Point, v: Point): Point | null {
  const denom = u.x * v.y - u.y * v.x;
  if (Math.abs(denom) < 1e-9) return null;
  const s = ((q.x - p.x) * v.y - (q.y - p.y) * v.x) / denom;
  return { x: p.x + s * u.x, y: p.y + s * u.y };
}
function onSpan(wall: WallSpan, point: Point): boolean {
  const unit = direction(wall),
    normal = leftNormal(unit);
  const along = (point.x - wall.start.x) * unit.x + (point.y - wall.start.y) * unit.y;
  const across = (point.x - wall.start.x) * normal.x + (point.y - wall.start.y) * normal.y;
  return (
    Math.abs(across) <= JOINT_TOLERANCE &&
    along > JOINT_TOLERANCE &&
    along < unit.length - JOINT_TOLERANCE
  );
}
export function wallMoveDistance(
  wall: WallSpan,
  move: Pick<MoveWallOperation, 'distance' | 'to'>,
): number {
  if ((move.distance === undefined) === (move.to === undefined))
    throw new GeometryError('INVALID_PROPERTY', 'Give exactly one of distance or to.');
  if (move.distance !== undefined) return move.distance;
  const normal = leftNormal(direction(wall));
  return (move.to!.x - wall.start.x) * normal.x + (move.to!.y - wall.start.y) * normal.y;
}
function straightRun(walls: Wall[], active: Set<string>, id: string): string[] {
  const first = walls.find((w) => w.id === id)!;
  const unit = direction(first);
  const ids = [id],
    queue = [first];
  while (queue.length) {
    const wall = queue.shift()!;
    const live = (o: Wall) => o.id === wall.id || active.has(o.id);
    for (const point of [wall.start, wall.end]) {
      const touching = walls.filter((o) => live(o) && (near(o.start, point) || near(o.end, point)));
      const other = touching.length === 2 ? touching.find((o) => o.id !== wall.id) : null;
      if (!other || ids.includes(other.id)) continue;
      const dir = direction(other);
      if (!(Math.abs(unit.x * dir.y - unit.y * dir.x) <= 1e-6)) continue;
      ids.push(other.id);
      queue.push(other);
    }
  }
  return ids;
}
function faceOfRun(runWalls: Wall[], wall: WallSpan, point: Point, shift: Point): Point | null {
  const unit = direction(wall),
    normal = leftNormal(unit);
  const across = (point.x - wall.start.x) * normal.x + (point.y - wall.start.y) * normal.y;
  for (const run of runWalls) {
    const dir = direction(run),
      half = run.thickness / 2;
    const along = (point.x - run.start.x) * dir.x + (point.y - run.start.y) * dir.y;
    if (along <= JOINT_TOLERANCE || along >= dir.length - JOINT_TOLERANCE) continue;
    const side =
      Math.abs(across - half) <= JOINT_TOLERANCE
        ? 1
        : Math.abs(across + half) <= JOINT_TOLERANCE
          ? -1
          : 0;
    if (side)
      return {
        x: wall.start.x + shift.x + normal.x * side * half,
        y: wall.start.y + shift.y + normal.y * side * half,
      };
  }
  return null;
}
function moveCentreline(
  walls: Wall[],
  active: Set<string>,
  id: string,
  distance: number,
): CentrelineMove {
  const run = straightRun(walls, active, id);
  const wall = walls.find((w) => w.id === id)!;
  const unit = direction(wall),
    normal = leftNormal(unit);
  const shift = { x: normal.x * distance, y: normal.y * distance };
  const line = { x: wall.start.x + shift.x, y: wall.start.y + shift.y };
  const runWalls = walls.filter((w) => run.includes(w.id));
  const others = walls.filter((w) => active.has(w.id) && !run.includes(w.id));
  const moveEnd = (point: Point): Point => {
    const joined = others.some((o) => near(o.start, point) || near(o.end, point));
    const span = joined ? null : others.find((o) => onSpan(o, point));
    const hit = span && crossPoint(line, unit, span.start, direction(span));
    return hit || { x: point.x + shift.x, y: point.y + shift.y };
  };
  const result = walls.map((w) =>
    run.includes(w.id) ? { ...w, start: moveEnd(w.start), end: moveEnd(w.end) } : w,
  );
  const changed = walls.filter((w) => run.includes(w.id)).map((w) => w.id);
  walls.forEach((other, i) => {
    if (run.includes(other.id) || !active.has(other.id)) return;
    const stretched = { ...other };
    let touched = false;
    for (const key of ['start', 'end'] as const) {
      const point = other[key];
      const joint = runWalls.flatMap((w) => [w.start, w.end]).find((p) => near(p, point));
      let target: Point | null = null;
      if (joint) target = moveEnd(joint);
      else if (runWalls.some((w) => onSpan(w, point)))
        target = crossPoint(line, unit, point, direction(other));
      else {
        const face = faceOfRun(runWalls, wall, point, shift);
        if (face) target = crossPoint(face, unit, point, direction(other));
      }
      if (target) {
        stretched[key] = { x: target.x, y: target.y };
        touched = true;
      }
    }
    if (touched) {
      result[i] = stretched;
      changed.push(other.id);
    }
  });
  return { walls: result, changed };
}
function saveWallsKeepingDemolished(project: Floor, walls: Wall[]): void {
  const demolished = new Set(project.demolished || []);
  const demolishedIds = projectWalls(project)
    .filter((w, i) => demolished.has(w.id) || demolished.has(`w${i}`))
    .map((w) => w.id);
  saveWalls(project, walls);
  project.demolished = projectWalls(project).flatMap((w, i) =>
    demolishedIds.includes(w.id) ? [w.legacyRect ? `w${i}` : w.id] : [],
  );
}
function moveWallInProject(project: GeometryProject, op: MoveWallOperation, walls: Wall[]): void {
  const wall = walls.find((w) => w.id === op.id)!;
  const distance = wallMoveDistance(wall, op);
  const active = new Set(activeWalls(walls, project.demolished as string[]).map((w: Wall) => w.id));
  const moved = moveCentreline(walls, active, op.id, distance);
  const before = (id: string): Wall => walls.find((w) => w.id === id)!;
  const after = (id: string): Wall => moved.walls.find((w) => w.id === id)!;
  for (const id of moved.changed) {
    const length = direction(after(id)).length;
    if (length < 10)
      throw new GeometryError(
        'INVALID_WALL',
        `Moving ${op.id} would shorten wall ${id} to ${Math.round(length)} mm. Move ${op.id} less, or shorten ${id} with updateWall first.`,
      );
    const a = direction(before(id)),
      b = direction(after(id));
    if (a.x * b.x + a.y * b.y < 0)
      throw new GeometryError(
        'INVALID_WALL',
        `Moving ${op.id} by ${Math.round(Math.abs(distance))} mm would turn wall ${id} around. Move ${op.id} less.`,
      );
  }
  const openings = project.furniture.filter(
    (f) =>
      /^(door|window)/.test(f.type || '') &&
      (moved.changed as (string | undefined)[]).includes(f.wallId),
  );
  for (const f of openings) {
    const target = after(f.wallId!),
      descriptor = readOpening(f, walls),
      unit = direction(target);
    const offset = (f.cx - target.start.x) * unit.x + (f.cy - target.start.y) * unit.y;
    if (
      offset - descriptor.width / 2 < -0.001 ||
      offset + descriptor.width / 2 > unit.length + 0.001
    )
      throw new GeometryError(
        'INVALID_OPENING',
        `Opening ${f.id} would sit outside wall ${target.id} (${Math.round(unit.length)} mm long) after this move. Move the opening with updateOpening first, or move ${op.id} less.`,
      );
    Object.assign(f, positionOpening({ ...descriptor, offset }, moved.walls));
  }
  const services = moved.changed.map((id) => ({
    previous: before(id),
    next: after(id),
    points: attachedToWall(
      project.furniture,
      id,
      activeWalls(walls, project.demolished as string[]),
    ).filter(({ item }: { item: Furniture }) => !/^(door|window)/.test(item.type || '')),
  }));
  for (const { previous, next, points } of services) {
    const fixedEnd =
      near(previous.start, next.start) || !near(previous.end, next.end) ? 'start' : 'end';
    carryWithWall(points, previous, next, fixedEnd);
  }
  saveWallsKeepingDemolished(project, moved.walls);
}
function roomValue(room: Room, materials: Materials): Room {
  if (!Object.hasOwn(materials, room.mat)) throw new Error(`Unknown material: ${room.mat}`);
  const poly = room.poly;
  const area =
    Math.abs(
      poly.reduce((sum, p, i) => {
        const q = poly[(i + 1) % poly.length];
        return sum + p[0] * q[1] - q[0] * p[1];
      }, 0),
    ) / 2;
  if (area < 100) throw new Error(`Room ${room.id} needs a nonzero polygon.`);
  const cross = (a: Pair, b: Pair, c: Pair): number =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.001)
      throw new Error(
        `Room ${room.id} has repeated vertices. Do not repeat the first point at the end.`,
      );
    for (let j = i + 2; j < poly.length; j++) {
      if ((j + 1) % poly.length === i) continue;
      const c = poly[j],
        d = poly[(j + 1) % poly.length];
      if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0)
        throw new Error(`Room ${room.id} polygon intersects itself.`);
    }
  }
  return {
    ...room,
    at:
      room.at ||
      ([
        poly.reduce((n, p) => n + p[0], 0) / poly.length,
        poly.reduce((n, p) => n + p[1], 0) / poly.length,
      ] as Pair),
  };
}
function unique(items: { id: string }[], label: string): void {
  if (new Set(items.map((item) => item.id)).size !== items.length)
    throw new Error(`${label} IDs must be unique.`);
}
function requireOpeningHost(wall: Wall | undefined): void {
  if (wall?.type === 'railing')
    throw new GeometryError(
      'INVALID_OPENING',
      `Wall ${wall.id} is a railing, which cannot hold doors or windows. Leave a gap between two railings, or choose another wall.`,
    );
}
function positionOpening(opening: Opening, walls: Wall[]): Furniture {
  const wall = walls.find((w) => w.id === opening.wallId);
  if (!wall) throw new Error(`Unknown opening wall: ${opening.wallId}`);
  const dx = wall.end.x - wall.start.x,
    dy = wall.end.y - wall.start.y,
    length = Math.hypot(dx, dy);
  if (opening.offset < opening.width / 2 || opening.offset + opening.width / 2 > length + 0.001)
    throw new Error(`Opening ${opening.id} extends beyond wall ${wall.id}.`);
  if (opening.type.startsWith('window') && windowSpec(opening).head > wall.height)
    throw new Error(`Window ${opening.id} exceeds its wall height.`);
  const { offset, width, ...fields } = opening;
  return {
    ...fields,
    name: opening.name || opening.type,
    cx: wall.start.x + (dx * offset) / length,
    cy: wall.start.y + (dy * offset) / length,
    w: width,
    d: wall.thickness,
    rot: (Math.atan2(dy, dx) * 180) / Math.PI,
    color: opening.color || (opening.type.startsWith('window') ? '#bae6fd' : '#c8ab8d'),
  };
}
function readOpening(f: Furniture, walls: Wall[]): Opening {
  const wall = walls.find((w) => w.id === f.wallId);
  if (!wall) throw new Error(`Opening ${f.id} needs a valid wallId.`);
  const dx = wall.end.x - wall.start.x,
    dy = wall.end.y - wall.start.y,
    length = Math.hypot(dx, dy);
  return openingSchema.parse({
    ...Object.fromEntries(
      Object.keys(openingSchema.shape)
        .filter((k) => k in f)
        .map((k) => [k, (f as Record<string, unknown>)[k]]),
    ),
    id: f.id,
    wallId: wall.id,
    width: f.w,
    offset: ((f.cx - wall.start.x) * dx + (f.cy - wall.start.y) * dy) / length,
  });
}
export function applyGeometryOperation(
  project: GeometryProject,
  op: GeometryOperation,
  materials: Materials,
  created: string[],
): boolean {
  if (!geometryOperations.some((schema) => schema.shape.type.value === op.type)) return false;
  project.architecture ||= {};
  const a = project.architecture;
  a.rooms ||= [];
  a.windows ||= [];
  a.doors ||= [];
  a.slides ||= [];
  a.walls ||= [];
  a.version = 2;
  const walls = projectWalls(project);
  if (op.type === 'setFloorPlan') {
    unique(op.floorPlan.walls, 'Wall');
    unique(op.floorPlan.rooms, 'Room');
    unique(op.floorPlan.openings, 'Opening');
    project.furniture = op.preserveFurniture
      ? project.furniture.filter((f) => !/^(door|window)/.test(f.type))
      : [];
    project.demolished = [];
    project.measures = [];
    delete project.areaMeasurements;
    project.layoutType = 'empty';
    project.architecture = {
      version: 2,
      ceilingHeight: op.floorPlan.ceilingHeight,
      walls: [],
      windows: [],
      doors: [],
      slides: [],
      rooms: op.floorPlan.rooms.map(({ use, ...room }) => roomValue(room, materials)),
    };
    saveWalls(project, op.floorPlan.walls);
    project.rooms = Object.fromEntries(op.floorPlan.rooms.map((r) => [r.id, roomSettings(r)]));
    for (const opening of op.floorPlan.openings) {
      requireOpeningHost(op.floorPlan.walls.find((wall) => wall.id === opening.wallId));
      project.furniture.push(positionOpening(opening, projectWalls(project)));
    }
    unique(project.furniture, 'Object');
    created.push(
      ...op.floorPlan.walls.map((w) => w.id),
      ...op.floorPlan.rooms.map((r) => r.id),
      ...op.floorPlan.openings.map((o) => o.id),
    );
  } else if (op.type === 'addWall') {
    if (walls.some((w) => w.id === op.wall.id))
      throw new Error(`Wall already exists: ${op.wall.id}`);
    saveWalls(project, [...walls, op.wall]);
    created.push(op.wall.id);
  } else if (op.type === 'moveWall') {
    const wall = walls.find((w) => w.id === op.id);
    if (!wall)
      throw new GeometryError(
        'NOT_FOUND',
        `Unknown wall: ${op.id}. Read the wall IDs with get_project and retry.`,
      );
    if (Math.abs(wallMoveDistance(wall, op)) < 1e-9) return true;
    moveWallInProject(project, op, walls);
  } else if (op.type === 'updateWall' || op.type === 'removeWall') {
    const index = walls.findIndex((w) => w.id === op.id);
    if (index < 0) throw new Error(`Unknown wall: ${op.id}`);
    const openings = project.furniture.filter(
      (f) => f.wallId === op.id && /^(door|window)/.test(f.type),
    );
    const services = attachedToWall(
      project.furniture,
      op.id,
      activeWalls(walls, project.demolished as string[]),
    );
    if (op.type === 'removeWall') {
      if (openings.length && !op.removeOpenings)
        throw new Error('Remove the attached openings first or set removeOpenings to true.');
      project.furniture = project.furniture.filter((f) => !openings.includes(f));
      walls.splice(index, 1);
      for (const { item } of services) delete item.wallId;
    } else {
      const descriptors = openings.map((f) => readOpening(f, walls));
      if (op.patch.type && openings.length) requireOpeningHost({ ...walls[index], ...op.patch });
      walls[index] = { ...walls[index], ...op.patch };
      for (const opening of descriptors)
        Object.assign(
          openings.find((f) => f.id === opening.id)!,
          positionOpening(opening, walls),
        );
      followWall(services, walls[index]);
    }
    saveWallsKeepingDemolished(project, walls);
  } else if (op.type === 'addRoom') {
    if (a.rooms.some((r) => r.id === op.room.id) || Object.hasOwn(project.rooms, op.room.id))
      throw new Error(`Room already exists: ${op.room.id}`);
    const { use, ...room } = op.room;
    a.rooms.push(roomValue(room, materials));
    project.rooms[op.room.id] = roomSettings(op.room);
    created.push(op.room.id);
  } else if (op.type === 'removeRoom') {
    if (!a.rooms.some((r) => r.id === op.id)) throw new Error(`Unknown room: ${op.id}`);
    a.rooms = a.rooms.filter((r) => r.id !== op.id);
    delete project.rooms[op.id];
  } else if (op.type === 'addOpening') {
    if (project.furniture.some((f) => f.id === op.opening.id))
      throw new Error(`Object already exists: ${op.opening.id}`);
    requireOpeningHost(walls.find((wall) => wall.id === op.opening.wallId));
    project.furniture.push(positionOpening(op.opening, walls));
    created.push(op.opening.id);
  } else if (op.type === 'updateOpening' || op.type === 'removeOpening') {
    const index = project.furniture.findIndex(
      (f) => f.id === op.id && /^(door|window)/.test(f.type),
    );
    if (index < 0) throw new Error(`Unknown opening: ${op.id}`);
    if (op.type === 'removeOpening') project.furniture.splice(index, 1);
    else {
      const f = project.furniture[index];
      if (op.patch.wallId) requireOpeningHost(walls.find((wall) => wall.id === op.patch.wallId));
      const base =
        f.wallId && walls.some((w) => w.id === f.wallId)
          ? readOpening(f, walls)
          : { id: f.id, type: f.type, width: f.w };
      project.furniture[index] = {
        ...f,
        ...positionOpening(openingSchema.parse({ ...base, ...op.patch }), walls),
      };
    }
  } else if (op.type === 'updateArchitecture') Object.assign(a, op.patch);
  else if (op.type === 'setMeasurements') project.measures = op.measurements;
  else if (op.type === 'setAreaMeasurements') {
    if (op.areas.length) project.areaMeasurements = op.areas;
    else delete project.areaMeasurements;
  }
  project.archVersion = (project.archVersion || 0) + 1;
  return true;
}
export function updateRoomGeometry(
  project: GeometryProject,
  id: string,
  patch: Partial<Room>,
  materials: Materials,
): void {
  const room = project.architecture?.rooms?.find((r) => r.id === id);
  if (!room) {
    if (patch.poly || patch.at) throw new Error(`Room ${id} has no polygon. Use addRoom first.`);
    return;
  }
  Object.assign(
    room,
    roomValue(
      { ...room, ...patch, ...(patch.poly && !patch.at ? { at: undefined } : {}) },
      materials,
    ),
  );
  project.archVersion = (project.archVersion || 0) + 1;
}
export function validateRoomGeometry(
  project: Pick<Floor, 'architecture'>,
  materials: Materials,
): void {
  for (const room of project.architecture?.rooms || []) roomValue(room, materials);
}
export function normalizeProjectGeometry(project: Floor): void {
  saveWalls(project, projectWalls(project));
}
