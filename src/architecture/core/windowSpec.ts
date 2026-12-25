import type { Furniture, LegacyWall, Pair, Rect } from '../../types/project.ts';

export type WindowFields = Partial<
  Pick<
    Furniture,
    | 'type'
    | 'sillHeight'
    | 'windowHeight'
    | 'sections'
    | 'sillProjection'
    | 'sillThickness'
    | 'sillExtend'
  >
>;
export type WindowPlacement = Pick<Furniture, 'type' | 'cx' | 'cy' | 'w' | 'd' | 'rot'>;
export type SillBoard = { projection: number; thickness: number; extend: number };
export type WindowSpec = {
  sill: number;
  height: number;
  head: number;
  sections: number;
  board: SillBoard | null;
};
export type WindowInfill = { horiz: boolean; lo: number; hi: number; cross: Pair; spans: Pair[] };
export type SillBoardOptions = {
  horiz?: boolean | null;
  centre?: number;
  half?: number;
  sign?: number;
};

const DEFAULT_HEAD = 2350;
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export const isWindow = (f?: Partial<Pick<Furniture, 'type'>>): boolean =>
  typeof f?.type === 'string' && f.type.startsWith('window');
export const isBayWindow = (f?: Partial<Pick<Furniture, 'type'>>): boolean =>
  f?.type === 'windowbay' || f?.type === 'windowproject';
export const isStandardWindow = (f?: Partial<Pick<Furniture, 'type'>>): boolean =>
  isWindow(f) && !isBayWindow(f);
export const sashHinges = ['unspecified', 'left', 'right'] as const;
export type SashHinge = (typeof sashHinges)[number];
export const sashSides = ['auto', 'front', 'back'] as const;
export type SashSide = (typeof sashSides)[number];
export const supportsSashSwing = (f?: Partial<Pick<Furniture, 'type'>>): boolean =>
  (['window', 'windowbuilt', 'windowwide'] as (string | undefined)[]).includes(f?.type);

export function defaultSill(type: string): number {
  if (type === 'windowwide') return 50;
  if (type === 'windowbay') return 480;
  return 850;
}

export function defaultSections(type: string): number {
  if (type === 'window') return 1;
  if (type === 'windowcorner') return 3;
  return 2;
}

export function windowSpec(f: WindowFields = {}): WindowSpec {
  const type = f.type || 'window';
  const sill = finite(f.sillHeight) ? clamp(Math.round(f.sillHeight), 0, 5000) : defaultSill(type);
  const height =
    finite(f.windowHeight) && f.windowHeight >= 100
      ? clamp(Math.round(f.windowHeight), 100, 6000)
      : Math.max(100, DEFAULT_HEAD - sill);
  const sections =
    finite(f.sections) && f.sections >= 1
      ? clamp(Math.round(f.sections), 1, 12)
      : defaultSections(type);
  const projection = finite(f.sillProjection) ? clamp(Math.round(f.sillProjection), 0, 1500) : 0;
  const thickness =
    finite(f.sillThickness) && f.sillThickness > 0
      ? clamp(Math.round(f.sillThickness), 5, 200)
      : 30;
  const extend = finite(f.sillExtend) ? clamp(Math.round(f.sillExtend), 0, 500) : 0;
  return {
    sill,
    height,
    head: sill + height,
    sections,
    board:
      projection > 0 && sill > 0
        ? { projection, thickness: Math.min(thickness, sill), extend }
        : null,
  };
}

export const windowAlongX = (f: Pick<Furniture, 'rot'>): boolean | null => {
  const angle = (((f.rot || 0) % 180) + 180) % 180;
  if (Math.min(angle, 180 - angle) < 0.1) return true;
  if (Math.abs(angle - 90) < 0.1) return false;
  return null;
};

export function subtractIntervals(lo: number, hi: number, covered: Pair[] = []): Pair[] {
  const parts = covered
    .map(([a, b]): Pair => [Math.max(lo, Math.min(a, b)), Math.min(hi, Math.max(a, b))])
    .filter(([a, b]) => b > a)
    .sort((p, q) => p[0] - q[0]);
  const out: Pair[] = [];
  let cursor = lo;
  for (const [a, b] of parts) {
    if (a > cursor + 1) out.push([cursor, a]);
    cursor = Math.max(cursor, b);
  }
  if (hi > cursor + 1) out.push([cursor, hi]);
  return out;
}

