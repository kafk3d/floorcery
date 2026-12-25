import { isWallMounted } from './serviceTypes.ts';
import type { Furniture, Pair, Point, Polygon, Room, Wall } from '../../types/project.ts';
import type { ServiceItemInput } from './serviceTypes.ts';

export type WallFace = 'left' | 'right';
export type WallEnd = 'start' | 'end';
export type WallSpan = Pick<Wall, 'start' | 'end'> & Partial<Pick<Wall, 'thickness'>>;
export type WallRef = WallSpan & Pick<Wall, 'id'>;
export type PlacementWall = WallRef & Partial<Pick<Wall, 'height'>>;
export type RoomRef = Pick<Room, 'id' | 'poly'>;
export type WallSegment = { start: number; end: number };
export type WallFrame = {
  length: number;
  ux: number;
  uy: number;
  thickness: number;
  left: Point;
  right: Point;
};
export type WallOpening = {
  id: string;
  kind: string;
  width?: number;
  sill?: number;
  height?: number;
  polygon: Point[];
};
export type WallPlacement = {
  id: string;
  side?: WallFace;
  from?: WallEnd;
  distance: number;
  room?: string;
  near?: number;
  height?: number;
  ceilingHeight?: number;
};
export type WallPose = { cx: number; cy: number; rot: number };
export type WallSnap = { cx: number; cy: number; rot: number; wallId: string; side: WallFace };
export type WallAttachment<W extends WallRef = WallRef> = { wall: W; side: WallFace; s: number };
export type WallAttached<T> = { item: T; side: WallFace; s: number };
export type WallPlacementResult<W extends WallRef = WallRef> = {
  wall: W;
  side: WallFace;
  s: number;
  segment: WallSegment;
};
export type WallMetrics<W extends WallRef = WallRef> = {
  wall: W;
  side: WallFace;
  s: number;
  segment: WallSegment;
  fromStart: number;
  fromEnd: number;
  left: number;
  right: number;
  leftFrom: WallEnd;
  rightFrom: WallEnd;
};
export type PlacedInput = ServiceItemInput & Pick<Furniture, 'cx' | 'cy'>;

type FaceCandidate = { side: WallFace; segment: WallSegment; s: number; room: RoomRef | null };
type SnapCandidate<W extends WallRef> = {
  gap: number;
  wall: W;
  side: WallFace;
  s: number;
  cx: number;
  cy: number;
  rot: number;
};

const EPS = 1;
const round = (value: number): number => Math.round(value * 10) / 10;
export class WallPlacementError extends Error {}

