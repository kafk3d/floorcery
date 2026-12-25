import type { Furniture, LegacyWall, Point, Wall } from '../../types/project.ts';
import { heightDefaults, furnitureHeight } from '../../models/furnitureSpec.ts';
import { isServicePoint } from '../models/serviceTypes.ts';
import { isStair } from '../models/stairSpec.ts';
const EPS = 1e-7;
export type CollisionItem = Pick<
  Furniture,
  'id' | 'type' | 'cx' | 'cy' | 'w' | 'd' | 'rot' | 'elev' | 'h' | 'name'
> & { smart?: { clearance?: number } };
export type PlanWall = (LegacyWall | Wall) & { id?: string; demolished?: boolean };
export type FurnitureCollision = {
  type: 'furniture';
  severity: 'collision' | 'clearance';
  otherId: string;
  distance: number;
  required: number;
  polygon: Point[];
};
export type WallCollision = {
  type: 'wall';
  severity: 'collision';
  wallId: string | number;
  distance: number;
  required: number;
  polygon: Point[];
};
export type CollisionResult = FurnitureCollision | WallCollision;
export const isDoorOpening = (f: Pick<Furniture, 'type'> | null | undefined): boolean =>
  /^door/.test(f?.type || '');
const SIDE_BY_SIDE_UNITS = new Set([
  'basecabinet',
  'counter',
  'tallcabinet',
  'uppercabinet',
  'fridge',
  'freezer',
  'dishwasher',
  'oven',
  'ovencol',
  'stove',
  'cooktop',
  'ksink',
  'extractor',
]);
const RUN_JOINT_MM = 100;
const SEAT_TYPES = new Set(['chair', 'officechair', 'barstool', 'highchair', 'armchair']);
const TABLE_TYPES = new Set(['table', 'roundtable', 'desk', 'standingdesk', 'studiodesk']);

export const excludedFurniture = (f: Pick<Furniture, 'type'>): boolean =>
  /^(window|door|wall)/.test(f.type || '') ||
  ['rug', 'carpet', 'flooring', 'plant', 'floorlamp', 'accesspanel'].includes(f.type) ||
  isServicePoint(f);
