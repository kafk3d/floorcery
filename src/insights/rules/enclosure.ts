import { finding } from '../context.ts';
import type { Finding, InsightContext, InsightRoom } from '../context.ts';
import { pointInPolygon } from '../geometry.ts';
import type { Point } from '../../types/project.ts';

const STEP = 40,
  NORMAL = 15,
  DOOR_REACH = 200,
  PASSABLE_USES: ReadonlySet<string | null | undefined> = new Set(['balcony', 'terrace']);

const distanceToSegment = (p: Point, a: Point, b: Point): number => {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};

function doorPoints(context: InsightContext): Point[] {
  const furniture = context.furniture
    .filter((item) => /^door/.test(item.type || ''))
    .map((item) => ({ x: item.cx, y: item.cy }));
  const swings = (context.project.architecture?.doors || [])
    .map((door) => (Array.isArray(door.h) ? { x: door.h[0], y: door.h[1] } : null))
    .filter(Boolean) as Point[];
  return [...furniture, ...swings];
}

function sideOpen(context: InsightContext, room: InsightRoom, a: Point, b: Point): boolean {
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const nx = -(b.y - a.y) / length,
    ny = (b.x - a.x) / length;
  const steps = Math.max(1, Math.ceil(length / STEP));
  for (let k = 0; k <= steps; k++) {
    const p = { x: a.x + ((b.x - a.x) * k) / steps, y: a.y + ((b.y - a.y) * k) / steps };
    const plus = { x: p.x + nx * NORMAL, y: p.y + ny * NORMAL };
    const outward = pointInPolygon(plus, room.polygon)
      ? { x: p.x - nx * NORMAL, y: p.y - ny * NORMAL }
      : plus;
    const covered = context.walls.some((wall) => pointInPolygon(outward, wall.polygon));
    if (!covered) return true;
  }
  return false;
}

export function enclosedRoomRules(context: InsightContext): Finding[] {
  const doors = doorPoints(context);
  return context.rooms
    .filter((room) => room.polygon.length >= 3 && !PASSABLE_USES.has(room.use))
    .flatMap((room): Finding[] => {
      const edges = room.polygon.map((p, i) => [p, room.polygon[(i + 1) % room.polygon.length]]);
      if (edges.some(([a, b]) => sideOpen(context, room, a, b))) return [];
      const doorway = doors.some((door) =>
        edges.some(([a, b]) => distanceToSegment(door, a, b) <= DOOR_REACH),
      );
      if (doorway) return [];
      const at = room.polygon.reduce(
        (sum, p) => ({
          x: sum.x + p.x / room.polygon.length,
          y: sum.y + p.y / room.polygon.length,
        }),
        { x: 0, y: 0 },
      );
      return [
        finding('rooms.enclosed', 'warning', [room.id], {
          title: 'ui.insights.rooms.enclosed.title',
          detail: 'ui.insights.rooms.enclosed.detail',
          params: { room: room.name },
          summary: `${room.name} is closed by walls on every side and has no door or opening to another room.`,
          furnitureIds: [],
          roomId: room.id,
          at: [at.x, at.y],
        }),
      ];
    });
}
