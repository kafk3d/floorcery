import type { Pair, Polygon } from '../types/project.ts';
import { area } from './planMetrics.ts';

export type PolygonHandle = { kind: 'edge' | 'corner'; index: number };

export const polygonPointLimit = 500;
export const areaMeasurementLimit = 200;

const same = (a: Pair, b: Pair): boolean => a[0] === b[0] && a[1] === b[1];
const cross = (a: Pair, b: Pair, c: Pair): number =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const between = (a: Pair, b: Pair, c: Pair): boolean =>
  c.every((value, i) => value >= Math.min(a[i], b[i]) && value <= Math.max(a[i], b[i]));

function intersects(a: Pair, b: Pair, c: Pair, d: Pair): boolean {
  const abC = cross(a, b, c);
  const abD = cross(a, b, d);
  const cdA = cross(c, d, a);
  const cdB = cross(c, d, b);
  return (
    (abC * abD < 0 && cdA * cdB < 0) ||
    (abC === 0 && between(a, b, c)) ||
    (abD === 0 && between(a, b, d)) ||
    (cdA === 0 && between(c, d, a)) ||
    (cdB === 0 && between(c, d, b))
  );
}

export function validPlanPolygon(poly: unknown): boolean {
  if (!Array.isArray(poly) || poly.length < 3 || poly.length > polygonPointLimit) return false;
  for (const point of poly) {
    if (
      !Array.isArray(point) ||
      point.length !== 2 ||
      !Number.isFinite(point[0]) ||
      !Number.isFinite(point[1]) ||
      Math.abs(point[0]) > 1e6 ||
      Math.abs(point[1]) > 1e6
    )
      return false;
  }
  if (area(poly) < 0.0001) return false;
  for (let i = 0; i < poly.length; i++) {
    const next = (i + 1) % poly.length;
    const a = poly[i];
    const b = poly[next];
    const c = poly[(i + 2) % poly.length];
    if (same(a, b) || (cross(a, b, c) === 0 && !between(a, c, b))) return false;
    for (let j = i + 2; j < poly.length; j++) {
      if ((j + 1) % poly.length !== i && intersects(a, b, poly[j], poly[(j + 1) % poly.length]))
        return false;
    }
  }
  return true;
}

export function movePolygonHandle(
  poly: Polygon,
  handle: PolygonHandle,
  dx: number,
  dy: number,
): Polygon {
  const { kind, index } = handle;
  const next = (index + 1) % poly.length;
  if (kind === 'edge') {
    const [x, y] = poly[index];
    const [nx, ny] = poly[next];
    const length = Math.hypot(ny - y, nx - x);
    if (!length) return poly;
    const vx = (y - ny) / length;
    const vy = (nx - x) / length;
    const offset = dx * vx + dy * vy;
    dx = vx * offset;
    dy = vy * offset;
  }
  dx = Math.round(dx);
  dy = Math.round(dy);
  return poly.map(([x, y], i): Pair =>
    i === index || (kind === 'edge' && i === next) ? [x + dx, y + dy] : [x, y],
  );
}
