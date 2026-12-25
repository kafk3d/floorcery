import type {
  FullArchitecture,
  Furniture,
  LegacyWall,
  Measure,
  Pair,
  Polygon,
  Rect,
  Room,
} from '../types/project.ts';

export function houseBounds(rooms: Pick<Room, 'poly'>[]): [number, number, number, number] {
  const points = rooms.flatMap((r) => r.poly);
  if (!points.length) return [0, 0, 8000, 6000];
  return [
    Math.min(...points.map((p) => p[0])),
    Math.min(...points.map((p) => p[1])),
    Math.max(...points.map((p) => p[0])),
    Math.max(...points.map((p) => p[1])),
  ];
}
export function resizeArchitecture(
  architecture: FullArchitecture,
  furniture: Furniture[],
  measures: Measure[],
  width: number,
  depth: number,
  areas: Polygon[] = [],
): FullArchitecture {
  const [x, y, x1, y1] = houseBounds(architecture.rooms),
    sx = width / (x1 - x),
    sy = depth / (y1 - y);
  const point = (p: readonly number[]): Pair => [x + (p[0] - x) * sx, y + (p[1] - y) * sy];
  const rect = <T extends Rect | LegacyWall>(r: T): T =>
    [
      ...point(r.slice(0, 2) as number[]),
      ...point(r.slice(2, 4) as number[]),
      ...r.slice(4),
    ] as unknown as T;
  architecture.walls = architecture.walls.map(rect);
  architecture.windows = architecture.windows.map(rect);
  architecture.slides.forEach((s) => (s.rect = rect(s.rect)));
  architecture.doors.forEach((d) => {
    d.rect = rect(d.rect);
    d.h = point(d.h);
    d.len *= Math.hypot(d.c[0] * sx, d.c[1] * sy);
  });
  architecture.rooms.forEach((r) => {
    r.poly = r.poly.map(point);
    if (r.at) r.at = point(r.at);
  });

  furniture.forEach((f) => {
    [f.cx, f.cy] = point([f.cx, f.cy]);
    if (/^(door|window|wall)/.test(f.type)) {
      const a = ((f.rot as number) * Math.PI) / 180;
      f.w *= Math.hypot(Math.cos(a) * sx, Math.sin(a) * sy);
      f.d *= Math.hypot(Math.sin(a) * sx, Math.cos(a) * sy);
    }
  });
  measures.forEach((m) => {
    [m.a.x, m.a.y] = point([m.a.x, m.a.y]);
    [m.b.x, m.b.y] = point([m.b.x, m.b.y]);
  });
  areas.forEach((poly, index) => (areas[index] = poly.map(point)));
  return architecture;
}
