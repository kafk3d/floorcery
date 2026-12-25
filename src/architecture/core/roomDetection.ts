import { projectWalls } from '../../editor/projectGeometry.ts';
import { activeWalls } from '../../furniture/models/serviceWalls.ts';
import { readableId } from '../../models/readableIds.ts';
import type {
  Architecture,
  Furniture,
  Pair,
  Point,
  Polygon,
  Project,
  Rect,
  Room,
  RoomSettings,
  Wall,
} from '../../types/project.ts';
import type { Materials } from '../../types/catalog.ts';

type Segment = { id: string; a: Point; b: Point; t: number };
type GraphPoint = Point & { split: boolean };
type Owned = { p: number; k: number };
type GraphEdge = { u: number; v: number; t: number };
type Graph = { nodes: Point[]; edges: GraphEdge[] };
type Face = { cycle: number[]; area: number; node: number };
type HalfEdges = {
  from: (h: number) => number;
  to: (h: number) => number;
  thickness: (h: number) => number;
};
type Traced = HalfEdges & { faces: Face[] };
type Embedding = HalfEdges & { nodes: Point[] };
type Region = { outer: Point[]; holes: Point[][] };
type RoomFace = { comp: number; centre: Point[]; area: number; holes: Point[][]; outer: Point[] };
type RoomPair = { k: number; j: number; overlap: number };
type FaceLine = { key: string; origin: Point; unit: Point; length: number; reach: number };
type Line = { p: Point; u: Point };
type PolyEdge = { line: Line; moved: boolean };

export type DetectedRoom = { poly: Pair[]; holes: Pair[][]; area: number; at?: Pair };
export type RoomIssue =
  | { kind: 'uncovered'; face: number; coverage: number }
  | { kind: 'split'; room: string; faces: number };
export type RoomComparison = {
  agrees: boolean;
  detected: DetectedRoom[];
  issues: RoomIssue[];
  faceCoverage: number[];
};
export type PlannedRoom = { id: string; name: string; poly: Pair[]; mat: string; at?: Pair };
export type RoomPlan = {
  rooms: PlannedRoom[];
  settings: Record<string, RoomSettings>;
  dropped: string[];
};

export const MIN_ROOM_AREA = 500000;
export const DEFAULT_ROOM_MAT = 'tile800';
export const SAMPLE_STEP = 50;
export const SPLIT_MIN_AREA = 500000;
export const COVERAGE_MIN = 0.9;

const NODE_TOL = 1;
const MITER_LIMIT = 4;
const EPS = 1e-9;
const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const cross = (ax: number, ay: number, bx: number, by: number): number => ax * by - ay * bx;
const pointOf = ([x, y]: Pair): Point => ({ x, y });

function shoelace(points: Point[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i],
      q = points[(i + 1) % points.length];
    sum += p.x * q.y - q.x * p.y;
  }
  return sum / 2;
}

function dedupe(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (!last || dist(last, p) > 0.01) out.push(p);
  }
  if (out.length > 1 && dist(out[0], out[out.length - 1]) <= 0.01) out.pop();
  return out;
}

function inside(point: Point, polygon: Point[]): boolean {
  let result = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i],
      b = polygon[j];
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    )
      result = !result;
  }
  return result;
}

function edgeClearance(point: Point, polygon: Point[]): number {
  let best = Infinity;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i],
      b = polygon[(i + 1) % polygon.length];
    const dx = b.x - a.x,
      dy = b.y - a.y,
      l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy));
  }
  return best;
}

function bounds(polygons: Point[][]): number[] {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const polygon of polygons)
    for (const p of polygon) {
      box[0] = Math.min(box[0], p.x);
      box[1] = Math.min(box[1], p.y);
      box[2] = Math.max(box[2], p.x);
      box[3] = Math.max(box[3], p.y);
    }
  return box;
}

function regionContains(region: Region, point: Point): boolean {
  return inside(point, region.outer) && !region.holes.some((hole) => inside(point, hole));
}

export function regionArea(region: Region): number {
  return (
    Math.abs(shoelace(region.outer)) -
    region.holes.reduce((sum, hole) => sum + Math.abs(shoelace(hole)), 0)
  );
}

function sampleGrid(a: Region, b: Region, visit: (p: Point) => void): void {
  const box = bounds([a.outer, b.outer]);
  const x0 = Math.min(box[0], box[2]),
    x1 = Math.max(box[0], box[2]);
  const y0 = box[1],
    y1 = box[3];
  for (let y = y0 + SAMPLE_STEP / 2; y < y1; y += SAMPLE_STEP)
    for (let x = x0 + SAMPLE_STEP / 2; x < x1; x += SAMPLE_STEP) {
      const p = { x, y };
      if (regionContains(a, p) && regionContains(b, p)) visit(p);
    }
}

