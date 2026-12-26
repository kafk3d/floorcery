import { centreHeight, serviceSpec } from '../../furniture/models/serviceTypes.ts';
import { defaultHeight } from '../../installation/installationSettings.ts';
import { findStandard, requiredSockets } from '../../installation/standards.ts';
import type { HeightType, Standard, StandardCheck } from '../../installation/standards.ts';
import type { Furniture } from '../../types/project.ts';
import { finding, label, roomOf } from '../context.ts';
import type { Finding, InsightContext, InsightRoom } from '../context.ts';
import { edgeDistance, localRect, polygonArea } from '../geometry.ts';
import { missingSockets } from './wallSpacing.ts';

type CheckOf<K extends StandardCheck['kind']> = Extract<StandardCheck, { kind: K }>;
const bathing = new Set(['shower', 'showertray', 'bathtub']);
const typeName: Readonly<Record<HeightType, string>> = {
  socket: 'ui.catalog.services.socket',
  dataoutlet: 'ui.catalog.services.data.outlet',
  switch: 'ui.catalog.services.switch',
  sconce: 'ui.catalog.services.wall.light',
};
const outline = (item: Furniture) =>
  localRect(item, -item.w / 2, -item.d / 2, item.w / 2, item.d / 2);
export const socketCount = (items: Furniture[]): number =>
  items
    .filter((item) => item.type === 'socket')
    .reduce((sum, item) => sum + serviceSpec(item).gangs, 0);
function inRooms(context: InsightContext): Map<InsightRoom | null, Furniture[]> {
  const rooms = new Map<InsightRoom | null, Furniture[]>();
  for (const item of context.furniture) {
    const room = roomOf(context, item);
    rooms.set(room, [...(rooms.get(room) || []), item]);
  }
  return rooms;
}
function heightGaps(
  context: InsightContext,
  standard: Standard,
  check: CheckOf<'mountingHeight'>,
  rooms: Map<InsightRoom | null, Furniture[]>,
): Finding[] {
  const { min = 0, max = Infinity } = check;
  return [...rooms].flatMap(([room, items]) =>
    check.types.flatMap((type): Finding[] => {
      if (check.uses && !(room?.use && check.uses.includes(room.use))) return [];
      const outside = items.filter(
        (item) => item.type === type && (centreHeight(item) < min || centreHeight(item) > max),
      );
      if (!outside.length) return [];
      const usual = defaultHeight(context.project.installation, type);
      const targetFor = (item: Furniture): number =>
        usual >= min && usual <= max ? usual : centreHeight(item) < min ? min : max;
      const heights = [...new Set(outside.map(centreHeight))].sort((a, b) => a - b).join(', ');
      const targets = [...new Set(outside.map(targetFor))].join(', ');
      const bounds = max === Infinity ? 'at.least' : min === 0 ? 'at.most' : 'range';
      return [
        {
          ...finding(
            'standards.mountingHeight',
            'warning',
            [standard.id, type, room?.id ?? 'outside'],
            {
              title: 'ui.standards.height.title',
              detail: `ui.standards.height.${bounds}`,
              params: {
                standard: standard.name,
                item: typeName[type],
                count: outside.length,
                height: heights,
                min,
                max: max === Infinity ? null : max,
              },
              summary: `${standard.id}: ${outside.length} ${type} in ${room?.name ?? 'no room'} at ${heights} mm (centre). Expected ${min || 'any'} to ${max === Infinity ? 'any' : max} mm.`,
              furnitureIds: outside.map((item) => String(item.id)),
              roomId: room?.id ?? null,
              at: [outside[0].cx, outside[0].cy],
              fix: outside.length <= 100 && {
                label: 'ui.standards.fix.height',
                params: { height: targets },
                summary: `Set the centre height to ${targets} mm.`,
                operations: outside.map((item) => ({
                  type: 'updateFurniture' as const,
                  id: String(item.id),
                  patch: { mountingHeight: targetFor(item) },
                })),
              },
            },
          ),
          standard: standard.id,
        },
      ];
    }),
  );
}
const farthestWall = (room: InsightRoom, fixture: Furniture): number =>
  Math.max(
    ...room.polygon.map((from, index) =>
      edgeDistance([from, room.polygon[(index + 1) % room.polygon.length]], outline(fixture)),
    ),
  );
