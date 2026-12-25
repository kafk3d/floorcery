import type { Furniture, FurniturePatch, Pair, Point, Polygon, Rect } from '../../types/project.ts';
import type { NumberField, PropertyField, SelectField, ToggleField } from '../../types/fields.ts';

export type StairType = 'stair-straight' | 'stair-l' | 'stair-u' | 'stair-spiral';
export type StairTurn = 'left' | 'right';
export type StairHandrail = 'none' | 'left' | 'right' | 'both';
export type StairLandingType = 'landing' | 'winders';
export type StairComfort = 'low' | 'ok' | 'high';
export type StairLimit = { min: number; max: number };
export type StairOptions = {
  turn: readonly StairTurn[];
  handrail: readonly StairHandrail[];
  landingType: readonly StairLandingType[];
};
export type StairDefaults = {
  ceilingHeight: number;
  going: number;
  width: number;
  handrail: StairHandrail;
  turn: StairTurn;
  diameter: number;
};
export type StairFields = Pick<
  Furniture,
  | 'h'
  | 'w'
  | 'd'
  | 'rise'
  | 'steps'
  | 'width'
  | 'going'
  | 'landing'
  | 'landingType'
  | 'diameter'
  | 'turn'
  | 'handrail'
  | 'openRisers'
  | 'walkLine'
  | 'openingAbove'
>;
export type StairSource = Partial<StairFields> & { type: StairType };
export type StairFurniture = Furniture & { type: StairType };
export type StairContext = { ceilingHeight?: number };
export type LevelOption = { value: string; label: string };
export type StairPropertyContext = StairContext & { levels?: readonly LevelOption[] };
export type StairPropertyPatch = FurniturePatch & { stepsAuto?: boolean; matchCeiling?: boolean };
export type StairPatch = Partial<
  Pick<Furniture, 'rise' | 'going' | 'width' | 'landing' | 'steps' | 'diameter'>
>;
export type StairResize = { patch: StairPatch; w: number; d: number };
export type StairFix = { steps: number; cx: number; cy: number; w: number; d: number };
export type StairQuantities = { steps: number; treads: number; rise: number; width: number };
export type StairSize = { w: number; d: number };
export type StairCatalogItem = { w: number; d: number; defaults: FurniturePatch };

export type StairSpec = {
  type: StairType;
  rise: number;
  steps: number;
  stepsAuto: boolean;
  going: number;
  width: number;
  landing: number;
  diameter: number | null;
  landingType: StairLandingType;
  turn: StairTurn;
  handrail: StairHandrail;
  openRisers: boolean;
  walkLine: boolean;
  openingAbove: boolean;
  riser: number;
  sum: number;
  comfort: StairComfort;
};
export type StairRect = { x0: number; y0: number; x1: number; y1: number; level: number };
export type StairFlight = {
  origin: Point;
  dir: Point;
  count: number;
  base: number;
  width: number;
  length: number;
  treads: StairRect[];
  left: Point;
};
export type StairWedge = { poly: Polygon; level: number };
export type StairGeometry = {
  spec: StairSpec;
  w: number;
  d: number;
  treads: number;
  flights: StairFlight[];
  landing: StairRect | null;
  wedges: StairWedge[];
  outline: Polygon;
  walk: Polygon;
  sweep?: number;
  heightOf: (level: number) => number;
  anchor: Point;
};

export const stairTypes: readonly StairType[] = Object.freeze([
  'stair-straight',
  'stair-l',
  'stair-u',
  'stair-spiral',
]);
export const isStair = (item: Pick<Furniture, 'type'> | null | undefined): item is StairFurniture =>
  stairTypes.includes(item?.type as StairType);

export const stairLimits = Object.freeze({
  rise: { min: 1200, max: 5000 },
  steps: { min: 8, max: 30 },
  going: { min: 200, max: 350 },
  width: { min: 600, max: 1500 },
  landing: { min: 600, max: 1500 },
  diameter: { min: 1200, max: 2600 },
});
export const stairOptions: StairOptions = Object.freeze({
  turn: ['left', 'right'],
  handrail: ['none', 'left', 'right', 'both'],
  landingType: ['landing', 'winders'],
});
export const slabAllowance = 250;
export const targetRiser = 175;
export const wellGap = 100;
export const cutHeight = 1200;
export const spiralPole = 60;
export const winderCounts: Partial<Record<StairType, number>> = Object.freeze({
  'stair-l': 3,
  'stair-u': 6,
});
export const comfortRange = Object.freeze({ min: 600, max: 640 });
export const steepRange = Object.freeze({ min: 550, max: 700, maxRiser: 200 });
export const stairDefaults: StairDefaults = Object.freeze({
  ceilingHeight: 2600,
  going: 250,
  width: 900,
  handrail: 'right',
  turn: 'right',
  diameter: 1600,
});

