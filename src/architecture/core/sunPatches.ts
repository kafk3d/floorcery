import { windowSpec } from './windowSpec.ts';
import type { WindowFields } from './windowSpec.ts';
import type { Furniture, Pair, Polygon, Room, Wall } from '../../types/project.ts';
import type { SunPosition } from '../../services/solarPosition.ts';
import { convexIntersection, polygonArea } from './polygonClip.ts';
import { furnitureHeight } from '../../models/furnitureSpec.ts';
import { doorPane, hasDoorGlass, placedLeafHeight, type DoorGlassFields } from './doorGlass.ts';

export type SunRay = { x: number; y: number; altitude: number };
export type SunShadow = { id: string; poly: Polygon };
export type SunPatch = { id: string; roomId: string; poly: Polygon; beam: Polygon };
type SunItem = Pick<
  Furniture,
  'id' | 'type' | 'cx' | 'cy' | 'w' | 'd' | 'rot' | 'elev' | 'h' | 'representationId'
> &
  WindowFields &
  DoorGlassFields;
type ShadowWall = Pick<Wall, 'id' | 'start' | 'end' | 'thickness' | 'height' | 'type'>;
type Caster = { id: string; footprint: Polygon; bottom: number; top: number };

export const glazedDoors: Readonly<Record<string, number>> = Object.freeze({
  doorglass: 2100,
  doorslide: 2100,
});
const reachLimit = 20000;
const lowest = 1500;
const transparent = /^(window|door|rug|roomzone|socket|switch|light|downlight|pendant|ceiling)/;

const inside = ([x, y]: Pair, poly: Polygon): boolean => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i],
      [bx, by] = poly[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
  }
  return hit;
};

export function sunRay(position: SunPosition, north: number = 0): SunRay {
  const turn = position.azimuth + (north * Math.PI) / 180;
  return { x: -Math.sin(turn), y: Math.cos(turn), altitude: position.altitude };
}

function glazing(item: SunItem): { sill: number; head: number; width?: number } | null {
  if (/^window/.test(item.type || '')) {
    const spec = windowSpec(item);
    return { sill: spec.sill, head: spec.head };
  }
  if (hasDoorGlass(item)) {
    const { left, right, low, high } = doorPane(item.w, placedLeafHeight, item);
    return { sill: low, head: high, width: right - left };
  }
  return glazedDoors[item.type] ? { sill: 0, head: glazedDoors[item.type] } : null;
}

function hull(points: Pair[]): Polygon {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Pair, a: Pair, b: Pair): number =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Pair[] = [],
    upper: Pair[] = [];
  for (const point of sorted) {
    while (lower.length >= 2 && cross(lower.at(-2)!, lower.at(-1)!, point) <= 0) lower.pop();
    lower.push(point);
  }
  for (const point of sorted.reverse()) {
    while (upper.length >= 2 && cross(upper.at(-2)!, upper.at(-1)!, point) <= 0) upper.pop();
    upper.push(point);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}