function wetZoneGaps(
  standard: Standard,
  check: CheckOf<'wetZone'>,
  rooms: Map<InsightRoom | null, Furniture[]>,
): Finding[] {
  return [...rooms].flatMap(([room, items]) => {
    const fixtures = items.filter((item) => bathing.has(item.type));
    if (!room || !fixtures.length) return [];
    return items
      .filter(
        (item) =>
          check.types.includes(item.type as HeightType) &&
          centreHeight(item) <= (check.below ?? Infinity),
      )
      .flatMap((item): Finding[] => {
        const [near] = fixtures
          .map((fixture) => ({ fixture, gap: edgeDistance(outline(item), outline(fixture)) }))
          .sort((a, b) => a.gap - b.gap);
        const gap = Math.round(near.gap);
        if (gap >= check.distance) return [];
        if (check.unlessSmaller && farthestWall(room, near.fixture) < check.distance) return [];
        return [
          {
            ...finding('standards.wetZone', 'warning', [standard.id, item.id, near.fixture.id], {
              title: 'ui.standards.wet.title',
              detail: 'ui.standards.wet.detail',
              params: {
                standard: standard.name,
                item: label(item),
                fixture: label(near.fixture),
                gap,
                limit: check.distance,
              },
              summary: `${standard.id}: ${label(item)} is ${gap} mm from ${label(near.fixture)}. Expected at least ${check.distance} mm.`,
              furnitureIds: [String(item.id), String(near.fixture.id)],
              roomId: room.id,
              at: [item.cx, item.cy],
              fix: null,
            }),
            standard: standard.id,
          },
        ];
      });
  });
}
function countGaps(
  context: InsightContext,
  standard: Standard,
  check: CheckOf<'socketCount'>,
  rooms: Map<InsightRoom | null, Furniture[]>,
): Finding[] {
  return context.rooms.flatMap((room): Finding[] => {
    const [x0, y0, x1, y1] = room.shape.box;
    if (check.longerThan && Math.max(x1 - x0, y1 - y0) < check.longerThan) return [];
    const needed = requiredSockets(check, room.use, polygonArea(room.polygon) / 1e6),
      count = socketCount(rooms.get(room) || []);
    if (count >= needed) return [];
    return [
      {
        ...finding('standards.socketCount', 'warning', [standard.id, room.id], {
          title: 'ui.standards.count.title',
          detail: 'ui.standards.count.detail',
          params: { standard: standard.name, room: room.name, count, needed },
          summary: `${standard.id}: ${room.name} has ${count} sockets. Expected at least ${needed}.`,
          furnitureIds: [],
          roomId: room.id,
          at: null,
          fix: null,
        }),
        standard: standard.id,
      },
    ];
  });
}
function spacingGaps(
  context: InsightContext,
  standard: Standard,
  check: CheckOf<'spacing'>,
  rooms: Map<InsightRoom | null, Furniture[]>,
): Finding[] {
  return context.rooms.flatMap((room): Finding[] => {
    if (!room.use || !check.uses.includes(room.use)) return [];
    const { count, at } = missingSockets(context, room, rooms.get(room) || [], check);
    if (!count) return [];
    return [
      {
        ...finding('standards.spacing', 'warning', [standard.id, check.surface, room.id], {
          title: 'ui.standards.spacing.title',
          detail: `ui.standards.spacing.${check.surface}`,
          params: { standard: standard.name, room: room.name, count, limit: check.reach },
          summary: `${standard.id}: ${room.name} needs at least ${count} more sockets so that no point along a ${check.surface} is more than ${check.reach} mm from one.`,
          furnitureIds: [],
          roomId: room.id,
          at: at && [at.x, at.y],
          fix: null,
        }),
        standard: standard.id,
      },
    ];
  });
}
function basinGaps(
  standard: Standard,
  check: CheckOf<'basinSocket'>,
  rooms: Map<InsightRoom | null, Furniture[]>,
): Finding[] {
  return [...rooms].flatMap(([room, items]) => {
    if (!room?.use || !check.uses.includes(room.use)) return [];
    const sockets = items.filter((item) => item.type === 'socket').map(outline);
    return items
      .filter((item) => item.type === 'vanity')
      .filter((basin) =>
        sockets.every((socket) => edgeDistance(socket, outline(basin)) > check.distance),
      )
      .map((basin): Finding => ({
        ...finding('standards.basinSocket', 'warning', [standard.id, basin.id], {
          title: 'ui.standards.basin.title',
          detail: 'ui.standards.basin.detail',
          params: { standard: standard.name, fixture: label(basin), limit: check.distance },
          summary: `${standard.id}: ${label(basin)} has no socket within ${check.distance} mm.`,
          furnitureIds: [String(basin.id)],
          roomId: room.id,
          at: [basin.cx, basin.cy],
          fix: null,
        }),
        standard: standard.id,
      }));
  });
}
function gapsFor(
  context: InsightContext,
  standard: Standard,
  check: StandardCheck,
  rooms: Map<InsightRoom | null, Furniture[]>,
): Finding[] {
  switch (check.kind) {
    case 'mountingHeight':
      return heightGaps(context, standard, check, rooms);
    case 'wetZone':
      return wetZoneGaps(standard, check, rooms);
    case 'socketCount':
      return countGaps(context, standard, check, rooms);
    case 'spacing':
      return spacingGaps(context, standard, check, rooms);
    case 'basinSocket':
      return basinGaps(standard, check, rooms);
  }
}
export function standardsRules(context: InsightContext): Finding[] {
  const chosen = (context.project.installation?.standards || []).flatMap(
    (id) => findStandard(id) ?? [],
  );
  if (!chosen.length) return [];
  const rooms = inRooms(context);
  return chosen.flatMap((standard) =>
    standard.checks.flatMap((check) => gapsFor(context, standard, check, rooms)),
  );
}
export function standardAudits(
  standardIds: string[],
  findings: Finding[],
  roomsWithoutUse: number,
): { id: string; gaps: number; uncheckedRooms: number }[] {
  return standardIds.flatMap((id) => {
    const standard = findStandard(id);
    if (!standard) return [];
    const needsUse = standard.checks.some(
      (check) => check.kind === 'socketCount' || ('uses' in check && check.uses),
    );
    return [
      {
        id,
        gaps: findings.filter((item) => item.standard === id).length,
        uncheckedRooms: needsUse ? roomsWithoutUse : 0,
      },
    ];
  });
}
