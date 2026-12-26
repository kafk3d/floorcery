import { segmentFootprint } from './geometry.ts';
import type {
  Furniture,
  LegacyDoor,
  LegacyWall,
  LegacyWallKind,
  LegacySlide,
  Point,
  Polygon,
  Rect,
  Wall,
  WallType,
} from '../../types/project.ts';

export type CornerResult = { rect: Rect; kind: LegacyWallKind; walls: number[] };

type LiveWall = { i: number | null; r: Rect; kind: LegacyWallKind };

export function snapEndpoint(
  point: Point,
  legacyWalls: LegacyWall[] = [],
  angledWalls: Pick<Wall, 'start' | 'end'>[] = [],
  tolerance: number = 120,
  skip: number = -1,
): Point {
  const endpoints: Point[] = [];
  legacyWalls.forEach((w) => {
    const horizontal = w[2] - w[0] >= w[3] - w[1];
    if (horizontal)
      endpoints.push({ x: w[0], y: (w[1] + w[3]) / 2 }, { x: w[2], y: (w[1] + w[3]) / 2 });
    else endpoints.push({ x: (w[0] + w[2]) / 2, y: w[1] }, { x: (w[0] + w[2]) / 2, y: w[3] });
  });
  angledWalls.forEach((w, i) => {
    if (i !== skip) endpoints.push(w.start, w.end);
  });
  let closest = point,
    dist = tolerance;
  for (const p of endpoints) {
    const d = Math.hypot(point.x - p.x, point.y - p.y);
    if (d < dist) {
      dist = d;
      closest = p;
    }
  }
  return { ...closest };
}
function intersection(a: Point, v: Point, b: Point, w: Point): Point | null {
  const d = v.x * w.y - v.y * w.x;
  if (Math.abs(d) < 1e-7) return null;
  const s = ((b.x - a.x) * w.y - (b.y - a.y) * w.x) / d;
  return { x: a.x + s * v.x, y: a.y + s * v.y };
}

