import { polylabel, pointInPolygon } from '../editor/planAnnotations.ts';
import type {
  Furniture,
  LegacyDoor,
  LegacyWall,
  Pair,
  Point,
  Polygon,
  Room,
  Wall,
} from '../types/project.ts';

export type Vec3 = number[];
export type CameraPoint = { x: number; y: number; h: number };
export type PlanBounds = { minX: number; minY: number; maxX: number; maxY: number };
export type Frame = { target: CameraPoint; position: CameraPoint; distance: number };
export type TopFrame = { target: CameraPoint; position: CameraPoint; height: number };
export type PlanView = { s: number; x0: number; y0: number };
export type CameraPoseSource = 'last' | 'door' | 'room' | 'walls';
export type CameraPose = { x: number; y: number; heading: Point; source: CameraPoseSource };
export type WalkRoom = Pick<Room, 'id' | 'poly'> & { counted?: boolean };
export type WallLike = Pick<Wall, 'start' | 'end' | 'thickness'>;
export type FurnitureLike = Pick<Furniture, 'type' | 'cx' | 'cy' | 'rot' | 'w' | 'd'>;
export type PlanBoundsInput = {
  rooms?: readonly Pick<Room, 'poly'>[];
  walls?: readonly LegacyWall[];
  angledWalls?: readonly WallLike[];
};
export type WalkStartInput = {
  rooms?: readonly WalkRoom[];
  walls?: readonly LegacyWall[];
  angledWalls?: readonly WallLike[];
  furniture?: readonly FurnitureLike[];
  doors?: readonly LegacyDoor[];
  focusRoomId?: string | null;
  lastWalk?: Pick<CameraPose, 'x' | 'y' | 'heading'> | null;
};
export type IsoFrameOptions = {
  aspect?: number;
  fovDeg?: number;
  ceilingMm?: number;
  margin?: number;
  points?: readonly Vec3[] | null;
};
export type TopFrameOptions = {
  aspect?: number;
  fovDeg?: number;
  ceilingMm?: number;
  margin?: number;
};
export type PlanViewOptions = { width: number; height: number; fill?: number };
type FitOptions = { target: Vec3; dir: Vec3; aspect: number; fovDeg: number; margin: number };
type ScreenOptions = { target: Vec3; dir: Vec3; distance: number; aspect: number; fovDeg: number };
type Obstacle =
  | { kind: 'box'; x0: number; y0: number; x1: number; y1: number }
  | { kind: 'seg'; a: Point; b: Point; half: number }
  | { kind: 'obb'; cx: number; cy: number; rot: number; w: number; d: number };
type DoorEntry = { x: number; y: number; depth: number; axes: Point[] };
type ClearFn = (p: Point, clearance: number) => boolean;

const CLEARANCE_MM = 300;
const ENTRY_CLEARANCE_MM = 250;
const ENTRY_STEP_MM = 350;
const POLE_GRID_MM = 150;
const RAY_STEP = Math.PI / 36;
const RAY_LENGTH_MM = 30000;
const MIN_TOP_HEIGHT_MM = 4000;
const WALL_HEIGHT_MM = 2800;
const ISO_DIRECTION = [0.3, 0.82, 0.49];

export function planBounds({
  rooms = [],
  walls = [],
  angledWalls = [],
}: PlanBoundsInput = {}): PlanBounds | null {
  const points = [
    ...rooms.flatMap((room) => room.poly || []),
    ...walls.flatMap((w): Pair[] => [
      [w[0], w[1]],
      [w[2], w[3]],
    ]),
    ...angledWalls
      .filter((w) => w.start && w.end)
      .flatMap((w): Pair[] => [
        [w.start.x, w.start.y],
        [w.end.x, w.end.y],
      ]),
  ];
  if (!points.length) return null;
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  return {
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys),
  };
}

function boxCorners(bounds: PlanBounds, ceilingMm: number): Vec3[] {
  const corners: Vec3[] = [];
  for (const h of [0, ceilingMm])
    for (const x of [bounds.minX, bounds.maxX])
      for (const y of [bounds.minY, bounds.maxY]) corners.push([x, h, y]);
  return corners;
}

