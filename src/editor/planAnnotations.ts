import type { Polygon, Rect } from '../types/project.ts';

export type PolygonRings = Polygon | Polygon[];
export type PolygonShape = { poly: Polygon; weight?: number };
export type TextMeasure = (
  text: string | null | undefined,
  size: number,
  weight?: number,
) => number;
export type TextContext = Pick<CanvasRenderingContext2D, 'font' | 'measureText'>;
export type RoomLabelPlacement = {
  x: number;
  y: number;
  size: number;
  areaSize: number;
  lines: string[];
  area: string;
  width: number;
  height: number;
  fits: boolean;
};
export type RoomLabelLine = {
  text: string;
  x: number;
  y: number;
  size: number;
  name: boolean;
};
export type FurnitureLabelFit = {
  text: string;
  size: number;
  x: number;
  y: number;
  truncated: boolean;
};
type DimensionSegment = {
  index: number;
  start: number;
  end: number;
  length: number;
  mid: number;
  text: string;
};
export type DimensionLabel = DimensionSegment & {
  row: number;
  size: number;
  width: number;
  inside: boolean;
};
type LabelVariant = {
  size: number;
  areaSize: number;
  lines: string[];
  withArea: boolean;
  width: number;
  height: number;
  penalty: number;
};
type PreparedShape = { poly: Polygon; weight: number; bounds: Rect; rectangle: boolean };
type RoomCandidate = { x: number; y: number; clear: number; distance: number };
type Cell = { x: number; y: number; h: number; d: number; max: number };

const WIDE =
  /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/u;
const NARROW = /[ijlI.,:;'|!()[\]{}tf]/;
const BROAD = /[mwMW@%]/;
const EPSILON = 1e-6;

export function estimateTextWidth(text: string | null | undefined, weight: number = 400): number {
  let em = 0;
  for (const char of String(text ?? '')) {
    if (WIDE.test(char)) em += 1;
    else if (char === ' ') em += 0.28;
    else if (NARROW.test(char)) em += 0.3;
    else if (BROAD.test(char)) em += 0.86;
    else if (/[0-9]/.test(char)) em += 0.57;
    else if (char !== char.toLowerCase()) em += 0.68;
    else em += 0.55;
  }
  return em * (weight >= 600 ? 1.05 : 1);
}

export function createTextMeasurer(
  fontFamily: string = 'sans-serif',
  contextFactory: (() => TextContext | null | undefined) | null = null,
): TextMeasure {
  const cache = new Map<string, number>();
  let context: TextContext | null | undefined;
  return (text, size, weight = 400) => {
    const value = String(text ?? '');
    const key = `${weight}|${value}`;
    let unit = cache.get(key);
    if (unit === undefined) {
      if (context === undefined) {
        try {
          context = contextFactory?.() || null;
        } catch {
          context = null;
        }
      }
      if (context) {
        context.font = `${weight} 100px ${fontFamily}`;
        unit = context.measureText(value).width / 100;
      } else unit = estimateTextWidth(value, weight);
      if (cache.size > 5000) cache.clear();
      cache.set(key, unit);
    }
    return unit * size;
  };
}

export const defaultMeasure: TextMeasure = (text, size, weight = 400) =>
  estimateTextWidth(text, weight) * size;

export function polygonBounds(poly: Polygon): Rect {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const [x, y] of poly) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}

export function pointInPolygon(x: number, y: number, poly: Polygon): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i],
      [bx, by] = poly[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

function segmentDistanceSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  let dx = bx - ax,
    dy = by - ay,
    x = ax,
    y = ay;
  if (dx || dy) {
    const t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy);
    if (t > 1) {
      x = bx;
      y = by;
    } else if (t > 0) {
      x += dx * t;
      y += dy * t;
    }
  }
  dx = px - x;
  dy = py - y;
  return dx * dx + dy * dy;
}

