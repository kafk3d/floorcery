import { edgeDistance, pointInPolygon } from '../geometry.js';
import { furnitureInRoom } from '../roomUse.js';
import { finding } from '../context.js';
import { catalogFor } from './services.js';

const centre = (polygon) => ({
  x: polygon.reduce((sum, p) => sum + p.x, 0) / polygon.length,
  y: polygon.reduce((sum, p) => sum + p.y, 0) / polygon.length,
});
export function bathroomRules(context) {
  const results = [],
    fan = catalogFor(context, 'extractorfan');
  for (const room of context.rooms.filter((value) => ['bathroom', 'toilet'].includes(value.use))) {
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