export function windowInfill(
  f: WindowPlacement,
  walls: LegacyWall[] = [],
  covered: Pair[] = [],
  tolerance: number = 30,
): WindowInfill | null {
  if (!isStandardWindow(f) || !(f.w > 0)) return null;
  const horiz = windowAlongX(f);
  if (horiz === null) return null;
  const centre = horiz ? f.cy : f.cx;
  const lo = (horiz ? f.cx : f.cy) - f.w / 2,
    hi = lo + f.w;
  const touching = walls.filter((w) => {
    if (!Array.isArray(w) || w.length < 4) return false;
    const c0 = horiz ? Math.min(w[1], w[3]) : Math.min(w[0], w[2]);
    const c1 = horiz ? Math.max(w[1], w[3]) : Math.max(w[0], w[2]);
    if (centre < c0 - tolerance || centre > c1 + tolerance) return false;
    const a0 = horiz ? Math.min(w[0], w[2]) : Math.min(w[1], w[3]);
    const a1 = horiz ? Math.max(w[0], w[2]) : Math.max(w[1], w[3]);
    return a0 <= hi + tolerance && a1 >= lo - tolerance;
  });
  const parallel = touching.filter((w) => Math.abs(w[2] - w[0]) >= Math.abs(w[3] - w[1]) === horiz);
  if (!parallel.length) return null;
  const cross = parallel.reduce<Pair>(
    ([a, b], w) =>
      horiz
        ? [Math.min(a, w[1], w[3]), Math.max(b, w[1], w[3])]
        : [Math.min(a, w[0], w[2]), Math.max(b, w[0], w[2])],
    [Infinity, -Infinity],
  );
  const thickness = cross[1] - cross[0];
  const bounds = touching
    .filter((w) => {
      const width = horiz ? Math.abs(w[3] - w[1]) : Math.abs(w[2] - w[0]);
      return width <= thickness + 2 * tolerance;
    })
    .map((w): Pair =>
      horiz
        ? [Math.min(w[0], w[2]), Math.max(w[0], w[2])]
        : [Math.min(w[1], w[3]), Math.max(w[1], w[3])],
    );
  if (
    !bounds.some(([a, b]) => a <= lo + tolerance && b >= lo - tolerance) ||
    !bounds.some(([a, b]) => a <= hi + tolerance && b >= hi - tolerance)
  )
    return null;
  return { horiz, lo, hi, cross, spans: subtractIntervals(lo, hi, covered) };
}

export function interiorSign(
  f: Pick<Furniture, 'cx' | 'cy' | 'rot' | 'd'>,
  inside: ((x: number, y: number) => boolean) | undefined,
  horiz: boolean | null = windowAlongX(f),
  half: number = (f.d || 200) / 2,
  probe: number = 150,
): number {
  if (typeof inside !== 'function') return 0;
  const nx = horiz ? 0 : 1,
    ny = horiz ? 1 : 0,
    r = half + probe;
  const plus = !!inside(f.cx + nx * r, f.cy + ny * r);
  const minus = !!inside(f.cx - nx * r, f.cy - ny * r);
  if (plus === minus) return 0;
  return plus ? 1 : -1;
}

export function sillBoardRects(
  f: Pick<Furniture, 'cx' | 'cy' | 'rot' | 'd' | 'w'>,
  spec: Pick<WindowSpec, 'board'> | null | undefined,
  {
    horiz = windowAlongX(f),
    centre = horiz ? f.cy : f.cx,
    half = (f.d || 200) / 2,
    sign = 1,
  }: SillBoardOptions = {},
): Rect[] {
  const board = spec?.board;
  if (!board || !sign) return [];
  const a = horiz ? f.cx : f.cy;
  const face = centre + sign * half,
    edge = face + sign * board.projection;
  const along = (w0: number, w1: number, c0: number, c1: number): Rect =>
    horiz
      ? [w0, Math.min(c0, c1), w1, Math.max(c0, c1)]
      : [Math.min(c0, c1), w0, Math.max(c0, c1), w1];
  return [
    along(a - f.w / 2, a + f.w / 2, centre, face),
    along(a - f.w / 2 - board.extend, a + f.w / 2 + board.extend, face, edge),
  ];
}