const unit = (v: Vec3): Vec3 => {
  const length = Math.hypot(...v);
  return v.map((c) => c / length);
};
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

function fitDistance(
  points: readonly Vec3[],
  { target, dir, aspect, fovDeg, margin }: FitOptions,
): number {
  const forward = unit(dir.map((c) => -c)),
    right = unit(cross(forward, [0, 1, 0])),
    up = cross(right, forward),
    tanV = Math.tan((fovDeg * Math.PI) / 360),
    tanH = tanV * aspect,
    limit = 1 / margin;
  const fits = (distance: number): boolean => {
    const eye = target.map((c, i) => c - forward[i] * distance);
    return points.every((p) => {
      const v = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]],
        depth = dot(v, forward);
      return (
        depth > 0 &&
        Math.abs(dot(v, right)) / (depth * tanH) <= limit &&
        Math.abs(dot(v, up)) / (depth * tanV) <= limit
      );
    });
  };
  let low = 1,
    high = 1e6;
  if (!fits(high)) return high;
  for (let i = 0; i < 60; i++) {
    const middle = (low + high) / 2;
    if (fits(middle)) high = middle;
    else low = middle;
  }
  return high;
}

function screenCentre(
  points: readonly Vec3[],
  { target, dir, distance, aspect, fovDeg }: ScreenOptions,
): Vec3 {
  const forward = unit(dir.map((c) => -c)),
    right = unit(cross(forward, [0, 1, 0])),
    up = cross(right, forward),
    tanV = Math.tan((fovDeg * Math.PI) / 360),
    tanH = tanV * aspect,
    eye = target.map((c, i) => c - forward[i] * distance);
  let minU = Infinity,
    maxU = -Infinity,
    minW = Infinity,
    maxW = -Infinity;
  for (const p of points) {
    const v = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]],
      depth = dot(v, forward);
    if (depth <= 0) continue;
    const u = dot(v, right) / (depth * tanH),
      w = dot(v, up) / (depth * tanV);
    minU = Math.min(minU, u);
    maxU = Math.max(maxU, u);
    minW = Math.min(minW, w);
    maxW = Math.max(maxW, w);
  }
  const cu = (minU + maxU) / 2,
    cw = (minW + maxW) / 2;
  if (!Number.isFinite(cu) || !Number.isFinite(cw)) return target;
  return target.map((c, i) => c + right[i] * cu * tanH * distance + up[i] * cw * tanV * distance);
}

export function isoFrame(
  bounds: PlanBounds,
  {
    aspect = 1,
    fovDeg = 45,
    ceilingMm = WALL_HEIGHT_MM,
    margin = 1.08,
    points = null,
  }: IsoFrameOptions = {},
): Frame {
  const dir = unit(ISO_DIRECTION),
    corners = points?.length ? points : null;
  const fit = (target: Vec3): number =>
    fitDistance(corners || boxCorners(bounds, ceilingMm), {
      target,
      dir,
      aspect,
      fovDeg,
      margin,
    });
  let target = [(bounds.minX + bounds.maxX) / 2, 0, (bounds.minY + bounds.maxY) / 2];
  if (corners)
    for (let pass = 0; pass < 4; pass++) {
      const distance = fit(target);
      target = screenCentre(corners, { target, dir, distance, aspect, fovDeg });
    }
  const distance = fit(target);
  return {
    target: { x: target[0], y: target[2], h: target[1] },
    position: {
      x: target[0] + dir[0] * distance,
      y: target[2] + dir[2] * distance,
      h: target[1] + dir[1] * distance,
    },
    distance,
  };
}

export function topFrame(
  bounds: PlanBounds,
  { aspect = 1, fovDeg = 45, ceilingMm = WALL_HEIGHT_MM, margin = 1.08 }: TopFrameOptions = {},
): TopFrame {
  const cx = (bounds.minX + bounds.maxX) / 2,
    cy = (bounds.minY + bounds.maxY) / 2,
    height = Math.max(
      MIN_TOP_HEIGHT_MM,
      fitDistance(boxCorners(bounds, ceilingMm), {
        target: [cx, 0, cy],
        dir: [0, 1, 1e-4],
        aspect,
        fovDeg,
        margin,
      }),
    );
  return { target: { x: cx, y: cy, h: 0 }, position: { x: cx, y: cy + 1, h: height }, height };
}

