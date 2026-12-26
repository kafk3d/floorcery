import { projectOpenings } from '../../architecture/core/openings.ts';
import { centreHeight } from '../../furniture/models/serviceTypes.ts';
import type { Furniture, Point } from '../../types/project.ts';
import type { InsightContext, InsightRoom } from '../context.ts';
import { edgeDistance, localRect, pointInPolygon } from '../geometry.ts';

export type Surface = 'wall' | 'worktop';
export type SpacingLimits = {
  surface: Surface;
  reach: number;
  minWidth: number;
  above: number;
  below: number;
};
type Sample = { point: Point; size: number; usable: boolean };

const step = 50;
const wallTolerance = 60;
const openingTolerance = 150;
const unitTolerance = 100;
const sideTolerance = 20;
const socketTolerance = 250;
const worktops = new Set(['counter', 'basecabinet', 'dishwasher']);
const interruptions = new Set(['stove', 'cooktop', 'ksink', 'fridge', 'tallcabinet', 'ovencol']);
const fixedUnits = new Set([...worktops, 'stove', 'ksink', 'oven', 'ovencol', 'tallcabinet']);
const besideWall = (point: Point, polygon: Point[]): boolean =>
  pointInPolygon(point, polygon) || edgeDistance([point], polygon) <= wallTolerance;
const unitReach = (item: Furniture): Point[] =>
  localRect(
    item,
    -item.w / 2 - sideTolerance,
    -item.d / 2 - unitTolerance,
    item.w / 2 + sideTolerance,
    item.d / 2 + unitTolerance,
  );
function openingReach([a, b, c]: Point[]): Point[] {
  const first = Math.hypot(b.x - a.x, b.y - a.y),
    second = Math.hypot(c.x - b.x, c.y - b.y);
  return localRect(
    {
      cx: (a.x + c.x) / 2,
      cy: (a.y + c.y) / 2,
      rot: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
    },
    -first / 2 - (first < second ? openingTolerance : 0),
    -second / 2 - (first < second ? 0 : openingTolerance),
    first / 2 + (first < second ? openingTolerance : 0),
    second / 2 + (first < second ? 0 : openingTolerance),
  );
}

function samples(
  context: InsightContext,
  room: InsightRoom,
  items: Furniture[],
  surface: Surface,
): Sample[] {
  const walls = context.walls.map((wall) => wall.polygon);
  const openings = projectOpenings(context.project)
    .filter((opening) => opening.sill <= 0 || (surface === 'worktop' && opening.kind === 'door'))
    .map((opening) => openingReach(opening.polygon));
  const units = (types: Set<string>): Point[][] =>
    items.filter((item) => types.has(item.type)).map(unitReach);
  const breaks = units(surface === 'wall' ? fixedUnits : interruptions),
    tops = units(worktops);
  const usable = (point: Point): boolean =>
    walls.some((polygon) => besideWall(point, polygon)) &&
    !openings.some((polygon) => pointInPolygon(point, polygon)) &&
    !breaks.some((polygon) => pointInPolygon(point, polygon)) &&
    (surface === 'wall' || tops.some((polygon) => pointInPolygon(point, polygon)));
  return room.polygon.flatMap((from, index) => {
    const to = room.polygon[(index + 1) % room.polygon.length],
      length = Math.hypot(to.x - from.x, to.y - from.y),
      count = Math.ceil(length / step);
    return Array.from({ length: count }, (_, i): Sample => {
      const t = (i + 0.5) / count,
        point = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
      return { point, size: length / count, usable: usable(point) };
    });
  });
}
function runs(all: Sample[]): { items: Sample[]; closed: boolean }[] {
  const first = all.findIndex((sample) => !sample.usable);
  if (first < 0) return all.length ? [{ items: all, closed: true }] : [];
  const ordered = [...all.slice(first), ...all.slice(0, first)],
    found: { items: Sample[]; closed: boolean }[] = [];
  let current: Sample[] = [];
  for (const sample of [...ordered, ordered[0]]) {
    if (sample.usable) current.push(sample);
    else if (current.length) {
      found.push({ items: current, closed: false });
      current = [];
    }
  }
  return found;
}
export function missingSockets(
  context: InsightContext,
  room: InsightRoom,
  items: Furniture[],
  { surface, reach, minWidth, above, below }: SpacingLimits,
): { count: number; at: Point | null } {
  const sockets = items.filter(
    (item) => item.type === 'socket' && centreHeight(item) >= above && centreHeight(item) <= below,
  );
  const all = samples(context, room, items, surface);
  const closest = sockets.flatMap((socket) => {
    const [best] = all
      .map((sample) => ({
        sample,
        gap: Math.hypot(sample.point.x - socket.cx, sample.point.y - socket.cy),
      }))
      .sort((a, b) => a.gap - b.gap);
    return best && best.gap <= socketTolerance ? [best.sample] : [];
  });
  let count = 0,
    widest = 0,
    at: Point | null = null;
  for (const { items: run, closed } of runs(all)) {
    const length = run.reduce((sum, sample) => sum + sample.size, 0);
    if (length < minWidth) continue;
    const starts: number[] = [];
    run.reduce((sum, sample) => (starts.push(sum), sum + sample.size), 0);
    const positions = run.flatMap((sample, i) =>
      closest.includes(sample) ? [starts[i] + sample.size / 2] : [],
    );
    const spans: { from: number; to: number; ends: number }[] = !positions.length
      ? [{ from: 0, to: length, ends: 0 }]
      : [
          ...positions.slice(1).map((to, i) => ({ from: positions[i], to, ends: 2 })),
          ...(closed
            ? [{ from: positions[positions.length - 1], to: length + positions[0], ends: 2 }]
            : [
                { from: 0, to: positions[0], ends: 1 },
                { from: positions[positions.length - 1], to: length, ends: 1 },
              ]),
        ];
    for (const { from, to, ends } of spans) {
      const excess = to - from - ends * reach - step,
        missing = ends
          ? Math.ceil(excess / (2 * reach))
          : Math.max(1, Math.ceil(excess / (2 * reach)));
      if (missing <= 0) continue;
      count += missing;
      if (to - from <= widest) continue;
      widest = to - from;
      const middle = ((from + to) / 2) % length;
      at =
        run[
          Math.max(
            0,
            starts.findLastIndex((start) => start <= middle),
          )
        ].point;
    }
  }
  return { count, at };
}