export function sampledOverlap(a: Region, b: Region): number {
  let count = 0;
  const bboxA = bounds([a.outer]),
    bboxB = bounds([b.outer]);
  if (bboxA[0] >= bboxB[2] || bboxB[0] >= bboxA[2] || bboxA[1] >= bboxB[3] || bboxB[1] >= bboxA[3])
    return 0;
  sampleGrid(a, b, () => count++);
  return count * SAMPLE_STEP * SAMPLE_STEP;
}

function interiorPoint(region: Region): Pair {
  const box = bounds([region.outer]);
  let best: Point | null = null,
    bestClearance = -1;
  const steps = 40;
  for (let i = 1; i < steps; i++)
    for (let j = 1; j < steps; j++) {
      const p = {
        x: box[0] + ((box[2] - box[0]) * i) / steps,
        y: box[1] + ((box[3] - box[1]) * j) / steps,
      };
      if (!regionContains(region, p)) continue;
      const clearance = Math.min(
        edgeClearance(p, region.outer),
        ...region.holes.map((hole) => edgeClearance(p, hole)),
      );
      if (clearance > bestClearance) {
        bestClearance = clearance;
        best = p;
      }
    }
  const point = best || { x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2 };
  return [Math.round(point.x * 10) / 10, Math.round(point.y * 10) / 10] as Pair;
}

const round = (value: number): number => Math.round(value * 10) / 10;

function rectSegment(id: string, [x0, y0, x1, y1]: Rect): Segment {
  const horizontal = x1 - x0 >= y1 - y0;
  const cy = (y0 + y1) / 2,
    cx = (x0 + x1) / 2;
  return {
    id,
    a: horizontal ? { x: x0, y: cy } : { x: cx, y: y0 },
    b: horizontal ? { x: x1, y: cy } : { x: cx, y: y1 },
    t: horizontal ? y1 - y0 : x1 - x0,
  };
}

function openingSegments(project: Project): Segment[] {
  const a: Architecture = project.architecture || {};
  const rects: [string, Rect][] = [
    ...(a.windows || [])
      .filter((w) => Array.isArray(w))
      .map((w, i): [string, Rect] => ['window' + i, w]),
    ...[...(a.doors || []), ...(a.slides || [])]
      .filter((d) => Array.isArray(d?.rect))
      .map((d, i): [string, Rect] => ['door' + i, d.rect]),
  ];
  const fromRects = rects.map(([id, rect]) => rectSegment(id, rect));
  const fromItems = (project.furniture || [])
    .filter(
      (f) => /^(door|window)/.test(f.type || '') && Number.isFinite(f.cx) && Number.isFinite(f.cy),
    )
    .map((f: Furniture): Segment => {
      const angle = ((Number(f.rot) || 0) * Math.PI) / 180,
        ux = (Math.cos(angle) * (Number(f.w) || 0)) / 2,
        uy = (Math.sin(angle) * (Number(f.w) || 0)) / 2;
      return {
        id: 'item-' + String(f.id),
        a: { x: f.cx - ux, y: f.cy - uy },
        b: { x: f.cx + ux, y: f.cy + uy },
        t: Number(f.d) || 0,
      };
    });
  return [...fromRects, ...fromItems].filter((s) => s.t > 0 && dist(s.a, s.b) >= 10);
}

function alongWall(segment: Segment, wall: Segment): number {
  const ux = wall.b.x - wall.a.x,
    uy = wall.b.y - wall.a.y,
    length = Math.hypot(ux, uy);
  const offset = (p: Point): number =>
    Math.abs(cross(ux, uy, p.x - wall.a.x, p.y - wall.a.y)) / length;
  if (offset(segment.a) > 1 || offset(segment.b) > 1) return 0;
  const along = (p: Point): number => ((p.x - wall.a.x) * ux + (p.y - wall.a.y) * uy) / length;
  const lo = Math.max(0, Math.min(along(segment.a), along(segment.b)));
  const hi = Math.min(length, Math.max(along(segment.a), along(segment.b)));
  return Math.max(0, hi - lo);
}
function centreSegments(project: Project): Segment[] {
  const walls: Segment[] = (
    activeWalls(projectWalls(project), (project.demolished || []) as string[]) as Wall[]
  ).map((wall) => ({
    id: String(wall.id),
    a: { x: wall.start.x, y: wall.start.y },
    b: { x: wall.end.x, y: wall.end.y },
    t: Number(wall.thickness) || 0,
  }));
  const key = (s: Segment): string =>
    [s.a.x, s.a.y, s.b.x, s.b.y, s.t].map((v) => v.toFixed(3)).join(',');
  const openings = openingSegments(project).filter(
    (opening) => !walls.some((wall) => alongWall(opening, wall) > 10),
  );
  return [...walls, ...openings]
    .filter((segment) => segment.t > 0 && dist(segment.a, segment.b) >= 10)
    .sort((p, q) => (key(p) < key(q) ? -1 : key(p) > key(q) ? 1 : 0));
}

