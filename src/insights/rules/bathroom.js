import { edgeDistance, pointInPolygon } from '../geometry.js';
import { furnitureInRoom } from '../roomUse.js';
import { finding } from '../context.js';

const centre = (polygon) => ({
  x: polygon.reduce((sum, p) => sum + p.x, 0) / polygon.length,
  y: polygon.reduce((sum, p) => sum + p.y, 0) / polygon.length,
});
export function bathroomRules(context) {
  const results = [];
  for (const room of context.rooms.filter((value) => ['bathroom', 'toilet'].includes(value.use))) {
    const daylight = context.windows.some(
      (window) =>
        pointInPolygon(centre(window.polygon), room.polygon) ||
        edgeDistance(window.polygon, room.polygon) <= context.pack.windowAdjacency,
    );
    const extractor = furnitureInRoom(room, context.furniture).some(
      (item) => item.type === 'extractor',
    );
    if (daylight || extractor) continue;
    const at = centre(room.polygon);
    results.push(
      finding('bathroom.ventilation', 'advice', [room.id], {
        title: 'ui.insights.ventilation.title',
        detail: 'ui.insights.ventilation.detail',
        params: { room: room.name },
        summary: `${room.name} has no window. Plan an extractor fan with a duct route before ceilings and tiling.`,
        furnitureIds: [],
        roomId: room.id,
        at: [at.x, at.y],
        fix: null,
      }),
    );
  }
  return results;
}