const dotted = (value: string): string =>
  value.replace(/[A-Z]/g, (letter) => '.' + letter.toLowerCase());
const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));
const whole = (value: unknown, limits: StairLimit, fallback: number): number => {
  const number = Number(value);
  return Number.isFinite(number) ? clamp(Math.round(number), limits.min, limits.max) : fallback;
};
const pick = <T extends string>(value: unknown, options: readonly T[], fallback: T): T =>
  (options as readonly unknown[]).includes(value) ? (value as T) : fallback;

export const defaultStairRise = (ceilingHeight: number = stairDefaults.ceilingHeight): number =>
  whole(
    Number(ceilingHeight) + slabAllowance,
    stairLimits.rise,
    stairDefaults.ceilingHeight + slabAllowance,
  );
export const autoStairSteps = (rise: number): number =>
  clamp(Math.round(rise / targetRiser), stairLimits.steps.min, stairLimits.steps.max);

export function stairSpec(f: StairSource, { ceilingHeight }: StairContext = {}): StairSpec {
  const rise = whole(f?.rise ?? f?.h, stairLimits.rise, defaultStairRise(ceilingHeight));
  const stepsGiven = Number.isInteger(f?.steps);
  const steps = stepsGiven ? whole(f.steps, stairLimits.steps, 0) : autoStairSteps(rise);
  const width = whole(
    f?.width ?? (f?.type === 'stair-straight' ? f?.w : undefined),
    stairLimits.width,
    stairDefaults.width,
  );
  const going = whole(f?.going, stairLimits.going, stairDefaults.going);
  const spiral = f?.type === 'stair-spiral',
    diameter = spiral
      ? whole(f?.diameter ?? f?.w, stairLimits.diameter, stairDefaults.diameter)
      : null,
    landingType = winderCounts[f?.type] && f?.landingType === 'winders' ? 'winders' : 'landing';
  const clear = spiral ? Math.round(diameter! / 2 - spiralPole) : width;
  const landing =
    landingType === 'winders'
      ? clear
      : Math.max(clear, whole(f?.landing, stairLimits.landing, clear));
  const riser = rise / steps;
  const sum = 2 * riser + going;
  return {
    type: f?.type,
    rise,
    steps,
    stepsAuto: !stepsGiven,
    going,
    width: clear,
    landing,
    diameter,
    landingType,
    turn: pick(f?.turn, stairOptions.turn, stairDefaults.turn),
    handrail: pick(f?.handrail, stairOptions.handrail, stairDefaults.handrail),
    openRisers: f?.openRisers === true,
    walkLine: f?.walkLine !== false,
    openingAbove: f?.openingAbove === true,
    riser,
    sum,
    comfort: sum < comfortRange.min ? 'low' : sum > comfortRange.max ? 'high' : 'ok',
  };
}

const rectOf = (x0: number, y0: number, x1: number, y1: number, level: number): StairRect => ({
  x0: Math.min(x0, x1),
  y0: Math.min(y0, y1),
  x1: Math.max(x0, x1),
  y1: Math.max(y0, y1),
  level,
});
const round = (value: number): number => Math.round(value * 10) / 10;

type LayoutCounts = { treads: number; first: number; second: number; turn: number };

function layoutCounts(spec: StairSpec): LayoutCounts {
  const treads = spec.steps - 1;
  if (spec.type === 'stair-straight' || spec.type === 'stair-spiral')
    return { treads, first: treads, second: 0, turn: 0 };
  const turn = spec.landingType === 'winders' ? winderCounts[spec.type]! : 1;
  const rest = Math.max(0, treads - turn);
  const first = spec.type === 'stair-l' ? Math.floor(rest / 2) : Math.ceil(rest / 2);
  return { treads, first, second: rest - first, turn };
}