function projectOn(p: Point, segment: Segment): { k: number; q: Point; d: number } {
  const dx = segment.b.x - segment.a.x,
    dy = segment.b.y - segment.a.y,
    l2 = dx * dx + dy * dy;
  const k = ((p.x - segment.a.x) * dx + (p.y - segment.a.y) * dy) / l2;
  const q = { x: segment.a.x + k * dx, y: segment.a.y + k * dy };
  return { k, q, d: dist(p, q) };
}

function buildGraph(segments: Segment[]): Graph {
  const points: GraphPoint[] = [];
  const parent: number[] = [];
  const own: Owned[][] = segments.map(() => []);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const join = (i: number, j: number): void => {
    const a = find(i),
      b = find(j);
    if (a !== b) a < b ? (parent[b] = a) : (parent[a] = b);
  };
  const add = (point: GraphPoint): number => {
    points.push(point);
    parent.push(points.length - 1);
    return points.length - 1;
  };

  segments.forEach((segment, w) => {
    own[w].push({ p: add({ ...segment.a, split: false }), k: 0 });
    own[w].push({ p: add({ ...segment.b, split: false }), k: 1 });
  });

  segments.forEach((segment, i) => {
    for (const end of [0, 1]) {
      const p = end ? segment.b : segment.a;
      const pi = own[i][end].p;
      const endHit = segments.findIndex((other, j) => {
        if (j === i) return false;
        const tol = Math.max(segment.t, other.t) / 2;
        return [other.a, other.b].some((q) => dist(p, q) <= tol);
      });
      if (endHit >= 0) {
        const other = segments[endHit];
        const tol = Math.max(segment.t, other.t) / 2;
        const hit = [other.a, other.b].findIndex((q) => dist(p, q) <= tol);
        join(pi, own[endHit][hit].p);
        continue;
      }
      segments.forEach((other, j) => {
        if (j === i) return;
        const tol = Math.max(segment.t, other.t) / 2;
        const { k, q, d } = projectOn(p, other);
        if (k > 0 && k < 1 && d <= tol) {
          const si = add({ x: q.x, y: q.y, split: true });
          own[j].push({ p: si, k });
          join(pi, si);
        }
      });
    }
  });

  for (let i = 0; i < segments.length; i++)
    for (let j = i + 1; j < segments.length; j++) {
      const A = segments[i],
        B = segments[j];
      const rx = A.b.x - A.a.x,
        ry = A.b.y - A.a.y,
        sx = B.b.x - B.a.x,
        sy = B.b.y - B.a.y;
      const denom = cross(rx, ry, sx, sy);
      if (Math.abs(denom) < EPS) continue;
      const qx = B.a.x - A.a.x,
        qy = B.a.y - A.a.y;
      const u = cross(qx, qy, sx, sy) / denom;
      const v = cross(qx, qy, rx, ry) / denom;
      if (u < -EPS || u > 1 + EPS || v < -EPS || v > 1 + EPS) continue;
      const p = add({ x: A.a.x + u * rx, y: A.a.y + u * ry, split: true });
      own[i].push({ p, k: u });
      own[j].push({ p, k: v });
    }

  const groupOf: number[] = [];
  segments.forEach((_, w) => {
    const list = own[w].slice().sort((a, b) => a.k - b.k || a.p - b.p);
    own[w] = list;
    for (let n = 1; n < list.length; n++)
      if (dist(points[list[n - 1].p], points[list[n].p]) <= NODE_TOL)
        join(list[n - 1].p, list[n].p);
  });

  const nodeIndex = new Map<number, number>();
  const nodes: Point[] = [];
  const groups = new Map<number, number[]>();
  points.forEach((point, index) => {
    const root = find(index);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root)!.push(index);
  });
  for (const root of [...groups.keys()].sort((a, b) => a - b)) {
    const members = groups.get(root)!;
    const preferred = members.filter((index) => points[index].split);
    const source = preferred.length ? preferred : members;
    const x = source.reduce((sum, index) => sum + points[index].x, 0) / source.length;
    const y = source.reduce((sum, index) => sum + points[index].y, 0) / source.length;
    nodeIndex.set(root, nodes.length);
    nodes.push({ x, y });
  }
  for (let index = 0; index < points.length; index++) groupOf[index] = nodeIndex.get(find(index))!;

  const edges = new Map<string, GraphEdge>();
  segments.forEach((segment, w) => {
    const list = own[w];
    for (let n = 1; n < list.length; n++) {
      const u = groupOf[list[n - 1].p],
        v = groupOf[list[n].p];
      if (u === v || dist(nodes[u], nodes[v]) < EPS) continue;
      const key = u < v ? `${u},${v}` : `${v},${u}`;
      const edge = edges.get(key);
      if (!edge) edges.set(key, { u, v, t: segment.t });
      else edge.t = Math.max(edge.t, segment.t);
    }
  });
  return { nodes, edges: [...edges.keys()].sort().map((key) => edges.get(key)!) };
}