const dot = (p: Point, a: Point): number => p.x * a.x + p.y * a.y;
export function polygonForFurniture(
  f: Pick<Furniture, 'cx' | 'cy' | 'w' | 'd' | 'rot'>,
  expansion: number = 0,
): Point[] {
  const w = Math.max(0, Number(f.w) || 0) / 2 + expansion,
    h = Math.max(0, Number(f.d) || 0) / 2 + expansion;
  const a = ((Number(f.rot) || 0) * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  return [
    [-w, -h],
    [w, -h],
    [w, h],
    [-w, h],
  ].map(([x, y]) => ({
    x: (Number(f.cx) || 0) + x * c - y * s,
    y: (Number(f.cy) || 0) + x * s + y * c,
  }));
}
export function polygonForWall(w: PlanWall): Point[] {
  if (Array.isArray(w))
    return [
      { x: w[0], y: w[1] },
      { x: w[2], y: w[1] },
      { x: w[2], y: w[3] },
      { x: w[0], y: w[3] },
    ];
  const a = w.start,
    b = w.end,
    t = (Number(w.thickness) || 180) / 2,
    L = Math.hypot(b.x - a.x, b.y - a.y);
  if (L < EPS) return [];
  const nx = (-(b.y - a.y) / L) * t,
    ny = ((b.x - a.x) / L) * t;
  return [
    { x: a.x + nx, y: a.y + ny },
    { x: b.x + nx, y: b.y + ny },
    { x: b.x - nx, y: b.y - ny },
    { x: a.x - nx, y: a.y - ny },
  ];
}
export function overlapSAT(a: Point[], b: Point[]): boolean {
  if (a.length < 3 || b.length < 3) return false;
  for (const poly of [a, b])
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i],
        q = poly[(i + 1) % poly.length],
        axis = { x: -(q.y - p.y), y: q.x - p.x };
      const aa = a.map((v) => dot(v, axis)),
        bb = b.map((v) => dot(v, axis));
      if (Math.max(...aa) <= Math.min(...bb) + EPS || Math.max(...bb) <= Math.min(...aa) + EPS)
        return false;
    }
  return true;
}
function pointSegmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
export function polygonDistance(a: Point[], b: Point[]): number {
  if (overlapSAT(a, b)) return 0;
  let best = Infinity;
  for (const [p, q] of [
    [a, b],
    [b, a],
  ])
    for (const pt of p)
      for (let i = 0; i < q.length; i++)
        best = Math.min(best, pointSegmentDistance(pt, q[i], q[(i + 1) % q.length]));
  return best;
}
function clipSegment(
  p: Point,
  q: Point,
  poly: Point[],
  margin: number = 0,
): [number, number] | null {
  const area = poly.reduce((sum, a, i) => {
    const b = poly[(i + 1) % poly.length];
    return sum + a.x * b.y - b.x * a.y;
  }, 0);
  const sign = area >= 0 ? 1 : -1;
  let t0 = 0,
    t1 = 1;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length],
      ex = b.x - a.x,
      ey = b.y - a.y;
    const length = Math.hypot(ex, ey) || 1;
    const c0 = (sign * (ex * (p.y - a.y) - ey * (p.x - a.x))) / length - margin,
      c1 = (sign * (ex * (q.y - p.y) - ey * (q.x - p.x))) / length;
    if (Math.abs(c1) < EPS) {
      if (c0 < -EPS) return null;
      continue;
    }
    const t = -c0 / c1;
    if (c1 > 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return null;
  }
  return [t0, t1];
}
function closestPoints(a: Point[], b: Point[]): [Point, Point] | null {
  if (overlapSAT(a, b)) return null;
  let best: { d: number; pair: [Point, Point] | null } = { d: Infinity, pair: null };
  const consider = (pts: Point[], segs: Point[], swap: boolean): void => {
    for (const p of pts)
      for (let i = 0; i < segs.length; i++) {
        const u = segs[i],
          v = segs[(i + 1) % segs.length],
          dx = v.x - u.x,
          dy = v.y - u.y,
          l = dx * dx + dy * dy;
        const t = l ? Math.max(0, Math.min(1, ((p.x - u.x) * dx + (p.y - u.y) * dy) / l)) : 0;
        const c = { x: u.x + t * dx, y: u.y + t * dy },
          d = Math.hypot(p.x - c.x, p.y - c.y);
        if (d < best.d) best = { d, pair: swap ? [c, p] : [p, c] };
      }
  };
  consider(a, b, false);
  consider(b, a, true);
  return best.pair;
}
export function separatedByWall(
  a: Point[],
  b: Point[],
  walls: PlanWall[] = [],
  openings: CollisionItem[] = [],
): boolean {
  const pair = closestPoints(a, b);
  if (!pair) return false;
  const [p, q] = pair;
  const at = (t: number): Point => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
  const doors = openings.filter(isDoorOpening).map((o) => polygonForFurniture(o, 20));
  const throughDoor = (u: Point, v: Point): boolean =>
    doors.some((d) => clipSegment(u, u, d) && clipSegment(v, v, d));
  return walls.some((w) => {
    if (w?.demolished) return false;
    const wall = polygonForWall(w);
    if (wall.length < 3) return false;
    const range = clipSegment(p, q, wall, 1);
    if (!range) return false;
    return !throughDoor(at(range[0]), at(range[1]));
  });
}
export function sideBySideUnits(a: CollisionItem, b: CollisionItem): boolean {
  if (!SIDE_BY_SIDE_UNITS.has(a.type) || !SIDE_BY_SIDE_UNITS.has(b.type)) return false;
  if (!furnitureSharesHeight(a, b)) return false;
  const turn = ((((Number(a.rot) || 0) - (Number(b.rot) || 0)) % 180) + 180) % 180;
  if (Math.min(turn, 180 - turn) > 0.5) return false;
  const angle = ((Number(a.rot) || 0) * Math.PI) / 180,
    c = Math.cos(angle),
    s = Math.sin(angle);
  const dx = b.cx - a.cx,
    dy = b.cy - a.cy;
  const along = dx * c + dy * s,
    across = -dx * s + dy * c;
  const gap = Math.abs(along) - (Number(a.w) + Number(b.w)) / 2;
  const shared = (Number(a.d) + Number(b.d)) / 2 - Math.abs(across);
  return gap > -EPS && gap <= RUN_JOINT_MM && shared >= Math.min(a.d, b.d) / 2;
}
export function seatAtTable(a: CollisionItem, b: CollisionItem): boolean {
  return (
    (SEAT_TYPES.has(a.type) && TABLE_TYPES.has(b.type)) ||
    (TABLE_TYPES.has(a.type) && SEAT_TYPES.has(b.type))
  );
}
export function sameRun(
  a: CollisionItem,
  b: CollisionItem,
  furniture: CollisionItem[] = [],
): boolean {
  if (sideBySideUnits(a, b)) return true;
  const seen = new Set([a.id]),
    queue: CollisionItem[] = [a];
  while (queue.length) {
    const current = queue.shift()!;
    for (const other of furniture) {
      if (seen.has(other.id) || !sideBySideUnits(current, other)) continue;
      if (other.id === b.id) return true;
      seen.add(other.id);
      queue.push(other);
    }
  }
  return false;
}
export function furnitureVerticalRange(f: CollisionItem): [number, number] {
  const bottom = Number.isFinite(f.elev) ? (f.elev as number) : 0;
  const known = Number.isFinite(f.h) || Object.hasOwn(heightDefaults, f.type);
  return [bottom, known ? bottom + furnitureHeight(f) : Infinity];
}
export function furnitureSharesHeight(a: CollisionItem, b: CollisionItem): boolean {
  const [a0, a1] = furnitureVerticalRange(a),
    [b0, b1] = furnitureVerticalRange(b);
  return Math.min(a1, b1) - Math.max(a0, b0) > EPS;
}
export function checkFurnitureCollision(
  f: CollisionItem,
  furniture: CollisionItem[] = [],
  walls: PlanWall[] = [],
  options: { clearance?: number } = {},
): CollisionResult[] {
  if (!f || excludedFurniture(f)) return [];
  const gap = Math.max(0, Number(options.clearance ?? f.smart?.clearance ?? 600));
  const footprint = polygonForFurniture(f),
    openings = furniture.filter(isDoorOpening),
    result: CollisionResult[] = [];
  for (const other of furniture) {
    if (other.id === f.id || excludedFurniture(other) || !furnitureSharesHeight(f, other)) continue;
    const target = polygonForFurniture(other),
      overlap = overlapSAT(footprint, target);
    const distance = overlap ? 0 : polygonDistance(footprint, target);
    const needed = isStair(f) || isStair(other) ? 0 : gap;
    if (
      overlap ||
      (distance < needed - EPS &&
        !separatedByWall(footprint, target, walls, openings) &&
        !sameRun(f, other, furniture) &&
        !seatAtTable(f, other))
    )
      result.push({
        type: 'furniture',
        severity: overlap ? 'collision' : 'clearance',
        otherId: other.id,
        distance,
        required: needed,
        polygon: target,
      });
  }
  walls.forEach((w, index) => {
    if (w?.demolished) return;
    const target = polygonForWall(w);
    if (!target.length) return;
    const overlap = overlapSAT(footprint, target),
      distance = overlap ? 0 : polygonDistance(footprint, target);

    if (overlap)
      result.push({
        type: 'wall',
        severity: 'collision',
        wallId: w.id ?? index,
        distance: 0,
        required: 0,
        polygon: target,
      });
  });
  return result;
}