export function signedDistance(x: number, y: number, rings: PolygonRings): number {
  const list = (Array.isArray(rings[0]?.[0]) ? rings : [rings]) as Polygon[];
  let inside = false,
    min = Infinity;
  for (const ring of list) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[i],
        [bx, by] = ring[j];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
      min = Math.min(min, segmentDistanceSq(x, y, ax, ay, bx, by));
    }
  }
  return (inside ? 1 : -1) * Math.sqrt(min);
}

function heapPush(heap: Cell[], item: Cell): void {
  heap.push(item);
  let i = heap.length - 1;
  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (heap[parent].max >= item.max) break;
    heap[i] = heap[parent];
    i = parent;
  }
  heap[i] = item;
}

function heapPop(heap: Cell[]): Cell {
  const top = heap[0],
    last = heap.pop()!;
  if (heap.length) {
    let i = 0;
    const length = heap.length;
    for (;;) {
      let child = 2 * i + 1;
      if (child >= length) break;
      if (child + 1 < length && heap[child + 1].max > heap[child].max) child++;
      if (heap[child].max <= last.max) break;
      heap[i] = heap[child];
      i = child;
    }
    heap[i] = last;
  }
  return top;
}

export function poleOfInaccessibility(
  distance: (x: number, y: number) => number,
  bounds: Rect,
  precision: number = 1,
): { x: number; y: number; d: number } {
  const [x0, y0, x1, y1] = bounds,
    width = x1 - x0,
    height = y1 - y0,
    size = Math.max(Math.min(width, height), Math.max(width, height) / 64);
  if (!(Math.min(width, height) > 0)) return { x: x0, y: y0, d: distance(x0, y0) };
  const cell = (x: number, y: number, h: number): Cell => {
    const d = distance(x, y);
    return { x, y, h, d, max: d + h * Math.SQRT2 };
  };
  const heap: Cell[] = [],
    h = size / 2;
  for (let x = x0; x < x1; x += size)
    for (let y = y0; y < y1; y += size) heapPush(heap, cell(x + h, y + h, h));
  let best = cell(x0 + width / 2, y0 + height / 2, 0);
  let guard = 0;
  while (heap.length && guard++ < 20000) {
    const next = heapPop(heap);
    if (next.d > best.d) best = next;
    if (next.max - best.d <= precision) continue;
    const half = next.h / 2;
    heapPush(heap, cell(next.x - half, next.y - half, half));
    heapPush(heap, cell(next.x + half, next.y - half, half));
    heapPush(heap, cell(next.x - half, next.y + half, half));
    heapPush(heap, cell(next.x + half, next.y + half, half));
  }
  return { x: best.x, y: best.y, d: best.d };
}

export function polylabel(rings: PolygonRings, precision: number = 1): [number, number, number] {
  const list = (Array.isArray(rings[0]?.[0]) ? rings : [rings]) as Polygon[];
  const pole = poleOfInaccessibility(
    (x, y) => signedDistance(x, y, list),
    polygonBounds(list[0]),
    precision,
  );
  return [pole.x, pole.y, pole.d];
}

function segmentCrossesBox(ax: number, ay: number, bx: number, by: number, box: Rect): boolean {
  const [x0, y0, x1, y1] = box;
  let t0 = 0,
    t1 = 1;
  const dx = bx - ax,
    dy = by - ay;
  const clip = (p: number, q: number): boolean => {
    if (Math.abs(p) < EPSILON) return q > EPSILON;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };
  return (
    clip(-dx, ax - x0) &&
    clip(dx, x1 - ax) &&
    clip(-dy, ay - y0) &&
    clip(dy, y1 - ay) &&
    t1 - t0 > EPSILON
  );
}

function shrinkBox(box: Rect, amount: number = EPSILON * 10): Rect {
  return [box[0] + amount, box[1] + amount, box[2] - amount, box[3] - amount];
}