function prune(nodes: Point[], edges: GraphEdge[]): GraphEdge[] {
  const alive = edges.map(() => true);
  const degree = nodes.map(() => 0);
  const incident: number[][] = nodes.map(() => []);
  edges.forEach((edge, i) => {
    degree[edge.u]++;
    degree[edge.v]++;
    incident[edge.u].push(i);
    incident[edge.v].push(i);
  });
  const queue = nodes.map((_, n) => n).filter((n) => degree[n] === 1);
  while (queue.length) {
    const n = queue.pop()!;
    if (degree[n] !== 1) continue;
    const i = incident[n].find((index) => alive[index]);
    if (i === undefined) continue;
    alive[i] = false;
    const edge = edges[i];
    const other = edge.u === n ? edge.v : edge.u;
    degree[n]--;
    degree[other]--;
    if (degree[other] === 1) queue.push(other);
  }
  return edges.filter((_, i) => alive[i]);
}

function traceFaces(nodes: Point[], edges: GraphEdge[]): Traced {
  const from = (h: number): number => (h & 1 ? edges[h >> 1].v : edges[h >> 1].u);
  const to = (h: number): number => (h & 1 ? edges[h >> 1].u : edges[h >> 1].v);
  const thickness = (h: number): number => edges[h >> 1].t;
  const angle = (h: number): number =>
    Math.atan2(nodes[to(h)].y - nodes[from(h)].y, nodes[to(h)].x - nodes[from(h)].x);
  const outgoing: number[][] = nodes.map(() => []);
  for (let h = 0; h < edges.length * 2; h++) outgoing[from(h)].push(h);
  const slot = new Array<number>(edges.length * 2);
  for (const list of outgoing) {
    list.sort((a, b) => angle(a) - angle(b) || a - b);
    list.forEach((h, index) => (slot[h] = index));
  }
  const next = (h: number): number => {
    const list = outgoing[to(h)];
    return list[(slot[h ^ 1] - 1 + list.length) % list.length];
  };
  const seen = new Uint8Array(edges.length * 2);
  const faces: Face[] = [];
  for (let start = 0; start < edges.length * 2; start++) {
    if (seen[start]) continue;
    const cycle: number[] = [];
    let h = start;
    do {
      seen[h] = 1;
      cycle.push(h);
      h = next(h);
    } while (h !== start);
    const centre = cycle.map((c) => nodes[from(c)]);
    faces.push({
      cycle,
      area: shoelace(centre),
      node: from(start),
    });
  }
  return { faces, from, to, thickness };
}

function offsetRing(cycle: number[], { nodes, from, to, thickness }: Embedding): Point[] {
  const lines = cycle.map((h) => {
    const a = nodes[from(h)],
      b = nodes[to(h)];
    const dx = b.x - a.x,
      dy = b.y - a.y,
      len = Math.hypot(dx, dy);
    const nx = -dy / len,
      ny = dx / len,
      half = thickness(h) / 2;
    return {
      px: a.x + nx * half,
      py: a.y + ny * half,
      dx: dx / len,
      dy: dy / len,
      nx,
      ny,
      half,
      end: b,
    };
  });
  const out: Point[] = [];
  for (let i = 0; i < lines.length; i++) {
    const prev = lines[(i - 1 + lines.length) % lines.length],
      cur = lines[i];
    const c = cross(prev.dx, prev.dy, cur.dx, cur.dy);
    if (Math.abs(c) < 1e-9) {
      out.push({ x: prev.end.x + prev.nx * prev.half, y: prev.end.y + prev.ny * prev.half });
      out.push({ x: cur.px, y: cur.py });
      continue;
    }
    const s = cross(cur.px - prev.px, cur.py - prev.py, cur.dx, cur.dy) / c;
    const miter = { x: prev.px + s * prev.dx, y: prev.py + s * prev.dy };
    const vertex = prev.end;
    if (dist(miter, vertex) <= MITER_LIMIT * Math.max(prev.half, cur.half)) out.push(miter);
    else {
      out.push({ x: vertex.x + prev.nx * prev.half, y: vertex.y + prev.ny * prev.half });
      out.push({ x: vertex.x + cur.nx * cur.half, y: vertex.y + cur.ny * cur.half });
    }
  }
  return dedupe(out);
}

function rounded(points: Point[]): Point[] {
  const out = points.map((p) => ({ x: round(p.x), y: round(p.y) }));
  return out.filter((p, i) => {
    const prev = out[(i - 1 + out.length) % out.length],
      next = out[(i + 1) % out.length];
    const ax = p.x - prev.x,
      ay = p.y - prev.y,
      bx = next.x - p.x,
      by = next.y - p.y;
    return Math.abs(cross(ax, ay, bx, by)) > 0.05 || ax * bx + ay * by < 0;
  });
}

