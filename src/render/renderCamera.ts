import { furnitureHeight } from '../models/furnitureSpec.ts';
import type { Furniture, Pair, Point, Polygon } from '../types/project.ts';

export type ViewKind = 'corner' | 'doorway' | 'centre';
export type ViewCandidate = {
  kind: ViewKind;
  score: number;
  position: Pair;
  target: Pair;
  eyeMm: number;
  hfovDeg: number;
  vfovDeg: number;
};
export type FrameItem = Furniture & { tall: boolean; flat: boolean; corners: Point[] };
export type FrameOptions = { aspect?: number; eyeMm?: number };
export type RoomViewOptions = { reach?: number; step?: number };
export type RoomShape = { poly?: Polygon; polygon?: Polygon | Point[] };
type FootprintItem = Pick<Furniture, 'cx' | 'cy' | 'w' | 'd' | 'rot'>;
type Item = Pick<Furniture, 'type'>;
type HeightItem = Pick<Furniture, 'type' | 'h' | 'representationId'>;
type Candidate = { kind: ViewKind; origin: Point; preferred?: number };
type ViewContext = {
  polygon: readonly Point[];
  items: FrameItem[];
  windows: Furniture[];
  hfov: number;
  diagonal: number;
  preferred?: number;
  depthNeeded: number;
  doors: Furniture[];
  hero: FrameItem | null;
};

export const eyeHeightMm = 1350;
const wallInset = 420;
const maxInset = 1900;
const obstacleMargin = 300;
const blockingHeight = 900;
const flatHeight = 150;
const foregroundReach = 1250;
const yawStep = 5;
const minDepth = 1400;
const minSpacing = 700;

export const toRad = (deg: number): number => (deg * Math.PI) / 180;
const toDeg = (rad: number): number => (rad * 180) / Math.PI;
export const point = (value: Pair | Point): Point =>
  Array.isArray(value) ? { x: value[0], y: value[1] } : value;

export function inside(p: Point, polygon: readonly Point[]): boolean {
  let result = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i],
      b = polygon[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x)
      result = !result;
  }
  return result;
}

export function edgeDistance(p: Point, polygon: readonly Point[]): number {
  let best = Infinity;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i],
      b = polygon[(i + 1) % polygon.length],
      dx = b.x - a.x,
      dy = b.y - a.y,
      l = dx * dx + dy * dy,
      t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
    best = Math.min(best, Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy));
  }
  return best;
}

export function rayDepth(origin: Point, yaw: number, polygon: readonly Point[]): number {
  const dx = Math.cos(yaw),
    dy = Math.sin(yaw);
  let best = Infinity;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i],
      b = polygon[(i + 1) % polygon.length],
      ex = b.x - a.x,
      ey = b.y - a.y,
      det = dx * -ey - dy * -ex;
    if (Math.abs(det) < 1e-9) continue;
    const ox = a.x - origin.x,
      oy = a.y - origin.y,
      t = (ox * -ey - oy * -ex) / det,
      u = (dx * oy - dy * ox) / det;
    if (t > 1 && u >= 0 && u <= 1) best = Math.min(best, t);
  }
  return best;
}

export function footprint(item: FootprintItem, margin: number): Point[] {
  const w = Math.max(0, Number(item.w) || 0) / 2 + margin,
    d = Math.max(0, Number(item.d) || 0) / 2 + margin,
    a = toRad(Number(item.rot) || 0),
    c = Math.cos(a),
    s = Math.sin(a);
  return [
    [-w, -d],
    [w, -d],
    [w, d],
    [-w, d],
  ].map(([x, y]) => ({ x: item.cx + x * c - y * s, y: item.cy + x * s + y * c }));
}

export const isOpening = (item: Item): boolean =>
  /^(door|window|win)/.test(String(item.type || ''));
