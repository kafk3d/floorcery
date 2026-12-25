import {
  compareRoomsWithWalls,
  planRoomSync,
  regionArea,
  roomsFollowWalls,
} from '../../architecture/core/roomDetection.ts';
import { finding } from '../context.ts';
import type { Finding, InsightContext } from '../context.ts';

const squareMetres = (mm2: number): string => (mm2 / 1e6).toFixed(2);

export function roomWallRules(context: InsightContext): Finding[] {
  const project = context.project;
  const report = compareRoomsWithWalls(project);
  if (!report.detected.length) return [];
  const rooms = project.architecture?.rooms || [];
  const enclosed = report.detected.reduce((sum, room) => sum + room.area, 0);
  const listed = rooms.reduce(
    (sum, room) => sum + regionArea({ outer: room.poly.map(([x, y]) => ({ x, y })), holes: [] }),
    0,
  );
  const reshaped =
    project.layoutType === 'empty' &&
    rooms.length === report.detected.length &&
    !roomsFollowWalls(project);
  if (report.agrees && !reshaped) return [];
  const plan = planRoomSync(project);
  const walls = report.detected.length;
  const summary = reshaped
    ? `The room outlines differ from the walls: the rooms cover ${squareMetres(listed)} m2, the walls enclose ${squareMetres(enclosed)} m2.`
    : `The walls enclose ${walls} ${walls === 1 ? 'space' : 'spaces'}, but the plan has ${rooms.length} ${rooms.length === 1 ? 'room' : 'rooms'}.`;
  return [
    finding('rooms.walls', 'warning', ['walls'], {
      title: 'ui.insights.rooms.walls.title',
      detail: 'ui.insights.rooms.walls.detail',
      params: { walls, rooms: rooms.length },
      summary,
      furnitureIds: [],
      roomId: null,
      at: report.detected[0].at,
      fix: plan && {
        label: 'ui.insights.fix.rooms',
        params: { count: plan.rooms.length },
        summary: `Rebuild the rooms from the walls (${plan.rooms.length} ${plan.rooms.length === 1 ? 'room' : 'rooms'}). Names, flooring and uses are kept where a room still fits.`,
        operations: [{ type: 'syncRoomsWithWalls' }],
      },
    }),
  ];
}