function componentsOf(nodes: Point[], edges: GraphEdge[]): (n: number) => number {
  const parent = nodes.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  for (const edge of edges) parent[find(edge.u)] = find(edge.v);
  return (n: number): number => find(n);
}

export function detectRooms(
  project: Project,
  { minArea = MIN_ROOM_AREA, withAt = true }: { minArea?: number; withAt?: boolean } = {},
): DetectedRoom[] {
  const segments = centreSegments(project);
  if (!segments.length) return [];
  const { nodes, edges: raw } = buildGraph(segments);
  const edges = prune(nodes, raw);
  if (!edges.length) return [];
  const traced = traceFaces(nodes, edges);
  const component = componentsOf(nodes, edges);
  const bounded: { face: Face; comp: number }[] = [];
  const outer = new Map<number, Face>();
  for (const face of traced.faces) {
    if (face.area > 0) bounded.push({ face, comp: component(face.node) });
    else {
      const key = component(face.node);
      const current = outer.get(key);
      if (!current || Math.abs(face.area) > Math.abs(current.area)) outer.set(key, face);
    }
  }
  const rooms: RoomFace[] = bounded.map(({ face, comp }) => ({
    comp,
    centre: face.cycle.map((h) => nodes[traced.from(h)]),
    area: face.area,
    holes: [],
    outer: offsetRing(face.cycle, { nodes, ...traced }),
  }));
  for (const [comp, face] of outer) {
    const probe = nodes[traced.from(face.cycle[0])];
    let parent: RoomFace | null = null;
    for (const room of rooms) {
      if (room.comp === comp || !inside(probe, room.centre)) continue;
      if (!parent || Math.abs(room.area) < Math.abs(parent.area)) parent = room;
    }
    if (parent) parent.holes.push(offsetRing(face.cycle, { nodes, ...traced }));
  }
  return rooms
    .map((room) => {
      const region = { outer: room.outer, holes: room.holes };
      return {
        poly: rounded(room.outer).map((p): Pair => [p.x, p.y]),
        holes: room.holes.map((hole) => rounded(hole).map((p): Pair => [p.x, p.y])),
        area: round(regionArea(region)),
        ...(withAt ? { at: interiorPoint(region) } : {}),
        region,
      };
    })
    .filter((room) => room.area >= minArea)
    .map(({ region, ...room }) => room)
    .sort((a, b) =>
      withAt ? a.at![1] - b.at![1] || a.at![0] - b.at![0] || b.area - a.area : b.area - a.area,
    );
}

function regionOf(room: { poly: Polygon; holes?: Pair[][] }): Region {
  return {
    outer: room.poly.map(pointOf),
    holes: (room.holes || []).map((hole) => hole.map(pointOf)),
  };
}

export function compareRoomsWithWalls(project: Project): RoomComparison {
  const detected = detectRooms(project);
  const existing = (project.architecture?.rooms || [])
    .filter((room) => Array.isArray(room.poly) && room.poly.length >= 3)
    .map((room) => ({ id: room.id, region: regionOf(room) }));
  const faces = detected.map((room) => ({ region: regionOf(room), area: room.area }));
  const issues: RoomIssue[] = [];
  const faceCoverage = faces.map((face, index) => {
    const coverage = coveredArea(
      face.region,
      existing.map((room) => room.region),
    );
    if (coverage < COVERAGE_MIN * face.area)
      issues.push({ kind: 'uncovered', face: index, coverage: coverage / face.area });
    return coverage / face.area;
  });
  for (const room of existing) {
    const spans = faces.filter(
      (face) => sampledOverlap(room.region, face.region) >= SPLIT_MIN_AREA,
    ).length;
    if (spans > 1) issues.push({ kind: 'split', room: room.id, faces: spans });
  }
  return { agrees: issues.length === 0, detected, issues, faceCoverage };
}

function coveredArea(region: Region, regions: Region[]): number {
  let count = 0;
  const box = bounds([region.outer]);
  for (let y = box[1] + SAMPLE_STEP / 2; y < box[3]; y += SAMPLE_STEP)
    for (let x = box[0] + SAMPLE_STEP / 2; x < box[2]; x += SAMPLE_STEP) {
      const p = { x, y };
      if (regionContains(region, p) && regions.some((other) => regionContains(other, p))) count++;
    }
  return count * SAMPLE_STEP * SAMPLE_STEP;
}

