import { z } from 'zod';
import {
  canConnect,
  compareSystems,
  connectHint,
  isConnectable,
  systemFields,
  systemIdPattern,
  systemKinds,
  systemKindsFor,
} from '../furniture/models/serviceSystems.ts';
import { centreHeight, isWallMounted } from '../furniture/models/serviceTypes.ts';
import { activeWalls, wallMetrics } from '../furniture/models/serviceWalls.ts';
import { projectRooms, roomAt } from '../insights/geometry.ts';
import { projectWalls } from './projectGeometry.ts';
import { allFurniture, levelProjects } from '../architecture/core/levels.ts';
import type { Furniture, Project, ServiceSystem } from '../types/project.ts';

export class SystemOperationError extends Error {
  declare code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}
const systemId = z
  .string()
  .regex(systemIdPattern)
  .describe('Stable system ID, for example "circuit-kitchen".');
const fields = systemFields;
const clearable = (schema: z.ZodOptional<z.ZodType>) => schema.unwrap().nullable().optional();
export const systemOperations = [
  z
    .object({
      type: z.literal('addSystem'),
      system: z
        .object({
          id: systemId.optional().describe('Optional; generated when omitted.'),
          kind: z
            .enum(systemKinds)
            .describe(
              'circuit (electrical circuit on a breaker or fuse), water (supply branch, valve or manifold port), drainage, heating (zone or manifold loop), data (patch-panel or switch port) or ventilation.',
            ),
          ...fields,
        })
        .strict(),
      connect: z
        .array(systemId)
        .max(500)
        .optional()
        .describe('Object IDs of service points to connect to the new system.'),
    })
    .strict(),
  z
    .object({
      type: z.literal('updateSystem'),
      id: systemId,
      patch: z
        .object({
          name: fields.name.optional(),
          label: clearable(fields.label),
          location: clearable(fields.location),
          notes: clearable(fields.notes),
          rating: clearable(fields.rating),
          protection: clearable(fields.protection),
        })
        .strict()
        .describe('Fields to change. null clears an optional field.'),
    })
    .strict(),
  z
    .object({
      type: z.literal('removeSystem'),
      id: systemId.describe('System to delete. Its connected points stay and become unconnected.'),
    })
    .strict(),
];
export type SystemOperation = z.infer<(typeof systemOperations)[number]>;
export const systemOperationTypes = systemOperations.map((schema) => schema.shape.type.value);
const findSystem = (project: Project, id: string): ServiceSystem => {
  const system = project.systems?.find((value) => value.id === id);
  if (!system) throw new SystemOperationError('NOT_FOUND', `Unknown system: ${id}`);
  return system;
};
export function connectToSystem(project: Project, item: Furniture, id: string | null): void {
  if (id === null) {
    delete item.system;
    return;
  }
  const system = findSystem(project, id);
  if (!canConnect(item, system))
    throw new SystemOperationError(
      'INVALID_SYSTEM',
      `Object ${item.id} (${item.type}) cannot connect to ${system.kind} system ${system.id}. ${connectHint(item)}`,
    );
  item.system = system.id;
}
export function applySystemOperation(
  project: Project,
  operation: SystemOperation,
  created: string[],
): boolean {
  if (!systemOperationTypes.includes(operation.type)) return false;
  if (operation.type === 'addSystem') {
    const id = operation.system.id || `system-${globalThis.crypto.randomUUID()}`;
    if (project.systems?.some((system) => system.id === id))
      throw new SystemOperationError('DUPLICATE_ID', `System already exists: ${id}`);
    const system = Object.fromEntries(
      Object.entries({ ...operation.system, id }).filter(
        ([, value]) => value !== undefined && value !== '',
      ),
    ) as ServiceSystem;
    if (system.kind !== 'circuit' && (system.rating !== undefined || system.protection))
      throw new SystemOperationError(
        'INVALID_SYSTEM',
        'rating and protection apply to circuits only.',
      );
    project.systems = [...(project.systems || []), system];
    for (const objectId of operation.connect || []) {
      const item = allFurniture(project).find((value) => value.id === objectId);
      if (!item) throw new SystemOperationError('NOT_FOUND', `Unknown object: ${objectId}`);
      connectToSystem(project, item, id);
    }
    created.push(id);
  } else if (operation.type === 'updateSystem') {
    const system = findSystem(project, operation.id);
    for (const [key, value] of Object.entries(operation.patch)) {
      if (value === null || value === '') delete (system as Record<string, unknown>)[key];
      else (system as Record<string, unknown>)[key] = value;
    }
    if (system.kind !== 'circuit' && (system.rating !== undefined || system.protection))
      throw new SystemOperationError(
        'INVALID_SYSTEM',
        'rating and protection apply to circuits only.',
      );
  } else {
    findSystem(project, operation.id);
    project.systems = project.systems!.filter((system) => system.id !== operation.id);
    if (!project.systems.length) delete project.systems;
    for (const item of allFurniture(project)) if (item.system === operation.id) delete item.system;
  }
  return true;
}
export function systemFootprint(
  project: Project,
  operation: SystemOperation,
): [ServiceSystem | null, Furniture[] | null] {
  const id = operation.type === 'addSystem' ? operation.system.id : operation.id;
  return [
    project.systems?.find((system) => system.id === id) ?? null,
    operation.type === 'removeSystem'
      ? allFurniture(project).filter((item) => item.system === id)
      : null,
  ];
}
type PointContext = {
  item: Furniture;
  rooms: ReturnType<typeof projectRooms>;
  walls: ReturnType<typeof activeWalls>;
  levelId: string | null;
};
function describePoint({ item, rooms, walls, levelId }: PointContext) {
  const room = roomAt(rooms, { x: item.cx, y: item.cy });
  const metrics = isWallMounted(item) ? wallMetrics(item, walls) : null;
  return {
    id: item.id,
    ...(levelId ? { levelId } : {}),
    type: item.type,
    name: item.name || item.type,
    room: room ? { id: room.id, name: room.name } : null,
    wall: metrics
      ? {
          id: metrics.wall.id,
          side: metrics.side,
          fromStart: metrics.fromStart,
          fromEnd: metrics.fromEnd,
        }
      : null,
    height: isWallMounted(item) ? centreHeight(item) : Math.round(Number(item.elev) || 0),
    kinds: systemKindsFor(item),
  };
}
export function describeSystems(project: Project): {
  systems: (ServiceSystem & {
    pointCount: number;
    points: ReturnType<typeof describePoint>[];
  })[];
  unconnected: Record<string, ReturnType<typeof describePoint>[]>;
  unconnectedCount: number;
  connections: Record<string, readonly string[]>;
} {
  const floors = levelProjects(project);
  const points = floors.flatMap((floor) => {
    const rooms = projectRooms(floor.project),
      walls = activeWalls(projectWalls(floor.project), floor.project.demolished),
      levelId = floors.length > 1 ? floor.id : null;
    return floor.project.furniture
      .filter(isConnectable)
      .map((item) => ({ item, rooms, walls, levelId }));
  });
  const known = new Set<string | undefined>((project.systems || []).map((system) => system.id));
  const systems = [...(project.systems || [])].sort(compareSystems).map((system) => {
    const members = points.filter((point) => point.item.system === system.id);
    return {
      ...(JSON.parse(JSON.stringify(system)) as ServiceSystem),
      pointCount: members.length,
      points: members.map(describePoint),
    };
  });
  const unconnected: Record<string, ReturnType<typeof describePoint>[]> = {};
  for (const point of points) {
    if (known.has(point.item.system)) continue;
    const kind = systemKindsFor(point.item)[0];
    (unconnected[kind] ||= []).push(describePoint(point));
  }
  return {
    systems,
    unconnected,
    unconnectedCount: Object.values(unconnected).reduce((sum, list) => sum + list.length, 0),
    connections: Object.fromEntries(
      [...new Set(points.map((point) => point.item.type))].map(
        (type) => [type, systemKindsFor({ type })] as const,
      ),
    ),
  };
}