export function polygonHitsBox(
  poly: Polygon,
  box: Rect,
  bounds: Rect = polygonBounds(poly),
): boolean {
  if (bounds[2] <= box[0] || bounds[0] >= box[2] || bounds[3] <= box[1] || bounds[1] >= box[3])
    return false;
  const inner = shrinkBox(box);
  for (const [x, y] of poly)
    if (x > inner[0] && x < inner[2] && y > inner[1] && y < inner[3]) return true;
  const cx = (box[0] + box[2]) / 2,
    cy = (box[1] + box[3]) / 2;
  if (pointInPolygon(cx, cy, poly)) return true;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++)
    if (segmentCrossesBox(poly[j][0], poly[j][1], poly[i][0], poly[i][1], inner)) return true;
  return false;
}

export function boxInsidePolygon(box: Rect, poly: Polygon): boolean {
  const [x0, y0, x1, y1] = box;
  for (const [x, y] of [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ])
    if (!pointInPolygon(x, y, poly)) return false;
  const inner = shrinkBox(box);
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++)
    if (segmentCrossesBox(poly[j][0], poly[j][1], poly[i][0], poly[i][1], inner)) return false;
  return true;
}

export function splitLabel(
  text: string | null | undefined,
  measure: TextMeasure = defaultMeasure,
  size: number = 1,
  weight: number = 600,
): [string, string] | null {
  const value = String(text ?? '').trim();
  const breaks: number[] = [];
  for (let i = 1; i < value.length; i++)
    if (value[i] === ' ' || value[i - 1] === '-' || value[i - 1] === '/') breaks.push(i);
  const chars = [...value];
  if (!breaks.length && chars.length >= 4 && chars.every((char) => WIDE.test(char)))
    breaks.push(value.indexOf(chars[Math.ceil(chars.length / 2)]));
  let best: { lines: [string, string]; width: number } | null = null;
  for (const at of breaks) {
    const lines: [string, string] = [value.slice(0, at).trim(), value.slice(at).trim()];
    if (!lines[0] || !lines[1]) continue;
    const width = Math.max(...lines.map((line) => measure(line, size, weight)));
    if (!best || width < best.width) best = { lines, width };
  }
  return best ? best.lines : null;
}

export function truncateLabel(
  text: string | null | undefined,
  maxWidth: number,
  measure: TextMeasure = defaultMeasure,
  size: number = 1,
  weight: number = 400,
): string {
  const chars = [...String(text ?? '').trim()];
  if (measure(chars.join(''), size, weight) <= maxWidth) return chars.join('');
  let count = chars.length - 1;
  while (
    count > 0 &&
    measure(chars.slice(0, count).join('').trimEnd() + '\u2026', size, weight) > maxWidth
  )
    count--;
  if (count <= 0) return '';
  return chars.slice(0, count).join('').trimEnd() + '\u2026';
}

function labelVariants({
  name,
  area,
  measure,
  maxSize,
  minSize,
}: {
  name: string;
  area: string;
  measure: TextMeasure;
  maxSize: number;
  minSize: number;
}): LabelVariant[] {
  const sizes: number[] = [];
  for (let size = maxSize; size > minSize + 1; size *= 0.9) sizes.push(Math.round(size));
  sizes.push(minSize);
  const split = splitLabel(name, measure, 1, 600);
  const variants: LabelVariant[] = [];
  sizes.forEach((size, step) => {
    const areaSize = Math.round(size * 0.7);
    const layouts: [string[], number][] = [[[name], 0]];
    if (split) layouts.push([split, 0.45]);
    for (const [lines, linePenalty] of layouts)
      for (const withArea of area ? [true, false] : [false]) {
        const width = Math.max(
          ...lines.map((line) => measure(line, size, 600)),
          withArea ? measure(area, areaSize, 400) : 0,
        );
        const height = lines.length * size * 1.15 + (withArea ? areaSize * 1.3 : 0);
        variants.push({
          size,
          areaSize,
          lines,
          withArea,
          width,
          height,
          penalty: step * 0.25 + linePenalty + (withArea || !area ? 0 : 1.4),
        });
      }
  });
  return variants.sort((a, b) => a.penalty - b.penalty);
}

