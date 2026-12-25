import { z } from 'zod';
import { point, projectWalls } from '../editor/projectGeometry.ts';
import { levelProjects } from '../architecture/core/levels.ts';
import { projectRooms, roomAt } from '../insights/geometry.ts';
import type { Point, Project, Wall } from '../types/project.ts';

type RoomList = ReturnType<typeof projectRooms>;
type FaceRoom = ReturnType<typeof roomAt<RoomList[number]>>;
export type WallPhotoSide = (typeof wallPhotoSides)[number];

export const wallPhotoSides = ['left', 'right'] as const;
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
export type WallPhotoGeometry = z.infer<typeof geometrySchema>;
export type WallPhotoReference = z.infer<typeof wallPhotoReferenceSchema>;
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

export const wallPhotoLength = ({ start, end }: { start: Point; end: Point }): number =>
  Math.hypot(end.x - start.x, end.y - start.y);
function pointOnFace(
  wall: Pick<Wall, 'start' | 'end' | 'thickness'>,
  face: WallPhotoSide,
  offset: number,
  extra: number = 0,
): Point {
  const { start, end, thickness } = wall,
    length = wallPhotoLength(wall),
    dx = (end.x - start.x) / length,
    dy = (end.y - start.y) / length,
    depth = (thickness / 2 + extra) * (face === 'left' ? -1 : 1);
  return { x: start.x + dx * offset - dy * depth, y: start.y + dy * offset + dx * depth };
}

export function wallPhotoGeometry(project: Project, id: string): WallPhotoGeometry | null {
  for (const level of levelProjects(project)) {
    const wall = projectWalls(level.project).find((candidate) => candidate.id === id);
    if (!wall) continue;
    const { start, end, thickness, height } = wall;
    return { levelId: level.id, start, end, thickness, height };
  }
  return null;
}

export function wallPhotoReferenceFits(
  geometry: Pick<WallPhotoGeometry, 'start' | 'end' | 'height'>,
  { offsetMm, heightMm }: WallPhotoReference,
): boolean {
  return (
    offsetMm == null ||
    (offsetMm <= Math.floor(wallPhotoLength(geometry)) && (heightMm as number) <= geometry.height)
  );
}

export function wallFaceRoom(
  rooms: RoomList,
  wall: Pick<Wall, 'start' | 'end' | 'thickness'>,
  side: WallPhotoSide,
  offset: number = wallPhotoLength(wall) / 2,
): FaceRoom {
  return roomAt(rooms, pointOnFace(wall, side, offset, 60));
}

export function wallPhotoRooms(
  project: Project,
  geometry: WallPhotoGeometry,
  offset?: number,
): Partial<Record<WallPhotoSide, FaceRoom>> {
  const floor = levelProjects(project).find(({ id }) => id === geometry.levelId);
  if (!floor) return {};
  const rooms = projectRooms(floor.project);
  return Object.fromEntries(
    wallPhotoSides.map((side) => [side, wallFaceRoom(rooms, geometry, side, offset)] as const),
  );
}

export type WallPhotoLocation = {
  state: 'detached' | 'changed' | 'matched';
  position: Point | null;
  room: FaceRoom | null;
};
export function locateWallPhoto(
  photo: { geometry: WallPhotoGeometry; reference: WallPhotoReference },
  wall: Wall | undefined,
  levelId: string | null | undefined,
  rooms: RoomList,
): WallPhotoLocation {
  const { geometry, reference } = photo;
  if (!wall) return { state: 'detached', position: null, room: null };
  const samePoint = (a: Point, b: Point): boolean => a.x === b.x && a.y === b.y;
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
