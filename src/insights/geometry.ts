import { overlapSAT, polygonForWall } from '../furniture/core/collisionEngine.ts';
import { projectWalls } from '../editor/projectGeometry.ts';
import type {
  Furniture,
  Point,
  Polygon,
  Project,
  Rect,
  RoomSettings,
  Wall,
} from '../types/project.ts';

export type ProjectRoom = {
  id: string;
  name: string;
  settings: RoomSettings;
  poly: Polygon;
  polygon: Point[];
};
export type ActiveWall = Wall & { polygon: Point[] };
export type DoorSwing = { id: string; name: string; polygon: Point[] };

export const toPoints = (poly: Polygon = []): Point[] => poly.map(([x, y]) => ({ x, y }));
export const rectPolygon = ([x0, y0, x1, y1]: Rect): Point[] => [
  { x: Math.min(x0, x1), y: Math.min(y0, y1) },
  { x: Math.max(x0, x1), y: Math.min(y0, y1) },
  { x: Math.max(x0, x1), y: Math.max(y0, y1) },
  { x: Math.min(x0, x1), y: Math.max(y0, y1) },
];
export function pointInPolygon(point: Point, polygon: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i],
      b = polygon[j];
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    )
      inside = !inside;
  }
  return inside;
}
function pointSegmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
export function edgeDistance(a: Point[], b: Point[]): number {
  let best = Infinity;
  for (const [p, q] of [
    [a, b],
    [b, a],
  ])
    for (const point of p)
      for (let i = 0; i < q.length; i++)
        best = Math.min(best, pointSegmentDistance(point, q[i], q[(i + 1) % q.length]));
  return best;
}
export function localFrame(
  item: Pick<Furniture, 'cx' | 'cy' | 'rot'>,
): (x: number, y: number) => Point {
  const angle = ((Number(item.rot) || 0) * Math.PI) / 180,
    cos = Math.cos(angle),
    sin = Math.sin(angle);
  return (x, y) => ({ x: item.cx + x * cos - y * sin, y: item.cy + x * sin + y * cos });
}
export function localRect(
  item: Pick<Furniture, 'cx' | 'cy' | 'rot'>,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): Point[] {
  const at = localFrame(item);
  return [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)];
}
export function projectRooms(project: Project): ProjectRoom[] {
  return (project.architecture?.rooms || [])
    .filter((room) => Array.isArray(room.poly) && room.poly.length >= 3)
    .map((room) => ({
      id: room.id,
      name: project.rooms?.[room.id]?.name || room.name || room.id,
      settings: {
        ...project.rooms?.[room.id],
        ...(room.counted === false && { counted: false }),
      },
      poly: room.poly,
      polygon: toPoints(room.poly),
    }));
}
export function roomAt<R extends { polygon: Point[] }>(rooms: R[], point: Point): R | null {
  return (
    rooms
      .filter((room) => pointInPolygon(point, room.polygon))
      .sort((a, b) => polygonArea(a.polygon) - polygonArea(b.polygon))[0] || null
  );
}
export function polygonArea(polygon: Point[]): number {
  return Math.abs(
    polygon.reduce((sum, point, index) => {
      const next = polygon[(index + 1) % polygon.length];
      return sum + point.x * next.y - next.x * point.y;
    }, 0) / 2,
  );
}
export function activeWallPolygons(project: Project): ActiveWall[] {
  const demolished = new Set(project.demolished || []);
  return projectWalls(project)
    .filter((wall, index) => !demolished.has(wall.id) && !demolished.has(`w${index}`))
    .map((wall) => ({ ...wall, polygon: polygonForWall(wall) }))
    .filter((wall) => wall.polygon.length >= 3);
}
export function doorSwings(project: Project, segments: number = 8): DoorSwing[] {
  return (project.architecture?.doors || [])
    .flatMap((door, index): DoorSwing[] => {
      const [hx, hy] = door.h || [],
        [cx, cy] = door.c || [],
        [ox, oy] = door.o || [],
        radius = Number(door.len);
      if (![hx, hy, cx, cy, ox, oy, radius].every(Number.isFinite) || radius <= 0) return [];
      const from = Math.atan2(cy, cx);
      let sweep = Math.atan2(oy, ox) - from;
      while (sweep > Math.PI) sweep -= 2 * Math.PI;
      while (sweep < -Math.PI) sweep += 2 * Math.PI;
      const polygon = [{ x: hx, y: hy }];
      for (let i = 0; i <= segments; i++) {
        const angle = from + (sweep * i) / segments;
        polygon.push({ x: hx + Math.cos(angle) * radius, y: hy + Math.sin(angle) * radius });
      }
      return [{ id: `door${index}`, name: door.name || 'Door', polygon }];
    })
    .concat(furnitureDoorSwings(project, segments));
}
export function swingSector(
  hinge: Point,
  closed: Point,
  open: Point,
  radius: number,
  segments: number,
): Point[] {
  const from = Math.atan2(closed.y, closed.x);
  let sweep = Math.atan2(open.y, open.x) - from;
  while (sweep > Math.PI) sweep -= 2 * Math.PI;
  while (sweep < -Math.PI) sweep += 2 * Math.PI;
  const polygon = [hinge];
  for (let i = 0; i <= segments; i++) {
    const angle = from + (sweep * i) / segments;
    polygon.push({ x: hinge.x + Math.cos(angle) * radius, y: hinge.y + Math.sin(angle) * radius });
  }
  return polygon;
}
export const hingedDoors: ReadonlySet<string> = new Set([
  'door',
  'dooropen',
  'doorentry',
  'doorglazed',
  'doordouble',
]);
export function furnitureDoorSwings(project: Project, segments: number = 8): DoorSwing[] {
  return (project.furniture || [])
    .filter(
      (item) =>
        hingedDoors.has(item.type) &&
        Number.isFinite(item.cx) &&
        Number.isFinite(item.cy) &&
        item.w > 0,
    )
    .flatMap((item): DoorSwing[] => {
      const at = localFrame(item),
        angle = ((Number(item.rot) || 0) * Math.PI) / 180,
        along: Point = { x: Math.cos(angle), y: Math.sin(angle) },
        front: Point = { x: Math.sin(angle), y: -Math.cos(angle) },
        name = item.name || 'Door';
      const hingeY = ['door', 'doordouble'].includes(item.type) ? item.d / 2 : 0;
      const leaves: [Point, Point, number][] =
        item.type === 'doordouble'
          ? [
              [at(-item.w / 2, hingeY), along, item.w / 2],
              [at(item.w / 2, hingeY), { x: -along.x, y: -along.y }, item.w / 2],
            ]
          : [[at(-item.w / 2, hingeY), along, item.w]];
      return leaves.map(([hinge, closed, radius], index) => ({
        id: `${item.id}:${index}`,
        name,
        polygon: swingSector(hinge, closed, front, radius, segments),
      }));
    });
}
export function windowPolygons(project: Project): Point[][] {
  return [
    ...(project.architecture?.windows || [])
      .filter((rect) => Array.isArray(rect) && rect.slice(0, 4).every(Number.isFinite))
      .map((rect) => rectPolygon(rect)),
    ...(project.furniture || [])
      .filter((item) => /^window/.test(item.type || ''))
      .map((item) => localRect(item, -item.w / 2, -item.d / 2, item.w / 2, item.d / 2)),
  ];
}
export const overlaps = (a: Point[], b: Point[]): boolean => overlapSAT(a, b);