export function planViewFor(
  bounds: PlanBounds,
  { width, height, fill = 0.9 }: PlanViewOptions = {} as PlanViewOptions,
): PlanView {
  const spanX = Math.max(1, bounds.maxX - bounds.minX),
    spanY = Math.max(1, bounds.maxY - bounds.minY);
  const s = Math.min((width * fill) / spanX, (height * fill) / spanY);
  const cx = (bounds.minX + bounds.maxX) / 2,
    cy = (bounds.minY + bounds.maxY) / 2;
  return { s, x0: cx - width / (2 * s), y0: cy - height / (2 * s) };
}

function distancePointBox(
  px: number,
  py: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): number {
  return Math.hypot(Math.max(x0 - px, 0, px - x1), Math.max(y0 - py, 0, py - y1));
}

function distancePointSegment(px: number, py: number, a: Point, b: Point): number {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    lengthSq = dx * dx + dy * dy || 1,
    t = Math.min(1, Math.max(0, ((px - a.x) * dx + (py - a.y) * dy) / lengthSq));
  return Math.hypot(px - a.x - t * dx, py - a.y - t * dy);
}

function obbLocal(
  item: { cx: number; cy: number; rot: number },
  px: number,
  py: number,
): { u: number; v: number; cos: number; sin: number } {
  const angle = ((item.rot || 0) * Math.PI) / 180,
    ux = px - item.cx,
    uy = py - item.cy;
  return {
    u: ux * Math.cos(angle) + uy * Math.sin(angle),
    v: -ux * Math.sin(angle) + uy * Math.cos(angle),
    cos: Math.cos(angle),
    sin: Math.sin(angle),
  };
}

function isObstacle(item: Pick<Furniture, 'type' | 'cx' | 'cy'>): boolean {
  const type = String(item.type || '');
  return (
    !/^(door|window|win|rug)/.test(type) && Number.isFinite(item.cx) && Number.isFinite(item.cy)
  );
}

function buildObstacles({
  walls,
  angledWalls,
  furniture,
}: {
  walls: readonly LegacyWall[];
  angledWalls: readonly WallLike[];
  furniture: readonly FurnitureLike[];
}): Obstacle[] {
  const list: Obstacle[] = [];
  for (const w of walls)
    list.push({
      kind: 'box',
      x0: Math.min(w[0], w[2]),
      y0: Math.min(w[1], w[3]),
      x1: Math.max(w[0], w[2]),
      y1: Math.max(w[1], w[3]),
    });
  for (const w of angledWalls)
    if (w.start && w.end)
      list.push({ kind: 'seg', a: w.start, b: w.end, half: (w.thickness || 180) / 2 });
  for (const item of furniture.filter(isObstacle))
    list.push({
      kind: 'obb',
      cx: item.cx,
      cy: item.cy,
      rot: item.rot || 0,
      w: item.w || 0,
      d: item.d || 0,
    });
  return list;
}

function distanceTo(obstacle: Obstacle, px: number, py: number): number {
  if (obstacle.kind === 'box')
    return distancePointBox(px, py, obstacle.x0, obstacle.y0, obstacle.x1, obstacle.y1);
  if (obstacle.kind === 'seg')
    return Math.max(0, distancePointSegment(px, py, obstacle.a, obstacle.b) - obstacle.half);
  const local = obbLocal(obstacle, px, py);
  return distancePointBox(
    local.u,
    local.v,
    -obstacle.w / 2,
    -obstacle.d / 2,
    obstacle.w / 2,
    obstacle.d / 2,
  );
}