export const spiralAngle = (spec: StairSpec): number => {
  const walk = spiralPole + (spec.diameter! / 2 - spiralPole) * 0.6;
  return Math.min((40 * Math.PI) / 180, Math.max((18 * Math.PI) / 180, spec.going / walk));
};

export function stairSize(spec: StairSpec): StairSize {
  if (spec.type === 'stair-spiral') return { w: spec.diameter!, d: spec.diameter! };
  const { first, second } = layoutCounts(spec);
  if (spec.type === 'stair-l')
    return { w: spec.width + second * spec.going, d: first * spec.going + spec.landing };
  if (spec.type === 'stair-u')
    return { w: spec.width * 2 + wellGap, d: first * spec.going + spec.landing };
  return { w: spec.width, d: first * spec.going };
}

function flightTreads(
  origin: Point,
  dir: Point,
  width: number,
  count: number,
  base: number,
  going: number,
): StairRect[] {
  const treads: StairRect[] = [];
  for (let i = 1; i <= count; i++) {
    const a = (i - 1) * going,
      b = i * going,
      half = width / 2;
    const corners: Pair[] = [
      [origin.x + dir.x * a - dir.y * half, origin.y + dir.y * a + dir.x * half],
      [origin.x + dir.x * b + dir.y * half, origin.y + dir.y * b - dir.x * half],
    ];
    treads.push(rectOf(corners[0][0], corners[0][1], corners[1][0], corners[1][1], base + i));
  }
  return treads;
}