const box = (
  cx: number,
  cy: number,
  w: number,
  d: number,
  degrees: number | undefined,
): Polygon => {
  const a = ((Number(degrees) || 0) * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  return [
    [-w / 2, -d / 2],
    [w / 2, -d / 2],
    [w / 2, d / 2],
    [-w / 2, d / 2],
  ].map(([x, y]): Pair => [cx + x * c - y * s, cy + x * s + y * c]);
};
function castShadow(
  footprint: Polygon,
  bottom: number,
  top: number,
  ray: SunRay,
  run: number,
): Polygon {
  const near = Math.min(reachLimit, bottom * run),
    far = Math.min(reachLimit, top * run),
    shift = (distance: number): Polygon =>
      footprint.map(([x, y]): Pair => [x + ray.x * distance, y + ray.y * distance]);
  return hull([...shift(near), ...shift(far)]);
}
export function sunShadows(
  { furniture = [], walls = [] }: { furniture?: SunItem[]; walls?: ShadowWall[] },
  position: SunPosition,
  north: number = 0,
): SunShadow[] {
  if (!(position.altitude > 0.01)) return [];
  const ray = sunRay(position, north),
    run = 1 / Math.tan(position.altitude);
  const objects = furniture
    .filter((item) => !transparent.test(item.type || '') && item.w > 0 && item.d > 0)
    .map((item): Caster => {
      const bottom = Math.max(0, Number(item.elev) || 0);
      return {
        id: item.id,
        footprint: box(item.cx, item.cy, item.w, item.d, item.rot),
        bottom,
        top: bottom + furnitureHeight(item),
      };
    })
    .filter((item) => item.top >= lowest);
  const glass = furniture.filter((item) => glazing(item) && !hasDoorGlass(item));
  const hosts = (wall: ShadowWall): boolean =>
    glass.some((item) => {
      const dx = wall.end.x - wall.start.x,
        dy = wall.end.y - wall.start.y,
        length = Math.hypot(dx, dy) || 1,
        t = ((item.cx - wall.start.x) * dx + (item.cy - wall.start.y) * dy) / (length * length),
        x = wall.start.x + dx * t,
        y = wall.start.y + dy * t;
      return (
        t > -0.01 &&
        t < 1.01 &&
        Math.hypot(item.cx - x, item.cy - y) <= (wall.thickness || 100) / 2 + 30
      );
    });
  const solids = walls
    .filter((wall) => !['exterior', 'low', 'railing'].includes(wall.type) && !hosts(wall))
    .map((wall): Caster => {
      const dx = wall.end.x - wall.start.x,
        dy = wall.end.y - wall.start.y;
      return {
        id: wall.id,
        footprint: box(
          (wall.start.x + wall.end.x) / 2,
          (wall.start.y + wall.end.y) / 2,
          Math.hypot(dx, dy),
          wall.thickness || 100,
          (Math.atan2(dy, dx) * 180) / Math.PI,
        ),
        bottom: 0,
        top: wall.height || 2700,
      };
    });
  return [...objects, ...solids].map((item): SunShadow => ({
    id: item.id,
    poly: castShadow(item.footprint, item.bottom, item.top, ray, run),
  }));
}
export function sunPatches(
  { furniture = [], rooms = [] }: { furniture?: SunItem[]; rooms?: Pick<Room, 'id' | 'poly'>[] },
  position: SunPosition,
  north: number = 0,
): SunPatch[] {
  if (!(position.altitude > 0.01)) return [];
  const ray = sunRay(position, north),
    run = 1 / Math.tan(position.altitude),
    polygons = rooms.filter((room) => room.poly?.length >= 3);
  const patches: SunPatch[] = [];
  for (const item of furniture) {
    const glass = glazing(item);
    if (!glass) continue;
    const angle = ((Number(item.rot) || 0) * Math.PI) / 180,
      u: Pair = [Math.cos(angle), Math.sin(angle)],
      n: Pair = [-u[1], u[0]],
      depth = (Number(item.d) || 200) / 2,
      probe = (sign: number): Pair => [
        item.cx + n[0] * sign * (depth + 60),
        item.cy + n[1] * sign * (depth + 60),
      ];
    const front = polygons.find((room) => inside(probe(1), room.poly)),
      back = polygons.find((room) => inside(probe(-1), room.poly));
    if (!front === !back) continue;
    const sign = front ? 1 : -1,
      room = (front || back)!,
      inward: Pair = [n[0] * sign, n[1] * sign];
    if (ray.x * inward[0] + ray.y * inward[1] <= 0.02) continue;
    const half = (glass.width ?? (Number(item.w) || 0)) / 2,
      face: Pair = [item.cx + inward[0] * depth, item.cy + inward[1] * depth],
      a: Pair = [face[0] - u[0] * half, face[1] - u[1] * half],
      b: Pair = [face[0] + u[0] * half, face[1] + u[1] * half],
      near = Math.min(reachLimit, glass.sill * run),
      far = Math.min(reachLimit, glass.head * run),
      shift = (point: Pair, distance: number): Pair => [
        point[0] + ray.x * distance,
        point[1] + ray.y * distance,
      ];
    const lit = convexIntersection(room.poly, [
      shift(a, near),
      shift(b, near),
      shift(b, far),
      shift(a, far),
    ]);
    if (polygonArea(lit) <= 2500) continue;
    patches.push({
      id: item.id,
      roomId: room.id,
      poly: lit,
      beam: convexIntersection(room.poly, [a, b, shift(b, far), shift(a, far)]),
    });
  }
  return patches;
}