export const isWindow = (item: Item): boolean => /^(window|win)/.test(String(item.type || ''));
export const isDoor = (item: Item): boolean => String(item.type || '').startsWith('door');
export const heightOf = (item: HeightItem): number => {
  try {
    return Number(item.h) || furnitureHeight(item) || 0;
  } catch {
    return Number(item.h) || 0;
  }
};

export function horizontalFov(polygon: readonly Point[]): number {
  const xs = polygon.map((p) => p.x),
    ys = polygon.map((p) => p.y),
    short = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  return short < 1900 ? 96 : short < 2700 ? 86 : short < 3600 ? 76 : 70;
}

export const verticalFov = (hfov: number, aspect: number): number =>
  toDeg(2 * Math.atan(Math.tan(toRad(hfov) / 2) / aspect));

function angleBetween(yaw: number, x: number, y: number, origin: Point): number {
  const angle = Math.atan2(y - origin.y, x - origin.x) - yaw;
  return Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));
}

function scoreView(origin: Point, yaw: number, context: ViewContext): number {
  const { polygon, items, windows, hfov, diagonal, preferred, depthNeeded } = context,
    half = toRad(hfov) / 2,
    depth = rayDepth(origin, yaw, polygon);
  if (!Number.isFinite(depth) || depth < depthNeeded) return -Infinity;
  let score = (2.2 * Math.min(depth, diagonal)) / diagonal;
  const corners = polygon.filter((p) => angleBetween(yaw, p.x, p.y, origin) < half * 0.95).length;
  score += (0.9 * corners) / polygon.length;
  for (const item of items) {
    const corners = item.corners.filter(
      (corner) => angleBetween(yaw, corner.x, corner.y, origin) < half,
    );
    const centred = angleBetween(yaw, item.cx, item.cy, origin) < half * 0.92;
    if (!centred && !corners.length) continue;
    const near = Math.min(
      ...corners.map((corner) => Math.hypot(corner.x - origin.x, corner.y - origin.y)),
      Math.hypot(item.cx - origin.x, item.cy - origin.y),
    );
    if (!item.flat && near < foregroundReach) {
      const angles = item.corners.map((corner) => {
        const angle = Math.atan2(corner.y - origin.y, corner.x - origin.x) - yaw;
        return Math.max(-half, Math.min(half, Math.atan2(Math.sin(angle), Math.cos(angle))));
      });
      const cover = (Math.max(...angles) - Math.min(...angles)) / (2 * half);
      score -= (item.tall ? 7 : 3.5) * cover + (item.tall ? 0.6 : 0.3);
      continue;
    }
    if (!centred) continue;
    const area = Math.min(3, Math.max(0.12, (item.w * item.d) / 1e6));
    score += 0.35 * Math.sqrt(area);
  }
  for (const window of windows)
    if (angleBetween(yaw, window.cx, window.cy, origin) < half * 0.9) score += 0.45;
  for (const door of context.doors)
    if (
      angleBetween(yaw, door.cx, door.cy, origin) < half * 0.45 &&
      Math.hypot(door.cx - origin.x, door.cy - origin.y) < 2600
    )
      score -= 1.1;
  const hero = context.hero;
  if (hero) {
    const distance = Math.hypot(hero.cx - origin.x, hero.cy - origin.y),
      framed =
        hero.corners.filter((corner) => angleBetween(yaw, corner.x, corner.y, origin) < half)
          .length / hero.corners.length;
    if (angleBetween(yaw, hero.cx, hero.cy, origin) < half * 0.85)
      score += (0.4 + framed * 1.1) * (distance > 1200 ? 1 : 0.6);
  }
  if (preferred !== undefined) score += 0.4 * Math.cos(yaw - preferred);
  return score;
}

function clear(
  p: Point,
  polygon: readonly Point[],
  obstacles: Point[][],
  edge: number = wallInset * 0.6,
): boolean {
  return (
    inside(p, polygon) &&
    edgeDistance(p, polygon) >= edge &&
    obstacles.every((shape) => !inside(p, shape))
  );
}

