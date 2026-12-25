import { length } from './geometry.ts';
import type { LegacyWall, LegacyWallKind, Point, Wall } from '../../types/project.ts';

export type CenterlineHit = { point: Point; a: number; b: number };
export type LegacySegment = {
  index: number;
  start: Point;
  end: Point;
  thickness: number;
  kind: LegacyWallKind;
  horizontal: boolean;
};
export type Junction = { x: number; y: number; kind: 'X' | 'T' };
export type JunctionOptions = { minLength?: number; canSplitLegacy?: (index: number) => boolean };
export type JunctionResult = {
  angledWalls: Wall[];
  legacyWalls: LegacyWall[];
  legacyMap: number[][];
  newIndices: number[];
  junctions: Junction[];
};
const EPS = 1e-7;
const cross = (a: Point, b: Point): number => a.x * b.y - a.y * b.x;
const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const lerp = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});
const clamp = (t: number): number => Math.min(1, Math.max(0, t));
export function intersectCenterlines(
  a: Pick<Wall, 'start' | 'end'>,
  b: Pick<Wall, 'start' | 'end'>,
): CenterlineHit | null {
  const u = sub(a.end, a.start),
    v = sub(b.end, b.start),
    d = cross(u, v);
  if (Math.abs(d) < EPS) return null;
  const delta = sub(b.start, a.start),
    t = cross(delta, v) / d,
    s = cross(delta, u) / d;
  if (t < -EPS || t > 1 + EPS || s < -EPS || s > 1 + EPS) return null;
  const ta = clamp(t),
    tb = clamp(s);
  return { point: lerp(a.start, a.end, ta), a: ta, b: tb };
}
export function legacyAsSegments(walls: LegacyWall[]): LegacySegment[] {
  return walls.map((w, index): LegacySegment => {
    const horizontal = w[2] - w[0] >= w[3] - w[1];
    return {
      index,
      start: horizontal ? { x: w[0], y: (w[1] + w[3]) / 2 } : { x: (w[0] + w[2]) / 2, y: w[1] },
      end: horizontal ? { x: w[2], y: (w[1] + w[3]) / 2 } : { x: (w[0] + w[2]) / 2, y: w[3] },
      thickness: horizontal ? w[3] - w[1] : w[2] - w[0],
      kind: w[4] || 'n',
      horizontal,
    };
  });
}
export function splitLegacyRect(w: LegacyWall, t: number): [LegacyWall, LegacyWall] {
  const h = w[2] - w[0] >= w[3] - w[1],
    axis = h ? 0 : 1;
  const mid = w[axis] + ((w[axis + 2] as number) - w[axis]) * t;
  const a: LegacyWall = [...w],
    b: LegacyWall = [...w];
  a[axis + 2] = mid;
  b[axis] = mid;
  return [a, b];
}

export function insertWallAtJunctions(
  existing: Wall[],
  added: Wall,
  legacy: LegacyWall[] = [],
  options: JunctionOptions = {},
): JunctionResult {
  const minLength = options.minLength ?? 100;
  const canSplitLegacy = options.canSplitLegacy ?? (() => true);
  const angled = existing.map((w) => structuredClone(w));
  const straight = legacy.map((w): LegacyWall => [...w]);
  const refs = [
    ...angled.map((w, i) => ({ kind: 'angled', index: i, wall: w })),
    ...legacyAsSegments(straight).map((w) => ({ kind: 'legacy', index: w.index, wall: w })),
  ];
  const cuts = new Map<string, number[]>(),
    addedCuts: number[] = [0, 1],
    junctions: Junction[] = [];
  for (const ref of refs) {
    const hit = intersectCenterlines(added, ref.wall);
    if (!hit) continue;

    if (ref.kind === 'legacy' && hit.b > EPS && hit.b < 1 - EPS && !canSplitLegacy(ref.index))
      continue;

    const la = length(added.start, added.end),
      lb = length(ref.wall.start, ref.wall.end);
    if (hit.a > EPS && hit.a < 1 - EPS && Math.min(hit.a, 1 - hit.a) * la < minLength) continue;
    if (hit.b > EPS && hit.b < 1 - EPS && Math.min(hit.b, 1 - hit.b) * lb < minLength) continue;
    addedCuts.push(hit.a);
    if (hit.b > EPS && hit.b < 1 - EPS) {
      const key = `${ref.kind}:${ref.index}`;
      if (!cuts.has(key)) cuts.set(key, []);
      cuts.get(key)!.push(hit.b);
    }
    junctions.push({
      x: hit.point.x,
      y: hit.point.y,
      kind: hit.a > EPS && hit.a < 1 - EPS && hit.b > EPS && hit.b < 1 - EPS ? 'X' : 'T',
    });
  }
  const unique = (ts: number[]): number[] =>
    [...new Set(ts.map((t) => Math.round(t * 1e9) / 1e9))].sort((a, b) => a - b);
  const pieces = (wall: Wall, ts: number[]): Wall[] => {
    const p = unique([0, ...ts, 1]),
      out: Wall[] = [];
    for (let i = 1; i < p.length; i++) {
      if ((p[i] - p[i - 1]) * length(wall.start, wall.end) < minLength - 1e-5) continue;
      out.push({
        ...structuredClone(wall),
        id: out.length === 0 ? wall.id : `${wall.id}-j${out.length}`,
        start: lerp(wall.start, wall.end, p[i - 1]),
        end: lerp(wall.start, wall.end, p[i]),
      });
    }
    return out;
  };
  const nextAngled: Wall[] = [];
  angled.forEach((wall, i) => nextAngled.push(...pieces(wall, cuts.get(`angled:${i}`) || [])));
  const newPieces = pieces(added, addedCuts);
  nextAngled.push(...newPieces);
  const nextLegacy: LegacyWall[] = [],
    legacyMap: number[][] = [];
  straight.forEach((wall, i) => {
    const ts = unique([0, ...(cuts.get(`legacy:${i}`) || []), 1]);
    const start = nextLegacy.length;
    let current = wall;
    for (let j = 1; j < ts.length; j++) {
      const part = splitLegacyRect(wall, ts[j]);
      const lower: LegacyWall = [...wall],
        axis = wall[2] - wall[0] >= wall[3] - wall[1] ? 0 : 1;
      lower[axis] = wall[axis] + ((wall[axis + 2] as number) - wall[axis]) * ts[j - 1];
      lower[axis + 2] = wall[axis] + ((wall[axis + 2] as number) - wall[axis]) * ts[j];
      nextLegacy.push(lower);
    }
    legacyMap[i] = Array.from({ length: nextLegacy.length - start }, (_, j) => start + j);
  });
  return {
    angledWalls: nextAngled,
    legacyWalls: nextLegacy,
    legacyMap,
    newIndices: newPieces.map((_, i) => nextAngled.length - newPieces.length + i),
    junctions,
  };
}

export function snapToJunction(
  point: Point,
  legacy: LegacyWall[] = [],
  angled: Pick<Wall, 'start' | 'end'>[] = [],
  tolerance: number = 120,
): Point {
  let best = { ...point },
    dist = tolerance;
  for (const wall of [...angled, ...legacyAsSegments(legacy)]) {
    const dx = wall.end.x - wall.start.x,
      dy = wall.end.y - wall.start.y,
      den = dx * dx + dy * dy;
    if (den < EPS) continue;
    const t = clamp(((point.x - wall.start.x) * dx + (point.y - wall.start.y) * dy) / den);
    const q = lerp(wall.start, wall.end, t),
      d = length(point, q);
    if (d < dist) {
      best = q;
      dist = d;
    }
  }
  return best;
}