export function wallFrame(wall: WallSpan): WallFrame {
  const dx = wall.end.x - wall.start.x,
    dy = wall.end.y - wall.start.y,
    length = Math.hypot(dx, dy);
  const ux = dx / length,
    uy = dy / length;
  return {
    length,
    ux,
    uy,
    thickness: Number(wall.thickness) || 100,
    left: { x: uy, y: -ux },
    right: { x: -uy, y: ux },
  };
}
export function activeWalls<W extends WallRef & Partial<Pick<Wall, 'legacyRect'>>>(
  walls: readonly W[],
  demolished: readonly string[] = [],
): W[] {
  const removed = new Set(demolished);
  return walls.filter(
    (wall, index) =>
      !removed.has(wall.id) &&
      !(wall.legacyRect && removed.has(`w${index}`)) &&
      Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y) >= 10,
  );
}
function faceOverlap(wall: WallRef, side: WallFace, other: WallRef, shrink = EPS): Pair | null {
  const a = wallFrame(wall),
    o = wallFrame(other),
    n = a[side];
  const p0 = {
    x: wall.start.x + (n.x * a.thickness) / 2 - other.start.x,
    y: wall.start.y + (n.y * a.thickness) / 2 - other.start.y,
  };
  let lo = -Infinity,
    hi = Infinity;
  for (const [axis, min, max] of [
    [{ x: o.ux, y: o.uy }, 0, o.length],
    [o.left, -o.thickness / 2 + shrink, o.thickness / 2 - shrink],
  ] as [Point, number, number][]) {
    const c0 = p0.x * axis.x + p0.y * axis.y,
      c1 = a.ux * axis.x + a.uy * axis.y;
    if (Math.abs(c1) < 1e-9) {
      if (c0 < min || c0 > max) return null;
      continue;
    }
    const t1 = (min - c0) / c1,
      t2 = (max - c0) / c1;
    lo = Math.max(lo, Math.min(t1, t2));
    hi = Math.min(hi, Math.max(t1, t2));
  }
  if (hi - lo <= 0.5) return null;
  return shrink ? faceOverlap(wall, side, other, 0) || [lo, hi] : [lo, hi];
}
export function wallFaceSegments(
  wall: WallRef,
  side: WallFace,
  walls: readonly WallRef[],
): WallSegment[] {
  const { length } = wallFrame(wall);
  const blocked = (
    walls
      .filter((other) => other !== wall && other.id !== wall.id)
      .map((other) => faceOverlap(wall, side, other))
      .filter(Boolean) as Pair[]
  )
    .map(([a, b]) => [Math.max(0, a), Math.min(length, b)])
    .filter(([a, b]) => b - a > EPS)
    .sort((p, q) => p[0] - q[0]);
  const segments: WallSegment[] = [];
  let cursor = 0;
  for (const [a, b] of blocked) {
    if (a > cursor + EPS) segments.push({ start: cursor, end: a });
    cursor = Math.max(cursor, b);
  }
  if (length > cursor + EPS) segments.push({ start: cursor, end: length });
  const useful = segments.filter((segment) => segment.end - segment.start >= 50);
  return useful.length ? useful : [{ start: 0, end: length }];
}
function inside(point: Point, polygon: Polygon): boolean {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, ay] = polygon[i],
      [bx, by] = polygon[j];
    if (ay > point.y !== by > point.y && point.x < ((bx - ax) * (point.y - ay)) / (by - ay) + ax)
      hit = !hit;
  }
  return hit;
}
function faceProbe(wall: WallSpan, side: WallFace, s: number, reach = 200): Point {
  const frame = wallFrame(wall),
    n = frame[side],
    offset = frame.thickness / 2 + reach;
  return {
    x: wall.start.x + frame.ux * s + n.x * offset,
    y: wall.start.y + frame.uy * s + n.y * offset,
  };
}
function roomOnFace(
  rooms: readonly RoomRef[],
  wall: WallSpan,
  side: WallFace,
  s: number,
): RoomRef | null {
  for (const reach of [5, 50, 200]) {
    const room = roomAtPoint(rooms, faceProbe(wall, side, s, reach));
    if (room) return room;
  }
  return null;
}
function roomAtPoint(rooms: readonly RoomRef[], point: Point): RoomRef | null {
  return rooms.find((room) => inside(point, room.poly)) || null;
}
export function wallPosition(wall: WallSpan, side: WallFace, s: number, depth: number): WallPose {
  const frame = wallFrame(wall),
    n = frame[side],
    offset = frame.thickness / 2 + depth / 2;
  const rot = (((Math.atan2(-n.x, n.y) * 180) / Math.PI) % 360) + 360;
  return {
    cx: round(wall.start.x + frame.ux * s + n.x * offset),
    cy: round(wall.start.y + frame.uy * s + n.y * offset),
    rot: Math.round((rot % 360) * 100) / 100,
  };
}
function sideTowardCentre(wall: WallSpan, walls: readonly WallSpan[]): WallFace {
  const frame = wallFrame(wall);
  const centre = walls.reduce(
    (sum, value) => ({
      x: sum.x + (value.start.x + value.end.x) / 2 / walls.length,
      y: sum.y + (value.start.y + value.end.y) / 2 / walls.length,
    }),
    { x: 0, y: 0 },
  );
  const mid = {
    x: centre.x - (wall.start.x + wall.end.x) / 2,
    y: centre.y - (wall.start.y + wall.end.y) / 2,
  };
  return mid.x * frame.left.x + mid.y * frame.left.y >= 0 ? 'left' : 'right';
}
function segmentFor(
  segments: readonly WallSegment[],
  from: WallEnd,
  room: RoomRef | null | undefined,
  wall: WallRef,
  side: WallFace,
  rooms: readonly RoomRef[],
  near: number,
): WallSegment {
  if (Number.isFinite(near)) {
    const holder = segments.find(
      (segment) => near >= segment.start - EPS && near <= segment.end + EPS,
    );
    if (holder) return holder;
  }
  if (room) {
    const match = segments.filter(
      (segment) => roomOnFace(rooms, wall, side, (segment.start + segment.end) / 2)?.id === room.id,
    );
    if (match.length) return from === 'end' ? match.at(-1)! : match[0];
  }
  return from === 'end' ? segments.at(-1)! : segments[0];
}
export function resolveWallPlacement<W extends PlacementWall>(
  item: ServiceItemInput,
  placement: WallPlacement,
  {
    walls,
    rooms = [],
    openings = [],
  }: {
    walls: readonly W[];
    rooms?: readonly RoomRef[];
    openings?: readonly WallOpening[];
  },
): WallPlacementResult<W> {
  const wall = walls.find((value) => value.id === placement.id);
  if (!wall) throw new WallPlacementError(`Unknown wall: ${placement.id}`);
  if (!isWallMounted(item))
    throw new WallPlacementError(
      `${item.type} is not wall-mounted. Use wall placement for sockets, switches, data outlets, wall lights, water points, wall drains and wall fans.`,
    );
  const from = placement.from || 'start';
  const room = placement.room ? rooms.find((value) => value.id === placement.room) : null;
  if (placement.room && !room) throw new WallPlacementError(`Unknown room: ${placement.room}`);
  const candidate = (side: WallFace): FaceCandidate => {
    const segments = wallFaceSegments(wall, side, walls);
    const segment = segmentFor(segments, from, room, wall, side, rooms, placement.near as number);
    const s =
      from === 'end' ? segment.end - placement.distance : segment.start + placement.distance;
    return { side, segment, s, room: roomOnFace(rooms, wall, side, s) };
  };
  let chosen: FaceCandidate;
  if (placement.side) {
    chosen = candidate(placement.side);
    if (room && chosen.room?.id !== room.id)
      throw new WallPlacementError(
        `The ${placement.side} face of wall ${wall.id} does not face room ${room.id} at that position. Use room alone or correct side and distance.`,
      );
  } else {
    const both = (['left', 'right'] as WallFace[]).map(candidate);
    const inRoom = room
      ? both.filter((value) => value.room?.id === room.id)
      : both.filter((value) => value.room);
    if (room && !inRoom.length)
      throw new WallPlacementError(`Room ${room.id} does not touch wall ${wall.id}.`);
    if (inRoom.length === 1) chosen = inRoom[0];
    else if (inRoom.length === 2)
      throw new WallPlacementError(
        `Wall ${wall.id} has room ${both[0].room!.id} on its left and room ${both[1].room!.id} on its right. Pass side ("left" or "right") or room.`,
      );
    else chosen = candidate(sideTowardCentre(wall, walls));
  }
  const { segment, s, side } = chosen;
  const half = (Number(item.w) || 0) / 2;
  const min = Math.ceil(half),
    max = Math.floor(segment.end - segment.start - half);
  if (max < min)
    throw new WallPlacementError(
      `The ${side} face of wall ${wall.id} is too short for a ${item.w} mm wide ${item.type}.`,
    );
  if (s - half < segment.start - 0.5 || s + half > segment.end + 0.5)
    throw new WallPlacementError(
      `distance must be from ${min} to ${max} mm on the ${side} face of wall ${wall.id} (measured to the centre of the ${item.type} from the ${from} corner; that face is ${Math.round(segment.end - segment.start)} mm long).`,
    );
  const h = Number(item.h) || 0;
  const elev = (
    Number.isFinite(placement.height) ? Math.floor((placement.height as number) - h / 2) : item.elev
  ) as number;
  const limit = Math.min(Number(wall.height) || Infinity, placement.ceilingHeight || Infinity);
  if (Number.isFinite(elev) && (elev < 0 || elev + h > limit))
    throw new WallPlacementError(
      `height must be from ${Math.ceil(h / 2)} to ${Math.floor(limit - h / 2)} mm (centre of the ${item.type} above the finished floor).`,
    );
  const frame = wallFrame(wall);
  for (const opening of openings) {
    const along = opening.polygon.map(
      (p) => (p.x - wall.start.x) * frame.ux + (p.y - wall.start.y) * frame.uy,
    );
    const across = opening.polygon.map(
      (p) => (p.x - wall.start.x) * frame.left.x + (p.y - wall.start.y) * frame.left.y,
    );
    const centre = across.reduce((sum, value) => sum + value, 0) / across.length;
    if (Math.abs(centre) > frame.thickness / 2 + 80) continue;
    const a = Math.min(...along),
      b = Math.max(...along);
    const bottom = opening.sill || 0,
      top = bottom + (opening.height || 2100);
    if (s + half > a + EPS && s - half < b - EPS && elev + h > bottom && elev < top)
      throw new WallPlacementError(
        `The ${item.type} would sit in ${opening.kind} ${opening.id} on wall ${wall.id}; move it along the wall or change its height.`,
      );
  }
  Object.assign(item, wallPosition(wall, side, s, Number(item.d) || 0), { wallId: wall.id });
  if (Number.isFinite(elev)) item.elev = Math.max(0, elev);
  return { wall, side, s, segment };
}
export function wallAttachment<W extends WallRef>(
  item: PlacedInput,
  walls: readonly W[],
  tolerance = 5,
): WallAttachment<W> | null {
  if (!isWallMounted(item) || !Number.isFinite(item.cx) || !Number.isFinite(item.cy)) return null;
  const preferred = walls.find((wall) => wall.id === item.wallId);
  const ordered = preferred ? [preferred, ...walls.filter((wall) => wall !== preferred)] : walls;
  const angle = ((Number(item.rot) || 0) * Math.PI) / 180,
    facing = { x: -Math.sin(angle), y: Math.cos(angle) };
  for (const wall of ordered) {
    const frame = wallFrame(wall);
    const s = (item.cx - wall.start.x) * frame.ux + (item.cy - wall.start.y) * frame.uy,
      across = (item.cx - wall.start.x) * frame.left.x + (item.cy - wall.start.y) * frame.left.y;
    const side = across >= 0 ? 'left' : 'right',
      n = frame[side];
    if (s < -EPS || s > frame.length + EPS) continue;
    if (Math.abs(Math.abs(across) - frame.thickness / 2 - (Number(item.d) || 0) / 2) > tolerance)
      continue;
    if (facing.x * n.x + facing.y * n.y < 0.999) continue;
    return { wall, side, s };
  }
  return null;
}
export function wallMetrics<W extends WallRef>(
  item: PlacedInput,
  walls: readonly W[],
): WallMetrics<W> | null {
  const attached = wallAttachment(item, walls);
  if (!attached) return null;
  const { wall, side, s } = attached,
    frame = wallFrame(wall);
  const segment = wallFaceSegments(wall, side, walls).find(
    (value) => s >= value.start - EPS && s <= value.end + EPS,
  ) || { start: 0, end: frame.length };
  const n = frame[side],
    right = { x: n.y, y: -n.x };
  const endOnRight = frame.ux * right.x + frame.uy * right.y > 0;
  const fromStart = Math.round(s - segment.start),
    fromEnd = Math.round(segment.end - s);
  return {
    wall,
    side,
    s,
    segment,
    fromStart,
    fromEnd,
    left: endOnRight ? fromStart : fromEnd,
    right: endOnRight ? fromEnd : fromStart,
    leftFrom: endOnRight ? 'start' : 'end',
    rightFrom: endOnRight ? 'end' : 'start',
  };
}
export function snapToWall<W extends WallRef>(
  item: ServiceItemInput,
  x: number,
  y: number,
  walls: readonly W[],
  maxDistance: number,
): WallSnap | null {
  let best: SnapCandidate<W> | null = null;
  const depth = Number(item.d) || 0,
    half = (Number(item.w) || 0) / 2;
  for (const wall of walls) {
    const frame = wallFrame(wall);
    const s = (x - wall.start.x) * frame.ux + (y - wall.start.y) * frame.uy,
      across = (x - wall.start.x) * frame.left.x + (y - wall.start.y) * frame.left.y;
    if (s < -maxDistance || s > frame.length + maxDistance) continue;
    const side = across >= 0 ? 'left' : 'right';
    const gap = Math.abs(Math.abs(across) - frame.thickness / 2 - depth / 2);
    if (gap > maxDistance || (best && gap >= best.gap)) continue;
    const segments = wallFaceSegments(wall, side, walls);
    const segment =
      segments.find((value) => s >= value.start && s <= value.end) ||
      segments.reduce((a, b) =>
        Math.min(Math.abs(s - a.start), Math.abs(s - a.end)) <=
        Math.min(Math.abs(s - b.start), Math.abs(s - b.end))
          ? a
          : b,
      );
    if (segment.end - segment.start < half * 2) continue;
    const clamped = Math.min(
      segment.end - half,
      Math.max(segment.start + half, Math.round(s / 5) * 5),
    );
    best = { gap, wall, side, s: clamped, ...wallPosition(wall, side, clamped, depth) };
  }
  return best && { cx: best.cx, cy: best.cy, rot: best.rot, wallId: best.wall.id, side: best.side };
}
export function attachedToWall<T extends PlacedInput>(
  furniture: readonly T[],
  wallId: string,
  walls: readonly WallRef[],
): WallAttached<T>[] {
  return furniture
    .map((item) => ({ item, attached: wallAttachment(item, walls) }))
    .filter(({ attached }) => attached?.wall.id === wallId)
    .map(({ item, attached }) => ({ item, side: attached!.side, s: attached!.s }));
}
export function followWall<T extends ServiceItemInput>(
  points: readonly WallAttached<T>[],
  wall: WallRef,
): void {
  const frame = wallFrame(wall);
  for (const { item, side, s } of points) {
    const half = (Number(item.w) || 0) / 2;
    const clamped = Math.min(Math.max(s, half), Math.max(half, frame.length - half));
    Object.assign(item, wallPosition(wall, side, clamped, Number(item.d) || 0), {
      wallId: wall.id,
    });
  }
}
export function carryWithWall<T extends ServiceItemInput>(
  points: readonly WallAttached<T>[],
  before: WallSpan,
  after: WallRef,
  fixedEnd: WallEnd = 'start',
): void {
  const was = wallFrame(before).length,
    now = wallFrame(after).length;
  followWall(
    points.map((point) => ({ ...point, s: fixedEnd === 'end' ? now - (was - point.s) : point.s })),
    after,
  );
}