function cornerCandidates(polygon: readonly Point[], obstacles: Point[][]): Candidate[] {
  const found: Candidate[] = [];
  for (let i = 0; i < polygon.length; i++) {
    const v = polygon[i],
      prev = polygon[(i - 1 + polygon.length) % polygon.length],
      next = polygon[(i + 1) % polygon.length],
      a = { x: prev.x - v.x, y: prev.y - v.y },
      b = { x: next.x - v.x, y: next.y - v.y },
      la = Math.hypot(a.x, a.y),
      lb = Math.hypot(b.x, b.y);
    if (la < 600 || lb < 600) continue;
    const ua = { x: a.x / la, y: a.y / la },
      ub = { x: b.x / lb, y: b.y / lb },
      sum = { x: ua.x + ub.x, y: ua.y + ub.y },
      ls = Math.hypot(sum.x, sum.y);
    if (ls < 1e-6) continue;
    const bisector = { x: sum.x / ls, y: sum.y / ls },
      interior = Math.acos(Math.max(-1, Math.min(1, ua.x * ub.x + ua.y * ub.y)));
    if (!inside({ x: v.x + bisector.x * 20, y: v.y + bisector.y * 20 }, polygon)) continue;
    const start = Math.min(maxInset, wallInset / Math.max(0.2, Math.sin(interior / 2)));
    for (let reach = start; reach <= maxInset; reach += 300) {
      const p = { x: v.x + bisector.x * reach, y: v.y + bisector.y * reach };
      if (!clear(p, polygon, obstacles)) continue;
      found.push({ kind: 'corner', origin: p, preferred: Math.atan2(bisector.y, bisector.x) });
      break;
    }
  }
  return found;
}

function doorwayCandidates(
  polygon: readonly Point[],
  doors: readonly Furniture[],
  obstacles: Point[][],
): Candidate[] {
  const found: Candidate[] = [];
  for (const door of doors) {
    if (edgeDistance({ x: door.cx, y: door.cy }, polygon) > 450) continue;
    const a = toRad(Number(door.rot) || 0),
      normal = { x: -Math.sin(a), y: Math.cos(a) };
    for (const sign of [1, -1])
      for (const reach of [220, 480, 780, 1080]) {
        const p = {
          x: door.cx + normal.x * sign * reach,
          y: door.cy + normal.y * sign * reach,
        };
        if (!clear(p, polygon, obstacles, Math.min(reach - 60, wallInset * 0.6))) continue;
        found.push({
          kind: 'doorway',
          origin: p,
          preferred: Math.atan2(normal.y * sign, normal.x * sign),
        });
        break;
      }
  }
  return found;
}

function centroid(polygon: readonly Point[]): Point {
  let x = 0,
    y = 0;
  for (const p of polygon) {
    x += p.x;
    y += p.y;
  }
  return { x: x / polygon.length, y: y / polygon.length };
}