function rayHit(obstacle: Obstacle, px: number, py: number, dx: number, dy: number): number {
  if (obstacle.kind === 'seg') {
    const ex = obstacle.b.x - obstacle.a.x,
      ey = obstacle.b.y - obstacle.a.y,
      denom = dx * ey - dy * ex;
    if (Math.abs(denom) < 1e-9) return Infinity;
    const ax = obstacle.a.x - px,
      ay = obstacle.a.y - py,
      t = (ax * ey - ay * ex) / denom,
      s = (ax * dy - ay * dx) / denom;
    return t >= 0 && s >= 0 && s <= 1 ? Math.max(0, t - obstacle.half) : Infinity;
  }
  if (obstacle.kind === 'box')
    return slabHit(px, py, dx, dy, obstacle.x0, obstacle.y0, obstacle.x1, obstacle.y1);
  const local = obbLocal(obstacle, px, py),
    ldx = dx * local.cos + dy * local.sin,
    ldy = -dx * local.sin + dy * local.cos;
  return slabHit(
    local.u,
    local.v,
    ldx,
    ldy,
    -obstacle.w / 2,
    -obstacle.d / 2,
    obstacle.w / 2,
    obstacle.d / 2,
  );
}

function slabHit(
  px: number,
  py: number,
  dx: number,
  dy: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): number {
  let tMin = 0,
    tMax = Infinity;
  for (const [p, d, lo, hi] of [
    [px, dx, x0, x1],
    [py, dy, y0, y1],
  ]) {
    if (Math.abs(d) < 1e-12) {
      if (p < lo || p > hi) return Infinity;
      continue;
    }
    let t1 = (lo - p) / d,
      t2 = (hi - p) / d;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return Infinity;
  }
  return tMin;
}

function polygonArea(poly: Polygon): number {
  return Math.abs(
    poly.reduce((sum, [x, y], i) => {
      const [nx, ny] = poly[(i + 1) % poly.length];
      return sum + x * ny - nx * y;
    }, 0) / 2,
  );
}

function rayToPolygon(px: number, py: number, dx: number, dy: number, poly: Polygon): number {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i],
      [bx, by] = poly[(i + 1) % poly.length];
    const hit = rayHit(
      { kind: 'seg', a: { x: ax, y: ay }, b: { x: bx, y: by }, half: 0 },
      px,
      py,
      dx,
      dy,
    );
    if (hit < best) best = hit;
  }
  return best;
}

export function walkStart({
  rooms = [],
  walls = [],
  angledWalls = [],
  furniture = [],
  doors = [],
  focusRoomId = null,
  lastWalk = null,
}: WalkStartInput = {}): CameraPose | null {
  const counted = rooms.filter((room) => room.counted !== false && room.poly?.length >= 3);
  const candidates = counted.length ? counted : rooms.filter((room) => room.poly?.length >= 3);
  const obstacles = buildObstacles({ walls, angledWalls, furniture });
  const roomAt = (p: Point): WalkRoom | null =>
    counted.find((room) => pointInPolygon(p.x, p.y, room.poly)) || null;
  const clear: ClearFn = (p, clearance) =>
    !!roomAt(p) && obstacles.every((obstacle) => distanceTo(obstacle, p.x, p.y) >= clearance);
  const focus = focusRoomId ? rooms.find((room) => room.id === focusRoomId) || null : null;

  if (lastWalk && clear(lastWalk, CLEARANCE_MM)) {
    const room = roomAt(lastWalk);
    if (!focus || room?.id === focus.id)
      return { x: lastWalk.x, y: lastWalk.y, heading: normalise(lastWalk.heading), source: 'last' };
  }

  const entries = doorEntries(furniture, doors);
  const fromDoor = (scope: WalkRoom | null): CameraPose | null => {
    for (const entry of entries) {
      const inScope = (candidate: Point): boolean => !scope || roomAt(candidate)?.id === scope.id;
      for (const axis of entry.axes) {
        const p = {
          x: entry.x + axis.x * (entry.depth / 2 + ENTRY_STEP_MM),
          y: entry.y + axis.y * (entry.depth / 2 + ENTRY_STEP_MM),
        };
        if (inScope(p) && clear(p, ENTRY_CLEARANCE_MM))
          return { x: p.x, y: p.y, heading: axis, source: 'door' };
      }
    }
    return null;
  };

  if (focus && counted.includes(focus)) {
    const door = fromDoor(focus);
    if (door) return door;
    const pole = poleStart(focus, counted, obstacles, clear);
    if (pole) return pole;
  }

  const door = fromDoor(null);
  if (door) return door;

  if (candidates.length) {
    const largest = candidates.reduce((a, b) =>
      polygonArea(b.poly) > polygonArea(a.poly) ? b : a,
    );
    const pole = poleStart(largest, counted, obstacles, clear);
    if (pole) return pole;
  }

  const bounds = planBounds({ walls, angledWalls });
  if (!bounds) return null;
  return {
    x: (bounds.minX + bounds.maxX) / 2,
    y: (bounds.minY + bounds.maxY) / 2,
    heading: { x: 1, y: 0 },
    source: 'walls',
  };
}

