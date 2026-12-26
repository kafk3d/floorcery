import { isServicePoint } from '../../furniture/models/serviceTypes.ts';
import {
  activeWalls,
  resolveWallPlacement,
  snapToWall,
  wallMetrics,
} from '../../furniture/models/serviceWalls.ts';
import { projectWalls } from '../../editor/projectGeometry.ts';
import { projectOpenings } from '../../architecture/core/openings.ts';
import { localFrame, pointInPolygon } from '../geometry.ts';
import { furnitureInRoom } from '../roomUse.ts';
import { finding, label, roomOf } from '../context.ts';
import type { Finding, InsightContext, InsightOperation } from '../context.ts';
import type { CatalogItem } from '../../types/catalog.ts';
import type { Point } from '../../types/project.ts';
import { defaultHeight } from '../../installation/installationSettings.ts';

export const catalogFor = (context: InsightContext, type: string): CatalogItem | undefined =>
  context.catalog.find((item) => item.type === type && item.identity === 'generic');
const counters = new Set(['counter', 'basecabinet']);
function wallSocket(
  context: InsightContext,
  socket: CatalogItem,
  place: Point,
): InsightOperation | null {
  const walls = activeWalls(projectWalls(context.project), context.project.demolished);
  const item = {
    type: 'socket',
    w: socket.w,
    d: socket.d,
    h: socket.h,
    elev: Math.floor(
      defaultHeight(context.project.installation, 'socket') - (Number(socket.h) || 0) / 2,
    ),
  };
  const snapped = snapToWall(item, place.x, place.y, walls, 450);
  if (!snapped) return null;
  const metrics = wallMetrics({ ...item, ...snapped }, walls);
  if (!metrics || !projectWalls(context.project).some((wall) => wall.id === metrics.wall.id))
    return null;
  const wall = {
    id: metrics.wall.id,
    side: metrics.side,
    from: 'start' as const,
    distance: Math.round(metrics.fromStart),
  };
  try {
    resolveWallPlacement({ ...item }, wall, {
      walls,
      rooms: [],
      openings: projectOpenings(context.project),
    });
  } catch {
    return null;
  }
  return { type: 'addFurniture', catalogId: socket.id, wall };
}
export function servicesRules(context: InsightContext): Finding[] {
  if (!context.furniture.some(isServicePoint)) return [];
  const results: Finding[] = [];
  const sockets = context.furniture.filter((item) => item.type === 'socket');
  const socket = catalogFor(context, 'socket');
  for (const bed of context.furniture.filter((item) => item.type === 'bed')) {
    const at = localFrame(bed),
      room = roomOf(context, bed);
    const corners = [at(-bed.w / 2, -bed.d / 2), at(bed.w / 2, -bed.d / 2)];
    if (
      sockets.some(
        (item) =>
          roomOf(context, item)?.id === room?.id &&
          corners.some((corner) => Math.hypot(item.cx - corner.x, item.cy - corner.y) <= 900),
      )
    )
      continue;
    const place = [
      at(-bed.w / 2 - 250, -bed.d / 2 + 20),
      at(bed.w / 2 + 250, -bed.d / 2 + 20),
    ].find((point) => !room || pointInPolygon(point, room.polygon));
    results.push(
      finding('services.bedSocket', 'advice', [bed.id], {
        title: 'ui.insights.socket.title',
        detail: 'ui.insights.socket.detail',
        params: { item: label(bed) },
        summary: `${label(bed)} has no socket within reach of its head.`,
        furnitureIds: [bed.id],
        roomId: room?.id ?? null,
        at: [bed.cx, bed.cy],
        fix: socket &&
          place && {
            label: 'ui.insights.fix.socket',
            params: { item: label(bed) },
            summary: `Add a socket beside ${label(bed)}.`,
            operations: [
              wallSocket(context, socket, place) || {
                type: 'addFurniture',
                catalogId: socket.id,
                cx: Math.round(place.x),
                cy: Math.round(place.y),
                rot: Math.round(Number(bed.rot) || 0),
              },
            ],
          },
      }),
    );
  }
  for (const room of context.rooms.filter((value) => value.use === 'kitchen')) {
    const items = furnitureInRoom(room, context.furniture);
    const length = items
      .filter((item) => counters.has(item.type))
      .reduce((sum, item) => sum + item.w, 0);
    const count = items.filter((item) => item.type === 'socket').length,
      needed = Math.max(2, Math.ceil(length / 1500));
    if (!length || count >= needed) continue;
    results.push(
      finding('services.kitchenSockets', 'advice', [room.id], {
        title: 'ui.insights.kitchen.sockets.title',
        detail: 'ui.insights.kitchen.sockets.detail',
        params: { room: room.name, count, length: (length / 1000).toFixed(1), needed },
        summary: `${room.name} has ${count} sockets for ${(length / 1000).toFixed(1)} m of counter; plan at least ${needed}.`,
        furnitureIds: [],
        roomId: room.id,
        at: null,
        fix: null,
      }),
    );
  }
  return results;
}