export function frameRoom(
  room: RoomShape | null | undefined,
  furniture: readonly Furniture[] = [],
  { aspect = 4 / 3, eyeMm = eyeHeightMm }: FrameOptions = {},
): ViewCandidate[] {
  const polygon = (room?.poly || room?.polygon || []).map(point);
  if (polygon.length < 3) return [];
  const inRoom = furniture.filter(
    (item) => Number.isFinite(item?.cx) && Number.isFinite(item?.cy) && item.w > 0 && item.d > 0,
  );
  const items = inRoom
    .filter((item) => !isOpening(item) && inside({ x: item.cx, y: item.cy }, polygon))
    .map((item) => {
      const height = heightOf(item);
      return {
        ...item,
        tall: height > blockingHeight,
        flat: height < flatHeight || /^(rug|carpet|flooring)/.test(String(item.type || '')),
        corners: footprint(item, 0),
      };
    });
  const obstacles = items
    .filter((item) => !item.flat)
    .map((item) => footprint(item, obstacleMargin));
  const windows = inRoom.filter(
    (item) => isWindow(item) && edgeDistance({ x: item.cx, y: item.cy }, polygon) < 450,
  );
  const doors = inRoom.filter(
    (item) => isDoor(item) && edgeDistance({ x: item.cx, y: item.cy }, polygon) < 450,
  );
  const hero = items
    .filter((item) => !item.flat)
    .reduce(
      (best, item) => (!best || item.w * item.d > best.w * best.d ? item : best),
      null as FrameItem | null,
    );
  const xs = polygon.map((p) => p.x),
    ys = polygon.map((p) => p.y),
    diagonal = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)),
    hfov = horizontalFov(polygon),
    vfov = verticalFov(hfov, aspect);
  const candidates: Candidate[] = [
    ...cornerCandidates(polygon, obstacles),
    ...doorwayCandidates(polygon, doors, obstacles),
  ];
  if (!candidates.length) {
    const centre = centroid(polygon);
    if (inside(centre, polygon)) candidates.push({ kind: 'centre', origin: centre });
  }
  const views: ViewCandidate[] = [];
  for (const candidate of candidates) {
    const context = {
      polygon,
      items,
      windows,
      hfov,
      diagonal,
      preferred: candidate.preferred,
      depthNeeded: Math.min(minDepth, diagonal * 0.5),
      doors,
      hero,
    };
    let best: { yaw: number; score: number } | null = null;
    for (let deg = 0; deg < 360; deg += yawStep) {
      const yaw = toRad(deg),
        score = scoreView(candidate.origin, yaw, context);
      if (score > (best?.score ?? -Infinity)) best = { yaw, score };
    }
    if (!best || !Number.isFinite(best.score)) continue;
    const depth = rayDepth(candidate.origin, best.yaw, polygon),
      reach = Math.min(depth, diagonal) * 0.6;
    views.push({
      kind: candidate.kind,
      score: Math.round(best.score * 1000) / 1000,
      position: [Math.round(candidate.origin.x), Math.round(candidate.origin.y)],
      target: [
        Math.round(candidate.origin.x + Math.cos(best.yaw) * reach),
        Math.round(candidate.origin.y + Math.sin(best.yaw) * reach),
      ],
      eyeMm,
      hfovDeg: hfov,
      vfovDeg: Math.round(vfov * 10) / 10,
    });
  }
  views.sort((a, b) => b.score - a.score);
  const distinct: ViewCandidate[] = [];
  for (const view of views)
    if (
      distinct.every(
        (kept) =>
          Math.hypot(kept.position[0] - view.position[0], kept.position[1] - view.position[1]) >=
          minSpacing,
      )
    )
      distinct.push(view);
  return distinct;
}

export function pickView<T>(views: readonly T[], angle: number = 0): T | null {
  if (!views.length) return null;
  return views[((angle % views.length) + views.length) % views.length];
}

export function roomInView<R extends { poly?: Polygon }>(
  rooms: readonly R[],
  origin: Point,
  yawDeg: number,
  { reach = 20000, step = 100 }: RoomViewOptions = {},
): R | null {
  const shapes = rooms.map((room) => ({ room, polygon: (room.poly || []).map(point) }));
  const containing = (p: Point): R | undefined =>
    shapes.find((shape) => shape.polygon.length >= 3 && inside(p, shape.polygon))?.room;
  const here = containing(origin);
  if (here) return here;
  const yaw = toRad(yawDeg);
  for (let d = step; d <= reach; d += step) {
    const found = containing({ x: origin.x + Math.cos(yaw) * d, y: origin.y + Math.sin(yaw) * d });
    if (found) return found;
  }
  return null;
}

export function normalizeYaw(deg: number): number {
  return Math.round((((deg % 360) + 360) % 360) * 10) / 10;
}