function exitPoint([x0, y0, x1, y1]: Rect, [px, py]: Pair, angle: number): Pair {
  const dx = Math.cos(angle),
    dy = Math.sin(angle);
  let t = Infinity;
  if (dx > 1e-9) t = Math.min(t, (x1 - px) / dx);
  if (dx < -1e-9) t = Math.min(t, (x0 - px) / dx);
  if (dy > 1e-9) t = Math.min(t, (y1 - py) / dy);
  if (dy < -1e-9) t = Math.min(t, (y0 - py) / dy);
  return [px + dx * t, py + dy * t];
}
function fanWedges(
  rect: Rect,
  pivot: Pair,
  start: number,
  sweep: number,
  count: number,
  level: number,
): StairWedge[] {
  const [x0, y0, x1, y1] = rect,
    corners: Pair[] = [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ],
    turn = (angle: number): number =>
      (((angle - start) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const wedges: StairWedge[] = [];
  for (let i = 0; i < count; i++) {
    const a0 = start + (sweep * i) / count,
      a1 = start + (sweep * (i + 1)) / count;
    const inside = corners
      .map((corner) => ({
        corner,
        angle: turn(Math.atan2(corner[1] - pivot[1], corner[0] - pivot[0])),
      }))
      .filter(
        ({ corner, angle }) =>
          Math.hypot(corner[0] - pivot[0], corner[1] - pivot[1]) > 1 &&
          angle > turn(a0) + 1e-6 &&
          angle < turn(a0) + sweep / count - 1e-6,
      )
      .sort((a, b) => a.angle - b.angle)
      .map(({ corner }) => corner);
    wedges.push({
      poly: [pivot, exitPoint(rect, pivot, a0), ...inside, exitPoint(rect, pivot, a1)],
      level: level + i,
    });
  }
  return wedges;
}
type SpiralLayout = { wedges: StairWedge[]; outline: Pair[]; walk: Pair[]; sweep: number };
function spiralGeometry(spec: StairSpec): SpiralLayout {
  const R = spec.diameter! / 2,
    angle = spiralAngle(spec),
    treads = spec.steps - 1,
    start = Math.PI / 2,
    arc = (radius: number, from: number, to: number, segments: number): Pair[] =>
      Array.from({ length: segments + 1 }, (_, i): Pair => {
        const a = from + ((to - from) * i) / segments;
        return [radius * Math.cos(a), radius * Math.sin(a)];
      });
  const wedges: StairWedge[] = [];
  for (let i = 0; i < treads; i++) {
    const a0 = start + i * angle,
      a1 = a0 + angle;
    wedges.push({
      poly: [...arc(R, a0, a1, 4), ...arc(spiralPole, a1, a0, 1)],
      level: i + 1,
    });
  }
  const walkRadius = spiralPole + (R - spiralPole) * 0.6,
    sweep = Math.min(treads * angle, 2 * Math.PI - angle / 2);
  return {
    wedges,
    outline: arc(R, 0, 2 * Math.PI, 36).slice(0, -1),
    walk: arc(walkRadius, start + angle * 0.3, start + sweep, Math.max(6, Math.ceil(treads))),
    sweep: treads * angle,
  };
}
export function stairGeometry(f: StairSource, context: StairContext = {}): StairGeometry {
  const spec = stairSpec(f, context);
  if (spec.type === 'stair-spiral') {
    const spiral = spiralGeometry(spec),
      mirror = (points: Pair[]): Pair[] =>
        points.map(([x, y]): Pair => [round(spec.turn === 'left' ? -x : x), round(y)]);
    return {
      spec,
      w: spec.diameter!,
      d: spec.diameter!,
      treads: spec.steps - 1,
      flights: [],
      landing: null,
      wedges: spiral.wedges.map((wedge) => ({ ...wedge, poly: mirror(wedge.poly) })),
      outline: mirror(spiral.outline),
      walk: mirror(spiral.walk),
      sweep: spiral.sweep,
      heightOf: (level: number): number => level * spec.riser,
      anchor: { x: 0, y: 0 },
    };
  }
  const { first, second, treads, turn } = layoutCounts(spec),
    { w, d } = stairSize(spec),
    g = spec.going,
    W = spec.width,
    sx = spec.turn === 'left' ? -1 : 1,
    mx = (x: number): number => x * sx;
  const flights: StairFlight[] = [];
  let landing: StairRect | null = null,
    wedges: StairWedge[] = [],
    outline: Pair[],
    walk: Pair[];
  const flight = (origin: Point, dir: Point, count: number, base: number): void => {
    const o = { x: mx(origin.x), y: origin.y },
      v = { x: mx(dir.x), y: dir.y };
    flights.push({
      origin: o,
      dir: v,
      count,
      base,
      width: W,
      length: count * g,
      treads: flightTreads(o, v, W, count, base, g),
      left: { x: v.y, y: -v.x },
    });
  };
  if (spec.type === 'stair-straight') {
    flight({ x: 0, y: d / 2 }, { x: 0, y: -1 }, first, 0);
    outline = [
      [-w / 2, -d / 2],
      [w / 2, -d / 2],
      [w / 2, d / 2],
      [-w / 2, d / 2],
    ];
    walk = [
      [0, d / 2 - Math.min(g * 0.5, 160)],
      [0, -d / 2],
    ];
  } else if (spec.type === 'stair-l') {
    const lx = -w / 2 + W / 2;
    flight({ x: lx, y: d / 2 }, { x: 0, y: -1 }, first, 0);
    if (turn > 1)
      wedges = fanWedges(
        [-w / 2, -d / 2, -w / 2 + W, -d / 2 + W],
        [-w / 2 + W, -d / 2 + W],
        Math.PI,
        Math.PI / 2,
        turn,
        first + 1,
      );
    else landing = rectOf(mx(-w / 2), -d / 2, mx(-w / 2 + W), -d / 2 + spec.landing, first + 1);
    flight({ x: -w / 2 + W, y: -d / 2 + W / 2 }, { x: 1, y: 0 }, second, first + turn);
    outline = [
      [-w / 2, -d / 2],
      [w / 2, -d / 2],
      [w / 2, -d / 2 + W],
      [-w / 2 + W, -d / 2 + W],
      [-w / 2 + W, d / 2],
      [-w / 2, d / 2],
    ];
    walk = [
      [lx, d / 2 - Math.min(g * 0.5, 160)],
      [lx, -d / 2 + W / 2],
      [w / 2, -d / 2 + W / 2],
    ];
  } else {
    const x1 = -w / 2 + W / 2,
      x2 = w / 2 - W / 2,
      top = -d / 2 + spec.landing;
    flight({ x: x1, y: d / 2 }, { x: 0, y: -1 }, first, 0);
    if (turn > 1)
      wedges = fanWedges([-w / 2, -d / 2, w / 2, top], [0, top], Math.PI, Math.PI, turn, first + 1);
    else landing = rectOf(mx(-w / 2), -d / 2, mx(w / 2), top, first + 1);
    flight({ x: x2, y: top }, { x: 0, y: 1 }, second, first + turn);
    const end = top + second * g;
    outline = [
      [-w / 2, -d / 2],
      [w / 2, -d / 2],
      [w / 2, end],
      [w / 2 - W, end],
      [w / 2 - W, top],
      [-w / 2 + W, top],
      [-w / 2 + W, d / 2],
      [-w / 2, d / 2],
    ];
    walk = [
      [x1, d / 2 - Math.min(g * 0.5, 160)],
      [x1, -d / 2 + spec.landing / 2],
      [x2, -d / 2 + spec.landing / 2],
      [x2, end],
    ];
  }
  const mirror = (points: Pair[]): Pair[] => points.map(([x, y]): Pair => [round(mx(x)), round(y)]);
  const heightOf = (level: number): number => level * spec.riser;
  return {
    spec,
    w,
    d,
    treads,
    flights,
    landing,
    wedges: wedges.map((wedge) => ({ ...wedge, poly: mirror(wedge.poly) })),
    outline: mirror(outline),
    walk: mirror(walk),
    heightOf,
    anchor: { x: flights[0].origin.x, y: flights[0].origin.y },
  };
}

export function syncStair<T extends StairSource>(f: T, context: StairContext = {}): T {
  const geometry = stairGeometry(f, context),
    { spec } = geometry;
  f.rise = spec.rise;
  f.h = spec.rise;
  f.going = spec.going;
  f.width = spec.width;
  f.w = Math.round(geometry.w);
  f.d = Math.round(geometry.d);
  if (spec.type === 'stair-spiral') f.diameter = spec.diameter!;
  else if (spec.type !== 'stair-straight')
    f.landing =
      spec.landingType === 'winders' ? spec.width : Math.max(spec.width, f.landing ?? spec.width);
  return f;
}

export function mountStair<T extends Furniture>(f: T, ceilingHeight?: number): T {
  if (!isStair(f)) return f;
  if (Number.isFinite(ceilingHeight)) f.rise = defaultStairRise(ceilingHeight);
  return syncStair(f, { ceilingHeight });
}

const rotate = (x: number, y: number, degrees: number | undefined): Point => {
  const a = ((Number(degrees) || 0) * Math.PI) / 180;
  return { x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) };
};

export function resizeStair(
  f: StairFurniture,
  width: number,
  depth: number,
  context: StairContext = {},
): StairResize {
  const spec = stairSpec(f, context);
  if (spec.type === 'stair-spiral') {
    const fitted = syncStair({ ...f, diameter: Math.round(Math.max(width, depth)) }, context);
    return { patch: { diameter: fitted.diameter, rise: fitted.rise }, w: fitted.w, d: fitted.d };
  }
  const next = { ...f, width: spec.width, going: spec.going, landing: spec.landing };
  const { treads } = layoutCounts(spec);
  if (spec.type === 'stair-straight') {
    next.width = width;
    const wanted = Math.max(1, Math.round(depth / spec.going));
    if (wanted !== treads)
      next.steps = clamp(wanted + 1, stairLimits.steps.min, stairLimits.steps.max);
  } else {
    const { first, second } = layoutCounts(spec);
    const run = Math.max(first, 1);
    next.going = clamp(
      Math.round((depth - spec.landing) / run),
      stairLimits.going.min,
      stairLimits.going.max,
    );
    if (spec.type === 'stair-u') next.width = Math.round((width - wellGap) / 2);
    else next.width = Math.round(width - Math.max(second, 1) * next.going);
    next.width = clamp(next.width, stairLimits.width.min, stairLimits.width.max);
  }
  const fitted = syncStair(next, context);
  return {
    patch: {
      rise: fitted.rise,
      going: fitted.going,
      width: fitted.width,
      ...(spec.type !== 'stair-straight' ? { landing: fitted.landing } : {}),
      ...(Number.isInteger(next.steps) ? { steps: next.steps } : {}),
    },
    w: fitted.w,
    d: fitted.d,
  };
}

export function stairPropertyFields(
  f: Furniture,
  { ceilingHeight, levels = [] }: StairPropertyContext = {},
): PropertyField[] {
  if (!isStair(f)) return [];
  const spec = stairSpec(f, { ceilingHeight }),
    turning = f.type !== 'stair-straight',
    linked = !!f.toLevel;
  const number = (
    key: string,
    limits: StairLimit,
    value: number,
    step: number = 10,
  ): NumberField => ({
    key,
    type: 'number',
    min: limits.min,
    max: limits.max,
    step,
    value,
    label: `ui.property.stairs.${dotted(key)}`,
  });
  const toggle = (key: string, value: boolean): ToggleField => ({
    key,
    type: 'boolean',
    value,
    label: `ui.property.stairs.${dotted(key)}`,
  });
  const select = (key: string, value: string, options: readonly string[]): SelectField => ({
    key,
    type: 'select',
    value,
    options: options.map((option) => ({
      value: option,
      label: `ui.stairs.${dotted(key)}.${option}`,
    })),
    label: `ui.property.stairs.${dotted(key)}`,
  });
  const fields: PropertyField[] = [
    ...(levels.length || linked
      ? [
          {
            key: 'toLevel',
            type: 'select' as const,
            value: f.toLevel || '',
            options: [
              { value: '', label: 'ui.levels.none' },
              ...levels,
              ...(linked && !levels.some((level) => level.value === f.toLevel)
                ? [{ value: f.toLevel!, label: f.toLevel! }]
                : []),
            ],
            label: 'ui.property.stairs.to.level',
          },
        ]
      : []),
    { ...number('rise', stairLimits.rise, spec.rise), hidden: linked },
    { ...number('h', stairLimits.rise, spec.rise), label: 'ui.property.height', hidden: true },
    ...(linked
      ? [
          {
            key: 'linkedRise',
            type: 'readout' as const,
            value: `${spec.rise} mm`,
            label: 'ui.property.stairs.linked.rise',
          },
        ]
      : [
          {
            key: 'matchCeiling',
            type: 'action' as const,
            label: 'ui.property.stairs.match.ceiling',
          },
        ]),
    toggle('stepsAuto', spec.stepsAuto),
    number('steps', stairLimits.steps, spec.steps, 1),
    number('going', stairLimits.going, spec.going, 5),
  ];
  if (f.type === 'stair-spiral')
    fields.push(
      number('diameter', stairLimits.diameter, spec.diameter!),
      select('turn', spec.turn, stairOptions.turn),
    );
  else fields.push(number('width', stairLimits.width, spec.width));
  if (turning && f.type !== 'stair-spiral') {
    fields.push(
      select('turn', spec.turn, stairOptions.turn),
      select('landingType', spec.landingType, stairOptions.landingType),
    );
    if (spec.landingType === 'landing')
      fields.push(number('landing', stairLimits.landing, spec.landing));
  }
  fields.push(
    toggle('openRisers', spec.openRisers),
    select('handrail', spec.handrail, stairOptions.handrail),
    toggle('walkLine', spec.walkLine),
    toggle('openingAbove', spec.openingAbove),
    {
      key: 'riserHeight',
      type: 'readout',
      value: `${Math.round(spec.riser * 10) / 10} mm`,
      label: 'ui.property.stairs.riser.height',
    },
    {
      key: 'comfort',
      type: 'readout',
      value: `${Math.round(spec.sum)} mm`,
      tone: spec.comfort,
      note:
        spec.comfort === 'ok'
          ? 'ui.property.stairs.comfort.ok'
          : `ui.property.stairs.comfort.${spec.comfort}`,
      label: 'ui.property.stairs.comfort',
    },
  );
  return fields;
}

export function applyStairProperties<T extends StairFurniture>(
  f: T,
  patch: StairPropertyPatch,
  context: StairContext = {},
): T {
  const { stepsAuto, matchCeiling, w, d, h, ...rest } = patch;
  if (h !== undefined && !('rise' in rest)) rest.rise = h;
  const before = stairGeometry(f, context).anchor,
    wasSteps = stairSpec(f, context).steps;
  Object.assign(f, rest);
  if (stepsAuto === true) delete f.steps;
  else if (stepsAuto === false && !('steps' in rest)) f.steps = wasSteps;
  if (matchCeiling === true) f.rise = defaultStairRise(context.ceilingHeight);
  if (w !== undefined || d !== undefined) {
    const fitted = resizeStair(f, w ?? f.w, d ?? f.d, context);
    Object.assign(f, fitted.patch);
  }
  syncStair(f, context);
  if (!('cx' in patch) && !('cy' in patch)) {
    const after = stairGeometry(f, context).anchor,
      shift = rotate(before.x - after.x, before.y - after.y, f.rot);
    f.cx += shift.x;
    f.cy += shift.y;
  }
  return f;
}

export function stairFix(f: StairFurniture, context: StairContext = {}): StairFix | null {
  const spec = stairSpec(f, context);
  let best: { steps: number; score: number } | null = null;
  for (let steps = stairLimits.steps.min; steps <= stairLimits.steps.max; steps++) {
    const riser = spec.rise / steps,
      sum = 2 * riser + spec.going;
    if (riser > steepRange.maxRiser || sum < steepRange.min || sum > steepRange.max) continue;
    const score = Math.abs(sum - (comfortRange.min + comfortRange.max) / 2);
    if (!best || score < best.score) best = { steps, score };
  }
  if (!best || best.steps === spec.steps) return null;
  const next = { ...f, steps: best.steps };
  syncStair(next, context);
  const before = stairGeometry(f, context).anchor,
    after = stairGeometry(next, context).anchor,
    shift = rotate(before.x - after.x, before.y - after.y, f.rot);
  return {
    steps: best.steps,
    cx: Math.round(f.cx + shift.x),
    cy: Math.round(f.cy + shift.y),
    w: next.w,
    d: next.d,
  };
}

export function stairQuantities(f: StairSource, context: StairContext = {}): StairQuantities {
  const spec = stairSpec(f, context);
  return { steps: spec.steps, treads: spec.steps - 1, rise: spec.rise, width: spec.width };
}

export function stairCatalogItem(type: StairType): StairCatalogItem {
  const item = syncStair({
    type,
    rise: defaultStairRise(stairDefaults.ceilingHeight),
  } as StairFurniture);
  return {
    w: item.w,
    d: item.d,
    defaults: {
      h: item.h,
      rise: item.rise,
      going: item.going,
      ...(type === 'stair-spiral' ? {} : { width: item.width }),
      handrail: stairDefaults.handrail,
      openRisers: false,
      walkLine: true,
      openingAbove: false,
      ...(type === 'stair-straight'
        ? {}
        : type === 'stair-spiral'
          ? { turn: stairDefaults.turn, diameter: item.diameter }
          : { turn: stairDefaults.turn, landing: item.landing, landingType: 'landing' }),
    },
  };
}

export function stairFootprint(f: StairFurniture, context: StairContext = {}): Point[] {
  const { outline } = stairGeometry(f, context);
  return outline.map(([x, y]) => {
    const point = rotate(x, y, f.rot);
    return { x: Math.round(f.cx + point.x), y: Math.round(f.cy + point.y) };
  });
}

const insideOutline = ([x, y]: Pair, poly: Polygon): boolean => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i],
      [bx, by] = poly[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
  }
  return hit;
};

export function stairHeightAt(
  f: StairFurniture,
  point: Point,
  context: StairContext = {},
): number | null {
  if (!isStair(f)) return null;
  const geometry = stairGeometry(f, context),
    back = rotate(point.x - f.cx, point.y - f.cy, -(Number(f.rot) || 0)),
    local: Pair = [back.x, back.y];
  if (!insideOutline(local, geometry.outline)) return null;
  const walk = geometry.walk;
  let total = 0,
    best = { distance: Infinity, along: 0 };
  for (let i = 0; i < walk.length - 1; i++) {
    const [ax, ay] = walk[i],
      [bx, by] = walk[i + 1],
      dx = bx - ax,
      dy = by - ay,
      length = Math.hypot(dx, dy) || 1,
      t = Math.min(
        1,
        Math.max(0, ((local[0] - ax) * dx + (local[1] - ay) * dy) / (length * length)),
      ),
      distance = Math.hypot(local[0] - ax - dx * t, local[1] - ay - dy * t);
    if (distance < best.distance) best = { distance, along: total + length * t };
    total += length;
  }
  const progress = total ? best.along / total : 0;
  return Math.min(geometry.spec.rise, Math.max(0, progress * geometry.spec.rise));
}