function matchRooms(
  project: Project,
  detected: DetectedRoom[],
  auto: boolean,
): { existing: Room[]; pairs: RoomPair[]; match: (number | null)[]; dropped: Room[] } {
  const existing = (project.architecture?.rooms || []).filter(
    (room) => Array.isArray(room.poly) && room.poly.length >= 3,
  );
  const pairs: RoomPair[] = [];
  detected.forEach((face, k) =>
    existing.forEach((room, j) => {
      const overlap = sampledOverlap(regionOf(face), regionOf(room));
      if (overlap > 0) pairs.push({ k, j, overlap });
    }),
  );
  pairs.sort((a, b) => b.overlap - a.overlap || a.k - b.k || a.j - b.j);
  const match: (number | null)[] = new Array(detected.length).fill(null);
  const takenRooms = new Set<number>();
  for (const pair of pairs) {
    if (match[pair.k] !== null || takenRooms.has(pair.j)) continue;
    if (!auto && pair.overlap < 0.5 * detected[pair.k].area) continue;
    match[pair.k] = pair.j;
    takenRooms.add(pair.j);
  }
  const dropped = existing.filter((_, j) => !takenRooms.has(j));
  return { existing, pairs, match, dropped };
}

export function planRoomSync(
  project: Project,
  { auto = false, materials = null }: { auto?: boolean; materials?: Materials | null } = {},
): RoomPlan | null {
  const detected = detectRooms(project);
  if (!detected.length || detected.some((room) => room.holes.length)) return null;
  const { existing, pairs, match, dropped } = matchRooms(project, detected, auto);
  if (dropped.length && !auto) return null;
  const settings: Record<string, RoomSettings> = project.rooms || {};
  const used = new Set([...existing.map((room) => room.id), ...Object.keys(settings)]);
  const names = new Set(existing.map((room) => settings[room.id]?.name ?? room.name ?? room.id));
  const rooms: PlannedRoom[] = [];
  const roomSettings: Record<string, RoomSettings> = {};
  detected.forEach((face, k) => {
    const j = match[k];
    if (j !== null) {
      const source = existing[j];
      const current: RoomSettings = settings[source.id] || {};
      const name = current.name ?? source.name ?? source.id;
      const mat = current.mat ?? source.mat ?? DEFAULT_ROOM_MAT;
      rooms.push({ id: source.id, name, poly: face.poly, mat, at: face.at });
      roomSettings[source.id] = { name, mat, ...(current.use ? { use: current.use } : {}) };
      return;
    }
    const origin = pairs
      .filter((pair) => pair.k === k)
      .sort((a, b) => b.overlap - a.overlap || a.j - b.j)[0];
    const mat = origin
      ? (settings[existing[origin.j].id]?.mat ?? existing[origin.j].mat)
      : DEFAULT_ROOM_MAT;
    const id = readableId('room', used);
    used.add(id);
    let number = 2;
    while (names.has(`Room ${number}`)) number++;
    const name = `Room ${number}`;
    names.add(name);
    rooms.push({ id, name, poly: face.poly, mat: mat || DEFAULT_ROOM_MAT, at: face.at });
    roomSettings[id] = { name, mat: mat || DEFAULT_ROOM_MAT };
  });
  if (materials && rooms.some((room) => !Object.hasOwn(materials, room.mat))) return null;
  return { rooms, settings: roomSettings, dropped: dropped.map((room) => room.id) };
}

const roomLabel = (project: Project, room: Pick<Room, 'id' | 'name'>): string =>
  `${project.rooms?.[room.id]?.name ?? room.name ?? 'Room'} (${room.id})`;
const pointText = ({ x, y }: Point): string => `(${Math.round(x)}, ${Math.round(y)})`;

const near = (a: Point, b: Point): boolean => Math.hypot(a.x - b.x, a.y - b.y) <= 1;
function onWallSpan(wall: Wall, point: Point): boolean {
  const dx = wall.end.x - wall.start.x,
    dy = wall.end.y - wall.start.y,
    length = Math.hypot(dx, dy);
  const along = ((point.x - wall.start.x) * dx + (point.y - wall.start.y) * dy) / length;
  const across = Math.abs((point.x - wall.start.x) * dy - (point.y - wall.start.y) * dx) / length;
  return across <= 1 && along > 1 && along < length - 1;
}

function openWallEnds(project: Project): { id: string; point: Point }[] {
  const walls = activeWalls(
    projectWalls(project),
    (project.demolished || []) as string[],
  ) as Wall[];
  const ends: { id: string; point: Point }[] = [];
  for (const wall of walls)
    for (const key of ['start', 'end'] as const) {
      const point = wall[key];
      const joined = walls.some(
        (other) =>
          other !== wall &&
          (near(other.start, point) || near(other.end, point) || onWallSpan(other, point)),
      );
      if (!joined) ends.push({ id: wall.id, point });
    }
  return ends;
}

function openEndsText(project: Project): string {
  const ends = openWallEnds(project);
  if (!ends.length) return '';
  return ` Open wall ends: ${ends
    .slice(0, 3)
    .map(({ id, point }) => `${id} at ${pointText(point)}`)
    .join('; ')}.`;
}

