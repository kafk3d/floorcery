import { z } from 'zod';
import { createProjectQuote } from './quoteEngine.ts';
import { phaseChanges } from '../architecture/core/phases.ts';
import { isServicePoint } from '../furniture/models/serviceTypes.ts';
import { isStair, stairSpec } from '../furniture/models/stairSpec.ts';
import { pointInPolygon, projectRooms, roomAt } from '../insights/geometry.ts';
import { levelProjects } from '../architecture/core/levels.ts';
import type { CatalogItem } from '../types/catalog.ts';
import type { Furniture, Point, Project, Room, WorkPlanSettings } from '../types/project.ts';
import type { ProjectQuoteRow } from './quoteEngine.ts';
import type { PhaseChanges, PhaseWall } from '../architecture/core/phases.ts';
import type { StairFurniture } from '../furniture/models/stairSpec.ts';
import type { RoomUse } from '../insights/roomUses.ts';

type WallKey = 'removedWalls' | 'newWalls';
export type WorkPackageId = (typeof workPackageIds)[number];
export type WorkStatus = (typeof workStatuses)[number];
export type WorkPackageCost = {
  knownMinor: number;
  complete: boolean;
  lines: number;
  currency: string;
};
export type WorkPackage = {
  id: WorkPackageId;
  included: boolean;
  status: WorkStatus;
  quantity: { value: number; unit: string };
  durationDays: number;
  startDay: number | null;
  endDay: number | null;
  rooms: string[];
  materials?: { drywallSheets: number; studs: number };
  cost: WorkPackageCost;
  startDate?: string;
  endDate?: string;
};
export type WorkRoom = {
  id: string;
  name: string;
  levelId?: string;
  fromDay: number | null;
  toDay: number | null;
};
export type WorkPlan = {
  settings: WorkPlanSettings;
  packages: WorkPackage[];
  totalDays: number;
  finishDate: string | null;
  cost: { currency: string; knownMinor: number; complete: boolean };
  rooms: WorkRoom[];
  rates: typeof workRates;
  assumptions: string;
};
type WorkCandidate = {
  id: WorkPackageId;
  quantity: { value: number; unit: string };
  days: number;
  rooms: string[];
  cost: (row: ProjectQuoteRow) => boolean;
  materials?: { drywallSheets: number; studs: number } | null;
};

export const workPackageIds = [
  'demolition',
  'partitions',
  'services',
  'stairs',
  'tiling',
  'painting',
  'flooring',
  'skirting',
  'furnishing',
] as const;
export const workStatuses = ['todo', 'doing', 'done'] as const;
export const workPlanSettingsSchema = z
  .object({
    startDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine((value) => {
        const date = new Date(`${value}T00:00:00Z`);
        return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
      }, 'Use a real calendar date.')
      .nullable()
      .optional(),
    excluded: z.array(z.enum(workPackageIds)).max(workPackageIds.length).optional(),
    status: z.partialRecord(z.enum(workPackageIds), z.enum(workStatuses)).optional(),
  })
  .strict();
export const workRates = Object.freeze({
  demolition: 15,
  partitions: 10,
  servicesRoomDays: 1,
  servicePoints: 12,
  stairSteps: 10,
  tiling: 8,
  painting: 60,
  flooring: 20,
  skirting: 30,
  furnishing: 12,
});
const halfDays = (value: number): number => Math.max(0.5, Math.ceil(value * 2) / 2);
const fixed = (value: number): number => Math.round(value * 1000) / 1000;
const opening = (item: Pick<Furniture, 'type'>): boolean =>
  /^(door|window|wall)/.test(item.type || '');