export function joinFootprints(walls: Pick<Wall, 'start' | 'end' | 'thickness'>[]): Polygon[] {
  const shapes = walls.map((w) => segmentFootprint(w));
  const groups = new Map<string, { i: number; end: number; p: Point }[]>();
  walls.forEach((w, i) =>
    [w.start, w.end].forEach((p, end) => {
      const k = `${p.x.toFixed(3)}:${p.y.toFixed(3)}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push({ i, end, p });
    }),
  );

  for (const pair of groups.values()) {
    if (pair.length !== 2) continue;
    const [a, b] = pair,
      A = walls[a.i],
      B = walls[b.i];
    if (Math.abs(A.thickness - B.thickness) > 1) continue;
    const dir = (w: Pick<Wall, 'start' | 'end'>, end: number): Point => {
      const other = end === 0 ? w.end : w.start;
      const l = Math.hypot(
        other.x - w[end === 0 ? 'start' : 'end'].x,
        other.y - w[end === 0 ? 'start' : 'end'].y,
      );
      return { x: (other.x - a.p.x) / l, y: (other.y - a.p.y) / l };
    };
    const da = dir(A, a.end),
      db = dir(B, b.end);
    if (Math.abs(da.x * db.y - da.y * db.x) < 0.08) continue;
    const offsets = (
      entry: { p: Point; end: number },
      w: Pick<Wall, 'thickness'>,
      d: Point,
    ): { p: Point; idx: number }[] => {
      const n = { x: (-d.y * w.thickness) / 2, y: (d.x * w.thickness) / 2 };
      return [
        { p: { x: entry.p.x + n.x, y: entry.p.y + n.y }, idx: entry.end === 0 ? 0 : 2 },
        { p: { x: entry.p.x - n.x, y: entry.p.y - n.y }, idx: entry.end === 0 ? 3 : 1 },
      ];
    };
    const oa = offsets(a, A, da),
      ob = offsets(b, B, db);

    for (const side of [0, 1]) {
      const pa = oa[side],
        pb = ob[1 - side];
      const meet = intersection(pa.p, da, pb.p, db);
      if (!meet || Math.hypot(meet.x - a.p.x, meet.y - a.p.y) > 3 * A.thickness) continue;
      shapes[a.i][pa.idx] = [meet.x, meet.y];
      shapes[b.i][pb.idx] = [meet.x, meet.y];
    }
  }
  return shapes;
}

const wallRank: Partial<Record<LegacyWallKind, number>> = { b: 3, e: 2 };
const normalRect = (w: LegacyWall): Rect => [
  Math.min(w[0], w[2]),
  Math.min(w[1], w[3]),
  Math.max(w[0], w[2]),
  Math.max(w[1], w[3]),
];
const covers = (r: Rect, s: Rect): boolean =>
  r[0] <= s[0] && r[1] <= s[1] && r[2] >= s[2] && r[3] >= s[3];

const overlaps = (a: Rect, b: Rect): boolean =>
  a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

const segmentKinds: Partial<Record<WallType, LegacyWallKind>> = { structural: 'b', exterior: 'e' };

function straightSegmentRect(w: Pick<Wall, 'start' | 'end' | 'thickness'>): Rect | null {
  const { start, end, thickness } = w;
  const level = Math.abs(start.y - end.y) < 0.5,
    plumb = Math.abs(start.x - end.x) < 0.5;
  if (level === plumb) return null;
  const half = thickness / 2;
  return normalRect(
    level
      ? [start.x, start.y - half, end.x, start.y + half]
      : [start.x - half, start.y, start.x + half, end.y],
  );
}

export function rectWallCorners(
  walls: LegacyWall[],
  demolished: string[] = [],
  openings: Rect[] = [],
  segments: Pick<Wall, 'id' | 'start' | 'end' | 'thickness' | 'type'>[] = [],
): CornerResult[] {
  const live: LiveWall[] = walls
    .map((w, i) => ({ i, r: normalRect(w), kind: w[4] as LegacyWallKind }))
    .filter((w) => w.kind !== 'low' && w.kind !== 'railing' && !demolished.includes('w' + w.i));
  for (const segment of segments) {
    const r =
      segment.type !== 'railing' &&
      !demolished.includes(segment.id) &&
      straightSegmentRect(segment);
    if (r) live.push({ i: null, r, kind: segmentKinds[segment.type] || 'n' });
  }
  const across = live.filter((w) => w.r[2] - w.r[0] >= w.r[3] - w.r[1]);
  const down = live.filter((w) => w.r[3] - w.r[1] > w.r[2] - w.r[0]);
  const corners = new Map<string, { rect: Rect; kind: LegacyWallKind; walls: (number | null)[] }>();
  for (const h of across)
    for (const v of down) {
      if (h.i === null && v.i === null) continue;
      if (h.r[0] > v.r[2] || v.r[0] > h.r[2] || v.r[1] > h.r[3] || h.r[1] > v.r[3]) continue;
      const rect: Rect = [v.r[0], h.r[1], v.r[2], h.r[3]];
      if (live.some((w) => covers(w.r, rect)) || openings.some((o) => overlaps(o, rect))) continue;
      const key = rect.join(':');
      const kind = (wallRank[h.kind] || 0) >= (wallRank[v.kind] || 0) ? h.kind : v.kind;
      const known = corners.get(key);
      if (known) known.walls.push(h.i, v.i);
      else corners.set(key, { rect, kind, walls: [h.i, v.i] });
    }
  return [...corners.values()].map((c) => ({
    ...c,
    walls: [...new Set(c.walls)].filter((i) => i !== null),
  }));
}

export function openingRects({
  windows = [],
  doors = [],
  slides = [],
  furniture = [],
}: {
  windows?: Rect[];
  doors?: Pick<LegacyDoor, 'rect'>[];
  slides?: Pick<LegacySlide, 'rect'>[];
  furniture?: Pick<Furniture, 'type' | 'cx' | 'cy' | 'w' | 'd' | 'rot'>[];
} = {}): Rect[] {
  const placed = furniture
    .filter((f) => /^(window|door)/.test(f.type || ''))
    .map((f): Rect => {
      const turned = Math.abs(Math.sin(((f.rot || 0) * Math.PI) / 180)) > 0.5;
      const hx = (turned ? f.d : f.w) / 2,
        hy = (turned ? f.w : f.d) / 2;
      return [f.cx - hx, f.cy - hy, f.cx + hx, f.cy + hy];
    });
  return [...windows, ...doors.map((d) => d.rect), ...slides.map((s) => s.rect), ...placed]
    .filter(Boolean)
    .map(normalRect);
}
