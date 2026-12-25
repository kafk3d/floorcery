import { z } from 'zod';
import { describeSystems } from '../editor/systemOperations.ts';
import { projectRooms } from '../insights/geometry.ts';
import type { Project, ServiceSystem } from '../types/project.ts';

type Measurements = z.infer<typeof measurements>;
type FitDimension = (typeof fitDimensions)[number]['id'];
type FitRow =
  | { id: FitDimension; status: 'check'; missing: string[]; margin?: undefined }
  | { id: FitDimension; margin: number; status: 'short' | 'within' };
type ServicePointView = ReturnType<typeof describeSystems>['systems'][number]['points'][number];
export type FitDraft = {
  example: boolean;
  roomId: string;
  opening: { width?: number; height?: number; depth?: number; front?: number | string };
  options: {
    name?: string;
    manual?: string;
    width?: number;
    height?: number;
    depth?: number;
    front?: number;
  }[];
};

const mm = z.number().int().min(1).max(30000);
const measurements = z.strictObject({
  width: mm.optional(),
  height: mm.optional(),
  depth: mm.optional(),
  front: mm.optional().describe('Clear space in front of the opening, in millimetres.'),
});
export const replacementFitSchema = z.strictObject({
  roomId: z.string().min(1).max(120).optional().describe('Room ID from the plan.'),
  opening: measurements.describe('Measured available space in mm. Omit any unknown measurement.'),
  options: z
    .array(
      measurements.extend({
        name: z.string().trim().min(1).max(80).optional(),
        manual: z
          .string()
          .trim()
          .min(1)
          .max(200)
          .optional()
          .describe('Name, page, or link for the installation guide.'),
      }),
    )
    .min(1)
    .max(2)
    .describe(
      'Minimum space needed by each model in mm, from its installation guide. Omit unknown requirements.',
    ),
});
export const replacementFitDescription =
  'Compare one or two replacement appliances using the measured opening and manufacturer installation requirements in millimetres. Returns signed margins per dimension, missing measurements or requirements, and recorded service points when roomId is provided. Enter available front space and required front clearance as front. Unknown inputs stay unknown. Recorded connections provide planning context. This does not check hookup compatibility or delivery access. Read-only.';

export const fitDimensions = [
  { id: 'width', label: 'ui.prop.width' },
  { id: 'height', label: 'ui.property.height' },
  { id: 'depth', label: 'ui.prop.depth' },
  { id: 'front', label: 'ui.fit.front' },
] as const;

export function newFitDraft(example: boolean = false): FitDraft {
  return {
    example,
    roomId: '',
    opening: example ? { width: 598, height: 825, depth: 565, front: '' } : {},
    options: example
      ? [
          { width: 600, height: 820, depth: 555, front: 640 },
          { width: 595, height: 815, depth: 560, front: 620 },
        ]
      : [{}, {}],
  };
}

function isDimension(value: number | undefined): value is number {
  return Number.isInteger(value) && (value as number) > 0 && (value as number) <= 30000;
}

export function checkReplacementFit(
  opening: Measurements,
  option: Measurements,
): { status: 'short' | 'check' | 'within'; rows: FitRow[] } {
  const rows = fitDimensions.map(({ id }): FitRow => {
    const available = opening[id];
    const required = option[id];
    if (!isDimension(available) || !isDimension(required))
      return {
        id,
        status: 'check',
        missing: [
          ...(!isDimension(available) ? ['opening'] : []),
          ...(!isDimension(required) ? ['requirement'] : []),
        ],
      };
    const margin = available - required;
    return { id, margin, status: available < required ? 'short' : 'within' };
  });
  const status = rows.some((row) => row.status === 'short')
    ? 'short'
    : rows.some((row) => row.status === 'check')
      ? 'check'
      : 'within';
  return { status, rows };
}

const serviceKinds = new Set(['circuit', 'water', 'drainage']);
const serviceTypes = new Set(['socket', 'waterpoint', 'drain']);
export function replacementServices(
  project: Project,
  roomId: string,
): {
  systems: (Pick<ServiceSystem, 'id' | 'kind' | 'name' | 'label'> & {
    points: ServicePointView[];
  })[];
  unconnected: Record<string, ServicePointView[]>;
} {
  const { systems, unconnected } = describeSystems(project);
  const inRoom = (point: ServicePointView): boolean =>
    point.room?.id === roomId && serviceTypes.has(point.type);
  return {
    systems: systems
      .filter((system) => serviceKinds.has(system.kind))
      .map((system) => ({ ...system, points: system.points.filter(inRoom) }))
      .filter((system) => system.points.length)
      .map(({ id, kind, name, label, points }) => ({ id, kind, name, label, points })),
    unconnected: Object.fromEntries(
      [...serviceKinds]
        .map((kind) => [kind, unconnected[kind]?.filter(inRoom) || []] as const)
        .filter(([, points]) => points.length),
    ),
  };
}

export function compareReplacementFit(
  project: Project,
  input: unknown,
): {
  unit: 'mm';
  opening: Measurements;
  options: (Measurements & ReturnType<typeof checkReplacementFit>)[];
  room: { id: string; name: string } | null;
  services: ReturnType<typeof replacementServices> | null;
} {
  const { opening, options, roomId } = replacementFitSchema.parse(input);
  const room = roomId && projectRooms(project).find(({ id }) => id === roomId);
  if (roomId && !room) throw new Error('The comparison room was not found in this plan.');
  return {
    unit: 'mm',
    opening,
    options: options.map((option) => ({ ...option, ...checkReplacementFit(opening, option) })),
    room: room ? { id: room.id, name: room.name } : null,
    services: room ? replacementServices(project, room.id) : null,
  };
}
