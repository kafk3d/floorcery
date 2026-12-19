import { z } from 'zod';
import { point, projectWalls } from '../editor/projectGeometry.js';
import { levelProjects } from '../architecture/core/levels.js';
import { projectRooms, roomAt } from '../insights/geometry.js';

export const wallPhotoSides = ['left', 'right'];
export const wallPhotoReferenceSchema = z
  .strictObject({
    face: z
      .enum(wallPhotoSides)
      .describe('Face to the left or right when looking from wall start to end.'),
    offsetMm: z
      .number()
      .int()
      .min(0)
      .max(3_000_000)
      .optional()
      .describe('Measured distance along the wall from its start. Supply with heightMm.'),
    heightMm: z
      .number()
      .int()
      .min(0)
      .max(10000)
      .optional()
      .describe('Measured height above the finished floor. Supply with offsetMm.'),
  })
  .refine(
    ({ offsetMm, heightMm }) => (offsetMm == null) === (heightMm == null),
    'Enter both the offset and height, or leave both unknown.',
  );

const geometrySchema = z.strictObject({
  levelId: z.string().regex(/^[a-zA-Z0-9:_-]{1,60}$/),
  start: point,
  end: point,
  thickness: z.number().finite().min(10).max(2000),
  height: z.number().finite().min(100).max(10000),
});
export const wallPhotoSchema = z.strictObject({
  reference: wallPhotoReferenceSchema,
  geometry: geometrySchema,
  recordedRoom: z
    .strictObject({
      id: z.string().min(1).max(120),
      name: z.string().min(1).max(200),
    })
    .optional(),
});

export const wallPhotoLength = ({ start, end }) => Math.hypot(end.x - start.x, end.y - start.y);
function pointOnFace(wall, face, offset, extra = 0) {
  const { start, end, thickness } = wall,
    length = wallPhotoLength(wall),
    dx = (end.x - start.x) / length,
    dy = (end.y - start.y) / length,
    depth = (thickness / 2 + extra) * (face === 'left' ? -1 : 1);
  return { x: start.x + dx * offset - dy * depth, y: start.y + dy * offset + dx * depth };
}

export function wallPhotoGeometry(project, id) {
  for (const level of levelProjects(project)) {
    const wall = projectWalls(level.project).find((candidate) => candidate.id === id);
    if (!wall) continue;
    const { start, end, thickness, height } = wall;
    return { levelId: level.id, start, end, thickness, height };
  }
  return null;
}

export function wallPhotoReferenceFits(geometry, { offsetMm, heightMm }) {
  return (
    offsetMm == null ||
    (offsetMm <= Math.floor(wallPhotoLength(geometry)) && heightMm <= geometry.height)
  );
}

export function wallFaceRoom(rooms, wall, side, offset = wallPhotoLength(wall) / 2) {
  return roomAt(rooms, pointOnFace(wall, side, offset, 60));
}

export function wallPhotoRooms(project, geometry, offset) {
  const floor = levelProjects(project).find(({ id }) => id === geometry.levelId);
  if (!floor) return {};
  const rooms = projectRooms(floor.project);
  return Object.fromEntries(
    wallPhotoSides.map((side) => [side, wallFaceRoom(rooms, geometry, side, offset)]),
  );
}

export function locateWallPhoto(photo, wall, levelId, rooms) {
  const { geometry, reference } = photo;
  if (!wall) return { state: 'detached', position: null, room: null };
  const samePoint = (a, b) => a.x === b.x && a.y === b.y;
  if (
    levelId !== geometry.levelId ||
    wall.thickness !== geometry.thickness ||
    wall.height !== geometry.height ||
    !samePoint(wall.start, geometry.start) ||
    !samePoint(wall.end, geometry.end)
  )
    return { state: 'changed', position: null, room: null };

  const offset = reference.offsetMm ?? wallPhotoLength(wall) / 2;
  return {
    state: 'matched',
    position: pointOnFace(wall, reference.face, offset),
    room: wallFaceRoom(rooms, wall, reference.face, offset),
  };
}
