import type { LegacyWall, Pair, Polygon, Room } from '../../types/project.ts';

export type RoomSeamOptions<R> = {
  rooms?: R[];
  walls?: LegacyWall[];
  voids?: Pick<Room, 'poly'>[];
  outdoor?: (room: R) => boolean;
  band?: number;
  reach?: number;
};

type Extent = { x0: number; y0: number; x1: number; y1: number };

const EPSILON = 1e-6;

export function pointInPolygon([x, y]: Pair, poly: Polygon = []): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i],
      [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function segmentDistance([px, py]: Pair, [ax, ay]: Pair, [bx, by]: Pair): number {
  const dx = bx - ax,
    dy = by - ay,
    len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function distanceToPolygon(point: Pair, poly: Polygon = []): number {
  if (pointInPolygon(point, poly)) return 0;
  let best = Infinity;
  for (let i = 0; i < poly.length; i++)
    best = Math.min(best, segmentDistance(point, poly[i], poly[(i + 1) % poly.length]));
  return best;
}

const bounds = (points: Polygon): Extent => ({
  x0: Math.min(...points.map((p) => p[0])),
  y0: Math.min(...points.map((p) => p[1])),
  x1: Math.max(...points.map((p) => p[0])),
  y1: Math.max(...points.map((p) => p[1])),
});

const overlaps = (a: Extent, b: Extent): boolean =>
  a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

function wallRectContains([x0, y0, x1, y1]: LegacyWall, [x, y]: Pair): boolean {
  return (
    x >= Math.min(x0, x1) && x <= Math.max(x0, x1) && y >= Math.min(y0, y1) && y <= Math.max(y0, y1)
  );
}

export function roomSeamQuads<R extends Pick<Room, 'id' | 'poly'>>({
  rooms = [],
  walls = [],
  voids = [],
  outdoor = () => false,
  band = 50,
  reach = 150,
}: RoomSeamOptions<R> = {}): Map<string, Polygon[]> {
  const indoor = rooms.filter((room) => room.poly?.length >= 3 && !outdoor(room));
  const voidBounds = voids.filter((v) => v.poly?.length >= 3).map((v) => bounds(v.poly));
  const result = new Map<string, Polygon[]>();
  for (const room of indoor) {
    const quads: Polygon[] = [];
    const poly = room.poly;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i],
        b = poly[(i + 1) % poly.length],
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        len = Math.hypot(dx, dy);
      if (len < EPSILON || (Math.abs(dx) > EPSILON && Math.abs(dy) > EPSILON)) continue;
      const mid: Pair = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      let normal: Pair = [-dy / len, dx / len];
      if (pointInPolygon([mid[0] + normal[0], mid[1] + normal[1]], poly))
        normal = [-normal[0], -normal[1]];
      const outward = (t: number): Pair => [mid[0] + normal[0] * t, mid[1] + normal[1] * t];
      const probe = outward(band / 2);
      const quad: Polygon = [
        a,
        b,
        [b[0] + normal[0] * band, b[1] + normal[1] * band],
        [a[0] + normal[0] * band, a[1] + normal[1] * band],
      ];
      const box = bounds(quad);
      if (voidBounds.some((v) => overlaps(v, box))) continue;
      const otherIndoor = indoor.some(
        (other) => other !== room && distanceToPolygon(probe, other.poly) <= reach,
      );
      const inWall = walls.some((wall) => wallRectContains(wall, probe));
      const inOutdoor = rooms.some((other) => outdoor(other) && pointInPolygon(probe, other.poly));
      if (inOutdoor) continue;
      if (!otherIndoor && !inWall) continue;
      quads.push(quad);
    }
    if (quads.length) result.set(room.id, quads);
  }
  return result;
}
