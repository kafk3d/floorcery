import type { Furniture, LegacyWall, Point, Wall } from '../../types/project.ts';

export type CentreLine = { id: string; p: Point; q: Point; thickness: number; legacy: boolean };
export type Projection = {
  x: number;
  y: number;
  t: number;
  length: number;
  angle: number;
  distance: number;
};
export type WallProjection = CentreLine & Projection;
export type OpeningPlacement = {
  wallId: string;
  cx: number;
  cy: number;
  rot: number;
  depth: number;
  offset: number;
};
export type OpeningInterval<T> = { f: T; start: number; end: number };

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
export const isOpening = (f?: Partial<Pick<Furniture, 'type'>>): boolean =>
  /^(window|door)/.test(f?.type || '');
export function wallCentreLines(
  legacy: LegacyWall[] = [],
  angled: Pick<Wall, 'id' | 'start' | 'end' | 'thickness'>[] = [],
  demolished: string[] = [],
): CentreLine[] {
  const lines: CentreLine[] = [];
  legacy.forEach((w, index) => {
    if (demolished.includes('w' + index)) return;
    const horizontal = Math.abs(w[2] - w[0]) >= Math.abs(w[3] - w[1]);
    const p = horizontal ? { x: w[0], y: (w[1] + w[3]) / 2 } : { x: (w[0] + w[2]) / 2, y: w[1] };
    const q = horizontal ? { x: w[2], y: p.y } : { x: p.x, y: w[3] };
    lines.push({
      id: `legacy-${index}`,
      p,
      q,
      thickness: horizontal ? Math.abs(w[3] - w[1]) : Math.abs(w[2] - w[0]),
      legacy: true,
    });
  });
  angled.forEach((w, index) =>
    lines.push({
      id: w.id || `angled-${index}`,
      p: w.start,
      q: w.end,
      thickness: w.thickness || 180,
      legacy: false,
    }),
  );
  return lines;
}
export function projectToWall<W extends Pick<CentreLine, 'p' | 'q'>>(
  x: number,
  y: number,
  wall: W,
): (W & Projection) | null {
  const dx = wall.q.x - wall.p.x,
    dy = wall.q.y - wall.p.y;
  const length = Math.hypot(dx, dy);
  if (length < 1) return null;
  const t = clamp(((x - wall.p.x) * dx + (y - wall.p.y) * dy) / (length * length), 0, 1);
  const px = wall.p.x + dx * t,
    py = wall.p.y + dy * t;
  return {
    ...wall,
    x: px,
    y: py,
    t,
    length,
    angle: (Math.atan2(dy, dx) * 180) / Math.PI,
    distance: Math.hypot(x - px, y - py),
  };
}
export function closestWall(
  x: number,
  y: number,
  walls: CentreLine[],
  maxDistance: number = Infinity,
): WallProjection | null {
  let best: WallProjection | null = null;
  for (const wall of walls) {
    const projected = projectToWall(x, y, wall);
    if (
      projected &&
      projected.distance <= maxDistance &&
      (!best || projected.distance < best.distance)
    )
      best = projected;
  }
  return best;
}
export function placeOpening(
  f: Pick<Furniture, 'cx' | 'cy' | 'w'>,
  walls: CentreLine[],
  maxDistance: number = Infinity,
): OpeningPlacement | null {
  const nearest = closestWall(f.cx, f.cy, walls, maxDistance);
  if (!nearest) return null;

  const length = Math.max(50, Math.min(f.w, nearest.length));
  if (nearest.length < length || nearest.length < 100) return null;
  const offset = clamp(nearest.t * nearest.length, length / 2, nearest.length - length / 2);
  const dx = (nearest.q.x - nearest.p.x) / nearest.length,
    dy = (nearest.q.y - nearest.p.y) / nearest.length;
  return {
    wallId: nearest.id,
    cx: nearest.p.x + dx * offset,
    cy: nearest.p.y + dy * offset,
    rot: nearest.angle,
    depth: nearest.thickness,
    offset,
  };
}
export function openingInterval<T extends Pick<Furniture, 'cx' | 'cy' | 'rot' | 'w'>>(
  f: T,
  wall: Pick<CentreLine, 'p' | 'q' | 'thickness'>,
  tolerance: number = 140,
): OpeningInterval<T> | null {
  const p = projectToWall(f.cx, f.cy, wall);
  if (!p || p.distance > Math.max(tolerance, wall.thickness / 2 + 60)) return null;
  const angle = (((f.rot || 0) - p.angle) * Math.PI) / 180;
  if (Math.abs(Math.sin(angle)) > 0.25) return null;
  const start = p.t * p.length - f.w / 2,
    end = p.t * p.length + f.w / 2;
  if (start < -2 || end > p.length + 2) return null;
  return { f, start: clamp(start, 0, p.length), end: clamp(end, 0, p.length) };
}