function prepareShapes(shapes: (Polygon | PolygonShape)[]): PreparedShape[] {
  return shapes
    .map((shape) => {
      const poly = Array.isArray(shape) ? shape : shape.poly;
      if (!poly || poly.length < 3) return null;
      const bounds = polygonBounds(poly);
      const rectangle =
        poly.length === 4 &&
        poly.every(
          ([x, y]) =>
            (Math.abs(x - bounds[0]) < 0.5 || Math.abs(x - bounds[2]) < 0.5) &&
            (Math.abs(y - bounds[1]) < 0.5 || Math.abs(y - bounds[3]) < 0.5),
        );
      return {
        poly,
        weight: Array.isArray(shape) ? 1 : (shape.weight ?? 1),
        bounds,
        rectangle,
      };
    })
    .filter(Boolean) as PreparedShape[];
}

function coverage(box: Rect, obstacles: PreparedShape[]): number {
  const boxArea = (box[2] - box[0]) * (box[3] - box[1]);
  if (!(boxArea > 0)) return 0;
  let total = 0;
  for (const o of obstacles) {
    const x0 = Math.max(box[0], o.bounds[0]),
      y0 = Math.max(box[1], o.bounds[1]),
      x1 = Math.min(box[2], o.bounds[2]),
      y1 = Math.min(box[3], o.bounds[3]);
    if (x1 <= x0 || y1 <= y0) continue;
    if (o.rectangle) {
      total += (((x1 - x0) * (y1 - y0)) / boxArea) * o.weight;
      continue;
    }
    const columns = 8,
      rows = 4;
    let hits = 0;
    for (let i = 0; i < columns; i++)
      for (let j = 0; j < rows; j++)
        if (
          pointInPolygon(
            x0 + ((x1 - x0) * (i + 0.5)) / columns,
            y0 + ((y1 - y0) * (j + 0.5)) / rows,
            o.poly,
          )
        )
          hits++;
    total += ((hits / (columns * rows)) * (x1 - x0) * (y1 - y0) * o.weight) / boxArea;
  }
  return Math.min(1, total);
}

