import { edgeDistance, localRect, pointInPolygon } from '../geometry.ts';
import { furnitureInRoom } from '../roomUse.ts';
import type { RoomUse } from '../roomUses.ts';
import { finding, floorLevel, hits, label, roomOf, shape } from '../context.ts';
import type { Finding, InsightContext } from '../context.ts';
import type { Furniture, Point } from '../../types/project.ts';
import { catalogFor } from './services.ts';

const centre = (polygon: Point[]): Point => ({
  x: polygon.reduce((sum, p) => sum + p.x, 0) / polygon.length,
  y: polygon.reduce((sum, p) => sum + p.y, 0) / polygon.length,
});
export function bathroomRules(context: InsightContext): Finding[] {
  const results: Finding[] = [],
    fan = catalogFor(context, 'extractorfan');
  for (const room of context.rooms.filter((value) =>
    (['bathroom', 'toilet'] as (RoomUse | null)[]).includes(value.use),
  )) {
    const daylight = context.windows.some(
      (window) =>
        pointInPolygon(centre(window.polygon), room.polygon) ||
        edgeDistance(window.polygon, room.polygon) <= context.pack.windowAdjacency,
    );
    const extractor = furnitureInRoom(room, context.furniture).some((item) =>
      ['extractor', 'extractorfan'].includes(item.type),
    );
    if (daylight || extractor) continue;
    const middle = centre(room.polygon);
    const at =
      [
        middle,
        ...room.polygon.map((point) => ({
          x: point.x + (middle.x - point.x) * 0.35,
          y: point.y + (middle.y - point.y) * 0.35,
        })),
      ].find((point) => pointInPolygon(point, room.polygon)) || middle;
    const inside = pointInPolygon(at, room.polygon);
    results.push(
      finding('bathroom.ventilation', 'advice', [room.id], {
        title: 'ui.insights.ventilation.title',
        detail: 'ui.insights.ventilation.detail',
        params: { room: room.name },
        summary: `${room.name} has no window. Plan an extractor fan with a duct route before ceilings and tiling.`,
        furnitureIds: [],
        roomId: room.id,
        at: [at.x, at.y],
        fix: fan &&
          inside && {
            label: 'ui.insights.fix.fan',
            params: { room: room.name },
            summary: `Add an extractor fan point to ${room.name}.`,
            operations: [
              {
                type: 'addFurniture',
                catalogId: fan.id,
                cx: Math.round(at.x),
                cy: Math.round(at.y),
                rot: 0,
              },
            ],
          },
      }),
    );
  }
  return results;
}

function toiletBlocked(context: InsightContext, toilet: Furniture): boolean {
  const { toiletSideClear: side, toiletFrontClear: front, tolerance } = context.pack;
  const back = -toilet.d / 2 + tolerance,
    face = toilet.d / 2;
  const zones = [
    localRect(toilet, -side + tolerance, back, -toilet.w / 2, face),
    localRect(toilet, toilet.w / 2, back, side - tolerance, face),
    localRect(toilet, -toilet.w / 2, face, toilet.w / 2, face + front - tolerance),
  ].map(shape);
  return zones.some(
    (zone) =>
      context.walls.some((wall) => hits(zone, wall.shape)) ||
      context.solids.some(
        ({ item, shape: other }) =>
          item.id !== toilet.id && floorLevel(item, 1200) && hits(zone, other),
      ),
  );
}
export function toiletClearanceRules(context: InsightContext): Finding[] {
  const { toiletSideClear, toiletFrontClear } = context.pack;
  return context.furniture
    .filter((item) => ['toilet', 'bidettoilet'].includes(item.type))
    .filter((toilet) => toiletBlocked(context, toilet))
    .map((toilet) =>
      finding('bathroom.toiletClearance', 'advice', [toilet.id], {
        title: 'ui.insights.toilet.title',
        detail: 'ui.insights.toilet.detail',
        params: { item: label(toilet), side: toiletSideClear, front: toiletFrontClear },
        summary: `${label(toilet)} needs ${toiletSideClear} mm from its centre line to walls or fixtures on each side and ${toiletFrontClear} mm clear in front.`,
        furnitureIds: [toilet.id],
        roomId: roomOf(context, toilet)?.id ?? null,
        at: [toilet.cx, toilet.cy],
        fix: null,
      }),
    );
}