const wetUses = new Set<RoomUse | null>(['bathroom', 'toilet', 'kitchen', 'laundry']);
function roomsNearWalls(rooms: { id: string; polygon: Point[] }[], walls: PhaseWall[]): string[] {
  const samples = walls.flatMap((wall) => {
    const dx = wall.end.x - wall.start.x,
      dy = wall.end.y - wall.start.y,
      length = Math.hypot(dx, dy) || 1,
      offset = wall.thickness / 2 + 40,
      nx = (-dy / length) * offset,
      ny = (dx / length) * offset;
    return [0.1, 0.3, 0.5, 0.7, 0.9].flatMap((t) => {
      const x = wall.start.x + dx * t,
        y = wall.start.y + dy * t;
      return [
        { x: x + nx, y: y + ny },
        { x: x - nx, y: y - ny },
      ];
    });
  });
  return rooms
    .filter((room) => samples.some((point) => pointInPolygon(point, room.polygon)))
    .map((room) => room.id);
}
function packageCost(
  rows: ProjectQuoteRow[],
  match: (row: ProjectQuoteRow) => boolean,
): Omit<WorkPackageCost, 'currency'> {
  const lines = rows.filter(match).filter((row) => row.status !== 'owned');
  return {
    knownMinor: lines.reduce((sum, row) => sum + (row.amountMinor || 0), 0),
    complete: lines.every((row) => row.status === 'priced'),
    lines: lines.length,
  };
}
export function addWorkingDays(date: string, days: number): string {
  const result = new Date(`${date}T00:00:00Z`);
  let remaining = Math.max(0, Math.ceil(days) - 1);
  while (result.getUTCDay() === 0 || result.getUTCDay() === 6)
    result.setUTCDate(result.getUTCDate() + 1);
  while (remaining > 0) {
    result.setUTCDate(result.getUTCDate() + 1);
    if (result.getUTCDay() !== 0 && result.getUTCDay() !== 6) remaining--;
  }
  return result.toISOString().slice(0, 10);
}
export function createWorkPlan(
  project: Project,
  { catalog = [] }: { catalog?: CatalogItem[] } = {},
): WorkPlan {
  const settings = workPlanSettingsSchema.parse(project.workPlan || {});
  const quote = createProjectQuote(project, { catalog, renovation: true });
  const scope = quote.renovation!;
  const floors = levelProjects(project).map((floor) => ({
    ...floor,
    geometry: projectRooms(floor.project),
    changes: phaseChanges(floor.project),
  }));
  const multiple = floors.length > 1;
  const floorOf = (levelId: string | undefined) =>
    (multiple && floors.find((floor) => floor.id === levelId)) || floors[0];
  const rooms = scope.rooms.map((room) => ({
    ...room,
    polygon: floorOf(room.levelId).geometry.find((value) => value.id === room.id)?.polygon || [],
  }));
  const levelRooms = (levelId: string | undefined) =>
    rooms.filter((room) => !multiple || room.levelId === levelId);
  const phased = floors.filter((floor) => floor.changes);
  const changes = phased.length
    ? {
        newAreaM2: phased.reduce((sum, floor) => sum + floor.changes!.totals.newAreaM2, 0),
        drywallSheets: phased.reduce((sum, floor) => sum + floor.changes!.totals.drywallSheets, 0),
        studs: phased.reduce((sum, floor) => sum + floor.changes!.totals.studs, 0),
        near: (key: WallKey) => [
          ...new Set(
            phased.flatMap((floor) => roomsNearWalls(levelRooms(floor.id), floor.changes![key])),
          ),
        ],
      }
    : null;
  const uncounted = new Set(
    floors.flatMap((floor) =>
      (floor.project.architecture?.rooms || [])
        .filter((room) => room.counted === false)
        .map((room) => room.id),
    ),
  );
  const floorRooms = rooms.filter((room) => !uncounted.has(room.id));
  const floorArea = floorRooms.reduce((sum, room) => sum + room.floorM2, 0);
  const objects = (match: (item: Furniture) => boolean) =>
    floors.flatMap((floor) =>
      floor.project.furniture.filter(match).map((item) => ({ item, levelId: floor.id })),
    );
  const points = objects(isServicePoint);
  const stairs = objects(isStair) as { item: StairFurniture; levelId: string }[];
  const furniture = objects((item) => !opening(item) && !isServicePoint(item) && !isStair(item));
  const stairSteps = stairs.reduce((sum, { item }) => sum + stairSpec(item).steps, 0);
  const holding = (entries: { item: Furniture; levelId: string }[]) =>
    new Set(
      entries
        .map(({ item, levelId }) => roomAt(levelRooms(levelId), { x: item.cx, y: item.cy })?.id)
        .filter(Boolean) as string[],
    );
  const furnitureRooms = [...holding(furniture)];
  const pointRooms = holding(points);
  const wetRooms = rooms.filter((room) => wetUses.has(room.use));
  const paint = scope.totals.wallPaintM2 + scope.totals.ceilingPaintM2;
  const candidates = (
    [
      {
        id: 'demolition',
        quantity: { value: scope.demolition.areaM2, unit: 'm2' },
        days: scope.demolition.areaM2 / workRates.demolition,
        rooms: changes ? changes.near('removedWalls') : [],
        cost: (row) => row.id === 'renovation:demolition',
      },
      {
        id: 'partitions',
        quantity: { value: changes?.newAreaM2 || 0, unit: 'm2' },
        days: (changes?.newAreaM2 || 0) / workRates.partitions,
        rooms: changes ? changes.near('newWalls') : [],
        cost: (row) => row.id === 'renovation:partitions',
        materials: changes && {
          drywallSheets: changes.drywallSheets,
          studs: changes.studs,
        },
      },
      {
        id: 'services',
        quantity: points.length
          ? { value: points.length, unit: 'points' }
          : { value: wetRooms.length, unit: 'rooms' },
        days:
          wetRooms.length * workRates.servicesRoomDays + points.length / workRates.servicePoints,
        rooms: rooms
          .filter((room) => wetUses.has(room.use) || pointRooms.has(room.id))
          .map((room) => room.id),
        cost: (row) => row.category === 'Services',
      },
      {
        id: 'stairs',
        quantity: { value: stairs.length, unit: 'items' },
        days: stairSteps / workRates.stairSteps,
        rooms: [...holding(stairs)],
        cost: (row) => row.category === 'Stairs',
      },
      {
        id: 'tiling',
        quantity: { value: scope.totals.wallTileM2, unit: 'm2' },
        days: scope.totals.wallTileM2 / workRates.tiling,
        rooms: rooms.filter((room) => room.wallTileM2 > 0).map((room) => room.id),
        cost: (row) => row.id === 'renovation:wall-tiles',
      },
      {
        id: 'painting',
        quantity: { value: fixed(paint), unit: 'm2' },
        days: paint / workRates.painting,
        rooms: rooms.filter((room) => room.wallPaintM2 + room.ceilingPaintM2 > 0).map((r) => r.id),
        cost: (row) => row.category === 'Painting',
      },
      {
        id: 'flooring',
        quantity: { value: fixed(floorArea), unit: 'm2' },
        days: floorArea / workRates.flooring,
        rooms: floorRooms.filter((room) => room.floorM2 > 0).map((room) => room.id),
        cost: (row) => row.category === 'Flooring',
      },
      {
        id: 'skirting',
        quantity: { value: scope.totals.skirtingM, unit: 'm' },
        days: scope.totals.skirtingM / workRates.skirting,
        rooms: rooms.filter((room) => room.skirtingM > 0).map((room) => room.id),
        cost: (row) => row.id === 'renovation:skirting',
      },
      {
        id: 'furnishing',
        quantity: { value: furniture.length, unit: 'items' },
        days: furniture.length / workRates.furnishing,
        rooms: furnitureRooms,
        cost: (row) => row.category === 'Furniture',
      },
    ] as WorkCandidate[]
  ).filter((item) => item.quantity.value > 0);
  const excluded = new Set(settings.excluded || []);
  let day = 0;
  const packages = candidates.map((item) => {
    const included = !excluded.has(item.id);
    const duration = included ? halfDays(item.days) : 0;
    const start = day,
      end = day + duration;
    day = end;
    const cost = packageCost(quote.rows, item.cost);
    return {
      id: item.id,
      included,
      status: settings.status?.[item.id] || 'todo',
      quantity: { value: fixed(item.quantity.value), unit: item.quantity.unit },
      durationDays: duration,
      startDay: included ? Math.floor(start) + 1 : null,
      endDay: included ? Math.ceil(end) : null,
      rooms: item.rooms,
      ...(item.materials ? { materials: item.materials } : {}),
      cost: { ...cost, currency: quote.currency },
      ...(included && settings.startDate
        ? {
            startDate: addWorkingDays(settings.startDate, Math.floor(start) + 1),
            endDate: addWorkingDays(settings.startDate, Math.ceil(end)),
          }
        : {}),
    };
  });
  const active = packages.filter((item) => item.included);
  const occupancy = rooms.map((room) => {
    const affecting = active.filter((item) => item.rooms.includes(room.id));
    return {
      id: room.id,
      name: room.name,
      ...(multiple ? { levelId: room.levelId } : {}),
      fromDay: affecting.length ? Math.min(...affecting.map((item) => item.startDay!)) : null,
      toDay: affecting.length ? Math.max(...affecting.map((item) => item.endDay!)) : null,
    };
  });
  const totalDays = fixed(day);
  return {
    settings,
    packages,
    totalDays,
    finishDate:
      settings.startDate && totalDays
        ? addWorkingDays(settings.startDate, Math.ceil(totalDays))
        : null,
    cost: {
      currency: quote.currency,
      knownMinor: active.reduce((sum, item) => sum + item.cost.knownMinor, 0),
      complete: active.every((item) => item.cost.complete),
    },
    rooms: occupancy,
    rates: workRates,
    assumptions:
      'Packages run one after another with one crew on weekdays. Durations use typical output per day and round up to half days; they exclude drying and curing time, deliveries and inspections. Services lists rooms whose plumbing, electrics and ventilation should be checked before walls are closed. Confirm durations and order with your contractors.',
  };
}