export function placeRoomLabel({
  poly,
  name,
  area = '',
  blocked = [],
  obstacles = [],
  measure = defaultMeasure,
  maxSize = 250,
  minSize = 120,
  padding = 50,
}: {
  poly: Polygon;
  name: string | null | undefined;
  area?: string;
  blocked?: (Polygon | PolygonShape)[];
  obstacles?: PolygonShape[];
  measure?: TextMeasure;
  maxSize?: number;
  minSize?: number;
  padding?: number;
}): RoomLabelPlacement | null {
  if (!poly || poly.length < 3 || !String(name ?? '').trim()) return null;
  const label = String(name).trim();
  const walls = prepareShapes(blocked),
    soft = prepareShapes(obstacles);
  const bounds = polygonBounds(poly),
    diagonal = Math.hypot(bounds[2] - bounds[0], bounds[3] - bounds[1]) || 1;
  const clearance = (x: number, y: number): number => {
    let d = signedDistance(x, y, poly);
    for (const wall of walls) {
      if (
        x < wall.bounds[0] - d ||
        x > wall.bounds[2] + d ||
        y < wall.bounds[1] - d ||
        y > wall.bounds[3] + d
      )
        continue;
      d = Math.min(d, -signedDistance(x, y, wall.poly));
    }
    return d;
  };
  const pole = poleOfInaccessibility(clearance, bounds, 5);
  const step = Math.max(60, Math.min(bounds[2] - bounds[0], bounds[3] - bounds[1]) / 12);
  const candidates: RoomCandidate[] = [{ ...pole, clear: pole.d, distance: 0 }];
  for (let x = bounds[0] + step / 2; x < bounds[2]; x += step)
    for (let y = bounds[1] + step / 2; y < bounds[3]; y += step) {
      const clear = clearance(x, y);
      if (clear > minSize * 0.45 + padding)
        candidates.push({ x, y, clear, distance: Math.hypot(x - pole.x, y - pole.y) / diagonal });
    }
  candidates.sort((a, b) => a.distance - b.distance);
  let best: { cost: number; x: number; y: number; variant: LabelVariant } | null = null;
  for (const variant of labelVariants({ name: label, area, measure, maxSize, minSize })) {
    if (best && best.cost <= variant.penalty) break;
    const hw = variant.width / 2 + padding,
      hh = variant.height / 2 + padding;
    for (const c of candidates) {
      const base = variant.penalty + c.distance * 0.8;
      if (best && base >= best.cost) break;
      if (c.clear < Math.min(hw, hh)) continue;
      const box: Rect = [c.x - hw, c.y - hh, c.x + hw, c.y + hh];
      if (!boxInsidePolygon(box, poly)) continue;
      if (walls.some((wall) => polygonHitsBox(wall.poly, box, wall.bounds))) continue;
      const covered = coverage(box, soft);
      const cost = base + (covered > 0 ? 0.4 + covered * 5 : 0);
      if (!best || cost < best.cost) best = { cost, x: c.x, y: c.y, variant };
    }
  }
  if (best) {
    const { variant } = best;
    return {
      x: best.x,
      y: best.y,
      size: variant.size,
      areaSize: variant.areaSize,
      lines: variant.lines,
      area: variant.withArea ? area : '',
      width: variant.width,
      height: variant.height,
      fits: true,
    };
  }
  const room =
    pole.d > 0 ? pole : poleOfInaccessibility((x, y) => signedDistance(x, y, poly), bounds, 5);
  if (!(room.d > minSize * 0.5)) return null;
  const text = truncateLabel(label, Math.max(0, (room.d - padding) * 2), measure, minSize, 600);
  if ([...text.replace('\u2026', '')].length < 3) return null;
  return {
    x: room.x,
    y: room.y,
    size: minSize,
    areaSize: Math.round(minSize * 0.7),
    lines: [text],
    area: '',
    width: measure(text, minSize, 600),
    height: minSize * 1.15,
    fits: false,
  };
}

export function roomLabelLines(
  placement: Pick<RoomLabelPlacement, 'x' | 'y' | 'size' | 'areaSize' | 'lines' | 'area'>,
): RoomLabelLine[] {
  const { x, y, size, areaSize, lines, area } = placement;
  const total = lines.length * size * 1.15 + (area ? areaSize * 1.3 : 0);
  const top = y - total / 2;
  const rows: RoomLabelLine[] = lines.map((text, i) => ({
    text,
    x,
    y: top + size * 1.15 * (i + 0.5),
    size,
    name: true,
  }));
  if (area)
    rows.push({
      text: area,
      x,
      y: top + lines.length * size * 1.15 + areaSize * 0.65,
      size: areaSize,
      name: false,
    });
  return rows;
}