function normalise(heading: Point): Point {
  const length = Math.hypot(heading.x, heading.y) || 1;
  return { x: heading.x / length, y: heading.y / length };
}

function doorEntries(
  furniture: readonly FurnitureLike[],
  doors: readonly LegacyDoor[],
): DoorEntry[] {
  const entries: DoorEntry[] = [];
  for (const item of furniture) {
    if (item.type !== 'doorentry' || !Number.isFinite(item.cx) || !Number.isFinite(item.cy))
      continue;
    const angle = ((item.rot || 0) * Math.PI) / 180,
      depthAxis = { x: -Math.sin(angle), y: Math.cos(angle) };
    entries.push({
      x: item.cx,
      y: item.cy,
      depth: item.d || 0,
      axes: [depthAxis, { x: -depthAxis.x, y: -depthAxis.y }],
    });
  }
  for (const door of doors) {
    if (!door.entry || !door.rect) continue;
    const [x0, y0, x1, y1] = door.rect,
      horizontal = x1 - x0 >= y1 - y0,
      axes = horizontal
        ? [
            { x: 0, y: 1 },
            { x: 0, y: -1 },
          ]
        : [
            { x: 1, y: 0 },
            { x: -1, y: 0 },
          ];
    entries.push({
      x: (x0 + x1) / 2,
      y: (y0 + y1) / 2,
      depth: Math.min(x1 - x0, y1 - y0),
      axes,
    });
  }
  return entries;
}

function poleStart(
  room: WalkRoom,
  counted: readonly WalkRoom[],
  obstacles: readonly Obstacle[],
  clear: ClearFn,
): CameraPose | null {
  const [px, py] = polylabel(room.poly, 50);
  const insideRoom = (p: Point): boolean => pointInPolygon(p.x, p.y, room.poly);
  let spot = { x: px, y: py };
  if (!clear(spot, CLEARANCE_MM)) {
    const xs = room.poly.map((p) => p[0]),
      ys = room.poly.map((p) => p[1]);
    let best: { x: number; y: number; d: number } | null = null;
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += POLE_GRID_MM)
      for (let y = Math.min(...ys); y <= Math.max(...ys); y += POLE_GRID_MM) {
        const p = { x, y };
        if (!insideRoom(p) || !clear(p, CLEARANCE_MM)) continue;
        const d = Math.hypot(x - px, y - py);
        if (!best || d < best.d) best = { x, y, d };
      }
    if (!best) return null;
    spot = best;
  }
  const heading = longestDirection(spot, room, obstacles);
  return { x: spot.x, y: spot.y, heading, source: 'room' };
}

function longestDirection(spot: Point, room: WalkRoom, obstacles: readonly Obstacle[]): Point {
  let best: { length: number; heading: Point } = { length: -1, heading: { x: 1, y: 0 } };
  for (let angle = 0; angle < Math.PI * 2 - 1e-9; angle += RAY_STEP) {
    const dx = Math.cos(angle),
      dy = Math.sin(angle);
    let length = Math.min(RAY_LENGTH_MM, rayToPolygon(spot.x, spot.y, dx, dy, room.poly));
    for (const obstacle of obstacles)
      length = Math.min(length, rayHit(obstacle, spot.x, spot.y, dx, dy));
    if (length > best.length) best = { length, heading: { x: dx, y: dy } };
  }
  return best.heading;
}