export function roomSyncProblem(project: Project): string | null {
  const detected = detectRooms(project);
  if (!detected.length)
    return `The walls do not enclose a room of at least 0.5 m2.${openEndsText(project)} Close the gap with moveWall, updateWall or addWall, then run syncRoomsWithWalls again.`;
  const holed = detected.find((face) => face.holes.length);
  if (holed) {
    const owner = (project.architecture?.rooms || [])
      .map((room) => ({
        room,
        overlap: sampledOverlap(regionOf(holed), regionOf(room)),
      }))
      .filter(({ overlap }) => overlap > 0)
      .sort((a, b) => b.overlap - a.overlap)[0];
    const where = owner
      ? roomLabel(project, owner.room)
      : `the area at ${pointText({ x: holed.at![0], y: holed.at![1] })}`;
    return `${where} has a wall inside it that is not joined to the outer walls, so the room cannot be rebuilt. Join or remove that wall with updateWall or removeWall, then run syncRoomsWithWalls again.`;
  }
  const { dropped } = matchRooms(project, detected, false);
  if (dropped.length) {
    const names = dropped
      .slice(0, 3)
      .map((room) => roomLabel(project, room))
      .join(', ');
    return `${names} no longer matches a closed area of walls.${openEndsText(project)} Move the walls around it with moveWall, or remove it with removeRoom, then run syncRoomsWithWalls again.`;
  }
  return null;
}

export function roomsOutOfStep(project: Project): { id: string; name: string }[] {
  const faces = detectRooms(project, { withAt: false });
  return (project.architecture?.rooms || [])
    .filter((room) => Array.isArray(room.poly) && room.poly.length >= 3)
    .filter((room) => !faces.some((face) => samePolygon(room.poly, face.poly)))
    .map((room) => ({ id: room.id, name: project.rooms?.[room.id]?.name ?? room.name ?? room.id }));
}

const FOLLOW_TOLERANCE = 30;

function samePolygon(a: Polygon, b: Polygon): boolean {
  const ra = regionOf({ poly: a, holes: [] }),
    rb = regionOf({ poly: b, holes: [] });
  const areaA = regionArea(ra),
    areaB = regionArea(rb);
  if (Math.abs(areaA - areaB) > 0.01 * Math.max(areaA, areaB)) return false;
  return (
    ra.outer.every((p) => edgeClearance(p, rb.outer) <= FOLLOW_TOLERANCE) &&
    rb.outer.every((p) => edgeClearance(p, ra.outer) <= FOLLOW_TOLERANCE)
  );
}

export function roomsFollowWalls(project: Project): boolean {
  const rooms = (project.architecture?.rooms || []).filter(
    (room) => Array.isArray(room.poly) && room.poly.length >= 3,
  );
  if (!rooms.length) return false;
  const faces = detectRooms(project, { withAt: false });
  if (faces.length !== rooms.length || faces.some((face) => face.holes.length)) return false;
  const free = rooms.map((room) => room.poly);
  return faces.every((face) => {
    const index = free.findIndex((poly) => samePolygon(poly, face.poly));
    if (index < 0) return false;
    free.splice(index, 1);
    return true;
  });
}

export function followWallsSync(
  previous: Project,
  next: Project,
  { materials = null }: { materials?: Materials | null } = {},
): RoomPlan | null {
  if (next.layoutType !== 'empty' || !roomsFollowWalls(previous)) return null;
  return planRoomSync(next, { auto: true, materials });
}

const LOCAL_TOLERANCE = 20;
const MAX_ROOM_SHIFT = 3000;
const cross2 = (a: Point, b: Point): number => a.x * b.y - a.y * b.x;
const unitOf = (a: Point, b: Point): Point => {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    length = Math.hypot(dx, dy);
  return { x: dx / length, y: dy / length };
};
function faceLines(project: Project): FaceLine[] {
  const faces: FaceLine[] = [];
  for (const wall of activeWalls(
    projectWalls(project),
    (project.demolished || []) as string[],
  ) as Wall[]) {
    const unit = unitOf(wall.start, wall.end),
      length = Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y);
    for (const side of [1, -1]) {
      const offset = (side * wall.thickness) / 2;
      faces.push({
        key: `${wall.id}:${side}`,
        origin: { x: wall.start.x + unit.y * offset, y: wall.start.y - unit.x * offset },
        unit,
        length,
        reach: Math.abs(offset) + LOCAL_TOLERANCE,
      });
    }
  }
  return faces;
}
const lineDistance = (p: Point, face: FaceLine): number =>
  Math.abs(cross2(face.unit, { x: p.x - face.origin.x, y: p.y - face.origin.y }));
const alongFace = (p: Point, face: FaceLine): number =>
  (p.x - face.origin.x) * face.unit.x + (p.y - face.origin.y) * face.unit.y;
