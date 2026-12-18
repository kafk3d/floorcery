import { z } from 'zod';
import { windowSpec } from '../architecture/core/windowSpec.js';
import {
  synchronizeWallSegments,
  segmentToLegacyWall,
  legacyWallToSegment,
} from '../architecture/adapters/legacyLayoutAdapter.js';
import { roomUses } from '../insights/roomUses.js';
import { activeWalls, attachedToWall, followWall } from '../furniture/models/serviceWalls.js';
import { areaMeasurementLimit, polygonPointLimit, validPlanPolygon } from './planPolygons.js';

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
    start: point,
    end: point,
    thickness: z.number().finite().min(10).max(2000),
    height: z.number().finite().min(100).max(10000),
    type: z.enum(['partition', 'exterior', 'structural', 'low']).default('partition'),
    loadBearing: z.boolean().default(false),
    materialId: entityId.nullable().optional(),
  })
  .strict();
export const roomSchema = z
  .object({
    id: entityId,
    name: z.string().min(1).max(120),
    poly: z.array(pair).min(3).max(500),
    mat: entityId,
    at: pair.optional(),
    use: z.enum(roomUses).optional(),
  })
  .strict();
export const roomSettings = (room) => ({
  name: room.name,
  mat: room.mat,
  ...(room.use ? { use: room.use } : {}),
});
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
export function projectWalls(project) {
  const a = project.architecture || {};
  const angled = a.angledWalls || (a.wallSegments || []).filter((w) => !w.legacyRect);
  const straight = synchronizeWallSegments(
    a.walls || (a.wallSegments || []).filter((w) => w.legacyRect).map((w) => w.legacyRect),
    a.wallSegments || [],
    () => angled.map((w) => w.id),
  );
  return [...straight, ...angled];
}
export function saveWalls(project, walls) {
  const straight = [],
    angled = [];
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
      straight.push(legacyWallToSegment(segmentToLegacyWall(value), value));
    else angled.push(value);
  }
  Object.assign(project.architecture, {
    walls: straight.map((w) => w.legacyRect),
    wallSegments: [...straight, ...angled],
    angledWalls: angled,
    wallSchemaVersion: 1,
  });
}
function roomValue(room, materials) {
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
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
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
    at: room.at || [
      poly.reduce((n, p) => n + p[0], 0) / poly.length,
      poly.reduce((n, p) => n + p[1], 0) / poly.length,
    ],
  };
}
function unique(items, label) {
  if (new Set(items.map((item) => item.id)).size !== items.length)
    throw new Error(`${label} IDs must be unique.`);
}
function positionOpening(opening, walls) {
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
function readOpening(f, walls) {
  const wall = walls.find((w) => w.id === f.wallId);
  if (!wall) throw new Error(`Opening ${f.id} needs a valid wallId.`);
  const dx = wall.end.x - wall.start.x,
    dy = wall.end.y - wall.start.y,
    length = Math.hypot(dx, dy);
  return openingSchema.parse({
    ...Object.fromEntries(
      Object.keys(openingSchema.shape)
        .filter((k) => k in f)
        .map((k) => [k, f[k]]),
    ),
    id: f.id,
    wallId: wall.id,
    width: f.w,
    offset: ((f.cx - wall.start.x) * dx + (f.cy - wall.start.y) * dy) / length,
  });
}
export function applyGeometryOperation(project, op, materials, created) {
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
    for (const opening of op.floorPlan.openings)
      project.furniture.push(positionOpening(opening, projectWalls(project)));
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
  } else if (op.type === 'updateWall' || op.type === 'removeWall') {
    const index = walls.findIndex((w) => w.id === op.id);
    if (index < 0) throw new Error(`Unknown wall: ${op.id}`);
    const openings = project.furniture.filter(
      (f) => f.wallId === op.id && /^(door|window)/.test(f.type),
    );
    const services = attachedToWall(
      project.furniture,
      op.id,
      activeWalls(walls, project.demolished),
    );
    if (op.type === 'removeWall') {
      if (openings.length && !op.removeOpenings)
        throw new Error('Remove the attached openings first or set removeOpenings to true.');
      project.furniture = project.furniture.filter((f) => !openings.includes(f));
      walls.splice(index, 1);
      for (const { item } of services) delete item.wallId;
    } else {
      const descriptors = openings.map((f) => readOpening(f, walls));
      walls[index] = { ...walls[index], ...op.patch };
      for (const opening of descriptors)
        Object.assign(
          openings.find((f) => f.id === opening.id),
          positionOpening(opening, walls),
        );
      followWall(services, walls[index]);
    }
    const demolished = new Set(project.demolished || []);
    const demolishedIds = projectWalls(project)
      .filter((w, i) => demolished.has(w.id) || demolished.has(`w${i}`))
      .map((w) => w.id);
    saveWalls(project, walls);
    project.demolished = projectWalls(project).flatMap((w, i) =>
      demolishedIds.includes(w.id) ? [w.legacyRect ? `w${i}` : w.id] : [],
    );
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
export function updateRoomGeometry(project, id, patch, materials) {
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
export function validateRoomGeometry(project, materials) {
  for (const room of project.architecture?.rooms || []) roomValue(room, materials);
}
export function normalizeProjectGeometry(project) {
  saveWalls(project, projectWalls(project));
}