export function fitFurnitureLabel({
  text,
  w,
  d,
  rot = 0,
  zone = null,
  measure = defaultMeasure,
  sizes = [140, 120, 100],
  padding = 0.06,
  minVisible = 4,
}: {
  text: string | null | undefined;
  w: number;
  d: number;
  rot?: number;
  zone?: Rect | null;
  measure?: TextMeasure;
  sizes?: number[];
  padding?: number;
  minVisible?: number;
}): FurnitureLabelFit | null {
  const label = String(text ?? '').trim();
  if (!label || !(w > 0) || !(d > 0)) return null;
  const a = ((Number(rot) || 0) * Math.PI) / 180,
    cos = Math.abs(Math.cos(a)),
    sin = Math.abs(Math.sin(a));
  const regions: Rect[] = [];
  const full: Rect = [-w / 2, -d / 2, w / 2, d / 2];
  regions.push(zone || full);
  const inset = (r: Rect): Rect => {
    const pad = Math.min(r[2] - r[0], r[3] - r[1]) * padding + 12;
    return [r[0] + pad, r[1] + pad, r[2] - pad, r[3] - pad];
  };
  const fits = (r: Rect, width: number, height: number): boolean => {
    const [x0, y0, x1, y1] = inset(r);
    const ex = (cos * width + sin * height) / 2,
      ey = (sin * width + cos * height) / 2;
    return ex <= (x1 - x0) / 2 && ey <= (y1 - y0) / 2;
  };
  const result = (r: Rect, size: number, value: string): FurnitureLabelFit => ({
    text: value,
    size,
    x: (r[0] + r[2]) / 2,
    y: (r[1] + r[3]) / 2,
    truncated: value !== label,
  });
  for (const size of sizes) {
    const width = measure(label, size),
      height = size * 1.05;
    for (const r of regions) if (fits(r, width, height)) return result(r, size, label);
  }
  const size = sizes.at(-1)!,
    height = size * 1.05;
  const region = regions.reduce((a, b) =>
    (a[2] - a[0]) * (a[3] - a[1]) >= (b[2] - b[0]) * (b[3] - b[1]) ? a : b,
  );
  const [x0, y0, x1, y1] = inset(region);
  const limits: number[] = [];
  if (cos > EPSILON) limits.push((x1 - x0 - sin * height) / cos);
  if (sin > EPSILON) limits.push((y1 - y0 - cos * height) / sin);
  const maxWidth = Math.min(...limits);
  if (!(maxWidth > 0) || !fits(region, 0, height)) return null;
  const value = truncateLabel(label, maxWidth, measure, size);
  const visible = [...value.replace(/\u2026$/, '')].length;
  if (visible < Math.min(minVisible, [...label].length) || visible < [...label].length * 0.5)
    return null;
  return result(region, size, value);
}

export function mergeShortSegments(points: number[], minimum: number = 30): number[] {
  const sorted = [...points].sort((a, b) => a - b);
  if (sorted.length < 3) return sorted;
  const kept = [sorted[0]];
  for (let i = 1; i < sorted.length - 1; i++)
    if (sorted[i] - kept.at(-1)! >= minimum && sorted.at(-1)! - sorted[i] >= minimum)
      kept.push(sorted[i]);
  kept.push(sorted.at(-1)!);
  return kept;
}

export function layoutDimensionText(
  points: number[],
  {
    measure = defaultMeasure,
    size = 170,
    minSize = 130,
    padding = 40,
    gap = 50,
  }: {
    measure?: TextMeasure;
    size?: number;
    minSize?: number;
    padding?: number;
    gap?: number;
  } = {},
): DimensionLabel[] {
  const segments: DimensionSegment[] = points.slice(1).map((end, i) => {
    const start = points[i],
      length = end - start,
      text = String(Math.round(length));
    return { index: i, start, end, length, mid: (start + end) / 2, text };
  });
  const placed: DimensionLabel[] = [];
  const rows: [number, number][][] = [[], []];
  const free = (row: number, from: number, to: number): boolean =>
    rows[row].every(([a, b]) => to + gap <= a || from - gap >= b);
  const take = (segment: DimensionSegment, row: number, labelSize: number, width: number): void => {
    const from = segment.mid - width / 2,
      to = segment.mid + width / 2;
    rows[row].push([from, to]);
    placed.push({
      ...segment,
      row,
      size: labelSize,
      width,
      inside: row === 0 && width + padding * 2 <= segment.length,
    });
  };
  const pending: { segment: DimensionSegment; width: number }[] = [];
  for (const segment of segments) {
    if (segment.length <= 0) continue;
    const full = measure(segment.text, size),
      small = measure(segment.text, minSize);
    if (full + padding * 2 <= segment.length) take(segment, 0, size, full);
    else if (small + padding * 2 <= segment.length) take(segment, 0, minSize, small);
    else pending.push({ segment, width: small });
  }
  pending.sort((a, b) => b.segment.length - a.segment.length);
  for (const { segment, width } of pending) {
    const from = segment.mid - width / 2,
      to = segment.mid + width / 2;
    if (free(1, from, to)) take(segment, 1, minSize, width);
  }
  return placed.sort((a, b) => a.index - b.index);
}