function liesOnFace(a: Point, b: Point, face: FaceLine): boolean {
  const edge = unitOf(a, b);
  if (!(Math.abs(cross2(edge, face.unit)) <= 0.01)) return false;
  const [alongA, alongB] = [a, b].map((p) => alongFace(p, face));
  return (
    [a, b].every((p) => lineDistance(p, face) <= LOCAL_TOLERANCE) &&
    Math.min(alongA, alongB) <= face.length + face.reach &&
    Math.max(alongA, alongB) >= -face.reach
  );
}
function intersectLines(a: Line, b: Line): Point | null {
  const denom = cross2(a.u, b.u);
  if (!(Math.abs(denom) >= 1e-3)) return null;
  const s = cross2({ x: b.p.x - a.p.x, y: b.p.y - a.p.y }, b.u) / denom;
  return { x: a.p.x + s * a.u.x, y: a.p.y + s * a.u.y };
}
export function followRoomsLocally(previous: Project, next: Project): void {
  const oldFaces = faceLines(previous),
    newFaces = new Map<string, FaceLine>(
      faceLines(next).map((face): [string, FaceLine] => [face.key, face]),
    );
  const moved = (face: FaceLine): boolean => {
    const current = newFaces.get(face.key);
    return (
      !!current &&
      (Math.abs(cross2(face.unit, current.unit)) > 1e-6 || lineDistance(current.origin, face) > 0.5)
    );
  };
  for (const room of next.architecture?.rooms || []) {
    if (!Array.isArray(room.poly) || room.poly.length < 3) continue;
    const poly = room.poly.map(([x, y]) => ({ x, y })),
      n = poly.length;
    const edges = poly.map((a, i): PolyEdge => {
      const b = poly[(i + 1) % n];
      const candidates = oldFaces.filter((f) => liesOnFace(a, b, f));
      const face = candidates.find((f) => moved(f)) || candidates[0];
      if (face && newFaces.has(face.key))
        return {
          line: { p: newFaces.get(face.key)!.origin, u: newFaces.get(face.key)!.unit },
          moved: moved(face),
        };
      return { line: { p: a, u: unitOf(a, b) }, moved: false };
    });
    if (!edges.some((edge) => edge.moved)) continue;
    const corners = poly.map((v, i): Point | null => {
      const inbound = edges[(i - 1 + n) % n],
        outbound = edges[i];
      if (!inbound.moved && !outbound.moved) return v;
      const hit = intersectLines(inbound.line, outbound.line);
      if (!hit || !Number.isFinite(hit.x) || !Number.isFinite(hit.y)) return null;
      return Math.hypot(hit.x - v.x, hit.y - v.y) > MAX_ROOM_SHIFT ? null : hit;
    });
    if (corners.some((c) => c === null)) continue;
    const points = corners
      .map((c) => [Math.round(c!.x * 10) / 10, Math.round(c!.y * 10) / 10] as Pair)
      .filter((p, i, list) => {
        const q = list[(i + list.length - 1) % list.length];
        return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.5;
      });
    if (points.length < 3) continue;
    const region: Region = { outer: points.map(([x, y]) => ({ x, y })), holes: [] };
    if (regionArea(region) < 100) continue;
    room.poly = points;
    if (!Array.isArray(room.at) || !inside({ x: room.at[0], y: room.at[1] }, region.outer))
      room.at = interiorPoint(region);
  }
}

const sameVertices = (a: Polygon, b: Polygon): boolean =>
  a.length === b.length && a.every(([x, y]) => b.some(([u, v]) => Math.hypot(x - u, y - v) <= 0.5));
export function keepUnchangedRooms(previous: Project, next: Project): void {
  const before = new Map<string, Room>(
    (previous.architecture?.rooms || []).map((room): [string, Room] => [room.id, room]),
  );
  for (const room of next.architecture?.rooms || []) {
    const old = before.get(room.id);
    if (!old || !Array.isArray(old.poly) || !sameVertices(old.poly, room.poly)) continue;
    room.poly = old.poly;
    if (old.at) room.at = old.at;
  }
}

export function wallSignature(project: Project): string {
  const openings = (project.furniture || [])
    .filter((f) => /^(door|window)/.test(f.type || ''))
    .map((f) => [f.id, f.cx, f.cy, f.w, f.d, f.rot]);
  return JSON.stringify([
    projectWalls(project),
    project.demolished || [],
    project.architecture?.windows || [],
    project.architecture?.doors || [],
    project.architecture?.slides || [],
    openings,
  ]);
}

export function applyRoomPlan(project: Project, plan: RoomPlan): void {
  project.architecture!.rooms = plan.rooms.map(({ id, name, poly, mat, at }) => ({
    id,
    name,
    poly,
    mat,
    at,
  }));
  project.rooms = Object.fromEntries(plan.rooms.map((room) => [room.id, plan.settings[room.id]]));
}
