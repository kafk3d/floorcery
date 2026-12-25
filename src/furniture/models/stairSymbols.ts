import type { Furniture, Pair, Point, Polygon, Rect } from '../../types/project.ts';
import {
  cutHeight,
  isStair,
  stairGeometry,
  type StairContext,
  type StairFurniture,
  type StairGeometry,
  type StairRect,
} from './stairSpec.ts';

export type StairLabels = { up: string };
export type StairCut = { from: Pair; to: Pair; forward: Point };

export const stairLabels: StairLabels = { up: 'UP' };
export const setStairLabels = (labels: Partial<StairLabels>): StairLabels =>
  Object.assign(stairLabels, labels);

const n = (value: number): number => Math.round(value * 10) / 10;
const points = (list: Pair[]): string => list.map(([x, y]) => `${n(x)},${n(y)}`).join(' ');
const escape = (value: string): string =>
  String(value).replace(
    /[&<>"']/g,
    (c) =>
      (
        { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<
          string,
          string
        >
      )[c],
  );

function grow(polygon: Polygon, amount: number): Pair[] {
  const signed =
    polygon.reduce((sum, [x, y], i) => {
      const [nx, ny] = polygon[(i + 1) % polygon.length];
      return sum + x * ny - nx * y;
    }, 0) / 2;
  const sign = signed > 0 ? 1 : -1;
  const normal = ([ax, ay]: Pair, [bx, by]: Pair): Pair => {
    const length = Math.hypot(bx - ax, by - ay) || 1;
    return [(sign * (by - ay)) / length, (sign * -(bx - ax)) / length];
  };
  return polygon.map((point, i): Pair => {
    const previous = polygon[(i + polygon.length - 1) % polygon.length],
      next = polygon[(i + 1) % polygon.length];
    const a = normal(previous, point),
      b = normal(point, next);
    return [point[0] + (a[0] + b[0]) * amount, point[1] + (a[1] + b[1]) * amount];
  });
}

function breakLine(from: Pair, to: Pair, forward: Point, jag: number): Pair[] {
  const ux = to[0] - from[0],
    uy = to[1] - from[1];
  const at = (t: number, offset: number): Pair => [
    from[0] + ux * t + forward.x * offset,
    from[1] + uy * t + forward.y * offset,
  ];
  return [at(0, 0), at(0.4, 0), at(0.47, jag), at(0.53, -jag), at(0.6, 0), at(1, 0)];
}

function cutEdge(geometry: StairGeometry): StairCut | null {
  const limit = cutHeight;
  for (const flight of geometry.flights) {
    for (let i = 0; i < flight.treads.length; i++) {
      const tread: StairRect = flight.treads[i];
      if (geometry.heightOf(tread.level) <= limit) continue;
      const along = i * (flight.length / flight.count),
        half = flight.width / 2,
        perp = flight.left;
      const base: Pair = [
        flight.origin.x + flight.dir.x * along,
        flight.origin.y + flight.dir.y * along,
      ];
      return {
        from: [base[0] + perp.x * half, base[1] + perp.y * half],
        to: [base[0] - perp.x * half, base[1] - perp.y * half],
        forward: flight.dir,
      };
    }
    const landing = geometry.landing;
    if (landing && flight === geometry.flights[0] && geometry.heightOf(landing.level) > limit) {
      const half = flight.width / 2,
        perp = flight.left,
        base: Pair = [
          flight.origin.x + flight.dir.x * flight.length,
          flight.origin.y + flight.dir.y * flight.length,
        ];
      return {
        from: [base[0] + perp.x * half, base[1] + perp.y * half],
        to: [base[0] - perp.x * half, base[1] - perp.y * half],
        forward: flight.dir,
      };
    }
  }
  return null;
}

export function stairPlanSymbol(
  type: string,
  w: number,
  d: number,
  color: string,
  handDrawn: boolean = false,
  f: Furniture | null = null,
  context: StairContext = {},
): string | null {
  if (!isStair({ type })) return null;
  const item = { ...f, type } as StairFurniture;
  const geometry = stairGeometry(item, context),
    { spec } = geometry,
    ink = handDrawn ? '#3d3833' : '#59665c',
    line = `stroke="${ink}" stroke-width="0.9" vector-effect="non-scaling-stroke" stroke-linejoin="round"`,
    dash = 'stroke-dasharray="7 5"',
    upright = -Math.round(Number(f?.rot) || 0);
  const rect = (r: StairRect, upper: boolean): string =>
    `<rect class="stair-line${upper ? ' stair-upper' : ''}" x="${n(r.x0)}" y="${n(r.y0)}" width="${n(r.x1 - r.x0)}" height="${n(r.y1 - r.y0)}" fill="none" ${line} ${upper ? dash : ''}/>`;
  let markup = `<g class="stair" data-stair-type="${escape(type)}">`;
  markup += `<polygon class="stair-body" points="${points(geometry.outline)}" fill="${escape(color || '#d8bea2')}" ${line}/>`;
  for (const flight of geometry.flights)
    for (const tread of flight.treads)
      markup += rect(tread, geometry.heightOf(tread.level) > cutHeight);
  if (geometry.landing)
    markup += rect(geometry.landing, geometry.heightOf(geometry.landing.level) > cutHeight);
  for (const wedge of geometry.wedges || []) {
    const upper = geometry.heightOf(wedge.level) > cutHeight;
    markup += `<polygon class="stair-line stair-wedge${upper ? ' stair-upper' : ''}" points="${points(wedge.poly)}" fill="none" ${line} ${upper ? dash : ''}/>`;
  }
  if (type === 'stair-spiral') {
    const radius = geometry.w / 2;
    markup += `<circle class="stair-pole" cx="0" cy="0" r="60" fill="#fff" ${line}/>`;
    if (spec.handrail !== 'none')
      markup += `<circle class="stair-rail" cx="0" cy="0" r="${n(radius - 40)}" fill="none" stroke="${ink}" stroke-width="0.7" vector-effect="non-scaling-stroke" opacity=".85"/>`;
  }
  const cut = cutEdge(geometry);
  if (cut)
    markup += `<polyline class="stair-cut" points="${points(breakLine(cut.from, cut.to, cut.forward, Math.min(80, spec.going * 0.4)))}" fill="none" stroke="${ink}" stroke-width="1.4" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`;
  if (spec.handrail !== 'none')
    for (const flight of geometry.flights) {
      const inset = flight.width / 2 - 45;
      for (const side of spec.handrail === 'both' ? [1, -1] : [spec.handrail === 'left' ? 1 : -1]) {
        const a = [
            flight.origin.x + flight.left.x * inset * side,
            flight.origin.y + flight.left.y * inset * side,
          ],
          b = [a[0] + flight.dir.x * flight.length, a[1] + flight.dir.y * flight.length];
        markup += `<path class="stair-rail" d="M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}" fill="none" stroke="${ink}" stroke-width="0.7" vector-effect="non-scaling-stroke" opacity=".85"/>`;
        for (const p of [a, b])
          markup += `<circle class="stair-rail" cx="${n(p[0])}" cy="${n(p[1])}" r="22" fill="#fff" stroke="${ink}" stroke-width="0.7" vector-effect="non-scaling-stroke"/>`;
      }
    }
  if (spec.walkLine) {
    const walk = geometry.walk,
      last = walk.at(-1)!,
      previous = walk.at(-2)!,
      length = Math.hypot(last[0] - previous[0], last[1] - previous[1]) || 1,
      ux = (last[0] - previous[0]) / length,
      uy = (last[1] - previous[1]) / length,
      head = Math.min(170, spec.width * 0.3, length * 0.8),
      half = head * 0.38;
    const stem: Pair[] = [
      ...walk.slice(0, -1),
      [last[0] - ux * head * 0.6, last[1] - uy * head * 0.6],
    ];
    markup += `<polyline class="stair-walk" points="${points(stem)}" fill="none" stroke="${ink}" stroke-width="1.1" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`;
    markup += `<polygon class="stair-walk-head" points="${points([
      last,
      [last[0] - ux * head + uy * half, last[1] - uy * head - ux * half],
      [last[0] - ux * head - uy * half, last[1] - uy * head + ux * half],
    ])}" fill="${ink}" stroke="${ink}" stroke-width="0.6" vector-effect="non-scaling-stroke"/>`;
    const start = walk[0];
    markup += `<circle class="stair-walk-start" cx="${n(start[0])}" cy="${n(start[1])}" r="34" fill="${ink}" stroke="none"/>`;
    const first = geometry.flights[0],
      size = Math.min(110, spec.width * 0.2, spec.going * 0.62),
      label: Pair = first
        ? [
            first.origin.x + first.dir.x * Math.min(first.length * 0.5, spec.going * 1.7),
            first.origin.y + first.dir.y * Math.min(first.length * 0.5, spec.going * 1.7),
          ]
        : [walk[0][0] * 0.55, walk[0][1] * 0.55],
      [tx, ty] = label;
    markup += `<text class="stair-text" x="${n(tx)}" y="${n(ty)}" transform="rotate(${upright} ${n(tx)} ${n(ty)})" font-size="${n(size)}" font-family="Helvetica, Arial, sans-serif" font-weight="600" text-anchor="middle" dominant-baseline="central" fill="${ink}" stroke="#fbf9f4" stroke-width="${n(size * 0.26)}" stroke-linejoin="round" paint-order="stroke" pointer-events="none">${escape(stairLabels.up)} · ${spec.steps}</text>`;
  }
  const box: Pair[] = [
    [-geometry.w / 2 - 70, -geometry.d / 2 - 70],
    [geometry.w / 2 + 70, -geometry.d / 2 - 70],
    [geometry.w / 2 + 70, geometry.d / 2 + 70],
    [-geometry.w / 2 - 70, geometry.d / 2 + 70],
  ];
  if (spec.openingAbove || item.toLevel)
    markup += `<polygon class="stair-opening" points="${points(item.toLevel ? box : grow(geometry.outline, 70))}" fill="none" stroke="${ink}" stroke-width="1.3" stroke-dasharray="16 8" vector-effect="non-scaling-stroke" stroke-linejoin="round" pointer-events="none"/>`;
  return `${markup}</g>`;
}

export function stairLabelZone(f: StairFurniture): Rect | null {
  if (f.type === 'stair-straight') return null;
  const { landing } = stairGeometry(f);
  return landing ? [landing.x0, landing.y0, landing.x1, landing.y1] : null;
}
